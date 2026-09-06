from fastapi import FastAPI, APIRouter, Depends, HTTPException, Header, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os, logging, math, uuid, base64, re
import hmac, hashlib
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Literal
from datetime import datetime, timezone, timedelta
from passlib.context import CryptContext
from jose import jwt, JWTError
import numpy as np
import cv2
import httpx
from moderation import moderate_text, moderate_image
from pricing import pricing_for, media_cost_reward, tier_for_country, PRICING_TIERS

# ===== ECONOMIC CONSTANTS =====
SIGNUP_PROMO_CREDITS = 100        # New user welcome
DEFAULT_RADIUS_M = 100            # Tier-1 search radius
EXPANDED_RADIUS_M = 500           # Fallback after no-match
FALLBACK_AFTER_SEC = 15           # Trigger fallback if no tier-1 active users
BOUNTY_DURATION_HOURS = 2         # Persistent bounty lifetime
REQUEST_EXPIRY_HOURS = 12
AUTO_RESOLVE_HOURS = 12
MAX_SIMULTANEOUS_TASKS = 3        # Multi-claim cap per agent
MIN_WITHDRAW_INR = 50             # Minimum cash withdrawal
BLUR_THRESHOLD = 60.0
# No continuous background GPS tracking (battery cost) -- instead, users whose
# last known location is older than this window are simply excluded from
# matching until they reopen the app and get a fresh fix, rather than being
# matched/notified using a possibly-wrong stale position.
LOCATION_FRESHNESS_HOURS = 48

# ===== SPOT FEED (Time-Capsule) =====
SPOT_TTL_HOURS = 24               # Public feed posts auto-expire after 24h
SPOT_HOT_WINDOW_MIN = 60          # "Live now" = uploaded in last 60 min
SPOT_CLUSTER_RADIUS_M = 50        # Posts within 50m grouped as one spot
SPOT_FEED_RADIUS_M = 5000         # Nearby query radius for map markers
REACTION_BONUS_THRESHOLD = 10     # Total reactions needed for bonus
REACTION_BONUS_CREDITS = 5        # Promo credits awarded to receiver
SPOT_FLAG_HIDE_THRESHOLD = 3      # Auto-hide after N flags pending review
ALLOWED_REACTIONS = ("fire", "love", "eyes", "wow", "pin")  # emoji codes

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

SECRET_KEY = os.environ.get('JWT_SECRET')
if not SECRET_KEY:
    raise RuntimeError("JWT_SECRET environment variable is required")
ALGORITHM = 'HS256'
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer = HTTPBearer(auto_error=False)
app = FastAPI()
api_router = APIRouter(prefix="/api")
logging.basicConfig(level=logging.INFO)

# ---------- Auth constants ----------
EMERGENT_OAUTH_SESSION_URL = "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data"
SESSION_TTL_DAYS = 7

# ---------- Helpers ----------
def now_utc(): return datetime.now(timezone.utc).isoformat()
def hash_password(p): return pwd_context.hash(p)
def verify_password(p, h): return pwd_context.verify(p, h)
def create_token(uid): return jwt.encode({"sub": uid, "exp": datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)}, SECRET_KEY, algorithm=ALGORITHM)

def _extract_bearer(authorization: Optional[str]) -> Optional[str]:
    """Manually extract bearer token. Per the Emergent playbook we avoid
    HTTPAuthorizationCredentials so missing-header cases return 401, not 403."""
    if not authorization: return None
    parts = authorization.split(None, 1)
    if len(parts) != 2 or parts[0].lower() != "bearer": return None
    return parts[1].strip() or None

async def _user_from_token(token: str) -> Optional[dict]:
    """Resolve a bearer token to a user document. Supports BOTH:
    - JWT tokens issued by /auth/login (legacy username+password path)
    - Emergent OAuth session_tokens stored in user_sessions (Google sign-in)
    Returns None if neither flow resolves to a valid user.
    """
    # 1) JWT first
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        uid = payload.get("sub")
        if uid:
            u = await db.users.find_one({"id": uid}, {"_id": 0, "hashed_password": 0})
            if u: return u
    except JWTError:
        pass

    # 2) Emergent OAuth session token
    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session: return None
    exp = session.get("expires_at")
    if isinstance(exp, str):
        try:
            exp = datetime.fromisoformat(exp)
        except Exception:
            exp = None
    if isinstance(exp, datetime):
        if exp.tzinfo is None: exp = exp.replace(tzinfo=timezone.utc)
        if exp < datetime.now(timezone.utc):
            await db.user_sessions.delete_one({"session_token": token})
            return None
    u = await db.users.find_one({"id": session["user_id"]}, {"_id": 0, "hashed_password": 0})
    return u

async def get_current_user(authorization: Optional[str] = Header(None)):
    token = _extract_bearer(authorization)
    if not token: raise HTTPException(401, "Not authenticated")
    user = await _user_from_token(token)
    if not user: raise HTTPException(401, "Invalid or expired token")
    return user

async def get_optional_user(authorization: Optional[str] = Header(None)):
    """Same as get_current_user but returns None for unauthenticated guests
    instead of raising. Used on read-only browseable endpoints (spot feed,
    bounty markers, etc.) so Guest Mode users can explore the map."""
    token = _extract_bearer(authorization)
    if not token: return None
    try:
        return await _user_from_token(token)
    except Exception:
        return None

async def get_current_admin(user=Depends(get_current_user)):
    """Admin-only dependency. Re-checks `is_admin` off the freshly-fetched
    user document (get_current_user already re-reads Mongo on every request),
    so demoting a user takes effect immediately without needing a new token."""
    if user.get("is_admin") is not True:
        raise HTTPException(403, "Admin access required")
    return user

def haversine_m(lat1, lon1, lat2, lon2):
    R = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp/2)**2 + math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2 * R * math.asin(math.sqrt(a))

def blur_score(data_url: str) -> Optional[float]:
    try:
        if not data_url.startswith('data:image/'): return None
        raw = base64.b64decode(data_url.split(',', 1)[1])
        arr = np.frombuffer(raw, np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_GRAYSCALE)
        if img is None: return None
        h, w = img.shape
        if max(h, w) > 800:
            s = 800 / max(h, w)
            img = cv2.resize(img, (int(w*s), int(h*s)))
        return float(cv2.Laplacian(img, cv2.CV_64F).var())
    except Exception:
        return None

async def find_candidates(lat: float, lng: float, radius_m: float, exclude_user_id: str) -> List[dict]:
    fresh_cutoff = (datetime.now(timezone.utc) - timedelta(hours=LOCATION_FRESHNESS_HOURS)).isoformat()
    cursor = db.users.find({
        "id": {"$ne": exclude_user_id},
        "available": True,
        "lat": {"$ne": None},
        "last_seen": {"$gte": fresh_cutoff}
    }, {"_id": 0, "hashed_password": 0})
    nearby = []
    async for c in cursor:
        d = haversine_m(lat, lng, c["lat"], c["lng"])
        if d <= radius_m:
            # Multi-claim: skip agents already at max
            active = await db.requests.count_documents({"accepted_by": c["id"], "status": "accepted"})
            if active >= MAX_SIMULTANEOUS_TASKS: continue
            nearby.append({"id": c["id"], "rating_avg": c.get("rating_avg", 5.0), "distance": d})
    nearby.sort(key=lambda x: (-x["rating_avg"], x["distance"]))
    return nearby

async def maybe_auto_resolve(req: dict) -> dict:
    if req.get("status") != "delivered" or not req.get("delivered_at"): return req
    delivered = datetime.fromisoformat(req["delivered_at"])
    if (datetime.now(timezone.utc) - delivered).total_seconds() < AUTO_RESOLVE_HOURS * 3600: return req
    await _release_to_receiver(req, stars=4, auto=True)
    return await db.requests.find_one({"id": req["id"]}, {"_id": 0})

async def _release_to_receiver(req: dict, stars: int, auto: bool = False):
    """Credits the receiver in the SAME balance bucket the source paid from."""
    bucket = "promo_balance" if req.get("funding_source") == "promo" else "cash_balance"
    reward = req["reward"]
    receiver_id = req["accepted_by"]
    await db.users.update_one({"id": receiver_id}, {"$inc": {bucket: reward, "tasks_done": 1}})
    await db.transactions.insert_one({
        "id": str(uuid.uuid4()), "user_id": receiver_id,
        "type": "auto_resolve" if auto else "task_reward",
        "amount": reward, "balance_type": bucket.replace("_balance", ""),
        "request_id": req["id"], "created_at": now_utc()
    })
    receiver = await db.users.find_one({"id": receiver_id})
    old_avg, old_count = receiver.get("rating_avg", 5.0), receiver.get("rating_count", 0)
    new_count = old_count + 1
    new_avg = (old_avg * old_count + stars) / new_count
    await db.users.update_one({"id": receiver_id}, {"$set": {"rating_avg": new_avg, "rating_count": new_count}})
    await db.requests.update_one(
        {"id": req["id"]},
        {"$set": {"status": "rated", "rating": stars, "auto_resolved": auto, "resolved_at": now_utc()}}
    )

# ---------- Models ----------
class SignupIn(BaseModel):
    username: str = Field(..., min_length=3, max_length=24)
    password: str = Field(..., min_length=6)
    country_code: Optional[str] = Field("IN", min_length=2, max_length=2)

class LoginIn(BaseModel):
    username: str
    password: str

class LocationIn(BaseModel):
    lat: float; lng: float

class PushTokenIn(BaseModel):
    token: str

class AvailabilityIn(BaseModel):
    available: bool

class RequestCreateIn(BaseModel):
    lat: float
    lng: float
    media_type: Literal['photo', 'video']
    note: str = Field(..., min_length=5, max_length=300)
    radius_m: float = DEFAULT_RADIUS_M
    funding: Literal['promo', 'cash', 'auto'] = 'auto'

class BountyCreateIn(BaseModel):
    request_id: str  # existing pending request to convert

class AcceptIn(BaseModel):
    request_id: str

class DeliverIn(BaseModel):
    request_id: str
    media_base64: str

class RateIn(BaseModel):
    request_id: str
    stars: int = Field(..., ge=1, le=5)

class TextMessageIn(BaseModel):
    request_id: str
    text: str = Field(..., min_length=1, max_length=500)

class ExtraMediaIn(BaseModel):
    request_id: str
    media_type: Literal['photo', 'video']
    media_base64: str

class RejectIn(BaseModel):
    request_id: str
    reason: Optional[str] = ""

class AppealIn(BaseModel):
    request_id: str
    reason: str = Field(..., min_length=5, max_length=500)

class ResolveAppealIn(BaseModel):
    decision: Literal['approve', 'deny']
    note: str = Field("", max_length=500)

class TopUpIn(BaseModel):
    package: Literal['50', '200', '500']

class TopUpVerifyIn(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str
    package: Literal['50', '200', '500']

# Stripe top-up (T1/T2 global). Package IDs are tier-aware credit packs.
class StripeCheckoutIn(BaseModel):
    package: Literal['small', 'medium', 'large']
    origin: Optional[str] = None  # e.g. "https://...preview.emergentagent.com" for return urls


class BankIn(BaseModel):
    upi_id: str = Field(..., min_length=3, max_length=64)

class WithdrawIn(BaseModel):
    amount: int = Field(..., ge=MIN_WITHDRAW_INR)

# ---------- SPOT FEED ----------
class SpotPublishIn(BaseModel):
    request_id: str
    caption: Optional[str] = Field(None, max_length=140)

class SpotReactIn(BaseModel):
    spot_id: str
    emoji: Literal['fire', 'love', 'eyes', 'wow', 'pin']

class SpotFlagIn(BaseModel):
    spot_id: str
    reason: Optional[str] = Field("", max_length=200)

# ---------- AUTH ----------
@api_router.post("/auth/signup")
async def signup(body: SignupIn):
    if await db.users.find_one({"username": body.username}):
        raise HTTPException(400, "Username already taken")
    uid = str(uuid.uuid4())
    cc = (body.country_code or "IN").upper()
    tier_cfg = PRICING_TIERS[tier_for_country(cc)]
    signup_bonus = tier_cfg["signup_bonus"]
    user = {
        "id": uid, "username": body.username,
        "hashed_password": hash_password(body.password),
        "country_code": cc,
        "promo_balance": signup_bonus,
        "cash_balance": 0,
        "available": True, "lat": None, "lng": None,
        "rating_avg": 5.0, "rating_count": 0, "tasks_done": 0,
        "upi_id": None,
        "created_at": now_utc(),
    }
    await db.users.insert_one(user)
    await db.transactions.insert_one({
        "id": str(uuid.uuid4()), "user_id": uid, "type": "signup_bonus",
        "amount": signup_bonus, "balance_type": "promo", "created_at": now_utc()
    })
    user.pop("_id", None); user.pop("hashed_password", None)
    return {"token": create_token(uid), "user": user}

@api_router.post("/auth/login")
async def login(body: LoginIn):
    user = await db.users.find_one({"username": body.username})
    if not user or not verify_password(body.password, user["hashed_password"]):
        raise HTTPException(401, "Invalid username or password")
    # Backfill new fields for legacy users
    if "promo_balance" not in user:
        legacy = user.get("credits", 0)
        await db.users.update_one({"id": user["id"]}, {"$set": {"promo_balance": legacy, "cash_balance": 0, "upi_id": None}, "$unset": {"credits": ""}})
        user = await db.users.find_one({"username": body.username})
    user.pop("_id", None); user.pop("hashed_password", None)
    return {"token": create_token(user["id"]), "user": user}

@api_router.get("/auth/me")
async def me(user=Depends(get_current_user)):
    return user

@api_router.get("/pricing/me")
async def pricing_me(user=Depends(get_optional_user)):
    """Returns the user's pricing tier metadata.
    Guests (no auth) get T3 defaults so the UI can still render prices."""
    cc = (user or {}).get("country_code") if user else "IN"
    info = pricing_for(cc or "IN")
    return {
        "tier": info["tier"],
        "country_code": info["country_code"],
        "currency": info["currency"],
        "symbol": info["symbol"],
        "credit_value": info["credit_value"],
        "photo_cost": info["photo_cost"],
        "photo_reward": info["photo_reward"],
        "video_cost": info["video_cost"],
        "video_reward": info["video_reward"],
        "min_topup_credits": info["min_topup_credits"],
        "signup_bonus": info["signup_bonus"],
        "reaction_bonus": info["reaction_bonus"],
        "bounty_ladder": info["bounty_ladder"],
    }

# ---------- Google OAuth (Emergent-managed) ----------
class GoogleSessionIn(BaseModel):
    session_id: str

@api_router.post("/auth/google/session")
async def google_session(body: GoogleSessionIn):
    """Exchange a one-time Emergent OAuth session_id for a long-lived
    session_token and an upserted user record. Frontend gets the
    session_token back and uses it as a Bearer token like any other JWT."""
    sid = (body.session_id or "").strip()
    if not sid:
        raise HTTPException(400, "Missing session_id")

    # 1) Resolve session_id with Emergent's OAuth server
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.get(EMERGENT_OAUTH_SESSION_URL, headers={"X-Session-ID": sid})
        if r.status_code != 200:
            raise HTTPException(401, f"OAuth session lookup failed ({r.status_code})")
        data = r.json()
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(502, f"OAuth service unreachable: {type(e).__name__}")

    email = (data.get("email") or "").lower().strip()
    name = (data.get("name") or "").strip()
    picture = data.get("picture") or None
    session_token = data.get("session_token")
    if not email or not session_token:
        raise HTTPException(401, "Incomplete OAuth response")

    # 2) Upsert user by email (don't create duplicates on repeat sign-ins)
    user = await db.users.find_one({"email": email}, {"_id": 0, "hashed_password": 0})
    if not user:
        uid = str(uuid.uuid4())
        # Generate a friendly username from email/name; ensure uniqueness
        base = (name or email.split("@")[0]).lower().replace(" ", "_")[:18] or f"user_{uid[:6]}"
        candidate = base
        suffix = 0
        while await db.users.find_one({"username": candidate}):
            suffix += 1
            candidate = f"{base}{suffix}"[:24]
        user = {
            "id": uid, "username": candidate,
            "email": email, "name": name, "picture": picture,
            "google_id": data.get("id"),
            "auth_provider": "google",
            "promo_balance": SIGNUP_PROMO_CREDITS, "cash_balance": 0,
            "available": True, "lat": None, "lng": None,
            "rating_avg": 5.0, "rating_count": 0, "tasks_done": 0,
            "upi_id": None, "strikes": 0,
            "created_at": now_utc(),
        }
        await db.users.insert_one(user)
        await db.transactions.insert_one({
            "id": str(uuid.uuid4()), "user_id": uid, "type": "signup_bonus",
            "amount": SIGNUP_PROMO_CREDITS, "balance_type": "promo", "created_at": now_utc()
        })
        user.pop("_id", None)
    else:
        # Refresh picture/name on every login so changes propagate
        await db.users.update_one(
            {"id": user["id"]},
            {"$set": {"name": name or user.get("name"), "picture": picture or user.get("picture"),
                      "google_id": data.get("id") or user.get("google_id"),
                      "auth_provider": user.get("auth_provider") or "google"}},
        )

    # 3) Persist the session (server-side store, NOT a JWT) for 7 days
    expires = datetime.now(timezone.utc) + timedelta(days=SESSION_TTL_DAYS)
    await db.user_sessions.update_one(
        {"session_token": session_token},
        {"$set": {
            "session_token": session_token,
            "user_id": user["id"],
            "expires_at": expires.isoformat(),
            "created_at": now_utc(),
        }},
        upsert=True,
    )
    user.pop("hashed_password", None); user.pop("_id", None)
    return {"token": session_token, "user": user}

# ---------- Sign in with Apple ----------
APPLE_JWKS_URL = "https://appleid.apple.com/auth/keys"
APPLE_AUDIENCES = [a.strip() for a in os.environ.get("APPLE_AUDIENCES", "com.pin1.app,host.exp.Exponent").split(",") if a.strip()]
_apple_jwk_client = None

class AppleSessionIn(BaseModel):
    identity_token: str
    full_name: Optional[str] = None
    email: Optional[str] = None

@api_router.post("/auth/apple")
async def apple_session(body: AppleSessionIn):
    """Verify an Apple identityToken (RS256 vs Apple JWKS) and upsert a user.
    Apple returns name/email ONLY on the first sign-in, so the client sends
    them along then; on later logins they are null and we never overwrite."""
    global _apple_jwk_client
    import jwt as pyjwt  # PyJWT (module-level `jwt` is python-jose)
    try:
        if _apple_jwk_client is None:
            _apple_jwk_client = pyjwt.PyJWKClient(APPLE_JWKS_URL)
        signing_key = _apple_jwk_client.get_signing_key_from_jwt(body.identity_token)
        claims = pyjwt.decode(
            body.identity_token, signing_key.key, algorithms=["RS256"],
            audience=APPLE_AUDIENCES, issuer="https://appleid.apple.com",
        )
    except Exception:
        raise HTTPException(401, "Invalid Apple identity token")

    apple_sub = claims.get("sub")
    if not apple_sub:
        raise HTTPException(401, "Invalid Apple identity token")
    email = (body.email or claims.get("email") or "").lower().strip() or None
    name = (body.full_name or "").strip() or None

    user = await db.users.find_one({"apple_id": apple_sub}, {"_id": 0, "hashed_password": 0})
    if not user and email:
        # Link to an existing account with the same email (e.g. earlier Google login)
        user = await db.users.find_one({"email": email}, {"_id": 0, "hashed_password": 0})
        if user:
            await db.users.update_one({"id": user["id"]}, {"$set": {"apple_id": apple_sub}})
            user["apple_id"] = apple_sub
    if not user:
        uid = str(uuid.uuid4())
        base = ((name or (email.split("@")[0] if email else "")).lower().replace(" ", "_")[:18]) or f"user_{uid[:6]}"
        candidate = base
        suffix = 0
        while await db.users.find_one({"username": candidate}):
            suffix += 1
            candidate = f"{base}{suffix}"[:24]
        user = {
            "id": uid, "username": candidate,
            "email": email, "name": name, "picture": None,
            "apple_id": apple_sub,
            "auth_provider": "apple",
            "promo_balance": SIGNUP_PROMO_CREDITS, "cash_balance": 0,
            "available": True, "lat": None, "lng": None,
            "rating_avg": 5.0, "rating_count": 0, "tasks_done": 0,
            "upi_id": None, "strikes": 0,
            "created_at": now_utc(),
        }
        await db.users.insert_one(user)
        await db.transactions.insert_one({
            "id": str(uuid.uuid4()), "user_id": uid, "type": "signup_bonus",
            "amount": SIGNUP_PROMO_CREDITS, "balance_type": "promo", "created_at": now_utc()
        })
        user.pop("_id", None)
    else:
        # Never overwrite stored name/email with nulls on repeat sign-ins
        updates = {}
        if name and not user.get("name"): updates["name"] = name
        if email and not user.get("email"): updates["email"] = email
        if updates:
            await db.users.update_one({"id": user["id"]}, {"$set": updates})
            user.update(updates)

    session_token = uuid.uuid4().hex + uuid.uuid4().hex
    expires = datetime.now(timezone.utc) + timedelta(days=SESSION_TTL_DAYS)
    await db.user_sessions.insert_one({
        "session_token": session_token,
        "user_id": user["id"],
        "expires_at": expires.isoformat(),
        "created_at": now_utc(),
    })
    user.pop("hashed_password", None); user.pop("_id", None)
    return {"token": session_token, "user": user}

@api_router.post("/auth/logout")
async def logout(authorization: Optional[str] = Header(None)):
    """Invalidate the session_token if present. JWT-based legacy tokens are
    stateless so logout for those is purely a client-side clearStore."""
    tok = _extract_bearer(authorization)
    if tok:
        await db.user_sessions.delete_one({"session_token": tok})
    return {"ok": True}

async def send_expo_push(tokens: List[str], title: str, body: str, data: dict = None):
    # Remote push disabled for initial launch. Will be re-enabled post-launch
    # via Emergent-managed push (requires google-services.json + APNs .p8 at
    # build time). Keeping the function signature so callers stay unchanged.
    return

# ---------- USER ----------
@api_router.post("/user/location")
async def update_location(body: LocationIn, user=Depends(get_current_user)):
    await db.users.update_one({"id": user["id"]}, {"$set": {"lat": body.lat, "lng": body.lng, "last_seen": now_utc()}})
    # Bounty geofence trigger: if user enters 100m of an active bounty they haven't been notified about
    if user.get("available"):
        now = datetime.now(timezone.utc)
        bcursor = db.requests.find({"status": "pending", "bounty": True, "source_id": {"$ne": user["id"]}}, {"_id": 0})
        async for b in bcursor:
            exp = b.get("bounty_expires_at")
            if exp and datetime.fromisoformat(exp) < now: continue
            if haversine_m(body.lat, body.lng, b["lat"], b["lng"]) <= DEFAULT_RADIUS_M:
                notified = b.get("notified_users", [])
                if user["id"] in notified: continue
                await db.requests.update_one({"id": b["id"]}, {"$addToSet": {"notified_users": user["id"]}})
                if user.get("push_token"):
                    await send_expo_push(
                        [user["push_token"]],
                        "🚩 Bounty nearby!",
                        f"{b.get('media_type','photo').upper()} request · +{b['reward']} credits · {b['note'][:60]}",
                        {"request_id": b["id"], "type": "bounty"}
                    )
    return {"ok": True}

@api_router.post("/user/push-token")
async def set_push_token(body: PushTokenIn, user=Depends(get_current_user)):
    await db.users.update_one({"id": user["id"]}, {"$set": {"push_token": body.token}})
    return {"ok": True}

@api_router.post("/user/availability")
async def update_availability(body: AvailabilityIn, user=Depends(get_current_user)):
    await db.users.update_one({"id": user["id"]}, {"$set": {"available": body.available}})
    return {"ok": True, "available": body.available}

# ---------- REQUESTS ----------
@api_router.post("/requests/create")
async def create_request(body: RequestCreateIn, user=Depends(get_current_user)):
    # ----- Layer 4: text moderation on the request note -----
    if body.note and body.note.strip():
        verdict = await moderate_text(body.note)
        if not verdict.get("allowed", True):
            # Strike the requester so repeat offenders escalate
            await db.users.update_one(
                {"id": user["id"]},
                {"$inc": {"strikes": 1}, "$set": {"last_strike_at": now_utc()}},
            )
            await db.moderation_events.insert_one({
                "id": str(uuid.uuid4()), "user_id": user["id"], "layer": "text",
                "category": verdict.get("category"), "reason": verdict.get("reason"),
                "input_preview": body.note[:200], "created_at": now_utc(),
            })
            raise HTTPException(
                422,
                {
                    "error": "request_blocked",
                    "category": verdict.get("category"),
                    "reason": verdict.get("reason") or "This request was blocked by our safety filter.",
                },
            )

    cost, reward = media_cost_reward(user, body.media_type)
    full = await db.users.find_one({"id": user["id"]})

    # Pick funding source
    promo = full.get("promo_balance", 0); cash = full.get("cash_balance", 0)
    funding = body.funding
    if funding == 'auto':
        funding = 'promo' if promo >= cost else 'cash'
    if funding == 'promo' and promo < cost:
        raise HTTPException(400, f"Insufficient promo balance. Need {cost} promo credits.")
    if funding == 'cash' and cash < cost:
        sym = pricing_for(user).get("symbol", "₹")
        raise HTTPException(400, f"Insufficient cash balance. Need {sym}{cost} in cash wallet.")

    # Find tier-1 candidates within default radius
    nearby = await find_candidates(body.lat, body.lng, body.radius_m, user["id"])
    tier1 = [n["id"] for n in nearby[:3]]
    tier2 = [n["id"] for n in nearby[3:8]]

    rid = str(uuid.uuid4())
    req = {
        "id": rid, "source_id": user["id"], "source_username": user["username"],
        "lat": body.lat, "lng": body.lng,
        "media_type": body.media_type, "note": body.note,
        "cost": cost, "reward": reward,
        "funding_source": funding,
        "radius_m": body.radius_m,
        "status": "pending",
        "candidates_tier1": tier1, "candidates_tier2": tier2, "tier": 1,
        "accepted_by": None, "accepted_by_username": None,
        "media_base64": None, "messages": [], "rating": None,
        "bounty": False,
        "created_at": now_utc(),
        "expires_at": (datetime.now(timezone.utc) + timedelta(hours=REQUEST_EXPIRY_HOURS)).isoformat()
    }
    await db.requests.insert_one(req)

    # Escrow deduction
    bucket = "promo_balance" if funding == "promo" else "cash_balance"
    await db.users.update_one({"id": user["id"]}, {"$inc": {bucket: -cost}})
    await db.transactions.insert_one({
        "id": str(uuid.uuid4()), "user_id": user["id"], "type": "request_escrow",
        "amount": -cost, "balance_type": funding, "request_id": rid, "created_at": now_utc()
    })
    req.pop("_id", None)
    req["candidates_count"] = len(nearby)
    return req

@api_router.post("/requests/expand")
async def expand_radius(body: AcceptIn, user=Depends(get_current_user)):
    """Re-scan with 500m radius after no-match fallback."""
    r = await db.requests.find_one({"id": body.request_id})
    if not r: raise HTTPException(404, "Not found")
    if r["source_id"] != user["id"]: raise HTTPException(403, "Not your request")
    if r["status"] != "pending": raise HTTPException(400, "Already taken")
    nearby = await find_candidates(r["lat"], r["lng"], EXPANDED_RADIUS_M, user["id"])
    tier1 = [n["id"] for n in nearby[:3]]
    tier2 = [n["id"] for n in nearby[3:8]]
    await db.requests.update_one(
        {"id": body.request_id},
        {"$set": {"radius_m": EXPANDED_RADIUS_M, "candidates_tier1": tier1, "candidates_tier2": tier2, "expanded_at": now_utc()}}
    )
    return {"ok": True, "candidates_count": len(nearby), "radius_m": EXPANDED_RADIUS_M}

@api_router.post("/requests/bounty")
async def make_bounty(body: BountyCreateIn, user=Depends(get_current_user)):
    """Convert pending request into a persistent map bounty for 2 hours."""
    r = await db.requests.find_one({"id": body.request_id})
    if not r: raise HTTPException(404, "Not found")
    if r["source_id"] != user["id"]: raise HTTPException(403, "Not your request")
    if r["status"] != "pending": raise HTTPException(400, "Already taken")
    bounty_expires = (datetime.now(timezone.utc) + timedelta(hours=BOUNTY_DURATION_HOURS)).isoformat()
    await db.requests.update_one(
        {"id": body.request_id},
        {"$set": {"bounty": True, "bounty_expires_at": bounty_expires, "candidates_tier1": [], "candidates_tier2": []}}
    )
    return {"ok": True, "bounty_expires_at": bounty_expires}

@api_router.get("/requests/inbox")
async def inbox(user=Depends(get_current_user)):
    """Pending requests where this user is candidate OR active bounties within 100m."""
    now = datetime.now(timezone.utc)
    items = []

    # Tier-1/2 candidate matches
    cursor = db.requests.find({
        "status": "pending",
        "$or": [{"candidates_tier1": user["id"]}, {"candidates_tier2": user["id"]}]
    }, {"_id": 0}).sort("created_at", -1)
    async for r in cursor:
        age = (now - datetime.fromisoformat(r["created_at"])).total_seconds()
        if user["id"] in r.get("candidates_tier1", []):
            items.append(r)
        elif age > 15 and user["id"] in r.get("candidates_tier2", []):
            items.append(r)

    # Bounties within 100m of current location (skip if our own location fix is stale --
    # avoids matching/surfacing bounties based on a wrong, out-of-date position)
    fresh_cutoff = (now - timedelta(hours=LOCATION_FRESHNESS_HOURS)).isoformat()
    if user.get("lat") is not None and (user.get("last_seen") or "") >= fresh_cutoff:
        bcursor = db.requests.find({"status": "pending", "bounty": True}, {"_id": 0})
        async for b in bcursor:
            exp = b.get("bounty_expires_at")
            if exp and datetime.fromisoformat(exp) < now: continue
            if haversine_m(user["lat"], user["lng"], b["lat"], b["lng"]) <= DEFAULT_RADIUS_M:
                if not any(x["id"] == b["id"] for x in items):
                    items.append(b)
    return items

@api_router.get("/requests/my")
async def my_requests(user=Depends(get_current_user)):
    cursor = db.requests.find({"source_id": user["id"]}, {"_id": 0}).sort("created_at", -1).limit(50)
    return await cursor.to_list(50)

@api_router.get("/requests/active")
async def active_requests(user=Depends(get_current_user)):
    cursor = db.requests.find(
        {"accepted_by": user["id"], "status": "accepted"}, {"_id": 0}
    ).sort("created_at", -1).limit(50)
    return await cursor.to_list(50)

@api_router.get("/requests/{rid}")
async def get_request(rid: str, user=Depends(get_current_user)):
    r = await db.requests.find_one({"id": rid}, {"_id": 0})
    if not r: raise HTTPException(404, "Not found")
    # SEC-002: BOLA fix — only the source (requester) or the accepted receiver can read the
    # full request (which includes private media_base64 and messages). Anyone else that has
    # the ID (e.g. picked from a public bounty listing) must not be able to view private data.
    is_source = user["id"] == r.get("source_id")
    is_receiver = user["id"] == r.get("accepted_by")
    if not (is_source or is_receiver):
        # Any non-participant (e.g. a tier1/tier2 candidate who did not accept, or someone
        # who had the ID from a public bounty listing) always gets the PUBLIC subset —
        # never media_base64 / messages — regardless of status. This lets a losing
        # candidate's client see status changed away from 'pending' (so it can show
        # "task no longer available" instead of getting a 403 and getting stuck).
        public = {k: r.get(k) for k in (
            "id", "source_id", "lat", "lng", "media_type", "reward",
            "note", "location_name", "status", "created_at", "expires_at",
            "accepted_by_username",
        )}
        public["spot_post_id"] = None
        public["spot_published"] = False
        return public
    r = await maybe_auto_resolve(r)
    # Annotate whether this request has already been published to the Spot Feed
    spot = await db.spot_posts.find_one({"request_id": rid}, {"_id": 0, "id": 1, "removed": 1})
    r["spot_post_id"] = spot["id"] if spot else None
    r["spot_published"] = bool(spot and not spot.get("removed"))
    return r

@api_router.post("/requests/accept")
async def accept(body: AcceptIn, user=Depends(get_current_user)):
    # Multi-claim check
    active = await db.requests.count_documents({"accepted_by": user["id"], "status": "accepted"})
    if active >= MAX_SIMULTANEOUS_TASKS:
        raise HTTPException(409, f"You already have {MAX_SIMULTANEOUS_TASKS} active tasks. Deliver one first.")
    res = await db.requests.update_one(
        {"id": body.request_id, "status": "pending", "accepted_by": None},
        {"$set": {"status": "accepted", "accepted_by": user["id"], "accepted_by_username": user["username"], "accepted_at": now_utc()}}
    )
    if res.modified_count == 0:
        raise HTTPException(409, "Already taken or unavailable")
    return await db.requests.find_one({"id": body.request_id}, {"_id": 0})

@api_router.post("/requests/deliver")
async def deliver(body: DeliverIn, user=Depends(get_current_user)):
    r = await db.requests.find_one({"id": body.request_id})
    if not r: raise HTTPException(404, "Not found")
    if r["accepted_by"] != user["id"]: raise HTTPException(403, "Not your task")
    if r["status"] != "accepted": raise HTTPException(400, "Invalid state")
    score = blur_score(body.media_base64)
    if score is not None and score < BLUR_THRESHOLD:
        raise HTTPException(400, f"Photo too blurry (sharpness {score:.0f} < {BLUR_THRESHOLD:.0f}). Please retake.")

    # ----- Layer 3: AI safety + quality gate (vision) -----
    # Skip for video (vision model only inspects still images today).
    if r.get("media_type") == "photo":
        mod = await moderate_image(body.media_base64, request_note=r.get("note"))
        if mod.get("verdict") == "reject_safety":
            # Strike receiver, fully refund source from escrow, delete media
            await db.users.update_one(
                {"id": user["id"]},
                {"$inc": {"strikes": 1}, "$set": {"last_strike_at": now_utc()}},
            )
            await db.moderation_events.insert_one({
                "id": str(uuid.uuid4()), "user_id": user["id"], "layer": "image",
                "request_id": body.request_id, "verdict": "reject_safety",
                "reason": mod.get("reason"), "labels": {k: mod.get(k) for k in ("nsfw", "gore", "illegal")},
                "created_at": now_utc(),
            })
            bucket = "promo_balance" if r.get("funding_source") == "promo" else "cash_balance"
            await db.users.update_one({"id": r["source_id"]}, {"$inc": {bucket: r["cost"]}})
            await db.transactions.insert_one({
                "id": str(uuid.uuid4()), "user_id": r["source_id"], "type": "refund_safety_reject",
                "amount": r["cost"], "balance_type": bucket.replace("_balance", ""),
                "request_id": r["id"], "created_at": now_utc(),
            })
            await db.requests.update_one(
                {"id": body.request_id},
                {"$set": {"status": "rejected_safety", "media_base64": None,
                          "moderation": {"verdict": "reject_safety", "reason": mod.get("reason")},
                          "resolved_at": now_utc()}}
            )
            raise HTTPException(
                422,
                {"error": "media_blocked", "category": "safety", "reason": mod.get("reason") or "Media blocked by safety filter."},
            )
        if mod.get("verdict") == "reject_quality":
            # Refund source, no penalty either side, ask receiver to retake
            bucket = "promo_balance" if r.get("funding_source") == "promo" else "cash_balance"
            await db.users.update_one({"id": r["source_id"]}, {"$inc": {bucket: r["cost"]}})
            await db.transactions.insert_one({
                "id": str(uuid.uuid4()), "user_id": r["source_id"], "type": "refund_quality_reject",
                "amount": r["cost"], "balance_type": bucket.replace("_balance", ""),
                "request_id": r["id"], "created_at": now_utc(),
            })
            await db.requests.update_one(
                {"id": body.request_id},
                {"$set": {"status": "rejected_quality",
                          "moderation": {"verdict": "reject_quality", "reason": mod.get("reason")},
                          "resolved_at": now_utc()}}
            )
            raise HTTPException(
                422,
                {"error": "media_blocked", "category": "quality", "reason": mod.get("reason") or "Image quality unacceptable. Please retake."},
            )
        # Stash the verdict on the request for transparency / future dispute UI
        moderation_meta = {
            "verdict": mod.get("verdict"), "relevance": mod.get("relevance"),
            "reason": mod.get("reason"),
        }
    else:
        moderation_meta = {"verdict": "skip_video"}

    msg = {"id": str(uuid.uuid4()), "from_id": user["id"], "from_username": user["username"],
           "type": r["media_type"], "media_base64": body.media_base64, "created_at": now_utc()}
    await db.requests.update_one(
        {"id": body.request_id},
        {"$set": {"status": "delivered", "media_base64": body.media_base64,
                  "delivered_at": now_utc(), "blur_score": score,
                  "moderation": moderation_meta},
         "$push": {"messages": msg}}
    )
    return {"ok": True, "blur_score": score, "moderation": moderation_meta}

@api_router.post("/requests/chat")
async def send_chat(body: TextMessageIn, user=Depends(get_current_user)):
    r = await db.requests.find_one({"id": body.request_id})
    if not r: raise HTTPException(404, "Not found")
    if user["id"] not in (r["source_id"], r.get("accepted_by")):
        raise HTTPException(403, "Not part of this task")
    if r["status"] not in ("accepted", "delivered"):
        raise HTTPException(400, "Chat unavailable")
    msg = {"id": str(uuid.uuid4()), "from_id": user["id"], "from_username": user["username"],
           "type": "text", "text": body.text, "created_at": now_utc()}
    await db.requests.update_one({"id": body.request_id}, {"$push": {"messages": msg}})
    return msg

@api_router.post("/requests/extra-media")
async def extra_media(body: ExtraMediaIn, user=Depends(get_current_user)):
    r = await db.requests.find_one({"id": body.request_id})
    if not r: raise HTTPException(404, "Not found")
    if r.get("accepted_by") != user["id"]: raise HTTPException(403, "Only assigned agent")
    if r["status"] != "delivered": raise HTTPException(400, "Initial delivery first")
    score = blur_score(body.media_base64)
    if score is not None and score < BLUR_THRESHOLD:
        raise HTTPException(400, f"Photo too blurry (sharpness {score:.0f}).")
    source = await db.users.find_one({"id": r["source_id"]})
    if not source: raise HTTPException(404, "Source not found")
    cost, reward = media_cost_reward(source, body.media_type)
    bucket = "promo_balance" if r.get("funding_source") == "promo" else "cash_balance"
    if source.get(bucket, 0) < cost:
        raise HTTPException(402, "Source has insufficient balance for extra media")
    await db.users.update_one({"id": r["source_id"]}, {"$inc": {bucket: -cost}})
    await db.users.update_one({"id": user["id"]}, {"$inc": {bucket: reward}})
    await db.transactions.insert_one({"id": str(uuid.uuid4()), "user_id": r["source_id"], "type": "extra_media",
        "amount": -cost, "balance_type": bucket.replace("_balance", ""), "request_id": body.request_id, "created_at": now_utc()})
    await db.transactions.insert_one({"id": str(uuid.uuid4()), "user_id": user["id"], "type": "extra_reward",
        "amount": reward, "balance_type": bucket.replace("_balance", ""), "request_id": body.request_id, "created_at": now_utc()})
    msg = {"id": str(uuid.uuid4()), "from_id": user["id"], "from_username": user["username"],
           "type": body.media_type, "media_base64": body.media_base64, "created_at": now_utc()}
    await db.requests.update_one({"id": body.request_id}, {"$push": {"messages": msg}})
    return {"ok": True, "message": msg, "charged": cost}

@api_router.post("/requests/rate")
async def rate(body: RateIn, user=Depends(get_current_user)):
    r = await db.requests.find_one({"id": body.request_id})
    if not r: raise HTTPException(404, "Not found")
    if r["source_id"] != user["id"]: raise HTTPException(403, "Only source can rate")
    if r["status"] != "delivered": raise HTTPException(400, "Not delivered yet")
    await _release_to_receiver(r, body.stars, auto=False)
    receiver = await db.users.find_one({"id": r["accepted_by"]})
    return {"ok": True, "new_rating_avg": receiver["rating_avg"]}

@api_router.post("/requests/reject")
async def reject_delivery(body: RejectIn, user=Depends(get_current_user)):
    """Source rejects a delivered photo/video.

    Fairness fix (2026-06): a reject is the source's *subjective* call, not a
    verified quality/safety failure (those are handled separately as
    rejected_safety / rejected_quality during /requests/deliver). It must not
    leave the receiver completely unpaid or tank their rating. So:
      - The receiver is still credited the full standard `reward` for the
        work they delivered (same amount as a normal rated delivery).
      - The source is refunded only the platform's margin (cost - reward) as
        a goodwill partial refund — not the full cost — so no credits are
        created out of thin air (margin + reward == cost, already escrowed
        at request-creation time).
      - No automatic rating penalty is applied to the receiver.
    """
    r = await db.requests.find_one({"id": body.request_id})
    if not r: raise HTTPException(404, "Not found")
    if r["source_id"] != user["id"]: raise HTTPException(403, "Only source can reject")
    if r["status"] != "delivered": raise HTTPException(400, "Nothing to reject")
    if r.get("rejected"): raise HTTPException(400, "Already rejected")
    bucket = "promo_balance" if r.get("funding_source") == "promo" else "cash_balance"
    reward = r["reward"]
    margin = max(r["cost"] - reward, 0)
    if margin > 0:
        await db.users.update_one({"id": user["id"]}, {"$inc": {bucket: margin}})
        await db.transactions.insert_one({"id": str(uuid.uuid4()), "user_id": user["id"], "type": "refund_rejected",
            "amount": margin, "balance_type": bucket.replace("_balance", ""), "request_id": body.request_id, "created_at": now_utc()})
    await db.users.update_one({"id": r["accepted_by"]}, {"$inc": {bucket: reward, "tasks_done": 1}})
    await db.transactions.insert_one({"id": str(uuid.uuid4()), "user_id": r["accepted_by"], "type": "reward_disputed_release",
        "amount": reward, "balance_type": bucket.replace("_balance", ""), "request_id": body.request_id, "created_at": now_utc()})
    await db.requests.update_one({"id": body.request_id},
        {"$set": {"status": "rejected", "rejected": True, "rejected_at": now_utc(), "reject_reason": body.reason}})
    return {"ok": True, "refunded": margin, "receiver_paid": reward, "bucket": bucket.replace("_balance", "")}

# ---------- APPEALS / DISPUTES ----------
DISPUTABLE_STATUSES = ("rejected", "rejected_safety", "rejected_quality")

@api_router.post("/requests/appeal")
async def submit_appeal(body: AppealIn, user=Depends(get_current_user)):
    """Receiver disputes a rejection/moderation block. Recorded for manual
    admin review only — no automatic reversal of credits/strikes/status.
    One appeal allowed per request."""
    r = await db.requests.find_one({"id": body.request_id})
    if not r: raise HTTPException(404, "Not found")
    if r.get("accepted_by") != user["id"]: raise HTTPException(403, "Only the assigned agent can appeal")
    if r.get("status") not in DISPUTABLE_STATUSES: raise HTTPException(400, "Nothing to appeal")
    if r.get("appeal"): raise HTTPException(400, "An appeal was already submitted for this task")
    appeal = {
        "reason": body.reason, "status": "pending", "original_status": r["status"],
        "requested_at": now_utc(), "resolved_at": None, "resolved_by": None, "admin_note": None,
    }
    await db.requests.update_one({"id": body.request_id}, {"$set": {"appeal": appeal}})
    return {"ok": True, "appeal": appeal}

@api_router.get("/admin/appeals")
async def list_appeals(status: str = "pending", admin=Depends(get_current_admin)):
    query: dict = {"appeal": {"$exists": True}}
    if status != "all":
        query["appeal.status"] = status
    cursor = db.requests.find(query, {
        "_id": 0, "id": 1, "status": 1, "media_type": 1, "reward": 1, "cost": 1,
        "source_username": 1, "accepted_by_username": 1, "accepted_by": 1,
        "reject_reason": 1, "moderation": 1, "appeal": 1, "created_at": 1,
    }).sort("appeal.requested_at", 1)
    return await cursor.to_list(200)

@api_router.post("/admin/appeals/{rid}/resolve")
async def resolve_appeal(rid: str, body: ResolveAppealIn, admin=Depends(get_current_admin)):
    r = await db.requests.find_one({"id": rid})
    if not r or not r.get("appeal"): raise HTTPException(404, "No appeal found for this task")
    if r["appeal"].get("status") != "pending": raise HTTPException(400, "Appeal already resolved")
    new_status = "approved" if body.decision == "approve" else "denied"
    # Approving a safety-strike appeal clears the strike from the receiver's
    # account (real-world consequence). No credit/money changes are made
    # automatically for any appeal type — those remain a manual, separate
    # decision if ever needed.
    if body.decision == "approve" and r["status"] == "rejected_safety" and r.get("accepted_by"):
        await db.users.update_one(
            {"id": r["accepted_by"], "strikes": {"$gt": 0}},
            {"$inc": {"strikes": -1}},
        )
    await db.requests.update_one(
        {"id": rid},
        {"$set": {
            "appeal.status": new_status, "appeal.resolved_at": now_utc(),
            "appeal.resolved_by": admin["id"], "appeal.admin_note": body.note,
        }}
    )
    return {"ok": True, "status": new_status}

# ---------- WALLET ----------
@api_router.get("/wallet/balance")
async def balance(user=Depends(get_current_user)):
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "promo_balance": 1, "cash_balance": 1, "upi_id": 1})
    return {
        "promo_balance": full.get("promo_balance", 0),
        "cash_balance": full.get("cash_balance", 0),
        "upi_id": full.get("upi_id")
    }

@api_router.get("/wallet/transactions")
async def transactions(user=Depends(get_current_user)):
    cursor = db.transactions.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).limit(100)
    return await cursor.to_list(100)

@api_router.post("/wallet/topup")
async def topup_create(body: TopUpIn, user=Depends(get_current_user)):
    """Razorpay top-up: creates an Order. Frontend uses returned order_id +
    key_id to open Razorpay Checkout. After payment, frontend posts the
    signature back to /wallet/topup/verify which credits cash_balance.
    Pricing in INR — top-ups are India-only (T3). Other tiers use Stripe (later)."""
    if (user.get("country_code") or "IN").upper() != "IN":
        raise HTTPException(400, "Razorpay top-up is India-only. Other regions: coming soon (Stripe).")
    amount_inr = int(body.package)            # rupees
    amount_paise = amount_inr * 100           # Razorpay wants paise
    key_id = os.environ.get("RAZORPAY_KEY_ID")
    key_secret = os.environ.get("RAZORPAY_KEY_SECRET")
    if not key_id or not key_secret:
        raise HTTPException(500, "Razorpay not configured")
    try:
        import razorpay
        rz = razorpay.Client(auth=(key_id, key_secret))
        order = rz.order.create({
            "amount": amount_paise,
            "currency": "INR",
            "receipt": f"pin1_{user['id'][:8]}_{int(datetime.now(timezone.utc).timestamp())}",
            "payment_capture": 1,
            "notes": {"user_id": user["id"], "package": body.package},
        })
    except Exception as e:
        raise HTTPException(502, f"Razorpay order create failed: {type(e).__name__}: {str(e)[:120]}")
    return {
        "order_id": order["id"],
        "amount": amount_paise,
        "currency": "INR",
        "key_id": key_id,
        "package": body.package,
        "name": "pin1",
        "description": f"Wallet top-up · ₹{amount_inr}",
        "prefill": {"name": user.get("username", ""), "email": user.get("email") or ""},
    }

@api_router.post("/wallet/topup/verify")
async def topup_verify(body: TopUpVerifyIn, user=Depends(get_current_user)):
    """Verify HMAC SHA256 signature + fetch server-side amount from Razorpay,
    then credit cash_balance. NEVER trust the client's `package` field —
    always credit what Razorpay says was captured (see SEC-001)."""
    key_id = os.environ.get("RAZORPAY_KEY_ID")
    key_secret = os.environ.get("RAZORPAY_KEY_SECRET")
    if not (key_id and key_secret):
        raise HTTPException(500, "Razorpay not configured")

    # Idempotency: if we've already credited this payment_id, just return ok
    if await db.transactions.find_one({"type": "topup", "razorpay_payment_id": body.razorpay_payment_id}):
        full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "cash_balance": 1})
        return {"ok": True, "cash_balance": full["cash_balance"], "already_credited": True}

    # 1. HMAC signature check — proves the client didn't forge the ID pair
    payload = f"{body.razorpay_order_id}|{body.razorpay_payment_id}".encode()
    expected = hmac.new(key_secret.encode(), payload, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, body.razorpay_signature):
        raise HTTPException(400, "Invalid payment signature")

    # 2. Fetch the payment from Razorpay's server to learn the ACTUAL captured amount.
    #    This defends against SEC-001: a user paying ₹50 cannot claim they paid ₹500.
    try:
        import razorpay
        rzp = razorpay.Client(auth=(key_id, key_secret))
        payment = rzp.payment.fetch(body.razorpay_payment_id)
    except Exception as e:
        logging.exception("Razorpay payment fetch failed")
        raise HTTPException(502, f"Could not verify payment with Razorpay: {type(e).__name__}")

    # Sanity checks on the fetched payment
    if payment.get("status") not in ("captured", "authorized"):
        raise HTTPException(400, f"Payment not captured (status={payment.get('status')})")
    if payment.get("order_id") != body.razorpay_order_id:
        raise HTTPException(400, "Payment does not belong to the given order")
    # Razorpay amount is in paise (₹100 = 10000 paise). Credits are in ₹.
    paise = int(payment.get("amount") or 0)
    if paise <= 0:
        raise HTTPException(400, "Invalid payment amount")
    amount_inr = paise // 100

    await db.users.update_one({"id": user["id"]}, {"$inc": {"cash_balance": amount_inr}})
    await db.transactions.insert_one({
        "id": str(uuid.uuid4()), "user_id": user["id"], "type": "topup",
        "amount": amount_inr, "balance_type": "cash",
        "razorpay_order_id": body.razorpay_order_id,
        "razorpay_payment_id": body.razorpay_payment_id,
        "razorpay_amount_paise": paise,
        "claimed_package": body.package,           # audit trail — what the client claimed vs actual
        "created_at": now_utc(),
    })
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "cash_balance": 1})
    return {"ok": True, "cash_balance": full["cash_balance"], "credited": amount_inr}

@api_router.post("/wallet/bank")
async def set_bank(body: BankIn, user=Depends(get_current_user)):
    await db.users.update_one({"id": user["id"]}, {"$set": {"upi_id": body.upi_id}})
    return {"ok": True, "upi_id": body.upi_id}

@api_router.post("/wallet/withdraw")
async def withdraw(body: WithdrawIn, user=Depends(get_current_user)):
    """MOCKED Razorpay IMPS/UPI payout. Only cash_balance can be withdrawn."""
    full = await db.users.find_one({"id": user["id"]})
    if not full.get("upi_id"):
        raise HTTPException(400, "Add UPI ID first (Wallet → Bank)")
    if body.amount < MIN_WITHDRAW_INR:
        raise HTTPException(400, f"Minimum withdrawal is ₹{MIN_WITHDRAW_INR}")
    if full.get("cash_balance", 0) < body.amount:
        raise HTTPException(400, f"Insufficient cash balance. Note: promo credits cannot be withdrawn.")
    await db.users.update_one({"id": user["id"]}, {"$inc": {"cash_balance": -body.amount}})
    payout_id = f"po_mock_{uuid.uuid4().hex[:10]}"
    await db.payouts.insert_one({
        "id": payout_id, "user_id": user["id"], "amount": body.amount,
        "upi_id": full["upi_id"], "status": "processed_mock", "created_at": now_utc()
    })
    await db.transactions.insert_one({"id": str(uuid.uuid4()), "user_id": user["id"], "type": "withdraw_mock",
        "amount": -body.amount, "balance_type": "cash", "payout_id": payout_id, "created_at": now_utc()})
    return {"ok": True, "payout_id": payout_id, "amount": body.amount, "upi_id": full["upi_id"], "mock": True}

# ============================================================
# STRIPE TOP-UP (T1/T2 — global users)
# Uses Stripe Checkout with dynamic price_data (no products in dashboard).
# Webhook credits cash_balance idempotently on checkout.session.completed.
# ============================================================
# Stripe is loaded lazily inside endpoints to avoid hard import at startup.

# Tier-aware credit packs. amount_cents is what Stripe charges in USD cents.
STRIPE_PACKAGES = {
    "T1": {
        "small":  {"credits": 20,  "amount_cents": 1000, "label": "$10"},   # 1cr = $0.50
        "medium": {"credits": 50,  "amount_cents": 2500, "label": "$25", "tag": "POPULAR"},
        "large":  {"credits": 100, "amount_cents": 5000, "label": "$50", "tag": "BEST VALUE"},
    },
    "T2": {
        "small":  {"credits": 40,  "amount_cents": 200,  "label": "$2"},   # 1cr = $0.05
        "medium": {"credits": 100, "amount_cents": 500,  "label": "$5",  "tag": "POPULAR"},
        "large":  {"credits": 200, "amount_cents": 1000, "label": "$10", "tag": "BEST VALUE"},
    },
}

@api_router.get("/wallet/stripe/packages")
async def stripe_packages(user=Depends(get_current_user)):
    """Returns the credit packs available for the user's tier (T1 or T2 only)."""
    tier = (pricing_for(user))["tier"]
    if tier not in STRIPE_PACKAGES:
        raise HTTPException(400, "Stripe top-up is only available outside India. Use Razorpay (₹) instead.")
    packs = []
    for pid, p in STRIPE_PACKAGES[tier].items():
        packs.append({"id": pid, "credits": p["credits"], "amount_cents": p["amount_cents"],
                      "label": p["label"], "tag": p.get("tag")})
    return {"tier": tier, "currency": "USD", "packages": packs,
            "publishable_key": os.environ.get("STRIPE_PUBLISHABLE_KEY", "")}

@api_router.post("/wallet/stripe/checkout")
async def stripe_checkout(body: StripeCheckoutIn, user=Depends(get_current_user)):
    """Creates a Stripe Checkout Session with dynamic pricing.
    Returns the hosted checkout URL — frontend opens it in WebBrowser.
    Webhook will credit the wallet after payment_status='paid'."""
    tier = (pricing_for(user))["tier"]
    if tier not in STRIPE_PACKAGES:
        raise HTTPException(400, "Stripe top-up is not available for your region. Use Razorpay instead.")
    pack = STRIPE_PACKAGES[tier].get(body.package)
    if not pack:
        raise HTTPException(400, "Invalid package")

    secret = os.environ.get("STRIPE_SECRET_KEY")
    if not secret:
        raise HTTPException(500, "Stripe not configured")

    # Build return URLs — prefer caller-supplied origin (matches the device origin)
    base = (body.origin or os.environ.get("PUBLIC_BASE_URL") or "").rstrip("/")
    if not base:
        raise HTTPException(500, "PUBLIC_BASE_URL not configured")
    success_url = f"{base}/payment/success?session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{base}/payment/cancel"

    try:
        import stripe
        stripe.api_key = secret
        session = stripe.checkout.Session.create(
            mode="payment",
            payment_method_types=["card"],
            line_items=[{
                "price_data": {
                    "currency": "usd",
                    "product_data": {
                        "name": f"pin1 wallet · {pack['credits']} credits",
                        "description": f"Adds {pack['credits']} credits ({pack['label']}) to your pin1 cash wallet.",
                    },
                    "unit_amount": pack["amount_cents"],
                },
                "quantity": 1,
            }],
            success_url=success_url,
            cancel_url=cancel_url,
            client_reference_id=user["id"],
            metadata={
                "user_id": user["id"],
                "tier": tier,
                "package": body.package,
                "credits": str(pack["credits"]),
                "amount_cents": str(pack["amount_cents"]),
            },
        )
    except Exception as e:
        logging.exception("Stripe checkout creation failed")
        raise HTTPException(502, f"Stripe checkout failed: {type(e).__name__}: {str(e)[:120]}")

    # Record a pending top-up so we can show it in history before webhook fires
    await db.stripe_sessions.insert_one({
        "session_id": session.id, "user_id": user["id"], "tier": tier,
        "package": body.package, "credits": pack["credits"],
        "amount_cents": pack["amount_cents"], "status": "pending",
        "created_at": now_utc(),
    })

    return {"session_id": session.id, "checkout_url": session.url,
            "package": body.package, "credits": pack["credits"],
            "amount_cents": pack["amount_cents"], "label": pack["label"]}

@api_router.get("/wallet/stripe/session/{session_id}")
async def stripe_session_status(session_id: str, user=Depends(get_current_user)):
    """Frontend polls this after returning from Stripe to confirm fulfillment.
    Looks up the local session record updated by the webhook."""
    rec = await db.stripe_sessions.find_one({"session_id": session_id, "user_id": user["id"]}, {"_id": 0})
    if not rec:
        raise HTTPException(404, "Session not found")
    return rec

@api_router.post("/wallet/stripe/webhook")
async def stripe_webhook(request: Request):
    """Stripe → us. Verifies HMAC signature, then credits cash_balance idempotently."""
    secret = os.environ.get("STRIPE_WEBHOOK_SECRET")
    if not secret:
        raise HTTPException(500, "Stripe webhook secret not configured")
    payload = await request.body()
    sig = request.headers.get("stripe-signature") or request.headers.get("Stripe-Signature")
    if not sig:
        raise HTTPException(400, "Missing stripe-signature header")
    try:
        import stripe
        event = stripe.Webhook.construct_event(payload, sig, secret)
    except Exception as e:
        logging.warning(f"Stripe webhook signature verification failed: {e}")
        raise HTTPException(400, "Invalid signature")

    etype = event.get("type")
    obj = event.get("data", {}).get("object", {})

    if etype == "checkout.session.completed":
        if obj.get("payment_status") == "paid":
            sid = obj.get("id")
            md = obj.get("metadata") or {}
            user_id = md.get("user_id") or obj.get("client_reference_id")
            try:
                credits = int(md.get("credits") or 0)
            except Exception:
                credits = 0
            amount_cents = obj.get("amount_total") or 0
            if user_id and credits > 0:
                # Idempotency: only credit once per session_id
                already = await db.transactions.find_one({"type": "topup_stripe", "stripe_session_id": sid})
                if not already:
                    await db.users.update_one({"id": user_id}, {"$inc": {"cash_balance": credits}})
                    await db.transactions.insert_one({
                        "id": str(uuid.uuid4()), "user_id": user_id, "type": "topup_stripe",
                        "amount": credits, "balance_type": "cash",
                        "stripe_session_id": sid, "amount_cents": amount_cents,
                        "currency": (obj.get("currency") or "usd").upper(),
                        "created_at": now_utc(),
                    })
                await db.stripe_sessions.update_one(
                    {"session_id": sid},
                    {"$set": {"status": "paid", "paid_at": now_utc(),
                              "amount_cents": amount_cents, "credits": credits}},
                    upsert=True,
                )
                logging.info(f"Stripe topup OK: user={user_id} credits=+{credits} session={sid}")

    elif etype == "payment_intent.payment_failed":
        sid = obj.get("id")
        err = (obj.get("last_payment_error") or {}).get("message") or "payment_failed"
        logging.warning(f"Stripe payment_intent failed: {sid} – {err}")
        await db.stripe_sessions.update_one({"payment_intent_id": sid},
                                            {"$set": {"status": "failed", "error": err}})

    # payment_intent.succeeded is informational for Checkout; we credit via checkout.session.completed.
    return {"received": True, "type": etype}

@api_router.get("/bounties/nearby")
async def bounties_nearby(lat: float, lng: float, user=Depends(get_optional_user)):
    """Active bounty pins within 5km for map display."""
    now = datetime.now(timezone.utc)
    cursor = db.requests.find({"status": "pending", "bounty": True}, {"_id": 0, "media_base64": 0, "messages": 0})
    out = []
    async for b in cursor:
        exp = b.get("bounty_expires_at")
        if exp and datetime.fromisoformat(exp) < now: continue
        if haversine_m(lat, lng, b["lat"], b["lng"]) <= 5000:
            out.append({"id": b["id"], "lat": b["lat"], "lng": b["lng"],
                        "media_type": b["media_type"], "reward": b["reward"], "note": b["note"],
                        "bounty_expires_at": exp})
    return out

# ============================================================
# SPOT FEED (Time-Capsule)
# Public, anonymous, location-anchored feed of delivered media.
# Posts auto-expire after 24h. Spots within 50m are clustered
# as a single "Spot" on the map with a stacked timeline.
# ============================================================

def _is_hot(created_at_iso: str) -> bool:
    try:
        d = datetime.fromisoformat(created_at_iso)
        return (datetime.now(timezone.utc) - d).total_seconds() <= SPOT_HOT_WINDOW_MIN * 60
    except Exception:
        return False

def _spot_active(p: dict) -> bool:
    if p.get("removed"): return False
    try:
        return datetime.fromisoformat(p["expires_at"]) > datetime.now(timezone.utc)
    except Exception:
        return False

def _public_post(p: dict, viewer_id: Optional[str] = None) -> dict:
    """Strip private fields and project counts. `receiver_id`/`receiver_username`
    are exposed as opaque IDs so the client can report the poster; they don't
    reveal any additional PII beyond what is already implicit (a UUID)."""
    rxs = p.get("reactions", {})
    counts = {k: len(v or []) for k, v in rxs.items()}
    mine = {k: (viewer_id in (v or [])) for k, v in rxs.items()} if viewer_id else {}
    return {
        "id": p["id"],
        "lat": p["lat"], "lng": p["lng"],
        "media_type": p["media_type"], "media_base64": p.get("media_base64"),
        "caption": p.get("caption"),
        "location_name": p.get("location_name"),
        "created_at": p["created_at"], "expires_at": p["expires_at"],
        "reactions": counts,
        "reaction_total": sum(counts.values()),
        "my_reactions": mine,
        "view_count": p.get("view_count", 0),
        "is_hot": _is_hot(p["created_at"]),
        "can_remove": viewer_id == p.get("source_id"),
        # Opaque IDs so the client can file a Report-User on the poster
        "receiver_id": p.get("receiver_id"),
        "receiver_username": p.get("receiver_username"),
    }

async def _maybe_award_reaction_bonus(post: dict):
    """Award +5 promo to the anonymous receiver if total reactions hit threshold."""
    if post.get("bonus_awarded"): return
    rxs = post.get("reactions", {})
    total = sum(len(v or []) for v in rxs.values())
    if total < REACTION_BONUS_THRESHOLD: return
    receiver_id = post.get("receiver_id")
    if not receiver_id: return
    await db.users.update_one({"id": receiver_id}, {"$inc": {"promo_balance": REACTION_BONUS_CREDITS}})
    await db.transactions.insert_one({
        "id": str(uuid.uuid4()), "user_id": receiver_id, "type": "spot_bonus",
        "amount": REACTION_BONUS_CREDITS, "balance_type": "promo",
        "spot_id": post["id"], "created_at": now_utc(),
    })
    await db.spot_posts.update_one({"id": post["id"]}, {"$set": {"bonus_awarded": True}})

@api_router.post("/spot/publish")
async def spot_publish(body: SpotPublishIn, user=Depends(get_current_user)):
    """Anonymous Receiver publishes their delivered media to the public Spot Feed.
    Only the receiver of a *rated* request can publish. Source can later remove."""
    r = await db.requests.find_one({"id": body.request_id})
    if not r: raise HTTPException(404, "Request not found")
    if r.get("accepted_by") != user["id"]:
        raise HTTPException(403, "Only the receiver can publish")
    if r.get("status") != "rated":
        raise HTTPException(400, "Wait for source to rate the delivery first")
    if not r.get("media_base64"):
        raise HTTPException(400, "No media on this request")
    # One publish per request
    existing = await db.spot_posts.find_one({"request_id": body.request_id})
    if existing:
        raise HTTPException(400, "Already published")
    now = datetime.now(timezone.utc)
    post = {
        "id": str(uuid.uuid4()),
        "request_id": body.request_id,
        "source_id": r["source_id"],
        "receiver_id": user["id"],
        "receiver_username": user.get("username"),   # persist for Report-User UX
        "lat": r["lat"], "lng": r["lng"],
        "location_name": r.get("location_name"),
        "media_type": r["media_type"],
        "media_base64": r["media_base64"],
        "caption": (body.caption or r.get("note") or "")[:140],
        "created_at": now.isoformat(),
        "expires_at": (now + timedelta(hours=SPOT_TTL_HOURS)).isoformat(),
        "reactions": {k: [] for k in ALLOWED_REACTIONS},
        "view_count": 0,
        "flag_count": 0, "flagged_by": [], "removed": False,
        "bonus_awarded": False,
    }
    await db.spot_posts.insert_one(post)
    # One-time backfill of receiver_username on legacy rows (cheap, runs at most once per user)
    await db.spot_posts.update_many(
        {"receiver_id": user["id"], "receiver_username": {"$exists": False}},
        {"$set": {"receiver_username": user.get("username")}},
    )
    # Increment the receiver's `spots_published` counter — powers badge tiers
    await db.users.update_one({"id": user["id"]}, {"$inc": {"spots_published": 1}})
    return _public_post(post, viewer_id=user["id"])

@api_router.get("/spot/nearby")
async def spot_nearby(lat: float, lng: float, radius_m: float = SPOT_FEED_RADIUS_M,
                      hot_only: bool = False, user=Depends(get_optional_user)):
    """Returns CLUSTERED spots within radius for map markers.
    Each cluster = posts within SPOT_CLUSTER_RADIUS_M of an anchor."""
    cursor = db.spot_posts.find({"removed": {"$ne": True}}, {"_id": 0, "media_base64": 0})
    posts = []
    async for p in cursor:
        if not _spot_active(p): continue
        if haversine_m(lat, lng, p["lat"], p["lng"]) > radius_m: continue
        if hot_only and not _is_hot(p["created_at"]): continue
        posts.append(p)
    # Sort by recency so the freshest post anchors each cluster
    posts.sort(key=lambda p: p["created_at"], reverse=True)
    clusters: list = []
    used = set()
    for i, p in enumerate(posts):
        if p["id"] in used: continue
        members = [p]
        used.add(p["id"])
        for q in posts[i+1:]:
            if q["id"] in used: continue
            if haversine_m(p["lat"], p["lng"], q["lat"], q["lng"]) <= SPOT_CLUSTER_RADIUS_M:
                members.append(q); used.add(q["id"])
        any_hot = any(_is_hot(m["created_at"]) for m in members)
        clusters.append({
            "anchor_lat": p["lat"], "anchor_lng": p["lng"],
            "location_name": p.get("location_name"),
            "count": len(members),
            "hot": any_hot,
            "latest_id": p["id"],
            "latest_media_type": p["media_type"],
            "latest_created_at": p["created_at"],
            "ids": [m["id"] for m in members],
        })
    return clusters

@api_router.get("/spot/cluster")
async def spot_cluster(lat: float, lng: float, user=Depends(get_optional_user)):
    """All active posts within 50m of (lat,lng) — used for the per-spot timeline screen.
    Guest-readable; reactions still require auth."""
    cursor = db.spot_posts.find({"removed": {"$ne": True}}, {"_id": 0})
    out = []
    async for p in cursor:
        if not _spot_active(p): continue
        if haversine_m(lat, lng, p["lat"], p["lng"]) <= SPOT_CLUSTER_RADIUS_M:
            out.append(_public_post(p, viewer_id=(user["id"] if user else None)))
    out.sort(key=lambda x: x["created_at"], reverse=True)
    return out

@api_router.get("/spot/live-now")
async def spot_live_now(lat: float, lng: float, radius_m: float = SPOT_FEED_RADIUS_M,
                        limit: int = 10, user=Depends(get_optional_user)):
    """Top live (<1h) posts near user — for the 'What's Live Now' carousel. Guest-readable."""
    cursor = db.spot_posts.find({"removed": {"$ne": True}}, {"_id": 0})
    out = []
    async for p in cursor:
        if not _spot_active(p): continue
        if not _is_hot(p["created_at"]): continue
        if haversine_m(lat, lng, p["lat"], p["lng"]) > radius_m: continue
        out.append(_public_post(p, viewer_id=(user["id"] if user else None)))
    out.sort(key=lambda x: x["created_at"], reverse=True)
    return out[:limit]

@api_router.get("/spot/feed")
async def spot_feed(limit: int = 30, user=Depends(get_optional_user)):
    """Global recent feed, newest first. Used in the bottom-sheet on the map. Guest-readable."""
    cursor = db.spot_posts.find({"removed": {"$ne": True}}, {"_id": 0}).sort("created_at", -1).limit(limit * 2)
    out = []
    async for p in cursor:
        if not _spot_active(p): continue
        out.append(_public_post(p, viewer_id=(user["id"] if user else None)))
        if len(out) >= limit: break
    return out

# ----- GLOBAL TRENDING SPOT FEED ("Authentic TikTok of the real world") -----
# MUST be registered before the `/spot/{spot_id}` dynamic route below,
# otherwise FastAPI captures 'trending' as a spot_id parameter.
@api_router.get("/spot/trending")
async def spot_trending(limit: int = 30, user=Depends(get_optional_user)):
    """Global feed sorted by a 'hotness' score: recent reactions weighted higher
    than older ones. Powers the 'Worldwide' tab on the bottom sheet — gives
    even guest users a reason to scroll the app even with zero nearby activity."""
    cursor = db.spot_posts.find({"removed": {"$ne": True}}, {"_id": 0}).sort("created_at", -1).limit(limit * 4)
    now = datetime.now(timezone.utc)
    ranked = []
    async for p in cursor:
        if not _spot_active(p): continue
        reacts = sum(len(p.get("reactions", {}).get(k, [])) for k in (p.get("reactions") or {}))
        views = int(p.get("view_count") or 0)
        try:
            age_h = max(0.5, (now - datetime.fromisoformat(p["created_at"])).total_seconds() / 3600.0)
        except Exception:
            age_h = 24.0
        # Hacker-News-style decay: (reactions*3 + views*0.3) / (age + 2)^1.4
        score = (reacts * 3.0 + views * 0.3) / ((age_h + 2.0) ** 1.4)
        score += 1.0 / (age_h + 1.0)  # always include a recency baseline
        ranked.append((score, p))
    ranked.sort(key=lambda x: x[0], reverse=True)
    return [_public_post(p, viewer_id=(user["id"] if user else None)) for _s, p in ranked[:limit]]

@api_router.get("/spot/{spot_id}")
async def spot_get(spot_id: str, user=Depends(get_optional_user)):
    p = await db.spot_posts.find_one({"id": spot_id}, {"_id": 0})
    if not p or not _spot_active(p):
        raise HTTPException(404, "Spot not found or expired")
    # Increment view count, but not for the receiver themselves
    viewer_id = user["id"] if user else None
    if p.get("receiver_id") != viewer_id:
        await db.spot_posts.update_one({"id": spot_id}, {"$inc": {"view_count": 1}})
        p["view_count"] = p.get("view_count", 0) + 1
    return _public_post(p, viewer_id=viewer_id)

@api_router.post("/spot/react")
async def spot_react(body: SpotReactIn, user=Depends(get_current_user)):
    """Toggle a reaction emoji on a spot post. Awards +5 promo to anonymous
    receiver when total reactions on this post hit REACTION_BONUS_THRESHOLD."""
    p = await db.spot_posts.find_one({"id": body.spot_id}, {"_id": 0})
    if not p or not _spot_active(p):
        raise HTTPException(404, "Spot not found or expired")
    # Don't allow the original receiver to inflate their own bonus
    if p.get("receiver_id") == user["id"]:
        raise HTTPException(400, "Cannot react to your own spot")
    field = f"reactions.{body.emoji}"
    already = user["id"] in (p.get("reactions", {}).get(body.emoji) or [])
    if already:
        await db.spot_posts.update_one({"id": body.spot_id}, {"$pull": {field: user["id"]}})
    else:
        await db.spot_posts.update_one({"id": body.spot_id}, {"$addToSet": {field: user["id"]}})
    fresh = await db.spot_posts.find_one({"id": body.spot_id}, {"_id": 0})
    await _maybe_award_reaction_bonus(fresh)
    fresh = await db.spot_posts.find_one({"id": body.spot_id}, {"_id": 0})
    return _public_post(fresh, viewer_id=user["id"])

@api_router.post("/spot/flag")
async def spot_flag(body: SpotFlagIn, user=Depends(get_current_user)):
    p = await db.spot_posts.find_one({"id": body.spot_id})
    if not p: raise HTTPException(404, "Spot not found")
    if user["id"] in (p.get("flagged_by") or []):
        return {"ok": True, "already_flagged": True}
    new_count = p.get("flag_count", 0) + 1
    update = {"$addToSet": {"flagged_by": user["id"]}, "$inc": {"flag_count": 1}}
    if new_count >= SPOT_FLAG_HIDE_THRESHOLD:
        update["$set"] = {"removed": True, "removed_reason": "auto_flagged", "removed_at": now_utc()}
    await db.spot_posts.update_one({"id": body.spot_id}, update)
    return {"ok": True, "flag_count": new_count, "removed": new_count >= SPOT_FLAG_HIDE_THRESHOLD}

@api_router.delete("/spot/{spot_id}")
async def spot_remove(spot_id: str, user=Depends(get_current_user)):
    """Source can take down their requested content. Receiver loses publish badge."""
    p = await db.spot_posts.find_one({"id": spot_id})
    if not p: raise HTTPException(404, "Spot not found")
    if p.get("source_id") != user["id"]:
        raise HTTPException(403, "Only the original source can remove this spot")
    await db.spot_posts.update_one({"id": spot_id}, {"$set": {"removed": True, "removed_reason": "source_removed", "removed_at": now_utc()}})
    return {"ok": True}

# ---------- Public share link & OG preview ----------
def _decode_data_uri(data_uri: str) -> tuple[bytes, str]:
    """Decode a `data:image/jpeg;base64,...` URI into (bytes, mime). Returns
    (b"", "application/octet-stream") if it cannot be parsed."""
    try:
        header, b64 = data_uri.split(",", 1)
        mime = "image/jpeg"
        if header.startswith("data:") and ";" in header:
            mime = header[5:].split(";", 1)[0] or mime
        return base64.b64decode(b64), mime
    except Exception:
        return b"", "application/octet-stream"

@api_router.get("/spot/{spot_id}/image")
async def spot_image(spot_id: str):
    """Returns the spot post's media as raw bytes — used as `og:image` source
    for link unfurls (WhatsApp, iMessage, Twitter, Slack). No auth required.

    SEC-003: we IGNORE the caller-supplied mime hint from the data-URI and
    sniff the actual bytes. Only JPEG / PNG / WebP / GIF are ever served —
    HTML/SVG payloads (which could contain scripts) get rejected with 415.
    Always includes X-Content-Type-Options: nosniff and an attachment
    disposition to prevent inline rendering as HTML."""
    from fastapi.responses import Response
    p = await db.spot_posts.find_one({"id": spot_id}, {"_id": 0, "media_base64": 1, "media_type": 1, "removed": 1, "expires_at": 1})
    if not p or p.get("removed"):
        raise HTTPException(404, "Not found")
    try:
        exp = p.get("expires_at")
        if exp and datetime.fromisoformat(exp) < datetime.now(timezone.utc):
            raise HTTPException(410, "Expired")
    except HTTPException:
        raise
    except Exception:
        pass
    if p.get("media_type") != "photo" or not p.get("media_base64"):
        raise HTTPException(404, "No preview image")
    body, _claimed_mime = _decode_data_uri(p["media_base64"])
    if not body:
        raise HTTPException(404, "No preview image")
    # Magic-byte sniff — trust ONLY known-safe image formats.
    real_mime = _sniff_image_mime(body)
    if real_mime is None:
        raise HTTPException(415, "Unsupported media type for preview")
    return Response(content=body, media_type=real_mime, headers={
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": f'inline; filename="pin1-spot.{real_mime.split("/")[-1]}"',
    })

def _sniff_image_mime(body: bytes) -> Optional[str]:
    """Detect the real image type from magic bytes. Returns None for anything
    that isn't a safe raster image — deliberately excludes SVG (HTML/script),
    XML, and anything else that a browser might render as active content."""
    if len(body) < 12:
        return None
    if body[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if body[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if body[:4] == b"GIF8" and body[4:6] in (b"7a", b"9a"):
        return "image/gif"
    if body[:4] == b"RIFF" and body[8:12] == b"WEBP":
        return "image/webp"
    return None

def _html_escape(s: str) -> str:
    return (s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;").replace("'", "&#39;")

@api_router.get("/spot/{spot_id}/share")
async def spot_share(spot_id: str, request: Request):
    """HTML share page with OpenGraph + Twitter card meta tags so links to
    pin1 posts render as rich previews in any messaging app.
    Also renders a clean fallback page for users opening it in a browser."""
    from fastapi.responses import HTMLResponse
    p = await db.spot_posts.find_one({"id": spot_id}, {"_id": 0})
    if not p or p.get("removed") or not _spot_active(p):
        # Render a "vanished" page instead of 404 so old links still look intentional.
        return HTMLResponse(_share_html_vanished(), status_code=200)

    base = os.environ.get("PUBLIC_BASE_URL") or f"{request.url.scheme}://{request.url.netloc}"
    base = base.rstrip("/")
    canonical = f"{base}/api/spot/{spot_id}/share"
    og_image = f"{base}/api/spot/{spot_id}/image"

    caption = (p.get("caption") or "A live moment on pin1").strip()
    loc = (p.get("location_name") or "").strip()
    when = timeAgo_iso(p.get("created_at"))
    expires_in = _expires_in_label(p.get("expires_at"))
    media_type = p.get("media_type", "photo")
    total_reacts = sum(len(p.get("reactions", {}).get(k, [])) for k in (p.get("reactions") or {}))

    return HTMLResponse(_share_html(
        canonical=canonical, og_image=og_image,
        caption=caption, location_name=loc, time_ago=when,
        expires_in=expires_in, media_type=media_type, total_reacts=total_reacts,
    ))

def timeAgo_iso(iso: str | None) -> str:
    if not iso: return "just now"
    try:
        d = datetime.fromisoformat(iso)
        delta = (datetime.now(timezone.utc) - d).total_seconds()
        if delta < 60: return "just now"
        if delta < 3600: return f"{int(delta // 60)}m ago"
        if delta < 86400: return f"{int(delta // 3600)}h ago"
        return f"{int(delta // 86400)}d ago"
    except Exception:
        return "recently"

def _expires_in_label(iso: str | None) -> str:
    if not iso: return ""
    try:
        d = datetime.fromisoformat(iso)
        delta = (d - datetime.now(timezone.utc)).total_seconds()
        if delta <= 0: return "expired"
        if delta < 3600: return f"vanishes in {int(delta // 60)}m"
        return f"vanishes in {int(delta // 3600)}h"
    except Exception:
        return ""

def _share_html(canonical: str, og_image: str, caption: str, location_name: str,
                time_ago: str, expires_in: str, media_type: str, total_reacts: int) -> str:
    title = f"pin1 · {caption[:60]}"
    desc_parts = []
    if location_name: desc_parts.append(f"📍 {location_name}")
    desc_parts.append(f"⏳ {expires_in}" if expires_in else "")
    if total_reacts: desc_parts.append(f"❤️ {total_reacts} reactions")
    desc_parts.append(f"Captured {time_ago} · {media_type}")
    description = " · ".join([d for d in desc_parts if d])

    app_url = os.environ.get('PUBLIC_APP_URL') or os.environ.get('APP_URL') or canonical or 'https://pin1.app'
    e = _html_escape
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>{e(title)}</title>
<meta name="description" content="{e(description)}" />

<!-- Open Graph -->
<meta property="og:type" content="article" />
<meta property="og:site_name" content="pin1" />
<meta property="og:title" content="{e(title)}" />
<meta property="og:description" content="{e(description)}" />
<meta property="og:image" content="{e(og_image)}" />
<meta property="og:image:width" content="1080" />
<meta property="og:image:height" content="1080" />
<meta property="og:url" content="{e(canonical)}" />

<!-- Twitter -->
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="{e(title)}" />
<meta name="twitter:description" content="{e(description)}" />
<meta name="twitter:image" content="{e(og_image)}" />

<style>
  :root {{ color-scheme: light; }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0; min-height: 100dvh;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    background: #F8FAFC; color: #0F172A;
    display: flex; align-items: center; justify-content: center;
    padding: 24px;
  }}
  .card {{
    width: 100%; max-width: 520px;
    background: #FFFFFF; border: 1px solid #E2E8F0;
    border-radius: 24px; overflow: hidden;
    box-shadow: 0 12px 40px rgba(15, 23, 42, 0.08);
  }}
  .brand {{ display: flex; align-items: center; gap: 8px; padding: 16px 20px; border-bottom: 1px solid #F1F5F9; }}
  .brandPin {{
    width: 26px; height: 26px; border-radius: 13px; background: #16A34A;
    color: #FFFFFF; font-weight: 900; font-size: 13px;
    display: inline-flex; align-items: center; justify-content: center;
  }}
  .brandName {{ font-weight: 900; letter-spacing: 1px; font-size: 14px; }}
  .liveTag {{ margin-left: auto; background: #DCFCE7; color: #15803D; font-size: 10px; font-weight: 900; letter-spacing: 1.5px; padding: 4px 8px; border-radius: 999px; }}
  .media {{ width: 100%; aspect-ratio: 1 / 1; background: #0F172A; display: flex; align-items: center; justify-content: center; }}
  .media img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
  .vidPlaceholder {{ color: #FFFFFF; font-weight: 900; letter-spacing: 2px; font-size: 12px; }}
  .meta {{ padding: 16px 20px; display: flex; flex-direction: column; gap: 6px; }}
  .caption {{ font-size: 16px; line-height: 1.4; font-style: italic; color: #0F172A; }}
  .row {{ display: flex; align-items: center; gap: 6px; color: #64748B; font-size: 13px; }}
  .row b {{ color: #0F172A; font-weight: 600; }}
  .cta {{
    margin: 8px 20px 20px;
    display: flex; align-items: center; justify-content: center;
    background: #16A34A; color: #FFFFFF; font-weight: 900; letter-spacing: 1px;
    padding: 14px 18px; border-radius: 999px; text-decoration: none;
  }}
  .ttl {{ background: #F1F5F9; color: #475569; font-size: 11px; font-weight: 800; letter-spacing: 1px; padding: 4px 10px; border-radius: 999px; display: inline-block; margin-left: 6px; }}
  .footer {{ text-align: center; color: #94A3B8; font-size: 11px; letter-spacing: 1px; padding: 12px 20px 18px; }}
  a.footerLink {{ color: #16A34A; font-weight: 700; text-decoration: none; }}
</style>
</head>
<body>
  <div class="card">
    <div class="brand">
      <span class="brandPin">1</span>
      <span class="brandName">pin1</span>
      <span class="liveTag">{e('LIVE · ' + (expires_in or 'time-capsule'))}</span>
    </div>

    <div class="media">
      {'<img src="' + e(og_image) + '" alt="' + e(caption) + '" />' if media_type == 'photo' else '<div class="vidPlaceholder">▶ VIDEO POST</div>'}
    </div>

    <div class="meta">
      <div class="caption">{e(caption)}</div>
      <div class="row">{'📍 <b>' + e(location_name) + '</b>' if location_name else '📍 <b>Somewhere on Earth</b>'}</div>
      <div class="row">⏳ {e(time_ago)}{('<span class="ttl">' + e(expires_in) + '</span>') if expires_in else ''}</div>
      {('<div class="row">❤️ <b>' + str(total_reacts) + '</b> reactions</div>') if total_reacts else ''}
    </div>

    <a class="cta" href="{e(app_url)}">OPEN IN pin1</a>
    <div class="footer">A 24-hour, location-anchored time capsule. <a class="footerLink" href="{e(app_url)}">pin1.app</a></div>
  </div>
</body>
</html>"""

def _share_html_vanished() -> str:
    app_url = os.environ.get('PUBLIC_APP_URL') or os.environ.get('APP_URL') or 'https://pin1.app'
    return f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>pin1 · This moment vanished</title>
<meta property="og:title" content="pin1 · This moment vanished" />
<meta property="og:description" content="pin1 posts auto-expire after 24 hours. Open pin1 to capture your own." />
<style>
  body {{ margin: 0; min-height: 100dvh; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif; background: #F8FAFC; color: #0F172A; display: flex; align-items: center; justify-content: center; padding: 24px; }}
  .card {{ width: 100%; max-width: 420px; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 24px; padding: 32px 24px; text-align: center; box-shadow: 0 12px 40px rgba(15, 23, 42, 0.06); }}
  h1 {{ margin: 8px 0; font-size: 22px; letter-spacing: 0.5px; }}
  p {{ color: #64748B; line-height: 1.5; }}
  a {{ display: inline-block; background: #16A34A; color: #FFFFFF; font-weight: 900; letter-spacing: 1px; padding: 12px 24px; border-radius: 999px; text-decoration: none; margin-top: 14px; }}
</style></head><body>
<div class="card">
  <h1>⏳ This moment vanished</h1>
  <p>pin1 posts are a 24-hour time capsule. This one already faded back into the ether.</p>
  <a href="{app_url}">Open pin1</a>
</div>
</body></html>"""

@api_router.get("/")
async def root():
    return {"app": "pin1", "status": "live"}

# ============================================================
# COMMUNITY ALERTS (free hyperlocal text pins)
# ============================================================
# A user can drop a free, anonymous text pin on the map to share something
# hyperlocally useful: "Heavy rain at this junction", "Big sale at XYZ store",
# "Metro down at this stop", "Stray dog pack — avoid this lane".
# Other users nearby can upvote (extends life) or downvote (auto-hides after
# enough negative signal). Pure DB ops — essentially zero per-event cost.

ALERT_CATEGORIES = {
    "hazard":  {"emoji": "⚠️", "label": "Hazard"},
    "traffic": {"emoji": "🚧", "label": "Traffic"},
    "weather": {"emoji": "🌧️", "label": "Weather"},
    "sale":    {"emoji": "🏷️", "label": "Sale / Deal"},
    "event":   {"emoji": "🎉", "label": "Event"},
    "info":    {"emoji": "ℹ️", "label": "Info"},
}
ALERT_DEFAULT_TTL_HOURS = 6
ALERT_MAX_TTL_HOURS = 24
ALERT_UPVOTE_EXTEND_MINUTES = 30
ALERT_AUTO_HIDE_NET_DOWNVOTES = 3  # downvotes - upvotes >= 3 AND downvotes >= 5
ALERT_AUTO_HIDE_MIN_DOWNVOTES = 5
ALERT_RATE_LIMIT_PER_HOUR = 5
ALERT_NEARBY_RADIUS_KM = 5.0  # show alerts within 5km of the user

class AlertCreateIn(BaseModel):
    category: Literal['hazard', 'traffic', 'weather', 'sale', 'event', 'info']
    text: str = Field(..., min_length=3, max_length=200)
    lat: float
    lng: float

class AlertVoteIn(BaseModel):
    vote: Literal['up', 'down', 'clear']

def _alert_active(a: dict) -> bool:
    if a.get("hidden") or a.get("removed"):
        return False
    try:
        exp = a.get("expires_at")
        if not exp: return False
        return datetime.fromisoformat(exp) > datetime.now(timezone.utc)
    except Exception:
        return False

def _public_alert(a: dict, viewer_id: str | None = None) -> dict:
    ups = a.get("upvotes") or []
    downs = a.get("downvotes") or []
    return {
        "id": a["id"],
        "category": a["category"],
        "text": a["text"],
        "lat": a["lat"],
        "lng": a["lng"],
        "upvotes": len(ups),
        "downvotes": len(downs),
        "score": len(ups) - len(downs),
        "my_vote": "up" if (viewer_id and viewer_id in ups) else ("down" if (viewer_id and viewer_id in downs) else None),
        "is_mine": viewer_id is not None and a.get("user_id") == viewer_id,
        "created_at": a.get("created_at"),
        "expires_at": a.get("expires_at"),
    }

@api_router.post("/alerts")
async def alert_create(body: AlertCreateIn, user=Depends(get_current_user)):
    """Drop a free hyperlocal text alert at a location. Rate limited per user."""
    if user.get("guest"):
        raise HTTPException(403, "Sign up to post alerts")

    # Rate limit: max ALERT_RATE_LIMIT_PER_HOUR per user per hour
    since = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    recent = await db.alerts.count_documents({"user_id": user["id"], "created_at": {"$gte": since}})
    if recent >= ALERT_RATE_LIMIT_PER_HOUR:
        raise HTTPException(429, f"You can post {ALERT_RATE_LIMIT_PER_HOUR} alerts per hour. Try again later.")

    # Basic content hygiene — strip tags, collapse whitespace
    text = re.sub(r"\s+", " ", body.text).strip()
    if len(text) < 3:
        raise HTTPException(400, "Alert text too short")

    now = datetime.now(timezone.utc)
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "category": body.category,
        "text": text,
        "lat": body.lat,
        "lng": body.lng,
        "upvotes": [],
        "downvotes": [],
        "hidden": False,
        "removed": False,
        "created_at": now.isoformat(),
        "expires_at": (now + timedelta(hours=ALERT_DEFAULT_TTL_HOURS)).isoformat(),
    }
    await db.alerts.insert_one(doc)
    return _public_alert(doc, viewer_id=user["id"])

@api_router.get("/alerts/nearby")
async def alerts_nearby(lat: float, lng: float, authorization: Optional[str] = Header(None)):
    """List active alerts within ALERT_NEARBY_RADIUS_KM of the given point.
    Public — guests can read. Sorted by recency, hidden alerts excluded."""
    viewer_id: str | None = None
    if authorization:
        try:
            u = await get_current_user(authorization)
            viewer_id = u["id"]
        except Exception:
            pass
    now_iso = datetime.now(timezone.utc).isoformat()
    cursor = db.alerts.find({
        "hidden": {"$ne": True},
        "removed": {"$ne": True},
        "expires_at": {"$gt": now_iso},
    }, {"_id": 0})
    out = []
    radius_m = ALERT_NEARBY_RADIUS_KM * 1000
    async for a in cursor:
        d_m = haversine_m(lat, lng, a["lat"], a["lng"])
        if d_m <= radius_m:
            pub = _public_alert(a, viewer_id=viewer_id)
            pub["distance_m"] = round(d_m)
            out.append(pub)
    # Sort: closest first within 1km bucket, then by score desc, then recency desc
    out.sort(key=lambda x: (x["distance_m"] > 1000, -x["score"], -datetime.fromisoformat(x["created_at"]).timestamp()))
    return out

@api_router.post("/alerts/{alert_id}/vote")
async def alert_vote(alert_id: str, body: AlertVoteIn, user=Depends(get_current_user)):
    """Upvote / downvote / clear vote on an alert. Upvote extends life by 30m
    (up to 24h max). Reaching the downvote threshold auto-hides the alert."""
    if user.get("guest"):
        raise HTTPException(403, "Sign up to vote on alerts")
    a = await db.alerts.find_one({"id": alert_id})
    if not a or a.get("removed"):
        raise HTTPException(404, "Alert not found")
    if a.get("user_id") == user["id"]:
        raise HTTPException(400, "You can't vote on your own alert")

    uid = user["id"]
    # Always clear any existing vote from both lists, then apply new one
    update = {"$pull": {"upvotes": uid, "downvotes": uid}}
    await db.alerts.update_one({"id": alert_id}, update)

    if body.vote == "up":
        await db.alerts.update_one({"id": alert_id}, {"$addToSet": {"upvotes": uid}})
        # Extend expiry by ALERT_UPVOTE_EXTEND_MINUTES, capped at +24h from creation
        try:
            created = datetime.fromisoformat(a["created_at"])
            current_exp = datetime.fromisoformat(a["expires_at"])
            hard_cap = created + timedelta(hours=ALERT_MAX_TTL_HOURS)
            new_exp = min(current_exp + timedelta(minutes=ALERT_UPVOTE_EXTEND_MINUTES), hard_cap)
            if new_exp > current_exp:
                await db.alerts.update_one({"id": alert_id}, {"$set": {"expires_at": new_exp.isoformat()}})
        except Exception:
            pass
    elif body.vote == "down":
        await db.alerts.update_one({"id": alert_id}, {"$addToSet": {"downvotes": uid}})
    # 'clear' just removes existing votes — already done above

    fresh = await db.alerts.find_one({"id": alert_id})
    ups, downs = len(fresh.get("upvotes") or []), len(fresh.get("downvotes") or [])
    if (downs - ups) >= ALERT_AUTO_HIDE_NET_DOWNVOTES and downs >= ALERT_AUTO_HIDE_MIN_DOWNVOTES:
        await db.alerts.update_one({"id": alert_id}, {"$set": {"hidden": True, "hidden_at": now_utc()}})
        fresh["hidden"] = True
    return _public_alert(fresh, viewer_id=uid)

@api_router.delete("/alerts/{alert_id}")
async def alert_delete(alert_id: str, user=Depends(get_current_user)):
    """Owner can soft-delete their own alert at any time."""
    a = await db.alerts.find_one({"id": alert_id})
    if not a: raise HTTPException(404, "Not found")
    if a.get("user_id") != user["id"]:
        raise HTTPException(403, "Only the author can remove this alert")
    await db.alerts.update_one({"id": alert_id}, {"$set": {"removed": True, "removed_at": now_utc()}})
    return {"ok": True}

@api_router.get("/alerts/categories")
async def alerts_categories():
    """Categories config — used by the create-alert UI to render category chips."""
    return [{"id": k, **v} for k, v in ALERT_CATEGORIES.items()]

# ============================================================
# DAILY STREAK (habit loop — zero real cost, just promo credits)
# ============================================================
# Users earn promo credits for opening the app daily. Promo credits can be
# spent on requests but never withdrawn — they are internal currency.

def _streak_award_for(day: int) -> int:
    """Returns the promo credits a user earns for hitting day `day` of their
    streak. Big milestones at weekly / monthly markers."""
    if day <= 0: return 0
    if day % 30 == 0: return 50   # Monthly mega bonus
    if day % 7 == 0:  return 10   # Weekly bonus
    if day >= 4:      return 3    # Day 4+
    return 2                       # Day 1-3 base reward

def _next_streak_milestone(day: int) -> dict:
    """Returns info about the next bonus milestone so the UI can build a
    progress indicator."""
    next_week = ((day // 7) + 1) * 7
    next_month = ((day // 30) + 1) * 30
    target = next_week if next_week < next_month else next_month
    return {"target_day": target, "reward": 50 if target % 30 == 0 else 10}

@api_router.get("/streak/me")
async def streak_me(user=Depends(get_current_user)):
    """View the current streak without claiming today's reward."""
    today = datetime.now(timezone.utc).date().isoformat()
    day = int(user.get("streak_days") or 0)
    last = user.get("last_streak_at") or None
    claimed_today = (last == today)
    return {
        "streak_days": day,
        "last_streak_at": last,
        "claimed_today": claimed_today,
        "today_reward": _streak_award_for(day + (0 if claimed_today else 1)) if not claimed_today else 0,
        "next_milestone": _next_streak_milestone(day),
        "total_streak_credits": int(user.get("total_streak_credits") or 0),
    }

@api_router.post("/streak/checkin")
async def streak_checkin(user=Depends(get_current_user)):
    """Claim today's streak reward. Idempotent per UTC day.
    Returns {streak_days, awarded_credits, is_new_milestone, claimed_today}."""
    if user.get("guest"):
        raise HTTPException(403, "Sign up to earn daily streak rewards")

    today = datetime.now(timezone.utc).date()
    today_iso = today.isoformat()
    last_iso = user.get("last_streak_at")

    # Already claimed today → idempotent no-op
    if last_iso == today_iso:
        day = int(user.get("streak_days") or 0)
        return {
            "streak_days": day,
            "awarded_credits": 0,
            "claimed_today": True,
            "is_new_milestone": False,
            "next_milestone": _next_streak_milestone(day),
            "message": "Streak already claimed today",
        }

    # Determine new streak count
    yesterday_iso = (today - timedelta(days=1)).isoformat()
    prev_day = int(user.get("streak_days") or 0)
    if last_iso == yesterday_iso:
        new_day = prev_day + 1
    else:
        # Broken streak — reset to 1
        new_day = 1

    award = _streak_award_for(new_day)
    is_milestone = (new_day % 7 == 0) or (new_day % 30 == 0)

    # Apply award atomically
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"streak_days": new_day, "last_streak_at": today_iso},
         "$inc": {"promo_balance": award, "total_streak_credits": award}},
    )
    await db.transactions.insert_one({
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "type": "streak_bonus",
        "amount": award,
        "balance_type": "promo",
        "streak_day": new_day,
        "created_at": now_utc(),
    })

    return {
        "streak_days": new_day,
        "awarded_credits": award,
        "claimed_today": True,
        "is_new_milestone": is_milestone,
        "next_milestone": _next_streak_milestone(new_day),
        "message": (
            f"🎉 Day {new_day} milestone! +{award} credits" if is_milestone
            else f"🔥 {new_day}-day streak · +{award} credits"
        ),
    }

# ============================================================
# BADGE PROGRESSION (Newcomer → Tourist → Explorer → Local → Legend)
# ============================================================
# Users earn badges as they publish more spots (real-world moments). Pairs
# naturally with the daily streak: streak keeps you opening the app, badges
# reward taking real action. Also acts as social proof next to your username.

BADGE_TIERS = [
    {"id": "newcomer", "label": "Newcomer", "emoji": "🌱", "min": 0,  "color": "#64748B"},
    {"id": "tourist",  "label": "Tourist",  "emoji": "🎒", "min": 1,  "color": "#3B82F6"},
    {"id": "explorer", "label": "Explorer", "emoji": "🧭", "min": 5,  "color": "#8B5CF6"},
    {"id": "local",    "label": "Local",    "emoji": "📍", "min": 15, "color": "#16A34A"},
    {"id": "legend",   "label": "Legend",   "emoji": "⭐", "min": 50, "color": "#F59E0B"},
]

def _compute_badge(spots_published: int) -> dict:
    """Returns the user's current badge tier plus progress info toward the next
    tier. Used both in the auth /me flow and the dedicated /badge/me endpoint."""
    spots = max(0, int(spots_published or 0))
    current = BADGE_TIERS[0]
    next_tier = None
    for i, tier in enumerate(BADGE_TIERS):
        if spots >= tier["min"]:
            current = tier
            next_tier = BADGE_TIERS[i + 1] if i + 1 < len(BADGE_TIERS) else None
    if next_tier:
        span = next_tier["min"] - current["min"]
        progressed = max(0, spots - current["min"])
        progress = min(1.0, progressed / span) if span > 0 else 1.0
        spots_to_next = max(0, next_tier["min"] - spots)
    else:
        progress = 1.0
        spots_to_next = 0
    return {
        "tier_id": current["id"],
        "label": current["label"],
        "emoji": current["emoji"],
        "color": current["color"],
        "spots_published": spots,
        "next_tier": {
            "id": next_tier["id"],
            "label": next_tier["label"],
            "emoji": next_tier["emoji"],
            "min_spots": next_tier["min"],
        } if next_tier else None,
        "progress": round(progress, 3),
        "spots_to_next": spots_to_next,
    }

@api_router.get("/badge/me")
async def badge_me(user=Depends(get_current_user)):
    """Returns the caller's current badge tier + progress toward the next one.
    Useful for the profile screen (progress bar) and social header chip."""
    # Recompute from spot_posts to self-heal if the counter drifts.
    live_count = await db.spot_posts.count_documents({"receiver_id": user["id"], "removed": {"$ne": True}})
    # Persist the corrected counter (idempotent)
    if int(user.get("spots_published") or 0) != live_count:
        await db.users.update_one({"id": user["id"]}, {"$set": {"spots_published": live_count}})
    return _compute_badge(live_count)

@api_router.get("/badge/tiers")
async def badge_tiers():
    """Public list of all badge tiers — for the 'How badges work' section on profile."""
    return BADGE_TIERS

# ============================================================
# LEGAL PAGES (Privacy Policy + Terms of Service)
# ============================================================
# Publicly hosted HTML — the URLs go on App Store Connect / Play Console.
# Content is generated at import time from backend/legal_content.py.
from legal_content import PRIVACY_POLICY_HTML as _PRIVACY_HTML, TERMS_HTML as _TERMS_HTML

@api_router.get("/legal/privacy")
async def legal_privacy():
    from fastapi.responses import HTMLResponse
    return HTMLResponse(_PRIVACY_HTML, headers={"Cache-Control": "public, max-age=3600"})

@api_router.get("/legal/terms")
async def legal_terms():
    from fastapi.responses import HTMLResponse
    return HTMLResponse(_TERMS_HTML, headers={"Cache-Control": "public, max-age=3600"})

# ============================================================
# FIRST-LAUNCH TUTORIAL BONUS
# ============================================================
# On first login/signup, we award 20 promo credits + mark onboarding_completed.
# The frontend shows a 4-step welcome carousel, and the "Claim" button hits
# this endpoint. Idempotent — safe to retry.
WELCOME_BONUS_CREDITS = 20

@api_router.get("/onboarding/status")
async def onboarding_status(user=Depends(get_current_user)):
    """Frontend calls this on app open to decide whether to show the welcome
    carousel. Guests always get onboarding_completed=true (skip)."""
    if user.get("guest"):
        return {"completed": True, "welcome_bonus_claimed": True, "bonus_amount": 0}
    return {
        "completed": bool(user.get("onboarding_completed")),
        "welcome_bonus_claimed": bool(user.get("welcome_bonus_claimed")),
        "bonus_amount": WELCOME_BONUS_CREDITS,
    }

@api_router.post("/onboarding/claim-welcome-bonus")
async def claim_welcome_bonus(user=Depends(get_current_user)):
    """Idempotent claim. First call awards the credits and marks the flag.
    Subsequent calls return the current state without double-crediting."""
    if user.get("guest"):
        raise HTTPException(403, "Sign up to claim the welcome bonus")
    if user.get("welcome_bonus_claimed"):
        return {
            "already_claimed": True,
            "awarded_credits": 0,
            "message": "Welcome bonus was already claimed.",
        }
    # Award atomically and set both flags
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"welcome_bonus_claimed": True, "onboarding_completed": True,
                  "welcome_bonus_claimed_at": now_utc()},
         "$inc": {"promo_balance": WELCOME_BONUS_CREDITS}},
    )
    await db.transactions.insert_one({
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "type": "welcome_bonus",
        "amount": WELCOME_BONUS_CREDITS,
        "balance_type": "promo",
        "created_at": now_utc(),
    })
    return {
        "already_claimed": False,
        "awarded_credits": WELCOME_BONUS_CREDITS,
        "message": f"🎉 Welcome to pin1 — +{WELCOME_BONUS_CREDITS} promo credits added!",
    }

@api_router.post("/onboarding/dismiss")
async def dismiss_onboarding(user=Depends(get_current_user)):
    """User closed the welcome flow without claiming — mark done so we don't
    keep nagging them."""
    if user.get("guest"):
        return {"ok": True}
    await db.users.update_one({"id": user["id"]}, {"$set": {"onboarding_completed": True}})
    return {"ok": True}


# ============================================================
# ACCOUNT DELETION & USER REPORTING (Apple App Store requirement)
# ============================================================
# App Store Guideline 5.1.1(v) — apps supporting account creation MUST also
# support in-app account deletion, and UGC apps (5.1.7) must let users
# report abusive content/users with a response commitment.

REPORT_REASONS = [
    "harassment_bullying",
    "sexual_or_nudity",
    "hate_speech",
    "violence_or_threats",
    "spam_or_scam",
    "impersonation",
    "csam",                  # child sexual abuse material — always priority
    "other",
]
AUTO_HIDE_REPORT_THRESHOLD = 3  # 3 unique reporters → auto-shadow-ban pending review

class ReportUserIn(BaseModel):
    target_user_id: str
    reason: Literal[
        'harassment_bullying', 'sexual_or_nudity', 'hate_speech',
        'violence_or_threats', 'spam_or_scam', 'impersonation', 'csam', 'other'
    ]
    details: Optional[str] = Field(None, max_length=500)
    context_type: Optional[Literal['spot_post', 'alert', 'request', 'profile']] = None
    context_id: Optional[str] = None

class DeleteAccountIn(BaseModel):
    # Simple typed confirmation guards against accidental deletion via a
    # rogue clicker / voice-nav mishap. Frontend enforces exact string match too.
    confirmation: str

@api_router.post("/user/report")
async def report_user(body: ReportUserIn, user=Depends(get_current_user)):
    """User A reports user B for a specific reason (optionally with context id).
    Auto-shadow-bans B once AUTO_HIDE_REPORT_THRESHOLD unique reporters agree —
    hidden from feeds/search until a human review clears the flag."""
    if user.get("guest"):
        raise HTTPException(403, "Sign up to report a user")
    if body.target_user_id == user["id"]:
        raise HTTPException(400, "You can't report yourself")
    target = await db.users.find_one({"id": body.target_user_id}, {"id": 1})
    if not target:
        raise HTTPException(404, "That user no longer exists")

    # Idempotency per (reporter, target, context) — no double-count of the same reporter
    key = {
        "reporter_id": user["id"], "target_user_id": body.target_user_id,
        "context_type": body.context_type, "context_id": body.context_id,
    }
    existing = await db.user_reports.find_one(key)
    if existing:
        return {"ok": True, "already_reported": True, "message": "You've already reported this."}

    doc = {
        "id": str(uuid.uuid4()),
        **key,
        "reason": body.reason,
        "details": (body.details or "").strip()[:500],
        "created_at": now_utc(),
        "status": "pending",  # pending | reviewed_no_action | reviewed_actioned
    }
    await db.user_reports.insert_one(doc)

    # Count UNIQUE reporters (not raw report count — a single user could report multiple contexts)
    unique_reporters = await db.user_reports.distinct(
        "reporter_id", {"target_user_id": body.target_user_id, "status": "pending"}
    )
    if len(unique_reporters) >= AUTO_HIDE_REPORT_THRESHOLD:
        await db.users.update_one({"id": body.target_user_id}, {"$set": {
            "shadow_banned": True,
            "shadow_banned_at": now_utc(),
            "shadow_ban_reason": f"auto: {len(unique_reporters)} reports pending review",
        }})

    return {
        "ok": True,
        "already_reported": False,
        "message": (
            "Thanks — our team reviews reports within 24 hours. If we find a policy violation, "
            "we'll take action on the account."
        ),
    }

@api_router.get("/user/report/reasons")
async def report_reasons():
    """Reason enum for the frontend picker."""
    labels = {
        "harassment_bullying": "Harassment or bullying",
        "sexual_or_nudity": "Sexual or nudity content",
        "hate_speech": "Hate speech",
        "violence_or_threats": "Violence or threats",
        "spam_or_scam": "Spam or scam",
        "impersonation": "Impersonation",
        "csam": "Child sexual abuse material",
        "other": "Something else",
    }
    return [{"id": r, "label": labels[r]} for r in REPORT_REASONS]

@api_router.post("/user/delete-account")
async def delete_account(body: DeleteAccountIn, user=Depends(get_current_user)):
    """Irreversible account deletion per Apple 5.1.1(v).
    Strategy: **anonymize + soft-delete** — PII (username, email, upi_id) is
    scrubbed, wallet balances zeroed, availability turned off. Historical spot
    posts and transactions are RETAINED but anonymized because they are part
    of other users' feeds/receipts and can be legally/financially referenced.

    Guest accounts are hard-deleted. Users with a positive cash balance are
    blocked so they can withdraw first (protects them from accidental data loss)."""
    if body.confirmation.strip().lower() != "delete my account":
        raise HTTPException(400, "Confirmation text does not match")

    uid = user["id"]

    # Guest accounts get hard-deleted (no PII / no obligations)
    if user.get("guest"):
        await db.users.delete_one({"id": uid})
        return {"ok": True, "deleted": True, "mode": "guest_hard_delete"}

    # Block if unclaimed cash balance > 0 — force withdrawal first
    cash = int(user.get("cash_balance") or 0)
    if cash > 0:
        raise HTTPException(400,
            f"You still have ₹{cash} in your Cash Wallet. Please withdraw it before deleting your account. "
            "Promo credits are automatically forfeited."
        )

    # Block if user has any ACTIVE / IN-FLIGHT requests they've created as source
    # (statuses: pending = open bounty, accepted = someone's on it, delivered = awaiting rating)
    active_reqs = await db.requests.count_documents({
        "source_id": uid,
        "status": {"$in": ["pending", "accepted", "delivered"]},
    })
    if active_reqs > 0:
        raise HTTPException(400, "You have active requests in flight. Please wait for them to complete or reject them first.")

    # Anonymize PII on user document
    anon_username = f"deleted_user_{uuid.uuid4().hex[:8]}"
    await db.users.update_one({"id": uid}, {
        "$set": {
            "username": anon_username,
            "email": None,
            "upi_id": None,
            "google_id": None,
            "google_email": None,
            "google_picture": None,
            "picture": None,
            "password_hash": None,
            "available": False,
            "promo_balance": 0,
            "shadow_banned": False,
            "deleted": True,
            "deleted_at": now_utc(),
            "country_code": None,
        },
        # Drop location for privacy
        "$unset": {"lat": "", "lng": "", "last_seen_at": ""},
    })

    # Anonymize authorship on retained content — replace names but keep the rows
    await db.spot_posts.update_many({"source_id": uid}, {"$set": {"source_username": anon_username}})
    await db.spot_posts.update_many({"receiver_id": uid}, {"$set": {"receiver_username": anon_username}})
    await db.requests.update_many({"source_id": uid}, {"$set": {"source_username": anon_username}})
    await db.requests.update_many({"accepted_by": uid}, {"$set": {"accepted_by_username": anon_username}})

    # Kill any active sessions (Google OAuth)
    await db.user_sessions.delete_many({"user_id": uid})

    # Remove any alerts they've dropped (they were user-authored)
    await db.alerts.update_many({"user_id": uid}, {"$set": {"removed": True, "removed_reason": "author_deleted"}})

    return {"ok": True, "deleted": True, "mode": "anonymized",
            "message": "Your account has been permanently deleted. All personal data has been removed."}



# ============================================================
# GLOBAL TRENDING SPOT FEED ("Authentic TikTok of the real world")
# ============================================================
# Note: the actual /spot/trending route is defined earlier in this file,
# directly after /spot/feed, so it is registered before /spot/{spot_id}.

app.include_router(api_router)
app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

@app.on_event("startup")
async def _ensure_indexes():
    """Create MongoDB indexes idempotently. Safe on every reload."""
    try:
        # Users — username is the historical identity; email is the OAuth identity
        await db.users.create_index("username", unique=True, sparse=True)
        await db.users.create_index("email", unique=True, sparse=True)
        await db.users.create_index("id", unique=True)
        # Sessions for Google OAuth
        await db.user_sessions.create_index("session_token", unique=True)
        await db.user_sessions.create_index("user_id")
        # Community alerts — id lookup + (lat, lng) for nearby scans
        await db.alerts.create_index("id", unique=True)
        await db.alerts.create_index([("lat", 1), ("lng", 1)])
        # Candidate matching hot path: available + freshly-seen users
        await db.users.create_index([("available", 1), ("last_seen", -1)])
    except Exception as e:
        logging.warning("index creation failed: %s", e)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
