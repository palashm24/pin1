"""
Regression retest: GET /api/requests/{rid} SEC-002 fix.

Previously a non-participant (candidate/3rd party) caller received a 403 once
the request status moved away from 'pending' (e.g. another user accepted it).
Fix: non-source/non-receiver callers should ALWAYS get a 200 with a public,
status-only subset (no media_base64 / messages) regardless of status.
"""
import time
import uuid

import pytest
import requests

from tests.conftest import BASE_URL


def _signup(api_client, suffix):
    username = f"TEST_bola_{suffix}_{uuid.uuid4().hex[:8]}"
    resp = api_client.post(
        f"{BASE_URL}/api/auth/signup",
        json={"username": username, "password": "pass123", "country_code": "US"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    token = data["token"]
    user_id = data["user"]["id"]
    return username, token, user_id


@pytest.fixture(scope="module")
def actors():
    """Create source (A), receiver (C), and non-participant candidate (B)."""
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    a_username, a_token, a_id = _signup(session, "A")
    b_username, b_token, b_id = _signup(session, "B")
    c_username, c_token, c_id = _signup(session, "C")
    return {
        "A": {"username": a_username, "token": a_token, "id": a_id},
        "B": {"username": b_username, "token": b_token, "id": b_id},
        "C": {"username": c_username, "token": c_token, "id": c_id},
    }


def _auth(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


@pytest.fixture(scope="module")
def created_request(actors):
    a = actors["A"]
    resp = requests.post(
        f"{BASE_URL}/api/requests/create",
        headers=_auth(a["token"]),
        json={"lat": 12.9716, "lng": 77.5946, "media_type": "photo", "note": "TEST bola fix request", "radius_m": 500, "funding": "auto"},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()


class TestGetRequestBolaFix:
    def test_source_can_read_full_request_pending(self, actors, created_request):
        a = actors["A"]
        rid = created_request["id"]
        resp = requests.get(f"{BASE_URL}/api/requests/{rid}", headers=_auth(a["token"]))
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "pending"
        assert "media_base64" in data
        assert "messages" in data

    def test_non_participant_gets_public_subset_while_pending(self, actors, created_request):
        b = actors["B"]
        rid = created_request["id"]
        resp = requests.get(f"{BASE_URL}/api/requests/{rid}", headers=_auth(b["token"]))
        assert resp.status_code == 200, resp.text
        data = resp.json()
        assert data["status"] == "pending"
        assert data["id"] == rid
        # Must NOT leak private fields
        assert "media_base64" not in data
        assert "messages" not in data

    def test_receiver_accepts_request(self, actors, created_request):
        c = actors["C"]
        rid = created_request["id"]
        resp = requests.post(
            f"{BASE_URL}/api/requests/accept",
            headers=_auth(c["token"]),
            json={"request_id": rid},
        )
        assert resp.status_code == 200, resp.text
        data = resp.json()
        assert data["status"] == "accepted"
        assert data["accepted_by"] == c["id"]

    def test_non_participant_no_longer_403_after_accept(self, actors, created_request):
        """Core regression check: B must get 200 (not 403) once status changed."""
        b = actors["B"]
        rid = created_request["id"]
        resp = requests.get(f"{BASE_URL}/api/requests/{rid}", headers=_auth(b["token"]))
        assert resp.status_code == 200, f"Expected 200, got {resp.status_code}: {resp.text}"
        data = resp.json()
        assert data["status"] == "accepted"
        assert "media_base64" not in data
        assert "messages" not in data
        # Public metadata should still be present
        for key in ("id", "source_id", "lat", "lng", "media_type", "reward", "note", "location_name", "created_at", "expires_at", "accepted_by_username"):
            assert key in data, f"missing public field {key}"

    def test_receiver_and_source_still_get_full_data_after_accept(self, actors, created_request):
        a = actors["A"]
        c = actors["C"]
        rid = created_request["id"]
        for actor in (a, c):
            resp = requests.get(f"{BASE_URL}/api/requests/{rid}", headers=_auth(actor["token"]))
            assert resp.status_code == 200
            data = resp.json()
            assert "media_base64" in data
            assert "messages" in data

    def test_unrelated_random_id_still_404(self, actors):
        b = actors["B"]
        fake_id = str(uuid.uuid4())
        resp = requests.get(f"{BASE_URL}/api/requests/{fake_id}", headers=_auth(b["token"]))
        assert resp.status_code == 404
