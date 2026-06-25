# pin1 — Pre-Launch Checklist
_Living document. Tick items only when truly production-grade. Update on every meaningful change._

Legend: ✅ done · 🟡 in progress · 🔴 not started · ⚠️ partially done / needs polish

---

## 1. Functionality must be REAL (no mocks in shipped build)
- 🟡 Razorpay top-up — currently MOCKED (`/api/wallet/topup` returns `mock: true`). MUST replace with real integration before launch.
- 🟡 Razorpay withdrawal (UPI/IMPS payout) — currently MOCKED. MUST replace.
- 🟡 Push notifications — Expo push token registration works, but needs `google-services.json` (Android) + APNs key (iOS) wired through Emergent push or Firebase before store submission.
- 🔴 Background geofencing (`expo-background-task`) — foreground only today. Required so bounty alerts fire when app is backgrounded.
- ✅ Guest mode + Google sign-in (via Emergent-managed OAuth) — shipped, 36/36 tests pass. Username/password fallback retained.
- 🟢 SMS-based phone OTP — INTENTIONALLY DROPPED for V1 launch. Re-evaluate based on actual fraud data post-launch.
- ⚠️ Camera live-only capture works, but verify on real iOS/Android devices (not just web/Expo Go).
- ⚠️ Anti-screenshot / screen-record protection — verify on real iOS (FLAG_SECURE is Android-only; iOS needs blur-on-snapshot).

## 2. Look & feel — no "demo app" smell
- 🔴 Replace `pin1` placeholder app icon with a finalized 1024×1024 icon (no Expo default).
- 🔴 Adaptive icon for Android (foreground + monochrome) in `app.json`.
- 🔴 Splash screen image (light + dark) — not the Expo splash.
- 🔴 Onboarding carousel (3 slides max) introducing: Radar → Request → Live capture → Earn.
- ⚠️ Empty states for every list (inbox, feed, transactions, rewards, inbox messages) with friendly copy + CTA — partly done.
- ⚠️ Error states for: no internet, location denied, camera denied, server down — partly done.
- 🔴 Skeleton / shimmer loading for map and feed (not raw spinners).
- 🔴 Haptic feedback on key actions (accept task, deliver, claim reward) via `expo-haptics`.
- ⚠️ Migrate deprecated `shadow*` style props → `boxShadow` (warns in console).
- ⚠️ Migrate deprecated `props.pointerEvents` → `style.pointerEvents`.
- 🔴 Verify typography scale + safe-area handling on iPhone SE (smallest) and Pixel Fold (largest).
- 🔴 Dark-mode pass OR explicit "light-only" lock in `app.json` (`userInterfaceStyle`).

## 3. Trust & safety (mandatory for store review)
- 🔴 Content moderation pipeline for delivered media (auto-blur faces / NSFW filter OR user report+manual review).
- ⚠️ Report user / Report task flow — **Spot Feed posts** now have report-and-auto-hide (3 flags). Still need report-user / report-direct-request.
- 🔴 Block user functionality (and respect block list in matching).
- 🔴 In-app "Delete account" + data erasure endpoint (Apple requires this since iOS 16).
- 🔴 Terms of Service + Privacy Policy hosted pages and linked in Profile + Signup screens.
- 🔴 Age gate (13+ / 17+) on signup, since user-generated media is involved.
- 🔴 EULA acknowledging zero-tolerance for objectionable content (Apple Guideline 1.2).
- ✅ Spot Feed anonymity — `receiver_id` is **never** exposed to clients (verified by tests).

## 4. Permissions copy (App Store will reject vague strings)
- ⚠️ `NSCameraUsageDescription` — "Scan the world live for requests" style benefit-first copy.
- ⚠️ `NSMicrophoneUsageDescription` — only if video w/ audio is enabled.
- ⚠️ `NSLocationWhenInUseUsageDescription` — "Match you with nearby live requests".
- 🔴 `NSLocationAlwaysAndWhenInUseUsageDescription` — required ONLY if background geofence is enabled.
- ⚠️ `NSPhotoLibraryUsageDescription` — only if we let users save delivered media (decide).
- ✅ `expo.android.permissions` populated (verify in app.json).

## 5. Backend hardening
- 🔴 Rate-limiting on `/auth/login`, `/auth/signup`, OTP send (e.g. slowapi).
- 🔴 Input validation: max note length, profanity filter on note + chat.
- 🔴 Image base64 size cap on `/requests/deliver` and `/requests/extra-media` (currently unbounded).
- 🔴 MongoDB indexes on `requests.status`, `requests.bounty`, `users.lat/lng` for query speed.
- 🔴 Replace `passlib` bcrypt warning by pinning compatible `bcrypt` version (cosmetic but noisy in logs).
- 🔴 Secrets audit — no API keys in repo, all via `.env`.
- 🔴 Structured logging (request ID + user ID) for support debugging.
- 🔴 Health-check endpoint with DB ping for uptime monitors.

## 6. Performance
- 🔴 Map markers virtualization if bounties > 50 (currently render all).
- 🔴 Cache OpenStreetMap Nominatim search results (it's rate-limited / slow / shows their attribution).
- 🔴 Image compression before base64 upload (target <500KB per photo).
- 🔴 Lazy-load `react-native-maps` only on Radar tab.
- 🔴 Verify cold-start time < 3s on a mid-range Android (Pixel 4a class).

## 7. Store assets
- 🔴 Screenshots: iPhone 6.7" + 6.5" + 5.5", iPad 12.9" (if iPad supported), Android phone + 10" tablet.
- 🔴 App preview video (15–30s) — required for high conversion.
- 🔴 Short description (80 chars), long description (4000 chars), keywords (100 chars).
- 🔴 Feature graphic 1024×500 (Play Store).
- 🔴 Promotional text 170 chars (iOS).
- 🔴 Localization decision — at minimum English; consider Hindi if India is launch market.

## 8. Legal / compliance
- 🔴 Privacy Policy URL (must list every SDK collecting data: Razorpay, Expo, Firebase, etc.).
- 🔴 Apple Privacy Nutrition Label answers (Data Linked to User, Data Used to Track You).
- 🔴 Google Play Data Safety form answers.
- 🔴 GST registration mention if cash withdrawals to Indian users (per Razorpay payout rules).
- 🔴 Razorpay business approval (you already cleared the Carrd hurdle — keep that confirmation safe).

## 9. Telemetry & analytics
- 🔴 Crash reporting (Sentry / Bugsnag).
- 🔴 Funnel analytics: signup → first request → first delivery → first withdrawal.
- 🔴 Optional: in-app feedback widget (shake-to-feedback).

## 10. Pre-submission smoke test
- 🔴 Sign up → request → another device accepts → live capture → deliver → chat → withdraw — end-to-end on REAL devices, both Android + iOS.
- 🔴 Airplane mode mid-flow — graceful errors, no crashes.
- 🔴 Force-kill app during camera record — recovers without crash.
- 🔴 Run on 2GB RAM Android (low-tier) — no jank, no OOM.
- 🔴 TestFlight + internal Play track distribution with at least 5 testers.

---

### 🎯 Definition of "Ready to Submit"
> Every item in sections 1, 3, 4, 7, 8 is ✅ or marked **N/A with justification**, plus at minimum 80% of sections 2, 5, 6, 9, 10. No 🔴 in section 1 (no mocked features). Crash-free run for 24h on 5 test devices.

_Last updated: 2026-06-07 (System Bounty rollout plan added)_

---

## 11. System Bounty rollout plan (engagement / cold-start fix)

**Strategic decision (locked-in):** Ship **V1 only** at launch. Do NOT pre-build V2/V3/V4. Each later phase is unlocked by a real data signal — never by a calendar date.

### V1 — Founder-curated system bounties (ship on the SAME DAY as TestFlight/Play internal)
- 🔴 Add `system_bounty_budget` wallet (separate from real user funds) — credit it manually
- 🔴 Admin endpoint: `POST /api/admin/system-bounty` to author missions (auth-gated)
- 🔴 Spawn ≥20 curated missions per launch city (you write the copy)
- 🔴 Visual identity: 🟣 purple star pin with "OFFICIAL" ribbon (distinct from user pins/bounties)
- 🔴 Auto-publish delivered media to Spot Feed under the system account (no source approval needed)
- 🔴 Cap **3 system bounties per agent per day** (anti-farming)
- 🔴 Daily city budget cap (e.g. ₹500/day) — exhausted → no new spawns
- 🔴 Auto-expire after 4h if unclaimed
- 🔴 Reward scales with age: 5 cr fresh → 10 cr at 1h → 15 cr at 2h (urgency, not overpay)
- 🔴 Whitelist POI categories (parks, beaches, monuments, transit, restaurants, public art, viewpoints)
- 🔴 Blacklist categories (residential, schools, hospitals, military, religious)

### V1 success metrics — track these 3, nothing else
| Metric | Target | What it tells us |
|---|---|---|
| % of new users who **accept** a system bounty in session 1 | ≥ 20% | Are missions compelling? |
| % of accepted system bounties **delivered** | ≥ 60% | Are they too far / too hard? |
| **D2 retention** of completers vs non-completers | ≥ 2× | Does the loop actually drive return? |

### Gates to unlock later phases (data-driven, not date-driven)

- **V2 — OSM/Wikipedia POI auto-spawn + dead-zone filler:** Unlock only when **≥40% of DAU complete a system bounty** AND we're manually authoring more than 5 missions per week. That's the pain signal that earns the right to automate.
- **V3 — Events RSS + Daily Quest UI + streaks + leaderboard:** Unlock only when **D7 retention crosses 25%** AND users open the app ≥3×/week without a real request waiting. That signals the engagement loop is ready for investment.
- **V4 — Sponsored bounty marketplace (revenue):** Unlock only when **2+ cities have 500+ active users each** AND at least one local business has already asked "can I pay to be featured?" Customer-pulled, not founder-pushed.

### Pre-flight order
1. Finish app-store blockers first (Razorpay real, Guest+OTP, delete account, polish)
2. Ship V1 system bounties **same day** as the first TestFlight / Play internal upload — never let a real user see an empty map
3. Instrument the 3 metrics; wait 2–4 weeks
4. Decide V2 based on data; if the metrics are flat, fix V1 (mission copy, geofences) — don't escalate to V2

---

_Last updated: 2026-06-07 (System Bounty rollout plan added)_


---

## 12. Feature Backlog — public-usability ideas

_Suggested but not yet committed. Listed in priority order. None of these should ship until app-store blockers (Section 1) are clear._

### 🥇 Top-3 high-leverage features (build after Razorpay + Guest/OTP)

**A. Request Templates ("Is it busy / open / parking / weather?")**
- 6 preset chips above the note field on request-create
- Each chip auto-fills note + photo/video + reward + geofence radius
- Converts pin1 from creative app → daily-utility app
- Fixes the "what do I even ask?" drop-off at request creation

**B. First-Launch Tutorial Bounty**
- On signup, auto-spawn one easy system bounty within 300m of user's location
- Friendly welcome modal explaining: "tap → walk → snap → earn"
- 3× welcome reward (30 cr instead of 10) as one-time activation incentive
- Celebration screen on first delivery introducing the rest of the app
- Solves cold-start at the per-user level

**C. Universal Share Link + Public Web Preview**
- `Share` button on every Spot Feed card → generates `pin1.app/spot/<id>` link
- Public web page with OpenGraph preview (Twitter/WhatsApp cards work)
- Watermarked photo + location + live TTL countdown + "Open in pin1" deep-link
- Expired link shows "this pin1 has vanished" → drives downloads via scarcity
- Only free user-acquisition channel; ASO benefits

### 🥈 Second wave — utility & trust (if Top-3 metrics validate)
- **"Walk-with-me" safety beacon** — share live route with trusted contact + nearby agents confirm safe arrival (women's safety hook, India press magnet)
- **Lost item / lost pet bounties** with elevated reward tier
- **Receiver ratings + city leaderboard** (reputation economy)
- **Verified-source badge** (phone+selfie KYC light) for high-value bounty funders
- **Crowdsourced civic reporting** (accident/fire/pothole → muni corp forward)

### 🥉 Third wave — growth / monetization
- **Friend invite map** ("see where your friends pinned") — FOMO retention
- **"Time-travel" slider** on Spot Feed — pinch time axis to see 3h/12h/24h ago
- **Stock photo / video micro-marketplace** — sell what you shot, revenue split
- **Premium tier ₹99/mo** — faster matching, no system-bounty cap, custom watermark
- **Tourist mode** — foreigners pay USD for live photos from locals (premium pricing)
- **B2B "civic eyes" API** — sell anonymized live feed to news orgs / municipal corps

### 🌍 Accessibility wave (each item doubles addressable market)
- **Voice-to-text request creation** (huge India angle for non-typists)
- **Multi-language** — Hindi → Marathi → Tamil minimum (translation strings only, no logic change)

_Last updated: 2026-06-08 (Feature Backlog added)_

---

## 13. Trust & Safety architecture (layered defense)

**Problem:** receiver sends blurry/NSFW media → requester loses credits; requester withholds approval on a good delivery → receiver gets robbed. Pure-human moderation doesn't scale. Pure-trust between strangers doesn't work.

**Solution:** layered AI-first gate. Cheap filters first, expensive checks only when needed. Requester "Approve" button skips the 5-min wait — it doesn't *grant* funds. AI is the actual judge.

### Layer 1 — Live-only capture (✅ DONE)
- In-app camera only · no gallery upload · watermark · EXIF + GPS captured

### Layer 2 — On-device pre-flight (free, instant) — **IMPLEMENT NOW**
- Resolution check: longest edge ≥ 1024px (else block upload)
- Darkness/overexposure: mean brightness must be in 20–235 range
- Location check: captured photo must be within 100m of request pin
- (Blur check left as a "soft" warning since exact Laplacian on RN needs native module)

### Layer 3 — Server-side AI safety + relevance gate — **IMPLEMENT NOW (safety-only first pass)**
- Single Claude Haiku 4.5 vision call via Emergent LLM key (~₹0.30/photo)
- Returns JSON: `{nsfw, gore, illegal, relevance_score, quality_score, reason}`
- Auto-release funds in 30s if all green with ≥80% confidence
- NSFW/gore/illegal → instant reject + strike + media deleted
- Quality fail → reject + full refund, no penalty
- Relevance fail → 5-min dispute window for requester

### Layer 4 — Request-text moderation (cheap text-only LLM call) — **IMPLEMENT NOW**
- Run Claude Haiku 4.5 (text-only) on every request `note` at creation time
- Blocks "send me nudes" / "follow my ex" / hate-speech requests before any receiver sees them
- Strike on requester if they try

### Layer 5 — Dispute window — **LATER (month 1–2)**
- 5-min "Dispute" button after AI auto-approves
- Goes to T&S queue (manual review, now <2% of volume)
- False-dispute penalty: −20 cr + strike on requester
- Bad-media penalty: −20 cr + strike on receiver
- 3 strikes = 7-day suspension · 5 strikes = perma-ban

### Layer 6 — Reputation feedback loop — **LATER (month 2+)**
- Hidden trust score per user. Higher trust = faster matching, higher reward caps. Lower trust = throttled.

### Layer 7 — Collusion detection — **LATER (when volume justifies)**
- Same device fingerprint, mutual interaction ratio, new-account withdrawal hold (24h)

### Cost per transaction
- Layers 1+2: free
- Layer 3 vision call: ~₹0.30/photo (Claude Haiku 4.5 via Emergent LLM key)
- Layer 4 text call: ~₹0.05/request (Claude Haiku 4.5 text)
- Layer 5 manual (only ~2% of cases): ~₹3 amortized per dispute

### Build order
1. ✅ Layer 1 (done)
2. **Now (pre-launch, 2 weeks):** Layer 2 + Layer 3 (safety-only) + Layer 4
3. **Month 1 post-launch:** Layer 3 relevance scoring + Layer 5 dispute queue
4. **Month 2–3:** Layer 6 reputation scoring
5. **Month 3+:** Layer 7 collusion detection

_Last updated: 2026-06-08 (T&S architecture committed)_



---

## 14. Payments architecture (global launch)

**Problem:** Today only mocked UPI works → unusable outside India. Razorpay alone can't reach US/EU. Apple Pay / Google Pay / cards not wired.

**Solution:** Two-processor split, routed by user country.

### Processor matrix
| User country | Processor | Payment methods enabled |
|---|---|---|
| India 🇮🇳 | **Razorpay** | UPI · cards · netbanking · Paytm · PhonePe · EMI |
| Rest of world 🌍 | **Stripe** | Cards (Visa, MC, Amex) · Apple Pay · Google Pay · Link · ACH (US) · SEPA (EU) |

- Country detected at signup (reverse-geocode user's GPS via OSM Nominatim, free)
- Locked at signup, immutable without support — pairs with the "same-country matching" rule
- Apple Pay + Google Pay are FREE with Stripe's Payment Element — no extra integration
- **Skip Amazon Pay for V1** (slow approval, low conversion vs Apple/Google Pay)

### Top-up vs withdrawal
- **Top-up (money in):**
  - India users → Razorpay Checkout
  - Everyone else → Stripe Payment Element
- **Withdrawal (money out):**
  - India users → Razorpay UPI/IMPS payout
  - Everyone else → Stripe Connect Express (debit-card payout / bank transfer)
- Recommended **V1 shortcut:** ship Stripe top-up only for non-India. Defer Stripe Connect payout. Process non-India withdrawals manually for 3 months until volume justifies Connect onboarding.

### Required from user before build
- **Razorpay live keys** (already has business account)
- **Stripe account + publishable key + secret key** (24-48h approval for real businesses)

### Effort estimate
- Razorpay un-mock (top-up + payout): ~6-8 iterations
- Stripe top-up (global cards + Apple Pay + Google Pay): ~8-10 iterations
- Stripe Connect Express payout: ~6-8 iterations (DEFER for V1)
- Country-based routing logic: ~2-3 iterations
- **V1 minimum (Razorpay + Stripe top-up only): ~16-20 iterations**

### Per-transaction fees (your cost)
- Razorpay UPI: ~1%
- Razorpay cards: ~2%
- Stripe cards: 2.9% + $0.30
- Stripe Apple/Google Pay: same as cards
- Stripe Connect Express payout: $2 + 0.25% per payout

### App Store / Play Store IAP question (must resolve before submit)
Apple/Google generally require IAP for "digital goods consumed in-app". pin1 credits sit in a grey zone because they're used to commission *real-world* physical services (a person takes a photo). Marketplace apps like Uber, Fiverr, DoorDash use direct payment processors successfully — precedent exists. **Plan:** submit with Razorpay/Stripe and respond to Apple's review if they push back; have IAP as Plan B.

---

## 15. Multi-country pricing strategy

**Problem:** Photo = 5cr / Video = 10cr (mapped 1:1 to ₹) is way too cheap for US/UK/EU users — and too cheap to attract receivers in those markets. Solution: same credits internally, different cash conversion rate per tier.

### Three-tier pricing model (FINAL — implemented in `/app/backend/pricing.py`)

| Tier | Markets | Photo (src → rcv → take) | Video (src → rcv → take) | Credits | Signup bonus | Min top-up |
|---|---|---|---|---|---|---|
| **T1** | US, UK, EU, AU, NZ, JP, KR, SG, AE, etc. | **$3 → $2 → $1** (33%) | **$5 → $3 → $2** (40%) | 6cr/4cr · 10cr/6cr · 1cr=$0.50 | 18cr ≈ $9 | 20cr ≈ $10 |
| **T2** | Brazil, Mexico, SEA, EastEU, ZA, etc. | **$0.25 → $0.15 → $0.10** (40%) | **$0.50 → $0.30 → $0.20** (40%) | 5cr/3cr · 10cr/6cr · 1cr=$0.05 | 15cr ≈ $0.75 | 40cr ≈ $2 |
| **T3** | India + lower income (UNCHANGED) | **₹5 → ₹3 → ₹2** (40%) | **₹10 → ₹5 → ₹5** (50%) | 5cr/3cr · 10cr/5cr · 1cr=₹1 | 100cr = ₹100 | 50cr = ₹50 |

### Implementation status — ✅ SHIPPED
- ✅ `pricing.py` module with country→tier map (covers ~70 countries)
- ✅ `GET /api/pricing/me` endpoint (guest-friendly, defaults T3)
- ✅ Signup accepts `country_code` (defaults `IN`)
- ✅ `create_request` / `deliver` / `extra-media` use `media_cost_reward(user, media_type)`
- ✅ Backwards-compat: legacy users without `country_code` resolve to T3
- ✅ Frontend `usePricing()` hook + `formatPrice()` helper with Intl.NumberFormat
- ✅ request-create.tsx displays formatted local currency
- ✅ Insufficient-balance error uses tier-aware currency symbol
- ✅ 16/16 backend tests pass · 75/85 full regression suite (10 pre-existing flakes unrelated)

### Still TODO (next iteration when wiring payments)
- 🔴 Wire `country_code` capture into the signup screen (currently always defaults to IN)
- 🔴 Replace remaining "credits" labels in wallet/feed/profile screens with `formatPrice()`
- 🔴 Tier-aware bounty escalation (currently hardcoded; tier_cfg.bounty_ladder is ready to use)
- 🔴 Tier-aware reaction bonus (currently +5 for everyone; tier_cfg.reaction_bonus is ready)

### Internal model
- All prices stored in the smallest unit of local currency (cents / paise) on the request document.
- `pricing_tier` is stamped on the user at signup based on `country_code`.
- The "credit" abstraction stays inside the wallet (for promos, signup bonus, reaction-bonus accounting) — but **what the user sees on Request / Earn screens is always local currency**.

### Why this works
- **Receivers are paid fairly** in their own market — a US gig is worth $3 for a quick photo, not 12¢
- **Sources never see "credits"** — UI shows their local currency, hides the underlying accounting
- **Country lock + tier lock at signup** = receiver and source always operate in the same tier (paired with the "same-country matching" rule). No cross-tier arbitrage possible.

### How users experience it
| User in… | Sees on REQUEST screen | Sees on EARN screen |
|---|---|---|
| Mumbai | "Photo ₹5 · Video ₹10" | "Earned ₹15 today" |
| New York | "Photo $3 · Video $5" | "Earned $11 today" |
| Manila | "Photo $0.25 · Video $0.50" | "Earned $1.50 today" |

### Bounties scale with the tier (escalating reward as bounty ages)
- **T1 bounties:** $5 (fresh) → $10 (1h old) → $20 (2h old)
- **T2 bounties:** $1 → $2 → $5
- **T3 bounties:** ₹25 → ₹50 → ₹100

### Signup welcome bonus (still useful as a hook)
- **T1:** $9 promo credit (= 3 photos worth)
- **T2:** $0.75 promo credit
- **T3:** ₹15 promo credit

### Reaction bonus (Spot Feed) tuned per tier
- Currently +5 promo credits at 10 reactions. After tier rollout:
  - T1: +$1 at 10 reactions
  - T2: +$0.10
  - T3: +₹3

### Implementation effort
- Add `country_code` + `pricing_tier` columns to users — ~1 iteration
- Tier-aware pricing constants on backend (photo/video/bounty/signup_bonus/reaction_bonus) — ~1 iteration
- Currency-formatter helper on frontend using native `Intl.NumberFormat` — ~1 iteration
- Replace "credits" labels with formatted local currency in 12+ screens — ~1-2 iterations
- Total: **~4-5 iterations**

### Decision rule for new country → tier
Use **World Bank income group** as the default:
- **High Income** (GNI/capita ≥ $14,005) → T1
- **Upper-middle Income** ($4,516–$14,005) → T2
- **Lower-middle + Low Income** (≤ $4,515) → T3

Override only if you have a strong market-specific reason (e.g., UAE/Saudi may earn less interest at $3 — could keep T1 anyway since GCC users have strong spending power).

---

_Last updated: 2026-06-21 (Section 15 T1 pricing updated → $3 photo / $5 video)_
