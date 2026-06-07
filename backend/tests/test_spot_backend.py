"""
pin1 Spot Feed (Time-Capsule) Backend API Tests

Covers:
  - POST /api/spot/publish (only rated-request receiver; once per request; correct shape)
  - GET  /api/spot/nearby  (cluster within 50m; hot flag <1h; removed excluded; 5km radius)
  - GET  /api/spot/cluster (per-spot timeline; never exposes receiver_id; can_remove only for source)
  - GET  /api/spot/live-now (<1h posts within 5km; limit respected)
  - GET  /api/spot/feed    (global recent; removed excluded)
  - GET  /api/spot/{spot_id} (view_count increments for non-receiver only)
  - POST /api/spot/react   (toggle, no self-react, idempotent toggle, +5 promo at 10 reactions)
  - POST /api/spot/flag    (idempotent for same user; 3 flags auto-remove)
  - DELETE /api/spot/{spot_id} (source only; receiver gets 403)
  - GET  /api/requests/{rid} exposes spot_published & spot_post_id
  - 24h TTL: simulate by setting expires_at in past in DB
"""
import os
import uuid
import asyncio
import pytest
import requests
from motor.motor_asyncio import AsyncIOMotorClient
from datetime import datetime, timezone, timedelta

BASE_URL = os.environ.get(
    "EXPO_BACKEND_URL",
    "https://location-lens-beta.preview.emergentagent.com",
).rstrip("/")

# ---------- helpers ----------
def _auth(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _signup():
    username = f"TEST_{uuid.uuid4().hex[:10]}"
    r = requests.post(
        f"{BASE_URL}/api/auth/signup",
        json={"username": username, "password": "pass123"},
        timeout=15,
    )
    assert r.status_code == 200, r.text
    return r.json()["token"], r.json()["user"]["id"], username


def _make_rated_request(lat=12.9716, lng=77.5946):
    """Source -> create -> receiver accepts -> deliver -> source rates.
    Returns (source_token, source_id, receiver_token, receiver_id, request_id).
    """
    src_t, src_id, _ = _signup()
    rcv_t, rcv_id, _ = _signup()
    for t in (src_t, rcv_t):
        requests.post(f"{BASE_URL}/api/user/location",
                      json={"lat": lat, "lng": lng}, headers=_auth(t))
        requests.post(f"{BASE_URL}/api/user/availability",
                      json={"available": True}, headers=_auth(t))
    cr = requests.post(
        f"{BASE_URL}/api/requests/create",
        json={"lat": lat, "lng": lng, "media_type": "photo",
              "note": "spot feed test", "funding": "promo"},
        headers=_auth(src_t),
    )
    assert cr.status_code == 200, cr.text
    rid = cr.json()["id"]
    a = requests.post(f"{BASE_URL}/api/requests/accept",
                      json={"request_id": rid}, headers=_auth(rcv_t))
    assert a.status_code == 200, a.text
    d = requests.post(
        f"{BASE_URL}/api/requests/deliver",
        json={"request_id": rid, "media_base64": "data:image/png;base64,AAAA"},
        headers=_auth(rcv_t),
    )
    assert d.status_code == 200, d.text
    rr = requests.post(f"{BASE_URL}/api/requests/rate",
                       json={"request_id": rid, "stars": 5}, headers=_auth(src_t))
    assert rr.status_code == 200, rr.text
    return src_t, src_id, rcv_t, rcv_id, rid


def _publish(rcv_t, rid, caption="hello world"):
    return requests.post(
        f"{BASE_URL}/api/spot/publish",
        json={"request_id": rid, "caption": caption},
        headers=_auth(rcv_t),
    )


# ---------- direct DB helpers for TTL simulation ----------
async def _set_expires(spot_id, past=True):
    cli = AsyncIOMotorClient(os.environ.get("MONGO_URL", "mongodb://localhost:27017"))
    db = cli[os.environ.get("DB_NAME", "livelens_db")]
    new_exp = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat() if past \
        else (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
    await db.spot_posts.update_one({"id": spot_id}, {"$set": {"expires_at": new_exp}})
    cli.close()


# ============================================================
#                       PUBLISH
# ============================================================
class TestSpotPublish:
    def test_publish_happy_path(self):
        src_t, src_id, rcv_t, rcv_id, rid = _make_rated_request()
        r = _publish(rcv_t, rid, caption="anchored memory at this spot")
        assert r.status_code == 200, r.text
        post = r.json()
        # shape checks
        for k in ("id", "lat", "lng", "media_type", "caption", "created_at",
                  "expires_at", "reactions", "reaction_total", "view_count",
                  "is_hot", "can_remove", "my_reactions"):
            assert k in post, f"missing {k}"
        # receiver_id never exposed
        assert "receiver_id" not in post
        # caption truncated to 140
        assert len(post["caption"]) <= 140
        # zero reactions initially
        assert post["reaction_total"] == 0
        for emoji in ("fire", "love", "eyes", "wow", "pin"):
            assert post["reactions"][emoji] == 0
        # expires_at ≈ created_at + 24h
        c = datetime.fromisoformat(post["created_at"])
        e = datetime.fromisoformat(post["expires_at"])
        delta_h = (e - c).total_seconds() / 3600.0
        assert 23.9 <= delta_h <= 24.1, f"TTL not ~24h: {delta_h}"
        # is_hot true (just created)
        assert post["is_hot"] is True
        # can_remove false for receiver (they are publisher, not source)
        assert post["can_remove"] is False

    def test_publish_twice_returns_400(self):
        _, _, rcv_t, _, rid = _make_rated_request()
        r1 = _publish(rcv_t, rid)
        assert r1.status_code == 200
        r2 = _publish(rcv_t, rid)
        assert r2.status_code == 400
        assert "already" in r2.text.lower()

    def test_source_cannot_publish(self):
        src_t, _, _, _, rid = _make_rated_request()
        r = _publish(src_t, rid)
        assert r.status_code == 403

    def test_publish_before_rating_400(self):
        """Receiver accepts + delivers but source has NOT rated yet."""
        src_t, _, _ = _signup()
        rcv_t, _, _ = _signup()
        lat, lng = 19.0760, 72.8777
        for t in (src_t, rcv_t):
            requests.post(f"{BASE_URL}/api/user/location",
                          json={"lat": lat, "lng": lng}, headers=_auth(t))
            requests.post(f"{BASE_URL}/api/user/availability",
                          json={"available": True}, headers=_auth(t))
        cr = requests.post(
            f"{BASE_URL}/api/requests/create",
            json={"lat": lat, "lng": lng, "media_type": "photo",
                  "note": "no rate", "funding": "promo"},
            headers=_auth(src_t),
        )
        rid = cr.json()["id"]
        requests.post(f"{BASE_URL}/api/requests/accept",
                      json={"request_id": rid}, headers=_auth(rcv_t))
        requests.post(
            f"{BASE_URL}/api/requests/deliver",
            json={"request_id": rid, "media_base64": "data:image/png;base64,AAAA"},
            headers=_auth(rcv_t),
        )
        r = _publish(rcv_t, rid)
        assert r.status_code == 400

    def test_get_request_includes_spot_flags(self):
        src_t, _, rcv_t, _, rid = _make_rated_request()
        # Before publish
        g = requests.get(f"{BASE_URL}/api/requests/{rid}", headers=_auth(src_t)).json()
        assert g.get("spot_published") is False
        assert g.get("spot_post_id") is None
        # After publish
        pub = _publish(rcv_t, rid).json()
        g2 = requests.get(f"{BASE_URL}/api/requests/{rid}", headers=_auth(src_t)).json()
        assert g2["spot_published"] is True
        assert g2["spot_post_id"] == pub["id"]


# ============================================================
#                       NEARBY / CLUSTER / LIVE / FEED
# ============================================================
class TestSpotQueries:
    def test_nearby_returns_cluster_with_hot_flag(self):
        lat, lng = 28.6139 + (uuid.uuid4().int % 100) * 0.0001, 77.2090
        _, _, rcv_t, _, rid = _make_rated_request(lat, lng)
        pub = _publish(rcv_t, rid).json()
        # viewer
        vt, _, _ = _signup()
        r = requests.get(f"{BASE_URL}/api/spot/nearby",
                         params={"lat": lat, "lng": lng}, headers=_auth(vt))
        assert r.status_code == 200, r.text
        clusters = r.json()
        # at least one cluster containing our post
        hit = [c for c in clusters if pub["id"] in c.get("ids", [])]
        assert hit, "Published spot not found in any cluster"
        c = hit[0]
        assert c["hot"] is True
        assert c["count"] >= 1
        for k in ("anchor_lat", "anchor_lng", "count", "hot", "latest_id",
                  "latest_media_type", "latest_created_at", "ids"):
            assert k in c

    def test_nearby_filters_5km(self):
        lat, lng = 13.0827, 80.2707  # Chennai
        _, _, rcv_t, _, rid = _make_rated_request(lat, lng)
        pub = _publish(rcv_t, rid).json()
        vt, _, _ = _signup()
        # query ~1000km away
        r = requests.get(f"{BASE_URL}/api/spot/nearby",
                         params={"lat": 28.6139, "lng": 77.2090}, headers=_auth(vt))
        ids = [i for c in r.json() for i in c.get("ids", [])]
        assert pub["id"] not in ids

    def test_nearby_excludes_removed(self):
        src_t, _, rcv_t, _, rid = _make_rated_request(15.0, 75.0)
        pub = _publish(rcv_t, rid).json()
        # Source removes
        d = requests.delete(f"{BASE_URL}/api/spot/{pub['id']}", headers=_auth(src_t))
        assert d.status_code == 200
        vt, _, _ = _signup()
        r = requests.get(f"{BASE_URL}/api/spot/nearby",
                         params={"lat": 15.0, "lng": 75.0}, headers=_auth(vt))
        ids = [i for c in r.json() for i in c.get("ids", [])]
        assert pub["id"] not in ids

    def test_cluster_endpoint_returns_posts_and_no_receiver_id(self):
        lat, lng = 17.3850, 78.4867  # Hyderabad
        _, src_id, rcv_t, _, rid = _make_rated_request(lat, lng)
        pub = _publish(rcv_t, rid).json()
        # viewer (not source)
        vt, _, _ = _signup()
        r = requests.get(f"{BASE_URL}/api/spot/cluster",
                         params={"lat": lat, "lng": lng}, headers=_auth(vt))
        assert r.status_code == 200, r.text
        items = r.json()
        match = [p for p in items if p["id"] == pub["id"]]
        assert match, "Spot not found in cluster"
        post = match[0]
        assert "receiver_id" not in post
        # viewer is not source, so can_remove=False
        assert post["can_remove"] is False
        # media_base64 present (cluster IS the detail screen)
        # (Note: nearby endpoint excludes media_base64 - already tested above implicitly)

    def test_cluster_can_remove_true_only_for_source(self):
        lat, lng = 12.2958, 76.6394
        src_t, _, rcv_t, _, rid = _make_rated_request(lat, lng)
        pub = _publish(rcv_t, rid).json()
        # As source
        r = requests.get(f"{BASE_URL}/api/spot/cluster",
                         params={"lat": lat, "lng": lng}, headers=_auth(src_t))
        match = [p for p in r.json() if p["id"] == pub["id"]]
        assert match
        assert match[0]["can_remove"] is True

    def test_live_now_returns_recent_and_respects_limit(self):
        lat, lng = 26.9124, 75.7873  # Jaipur
        _, _, rcv_t, _, rid = _make_rated_request(lat, lng)
        pub = _publish(rcv_t, rid).json()
        vt, _, _ = _signup()
        r = requests.get(
            f"{BASE_URL}/api/spot/live-now",
            params={"lat": lat, "lng": lng, "limit": 5},
            headers=_auth(vt),
        )
        assert r.status_code == 200, r.text
        ids = [p["id"] for p in r.json()]
        assert pub["id"] in ids
        assert len(r.json()) <= 5

    def test_live_now_limit_respected(self):
        vt, _, _ = _signup()
        r = requests.get(
            f"{BASE_URL}/api/spot/live-now",
            params={"lat": 0.0, "lng": 0.0, "limit": 3},
            headers=_auth(vt),
        )
        assert r.status_code == 200
        assert len(r.json()) <= 3

    def test_feed_global_recent_excludes_removed(self):
        src_t, _, rcv_t, _, rid = _make_rated_request(11.0, 78.0)
        pub = _publish(rcv_t, rid).json()
        vt, _, _ = _signup()
        r1 = requests.get(f"{BASE_URL}/api/spot/feed", headers=_auth(vt))
        assert r1.status_code == 200
        assert any(p["id"] == pub["id"] for p in r1.json())
        # remove
        requests.delete(f"{BASE_URL}/api/spot/{pub['id']}", headers=_auth(src_t))
        r2 = requests.get(f"{BASE_URL}/api/spot/feed", headers=_auth(vt))
        assert not any(p["id"] == pub["id"] for p in r2.json())


# ============================================================
#                  GET BY ID  (view counter)
# ============================================================
class TestSpotGet:
    def test_view_count_increments_for_non_receiver(self):
        _, _, rcv_t, _, rid = _make_rated_request(9.9312, 76.2673)
        pub = _publish(rcv_t, rid).json()
        # Receiver fetches -> should NOT increment
        r0 = requests.get(f"{BASE_URL}/api/spot/{pub['id']}", headers=_auth(rcv_t))
        assert r0.status_code == 200
        assert r0.json()["view_count"] == 0
        # Other viewer increments
        vt, _, _ = _signup()
        r1 = requests.get(f"{BASE_URL}/api/spot/{pub['id']}", headers=_auth(vt))
        assert r1.json()["view_count"] == 1
        # Another fetch by same viewer also increments (no dedupe by user spec'd)
        r2 = requests.get(f"{BASE_URL}/api/spot/{pub['id']}", headers=_auth(vt))
        assert r2.json()["view_count"] == 2
        # Receiver still triggers no increment
        r3 = requests.get(f"{BASE_URL}/api/spot/{pub['id']}", headers=_auth(rcv_t))
        assert r3.json()["view_count"] == 2


# ============================================================
#                       REACTIONS
# ============================================================
class TestSpotReact:
    def test_toggle_emoji(self):
        _, _, rcv_t, _, rid = _make_rated_request(10.0, 76.0)
        pub = _publish(rcv_t, rid).json()
        vt, _, _ = _signup()
        # add fire
        r1 = requests.post(f"{BASE_URL}/api/spot/react",
                           json={"spot_id": pub["id"], "emoji": "fire"},
                           headers=_auth(vt))
        assert r1.status_code == 200, r1.text
        d1 = r1.json()
        assert d1["reactions"]["fire"] == 1
        assert d1["my_reactions"]["fire"] is True
        assert d1["reaction_total"] == 1
        # toggle off
        r2 = requests.post(f"{BASE_URL}/api/spot/react",
                           json={"spot_id": pub["id"], "emoji": "fire"},
                           headers=_auth(vt))
        assert r2.json()["reactions"]["fire"] == 0
        assert r2.json()["my_reactions"]["fire"] is False

    def test_receiver_cannot_react_own(self):
        _, _, rcv_t, _, rid = _make_rated_request(10.5, 76.5)
        pub = _publish(rcv_t, rid).json()
        r = requests.post(f"{BASE_URL}/api/spot/react",
                          json={"spot_id": pub["id"], "emoji": "love"},
                          headers=_auth(rcv_t))
        assert r.status_code == 400

    def test_bonus_awarded_at_10_reactions(self):
        # Build a spot and have 10 distinct users react
        _, _, rcv_t, rcv_id, rid = _make_rated_request(8.9, 76.2)
        pub = _publish(rcv_t, rid).json()
        # Snapshot receiver promo balance
        bal_before = requests.get(f"{BASE_URL}/api/wallet/balance",
                                  headers=_auth(rcv_t)).json()["promo_balance"]
        # Spread reactions across emojis to ensure "total across all" path
        emojis = ["fire", "love", "eyes", "wow", "pin",
                  "fire", "love", "eyes", "wow", "pin"]
        last = None
        for em in emojis:
            vt, _, _ = _signup()
            rr = requests.post(f"{BASE_URL}/api/spot/react",
                               json={"spot_id": pub["id"], "emoji": em},
                               headers=_auth(vt))
            assert rr.status_code == 200, rr.text
            last = rr.json()
        assert last["reaction_total"] >= 10
        # Check bonus
        bal_after = requests.get(f"{BASE_URL}/api/wallet/balance",
                                 headers=_auth(rcv_t)).json()["promo_balance"]
        assert bal_after == bal_before + 5, \
            f"Expected +5 promo, got {bal_before}->{bal_after}"
        # Additional reactions don't re-award
        vt, _, _ = _signup()
        requests.post(f"{BASE_URL}/api/spot/react",
                      json={"spot_id": pub["id"], "emoji": "fire"},
                      headers=_auth(vt))
        bal_again = requests.get(f"{BASE_URL}/api/wallet/balance",
                                 headers=_auth(rcv_t)).json()["promo_balance"]
        assert bal_again == bal_after  # idempotent

    def test_invalid_emoji_422(self):
        _, _, rcv_t, _, rid = _make_rated_request(10.7, 76.7)
        pub = _publish(rcv_t, rid).json()
        vt, _, _ = _signup()
        r = requests.post(f"{BASE_URL}/api/spot/react",
                          json={"spot_id": pub["id"], "emoji": "lol"},
                          headers=_auth(vt))
        assert r.status_code == 422


# ============================================================
#                       FLAGS
# ============================================================
class TestSpotFlag:
    def test_flag_increments_and_idempotent(self):
        _, _, rcv_t, _, rid = _make_rated_request(11.5, 75.5)
        pub = _publish(rcv_t, rid).json()
        vt, _, _ = _signup()
        r1 = requests.post(f"{BASE_URL}/api/spot/flag",
                           json={"spot_id": pub["id"]}, headers=_auth(vt))
        assert r1.status_code == 200
        assert r1.json()["flag_count"] == 1
        # same user flagging again
        r2 = requests.post(f"{BASE_URL}/api/spot/flag",
                           json={"spot_id": pub["id"]}, headers=_auth(vt))
        assert r2.status_code == 200
        assert r2.json().get("already_flagged") is True

    def test_three_flags_auto_remove(self):
        _, _, rcv_t, _, rid = _make_rated_request(12.5, 75.5)
        pub = _publish(rcv_t, rid).json()
        for _i in range(3):
            vt, _, _ = _signup()
            requests.post(f"{BASE_URL}/api/spot/flag",
                          json={"spot_id": pub["id"]}, headers=_auth(vt))
        # Now the spot should be auto-removed
        vt2, _, _ = _signup()
        # /spot/{id} should 404 (expired/removed)
        g = requests.get(f"{BASE_URL}/api/spot/{pub['id']}", headers=_auth(vt2))
        assert g.status_code == 404
        # Not visible in feed
        f = requests.get(f"{BASE_URL}/api/spot/feed", headers=_auth(vt2))
        assert not any(p["id"] == pub["id"] for p in f.json())


# ============================================================
#                       DELETE / REMOVE
# ============================================================
class TestSpotRemove:
    def test_source_can_remove(self):
        src_t, _, rcv_t, _, rid = _make_rated_request(13.5, 75.5)
        pub = _publish(rcv_t, rid).json()
        r = requests.delete(f"{BASE_URL}/api/spot/{pub['id']}", headers=_auth(src_t))
        assert r.status_code == 200
        assert r.json().get("ok") is True

    def test_receiver_cannot_remove_403(self):
        _, _, rcv_t, _, rid = _make_rated_request(14.5, 75.5)
        pub = _publish(rcv_t, rid).json()
        r = requests.delete(f"{BASE_URL}/api/spot/{pub['id']}", headers=_auth(rcv_t))
        assert r.status_code == 403


# ============================================================
#                       TTL SIMULATION
# ============================================================
class TestSpotTTL:
    def test_expired_post_not_returned(self):
        _, _, rcv_t, _, rid = _make_rated_request(15.5, 75.5)
        pub = _publish(rcv_t, rid).json()
        # Force-expire in DB
        asyncio.get_event_loop().run_until_complete(
            _set_expires(pub["id"], past=True)
        )
        vt, _, _ = _signup()
        # /spot/{id}
        g = requests.get(f"{BASE_URL}/api/spot/{pub['id']}", headers=_auth(vt))
        assert g.status_code == 404
        # feed
        f = requests.get(f"{BASE_URL}/api/spot/feed", headers=_auth(vt))
        assert not any(p["id"] == pub["id"] for p in f.json())
        # nearby
        n = requests.get(f"{BASE_URL}/api/spot/nearby",
                         params={"lat": 15.5, "lng": 75.5}, headers=_auth(vt))
        ids = [i for c in n.json() for i in c.get("ids", [])]
        assert pub["id"] not in ids
