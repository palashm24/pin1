"""
Tests for the reject-fairness fix and chat-during-accepted feature (2026-01 session):

- POST /api/requests/reject: receiver keeps full `reward`, source only gets margin
  refunded (cost - reward), no rating penalty applied to receiver, response has
  {refunded, receiver_paid} fields.
- POST /api/requests/chat: allowed while status == 'accepted' (before delivery),
  not just after delivery.
- Full lifecycle: create -> accept -> deliver -> reject, verifying balances/status
  transition and no credits created out of thin air (margin + reward == cost).
"""
import os
import time
import uuid

import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "").rstrip("/")
API = f"{BASE_URL}/api"

LAT, LNG = 12.9716, 77.5946  # Bengaluru, arbitrary shared location


def _signup(session, username):
    r = session.post(f"{API}/auth/signup", json={"username": username, "password": "pass1234"})
    assert r.status_code == 200, r.text
    data = r.json()
    session.headers.update({"Authorization": f"Bearer {data['token']}"})
    return data


def _set_location(session, lat=LAT, lng=LNG):
    r = session.post(f"{API}/user/location", json={"lat": lat, "lng": lng})
    assert r.status_code == 200


def _set_available(session, available=True):
    # best effort; endpoint may vary in name, ignore failure
    session.post(f"{API}/user/availability", json={"available": available})


@pytest.fixture(scope="module")
def source_and_receiver():
    suffix = uuid.uuid4().hex[:8]
    source = requests.Session()
    receiver = requests.Session()
    source.headers.update({"Content-Type": "application/json"})
    receiver.headers.update({"Content-Type": "application/json"})

    src_user = _signup(source, f"TEST_src_{suffix}")
    recv_user = _signup(receiver, f"TEST_recv_{suffix}")

    _set_location(source)
    _set_location(receiver)
    _set_available(receiver, True)

    return source, receiver, src_user, recv_user


def _get_balance(session):
    r = session.get(f"{API}/wallet/balance")
    assert r.status_code == 200
    return r.json()


def _create_and_accept_video_request(source, receiver, note="TEST reject fairness"):
    """Create a video request as source, accept as receiver. Returns request dict."""
    r = source.post(f"{API}/requests/create", json={
        "lat": LAT, "lng": LNG, "media_type": "video", "note": note, "radius_m": 2000, "funding": "auto"
    })
    assert r.status_code == 200, r.text
    req = r.json()
    rid = req["id"]

    # Try accept a few times in case candidate list population race
    for _ in range(5):
        acc = receiver.post(f"{API}/requests/accept", json={"request_id": rid})
        if acc.status_code == 200:
            break
        time.sleep(1)
    assert acc.status_code == 200, acc.text
    return req, acc.json()


class TestChatDuringAccepted:
    def test_chat_allowed_while_accepted_before_delivery(self, source_and_receiver):
        source, receiver, src_user, recv_user = source_and_receiver
        req, _ = _create_and_accept_video_request(source, receiver, note="TEST chat accepted phase")
        rid = req["id"]

        # Source sends a message while status == accepted (not delivered yet)
        r = source.post(f"{API}/requests/chat", json={"request_id": rid, "text": "TEST hello agent, still accepted"})
        assert r.status_code == 200, r.text
        msg = r.json()
        assert msg["text"] == "TEST hello agent, still accepted"

        # Verify persisted via GET
        get_r = source.get(f"{API}/requests/{rid}")
        assert get_r.status_code == 200
        messages = get_r.json().get("messages", [])
        assert any(m["text"] == "TEST hello agent, still accepted" for m in messages)

        # Receiver can reply too while accepted
        r2 = receiver.post(f"{API}/requests/chat", json={"request_id": rid, "text": "TEST on my way"})
        assert r2.status_code == 200, r2.text


class TestRejectFairness:
    def test_reject_pays_receiver_full_reward_and_refunds_only_margin(self, source_and_receiver):
        source, receiver, src_user, recv_user = source_and_receiver
        req, accepted = _create_and_accept_video_request(source, receiver, note="TEST reject payout math")
        rid = req["id"]
        cost = req["cost"]
        reward = req["reward"]
        expected_margin = max(cost - reward, 0)

        # balances BEFORE delivery/reject
        src_balance_before = _get_balance(source)
        recv_balance_before = _get_balance(receiver)

        # receiver rating before
        recv_profile_before = receiver.get(f"{API}/auth/me").json() if receiver.get(f"{API}/auth/me").status_code == 200 else {}

        # Deliver a video (skips vision moderation for photo-only path)
        deliver_r = receiver.post(f"{API}/requests/deliver", json={
            "request_id": rid, "media_base64": "data:video/mp4;base64,QUFBQQ=="
        })
        assert deliver_r.status_code == 200, deliver_r.text

        # Now reject as source
        reject_r = source.post(f"{API}/requests/reject", json={"request_id": rid, "reason": "TEST wrong video"})
        assert reject_r.status_code == 200, reject_r.text
        body = reject_r.json()

        assert body["refunded"] == expected_margin, f"expected margin {expected_margin}, got {body}"
        assert body["receiver_paid"] == reward, f"expected reward {reward}, got {body}"

        # Verify request status transitioned
        get_r = source.get(f"{API}/requests/{rid}")
        assert get_r.status_code == 200
        assert get_r.json()["status"] == "rejected"

        # Verify balances actually changed by the right amounts
        src_balance_after = _get_balance(source)
        recv_balance_after = _get_balance(receiver)

        bucket = body["bucket"]  # "promo" or "cash"
        src_key = f"{bucket}_balance"
        recv_key = f"{bucket}_balance"

        assert src_balance_after[src_key] == pytest.approx(src_balance_before[src_key] + expected_margin)
        assert recv_balance_after[recv_key] == pytest.approx(recv_balance_before[recv_key] + reward)

        # No credits created/destroyed out of thin air: margin + reward == cost
        assert expected_margin + reward == cost

        # Double reject should fail
        reject_again = source.post(f"{API}/requests/reject", json={"request_id": rid, "reason": "TEST again"})
        assert reject_again.status_code == 400

    def test_reject_does_not_penalize_receiver_rating(self, source_and_receiver):
        source, receiver, src_user, recv_user = source_and_receiver
        req, accepted = _create_and_accept_video_request(source, receiver, note="TEST reject no rating penalty")
        rid = req["id"]

        recv_me_before = receiver.get(f"{API}/auth/me")
        rating_avg_before = recv_me_before.json().get("rating_avg") if recv_me_before.status_code == 200 else None
        rating_count_before = recv_me_before.json().get("rating_count") if recv_me_before.status_code == 200 else None

        deliver_r = receiver.post(f"{API}/requests/deliver", json={
            "request_id": rid, "media_base64": "data:video/mp4;base64,QUFBQQ=="
        })
        assert deliver_r.status_code == 200, deliver_r.text

        reject_r = source.post(f"{API}/requests/reject", json={"request_id": rid, "reason": "TEST rating check"})
        assert reject_r.status_code == 200, reject_r.text

        recv_me_after = receiver.get(f"{API}/auth/me")
        if recv_me_after.status_code == 200 and rating_avg_before is not None:
            assert recv_me_after.json().get("rating_avg") == rating_avg_before
            assert recv_me_after.json().get("rating_count") == rating_count_before

    def test_chat_after_rejection_still_readable_but_not_sendable(self, source_and_receiver):
        source, receiver, src_user, recv_user = source_and_receiver
        req, accepted = _create_and_accept_video_request(source, receiver, note="TEST post-reject chat readonly")
        rid = req["id"]

        # message during accepted phase
        source.post(f"{API}/requests/chat", json={"request_id": rid, "text": "TEST before delivery"})

        deliver_r = receiver.post(f"{API}/requests/deliver", json={
            "request_id": rid, "media_base64": "data:video/mp4;base64,QUFBQQ=="
        })
        assert deliver_r.status_code == 200

        reject_r = source.post(f"{API}/requests/reject", json={"request_id": rid, "reason": "TEST"})
        assert reject_r.status_code == 200

        # messages still visible via GET
        get_r = source.get(f"{API}/requests/{rid}")
        messages = get_r.json().get("messages", [])
        assert any(m["text"] == "TEST before delivery" for m in messages)

        # sending a new message after rejection should now fail (status not in accepted/delivered)
        chat_after = source.post(f"{API}/requests/chat", json={"request_id": rid, "text": "TEST after reject"})
        assert chat_after.status_code == 400


class TestRegressionNormalRateFlow:
    def test_normal_rate_flow_still_works(self, source_and_receiver):
        source, receiver, src_user, recv_user = source_and_receiver
        req, accepted = _create_and_accept_video_request(source, receiver, note="TEST normal rate flow")
        rid = req["id"]
        reward = req["reward"]

        recv_balance_before = _get_balance(receiver)

        deliver_r = receiver.post(f"{API}/requests/deliver", json={
            "request_id": rid, "media_base64": "data:video/mp4;base64,QUFBQQ=="
        })
        assert deliver_r.status_code == 200

        rate_r = source.post(f"{API}/requests/rate", json={"request_id": rid, "stars": 5})
        assert rate_r.status_code == 200, rate_r.text

        get_r = source.get(f"{API}/requests/{rid}")
        assert get_r.json()["status"] == "rated"

        recv_balance_after = _get_balance(receiver)
        bucket = req["funding_source"]
        key = f"{bucket}_balance"
        assert recv_balance_after[key] == pytest.approx(recv_balance_before[key] + reward)
