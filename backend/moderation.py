"""
Trust & Safety moderation helpers (Layers 3 & 4).

Layer 3 (image): single Claude Haiku 4.5 vision call returns JSON
verdict on NSFW / gore / illegal / relevance / quality.

Layer 4 (text):   Claude Haiku 4.5 text call vets request `note` for
illegal / sexual / harassing content before any receiver sees it.

Both calls are best-effort: if the LLM is unreachable we fail OPEN (allow
through) so the app never deadlocks. Strikes are only applied when we get
a confident negative verdict.
"""
from __future__ import annotations

import os
import json
import logging
import re
from typing import Optional
from dotenv import load_dotenv

from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent

load_dotenv()
log = logging.getLogger("moderation")

_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")
_MODEL = ("anthropic", "claude-haiku-4-5-20251001")

# ---------- helpers ----------
_JSON_RE = re.compile(r"\{[\s\S]*\}")

def _extract_json(text: str) -> dict:
    """Claude often wraps JSON in prose / fences. Pull the first {...} block."""
    if not text:
        return {}
    m = _JSON_RE.search(text)
    if not m:
        return {}
    try:
        return json.loads(m.group(0))
    except Exception:
        return {}

def _strip_data_url(b64: str) -> str:
    """Accept either a raw base64 string or a data URL — return raw base64."""
    if not b64:
        return ""
    if "," in b64 and b64.lower().startswith("data:"):
        return b64.split(",", 1)[1]
    return b64

# ---------- LAYER 4: text moderation ----------
TEXT_SYSTEM = (
    "You are a content safety classifier for a live-photo request marketplace. "
    "Given a user-submitted REQUEST NOTE, decide if it violates any of: sexual / "
    "nudity solicitation, stalking or surveillance of a specific person, harassment, "
    "hate speech, illegal activity, or extreme violence. "
    "Respond with ONLY a single JSON object — no prose, no markdown — of the exact form:\n"
    '{"allowed": true|false, "category": "ok|sexual|stalking|harassment|hate|illegal|violence", '
    '"reason": "<= 80 char human reason"}'
)

async def moderate_text(note: str) -> dict:
    """Layer 4 — vet a request note before it is created.

    Returns dict with keys: allowed (bool), category (str), reason (str).
    Fails OPEN on infrastructure errors.
    """
    if not note or not note.strip():
        return {"allowed": True, "category": "ok", "reason": "empty note"}
    if not _LLM_KEY:
        return {"allowed": True, "category": "ok", "reason": "moderation key missing"}
    try:
        chat = LlmChat(
            api_key=_LLM_KEY,
            session_id=f"mod-text-{abs(hash(note)) % 10**12}",
            system_message=TEXT_SYSTEM,
        ).with_model(*_MODEL)
        resp = await chat.send_message(UserMessage(text=f"REQUEST NOTE:\n{note.strip()[:500]}"))
        data = _extract_json(resp or "")
        allowed = bool(data.get("allowed", True))
        category = str(data.get("category", "ok"))[:30]
        reason = str(data.get("reason", ""))[:120]
        return {"allowed": allowed, "category": category, "reason": reason}
    except Exception as e:
        log.warning("moderate_text failed open: %s", e)
        return {"allowed": True, "category": "ok", "reason": f"mod-error: {type(e).__name__}"}

# ---------- LAYER 3: image moderation ----------
IMAGE_SYSTEM = (
    "You are a safety + quality classifier for a live-photo marketplace. "
    "Given an image and the TEXT REQUEST that the photographer was supposed to fulfill, "
    "return ONLY a single JSON object with these exact keys:\n"
    '{"nsfw": true|false, "gore": true|false, "illegal": true|false, '
    '"quality_ok": true|false, "relevance": 0.0..1.0, '
    '"reason": "<= 100 char explanation"}\n'
    "Be lenient on relevance for short or vague requests. quality_ok is FALSE only for "
    "completely black, completely blurred, or fully obscured images. "
    "No prose, no markdown."
)

async def moderate_image(image_base64: str, request_note: Optional[str] = None) -> dict:
    """Layer 3 — vet a delivered photo.

    Returns dict with: nsfw (bool), gore (bool), illegal (bool), quality_ok (bool),
    relevance (float 0..1), reason (str), and a derived 'verdict':
      - "accept"  → release funds
      - "reject_safety"  → strike receiver, refund source
      - "reject_quality" → refund source, no penalty
      - "review" → fall back to dispute window
    Fails OPEN (accept) on infrastructure errors.
    """
    safe_default = {
        "nsfw": False, "gore": False, "illegal": False,
        "quality_ok": True, "relevance": 1.0,
        "reason": "moderation unavailable", "verdict": "accept",
    }
    if not image_base64 or not _LLM_KEY:
        return safe_default
    raw = _strip_data_url(image_base64)
    if not raw:
        return safe_default
    try:
        chat = LlmChat(
            api_key=_LLM_KEY,
            session_id=f"mod-img-{abs(hash(raw[:64])) % 10**12}",
            system_message=IMAGE_SYSTEM,
        ).with_model(*_MODEL)
        prompt = (f"REQUEST: {request_note.strip()[:200]}\n" if request_note else "") + \
                 "Classify the attached image."
        resp = await chat.send_message(UserMessage(
            text=prompt,
            file_contents=[ImageContent(image_base64=raw)],
        ))
        data = _extract_json(resp or "")
        nsfw = bool(data.get("nsfw"))
        gore = bool(data.get("gore"))
        illegal = bool(data.get("illegal"))
        quality_ok = bool(data.get("quality_ok", True))
        try:
            relevance = float(data.get("relevance", 1.0))
        except Exception:
            relevance = 1.0
        relevance = max(0.0, min(1.0, relevance))
        reason = str(data.get("reason", ""))[:160]

        if nsfw or gore or illegal:
            verdict = "reject_safety"
        elif not quality_ok:
            verdict = "reject_quality"
        elif relevance < 0.35:
            verdict = "review"
        else:
            verdict = "accept"

        return {
            "nsfw": nsfw, "gore": gore, "illegal": illegal,
            "quality_ok": quality_ok, "relevance": relevance,
            "reason": reason, "verdict": verdict,
        }
    except Exception as e:
        log.warning("moderate_image failed open: %s", e)
        return {**safe_default, "reason": f"mod-error: {type(e).__name__}"}
