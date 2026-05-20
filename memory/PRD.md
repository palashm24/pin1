# pin1 - Product Requirements

## Overview
**pin1** is a location-based visual request network. Drop a pin (search by name or tap on map), write what you need, and a nearby anonymous "agent" sends you a live photo or 15-second video of that spot.

## v1.2 — Recent updates

### Location search & better UX
- **Name search** powered by OpenStreetMap Nominatim (free) with debounced auto-search as you type
- **Google Maps** as default provider on both Android and iOS (requires API keys in `app.json`)
- **Required note** with quick-tap chips ("Front side", "Back side", "Inside view", "Crowd / queue", "Sign board")
- **Keyboard-safe** request form (KeyboardAvoidingView + tap-to-dismiss)

### Chat & multi-delivery
- Full chat thread after delivery (text + media, WhatsApp-style bubbles)
- Agent can send **extra photos (+3 CR)** or **+ videos (+5 CR)** — source auto-charged 5/10 credits per extra
- **Screen capture + recording blocked** while task screen is open (expo-screen-capture)

### Trust, safety & economy
- **Request validity**: 12 hours
- **Auto-resolve**: if source doesn't rate within 12h of delivery → auto-rate 4★ + release escrow (prevents free-service abuse)
- **Blur detection**: Laplacian variance < 60 → photo auto-rejected before save, agent must retake
- **Reject button**: source can reject wrong/unusable photo once → full refund + 1★ penalty for agent
- **Video duration**: 15 seconds max (was 10)

## API endpoints
- POST `/api/auth/signup`, `/api/auth/login`, GET `/api/auth/me`
- POST `/api/user/location`, `/api/user/availability`
- POST `/api/requests/create`, GET `/api/requests/inbox`, `/api/requests/my`, `/api/requests/active`, `/api/requests/{id}`
- POST `/api/requests/accept`, `/api/requests/deliver` (blur-checked), `/api/requests/rate`, `/api/requests/reject`, `/api/requests/chat`, `/api/requests/extra-media`
- GET `/api/wallet/balance`, `/api/wallet/transactions`, POST `/api/wallet/topup` (MOCKED)

## Setup notes for production builds
1. **Google Maps API key**: replace `YOUR_IOS_GOOGLE_MAPS_API_KEY_HERE` and `YOUR_ANDROID_GOOGLE_MAPS_API_KEY_HERE` in `app.json` with your real keys
2. Without keys, Apple Maps will be used on iOS — pin1's in-app help center explains this to users

## Stack
- Backend: FastAPI + MongoDB + opencv-python-headless (blur scoring) + Motor
- Frontend: Expo Router, react-native-maps (PROVIDER_GOOGLE), expo-camera, expo-screen-capture, expo-location, react-native-reanimated
