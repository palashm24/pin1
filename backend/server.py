from fastapi import FastAPI, APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import math
import random
import uuid
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Literal
from datetime import datetime, timezone, timedelta
from passlib.context import CryptContext
from jose import jwt, JWTError

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

SECRET_KEY = os.environ.get('JWT_SECRET', 'livelens-secret-key-change-me')
ALGORITHM = 'HS256'
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer = HTTPBearer(auto_error=False)

app = FastAPI()
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ---------- Helpers ----------
def now_utc():
    return datetime.now(timezone.utc).isoformat()

def hash_password(pw: str) -> str:
    return pwd_context.hash(pw)

def verify_password(pw: str, hashed: str) -> bool:
    return pwd_context.verify(pw, hashed)

def create_token(user_id: str) -> str:
    payload = {"sub": user_id, "exp": datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)}
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)

async def get_current_user(creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    if not creds:
        raise HTTPException(401, "Not authenticated")
    try:
        payload = jwt.decode(creds.credentials, SECRET_KEY, algorithms=[ALGORITHM])
        uid = payload.get("sub")
    except JWTError:
        raise HTTPException(401, "Invalid token")
    user = await db.users.find_one({"id": uid}, {"_id": 0, "hashed_password": 0})
    if not user:
        raise HTTPException(401, "User not found")
    return user

def haversine_m(lat1, lon1, lat2, lon2):
    R = 6371000
    p1 = math.radians(lat1); p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1); dl = math.radians(lon2 - lon1)
    a = math.sin(dp/2)**2 + math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2 * R * math.asin(math.sqrt(a))

# ---------- Models ----------
class SignupIn(BaseModel):
    username: str = Field(..., min_length=3, max_length=24)
    password: str = Field(..., min_length=6)

class LoginIn(BaseModel):
    username: str
    password: str

class LocationIn(BaseModel):
    lat: float
    lng: float

class AvailabilityIn(BaseModel):
    available: bool

class RequestCreateIn(BaseModel):
    lat: float
    lng: float
    media_type: Literal['photo', 'video']
    note: Optional[str] = ""

class AcceptIn(BaseModel):
    request_id: str

class DeliverIn(BaseModel):
    request_id: str
    media_base64: str  # data url with watermark applied

class RateIn(BaseModel):
    request_id: str
    stars: int = Field(..., ge=1, le=5)

class TopUpIn(BaseModel):
    package: Literal['50', '200', '500']

# ---------- AUTH ----------
@api_router.post("/auth/signup")
async def signup(body: SignupIn):
    existing = await db.users.find_one({"username": body.username})
    if existing:
        raise HTTPException(400, "Username already taken")
    uid = str(uuid.uuid4())
    user = {
        "id": uid,
        "username": body.username,
        "hashed_password": hash_password(body.password),
        "credits": 100,
        "available": True,
        "lat": None,
        "lng": None,
        "rating_avg": 5.0,
        "rating_count": 0,
        "tasks_done": 0,
        "created_at": now_utc(),
    }
    await db.users.insert_one(user)
    await db.transactions.insert_one({
        "id": str(uuid.uuid4()),
        "user_id": uid,
        "type": "signup_bonus",
        "amount": 100,
        "created_at": now_utc()
    })
    token = create_token(uid)
    return {"token": token, "user": {k: v for k, v in user.items() if k not in ("hashed_password", "_id")}}

@api_router.post("/auth/login")
async def login(body: LoginIn):
    user = await db.users.find_one({"username": body.username})
    if not user or not verify_password(body.password, user["hashed_password"]):
        raise HTTPException(401, "Invalid username or password")
    token = create_token(user["id"])
    user.pop("_id", None); user.pop("hashed_password", None)
    return {"token": token, "user": user}

@api_router.get("/auth/me")
async def me(user=Depends(get_current_user)):
    return user

# ---------- USER ----------
@api_router.post("/user/location")
async def update_location(body: LocationIn, user=Depends(get_current_user)):
    await db.users.update_one({"id": user["id"]}, {"$set": {"lat": body.lat, "lng": body.lng, "last_seen": now_utc()}})
    return {"ok": True}

@api_router.post("/user/availability")
async def update_availability(body: AvailabilityIn, user=Depends(get_current_user)):
    await db.users.update_one({"id": user["id"]}, {"$set": {"available": body.available}})
    return {"ok": True, "available": body.available}

# ---------- REQUESTS ----------
@api_router.post("/requests/create")
async def create_request(body: RequestCreateIn, user=Depends(get_current_user)):
    cost = 5 if body.media_type == 'photo' else 10
    reward = 3 if body.media_type == 'photo' else 5
    full = await db.users.find_one({"id": user["id"]})
    if full["credits"] < cost:
        raise HTTPException(400, f"Insufficient credits. Need {cost}.")

    # Find candidates within 50m
    candidates_cursor = db.users.find({
        "id": {"$ne": user["id"]},
        "available": True,
        "lat": {"$ne": None}
    }, {"_id": 0, "hashed_password": 0})
    candidates = await candidates_cursor.to_list(500)
    nearby = []
    for c in candidates:
        d = haversine_m(body.lat, body.lng, c["lat"], c["lng"])
        if d <= 50:
            nearby.append({"id": c["id"], "rating_avg": c.get("rating_avg", 5.0), "distance": d})
    # Round 1: top 3 by rating
    nearby.sort(key=lambda x: (-x["rating_avg"], x["distance"]))
    tier1 = [n["id"] for n in nearby[:3]]
    tier2 = [n["id"] for n in nearby[3:8]]

    rid = str(uuid.uuid4())
    req = {
        "id": rid,
        "source_id": user["id"],
        "source_username": user["username"],
        "lat": body.lat,
        "lng": body.lng,
        "media_type": body.media_type,
        "note": body.note,
        "cost": cost,
        "reward": reward,
        "status": "pending",  # pending -> accepted -> delivered -> rated/expired
        "candidates_tier1": tier1,
        "candidates_tier2": tier2,
        "tier": 1,
        "accepted_by": None,
        "accepted_by_username": None,
        "media_base64": None,
        "rating": None,
        "created_at": now_utc(),
        "expires_at": (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
    }
    await db.requests.insert_one(req)
    # Escrow: deduct credits
    await db.users.update_one({"id": user["id"]}, {"$inc": {"credits": -cost}})
    await db.transactions.insert_one({
        "id": str(uuid.uuid4()), "user_id": user["id"], "type": "request_escrow",
        "amount": -cost, "request_id": rid, "created_at": now_utc()
    })
    req.pop("_id", None)
    return req

@api_router.get("/requests/inbox")
async def inbox(user=Depends(get_current_user)):
    """Get pending requests where current user is a candidate"""
    cursor = db.requests.find({
        "status": "pending",
        "$or": [
            {"candidates_tier1": user["id"]},
            {"candidates_tier2": user["id"]}
        ]
    }, {"_id": 0}).sort("created_at", -1)
    items = await cursor.to_list(50)
    # Filter expired
    now = datetime.now(timezone.utc)
    valid = []
    for r in items:
        created = datetime.fromisoformat(r["created_at"])
        age = (now - created).total_seconds()
        # tier1 only sees if age < 15s, after that tier2 sees too
        if user["id"] in r["candidates_tier1"]:
            valid.append(r)
        elif age > 15 and user["id"] in r["candidates_tier2"]:
            valid.append(r)
    return valid

@api_router.get("/requests/my")
async def my_requests(user=Depends(get_current_user)):
    """Requests I created as source"""
    cursor = db.requests.find({"source_id": user["id"]}, {"_id": 0}).sort("created_at", -1).limit(50)
    return await cursor.to_list(50)

@api_router.get("/requests/active")
async def active_requests(user=Depends(get_current_user)):
    """Requests I accepted as receiver"""
    cursor = db.requests.find({"accepted_by": user["id"]}, {"_id": 0}).sort("created_at", -1).limit(50)
    return await cursor.to_list(50)

@api_router.get("/requests/{rid}")
async def get_request(rid: str, user=Depends(get_current_user)):
    r = await db.requests.find_one({"id": rid}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Not found")
    return r

@api_router.post("/requests/accept")
async def accept(body: AcceptIn, user=Depends(get_current_user)):
    # Atomic update prevents race conditions
    res = await db.requests.update_one(
        {"id": body.request_id, "status": "pending", "accepted_by": None},
        {"$set": {
            "status": "accepted",
            "accepted_by": user["id"],
            "accepted_by_username": user["username"],
            "accepted_at": now_utc()
        }}
    )
    if res.modified_count == 0:
        raise HTTPException(409, "Already taken or unavailable")
    r = await db.requests.find_one({"id": body.request_id}, {"_id": 0})
    return r

@api_router.post("/requests/deliver")
async def deliver(body: DeliverIn, user=Depends(get_current_user)):
    r = await db.requests.find_one({"id": body.request_id})
    if not r:
        raise HTTPException(404, "Not found")
    if r["accepted_by"] != user["id"]:
        raise HTTPException(403, "Not your task")
    if r["status"] != "accepted":
        raise HTTPException(400, "Invalid state")
    await db.requests.update_one(
        {"id": body.request_id},
        {"$set": {"status": "delivered", "media_base64": body.media_base64, "delivered_at": now_utc()}}
    )
    return {"ok": True}

@api_router.post("/requests/rate")
async def rate(body: RateIn, user=Depends(get_current_user)):
    r = await db.requests.find_one({"id": body.request_id})
    if not r:
        raise HTTPException(404, "Not found")
    if r["source_id"] != user["id"]:
        raise HTTPException(403, "Only source can rate")
    if r["status"] != "delivered":
        raise HTTPException(400, "Not delivered yet")

    # Release escrow to receiver
    receiver_id = r["accepted_by"]
    reward = r["reward"]
    await db.users.update_one({"id": receiver_id}, {"$inc": {"credits": reward, "tasks_done": 1}})
    await db.transactions.insert_one({
        "id": str(uuid.uuid4()), "user_id": receiver_id, "type": "task_reward",
        "amount": reward, "request_id": body.request_id, "created_at": now_utc()
    })
    # Update receiver rating
    receiver = await db.users.find_one({"id": receiver_id})
    old_avg = receiver.get("rating_avg", 5.0)
    old_count = receiver.get("rating_count", 0)
    new_count = old_count + 1
    new_avg = (old_avg * old_count + body.stars) / new_count
    await db.users.update_one({"id": receiver_id}, {"$set": {"rating_avg": new_avg, "rating_count": new_count}})

    await db.requests.update_one(
        {"id": body.request_id},
        {"$set": {"status": "rated", "rating": body.stars}}
    )
    return {"ok": True, "new_rating_avg": new_avg}

# ---------- WALLET ----------
@api_router.get("/wallet/balance")
async def balance(user=Depends(get_current_user)):
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "credits": 1})
    return {"credits": full["credits"]}

@api_router.get("/wallet/transactions")
async def transactions(user=Depends(get_current_user)):
    cursor = db.transactions.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).limit(100)
    return await cursor.to_list(100)

@api_router.post("/wallet/topup")
async def topup(body: TopUpIn, user=Depends(get_current_user)):
    # MOCKED Razorpay
    amount = int(body.package)
    await db.users.update_one({"id": user["id"]}, {"$inc": {"credits": amount}})
    await db.transactions.insert_one({
        "id": str(uuid.uuid4()), "user_id": user["id"], "type": "topup_mock",
        "amount": amount, "created_at": now_utc()
    })
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "credits": 1})
    return {"ok": True, "credits": full["credits"], "mock": True}

@api_router.get("/")
async def root():
    return {"app": "LiveLens", "status": "live"}

app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
