"""
Auth tests for pin1 (Iteration 5) — Guest Mode + Google OAuth (Emergent-managed).

Scope:
  - get_current_user accepts BOTH JWT (legacy) AND Emergent session_tokens.
  - get_optional_user returns None on read-only spot/bounty endpoints — guests get 200, not 401.
  - Protected POST endpoints still 401 without auth.
  - /api/auth/google/session: missing/invalid session_id; mocked happy path
    (new email creates user with SIGNUP_PROMO_CREDITS; repeat email is idempotent
    and refreshes name/picture).
  - /api/auth/logout: session_token deletes server-side row; JWT is a no-op.
  - _extract_bearer behavior (missing / malformed Authorization).
  - Startup MongoDB indexes (users.username unique, users.email unique,
    user_sessions.session_token unique).
  - Backwards compat: /auth/signup and /auth/login still work username+password.

NOTE: The Emergent OAuth upstream (demobackend.emergentagent.com) is MOCKED via
monkeypatch of httpx.AsyncClient.get on the imported server module — we don't
hit the real upstream. The mocked tests use httpx.AsyncClient with ASGITransport
against the in-process server (shares the same MongoDB as the public URL).
"""
import os
import sys
import uuid
import asyncio
import pytest
import requests
from datetime import datetime, timezone, timedelta

BASE_URL = os.environ.get(
    "EXPO_BACKEND_URL",
    "https://location-lens-beta.preview.emergentagent.com",
).rstrip("/")

# In-process import for monkeypatch tests
sys.path.insert(0, "/app/backend")
import server as srv  # noqa: E402
import httpx  # noqa: E402
from httpx import ASGITransport  # noqa: E402


def _auth(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _signup_http(username=None, password="pass123"):
    if not username:
        username = f"TEST_{uuid.uuid4().hex[:10]}"
    r = requests.post(
        f"{BASE_URL}/api/auth/signup",
        json={"username": username, "password": password},
        timeout=15,
    )
    assert r.status_code == 200, r.text
    return r.json(), username


# ---------- Shared asyncio loop (motor binds to event loop) ----------
_SHARED_LOOP = None
def _run(coro):
    global _SHARED_LOOP
    if _SHARED_LOOP is None or _SHARED_LOOP.is_closed():
        _SHARED_LOOP = asyncio.new_event_loop()
        asyncio.set_event_loop(_SHARED_LOOP)
    return _SHARED_LOOP.run_until_complete(coro)


def _make_async_client():
    transport = ASGITransport(app=srv.app)
    return httpx.AsyncClient(transport=transport, base_url="http://test")


# ============================================================
# 1) BACKWARDS COMPAT — legacy username/password still works
# ============================================================
class TestBackwardsCompat:
    def test_signup_returns_jwt_and_user(self):
        data, uname = _signup_http()
        assert "token" in data and "user" in data
        assert data["user"]["username"] == uname
        assert data["user"]["promo_balance"] == srv.SIGNUP_PROMO_CREDITS
        assert data["user"]["cash_balance"] == 0

    def test_login_legacy_user_returns_jwt(self):
        r = requests.post(f"{BASE_URL}/api/auth/login",
                          json={"username": "agent_one", "password": "pass123"},
                          timeout=15)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "token" in d and d["user"]["username"] == "agent_one"

    def test_jwt_resolves_on_auth_me(self):
        data, _ = _signup_http()
        me = requests.get(f"{BASE_URL}/api/auth/me",
                          headers=_auth(data["token"]), timeout=10)
        assert me.status_code == 200
        assert me.json()["id"] == data["user"]["id"]
        # Sanity: hashed_password never leaked
        assert "hashed_password" not in me.json()


# ============================================================
# 2) DUAL-AUTH: get_current_user accepts session_token too
# ============================================================
class TestSessionTokenAuth:
    def test_inserted_session_token_resolves_user(self):
        """Manually insert a user_sessions doc and confirm /auth/me returns the user."""
        # Sign up a user via JWT path (just to get a real user id)
        data, _ = _signup_http()
        uid = data["user"]["id"]
        sess_tok = f"sess_test_{uuid.uuid4().hex}"
        expires = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()

        async def _insert():
            await srv.db.user_sessions.insert_one({
                "session_token": sess_tok,
                "user_id": uid,
                "expires_at": expires,
                "created_at": srv.now_utc(),
            })
        _run(_insert())

        me = requests.get(f"{BASE_URL}/api/auth/me",
                          headers={"Authorization": f"Bearer {sess_tok}"}, timeout=10)
        assert me.status_code == 200, me.text
        assert me.json()["id"] == uid

        # cleanup
        _run(srv.db.user_sessions.delete_one({"session_token": sess_tok}))

    def test_expired_session_token_rejected(self):
        data, _ = _signup_http()
        uid = data["user"]["id"]
        sess_tok = f"sess_expired_{uuid.uuid4().hex}"
        expired = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()

        async def _insert():
            await srv.db.user_sessions.insert_one({
                "session_token": sess_tok, "user_id": uid,
                "expires_at": expired, "created_at": srv.now_utc(),
            })
        _run(_insert())

        me = requests.get(f"{BASE_URL}/api/auth/me",
                          headers={"Authorization": f"Bearer {sess_tok}"}, timeout=10)
        assert me.status_code == 401, me.text
        # Expired row should now be deleted
        gone = _run(srv.db.user_sessions.find_one({"session_token": sess_tok}))
        assert gone is None

    def test_unknown_token_rejected(self):
        me = requests.get(f"{BASE_URL}/api/auth/me",
                          headers={"Authorization": "Bearer totally-bogus-not-jwt-not-session"},
                          timeout=10)
        assert me.status_code == 401


# ============================================================
# 3) GUEST MODE — get_optional_user returns None, not 401
# ============================================================
class TestGuestReadOnly:
    """Read-only endpoints must return 200 with valid arrays for unauthenticated guests."""

    GUEST_ENDPOINTS = [
        ("/api/spot/feed", {}),
        ("/api/spot/nearby", {"lat": 12.97, "lng": 77.59}),
        ("/api/spot/live-now", {"lat": 12.97, "lng": 77.59}),
        ("/api/spot/cluster", {"lat": 12.97, "lng": 77.59}),
        ("/api/bounties/nearby", {"lat": 12.97, "lng": 77.59}),
    ]

    @pytest.mark.parametrize("path,params", GUEST_ENDPOINTS)
    def test_guest_can_read(self, path, params):
        r = requests.get(f"{BASE_URL}{path}", params=params, timeout=15)
        assert r.status_code == 200, f"{path} returned {r.status_code}: {r.text}"
        body = r.json()
        assert isinstance(body, list), f"{path} did not return a list: {type(body)}"

    def test_spot_get_by_id_guest_404_when_missing(self):
        """/api/spot/{id} also uses get_optional_user — guest hitting an unknown id returns 404, not 401."""
        r = requests.get(f"{BASE_URL}/api/spot/{uuid.uuid4().hex}", timeout=10)
        assert r.status_code == 404, f"Expected 404 got {r.status_code}: {r.text}"

    def test_guest_with_malformed_authorization_still_ok(self):
        """Malformed Authorization header (no 'Bearer' prefix) treated as guest -> 200."""
        r = requests.get(f"{BASE_URL}/api/spot/feed",
                         headers={"Authorization": "not-a-bearer-token"}, timeout=10)
        assert r.status_code == 200, r.text


# ============================================================
# 4) GUARDED ENDPOINTS — still 401 without auth
# ============================================================
class TestGuardedEndpointsStill401:
    @pytest.mark.parametrize("path,payload", [
        ("/api/requests/create", {"lat": 0, "lng": 0, "media_type": "photo", "note": "hello world", "funding": "promo"}),
        ("/api/requests/accept", {"request_id": "x"}),
        ("/api/requests/deliver", {"request_id": "x", "media_base64": "data:image/png;base64,AAAA"}),
        ("/api/spot/publish", {"request_id": "x"}),
        ("/api/spot/react", {"spot_id": "x", "emoji": "fire"}),
        ("/api/user/availability", {"available": True}),
    ])
    def test_post_without_auth_returns_401(self, path, payload):
        r = requests.post(f"{BASE_URL}{path}", json=payload, timeout=10)
        assert r.status_code == 401, f"{path} returned {r.status_code}: {r.text}"


# ============================================================
# 5) GOOGLE OAUTH — /auth/google/session
# ============================================================
class TestGoogleSessionLive:
    """Tests run against the LIVE public URL — no httpx mocking possible here.
    These cover the input-validation paths that never touch the upstream."""

    def test_missing_session_id_returns_400(self):
        r = requests.post(f"{BASE_URL}/api/auth/google/session",
                          json={"session_id": ""}, timeout=15)
        assert r.status_code == 400, r.text

    def test_invalid_session_id_returns_401_or_502(self):
        """A garbage session_id sent to the real Emergent upstream should yield
        either 401 (upstream rejected) or 502 (upstream unreachable)."""
        r = requests.post(f"{BASE_URL}/api/auth/google/session",
                          json={"session_id": "bad-session-id-not-real"},
                          timeout=30)
        assert r.status_code in (401, 502), f"Expected 401/502 got {r.status_code}: {r.text}"


class TestGoogleSessionMocked:
    """Mock httpx.AsyncClient.get on the server module to simulate Emergent
    upstream success. Validates upsert behavior + session row creation."""

    def _patch_upstream(self, monkeypatch, payload, status_code=200):
        """Patch only the call site inside server.google_session by swapping
        `srv.httpx` with a stub that has its own AsyncClient. The httpx module
        used by the ASGI test client (via _make_async_client) is unaffected."""
        class _MockResp:
            def __init__(self, data, code):
                self.status_code = code
                self._data = data
            def json(self):
                return self._data

        class _MockAsyncClient:
            def __init__(self, *a, **kw): pass
            async def __aenter__(self): return self
            async def __aexit__(self, *a): return False
            async def get(self, url, headers=None):
                return _MockResp(payload, status_code)

        class _StubHttpx:
            AsyncClient = _MockAsyncClient
            HTTPError = httpx.HTTPError

        monkeypatch.setattr(srv, "httpx", _StubHttpx)

    def test_new_email_creates_user_with_promo_credits(self, monkeypatch):
        unique = uuid.uuid4().hex[:10]
        email = f"newuser_{unique}@test.com"
        session_token = f"sess_test_{unique}"
        self._patch_upstream(monkeypatch, {
            "id": f"g_test_{unique}",
            "email": email, "name": "New User", "picture": None,
            "session_token": session_token,
        })

        async def run():
            async with _make_async_client() as c:
                r = await c.post("/api/auth/google/session",
                                 json={"session_id": "fake-sid"})
                assert r.status_code == 200, r.text
                body = r.json()
                assert body["token"] == session_token
                assert body["user"]["email"] == email
                assert body["user"]["promo_balance"] == srv.SIGNUP_PROMO_CREDITS
                assert body["user"]["auth_provider"] == "google"
                assert "hashed_password" not in body["user"]
                # session_token now resolves via /auth/me
                me = await c.get("/api/auth/me", headers=_auth(session_token))
                assert me.status_code == 200, me.text
                assert me.json()["email"] == email
                # Exactly one user doc for this email
                count = await srv.db.users.count_documents({"email": email})
                assert count == 1, f"Expected 1 user for {email}, found {count}"
        _run(run())

    def test_repeat_email_does_not_duplicate(self, monkeypatch):
        unique = uuid.uuid4().hex[:10]
        email = f"repeat_{unique}@test.com"
        first_token = f"sess_first_{unique}"
        second_token = f"sess_second_{unique}"

        async def run():
            # First sign-in
            self._patch_upstream(monkeypatch, {
                "id": f"g_repeat_{unique}",
                "email": email, "name": "First Name", "picture": None,
                "session_token": first_token,
            })
            async with _make_async_client() as c:
                r1 = await c.post("/api/auth/google/session",
                                  json={"session_id": "sid1"})
                assert r1.status_code == 200, r1.text
                uid = r1.json()["user"]["id"]

            # Second sign-in (different picture/name to verify refresh)
            self._patch_upstream(monkeypatch, {
                "id": f"g_repeat_{unique}",
                "email": email, "name": "Updated Name",
                "picture": "https://example.com/pic.png",
                "session_token": second_token,
            })
            async with _make_async_client() as c:
                r2 = await c.post("/api/auth/google/session",
                                  json={"session_id": "sid2"})
                assert r2.status_code == 200, r2.text
                # Same user id, no duplicate row
                assert r2.json()["user"]["id"] == uid
                count = await srv.db.users.count_documents({"email": email})
                assert count == 1, f"Duplicate user created: {count}"
                # Name/picture refreshed
                u = await srv.db.users.find_one({"email": email})
                assert u["name"] == "Updated Name"
                assert u["picture"] == "https://example.com/pic.png"
        _run(run())

    def test_upstream_non_200_returns_401(self, monkeypatch):
        self._patch_upstream(monkeypatch, {}, status_code=403)

        async def run():
            async with _make_async_client() as c:
                r = await c.post("/api/auth/google/session",
                                 json={"session_id": "fake"})
                assert r.status_code == 401, r.text
        _run(run())

    def test_incomplete_response_returns_401(self, monkeypatch):
        # Missing session_token field
        self._patch_upstream(monkeypatch, {
            "email": "x@test.com", "name": "X", "picture": None,
        })

        async def run():
            async with _make_async_client() as c:
                r = await c.post("/api/auth/google/session",
                                 json={"session_id": "fake"})
                assert r.status_code == 401, r.text
        _run(run())


# ============================================================
# 6) /auth/logout
# ============================================================
class TestLogout:
    def test_logout_with_session_token_deletes_row(self):
        data, _ = _signup_http()
        uid = data["user"]["id"]
        sess_tok = f"sess_logout_{uuid.uuid4().hex}"
        expires = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
        _run(srv.db.user_sessions.insert_one({
            "session_token": sess_tok, "user_id": uid,
            "expires_at": expires, "created_at": srv.now_utc(),
        }))

        # Logout via public URL
        r = requests.post(f"{BASE_URL}/api/auth/logout",
                          headers={"Authorization": f"Bearer {sess_tok}"}, timeout=10)
        assert r.status_code == 200, r.text
        assert r.json().get("ok") is True

        # Row deleted
        gone = _run(srv.db.user_sessions.find_one({"session_token": sess_tok}))
        assert gone is None

        # /auth/me with that token now 401
        me = requests.get(f"{BASE_URL}/api/auth/me",
                          headers={"Authorization": f"Bearer {sess_tok}"}, timeout=10)
        assert me.status_code == 401

    def test_logout_with_jwt_is_noop_200(self):
        data, _ = _signup_http()
        r = requests.post(f"{BASE_URL}/api/auth/logout",
                          headers=_auth(data["token"]), timeout=10)
        assert r.status_code == 200, r.text
        # JWT still works after logout (stateless)
        me = requests.get(f"{BASE_URL}/api/auth/me",
                          headers=_auth(data["token"]), timeout=10)
        assert me.status_code == 200

    def test_logout_without_auth_is_noop_200(self):
        r = requests.post(f"{BASE_URL}/api/auth/logout", timeout=10)
        assert r.status_code == 200


# ============================================================
# 7) _extract_bearer unit behaviour
# ============================================================
class TestExtractBearer:
    def test_none_header(self):
        assert srv._extract_bearer(None) is None

    def test_empty_header(self):
        assert srv._extract_bearer("") is None

    def test_missing_scheme(self):
        assert srv._extract_bearer("xyz") is None

    def test_wrong_scheme(self):
        assert srv._extract_bearer("Basic abc") is None

    def test_proper_bearer(self):
        assert srv._extract_bearer("Bearer abc.def.ghi") == "abc.def.ghi"

    def test_case_insensitive_scheme(self):
        assert srv._extract_bearer("bearer abc") == "abc"

    def test_bearer_with_empty_token(self):
        assert srv._extract_bearer("Bearer ") is None


# ============================================================
# 8) Startup MongoDB indexes
# ============================================================
class TestStartupIndexes:
    def test_required_indexes_exist(self):
        async def run():
            users_idx = await srv.db.users.index_information()
            sess_idx = await srv.db.user_sessions.index_information()

            def has_unique_on(info, field):
                for name, spec in info.items():
                    keys = spec.get("key") or []
                    if len(keys) == 1 and keys[0][0] == field and spec.get("unique"):
                        return True
                return False

            assert has_unique_on(users_idx, "username"), f"users.username unique missing: {users_idx}"
            assert has_unique_on(users_idx, "email"), f"users.email unique missing: {users_idx}"
            assert has_unique_on(sess_idx, "session_token"), f"user_sessions.session_token unique missing: {sess_idx}"
        _run(run())
