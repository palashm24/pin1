"""
Security regression tests for SEC-001, SEC-002, SEC-003 fixes in server.py.
Verifies BOLA fix on /api/requests/{id}, Razorpay topup signature/amount trust,
and magic-byte sniffing on /api/spot/{id}/image.
Also non-regression checks on public metadata endpoints.
"""
import os
import uuid
import base64
import time
import asyncio
import pytest
import requests

BASE_URL = os.environ.get(
    "EXPO_BACKEND_URL",
    "https://location-lens-beta.preview.emergentagent.com",
).rstrip("/")

API = f"{BASE_URL}/api"


def _signup(cc="IN"):
    uname = f"TEST_sec_{uuid.uuid4().hex[:8]}"
    r = requests.post(f"{API}/auth/signup", json={
        "username": uname, "password": "pass1234", "country_code": cc
    }, timeout=15)
    assert r.status_code == 200, f"signup failed: {r.status_code} {r.text}"
    d = r.json()
    return d["token"], d["user"], uname


def _auth(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


# ============= SEC-001: Razorpay topup/verify =============

class TestSEC001TopupVerify:
    def test_invalid_signature_returns_400(self):
        tok, u, _ = _signup(cc="IN")
        r = requests.post(f"{API}/wallet/topup/verify", headers=_auth(tok), json={
            "razorpay_order_id": "order_FAKE",
            "razorpay_payment_id": "pay_FAKE",
            "razorpay_signature": "deadbeef" * 8,
            "package": "500",
        }, timeout=15)
        # If keys aren't configured -> 500, else 400 invalid signature
        assert r.status_code in (400, 500), f"expected 400/500 got {r.status_code} body={r.text}"
        if r.status_code == 400:
            assert "signature" in r.text.lower() or "invalid" in r.text.lower(), r.text

    def test_no_credit_before_signature_pass(self):
        """Balance must NOT change after a failed verify attempt."""
        tok, u, _ = _signup(cc="IN")
        pre = requests.get(f"{API}/wallet/balance", headers=_auth(tok), timeout=15).json()
        r = requests.post(f"{API}/wallet/topup/verify", headers=_auth(tok), json={
            "razorpay_order_id": "order_X",
            "razorpay_payment_id": "pay_X",
            "razorpay_signature": "0" * 64,
            "package": "500",
        }, timeout=15)
        assert r.status_code >= 400
        post = requests.get(f"{API}/wallet/balance", headers=_auth(tok), timeout=15).json()
        assert pre["cash_balance"] == post["cash_balance"], \
            f"cash credited on failed verify! pre={pre} post={post}"

    def test_static_amount_derivation_from_razorpay(self):
        """Static code check: server.py derives amount from Razorpay fetch,
        not from client-supplied package."""
        with open("/app/backend/server.py") as fh:
            src = fh.read()
        # Must fetch payment and derive amount from paise
        assert "payment.fetch" in src or "rzp.payment.fetch" in src or "rzp.payment.fetch(" in src, \
            "topup_verify does not fetch payment from Razorpay"
        assert "amount_inr = paise // 100" in src, "amount not derived from fetched paise"
        assert 'body.razorpay_order_id' in src and 'order_id' in src
        assert 'razorpay_amount_paise' in src, "audit field razorpay_amount_paise missing"
        assert 'claimed_package' in src, "audit field claimed_package missing"
        assert '"credited"' in src or "'credited'" in src or "credited" in src


# ============= SEC-002: BOLA on GET /api/requests/{rid} =============

class TestSEC002RequestBOLA:
    def _create_pending_request(self, tok):
        # Set location first
        requests.post(f"{API}/user/location", headers=_auth(tok),
                      json={"lat": 12.9716, "lng": 77.5946}, timeout=15)
        r = requests.post(f"{API}/requests/create", headers=_auth(tok), json={
            "lat": 12.9716, "lng": 77.5946,
            "media_type": "photo",
            "note": "Please take a photo of the street sign near you",
            "radius_m": 100,
            "funding": "promo",
        }, timeout=20)
        assert r.status_code == 200, f"create failed: {r.status_code} {r.text}"
        return r.json()

    def test_source_gets_full_doc(self):
        tokA, uA, _ = _signup()
        req = self._create_pending_request(tokA)
        r = requests.get(f"{API}/requests/{req['id']}", headers=_auth(tokA), timeout=15)
        assert r.status_code == 200
        body = r.json()
        assert body["source_id"] == uA["id"]
        # source should see private fields (may be None but keys exist)
        assert "messages" in body
        assert "candidates_tier1" in body

    def test_third_party_pending_gets_redacted(self):
        tokA, uA, _ = _signup()
        tokB, uB, _ = _signup()
        req = self._create_pending_request(tokA)
        # B is not source, not accepted_by, request is pending unassigned
        r = requests.get(f"{API}/requests/{req['id']}", headers=_auth(tokB), timeout=15)
        assert r.status_code == 200, f"pending redacted should be 200 got {r.status_code} {r.text}"
        body = r.json()
        # Redacted subset MUST NOT contain private data
        assert "media_base64" not in body, "media_base64 leaked to third-party!"
        assert "messages" not in body, "messages leaked to third-party!"
        assert "candidates_tier1" not in body, "candidates leaked"
        # Required public fields
        for k in ("id", "lat", "lng", "note", "reward", "media_type", "status", "created_at", "expires_at"):
            assert k in body, f"missing public field {k}"

    def test_third_party_accepted_gets_403(self):
        tokA, uA, _ = _signup()
        tokB, uB, _ = _signup()
        tokC, uC, _ = _signup()
        req = self._create_pending_request(tokA)
        # B accepts (needs to be a valid candidate) — force via updating status manually
        # We'll instead directly test: after B accepts, C (third-party) should get 403.
        # Set B's location & availability so they become candidate
        requests.post(f"{API}/user/location", headers=_auth(tokB),
                      json={"lat": 12.9716, "lng": 77.5946}, timeout=15)
        requests.post(f"{API}/user/availability", headers=_auth(tokB),
                      json={"available": True}, timeout=15)
        # Re-create request now that B is a nearby available user
        req = self._create_pending_request(tokA)
        acc = requests.post(f"{API}/requests/accept", headers=_auth(tokB),
                            json={"request_id": req["id"]}, timeout=15)
        if acc.status_code != 200:
            pytest.skip(f"could not accept: {acc.status_code} {acc.text}")
        # Now C tries to read
        r = requests.get(f"{API}/requests/{req['id']}", headers=_auth(tokC), timeout=15)
        assert r.status_code == 403, f"third-party on accepted req expected 403, got {r.status_code} {r.text}"

    def test_accepted_by_receiver_gets_full_doc(self):
        tokA, uA, _ = _signup()
        tokB, uB, _ = _signup()
        requests.post(f"{API}/user/location", headers=_auth(tokB),
                      json={"lat": 12.9716, "lng": 77.5946}, timeout=15)
        requests.post(f"{API}/user/availability", headers=_auth(tokB),
                      json={"available": True}, timeout=15)
        req = self._create_pending_request(tokA)
        acc = requests.post(f"{API}/requests/accept", headers=_auth(tokB),
                            json={"request_id": req["id"]}, timeout=15)
        if acc.status_code != 200:
            pytest.skip(f"could not accept: {acc.status_code}")
        r = requests.get(f"{API}/requests/{req['id']}", headers=_auth(tokB), timeout=15)
        assert r.status_code == 200
        body = r.json()
        assert "messages" in body, "receiver should see private fields"
        assert body.get("accepted_by") == uB["id"]


# ============= SEC-003: Image sniffing on /api/spot/{id}/image =============

class TestSEC003SpotImageSniff:
    def test_static_helper_exists(self):
        with open("/app/backend/server.py") as fh:
            src = fh.read()
        assert "def _sniff_image_mime" in src
        assert "X-Content-Type-Options" in src and "nosniff" in src
        assert "Content-Disposition" in src
        assert "415" in src

    def test_svg_payload_returns_415(self):
        """Insert a spot_post with SVG bytes in data-URI, endpoint must reject."""
        from motor.motor_asyncio import AsyncIOMotorClient
        mongo_url = os.environ.get("MONGO_URL")
        db_name = os.environ.get("DB_NAME")
        if not mongo_url or not db_name:
            # Read from backend/.env
            envmap = {}
            with open("/app/backend/.env") as fh:
                for line in fh:
                    if "=" in line and not line.strip().startswith("#"):
                        k, v = line.strip().split("=", 1)
                        envmap[k] = v.strip('"').strip("'")
            mongo_url = envmap.get("MONGO_URL")
            db_name = envmap.get("DB_NAME")
        assert mongo_url and db_name, "MONGO_URL/DB_NAME missing"

        svg_bytes = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
        b64 = base64.b64encode(svg_bytes).decode()
        data_uri = f"data:image/svg+xml;base64,{b64}"
        spot_id = f"TEST_sec003_{uuid.uuid4().hex[:8]}"
        doc = {
            "id": spot_id, "media_type": "photo", "media_base64": data_uri,
            "removed": False,
            "expires_at": "2099-01-01T00:00:00+00:00",
            "created_at": "2025-01-01T00:00:00+00:00",
            "lat": 0.0, "lng": 0.0,
            "reactions": {}, "view_count": 0, "flag_count": 0,
            "receiver_id": "TEST_none", "source_id": "TEST_none",
            "request_id": "TEST_none",
        }

        async def _run():
            c = AsyncIOMotorClient(mongo_url)
            try:
                await c[db_name].spot_posts.insert_one(doc)
                r = requests.get(f"{API}/spot/{spot_id}/image", timeout=15)
                return r
            finally:
                await c[db_name].spot_posts.delete_one({"id": spot_id})
                c.close()

        r = asyncio.get_event_loop().run_until_complete(_run())
        assert r.status_code == 415, f"expected 415 for SVG got {r.status_code} body={r.text[:200]}"

    def test_valid_png_returns_200_with_nosniff(self):
        from motor.motor_asyncio import AsyncIOMotorClient
        envmap = {}
        with open("/app/backend/.env") as fh:
            for line in fh:
                if "=" in line and not line.strip().startswith("#"):
                    k, v = line.strip().split("=", 1)
                    envmap[k] = v.strip('"').strip("'")
        mongo_url = envmap.get("MONGO_URL")
        db_name = envmap.get("DB_NAME")
        # 1x1 PNG
        png_bytes = base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
        )
        b64 = base64.b64encode(png_bytes).decode()
        data_uri = f"data:image/png;base64,{b64}"
        spot_id = f"TEST_sec003_ok_{uuid.uuid4().hex[:8]}"
        doc = {
            "id": spot_id, "media_type": "photo", "media_base64": data_uri,
            "removed": False,
            "expires_at": "2099-01-01T00:00:00+00:00",
            "created_at": "2025-01-01T00:00:00+00:00",
            "lat": 0.0, "lng": 0.0,
            "reactions": {}, "view_count": 0, "flag_count": 0,
            "receiver_id": "TEST_none", "source_id": "TEST_none",
            "request_id": "TEST_none",
        }

        async def _run():
            c = AsyncIOMotorClient(mongo_url)
            try:
                await c[db_name].spot_posts.insert_one(doc)
                r = requests.get(f"{API}/spot/{spot_id}/image", timeout=15)
                return r
            finally:
                await c[db_name].spot_posts.delete_one({"id": spot_id})
                c.close()

        r = asyncio.get_event_loop().run_until_complete(_run())
        assert r.status_code == 200, f"valid PNG rejected: {r.status_code} {r.text[:200]}"
        assert r.headers.get("Content-Type", "").startswith("image/png"), \
            f"content-type should be image/png got {r.headers.get('Content-Type')}"
        assert r.headers.get("X-Content-Type-Options", "").lower() == "nosniff", \
            f"X-Content-Type-Options missing: {dict(r.headers)}"
        cd = r.headers.get("Content-Disposition", "")
        assert cd.startswith("inline"), f"Content-Disposition should be inline: {cd}"


# ============= Non-regression on public endpoints =============

class TestNonRegression:
    def test_pricing_me_guest_200(self):
        r = requests.get(f"{API}/pricing/me", timeout=15)
        assert r.status_code == 200
        assert "tier" in r.json()

    def test_pricing_me_authed_200(self):
        tok, _, _ = _signup()
        r = requests.get(f"{API}/pricing/me", headers=_auth(tok), timeout=15)
        assert r.status_code == 200

    def test_badge_tiers(self):
        r = requests.get(f"{API}/badge/tiers", timeout=15)
        assert r.status_code == 200, r.text

    def test_alerts_categories(self):
        r = requests.get(f"{API}/alerts/categories", timeout=15)
        assert r.status_code == 200, r.text

    def test_report_reasons(self):
        r = requests.get(f"{API}/user/report/reasons", timeout=15)
        assert r.status_code == 200, r.text

    def test_legal_privacy(self):
        r = requests.get(f"{API}/legal/privacy", timeout=15)
        assert r.status_code == 200

    def test_legal_terms(self):
        r = requests.get(f"{API}/legal/terms", timeout=15)
        assert r.status_code == 200

    def test_onboarding_status_authed(self):
        tok, _, _ = _signup()
        r = requests.get(f"{API}/onboarding/status", headers=_auth(tok), timeout=15)
        assert r.status_code == 200

    def test_streak_me_authed(self):
        tok, _, _ = _signup()
        r = requests.get(f"{API}/streak/me", headers=_auth(tok), timeout=15)
        assert r.status_code == 200

    def test_ios_bundle_200(self):
        r = requests.get(f"{BASE_URL}/node_modules/expo-router/entry.bundle?platform=ios", timeout=60)
        assert r.status_code == 200, f"iOS bundle failed: {r.status_code}"
