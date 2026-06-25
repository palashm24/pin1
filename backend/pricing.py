"""
Multi-country pricing tiers (see PRE_LAUNCH_CHECKLIST Section 15).

We keep the wallet abstraction in integer "credits" — only the per-tier
COST / REWARD values change. Frontend reads `/api/pricing/me` to render
credits as the user's local currency.

For T3 (India) we kept the existing 5cr/3cr photo and 10cr/5cr video so
no existing user balances or transactions are invalidated.
"""

from typing import Dict, Any

# ISO 3166-1 alpha-2 country → tier
COUNTRY_TIER: Dict[str, str] = {
    # T1 — High income markets (World Bank GNI/cap ≥ $14,005)
    "US": "T1", "CA": "T1", "GB": "T1", "AU": "T1", "NZ": "T1",
    "JP": "T1", "KR": "T1", "SG": "T1", "AE": "T1", "SA": "T1", "QA": "T1", "KW": "T1", "BH": "T1", "OM": "T1",
    "IE": "T1", "DE": "T1", "FR": "T1", "IT": "T1", "ES": "T1", "NL": "T1", "CH": "T1",
    "SE": "T1", "NO": "T1", "DK": "T1", "FI": "T1", "AT": "T1", "BE": "T1", "PT": "T1",
    "IS": "T1", "LU": "T1", "MT": "T1", "CY": "T1", "EE": "T1", "LV": "T1", "LT": "T1", "SI": "T1", "SK": "T1",
    "GR": "T1", "HR": "T1", "IL": "T1", "HK": "T1", "TW": "T1",

    # T2 — Mid income ($4,516–$14,005)
    "BR": "T2", "MX": "T2", "AR": "T2", "CL": "T2", "CO": "T2", "PE": "T2", "UY": "T2",
    "TR": "T2", "ZA": "T2", "MY": "T2", "TH": "T2", "PH": "T2", "VN": "T2", "ID": "T2",
    "PL": "T2", "CZ": "T2", "HU": "T2", "RO": "T2", "BG": "T2", "RS": "T2",
    "RU": "T2", "CN": "T2", "KZ": "T2", "UA": "T2", "BY": "T2",

    # T3 — Lower income (default; covers India, S/SE Asia, Africa, etc.)
    "IN": "T3", "BD": "T3", "PK": "T3", "LK": "T3", "NP": "T3", "MM": "T3", "KH": "T3", "LA": "T3",
    "NG": "T3", "KE": "T3", "EG": "T3", "TZ": "T3", "UG": "T3", "GH": "T3", "ET": "T3", "MA": "T3", "DZ": "T3",
}

# Tier metadata + cost/reward in credits
PRICING_TIERS: Dict[str, Dict[str, Any]] = {
    "T1": {
        "currency": "USD", "symbol": "$",
        "credit_value": 0.50,             # 1 credit = $0.50
        "photo_cost": 6,   "photo_reward": 4,    # source $3 / receiver $2 / take $1 (33%)
        "video_cost": 10,  "video_reward": 6,    # source $5 / receiver $3 / take $2 (40%)
        "min_topup_credits": 20,          # $10
        "signup_bonus":      18,          # ≈ $9 promo (3 photos)
        "reaction_bonus":    2,           # $1 at 10 reactions
        "bounty_ladder":  [10, 20, 40],   # $5 → $10 → $20 as it ages
    },
    "T2": {
        "currency": "USD", "symbol": "$",
        "credit_value": 0.05,             # 1 credit = $0.05
        "photo_cost": 5,   "photo_reward": 3,    # source $0.25 / receiver $0.15 / take $0.10 (40%)
        "video_cost": 10,  "video_reward": 6,    # source $0.50 / receiver $0.30 / take $0.20 (40%)
        "min_topup_credits": 40,          # $2
        "signup_bonus":      15,          # $0.75
        "reaction_bonus":    2,
        "bounty_ladder":  [20, 40, 100],
    },
    "T3": {
        # India + lower-income — UNCHANGED to preserve existing balances/tests
        "currency": "INR", "symbol": "₹",
        "credit_value": 1.0,              # 1 credit = ₹1
        "photo_cost": 5,   "photo_reward": 3,    # source ₹5 / receiver ₹3 / take ₹2 (40%)
        "video_cost": 10,  "video_reward": 5,    # source ₹10 / receiver ₹5 / take ₹5 (50%)
        "min_topup_credits": 50,          # ₹50
        "signup_bonus":      100,         # ₹100 (existing welcome bonus)
        "reaction_bonus":    5,           # ₹5 at 10 reactions (existing)
        "bounty_ladder":  [25, 50, 100],  # ₹25 → ₹50 → ₹100
    },
}


def tier_for_country(country_code: str | None) -> str:
    """Map ISO-3166 alpha-2 country code to a pricing tier. Default to T3."""
    if not country_code:
        return "T3"
    code = country_code.upper().strip()
    return COUNTRY_TIER.get(code, "T3")


def pricing_for(user_or_country) -> dict:
    """Resolve the tier dict for a user document OR a country_code string."""
    if isinstance(user_or_country, dict):
        code = user_or_country.get("country_code") or "IN"
    else:
        code = user_or_country or "IN"
    tier = tier_for_country(code)
    info = dict(PRICING_TIERS[tier])
    info["tier"] = tier
    info["country_code"] = code.upper()
    return info


def media_cost_reward(user_doc: dict, media_type: str) -> tuple[int, int]:
    """Return (cost_in_credits, reward_in_credits) for the user's tier."""
    info = pricing_for(user_doc)
    if media_type == "video":
        return info["video_cost"], info["video_reward"]
    return info["photo_cost"], info["photo_reward"]
