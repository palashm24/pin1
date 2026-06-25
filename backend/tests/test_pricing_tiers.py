"""
pin1 — Multi-country pricing tier tests (Iteration 6).

Covers:
  - GET /api/pricing/me  (guest, T1 US, T2 BR, unknown→T3)
  - POST /api/auth/signup with country_code (US→T1, missing→IN/T3)
  - POST /api/requests/create cost deducts tier-aware amount (T3=5, T1=6 photo, T1=10 video)
  - POST /api/requests/deliver+rate: T1 photo receiver gets 4cr (NOT 3), platform take 2cr
  - POST /api/requests/extra-media: T1 source charged 6/4 (not hardcoded 5/3)
  - Backwards compat: legacy seeded users (agent_one, agent_two) with no country_code
    still behave as T3 (cost=5, reward=3 for photo).
"""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get(
    "EXPO_BACKEND_URL",
    "https://location-lens-beta.preview.emergentagent.com",
).rstrip("/")


def _auth(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _signup(country_code=None, password="pass123"):
    username = f"TEST_{uuid.uuid4().hex[:10]}"
    body = {"username": username, "password": password}
    if country_code is not None:
        body["country_code"] = country_code
    r = requests.post(f"{BASE_URL}/api/auth/signup", json=body, timeout=15)
    return r, username


def _login(username, password="pass123"):
    return requests.post(
        f"{BASE_URL}/api/auth/login",
        json={"username": username, "password": password},
        timeout=15,
    )


# ----------------- GET /api/pricing/me -----------------
class TestPricingMe:
    def test_guest_returns_t3_inr(self):
        r = requests.get(f"{BASE_URL}/api/pricing/me", timeout=10)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["tier"] == "T3"
        assert d["currency"] == "INR"
        assert d["symbol"] == "₹"
        assert d["photo_cost"] == 5
        assert d["photo_reward"] == 3
        assert d["video_cost"] == 10
        assert d["video_reward"] == 5
        assert d["credit_value"] == 1.0
        assert d["signup_bonus"] == 100

    def test_us_user_returns_t1_usd(self):
        r, _ = _signup(country_code="US")
        assert r.status_code == 200, r.text
        token = r.json()["token"]
        pr = requests.get(f"{BASE_URL}/api/pricing/me", headers=_auth(token), timeout=10)
        assert pr.status_code == 200, pr.text
        d = pr.json()
        assert d["tier"] == "T1"
        assert d["currency"] == "USD"
        assert d["symbol"] == "$"
        assert d["photo_cost"] == 6
        assert d["photo_reward"] == 4
        assert d["video_cost"] == 10
        assert d["video_reward"] == 6
        assert d["credit_value"] == 0.50
        assert d["country_code"] == "US"

    def test_br_user_returns_t2_usd(self):
        r, _ = _signup(country_code="BR")
        assert r.status_code == 200, r.text
        token = r.json()["token"]
        pr = requests.get(f"{BASE_URL}/api/pricing/me", headers=_auth(token), timeout=10).json()
        assert pr["tier"] == "T2"
        assert pr["currency"] == "USD"
        assert pr["photo_cost"] == 5
        assert pr["photo_reward"] == 3
        assert pr["video_cost"] == 10
        assert pr["video_reward"] == 6
        assert pr["credit_value"] == 0.05

    def test_unknown_country_falls_back_to_t3(self):
        # FastAPI validates country_code as 2-char string; "ZZ" is unknown → T3
        r, _ = _signup(country_code="ZZ")
        assert r.status_code == 200, r.text
        token = r.json()["token"]
        pr = requests.get(f"{BASE_URL}/api/pricing/me", headers=_auth(token), timeout=10).json()
        assert pr["tier"] == "T3"
        assert pr["currency"] == "INR"
        assert pr["photo_cost"] == 5

    def test_lowercase_country_normalised(self):
        r, _ = _signup(country_code="us")
        assert r.status_code == 200
        token = r.json()["token"]
        pr = requests.get(f"{BASE_URL}/api/pricing/me", headers=_auth(token), timeout=10).json()
        assert pr["tier"] == "T1"
        assert pr["country_code"] == "US"


# ----------------- POST /api/auth/signup -----------------
class TestSignupCountry:
    def test_signup_us_grants_18_promo(self):
        r, _ = _signup(country_code="US")
        assert r.status_code == 200, r.text
        u = r.json()["user"]
        assert u["country_code"] == "US"
        assert u["promo_balance"] == 18
        assert u["cash_balance"] == 0

    def test_signup_no_country_defaults_in_t3_100_promo(self):
        r, _ = _signup(country_code=None)
        assert r.status_code == 200, r.text
        u = r.json()["user"]
        assert u["country_code"] == "IN"
        assert u["promo_balance"] == 100

    def test_signup_br_grants_15_promo(self):
        r, _ = _signup(country_code="BR")
        assert r.status_code == 200
        u = r.json()["user"]
        assert u["country_code"] == "BR"
        assert u["promo_balance"] == 15


# ----------------- /requests/create tier-aware cost -----------------
class TestRequestCreateTierCost:
    def test_t3_photo_deducts_5(self):
        r, _ = _signup(country_code="IN")
        token = r.json()["token"]
        requests.post(f"{BASE_URL}/api/user/location",
                      json={"lat": 12.97, "lng": 77.59}, headers=_auth(token))
        cr = requests.post(
            f"{BASE_URL}/api/requests/create",
            json={"lat": 12.97, "lng": 77.59, "media_type": "photo", "note": "t3 photo"},
            headers=_auth(token),
        )
        assert cr.status_code == 200, cr.text
        req = cr.json()
        assert req["cost"] == 5
        assert req["reward"] == 3
        b = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(token)).json()
        assert b["promo_balance"] == 95  # 100 - 5

    def test_t1_photo_deducts_6(self):
        r, _ = _signup(country_code="US")
        token = r.json()["token"]
        requests.post(f"{BASE_URL}/api/user/location",
                      json={"lat": 40.7128, "lng": -74.0060}, headers=_auth(token))
        cr = requests.post(
            f"{BASE_URL}/api/requests/create",
            json={"lat": 40.7128, "lng": -74.0060, "media_type": "photo", "note": "t1 photo"},
            headers=_auth(token),
        )
        assert cr.status_code == 200, cr.text
        req = cr.json()
        assert req["cost"] == 6
        assert req["reward"] == 4
        b = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(token)).json()
        assert b["promo_balance"] == 12  # 18 - 6

    def test_t1_video_deducts_10(self):
        r, _ = _signup(country_code="US")
        token = r.json()["token"]
        requests.post(f"{BASE_URL}/api/user/location",
                      json={"lat": 51.5074, "lng": -0.1278}, headers=_auth(token))
        cr = requests.post(
            f"{BASE_URL}/api/requests/create",
            json={"lat": 51.5074, "lng": -0.1278, "media_type": "video", "note": "t1 video"},
            headers=_auth(token),
        )
        assert cr.status_code == 200, cr.text
        req = cr.json()
        assert req["cost"] == 10
        assert req["reward"] == 6
        b = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(token)).json()
        assert b["promo_balance"] == 8  # 18 - 10


# ----------------- Deliver+Rate reward + platform take -----------------
class TestDeliverPlatformTake:
    def test_t1_photo_receiver_gets_4_source_take_2(self):
        """T1 photo: source paid 6, receiver should get 4 on rate (5 stars), take=2."""
        # Source (US/T1)
        src_r, _ = _signup(country_code="US")
        st = src_r.json()["token"]
        sid = src_r.json()["user"]["id"]
        # Receiver (any tier — reward is dictated by SOURCE's tier)
        rcv_r, _ = _signup(country_code="IN")
        rt = rcv_r.json()["token"]
        rid_user = rcv_r.json()["user"]["id"]

        lat, lng = 40.7128, -74.0060
        for t in (st, rt):
            requests.post(f"{BASE_URL}/api/user/location",
                          json={"lat": lat, "lng": lng}, headers=_auth(t))
            requests.post(f"{BASE_URL}/api/user/availability",
                          json={"available": True}, headers=_auth(t))

        # Snapshot pre-balances
        src_b0 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(st)).json()
        rcv_b0 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(rt)).json()
        assert src_b0["promo_balance"] == 18
        assert rcv_b0["promo_balance"] == 100

        # Create T1 photo
        cr = requests.post(
            f"{BASE_URL}/api/requests/create",
            json={"lat": lat, "lng": lng, "media_type": "photo",
                  "note": "t1 reward", "funding": "promo"},
            headers=_auth(st),
        )
        assert cr.status_code == 200, cr.text
        rid = cr.json()["id"]
        assert cr.json()["cost"] == 6
        assert cr.json()["reward"] == 4

        # After create: source -6, in escrow
        src_b1 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(st)).json()
        assert src_b1["promo_balance"] == 12  # 18-6

        # Receiver accepts
        a = requests.post(f"{BASE_URL}/api/requests/accept",
                          json={"request_id": rid}, headers=_auth(rt))
        assert a.status_code == 200, a.text

        # Deliver
        d = requests.post(
            f"{BASE_URL}/api/requests/deliver",
            json={"request_id": rid, "media_base64": "data:image/png;base64,AAAA"},
            headers=_auth(rt),
        )
        assert d.status_code == 200, d.text

        # Rate (5 stars) → triggers _release_to_receiver
        rr = requests.post(
            f"{BASE_URL}/api/requests/rate",
            json={"request_id": rid, "stars": 5},
            headers=_auth(st),
        )
        assert rr.status_code == 200, rr.text

        # Final balances
        src_b2 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(st)).json()
        rcv_b2 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(rt)).json()

        # Source still down by 6 (not refunded)
        assert src_b2["promo_balance"] == 12, f"Expected 12, got {src_b2['promo_balance']}"
        # Receiver up by exactly 4 (T1 reward, NOT 3)
        assert rcv_b2["promo_balance"] == 104, f"Expected 104 (100+4), got {rcv_b2['promo_balance']}"

        # Platform take = source_paid (6) - receiver_paid (4) = 2
        source_delta = src_b0["promo_balance"] - src_b2["promo_balance"]
        receiver_delta = rcv_b2["promo_balance"] - rcv_b0["promo_balance"]
        assert source_delta == 6
        assert receiver_delta == 4
        assert source_delta - receiver_delta == 2  # platform take


# ----------------- /requests/extra-media tier-aware -----------------
class TestExtraMediaTier:
    def test_t1_extra_photo_charges_6_credits_4_not_5_3(self):
        # Source (US/T1)
        src_r, _ = _signup(country_code="US")
        st = src_r.json()["token"]
        # Top up cash so extra-media won't 402 regardless of which bucket the request used
        # — first request will be promo-funded since promo=18>=6
        # Receiver
        rcv_r, _ = _signup(country_code="IN")
        rt = rcv_r.json()["token"]

        lat, lng = 34.0522, -118.2437
        for t in (st, rt):
            requests.post(f"{BASE_URL}/api/user/location",
                          json={"lat": lat, "lng": lng}, headers=_auth(t))
            requests.post(f"{BASE_URL}/api/user/availability",
                          json={"available": True}, headers=_auth(t))

        # Create T1 photo
        cr = requests.post(
            f"{BASE_URL}/api/requests/create",
            json={"lat": lat, "lng": lng, "media_type": "photo",
                  "note": "extra-media t1", "funding": "promo"},
            headers=_auth(st),
        )
        assert cr.status_code == 200, cr.text
        rid = cr.json()["id"]

        # Accept + Deliver
        requests.post(f"{BASE_URL}/api/requests/accept",
                      json={"request_id": rid}, headers=_auth(rt))
        requests.post(
            f"{BASE_URL}/api/requests/deliver",
            json={"request_id": rid, "media_base64": "data:image/png;base64,AAAA"},
            headers=_auth(rt),
        )

        # Snapshot before extra
        src_b1 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(st)).json()
        rcv_b1 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(rt)).json()
        # Source: 18 - 6 = 12 (still escrowed but bucket already debited)
        assert src_b1["promo_balance"] == 12
        # Receiver: 100 (no reward yet, not rated)
        assert rcv_b1["promo_balance"] == 100

        # Send extra photo from receiver (the assigned agent)
        em = requests.post(
            f"{BASE_URL}/api/requests/extra-media",
            json={"request_id": rid, "media_type": "photo",
                  "media_base64": "data:image/png;base64,AAAA"},
            headers=_auth(rt),
        )
        assert em.status_code == 200, em.text
        assert em.json()["charged"] == 6, f"Expected charge 6 (T1 photo), got {em.json().get('charged')}"

        # Verify: source -6 more, receiver +4 (T1 reward, NOT hardcoded 3)
        src_b2 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(st)).json()
        rcv_b2 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(rt)).json()
        assert src_b2["promo_balance"] == src_b1["promo_balance"] - 6, \
            f"Source not charged 6: {src_b1['promo_balance']} → {src_b2['promo_balance']}"
        assert rcv_b2["promo_balance"] == rcv_b1["promo_balance"] + 4, \
            f"Receiver not credited 4 (T1 reward): {rcv_b1['promo_balance']} → {rcv_b2['promo_balance']}"

    def test_t3_extra_photo_charges_5_credits_3_backwards_compat(self):
        """Legacy/T3 behaviour: extra photo costs 5, rewards 3."""
        src_r, _ = _signup(country_code="IN")
        st = src_r.json()["token"]
        rcv_r, _ = _signup(country_code="IN")
        rt = rcv_r.json()["token"]
        lat, lng = 19.0760, 72.8777
        for t in (st, rt):
            requests.post(f"{BASE_URL}/api/user/location",
                          json={"lat": lat, "lng": lng}, headers=_auth(t))
            requests.post(f"{BASE_URL}/api/user/availability",
                          json={"available": True}, headers=_auth(t))
        cr = requests.post(
            f"{BASE_URL}/api/requests/create",
            json={"lat": lat, "lng": lng, "media_type": "photo",
                  "note": "extra-media t3", "funding": "promo"},
            headers=_auth(st),
        )
        rid = cr.json()["id"]
        requests.post(f"{BASE_URL}/api/requests/accept",
                      json={"request_id": rid}, headers=_auth(rt))
        requests.post(
            f"{BASE_URL}/api/requests/deliver",
            json={"request_id": rid, "media_base64": "data:image/png;base64,AAAA"},
            headers=_auth(rt),
        )
        src_b1 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(st)).json()
        rcv_b1 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(rt)).json()
        em = requests.post(
            f"{BASE_URL}/api/requests/extra-media",
            json={"request_id": rid, "media_type": "photo",
                  "media_base64": "data:image/png;base64,AAAA"},
            headers=_auth(rt),
        )
        assert em.status_code == 200
        assert em.json()["charged"] == 5
        src_b2 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(st)).json()
        rcv_b2 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(rt)).json()
        assert src_b2["promo_balance"] == src_b1["promo_balance"] - 5
        assert rcv_b2["promo_balance"] == rcv_b1["promo_balance"] + 3


# ----------------- Backwards compat: legacy users (no country_code) -----------------
class TestLegacyT3Compat:
    def test_agent_one_login_still_works(self):
        r = _login("agent_one", "pass123")
        assert r.status_code == 200, r.text
        u = r.json()["user"]
        # Legacy seeded users may or may not have country_code; if absent, /pricing/me returns T3.
        token = r.json()["token"]
        pr = requests.get(f"{BASE_URL}/api/pricing/me", headers=_auth(token)).json()
        # If country_code missing -> default IN -> T3.  If present -> still T3 (IN).
        assert pr["tier"] == "T3", f"Legacy user pricing tier should be T3, got {pr['tier']}"
        assert pr["photo_cost"] == 5

    def test_legacy_request_create_uses_t3_cost(self):
        """A legacy/T3 (agent_one) creates a photo → should still cost 5 cr."""
        r = _login("agent_one", "pass123")
        assert r.status_code == 200
        token = r.json()["token"]
        requests.post(f"{BASE_URL}/api/user/location",
                      json={"lat": 28.61, "lng": 77.20}, headers=_auth(token))
        b0 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(token)).json()
        cr = requests.post(
            f"{BASE_URL}/api/requests/create",
            json={"lat": 28.61, "lng": 77.20, "media_type": "photo",
                  "note": "legacy t3", "funding": "auto"},
            headers=_auth(token),
        )
        assert cr.status_code == 200, cr.text
        assert cr.json()["cost"] == 5
        assert cr.json()["reward"] == 3
        b1 = requests.get(f"{BASE_URL}/api/wallet/balance", headers=_auth(token)).json()
        # Whichever bucket funded, total balance fell by exactly 5.
        delta = (b0["promo_balance"] + b0["cash_balance"]) - (b1["promo_balance"] + b1["cash_balance"])
        assert delta == 5, f"Legacy T3 photo should cost 5, total delta={delta}"
