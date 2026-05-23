# Fanoni Scribe — Mobile App Plan + UI/UX Guide

> Strategy, week-by-week build plan, and UI/UX patterns for shipping
> Fanoni Scribe as a real iOS + Android app on TestFlight + Play Internal
> with the same React codebase that runs scribe.fanoni.ai today.

---

## Decision: Capacitor

**For an enterprise clinical-scribe app, Capacitor wins.** Native (Swift +
Kotlin) and React Native are both reasonable, but each costs 6–16x more
engineering time for benefits that don't matter to a forms-and-recording
clinical workflow.

### Why Capacitor for this product
| Requirement | Capacitor verdict |
|---|---|
| Reuse the existing React PWA | ✅ 100% — same `dist/` bundle |
| Native microphone API (background recording, audio-session interruption handling) | ✅ Via `@capacitor-community/voice-recorder` or 80-line custom plugin |
| Background audio for 20-min visits with screen-locked | ✅ iOS `UIBackgroundModes: audio` capability |
| Face ID / Touch ID / Android biometric login | ✅ `@capacitor-community/biometric-auth` |
| Push notifications (draft ready, co-sign requested) | ✅ `@capacitor/push-notifications` + APNs/FCM |
| Apple HealthKit + Google Fit demographic import | ✅ Plugin available; thinner than native but covers 90% of cases |
| App Store + Play Store presence | ✅ Yes |
| HIPAA-compatible | ✅ Same compliance surface as the web app — single audit |
| Single bug fix → web + iOS + Android | ✅ One PR, three platforms |
| Time to first installable build | **~1 week** vs. React Native (~8 weeks) vs. native (~16 weeks) |

### Where Capacitor would NOT fit (and how to mitigate)
| Concern | Mitigation |
|---|---|
| On-device streaming Whisper for live transcript (lower latency than the current Web Speech preview) | Write a small native plugin that runs `whisper-cpp` and streams events back. ~3 days extra work. Not blocking v1. |
| 120fps animations on ProMotion iPads | We don't have any. SOAP-editing UI is fine at 60fps. |
| Camera-intensive features (OCR insurance card scan) | Capacitor's `@capacitor/camera` is fine for stills + later OCR via Vision API. |

### Enterprise references using Capacitor in production
- **Siemens Healthineers** — hospital-bedside tablets
- **Burger King**, **Southwest Airlines**, **JustWatch**, **Sworkit** — millions of MAU each
- **Norwegian Cruise Line** — onboard guest app

---

## Week-by-week build plan

### Week 1 — Scaffold + native recorder (one PR)
| Day | Deliverable |
|---|---|
| 1 | `npm install @capacitor/core @capacitor/ios @capacitor/android` · `npx cap init` → `capacitor.config.ts` at repo root, `webDir: 'dist'` |
| 1 | `npx cap add ios` → `ios/App/App.xcworkspace` · `npx cap add android` → `android/` Gradle project |
| 2–3 | Custom mic recorder plugin (Swift + Kotlin, ~80 lines each) replacing `src/lib/recorder.ts` when `Capacitor.isNativePlatform()` is true. MediaRecorder remains the fallback for web. |
| 3 | `Info.plist` capability: `UIBackgroundModes → audio` for screen-locked recording |
| 4 | `npm run ios` (Xcode simulator) + `npm run android` (Android emulator) both boot the existing React app inside a WKWebView/WebView |
| 4 | Path-gated CI: new `ios-build` + `android-build` jobs in `ci.yml`, only run when `ios/**`, `android/**`, or `capacitor.config.ts` changes |
| 5 | Smoke test: record 30s of audio in each simulator + verify Opus blob uploads to `/api/visits/:id/audio` |

**Deliverable**: `npm run ios` / `npm run android` work for any developer with Xcode + Android Studio installed. PR is mergeable.

### Week 2 — Distribution pipeline (separate PR)
| Day | Deliverable |
|---|---|
| 1 | App icons via `@capacitor/assets` — 1024 master → iOS sizes + Android adaptive |
| 1 | Splash screens (light + dark) |
| 2 | App Store Connect app record · Apple App Privacy questionnaire (Health → Audio Data → "Linked to user, used for app functionality") · HIPAA encryption disclosure form |
| 2 | Google Play Console app record · Data Safety form (matching categories) |
| 3 | Distribution cert + provisioning profile (Apple) · Upload keystore (Google) |
| 4 | First TestFlight build → invite 5–10 clinicians from the pilot list |
| 4 | First Play Internal Testing track build → same audience |
| 5 | Document the cert-rotation + keystore-backup procedure in `CLAUDE.md` (one missed cert renewal kills future deploys) |

**Deliverable**: A working app on TestFlight + Play Internal Testing that your pilot clinicians can install on their personal devices via invite link.

### Week 3 — Pilot polish (PRs land as feedback arrives)
| Item | Plugin |
|---|---|
| Biometric login (Face ID / Touch ID / fingerprint) | `@capacitor-community/biometric-auth` |
| Push notifications (draft ready, co-sign requested) | `@capacitor/push-notifications` + APNs/FCM setup |
| Native crash reporting | Sentry mobile SDK |
| Background sync queue (recordings buffered while offline) | `@capacitor/network` + custom queue |
| HealthKit (iOS) / Google Fit demographic auto-fill on new patient | `@capacitor-community/health` (or thin native plugin) |

**Deliverable**: After 1–2 weeks of pilot use, the app feels native enough that a clinician forgets it's a webview.

---

## UI/UX principles for mobile

The mobile build is the same React code, but mobile contexts have
constraints that web doesn't. Follow these.

### 1. Recording is the primary surface
On mobile, the visit-recording flow dominates the app. Everything else
(worklist, history, patient detail) supports it.

- **Floating "Record" button on every screen** — like the Lyft "Request a ride" button. Always one tap from any context.
- **Large hit targets** — minimum 44pt (iOS HIG) / 48dp (Material) for any interactive element, especially during a visit when the provider is talking.
- **Voice-controlled actions later (v2)** — "Hey Scribe, end visit." Out of scope for v1.

### 2. Survive screen-lock + interruptions
A 20-minute visit will be interrupted:
- Phone call comes in → audio session needs to handle the interruption + resume
- Provider locks the screen to look at the patient → recording must continue
- App backgrounded to look up a med → still recording

This is what the native recorder plugin buys us over MediaRecorder.

### 3. Audio-first, screen-secondary
The provider is looking at the patient, not the screen. Visual feedback
during recording should be **glanceable** — a single waveform + timer +
"recording" indicator. Avoid menus, modals, or anything requiring
focused reading during the visit.

### 4. Text size + accessibility
- Respect iOS Dynamic Type and Android font scale settings — set `viewport-fit=cover` + use `clamp()` units in CSS for body text
- VoiceOver / TalkBack labels on every interactive element
- Color-blind-safe palette (we already use the same one as web)
- Tap to highlight = visible focus ring (already there)

### 5. Network awareness
Clinics have terrible WiFi. Build assuming intermittent connectivity:
- Pre-visit briefing + patient context → cache locally (`@capacitor/preferences`)
- Audio upload → resumable + retry-with-backoff
- Show a clear "offline — queued" badge instead of a silent failure
- The signed SOAP note must NEVER fail to save because the network blipped

### 6. Privacy on the lock screen
- App icon: minimalist, no patient info
- iOS notification preview: never show patient name in the preview (`apns-push-type: background` or use the `apns-priority: 5` + redacted preview pattern)
- Background blur the app preview when the app is backgrounded (App Switcher should NOT show the patient screen)

---

## Native vs Web feature-parity matrix

| Feature | Web (PWA) | iOS Capacitor | Android Capacitor |
|---|---|---|---|
| Login (email/password) | ✅ | ✅ | ✅ |
| Login (biometric) | ❌ | ✅ Week 3 | ✅ Week 3 |
| Patient list + detail | ✅ | ✅ | ✅ |
| Visit setup (multi-party) | ✅ | ✅ | ✅ |
| Consent signature pad | ✅ touch | ✅ touch + Apple Pencil | ✅ touch + S-Pen |
| Audio recording (foreground) | ✅ MediaRecorder | ✅ native | ✅ native |
| Audio recording (screen-locked) | ❌ | ✅ Week 1 | ✅ Week 1 |
| Audio recording survives phone calls | ⚠️ partial | ✅ Week 1 | ✅ Week 1 |
| Live preview (Web Speech API) | ✅ | ⚠️ degraded (no Web Speech in WKWebView) — disable on native, use server-side preview later | ✅ Chrome WebView supports |
| SOAP draft + sign | ✅ | ✅ | ✅ |
| Push notification (draft ready) | ❌ Apple blocks PWA push | ✅ Week 3 | ✅ Week 3 |
| Offline queue (recordings) | ⚠️ partial via SW | ✅ Week 3 | ✅ Week 3 |
| HealthKit / Google Fit import | ❌ | ✅ Week 3 | ✅ Week 3 |
| Background blur App Switcher preview | ❌ | ✅ Week 2 | ✅ Week 2 |

---

## HIPAA + App Store compliance

### Apple App Store
- **App Privacy questionnaire** — "Health & Fitness" → declare:
  - Audio Data (used for app functionality, linked to user)
  - Health & Fitness data (if HealthKit later)
  - Identifiers (user account)
- **Encryption export compliance** — Yes (TLS + AES-256 at rest). Submit a one-time SAQ.
- **Category**: Medical (subject to extra scrutiny; ~5 day review average)
- **Permissions strings** (`Info.plist`):
  - `NSMicrophoneUsageDescription` — "Fanoni Scribe records visit audio to help your provider write your medical note."
  - `NSFaceIDUsageDescription` — "Use Face ID to sign in to Fanoni Scribe."
- **NEVER** ship "Health" category without a BAA — Apple won't enforce HIPAA but a violation gets the app pulled instantly if a complaint hits.

### Google Play Store
- **Data Safety form** mirrors Apple — declare audio + identifiers
- **Sensitive permissions disclosure** — `RECORD_AUDIO` is sensitive; document the use case in the store listing prominently
- **Target API 35+** (Android 15) by 2026; Capacitor 7 handles this
- **Family Policy** doesn't apply (we're a clinician tool, not consumer)

### HIPAA-specific
- Per-device BAA isn't a thing. The tenant BAA with Google Cloud (BAA-eligible Vertex AI + Healthcare API) is the controlling document.
- The mobile app inherits the web app's BAA scope because the data path is the same: device → `scribe.fanoni.ai` → Cloud SQL + GCS + Vertex AI.
- **Audit log must continue to fire from the mobile app** — every visit-related action gets the same `writeAudit()` call. Mobile != audit-exempt.

---

## Distribution strategy

### Phase A — Internal pilot (Weeks 2–4)
- **TestFlight Internal Testing**: up to 100 of your team can install instantly via App Store Connect invite. No App Review.
- **Play Internal Testing**: same. Up to 100 testers. No store review.
- **Recruit**: 5–10 clinicians who agreed to be pilot users. Onboard them with a 30-min Zoom + a printed quick-start.
- **Feedback channel**: dedicated Slack / Linear project. Use Sentry mobile SDK for automated crash reports.

### Phase B — TestFlight External / Play Closed Testing (Weeks 4–8)
- Once internal feedback has stabilized, expand to TestFlight External Testing (up to 10K testers, requires light Apple review ~24h) and Play Closed Testing.
- This is where you onboard the first 1–2 full clinics.

### Phase C — Public stores (Week 8+)
- Submit to App Store + Play Store for full public release.
- **Apple review**: average 24–48h. Health apps can bounce 1–2x — typical bounces: clearer microphone-permission copy, more screenshots of the consent flow, HIPAA disclosure prominence.
- **Play review**: usually <24h. Less friction.

### Code-signing operations (don't lose these keys)
- **Apple Distribution cert** — expires every 12 months. Calendar reminder 6 weeks before expiry.
- **APNs auth key** (`.p8`) — never expires unless revoked. Backup to 1Password.
- **Android upload keystore** — NEVER lose this. If lost, you can't push updates to the app (have to use Play App Signing reset, which is a 2-week process).
- **Document the rotation procedure in `deploy/scripts/16-mobile-signing.sh`** when you write it.

---

## CI/CD for the mobile build

The web pipeline (`ci.yml` + `deploy.yml`) handles the React build today. Mobile adds:

```yaml
# .github/workflows/mobile.yml — fires only when ios/**, android/**,
# capacitor.config.ts, or src/** changes
jobs:
  ios-build:
    runs-on: macos-15
    if: needs.changes.outputs.ios == 'true' || needs.changes.outputs.frontend == 'true'
    steps:
      - actions/checkout
      - actions/setup-node (Node 22 + Node 24 opt-in)
      - npm ci && npm run build
      - npx cap sync ios
      - cd ios/App && xcodebuild archive (signed with stored cert)
      - upload artifact: App.ipa

  android-build:
    runs-on: ubuntu-latest
    if: needs.changes.outputs.android == 'true' || needs.changes.outputs.frontend == 'true'
    steps:
      - actions/checkout
      - actions/setup-node + setup-java 17
      - npm ci && npm run build
      - npx cap sync android
      - cd android && ./gradlew bundleRelease (signed with stored keystore)
      - upload artifact: app-release.aab

  testflight-upload:
    needs: ios-build
    if: github.ref == 'refs/heads/main'
    runs-on: macos-15
    steps:
      - download ios artifact
      - upload to TestFlight via App Store Connect API
        (App Store Connect API key in GitHub Secrets)

  play-internal-upload:
    needs: android-build
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - download android artifact
      - upload to Play Internal Testing track via Gradle Play Publisher
        (service account JSON in GitHub Secrets)
```

Secrets needed in GitHub Actions:
- `APPLE_DEVELOPER_TEAM_ID`
- `APPLE_DISTRIBUTION_CERT_P12` + `APPLE_CERT_PASSWORD`
- `APPLE_PROVISIONING_PROFILE`
- `APP_STORE_CONNECT_API_KEY_P8`
- `APP_STORE_CONNECT_API_KEY_ID`
- `APP_STORE_CONNECT_ISSUER_ID`
- `ANDROID_UPLOAD_KEYSTORE_BASE64`
- `ANDROID_UPLOAD_KEYSTORE_PASSWORD`
- `ANDROID_UPLOAD_KEY_ALIAS`
- `ANDROID_UPLOAD_KEY_PASSWORD`
- `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`

---

## Cost summary

| Item | Cost |
|---|---|
| Apple Developer Program | $99 / year |
| Google Play Console | $25 / one-time |
| Capacitor core + community plugins | $0 |
| Sentry mobile (Hobby plan) | $0 up to 5K errors/mo |
| Codemagic / Bitrise CI for iOS builds (optional, can do on GitHub macOS runners) | $0–95/mo |
| Apple HIPAA legal review of consent copy | one-time external counsel ~$1.5K |
| **Year-1 total** | **~$1,700** (including legal) |

Compare to native rewrite: ~$80–120K of engineering time at typical contractor rates.

---

## Open questions before week 1 starts

1. **Bundle ID + Package name**: `ai.fanoni.scribe` for both (matches scribe.fanoni.ai). Lock in early — changing later is painful.
2. **App name on the home screen**: "Fanoni Scribe" (12 chars; fits without truncation on iOS).
3. **Minimum supported iOS / Android**: iOS 15 (covers 96% of clinicians per Apple stats) / Android 11 (covers 92%). Both are reasonable v1 floors.
4. **Tablets**: iPad is automatic via universal app target. Android tablet less common in clinical setting — flag for v2.
5. **Light + dark mode**: yes — the web app already supports it; Capacitor passes through OS preference.

---

## Pre-flight before starting Week 1

- [ ] Apple Developer account active (you have this ✅)
- [ ] Google Play Console account active (you have this ✅)
- [ ] Xcode 16+ installed on your build Mac
- [ ] Android Studio + Android SDK 35+ installed
- [ ] Pick the 5–10 pilot clinicians + collect their Apple ID emails (TestFlight invites are sent to Apple ID)
- [ ] Reserve `ai.fanoni.scribe` bundle ID in App Store Connect
- [ ] Reserve `ai.fanoni.scribe` package name in Play Console

Once all the boxes are checked, kick off Week 1.
