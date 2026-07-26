"""
Iteration 13 — Smoke regression after DB seed for App Store screenshots.

Verifies no regressions from seeding demo user 'alex_delhi' with 4 spot posts
and 3 community alerts. No code was changed — only DB seed data.
"""
import os
import pytest
import requests

BASE_URL = os.environ.get(
    "EXPO_BACKEND_URL",
    "https://location-lens-beta.preview.emergentagent.com",
).rstrip("/")

TIMEOUT = 20


@pytest.fixture(scope="module")
def auth_token():
    """Login as pre-seeded agent_one to obtain a JWT."""
    r = requests.post(
        f"{BASE_URL}/api/auth/login",
        json={"username": "agent_one", "password": "pass123"},
        timeout=TIMEOUT,
    )
    if r.status_code != 200:
        pytest.skip(f"agent_one login failed: {r.status_code} {r.text}")
    data = r.json()
    return data.get("token") or data.get("access_token")


# --------- Public endpoints ---------

def test_pricing_me_public():
    r = requests.get(f"{BASE_URL}/api/pricing/me", timeout=TIMEOUT)
    assert r.status_code == 200, r.text
    body = r.json()
    assert isinstance(body, dict)


def test_badge_tiers():
    r = requests.get(f"{BASE_URL}/api/badge/tiers", timeout=TIMEOUT)
    assert r.status_code == 200, r.text


def test_report_reasons():
    r = requests.get(f"{BASE_URL}/api/user/report/reasons", timeout=TIMEOUT)
    assert r.status_code == 200, r.text


def test_legal_privacy():
    r = requests.get(f"{BASE_URL}/api/legal/privacy", timeout=TIMEOUT)
    assert r.status_code == 200, r.text


def test_legal_terms():
    r = requests.get(f"{BASE_URL}/api/legal/terms", timeout=TIMEOUT)
    assert r.status_code == 200, r.text


# --------- Auth-gated endpoints ---------

def test_onboarding_status(auth_token):
    r = requests.get(
        f"{BASE_URL}/api/onboarding/status",
        headers={"Authorization": f"Bearer {auth_token}"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text


def test_streak_me(auth_token):
    r = requests.get(
        f"{BASE_URL}/api/streak/me",
        headers={"Authorization": f"Bearer {auth_token}"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text


# --------- Seeded data endpoints ---------

# Substring markers for seeded spots (allows minor caption wording variations)
EXPECTED_CAPTION_MARKERS = [
    "Sunset at India Gate",
    "Chandni Chowk food scene",
    "Lodhi Gardens jog track",
    "Metro packed to the roof at Rajiv Chowk",
]


def test_spot_trending_includes_seeded_spots():
    r = requests.get(f"{BASE_URL}/api/spot/trending?limit=50", timeout=TIMEOUT)
    assert r.status_code == 200, r.text
    body = r.json()
    items = body if isinstance(body, list) else body.get("spots") or body.get("items") or body.get("data") or []
    assert isinstance(items, list), f"unexpected shape: {type(body)} -> {body!r}"

    captions = []
    for it in items:
        cap = it.get("caption") or it.get("text") or it.get("description")
        if cap:
            captions.append(cap.strip())

    missing = [m for m in EXPECTED_CAPTION_MARKERS if not any(m in c for c in captions)]
    assert not missing, f"Missing seeded caption markers: {missing}. Got captions: {captions}"


EXPECTED_ALERT_CATEGORIES = {"traffic", "sale", "weather"}


def test_alerts_nearby_includes_seeded_alerts():
    """Verify all 3 seeded alerts are reachable via /api/alerts/nearby.

    The 'sale' alert is at Nehru Place (28.55, 77.253) which is ~7km from
    India Gate (28.6139, 77.2090) — outside the 5km ALERT_NEARBY_RADIUS_KM.
    So we query both centers and union the results to prove all 3 exist.
    """
    r1 = requests.get(
        f"{BASE_URL}/api/alerts/nearby?lat=28.6139&lng=77.2090",
        timeout=TIMEOUT,
    )
    assert r1.status_code == 200, r1.text
    items1 = r1.json() if isinstance(r1.json(), list) else []

    r2 = requests.get(
        f"{BASE_URL}/api/alerts/nearby?lat=28.55&lng=77.253",
        timeout=TIMEOUT,
    )
    assert r2.status_code == 200, r2.text
    items2 = r2.json() if isinstance(r2.json(), list) else []

    all_items = items1 + items2
    cats = {a.get("category") for a in all_items if a.get("category")}
    missing = EXPECTED_ALERT_CATEGORIES - cats
    assert not missing, (
        f"Missing alert categories across nearby queries: {missing}. "
        f"India Gate cats={{{[a.get('category') for a in items1]}}}, "
        f"Nehru Place cats={{{[a.get('category') for a in items2]}}}"
    )


# --------- iOS bundle smoke ---------

def test_ios_bundle_returns_200():
    url = f"{BASE_URL}/node_modules/expo-router/entry.bundle?platform=ios"
    r = requests.get(url, timeout=60)
    assert r.status_code == 200, f"iOS bundle status {r.status_code}"
