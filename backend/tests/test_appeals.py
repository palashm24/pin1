"""
Tests for the appeal/dispute flow (2026-01 session):

- POST /api/requests/appeal: only assigned receiver (accepted_by) can appeal;
  only on disputable statuses ('rejected','rejected_safety','rejected_quality');
  reason min 5 chars; sets appeal={reason,status:pending,...}; second call 400.
- GET /api/admin/appeals?status=: admin-only (403 for non-admin), filters by
  appeal.status.
- POST /api/admin/appeals/{rid}/resolve: admin-only; approve on rejected_safety
  decrements receiver strikes by 1 (floor 0); approve/deny on rejected /
  rejected_quality does NOT touch credits/strikes; double-resolve -> 400.
- Admin: agent_one/pass123 (is_admin=true), Non-admin: agent_two/pass123.
"""
import os
import time
import uuid

import pytest
import pymongo
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "").rstrip("/")
API = f"{BASE_URL}/api"
MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "livelens_db")

LAT, LNG = 12.9716, 77.5946


def _signup(session, username, password="pass1234"):
    r = session.post(f"{API}/auth/signup", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    data = r.json()
    session.headers.update({"Authorization": f"Bearer {data['token']}"})
    return data


def _login(session, username, password):
    r = session.post(f"{API}/auth/login", json={"username": username, "password": password})
    if r.status_code != 200:
        return None
    data = r.json()
    session.headers.update({"Authorization": f"Bearer {data['token']}"})
    return data


def _set_location(session, lat=LAT, lng=LNG):
    session.post(f"{API}/user/location", json={"lat": lat, "lng": lng})


@pytest.fixture(scope="module")
def db():
    client = pymongo.MongoClient(MONGO_URL)
    return client[DB_NAME]


@pytest.fixture(scope="module")
def source_and_receiver():
    suffix = uuid.uuid4().hex[:6]
    source = requests.Session()
    receiver = requests.Session()
    source.headers.update({"Content-Type": "application/json"})
    receiver.headers.update({"Content-Type": "application/json"})
    src_user = _signup(source, f"TSTapS{suffix}")
    recv_user = _signup(receiver, f"TSTapR{suffix}")
    _set_location(source)
    _set_location(receiver)
    return source, receiver, src_user, recv_user


@pytest.fixture(scope="module")
def admin_session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    data = _login(s, "agent_one", "pass123")
    if not data:
        pytest.skip("agent_one/pass123 admin login failed")
    return s


@pytest.fixture(scope="module")
def nonadmin_session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    data = _login(s, "agent_two", "pass123")
    if not data:
        pytest.skip("agent_two/pass123 login failed")
    return s


def _create_deliver_reject(source, receiver, note):
    r = source.post(f"{API}/requests/create", json={
        "lat": LAT, "lng": LNG, "media_type": "video", "note": note, "radius_m": 2000, "funding": "auto"
    })
    assert r.status_code == 200, r.text
    req = r.json()
    rid = req["id"]
    for _ in range(5):
        acc = receiver.post(f"{API}/requests/accept", json={"request_id": rid})
        if acc.status_code == 200:
            break
        time.sleep(1)
    assert acc.status_code == 200, acc.text
    deliver_r = receiver.post(f"{API}/requests/deliver", json={
        "request_id": rid, "media_base64": "data:video/mp4;base64,QUFBQQ=="
    })
    assert deliver_r.status_code == 200, deliver_r.text
    reject_r = source.post(f"{API}/requests/reject", json={"request_id": rid, "reason": f"{note} reject reason"})
    assert reject_r.status_code == 200, reject_r.text
    return rid, req


class TestSubmitAppeal:
    def test_receiver_can_appeal_rejected(self, source_and_receiver):
        source, receiver, _, _ = source_and_receiver
        rid, req = _create_deliver_reject(source, receiver, "TEST appeal basic")

        r = receiver.post(f"{API}/requests/appeal", json={"request_id": rid, "reason": "This is unfair"})
        assert r.status_code == 200, r.text
        appeal = r.json()["appeal"]
        assert appeal["status"] == "pending"
        assert appeal["original_status"] == "rejected"
        assert appeal["reason"] == "This is unfair"

        # verify persisted
        get_r = receiver.get(f"{API}/requests/{rid}")
        assert get_r.json()["appeal"]["status"] == "pending"

    def test_source_cannot_appeal(self, source_and_receiver):
        source, receiver, _, _ = source_and_receiver
        rid, req = _create_deliver_reject(source, receiver, "TEST appeal source blocked")
        r = source.post(f"{API}/requests/appeal", json={"request_id": rid, "reason": "I want to appeal too"})
        assert r.status_code == 403, r.text

    def test_appeal_requires_min_length_reason(self, source_and_receiver):
        source, receiver, _, _ = source_and_receiver
        rid, req = _create_deliver_reject(source, receiver, "TEST appeal short reason")
        r = receiver.post(f"{API}/requests/appeal", json={"request_id": rid, "reason": "hi"})
        assert r.status_code == 422, r.text  # pydantic validation

    def test_double_appeal_400(self, source_and_receiver):
        source, receiver, _, _ = source_and_receiver
        rid, req = _create_deliver_reject(source, receiver, "TEST appeal double")
        r1 = receiver.post(f"{API}/requests/appeal", json={"request_id": rid, "reason": "First appeal reason"})
        assert r1.status_code == 200, r1.text
        r2 = receiver.post(f"{API}/requests/appeal", json={"request_id": rid, "reason": "Second appeal try"})
        assert r2.status_code == 400, r2.text

    def test_appeal_on_non_disputable_status_400(self, source_and_receiver):
        source, receiver, _, _ = source_and_receiver
        r = source.post(f"{API}/requests/create", json={
            "lat": LAT, "lng": LNG, "media_type": "video", "note": "TEST appeal wrong status", "radius_m": 2000, "funding": "auto"
        })
        assert r.status_code == 200
        req = r.json()
        rid = req["id"]
        for _ in range(5):
            acc = receiver.post(f"{API}/requests/accept", json={"request_id": rid})
            if acc.status_code == 200:
                break
            time.sleep(1)
        assert acc.status_code == 200
        # status is 'accepted', not disputable
        r2 = receiver.post(f"{API}/requests/appeal", json={"request_id": rid, "reason": "trying too early"})
        assert r2.status_code == 400, r2.text


class TestAdminGating:
    def test_nonadmin_403_on_list(self, nonadmin_session):
        r = nonadmin_session.get(f"{API}/admin/appeals", params={"status": "pending"})
        assert r.status_code == 403, r.text

    def test_nonadmin_403_on_resolve(self, nonadmin_session):
        r = nonadmin_session.post(f"{API}/admin/appeals/nonexistent-id/resolve", json={"decision": "approve", "note": "n"})
        assert r.status_code == 403, r.text

    def test_admin_can_list_pending(self, admin_session):
        r = admin_session.get(f"{API}/admin/appeals", params={"status": "pending"})
        assert r.status_code == 200, r.text
        data = r.json()
        assert isinstance(data, list)
        if data:
            item = data[0]
            for key in ["id", "status", "media_type", "reward", "cost", "source_username",
                        "accepted_by_username", "appeal", "created_at"]:
                assert key in item
            assert "media_base64" not in item
            assert "messages" not in item


class TestResolveAppeal:
    def test_deny_rejected_does_not_touch_credits(self, source_and_receiver, admin_session):
        source, receiver, _, _ = source_and_receiver
        rid, req = _create_deliver_reject(source, receiver, "TEST appeal deny no credit change")
        receiver.post(f"{API}/requests/appeal", json={"request_id": rid, "reason": "please review this deny case"})

        recv_bal_before = receiver.get(f"{API}/wallet/balance").json()
        recv_before = receiver.get(f"{API}/auth/me").json()

        r = admin_session.post(f"{API}/admin/appeals/{rid}/resolve", json={"decision": "deny", "note": "not valid"})
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "denied"

        get_r = receiver.get(f"{API}/requests/{rid}")
        appeal = get_r.json()["appeal"]
        assert appeal["status"] == "denied"
        assert appeal["admin_note"] == "not valid"
        assert appeal["resolved_at"] is not None
        assert appeal["resolved_by"] is not None

        recv_bal_after = receiver.get(f"{API}/wallet/balance").json()
        recv_after = receiver.get(f"{API}/auth/me").json()
        assert recv_bal_after == recv_bal_before
        assert recv_after.get("strikes", 0) == recv_before.get("strikes", 0)

    def test_approve_rejected_does_not_touch_credits(self, source_and_receiver, admin_session):
        source, receiver, _, _ = source_and_receiver
        rid, req = _create_deliver_reject(source, receiver, "TEST appeal approve rejected no credit")
        receiver.post(f"{API}/requests/appeal", json={"request_id": rid, "reason": "please approve this one"})

        recv_bal_before = receiver.get(f"{API}/wallet/balance").json()

        r = admin_session.post(f"{API}/admin/appeals/{rid}/resolve", json={"decision": "approve", "note": "ok fine"})
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "approved"

        recv_bal_after = receiver.get(f"{API}/wallet/balance").json()
        # No automatic credit change for plain 'rejected' appeal approval
        assert recv_bal_after == recv_bal_before

    def test_double_resolve_400(self, source_and_receiver, admin_session):
        source, receiver, _, _ = source_and_receiver
        rid, req = _create_deliver_reject(source, receiver, "TEST appeal double resolve")
        receiver.post(f"{API}/requests/appeal", json={"request_id": rid, "reason": "resolve me once please"})
        r1 = admin_session.post(f"{API}/admin/appeals/{rid}/resolve", json={"decision": "deny", "note": "n1"})
        assert r1.status_code == 200
        r2 = admin_session.post(f"{API}/admin/appeals/{rid}/resolve", json={"decision": "approve", "note": "n2"})
        assert r2.status_code == 400, r2.text

    def test_approve_rejected_safety_decrements_strike(self, source_and_receiver, admin_session, db):
        source, receiver, src_user, recv_user = source_and_receiver
        # Create+accept a fresh request, then directly manipulate DB to
        # simulate a rejected_safety outcome (moderation LLM key inactive so
        # this path can't be triggered end-to-end via a real photo).
        r = source.post(f"{API}/requests/create", json={
            "lat": LAT, "lng": LNG, "media_type": "video", "note": "TEST safety strike appeal", "radius_m": 2000, "funding": "auto"
        })
        assert r.status_code == 200
        req = r.json()
        rid = req["id"]
        for _ in range(5):
            acc = receiver.post(f"{API}/requests/accept", json={"request_id": rid})
            if acc.status_code == 200:
                break
            time.sleep(1)
        assert acc.status_code == 200

        recv_id = recv_user["user"]["id"] if "user" in recv_user else recv_user.get("id")
        # give receiver >=1 strikes and set request to rejected_safety directly via DB
        db.users.update_one({"id": recv_id}, {"$set": {"strikes": 2}})
        db.requests.update_one({"id": rid}, {"$set": {"status": "rejected_safety"}})

        recv_before = receiver.get(f"{API}/auth/me").json()
        assert recv_before.get("strikes") == 2

        appeal_r = receiver.post(f"{API}/requests/appeal", json={"request_id": rid, "reason": "safety block was wrong here"})
        assert appeal_r.status_code == 200, appeal_r.text

        resolve_r = admin_session.post(f"{API}/admin/appeals/{rid}/resolve", json={"decision": "approve", "note": "strike cleared"})
        assert resolve_r.status_code == 200, resolve_r.text

        recv_after = receiver.get(f"{API}/auth/me").json()
        assert recv_after.get("strikes") == 1, f"expected strikes decremented by 1, got {recv_after.get('strikes')}"

    def test_strike_never_goes_below_zero(self, source_and_receiver, admin_session, db):
        source, receiver, src_user, recv_user = source_and_receiver
        r = source.post(f"{API}/requests/create", json={
            "lat": LAT, "lng": LNG, "media_type": "video", "note": "TEST safety strike floor zero", "radius_m": 2000, "funding": "auto"
        })
        assert r.status_code == 200
        req = r.json()
        rid = req["id"]
        for _ in range(5):
            acc = receiver.post(f"{API}/requests/accept", json={"request_id": rid})
            if acc.status_code == 200:
                break
            time.sleep(1)
        assert acc.status_code == 200

        recv_id = recv_user["user"]["id"] if "user" in recv_user else recv_user.get("id")
        db.users.update_one({"id": recv_id}, {"$set": {"strikes": 0}})
        db.requests.update_one({"id": rid}, {"$set": {"status": "rejected_safety"}})

        receiver.post(f"{API}/requests/appeal", json={"request_id": rid, "reason": "another safety appeal here"})
        resolve_r = admin_session.post(f"{API}/admin/appeals/{rid}/resolve", json={"decision": "approve", "note": "floor test"})
        assert resolve_r.status_code == 200, resolve_r.text

        recv_after = receiver.get(f"{API}/auth/me").json()
        assert recv_after.get("strikes") == 0
