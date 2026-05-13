"""
LiveLens Backend API Tests
Covers: Auth, User, Requests lifecycle (create→accept→deliver→rate), Wallet, Race condition
"""
import os
import uuid
import time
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
        username = f"TEST_{uuid.uuid4().hex[:8]}"
    r = requests.post(f"{BASE_URL}/api/auth/signup", json={"username": username, "password": password})
    return r, username


# ---------- AUTH TESTS ----------
class TestAuth:
    def test_signup_creates_user_with_100_credits(self):
        r, uname = _signup()
        assert r.status_code == 200, r.text
        data = r.json()
        assert "token" in data and isinstance(data["token"], str)
        assert "user" in data
        u = data["user"]
        assert u["username"] == uname
        assert u["credits"] == 100
        assert u["rating_avg"] == 5.0
        assert "_id" not in u
        assert "hashed_password" not in u

    def test_signup_duplicate_returns_400(self):
        uname = f"TEST_{uuid.uuid4().hex[:8]}"
        r1, _ = _signup(uname)
        assert r1.status_code == 200
        r2 = requests.post(f"{BASE_URL}/api/auth/signup", json={"username": uname, "password": "pass123"})
        assert r2.status_code == 400

    def test_signup_short_password_rejected(self):
        r = requests.post(f"{BASE_URL}/api/auth/signup", json={"username": f"TEST_{uuid.uuid4().hex[:6]}", "password": "abc"})
        assert r.status_code == 422

    def test_login_success_existing_user(self):
        # Use pre-seeded agent_one
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"username": "agent_one", "password": "pass123"})
        assert r.status_code == 200, r.text
        data = r.json()
        assert "token" in data and "user" in data
        assert data["user"]["username"] == "agent_one"
        assert "hashed_password" not in data["user"]

    def test_login_invalid_password_401(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"username": "agent_one", "password": "wrong_pw"})
        assert r.status_code == 401

    def test_login_nonexistent_user_401(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"username": "no_such_user_xyz", "password": "pass123"})
        assert r.status_code == 401

    def test_me_requires_auth(self):
        r = requests.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 401

    def test_me_with_valid_token(self):
        signup_r, uname = _signup()
        token = signup_r.json()["token"]
        r = requests.get(f"{BASE_URL}/api/auth/me", headers=_auth(token))
        assert r.status_code == 200
        assert r.json()["username"] == uname

    def test_me_with_invalid_token_401(self):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers=_auth("bad.token.value"))
        assert r.status_code == 401


# ---------- USER TESTS ----------
class TestUser:
    def test_update_location_persists(self):
        signup_r, _ = _signup()
        token = signup_r.json()["token"]
        r = requests.post(f"{BASE_URL}/api/user/location", json={"lat": 12.97, "lng": 77.59}, headers=_auth(token))
        assert r.status_code == 200
        assert r.json()["ok"] is True
        # Verify via /me
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_auth(token)).json()
        assert me["lat"] == 12.97
        assert me["lng"] == 77.59

    def test_update_availability_toggle(self):
        signup_r, _ = _signup()
        token = signup_r.json()["token"]
        r = requests.post(f"{BASE_URL}/api/user/availability", json={"available": False}, headers=_auth(token))
        assert r.status_code == 200
        assert r.json()["available"] is False
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_auth(token)).json()
        assert me["available"] is False


# ---------- REQUEST LIFECYCLE ----------
class TestRequestLifecycle:
    """Full create → accept → deliver → rate flow with escrow + rating."""

    @pytest.fixture(scope="class")
    def actors(self):
        """Create source + two nearby receivers."""
        # Source
        src_r, src_name = _signup()
        src_token = src_r.json()["token"]
        src_id = src_r.json()["user"]["id"]

        # Receiver 1
        r1, r1_name = _signup()
        r1_token = r1.json()["token"]
        r1_id = r1.json()["user"]["id"]

        # Receiver 2
        r2, r2_name = _signup()
        r2_token = r2.json()["token"]
        r2_id = r2.json()["user"]["id"]

        # All set location near (12.9716, 77.5946); receivers within 50m
        lat, lng = 12.9716, 77.5946
        for t in (src_token, r1_token, r2_token):
            requests.post(f"{BASE_URL}/api/user/location", json={"lat": lat, "lng": lng}, headers=_auth(t))
            requests.post(f"{BASE_URL}/api/user/availability", json={"available": True}, headers=_auth(t))

        return {
            "src_token": src_token, "src_id": src_id,
            "r1_token": r1_token, "r1_id": r1_id, "r1_name": r1_name,
            "r2_token": r2_token, "r2_id": r2_id, "r2_name": r2_name,
            "lat": lat, "lng": lng,
        }

    def test_create_photo_request_deducts_5_credits(self, actors):
        # Pre balance
        bal_before = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(actors["src_token"])).json()["credits"]
        r = requests.post(f"{BASE_URL}/api/requests/create",
                          json={"lat": actors["lat"], "lng": actors["lng"], "media_type": "photo", "note": "test photo"},
                          headers=_auth(actors["src_token"]))
        assert r.status_code == 200, r.text
        req = r.json()
        assert req["cost"] == 5
        assert req["reward"] == 3
        assert req["status"] == "pending"
        assert req["media_type"] == "photo"
        assert isinstance(req["candidates_tier1"], list)
        # Both r1 & r2 should be candidates (tier1 since <=3)
        assert actors["r1_id"] in req["candidates_tier1"]
        assert actors["r2_id"] in req["candidates_tier1"]
        # Balance reduced by 5
        bal_after = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(actors["src_token"])).json()["credits"]
        assert bal_after == bal_before - 5
        actors["request_id"] = req["id"]

    def test_video_cost_10(self, actors):
        r = requests.post(f"{BASE_URL}/api/requests/create",
                          json={"lat": actors["lat"], "lng": actors["lng"], "media_type": "video"},
                          headers=_auth(actors["src_token"]))
        assert r.status_code == 200
        assert r.json()["cost"] == 10
        assert r.json()["reward"] == 5

    def test_inbox_shows_pending_for_tier1(self, actors):
        r = requests.get(f"{BASE_URL}/api/requests/inbox", headers=_auth(actors["r1_token"]))
        assert r.status_code == 200
        items = r.json()
        assert any(it["id"] == actors["request_id"] for it in items), "Request not visible in tier1 inbox"

    def test_my_requests_lists_source_request(self, actors):
        r = requests.get(f"{BASE_URL}/api/requests/my", headers=_auth(actors["src_token"]))
        assert r.status_code == 200
        ids = [it["id"] for it in r.json()]
        assert actors["request_id"] in ids

    def test_accept_request_succeeds(self, actors):
        r = requests.post(f"{BASE_URL}/api/requests/accept",
                          json={"request_id": actors["request_id"]},
                          headers=_auth(actors["r1_token"]))
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["status"] == "accepted"
        assert body["accepted_by"] == actors["r1_id"]

    def test_second_accept_returns_409(self, actors):
        r = requests.post(f"{BASE_URL}/api/requests/accept",
                          json={"request_id": actors["request_id"]},
                          headers=_auth(actors["r2_token"]))
        assert r.status_code == 409

    def test_active_requests_for_receiver(self, actors):
        r = requests.get(f"{BASE_URL}/api/requests/active", headers=_auth(actors["r1_token"]))
        assert r.status_code == 200
        ids = [it["id"] for it in r.json()]
        assert actors["request_id"] in ids

    def test_deliver_by_non_accepter_403(self, actors):
        r = requests.post(f"{BASE_URL}/api/requests/deliver",
                          json={"request_id": actors["request_id"], "media_base64": "data:image/png;base64,AAA"},
                          headers=_auth(actors["r2_token"]))
        assert r.status_code == 403

    def test_deliver_by_accepter_succeeds(self, actors):
        r = requests.post(f"{BASE_URL}/api/requests/deliver",
                          json={"request_id": actors["request_id"], "media_base64": "data:image/png;base64,AAA"},
                          headers=_auth(actors["r1_token"]))
        assert r.status_code == 200
        assert r.json()["ok"] is True

    def test_rate_by_non_source_403(self, actors):
        r = requests.post(f"{BASE_URL}/api/requests/rate",
                          json={"request_id": actors["request_id"], "stars": 5},
                          headers=_auth(actors["r1_token"]))
        assert r.status_code == 403

    def test_rate_releases_credits_and_updates_rating(self, actors):
        # Receiver balance before
        bal_before = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(actors["r1_token"])).json()["credits"]
        r = requests.post(f"{BASE_URL}/api/requests/rate",
                          json={"request_id": actors["request_id"], "stars": 4},
                          headers=_auth(actors["src_token"]))
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["ok"] is True
        assert "new_rating_avg" in body
        # Receiver got +3 (photo reward)
        bal_after = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(actors["r1_token"])).json()["credits"]
        assert bal_after == bal_before + 3, f"Expected +3 reward, got {bal_after - bal_before}"
        # Request status now 'rated'
        rq = requests.get(f"{BASE_URL}/api/requests/{actors['request_id']}", headers=_auth(actors["src_token"])).json()
        assert rq["status"] == "rated"
        assert rq["rating"] == 4
        # Rating avg updated on receiver: started at 5.0 (count 0), one rating of 4 → 4.0
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_auth(actors["r1_token"])).json()
        assert me["rating_count"] == 1
        assert abs(me["rating_avg"] - 4.0) < 0.001
        assert me["tasks_done"] == 1

    def test_rate_undelivered_400(self, actors):
        # Create new request, do not deliver, try to rate
        cr = requests.post(f"{BASE_URL}/api/requests/create",
                           json={"lat": actors["lat"], "lng": actors["lng"], "media_type": "photo"},
                           headers=_auth(actors["src_token"])).json()
        r = requests.post(f"{BASE_URL}/api/requests/rate",
                          json={"request_id": cr["id"], "stars": 5},
                          headers=_auth(actors["src_token"]))
        assert r.status_code == 400


# ---------- INSUFFICIENT CREDITS ----------
class TestInsufficientCredits:
    def test_insufficient_credits_blocks_create(self):
        signup_r, _ = _signup()
        token = signup_r.json()["token"]
        requests.post(f"{BASE_URL}/api/user/location", json={"lat": 1.0, "lng": 1.0}, headers=_auth(token))
        # Drain credits: 100/5 = 20 photo requests possible. Make 21st fail.
        for _ in range(20):
            r = requests.post(f"{BASE_URL}/api/requests/create",
                              json={"lat": 1.0, "lng": 1.0, "media_type": "photo"},
                              headers=_auth(token))
            assert r.status_code == 200
        r = requests.post(f"{BASE_URL}/api/requests/create",
                          json={"lat": 1.0, "lng": 1.0, "media_type": "photo"},
                          headers=_auth(token))
        assert r.status_code == 400


# ---------- GEO FILTERING ----------
class TestGeoFiltering:
    def test_far_user_not_candidate(self):
        # source
        src_r, _ = _signup()
        src_token = src_r.json()["token"]
        # far receiver (~10km away)
        far_r, _ = _signup()
        far_token = far_r.json()["token"]
        far_id = far_r.json()["user"]["id"]
        requests.post(f"{BASE_URL}/api/user/location", json={"lat": 12.9716, "lng": 77.5946}, headers=_auth(src_token))
        requests.post(f"{BASE_URL}/api/user/location", json={"lat": 13.10, "lng": 77.70}, headers=_auth(far_token))
        cr = requests.post(f"{BASE_URL}/api/requests/create",
                           json={"lat": 12.9716, "lng": 77.5946, "media_type": "photo"},
                           headers=_auth(src_token)).json()
        assert far_id not in cr["candidates_tier1"]
        assert far_id not in cr["candidates_tier2"]


# ---------- RACE CONDITION ----------
class TestRaceCondition:
    def test_concurrent_accepts_only_one_succeeds(self):
        src_r, _ = _signup()
        src_token = src_r.json()["token"]
        a_r, _ = _signup(); a_token = a_r.json()["token"]; a_id = a_r.json()["user"]["id"]
        b_r, _ = _signup(); b_token = b_r.json()["token"]; b_id = b_r.json()["user"]["id"]
        lat, lng = 12.9, 77.5
        for t in (src_token, a_token, b_token):
            requests.post(f"{BASE_URL}/api/user/location", json={"lat": lat, "lng": lng}, headers=_auth(t))
        cr = requests.post(f"{BASE_URL}/api/requests/create",
                           json={"lat": lat, "lng": lng, "media_type": "photo"},
                           headers=_auth(src_token)).json()
        rid = cr["id"]
        results = []

        def _accept(tok):
            res = requests.post(f"{BASE_URL}/api/requests/accept",
                                json={"request_id": rid},
                                headers=_auth(tok))
            results.append(res.status_code)

        t1 = threading.Thread(target=_accept, args=(a_token,))
        t2 = threading.Thread(target=_accept, args=(b_token,))
        t1.start(); t2.start(); t1.join(); t2.join()
        # Exactly one 200 and one 409
        assert sorted(results) == [200, 409], f"Race condition broken: {results}"


# ---------- WALLET ----------
class TestWallet:
    def test_balance_initial_100(self):
        s, _ = _signup()
        token = s.json()["token"]
        r = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(token))
        assert r.status_code == 200
        assert r.json()["credits"] == 100

    def test_transactions_include_signup_bonus(self):
        s, _ = _signup()
        token = s.json()["token"]
        r = requests.get(f"{BASE_URL}/api/wallet/transactions", headers=_auth(token))
        assert r.status_code == 200
        txns = r.json()
        assert any(t["type"] == "signup_bonus" and t["amount"] == 100 for t in txns)

    @pytest.mark.parametrize("pkg,amount", [("50", 50), ("200", 200), ("500", 500)])
    def test_topup_mocked(self, pkg, amount):
        s, _ = _signup()
        token = s.json()["token"]
        before = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(token)).json()["credits"]
        r = requests.post(f"{BASE_URL}/api/wallet/topup", json={"package": pkg}, headers=_auth(token))
        assert r.status_code == 200
        body = r.json()
        assert body["mock"] is True
        assert body["credits"] == before + amount
        # transaction recorded
        txns = requests.get(f"{BASE_URL}/api/wallet/transactions", headers=_auth(token)).json()
        assert any(t["type"] == "topup_mock" and t["amount"] == amount for t in txns)

    def test_topup_invalid_package_422(self):
        s, _ = _signup()
        token = s.json()["token"]
        r = requests.post(f"{BASE_URL}/api/wallet/topup", json={"package": "999"}, headers=_auth(token))
        assert r.status_code == 422
