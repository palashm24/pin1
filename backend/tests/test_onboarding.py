"""
Backend tests for the First-Launch Tutorial (welcome carousel) — Iteration 11.

Scope:
  - GET /api/onboarding/status  (unauth 401 / fresh user / guest / already-claimed)
  - POST /api/onboarding/claim-welcome-bonus (guest 403, first-call +20 credits +
        transaction, idempotent second call)
  - POST /api/onboarding/dismiss (marks onboarding_completed only, no credits)
  - No regression on unrelated endpoints (/pricing/me, /streak/me, /badge/tiers,
        /alerts/categories, /user/report/reasons, /legal/privacy, /legal/terms)

Guest users are not creatable via a public endpoint on this backend — the
`guest` flag lives directly on the user doc. We therefore create a normal user
via /api/auth/signup and then flip the `guest` flag in Mongo via the in-process
`server.db` handle (same pattern as test_auth_guest_google.py).
"""
import os
import uuid
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

# Load backend env so MONGO_URL/DB_NAME are visible
load_dotenv("/app/backend/.env")

BASE_URL = os.environ.get(
    "EXPO_BACKEND_URL",
    "https://location-lens-beta.preview.emergentagent.com",
).rstrip("/")

MONGO_URL = os.environ["MONGO_URL"].strip('"')
DB_NAME = os.environ["DB_NAME"].strip('"')

_mongo = MongoClient(MONGO_URL)
db = _mongo[DB_NAME]


# ------------- helpers -------------
def _auth(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _signup(username=None, password="pass123"):
    if not username:
        username = f"TEST_onb_{uuid.uuid4().hex[:10]}"
    r = requests.post(
        f"{BASE_URL}/api/auth/signup",
        json={"username": username, "password": password},
        timeout=15,
    )
    assert r.status_code == 200, r.text
    return r.json(), username


# Track created user ids for teardown
_CREATED_USER_IDS = []


def _register_cleanup(uid: str):
    _CREATED_USER_IDS.append(uid)


@pytest.fixture(scope="module", autouse=True)
def _cleanup_module():
    yield
    try:
        if _CREATED_USER_IDS:
            db.users.delete_many({"id": {"$in": _CREATED_USER_IDS}})
            db.transactions.delete_many({"user_id": {"$in": _CREATED_USER_IDS}})
    except Exception as e:
        print(f"[cleanup warning] {e}")


# ============================================================
# 1) GET /onboarding/status
# ============================================================
class TestOnboardingStatus:
    def test_status_without_auth_returns_401(self):
        r = requests.get(f"{BASE_URL}/api/onboarding/status", timeout=10)
        assert r.status_code == 401, r.text

    def test_status_fresh_user_returns_defaults(self):
        data, _ = _signup()
        _register_cleanup(data["user"]["id"])
        r = requests.get(f"{BASE_URL}/api/onboarding/status",
                         headers=_auth(data["token"]), timeout=10)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body == {
            "completed": False,
            "welcome_bonus_claimed": False,
            "bonus_amount": 20,
        }, body

    def test_status_guest_skips_onboarding(self):
        """Guests always get completed=True so the carousel never shows."""
        data, _ = _signup()
        uid = data["user"]["id"]
        _register_cleanup(uid)
        # Flip the doc into a guest doc
        db.users.update_one({"id": uid}, {"$set": {"guest": True}})

        r = requests.get(f"{BASE_URL}/api/onboarding/status",
                         headers=_auth(data["token"]), timeout=10)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body == {
            "completed": True,
            "welcome_bonus_claimed": True,
            "bonus_amount": 0,
        }, body

    def test_status_reflects_already_claimed_flag(self):
        data, _ = _signup()
        uid = data["user"]["id"]
        _register_cleanup(uid)
        db.users.update_one(
            {"id": uid},
            {"$set": {"welcome_bonus_claimed": True, "onboarding_completed": True}},
        )
        r = requests.get(f"{BASE_URL}/api/onboarding/status",
                         headers=_auth(data["token"]), timeout=10)
        assert r.status_code == 200
        body = r.json()
        assert body["completed"] is True
        assert body["welcome_bonus_claimed"] is True
        assert body["bonus_amount"] == 20


# ============================================================
# 2) POST /onboarding/claim-welcome-bonus
# ============================================================
class TestClaimWelcomeBonus:
    def test_claim_without_auth_returns_401(self):
        r = requests.post(f"{BASE_URL}/api/onboarding/claim-welcome-bonus", timeout=10)
        assert r.status_code == 401, r.text

    def test_claim_as_guest_returns_403(self):
        data, _ = _signup()
        uid = data["user"]["id"]
        _register_cleanup(uid)
        db.users.update_one({"id": uid}, {"$set": {"guest": True}})

        r = requests.post(f"{BASE_URL}/api/onboarding/claim-welcome-bonus",
                          headers=_auth(data["token"]), timeout=10)
        assert r.status_code == 403, r.text
        # Message should hint at sign-up
        detail = (r.json().get("detail") or "").lower()
        assert "sign up" in detail, detail

    def test_first_claim_awards_20_credits_and_writes_transaction(self):
        data, _ = _signup()
        uid = data["user"]["id"]
        _register_cleanup(uid)
        initial_promo = data["user"]["promo_balance"]

        r = requests.post(f"{BASE_URL}/api/onboarding/claim-welcome-bonus",
                          headers=_auth(data["token"]), timeout=10)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["already_claimed"] is False, body
        assert body["awarded_credits"] == 20, body
        assert "welcome" in body["message"].lower(), body["message"]

        # User doc flags + balance
        u = db.users.find_one({"id": uid}, {"_id": 0, "hashed_password": 0})
        assert u["welcome_bonus_claimed"] is True
        assert u["onboarding_completed"] is True
        assert u["promo_balance"] == initial_promo + 20, (
            f"Expected {initial_promo}+20, got {u['promo_balance']}"
        )

        # Exactly one welcome_bonus transaction
        txns = list(db.transactions.find(
            {"user_id": uid, "type": "welcome_bonus"}, {"_id": 0},
        ))
        assert len(txns) == 1, f"Expected 1 welcome_bonus txn, got {len(txns)}: {txns}"
        assert txns[0]["amount"] == 20
        assert txns[0]["balance_type"] == "promo"

    def test_second_claim_is_idempotent_no_double_credit(self):
        data, _ = _signup()
        uid = data["user"]["id"]
        _register_cleanup(uid)
        initial_promo = data["user"]["promo_balance"]

        # First claim
        r1 = requests.post(f"{BASE_URL}/api/onboarding/claim-welcome-bonus",
                           headers=_auth(data["token"]), timeout=10)
        assert r1.status_code == 200
        assert r1.json()["awarded_credits"] == 20

        # Second claim MUST be idempotent
        r2 = requests.post(f"{BASE_URL}/api/onboarding/claim-welcome-bonus",
                           headers=_auth(data["token"]), timeout=10)
        assert r2.status_code == 200, r2.text
        body = r2.json()
        assert body["already_claimed"] is True, body
        assert body["awarded_credits"] == 0, body

        # Balance still exactly +20, not +40
        u = db.users.find_one({"id": uid}, {"_id": 0, "hashed_password": 0})
        assert u["promo_balance"] == initial_promo + 20, (
            f"Double-credit bug: expected {initial_promo}+20, got {u['promo_balance']}"
        )

        # Only one transaction row
        count = db.transactions.count_documents(
            {"user_id": uid, "type": "welcome_bonus"}
        )
        assert count == 1, f"Expected 1 welcome_bonus txn after 2nd call, got {count}"


# ============================================================
# 3) POST /onboarding/dismiss
# ============================================================
class TestDismissOnboarding:
    def test_dismiss_without_auth_returns_401(self):
        r = requests.post(f"{BASE_URL}/api/onboarding/dismiss", timeout=10)
        assert r.status_code == 401, r.text

    def test_dismiss_marks_completed_only(self):
        data, _ = _signup()
        uid = data["user"]["id"]
        _register_cleanup(uid)
        initial_promo = data["user"]["promo_balance"]

        r = requests.post(f"{BASE_URL}/api/onboarding/dismiss",
                          headers=_auth(data["token"]), timeout=10)
        assert r.status_code == 200, r.text
        assert r.json() == {"ok": True}, r.json()

        u = db.users.find_one({"id": uid}, {"_id": 0, "hashed_password": 0})
        assert u["onboarding_completed"] is True
        # MUST NOT grant credits nor set welcome_bonus_claimed
        assert u.get("welcome_bonus_claimed", False) is False, (
            "dismiss must not set welcome_bonus_claimed"
        )
        assert u["promo_balance"] == initial_promo, (
            f"dismiss must not grant credits: {initial_promo} -> {u['promo_balance']}"
        )

        # No welcome_bonus transaction created
        count = db.transactions.count_documents(
            {"user_id": uid, "type": "welcome_bonus"}
        )
        assert count == 0, f"dismiss should not create welcome_bonus txn, got {count}"

    def test_dismiss_then_claim_still_awards_credits(self):
        """Dismiss should NOT block a later claim — welcome_bonus_claimed is untouched."""
        data, _ = _signup()
        uid = data["user"]["id"]
        _register_cleanup(uid)
        initial_promo = data["user"]["promo_balance"]

        d = requests.post(f"{BASE_URL}/api/onboarding/dismiss",
                          headers=_auth(data["token"]), timeout=10)
        assert d.status_code == 200

        c = requests.post(f"{BASE_URL}/api/onboarding/claim-welcome-bonus",
                          headers=_auth(data["token"]), timeout=10)
        assert c.status_code == 200, c.text
        assert c.json()["awarded_credits"] == 20, c.json()

        u = db.users.find_one({"id": uid}, {"_id": 0})
        assert u["promo_balance"] == initial_promo + 20


# ============================================================
# 4) REGRESSION — sibling endpoints still 200
# ============================================================
class TestNoRegression:
    """Ensure the new /onboarding router didn't break existing routes."""

    @pytest.mark.parametrize("path", [
        "/api/legal/privacy",
        "/api/legal/terms",
        "/api/badge/tiers",
        "/api/alerts/categories",
        "/api/user/report/reasons",
    ])
    def test_public_endpoints_200(self, path):
        r = requests.get(f"{BASE_URL}{path}", timeout=10)
        assert r.status_code == 200, f"{path} -> {r.status_code}: {r.text[:200]}"

    def test_pricing_me_200_authed(self):
        data, _ = _signup()
        _register_cleanup(data["user"]["id"])
        r = requests.get(f"{BASE_URL}/api/pricing/me",
                         headers=_auth(data["token"]), timeout=10)
        assert r.status_code == 200, r.text

    def test_streak_me_200_authed(self):
        data, _ = _signup()
        _register_cleanup(data["user"]["id"])
        r = requests.get(f"{BASE_URL}/api/streak/me",
                         headers=_auth(data["token"]), timeout=10)
        assert r.status_code == 200, r.text


# ============================================================
# 5) STATIC FRONTEND VERIFICATION
# ============================================================
class TestFrontendStatic:
    """Structural sanity-check of the new frontend files. Not a UI test —
    just makes sure the pieces the review checklist calls out are present."""

    ONBOARDING_PATH = "/app/frontend/src/OnboardingCarousel.tsx"
    LAYOUT_PATH = "/app/frontend/app/_layout.tsx"

    def test_onboarding_file_exists(self):
        assert os.path.isfile(self.ONBOARDING_PATH), f"missing {self.ONBOARDING_PATH}"

    def test_onboarding_has_default_export(self):
        src = open(self.ONBOARDING_PATH).read()
        assert "export default function OnboardingCarousel" in src

    def test_onboarding_status_call(self):
        src = open(self.ONBOARDING_PATH).read()
        assert "api.get('/onboarding/status')" in src or \
               'api.get("/onboarding/status")' in src

    def test_onboarding_gated_on_user_and_not_guest(self):
        src = open(self.ONBOARDING_PATH).read()
        # both conditions must be present
        assert "isGuest" in src and "user" in src
        assert "if (!user || isGuest) return" in src or \
               "if (!user || isGuest)" in src

    def test_onboarding_modal_only_when_not_completed(self):
        src = open(self.ONBOARDING_PATH).read()
        assert "Modal" in src
        assert "!data.completed" in src

    def test_onboarding_has_4_steps(self):
        src = open(self.ONBOARDING_PATH).read()
        # STEPS array must contain exactly 4 objects. Count title: entries
        # inside the STEPS: Step[] = [ ... ] literal.
        m_start = src.find("const STEPS: Step[] = [")
        assert m_start != -1, "STEPS array not found"
        m_end = src.find("];", m_start)
        block = src[m_start:m_end]
        titles = block.count("title:")
        assert titles == 4, f"Expected 4 steps (title: entries), got {titles}"

    def test_onboarding_posts_claim_and_dismiss(self):
        src = open(self.ONBOARDING_PATH).read()
        assert "api.post('/onboarding/claim-welcome-bonus')" in src or \
               'api.post("/onboarding/claim-welcome-bonus")' in src
        assert "api.post('/onboarding/dismiss')" in src or \
               'api.post("/onboarding/dismiss")' in src

    def test_layout_imports_and_mounts_onboarding(self):
        src = open(self.LAYOUT_PATH).read()
        assert "import OnboardingCarousel" in src
        assert "<OnboardingCarousel" in src
        # Must be inside AuthProvider
        auth_open = src.find("<AuthProvider")
        auth_close = src.find("</AuthProvider>")
        onb = src.find("<OnboardingCarousel")
        assert auth_open != -1 and auth_close != -1 and onb != -1
        assert auth_open < onb < auth_close, "OnboardingCarousel must be mounted inside <AuthProvider>"


# ============================================================
# 6) iOS BUNDLE SANITY
# ============================================================
class TestIOSBundle:
    def test_ios_bundle_returns_200(self):
        url = f"{BASE_URL}/node_modules/expo-router/entry.bundle?platform=ios"
        r = requests.get(url, timeout=60)
        assert r.status_code == 200, f"iOS bundle failed: {r.status_code}\n{r.text[:400]}"
