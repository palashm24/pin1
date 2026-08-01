# pin1 — Google Play Launch Pack

Support email in all app/legal pages: **pin1@crazylauncher.com** ✅

---

## 1. STORE LISTING (paste into Play Console → Main store listing)

### App name (max 30 chars)
```
pin1 — Nearby Photo Requests
```

### Short description (max 80 chars)
```
Ask anyone nearby to snap a photo or video for you. Real places. Real people.
```

### Full description (max 4000 chars)
```
pin1 turns your neighborhood into a live camera network.

Wondering how long the queue is at that cafe? Want to see if the beach is crowded right now? Need a photo of a store shelf across town? Drop a pin on the map and someone nearby can send you a photo or short video in minutes.

WHY PEOPLE USE pin1
• See real, unfiltered moments from any location on the map
• Ask visual questions and get answers from real people nearby
• Earn credits by fulfilling requests around you
• Discover the Spot Feed — a 24-hour time capsule of your area
• Share local Community Alerts (traffic, events, sightings)

HOW IT WORKS
1. Drop a pin anywhere on the map
2. Write what you want to see
3. Someone nearby snaps a photo or video and sends it to you
4. Rate and share

FEATURES
• Live map of requests and community pins
• Spot Feed — 24-hour visual time capsules from around you
• Community Alerts — quick local text pins with voting
• Daily streaks, badges, and rewards
• Guest browsing — explore before signing up
• Sign in with Google
• Full AI content moderation for safety

SAFETY & PRIVACY
Every photo and video is scanned by our AI moderation before it appears. Users can report inappropriate content or block others. Your exact location is never shared publicly.

WHO IT'S FOR
• Curious neighbors
• Travelers scouting places in real time
• Local businesses checking their competition
• Anyone who loves seeing the world through fresh eyes

Download pin1 and see what's happening around you — right now.
```

### Category
- Application category: **Social**  (alternative: Lifestyle)
- Tags (up to 5): Social Networking, Local, Photo & Video, Community, Maps

### Contact details
- Email: `pin1@crazylauncher.com`
- Website (optional): leave blank or use your domain
- Privacy Policy URL: `https://<your-production-domain>/api/legal/privacy`  ← replace `<your-production-domain>` after publish

### Graphics required
| Asset | Size | Status |
|---|---|---|
| App icon | 512×512 PNG | ✅ Already in `/app/frontend/assets/images/` |
| Feature graphic | 1024×500 PNG | ❌ Design in Canva/Figma |
| Phone screenshots | 1080×1920 (min 2, max 8) | ⚠️ Need to recapture (see note below) |
| 7-inch tablet | optional | Skip |
| 10-inch tablet | optional | Skip |

---

## 2. DATA SAFETY (Play Console → App content → Data safety)

### Does your app collect or share any user data? **YES**

### Is all user data encrypted in transit? **YES** (HTTPS)

### Do you provide a way for users to request that their data be deleted? **YES** (in-app account deletion — Profile → Delete Account)

### Data collected

| Data type | Collected | Shared | Purpose | Required |
|---|---|---|---|---|
| **Email address** | Yes | No | Account management, App functionality | Yes |
| **Name** | Yes | No | Account management | No |
| **User ID** | Yes | No | Account management, Analytics | Yes |
| **Approximate location** | Yes | No | App functionality (nearby matching) | Yes |
| **Precise location** | Yes | No | App functionality (map, geofence) | Optional (only when user opts in) |
| **Photos** | Yes | No | App functionality (user-generated visual answers) | Optional |
| **Videos** | Yes | No | App functionality (user-generated visual answers) | Optional |
| **User-generated content (text)** | Yes | No | App functionality (captions, alerts) | Optional |
| **App interactions** | Yes | No | Analytics | No |
| **Crash logs** | Yes | No | App performance | No |

**Nothing is shared with third parties.**
**No financial info collected in launch build** (payments hidden).

### Security practices
- Data is encrypted in transit: **YES**
- User can request data deletion: **YES**
- Follows Play Families Policy: N/A (not targeting children)
- Committed to Play's Data Safety Section: **YES**

---

## 3. CONTENT RATING (Play Console → App content → Content ratings)

Answer these in the IARC questionnaire:

| Question | Answer |
|---|---|
| Does the app contain violence? | No |
| Sexual content? | No |
| Profanity? | No (moderated by AI) |
| Controlled substances? | No |
| Gambling? | No |
| User-generated content? | **YES** — photos, videos, text |
| Users can interact (chat/share)? | **YES** |
| Shares user's location with other users? | **YES** — approximate location for map pins |
| Digital purchases? | **No** (payments hidden in launch build) |

**Expected rating:** PEGI 12 / ESRB Teen / IARC 3+ (with UGC warning)

---

## 4. TARGET AUDIENCE & CONTENT

- Target age group: **13+**  (matches UGC + location safety norms)
- Appeal to children: **No**

---

## 5. APP ACCESS

- All functionality available without special access: **NO** — some features require sign-in
- Provide test credentials for review:
  - Email: `[create a test account and paste here]`
  - Password: `[paste here]`
  - Or note: "Guest mode available on first screen"

---

## 6. ADS
- Does your app contain ads? **NO**

---

## 7. PERMISSIONS EXPLANATION (for reviewer notes if asked)

| Permission | Reason |
|---|---|
| Location (foreground) | Show map, match nearby requests |
| Location (background) | Geofence notifications when near active requests |
| Camera | Fulfill photo/video requests |
| Photos/Media | Attach existing media to requests |
| Notifications | Alert user of new nearby requests |
| Internet | Core app functionality |

---

## 8. FINAL BLOCKERS BEFORE HITTING SUBMIT

- [ ] Sign in Play Console → **Create app → pin1**
- [ ] Paste store listing text above
- [ ] Upload **512×512 app icon** (already in codebase)
- [ ] Design & upload **1024×500 feature graphic** (Canva template: "Google Play Feature Graphic")
- [ ] Upload **min 2 phone screenshots** (1080×1920)  ← see screenshot note
- [ ] Fill Data Safety (use section 2 above)
- [ ] Complete Content Rating questionnaire (use section 3 above)
- [ ] Target audience → 13+
- [ ] App access → provide test credentials
- [ ] Ads → No
- [ ] Privacy Policy URL → wait until app is published then paste `https://<domain>/api/legal/privacy`
- [ ] Generate signed **AAB** using Emergent **Publish** button (top-right of workspace)
- [ ] Upload AAB to Play Console → Production → Create release
- [ ] Submit for review

---

## ⚠️ SCREENSHOT NOTE

The 6 raw screenshots captured earlier were stored in `/tmp/` which was cleared by the container. They no longer exist.

**Two paths forward:**
- **A) Recapture (uses credits):** I re-run the screenshot tool to grab 6 fresh images.
- **B) You capture on device (free):** Install a dev build on your phone and screenshot the real app. This actually gives better quality since store screenshots look best from real devices at the required 1080×1920.

Either way, plan on adding text overlays / device frames in Canva or Screenshots.pro for a polished store listing.
