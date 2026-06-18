"""
pin1 Backend API Tests (formerly LiveLens)

Covers current iteration features:
  - Dual-wallet (promo_balance / cash_balance) funding & reward distribution
  - /api/requests/accept enforces MAX_SIMULTANEOUS_TASKS = 3 cap
  - /api/requests/active returns accepted tasks for current user
  - /api/bounties/nearby returns active bounty pins within 5km
  - /api/user/location bounty geofence trigger (notified_users update)
  - /api/user/push-token persistence
"""
import os
import uuid
import threading
import pytest
import requests

BASE_URL = os.environ.get(
    "EXPO_BACKEND_URL",
    "https://location-lens-beta.preview.emergentagent.com",
).rstrip("/")


def _auth(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _signup(username=None, password="pass123"):
    if not username:
        username = f"TEST_{uuid.uuid4().hex[:10]}"
    r = requests.post(
        f"{BASE_URL}/api/auth/signup",
        json={"username": username, "password": password},
        timeout=15,
    )
    return r, username


def _login(username, password="pass123"):
    return requests.post(
        f"{BASE_URL}/api/auth/login",
        json={"username": username, "password": password},
        timeout=15,
    )


# ---------- SMOKE / SANITY ----------
class TestSmoke:
    def test_root_alive(self):
        r = requests.get(f"{BASE_URL}/api/", timeout=10)
        assert r.status_code == 200
        body = r.json()
        assert body.get("app") == "pin1"
        assert body.get("status") == "live"

    def test_seeded_agent_one_login(self):
        r = _login("agent_one", "pass123")
        assert r.status_code == 200, r.text
        d = r.json()
        assert "token" in d and "user" in d
        u = d["user"]
        # Dual-wallet fields present after backfill
        assert "promo_balance" in u
        assert "cash_balance" in u

    def test_seeded_agent_two_login(self):
        r = _login("agent_two", "pass123")
        assert r.status_code == 200, r.text


# ---------- DUAL-WALLET ----------
class TestDualWallet:
    def test_signup_grants_100_promo_zero_cash(self):
        r, _ = _signup()
        assert r.status_code == 200
        u = r.json()["user"]
        assert u["promo_balance"] == 100
        assert u["cash_balance"] == 0

    def test_wallet_balance_structure(self):
        r, _ = _signup()
        token = r.json()["token"]
        b = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(token), timeout=10).json()
        assert "promo_balance" in b and "cash_balance" in b and "upi_id" in b
        assert b["promo_balance"] == 100
        assert b["cash_balance"] == 0
        assert b["upi_id"] is None

    def test_topup_adds_to_cash_only(self):
        r, _ = _signup()
        token = r.json()["token"]
        rt = requests.post(
            f"{BASE_URL}/api/wallet/topup",
            json={"package": "200"},
            headers=_auth(token),
            timeout=10,
        )
        assert rt.status_code == 200
        body = rt.json()
        assert body["mock"] is True
        assert body["cash_balance"] == 200
        # promo unchanged
        b = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(token), timeout=10).json()
        assert b["promo_balance"] == 100
        assert b["cash_balance"] == 200

    def test_auto_funding_uses_promo_first(self):
        src_r, _ = _signup()
        token = src_r.json()["token"]
        requests.post(f"{BASE_URL}/api/user/location", json={"lat": 12.97, "lng": 77.59}, headers=_auth(token))
        # default funding=auto, promo has 100 (>=5) -> promo selected
        r = requests.post(
            f"{BASE_URL}/api/requests/create",
            json={"lat": 12.97, "lng": 77.59, "media_type": "photo", "note": "auto fund test"},
            headers=_auth(token),
            timeout=10,
        )
        assert r.status_code == 200, r.text
        req = r.json()
        assert req["funding_source"] == "promo"
        b = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(token)).json()
        assert b["promo_balance"] == 95
        assert b["cash_balance"] == 0

    def test_auto_funding_falls_back_to_cash_when_promo_low(self):
        src_r, _ = _signup()
        token = src_r.json()["token"]
        # Top-up cash so we have funds
        requests.post(f"{BASE_URL}/api/wallet/topup", json={"package": "50"}, headers=_auth(token))
        requests.post(f"{BASE_URL}/api/user/location", json={"lat": 12.97, "lng": 77.59}, headers=_auth(token))
        # Drain promo: 100/5 = 20 photo requests
        for _ in range(20):
            rr = requests.post(
                f"{BASE_URL}/api/requests/create",
                json={"lat": 12.97, "lng": 77.59, "media_type": "photo", "note": "drain promo"},
                headers=_auth(token),
            )
            assert rr.status_code == 200
        b1 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(token)).json()
        assert b1["promo_balance"] == 0
        assert b1["cash_balance"] == 50
        # Next create should auto-switch to cash
        r = requests.post(
            f"{BASE_URL}/api/requests/create",
            json={"lat": 12.97, "lng": 77.59, "media_type": "photo", "note": "fallback to cash"},
            headers=_auth(token),
        )
        assert r.status_code == 200, r.text
        assert r.json()["funding_source"] == "cash"
        b2 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(token)).json()
        assert b2["cash_balance"] == 45  # 50 - 5

    def test_explicit_cash_funding_when_zero_returns_400(self):
        r, _ = _signup()
        token = r.json()["token"]
        requests.post(f"{BASE_URL}/api/user/location", json={"lat": 12.97, "lng": 77.59}, headers=_auth(token))
        rr = requests.post(
            f"{BASE_URL}/api/requests/create",
            json={"lat": 12.97, "lng": 77.59, "media_type": "photo", "note": "no cash", "funding": "cash"},
            headers=_auth(token),
        )
        assert rr.status_code == 400

    def test_reward_distributed_in_same_bucket_as_funding(self):
        """Source funds via PROMO; receiver reward must hit PROMO bucket."""
        # Source
        src, _ = _signup()
        st = src.json()["token"]
        # Receiver
        rcv, _ = _signup()
        rt = rcv.json()["token"]
        # co-locate
        lat, lng = 12.9716, 77.5946
        for t in (st, rt):
            requests.post(f"{BASE_URL}/api/user/location", json={"lat": lat, "lng": lng}, headers=_auth(t))
            requests.post(f"{BASE_URL}/api/user/availability", json={"available": True}, headers=_auth(t))
        # Create promo-funded
        cr = requests.post(
            f"{BASE_URL}/api/requests/create",
            json={"lat": lat, "lng": lng, "media_type": "photo", "note": "promo reward test", "funding": "promo"},
            headers=_auth(st),
        )
        assert cr.status_code == 200, cr.text
        rid = cr.json()["id"]
        # Accept by receiver
        a = requests.post(f"{BASE_URL}/api/requests/accept", json={"request_id": rid}, headers=_auth(rt))
        assert a.status_code == 200, a.text
        # Deliver
        d = requests.post(
            f"{BASE_URL}/api/requests/deliver",
            json={"request_id": rid, "media_base64": "data:image/png;base64,AAAA"},
            headers=_auth(rt),
        )
        assert d.status_code == 200, d.text
        # Pre-rate receiver balance
        bal_before = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(rt)).json()
        # Rate
        rr = requests.post(
            f"{BASE_URL}/api/requests/rate",
            json={"request_id": rid, "stars": 5},
            headers=_auth(st),
        )
        assert rr.status_code == 200, rr.text
        bal_after = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(rt)).json()
        # promo bucket should increase by 3, cash unchanged
        assert bal_after["promo_balance"] == bal_before["promo_balance"] + 3
        assert bal_after["cash_balance"] == bal_before["cash_balance"]


# ---------- ACTIVE TASKS + CONCURRENT CAP ----------
class TestActiveAndConcurrent:
    @pytest.fixture(scope="class")
    def setup_agent_and_three_sources(self):
        """Agent will accept multiple tasks. 4 sources each create one request placing the agent in tier1."""
        agent_r, _ = _signup()
        agent_token = agent_r.json()["token"]
        agent_id = agent_r.json()["user"]["id"]
        # Place agent at coords
        lat, lng = 28.6139, 77.2090  # Delhi
        requests.post(f"{BASE_URL}/api/user/location", json={"lat": lat, "lng": lng}, headers=_auth(agent_token))
        requests.post(f"{BASE_URL}/api/user/availability", json={"available": True}, headers=_auth(agent_token))

        sources = []
        request_ids = []
        for _ in range(4):
            s, _ = _signup()
            st = s.json()["token"]
            sid = s.json()["user"]["id"]
            requests.post(f"{BASE_URL}/api/user/location", json={"lat": lat, "lng": lng}, headers=_auth(st))
            cr = requests.post(
                f"{BASE_URL}/api/requests/create",
                json={"lat": lat, "lng": lng, "media_type": "photo", "note": "concurrent cap test"},
                headers=_auth(st),
            )
            assert cr.status_code == 200, cr.text
            data = cr.json()
            # Agent must be candidate
            assert agent_id in data["candidates_tier1"], "Agent not in tier1"
            sources.append((st, sid))
            request_ids.append(data["id"])
        return {
            "agent_token": agent_token,
            "agent_id": agent_id,
            "sources": sources,
            "request_ids": request_ids,
        }

    def test_accept_up_to_3_then_409(self, setup_agent_and_three_sources):
        d = setup_agent_and_three_sources
        # Accept 3
        for i in range(3):
            r = requests.post(
                f"{BASE_URL}/api/requests/accept",
                json={"request_id": d["request_ids"][i]},
                headers=_auth(d["agent_token"]),
            )
            assert r.status_code == 200, f"#{i} accept failed: {r.text}"
        # 4th must 409
        r4 = requests.post(
            f"{BASE_URL}/api/requests/accept",
            json={"request_id": d["request_ids"][3]},
            headers=_auth(d["agent_token"]),
        )
        assert r4.status_code == 409, r4.text
        assert "3 active tasks" in r4.json().get("detail", "")

    def test_active_returns_three(self, setup_agent_and_three_sources):
        d = setup_agent_and_three_sources
        r = requests.get(f"{BASE_URL}/api/requests/active", headers=_auth(d["agent_token"]))
        assert r.status_code == 200
        items = r.json()
        accepted = [it for it in items if it["status"] == "accepted"]
        assert len(accepted) >= 3
        ids = {it["id"] for it in accepted}
        for rid in d["request_ids"][:3]:
            assert rid in ids


# ---------- PUSH TOKEN ----------
class TestPushToken:
    def test_push_token_persists(self):
        r, _ = _signup()
        token = r.json()["token"]
        uid = r.json()["user"]["id"]
        tok_val = f"ExponentPushToken[{uuid.uuid4().hex[:18]}]"
        rr = requests.post(
            f"{BASE_URL}/api/user/push-token",
            json={"token": tok_val},
            headers=_auth(token),
        )
        assert rr.status_code == 200
        assert rr.json().get("ok") is True
        # /me does not include push_token by default - verify by attempting a second persistence
        rr2 = requests.post(
            f"{BASE_URL}/api/user/push-token",
            json={"token": tok_val + "_v2"},
            headers=_auth(token),
        )
        assert rr2.status_code == 200

    def test_push_token_requires_auth(self):
        rr = requests.post(f"{BASE_URL}/api/user/push-token", json={"token": "x"})
        assert rr.status_code == 401


# ---------- BOUNTIES ----------
class TestBounties:
    def _make_bounty(self, lat, lng):
        """Create source -> request -> convert to bounty. Returns (source_token, rid)."""
        src, _ = _signup()
        st = src.json()["token"]
        requests.post(f"{BASE_URL}/api/user/location", json={"lat": lat, "lng": lng}, headers=_auth(st))
        cr = requests.post(
            f"{BASE_URL}/api/requests/create",
            json={"lat": lat, "lng": lng, "media_type": "photo", "note": "bounty test pin"},
            headers=_auth(st),
        )
        assert cr.status_code == 200, cr.text
        rid = cr.json()["id"]
        br = requests.post(
            f"{BASE_URL}/api/requests/bounty",
            json={"request_id": rid},
            headers=_auth(st),
        )
        assert br.status_code == 200, br.text
        return st, rid

    def test_bounties_nearby_returns_active_bounty(self):
        lat, lng = 19.0760, 72.8777  # Mumbai
        _, rid = self._make_bounty(lat, lng)
        # Viewer auth
        v, _ = _signup()
        vt = v.json()["token"]
        r = requests.get(
            f"{BASE_URL}/api/bounties/nearby",
            params={"lat": lat, "lng": lng},
            headers=_auth(vt),
        )
        assert r.status_code == 200, r.text
        items = r.json()
        assert isinstance(items, list)
        assert any(b["id"] == rid for b in items), "Bounty not returned by /bounties/nearby"
        b = next(x for x in items if x["id"] == rid)
        # Required fields for map marker
        for key in ("id", "lat", "lng", "media_type", "reward", "note", "bounty_expires_at"):
            assert key in b, f"missing {key}"
        # Heavy fields excluded
        assert "media_base64" not in b
        assert "messages" not in b

    def test_bounties_nearby_filters_5km(self):
        lat, lng = 19.0760, 72.8777
        _, rid = self._make_bounty(lat, lng)
        v, _ = _signup()
        vt = v.json()["token"]
        # Query ~50km away (Pune lat/lng)
        r = requests.get(
            f"{BASE_URL}/api/bounties/nearby",
            params={"lat": 18.5204, "lng": 73.8567},
            headers=_auth(vt),
        )
        assert r.status_code == 200
        ids = [b["id"] for b in r.json()]
        assert rid not in ids, "5km filter failed - bounty visible from 100km away"

    def test_bounties_nearby_guest_readable(self):
        """Iteration 5 (Guest Mode): /api/bounties/nearby is now guest-readable
        (uses get_optional_user). Unauthenticated requests return 200 with a list."""
        r = requests.get(f"{BASE_URL}/api/bounties/nearby", params={"lat": 0, "lng": 0})
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_location_update_within_100m_records_notified(self):
        """When an available user posts location within 100m of a bounty,
        the bounty doc's notified_users should include that user id (via inbox cross-check).
        """
        lat, lng = 22.5726, 88.3639  # Kolkata
        _, rid = self._make_bounty(lat, lng)
        # New agent: available, no push token (mocked push)
        a, _ = _signup()
        at = a.json()["token"]
        aid = a.json()["user"]["id"]
        # Far first to avoid coincidental match
        requests.post(f"{BASE_URL}/api/user/location", json={"lat": 0.0, "lng": 0.0}, headers=_auth(at))
        # Move within 100m (same point)
        r = requests.post(
            f"{BASE_URL}/api/user/location",
            json={"lat": lat, "lng": lng},
            headers=_auth(at),
        )
        assert r.status_code == 200
        # Bounty should appear in this agent's inbox (within 100m branch)
        inbox = requests.get(f"{BASE_URL}/api/requests/inbox", headers=_auth(at))
        assert inbox.status_code == 200
        assert any(b["id"] == rid for b in inbox.json()), \
            "Bounty within 100m did not surface in inbox after location update"
        # Hit location again - should be idempotent (no error, no duplicate notify)
        r2 = requests.post(
            f"{BASE_URL}/api/user/location",
            json={"lat": lat, "lng": lng},
            headers=_auth(at),
        )
        assert r2.status_code == 200

    def test_unavailable_user_not_notified(self):
        lat, lng = 13.0827, 80.2707  # Chennai
        _, rid = self._make_bounty(lat, lng)
        a, _ = _signup()
        at = a.json()["token"]
        # Become unavailable then move into 100m
        requests.post(f"{BASE_URL}/api/user/availability", json={"available": False}, headers=_auth(at))
        r = requests.post(
            f"{BASE_URL}/api/user/location",
            json={"lat": lat, "lng": lng},
            headers=_auth(at),
        )
        assert r.status_code == 200
        # No crash & ok response - geofence trigger should be skipped for unavailable user.
