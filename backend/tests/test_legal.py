"""Tests for the legal endpoints (Privacy Policy + Terms of Service).

These are static HTML endpoints that must be public (no auth) and cacheable.
Also verifies no regression on other public endpoints.
"""
import os
import pytest
import requests

BASE_URL = (os.environ.get("EXPO_BACKEND_URL")
            or os.environ.get("EXPO_PUBLIC_BACKEND_URL")
            or "https://location-lens-beta.preview.emergentagent.com").rstrip("/")


@pytest.fixture(scope="module")
def sess():
    s = requests.Session()
    return s


# ---------- Privacy Policy ----------
class TestLegalPrivacy:
    def test_returns_200(self, sess):
        r = sess.get(f"{BASE_URL}/api/legal/privacy", timeout=15)
        assert r.status_code == 200, r.text[:300]

    def test_content_type_html(self, sess):
        r = sess.get(f"{BASE_URL}/api/legal/privacy", timeout=15)
        ct = r.headers.get("content-type", "").lower()
        assert "text/html" in ct, f"Content-Type={ct}"

    def test_cache_control_header(self, sess):
        r = sess.get(f"{BASE_URL}/api/legal/privacy", timeout=15)
        cc = r.headers.get("cache-control", "").lower()
        assert "public" in cc and "max-age=3600" in cc, f"Cache-Control={cc}"

    def test_no_auth_required(self, sess):
        # explicitly send NO Authorization header
        r = requests.get(f"{BASE_URL}/api/legal/privacy", timeout=15)
        assert r.status_code == 200

    def test_body_starts_with_doctype(self, sess):
        r = sess.get(f"{BASE_URL}/api/legal/privacy", timeout=15)
        body = r.text.lstrip()
        assert body.lower().startswith("<!doctype html>"), body[:120]

    def test_title(self, sess):
        r = sess.get(f"{BASE_URL}/api/legal/privacy", timeout=15)
        assert "<title>Privacy Policy · pin1</title>" in r.text

    def test_sections_present(self, sess):
        r = sess.get(f"{BASE_URL}/api/legal/privacy", timeout=15)
        body = r.text
        required = [
            "Who we are",
            "What we collect and why",
            "How we use your data",
            "Who we share data with",
            "Retention",
            "Your rights",
            "Children",
            "Security",
            "International transfers",
            "Changes to this policy",
            "Contact",
        ]
        missing = [s for s in required if s not in body]
        assert not missing, f"Missing sections: {missing}"
        # >= 11 <h2>
        h2_count = body.count("<h2>")
        assert h2_count >= 11, f"Expected >=11 h2 sections, got {h2_count}"


# ---------- Terms of Service ----------
class TestLegalTerms:
    def test_returns_200(self, sess):
        r = sess.get(f"{BASE_URL}/api/legal/terms", timeout=15)
        assert r.status_code == 200, r.text[:300]

    def test_content_type_html(self, sess):
        r = sess.get(f"{BASE_URL}/api/legal/terms", timeout=15)
        ct = r.headers.get("content-type", "").lower()
        assert "text/html" in ct, f"Content-Type={ct}"

    def test_cache_control_header(self, sess):
        r = sess.get(f"{BASE_URL}/api/legal/terms", timeout=15)
        cc = r.headers.get("cache-control", "").lower()
        assert "public" in cc and "max-age=3600" in cc, f"Cache-Control={cc}"

    def test_no_auth_required(self, sess):
        r = requests.get(f"{BASE_URL}/api/legal/terms", timeout=15)
        assert r.status_code == 200

    def test_body_starts_with_doctype(self, sess):
        r = sess.get(f"{BASE_URL}/api/legal/terms", timeout=15)
        body = r.text.lstrip()
        assert body.lower().startswith("<!doctype html>"), body[:120]

    def test_title(self, sess):
        r = sess.get(f"{BASE_URL}/api/legal/terms", timeout=15)
        assert "<title>Terms of Service · pin1</title>" in r.text

    def test_sections_present(self, sess):
        r = sess.get(f"{BASE_URL}/api/legal/terms", timeout=15)
        body = r.text
        required = [
            "Acceptance",
            "Eligibility",
            "Your account",
            "What pin1 does",
            "Content rules",
            "Community alerts",
            "Payments and payouts",
            "Refunds",
            "Ownership",
            "Reporting and enforcement",
            "Termination",
            "Disclaimers",
            "Limitation of liability",
            "Governing law and disputes",
            "Changes to these Terms",
            "Contact",
        ]
        missing = [s for s in required if s not in body]
        assert not missing, f"Missing sections: {missing}"
        h2_count = body.count("<h2>")
        assert h2_count >= 16, f"Expected >=16 h2 sections, got {h2_count}"


# ---------- Regression tests: previously working public endpoints ----------
class TestRegressionPublic:
    """These endpoints previously returned 200 without auth (or with optional
    auth returning defaults). Verify legal changes did not break them."""

    def test_pricing_me(self, sess):
        r = sess.get(f"{BASE_URL}/api/pricing/me", timeout=15)
        assert r.status_code == 200, r.text[:200]
        data = r.json()
        assert "tier" in data and "currency" in data

    def test_badge_tiers(self, sess):
        r = sess.get(f"{BASE_URL}/api/badge/tiers", timeout=15)
        assert r.status_code == 200, r.text[:200]
        assert isinstance(r.json(), (list, dict))

    def test_alerts_categories(self, sess):
        r = sess.get(f"{BASE_URL}/api/alerts/categories", timeout=15)
        assert r.status_code == 200, r.text[:200]

    def test_user_report_reasons(self, sess):
        r = sess.get(f"{BASE_URL}/api/user/report/reasons", timeout=15)
        assert r.status_code == 200, r.text[:200]

    def test_spot_trending(self, sess):
        r = sess.get(f"{BASE_URL}/api/spot/trending?limit=5", timeout=15)
        assert r.status_code == 200, r.text[:200]
        assert isinstance(r.json(), list)


# ---------- iOS bundle sanity ----------
class TestExpoBundle:
    def test_ios_bundle_compiles(self, sess):
        url = f"{BASE_URL}/node_modules/expo-router/entry.bundle?platform=ios"
        r = sess.get(url, timeout=60)
        assert r.status_code == 200, r.text[:400]
