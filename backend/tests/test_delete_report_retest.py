"""
Retest of two backend fixes for Delete Account + User Report:
  (1) HIGH  - /api/spot/publish must persist receiver_username on new posts,
              and one-time backfill on legacy rows for the same receiver.
  (2) MEDIUM - /api/user/delete-account must guard on active requests using
              the correct status list ['pending','accepted','delivered'] and
              the correct field (source_id), and must anonymize
              requests.source_username where source_id==uid.
"""
import os
import uuid
import base64
import requests
import pytest
from datetime import datetime, timezone, timedelta
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "").rstrip("/")
assert BASE_URL, "EXPO_PUBLIC_BACKEND_URL not set"
API = f"{BASE_URL}/api"

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]

mc = MongoClient(MONGO_URL)
db = mc[DB_NAME]


# --------------------------- helpers --------------------------- #
def signup(country="IN"):
    username = f"TEST_{uuid.uuid4().hex[:8]}"
    r = requests.post(f"{API}/auth/signup", json={
        "username": username, "password": "pass123", "country_code": country,
    }, timeout=15)
    assert r.status_code == 200, f"signup failed: {r.status_code} {r.text}"
    d = r.json()
    return d["user"], d["token"], username


def auth_headers(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _fake_media_dataurl():
    px = base64.b64encode(bytes.fromhex(
        "89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA63FCCF00000003010100181D0A6E0000000049454E44AE426082"
    )).decode()
    return f"data:image/png;base64,{px}"


# --------------------------- FIX #1: spot_publish persists receiver_username --------------------------- #
class TestSpotPublishReceiverUsername:
    """After a fresh /api/spot/publish call, the returned post AND
    /spot/feed must include receiver_username set to the poster's username."""

    def _seed_rated_request(self, source_id, receiver_id, receiver_username):
        """Directly seed a fully-rated request in DB so /spot/publish's
        prerequisites are met without depending on OpenAI moderation."""
        rid = str(uuid.uuid4())
        now = datetime.now(timezone.utc)
        db.requests.insert_one({
            "id": rid,
            "source_id": source_id, "source_username": "TEST_src",
            "accepted_by": receiver_id, "accepted_by_username": receiver_username,
            "lat": 12.9716, "lng": 77.5946,
            "media_type": "photo", "note": "TEST retest note",
            "cost": 2, "reward": 1,
            "funding_source": "promo",
            "radius_m": 100,
            "status": "rated",
            "candidates_tier1": [], "candidates_tier2": [], "tier": 1,
            "media_base64": _fake_media_dataurl(),
            "messages": [], "rating": 5,
            "bounty": False,
            "created_at": now.isoformat(),
            "expires_at": (now + timedelta(hours=12)).isoformat(),
            "delivered_at": now.isoformat(),
            "resolved_at": now.isoformat(),
            "auto_resolved": False,
        })
        return rid

    def test_publish_returns_receiver_username_and_feed_exposes_it(self):
        source, tokenS, _ = signup()
        receiver, tokenR, rx_uname = signup()
        rid = self._seed_rated_request(source["id"], receiver["id"], rx_uname)

        # Publish as receiver
        r = requests.post(f"{API}/spot/publish",
                          headers=auth_headers(tokenR),
                          json={"request_id": rid, "caption": "TEST spot retest"},
                          timeout=20)
        assert r.status_code == 200, r.text
        post = r.json()
        assert "receiver_username" in post, f"missing key. Got: {list(post.keys())}"
        assert post["receiver_username"] == rx_uname, \
            f"expected {rx_uname}, got {post.get('receiver_username')}"
        assert post.get("receiver_id") == receiver["id"]
        # Guard: must not be the sentinel from anonymized rows
        assert not str(post["receiver_username"]).startswith("deleted_user_")

        spot_id = post["id"]

        # Confirm DB doc has receiver_username persisted
        doc = db.spot_posts.find_one({"id": spot_id}, {"_id": 0})
        assert doc is not None
        assert doc.get("receiver_username") == rx_uname

        # /api/spot/feed exposes it
        r2 = requests.get(f"{API}/spot/feed", headers=auth_headers(tokenS), timeout=15)
        assert r2.status_code == 200
        feed = r2.json()
        mine = [p for p in feed if p.get("id") == spot_id]
        assert mine, "expected published spot in /spot/feed"
        assert mine[0]["receiver_username"] == rx_uname
        assert mine[0]["receiver_id"] == receiver["id"]

        # cleanup
        db.spot_posts.delete_one({"id": spot_id})
        db.requests.delete_one({"id": rid})

    def test_publish_backfills_legacy_rows_for_same_receiver(self):
        source, tokenS, _ = signup()
        receiver, tokenR, rx_uname = signup()

        # Insert 2 legacy spot_posts for this receiver WITHOUT receiver_username field
        legacy_ids = []
        now = datetime.now(timezone.utc)
        for _ in range(2):
            sid = str(uuid.uuid4())
            legacy_ids.append(sid)
            db.spot_posts.insert_one({
                "id": sid,
                "request_id": str(uuid.uuid4()),
                "source_id": source["id"],
                "receiver_id": receiver["id"],
                # NOTE: receiver_username intentionally omitted
                "lat": 12.9716, "lng": 77.5946,
                "media_type": "photo",
                "media_base64": _fake_media_dataurl(),
                "caption": "TEST legacy",
                "created_at": now.isoformat(),
                "expires_at": (now + timedelta(hours=24)).isoformat(),
                "reactions": {"fire": [], "love": [], "eyes": [], "wow": [], "pin": []},
                "view_count": 0, "flag_count": 0, "flagged_by": [], "removed": False,
                "bonus_awarded": False,
            })
        # sanity - field missing
        for sid in legacy_ids:
            d = db.spot_posts.find_one({"id": sid})
            assert "receiver_username" not in d, "seed failed – field should be missing"

        # Publish a NEW spot as the same receiver – this should also backfill legacy rows
        rid = TestSpotPublishReceiverUsername._seed_rated_request(
            self, source["id"], receiver["id"], rx_uname)
        r = requests.post(f"{API}/spot/publish", headers=auth_headers(tokenR),
                          json={"request_id": rid, "caption": "TEST backfill trigger"},
                          timeout=20)
        assert r.status_code == 200, r.text
        new_spot_id = r.json()["id"]

        # Legacy rows should now carry receiver_username
        for sid in legacy_ids:
            d = db.spot_posts.find_one({"id": sid})
            assert d.get("receiver_username") == rx_uname, \
                f"backfill failed on {sid}: {d.get('receiver_username')}"

        # cleanup
        db.spot_posts.delete_many({"id": {"$in": legacy_ids + [new_spot_id]}})
        db.requests.delete_one({"id": rid})


# ---------------- FIX #2: delete-account active-request guard ---------------- #
class TestDeleteAccountActiveRequestGuard:
    def _make_pending_request(self, source_id, source_username, status="pending"):
        rid = str(uuid.uuid4())
        now = datetime.now(timezone.utc)
        db.requests.insert_one({
            "id": rid,
            "source_id": source_id, "source_username": source_username,
            "accepted_by": None, "accepted_by_username": None,
            "lat": 12.9716, "lng": 77.5946,
            "media_type": "photo", "note": "TEST guard note",
            "cost": 2, "reward": 1,
            "funding_source": "promo",
            "radius_m": 100,
            "status": status,
            "candidates_tier1": [], "candidates_tier2": [], "tier": 1,
            "media_base64": None,
            "messages": [], "rating": None,
            "bounty": False,
            "created_at": now.isoformat(),
            "expires_at": (now + timedelta(hours=12)).isoformat(),
        })
        return rid

    @pytest.mark.parametrize("status", ["pending", "accepted", "delivered"])
    def test_active_source_request_blocks_delete(self, status):
        u, token, uname = signup()
        rid = self._make_pending_request(u["id"], uname, status=status)
        r = requests.post(f"{API}/user/delete-account",
                          headers=auth_headers(token),
                          json={"confirmation": "delete my account"}, timeout=15)
        assert r.status_code == 400, f"[{status}] expected 400 got {r.status_code}: {r.text}"
        detail = r.json().get("detail", "").lower()
        assert "active requests" in detail, f"expected 'active requests' in error, got: {detail}"

        # cleanup
        db.requests.delete_one({"id": rid})
        db.users.delete_one({"id": u["id"]})

    def test_no_active_requests_returns_anonymized(self):
        u, token, _ = signup()
        # Insert a COMPLETED request (rated) - should not block delete
        now = datetime.now(timezone.utc)
        rid = str(uuid.uuid4())
        db.requests.insert_one({
            "id": rid,
            "source_id": u["id"], "source_username": "TEST_src_done",
            "lat": 0, "lng": 0, "media_type": "photo", "note": "TEST done",
            "cost": 2, "reward": 1, "funding_source": "promo",
            "radius_m": 100, "status": "rated",
            "candidates_tier1": [], "candidates_tier2": [], "tier": 1,
            "messages": [], "rating": 5, "bounty": False,
            "created_at": now.isoformat(),
            "expires_at": (now + timedelta(hours=12)).isoformat(),
        })
        r = requests.post(f"{API}/user/delete-account",
                          headers=auth_headers(token),
                          json={"confirmation": "delete my account"}, timeout=15)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("mode") == "anonymized"
        assert d.get("deleted") is True

        # requests.source_username should be anonymized where source_id==uid
        after = db.requests.find_one({"id": rid})
        assert after is not None, "request should be retained, not deleted"
        assert after.get("source_username", "").startswith("deleted_user_"), \
            f"expected anonymized source_username, got: {after.get('source_username')}"

        db.requests.delete_one({"id": rid})
        db.users.delete_one({"id": u["id"]})

    def test_anonymize_updates_requests_by_source_id(self):
        """After anonymization, ALL requests where source_id==uid must have
        source_username replaced by the anonymous name (regardless of status)."""
        u, token, uname = signup()
        # Seed multiple historical requests (rated so they don't block)
        rids = []
        now = datetime.now(timezone.utc)
        for _ in range(3):
            rid = str(uuid.uuid4())
            rids.append(rid)
            db.requests.insert_one({
                "id": rid, "source_id": u["id"], "source_username": uname,
                "lat": 0, "lng": 0, "media_type": "photo", "note": "TEST hist",
                "cost": 2, "reward": 1, "funding_source": "promo",
                "radius_m": 100, "status": "rated",
                "candidates_tier1": [], "candidates_tier2": [], "tier": 1,
                "messages": [], "rating": 5, "bounty": False,
                "created_at": now.isoformat(),
                "expires_at": (now + timedelta(hours=12)).isoformat(),
            })
        r = requests.post(f"{API}/user/delete-account",
                          headers=auth_headers(token),
                          json={"confirmation": "delete my account"}, timeout=15)
        assert r.status_code == 200, r.text

        anon = db.users.find_one({"id": u["id"]})["username"]
        assert anon.startswith("deleted_user_")

        for rid in rids:
            row = db.requests.find_one({"id": rid})
            assert row["source_username"] == anon, \
                f"source_username not anonymized: expected {anon}, got {row['source_username']}"

        db.requests.delete_many({"id": {"$in": rids}})
        db.users.delete_one({"id": u["id"]})


# --------------------------- cleanup --------------------------- #
@pytest.fixture(scope="module", autouse=True)
def cleanup_module():
    yield
    db.users.delete_many({"username": {"$regex": "^TEST_"}})
    db.users.delete_many({"deleted": True})
    db.requests.delete_many({"note": {"$regex": "^TEST"}})
    db.spot_posts.delete_many({"caption": {"$regex": "^TEST"}})
    db.user_reports.delete_many({})
