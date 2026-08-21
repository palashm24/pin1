# pin1 - Product Requirements

## Overview
**pin1** is a location-based visual request network. Drop a pin (search by name or tap on map), write what you need, and a nearby anonymous "agent" sends you a live photo or 15-second video of that spot in real time.

## v1.3 — Economic Guardrails & Anti-Bottleneck

### 1. Dual Wallet (Anti-Freeloader)
- `promo_balance` — free credits from signup, referral, rewards. **Cannot be withdrawn**, only re-spent inside app.
- `cash_balance` — real money from Razorpay top-ups. **Withdrawable** to UPI/bank.
- When source pays from `promo`, receiver earns into `promo`. Promo cannot escape the closed loop.
- When source pays from `cash` (₹), receiver earns into `cash` and can withdraw via UPI/IMPS.
- Request creation supports `funding: 'auto' | 'promo' | 'cash'`. Auto = promo first, then fallback to cash.

### 2. Multi-Claim & Instant Payouts (Anti-Receiver-Disappointment)
- Default search radius is now **100m** (was 50m).
- Agents can hold up to **3 active accepted tasks simultaneously** to stack earnings (MAX_SIMULTANEOUS_TASKS=3).
- `find_candidates()` excludes agents already at the 3-task cap so workload is distributed.
- New **MOCKED instant Razorpay UPI/IMPS payout**: `POST /api/wallet/withdraw`
  - Minimum: ₹50
  - Requires `upi_id` set via `POST /api/wallet/bank`
  - Cash-only; promo balance cannot be withdrawn
  - Returns mock `payout_id` (`po_mock_xxx`) and logs to `payouts` collection.

### 3. Fallback Logic (Anti-Starving-Market)
- `POST /api/requests/create` returns `candidates_count`. If 0, the frontend shows a popup with 2 options:
  - **Expand to 500m** → `POST /api/requests/expand` re-runs `find_candidates` with `EXPANDED_RADIUS_M = 500` and updates tier1/tier2.
  - **Drop a Bounty (2h)** → `POST /api/requests/bounty` converts the request into a persistent map bounty (`bounty=true`, `bounty_expires_at = now + 2h`). `GET /api/requests/inbox` includes active bounties within 100m of the receiver's location, so the first nearby agent who walks in gets it.

## Other features (carried from v1.2)
- Google Maps default (PROVIDER_GOOGLE on both iOS + Android, key placeholders in app.json)
- Debounced location search (Nominatim, 400ms)
- Live-only camera with watermark; 15-second video cap; blur detection (Laplacian < 60 rejects)
- Anonymous chat after delivery with screen-capture blocking (expo-screen-capture)
- 12-hour request validity + 12-hour auto-resolve to 4★ (anti-freeloader on chat side)
- Reject delivery (1-shot, refunds escrow, 1★ penalty)
- Full profile system: Rewards, Inbox, Help Center, Community Guidelines, Contact, About, Security, Notifications, Partner Code, Language, Logout, Delete Account
- Tiered dispatch (top-3 by rating → tier-2 after 15s)

## API endpoints

### Auth
- POST `/api/auth/signup`, `/api/auth/login`, GET `/api/auth/me`

### User
- POST `/api/user/location`, `/api/user/availability`

### Requests
- POST `/api/requests/create` { lat, lng, media_type, note, funding, radius_m }
- POST `/api/requests/expand` — fallback widen to 500m
- POST `/api/requests/bounty` — convert to 2h bounty
- GET `/api/requests/inbox` — tier-1/2 candidates + nearby bounties
- GET `/api/requests/my`, `/api/requests/active`, `/api/requests/{id}`
- POST `/api/requests/accept`, `/api/requests/deliver` (blur-checked), `/api/requests/rate`, `/api/requests/reject`
- POST `/api/requests/chat`, `/api/requests/extra-media`

### Wallet
- GET `/api/wallet/balance` { promo_balance, cash_balance, upi_id }
- GET `/api/wallet/transactions` (includes `balance_type: 'promo'|'cash'`)
- POST `/api/wallet/topup` { package } → cash_balance only (MOCKED)
- POST `/api/wallet/bank` { upi_id }
- POST `/api/wallet/withdraw` { amount } → MOCKED Razorpay payout, min ₹50

## DB schema additions
- **users**: `promo_balance`, `cash_balance`, `upi_id` (replaces `credits`)
- **requests**: `funding_source: 'promo'|'cash'`, `radius_m`, `bounty`, `bounty_expires_at`, `expanded_at`, `messages[]`, `blur_score`, `rejected`, `reject_reason`
- **transactions**: `balance_type: 'promo'|'cash'`
- **payouts**: new collection { id, user_id, amount, upi_id, status, created_at }

## Stack
- Backend: FastAPI, Motor (MongoDB), opencv-python-headless, passlib(bcrypt), python-jose
- Frontend: Expo Router, react-native-maps (PROVIDER_GOOGLE), expo-camera, expo-screen-capture, expo-location, react-native-reanimated

## Sign in with Apple (June 2026)
- Added `POST /api/auth/apple`: verifies Apple identityToken via Apple JWKS (PyJWT RS256, audiences from APPLE_AUDIENCES env = com.pin1.app + host.exp.Exponent), upserts user by apple_id (links by email), issues 7-day session in user_sessions.
- Frontend: expo-apple-authentication installed; native Apple button on login screen (iOS only, gated by isAvailableAsync); signInWithApple in src/auth.tsx; app.json ios.usesAppleSignIn=true.
- Name/email captured on FIRST Apple sign-in only, never overwritten with nulls.
- NOTE: full button flow requires a real iPhone build (TestFlight) — cannot be tested in preview/Expo Go web.
