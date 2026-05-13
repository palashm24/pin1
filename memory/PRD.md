# LiveLens - Product Requirements

## Overview
LiveLens is a location-based visual request network where users drop a pin on a map within a 50m radius to request a live photo/video from anonymous nearby users (agents). Source pays credits; receiver earns credits on rated delivery.

## MVP v1 Scope (current build)

### Tech Stack
- **Backend**: FastAPI + MongoDB (Motor async driver)
- **Frontend**: Expo Router with React Native (.tsx)
- **Auth**: Username/password with JWT (bcrypt hash)
- **Maps**: react-native-maps (native only; web shows fallback)
- **Camera**: expo-camera live-only (no gallery)
- **Storage**: SecureStore on native, localStorage on web

### Features
1. **Auth**: signup (gives 100 credits), login, JWT-protected APIs
2. **Profile**: anonymous username, availability toggle, reliability rating, tasks done
3. **Map (Source flow)**: drop pin, 50m circle, choose photo/video, dispatch request
4. **Tiered Matching**: 
   - Round 1: top 3 candidates by rating within 50m
   - Round 2 (after 15s): expand to next 5 random nearby users
5. **Inbox (Receiver flow)**: incoming tasks list with 15s countdown timer
6. **Accept**: atomic MongoDB update prevents race conditions
7. **Camera**: in-app live capture; photo or 10s max video with countdown; LIVELENS watermark
8. **Delivery**: media sent as base64 data URL via /api/requests/deliver
9. **Rating**: 1-5 stars by source after delivery; releases escrowed credits to receiver
10. **Wallet**: balance, transaction history, MOCKED Razorpay top-up (50/200/500 packs)
11. **Economy**: Photo 5→3 credits, Video 10→5 credits. Escrow on send, release on rate.

### Deferred (Future)
- Push notifications (currently uses 5s polling)
- True background geofencing (uses on-foreground location update)
- Real Razorpay integration (currently mocked)
- Phone OTP auth (currently username/password)
- Reliability auto-tier downgrade for <2 star users (data captured, scoring TBD)

## API Endpoints
- POST `/api/auth/signup`, `/api/auth/login`, GET `/api/auth/me`
- POST `/api/user/location`, `/api/user/availability`
- POST `/api/requests/create`, GET `/api/requests/inbox`, `/api/requests/my`, `/api/requests/active`, `/api/requests/{id}`
- POST `/api/requests/accept`, `/api/requests/deliver`, `/api/requests/rate`
- GET `/api/wallet/balance`, `/api/wallet/transactions`, POST `/api/wallet/topup`
