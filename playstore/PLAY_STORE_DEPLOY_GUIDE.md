# NewsQuest — Google Play Store Production Deployment Guide

## 1. Ready-to-Upload Files

All production files are built and stored in the workspace:

- **Signed Android App Bundle (`.aab`):**
  - Gradle output: `client/android/app/build/outputs/bundle/release/app-release.aab`
  - Convenience copy: `playstore/newsquest-v1.0.0-release-signed.aab`
- **Debug Test APK (for installing directly on your phone before uploading):**
  - `client/android/app/build/outputs/apk/debug/app-debug.apk`
  - Convenience copy: `playstore/newsquest-debug.apk`
- **App Icon (`512 × 512 px` PNG):** `playstore/app-icon-512.png`
- **Feature Graphic (`1024 × 500 px` PNG):** `playstore/feature-graphic-1024x500.png`
- **Live Privacy Policy URL:** `https://newsquest-ay3u.onrender.com/privacy`
- **Upload Keystore Backup (keep private, NEVER share or commit to Git):**
  - `client/android/newsquest-upload.jks`
  - `client/android/keystore.properties`

### Build Metadata
- **Package / Application ID:** `com.newsquest.exam`
- **Version Code:** `1` (increment in `client/android/app/build.gradle` before every new Play Store release)
- **Version Name:** `1.0.0`
- **Min SDK:** Android 8.0 (`API 26`)
- **Target / Compile SDK:** `API 37`
- **Screen Security:** System `FLAG_SECURE` + `setRecentsScreenshotEnabled(false)` (API 33+) + Android 15 `DETECT_SCREEN_RECORDING` shield + web copy/print lock (screenshots, screen recording, screen sharing, and casting are blocked)
- **Backup Hardening:** `android:allowBackup="false"` (prevents unencrypted `adb backup` extraction; users export JSON backups directly in Profile)

---

## 2. Pre-Flight Checklist (Before Opening Play Console)

1. **Push your latest server + client changes to GitHub (`main`)** so your live Render deployment (`https://newsquest-ay3u.onrender.com`) serves the updated `/healthz` and `/privacy` endpoints:
   ```bash
   git status
   git add -A
   git commit -m "Production release: screen shield, save-to-vault, Play Store bundle"
   git push origin main
   ```
   *(Double-check `git status` shows `newsquest-upload.jks`, `keystore.properties`, `*.aab`, and `*.apk` are ignored and NOT staged.)*

2. **Keep Render awake (if you use a cron monitor):**
   Point your cron job to **`https://newsquest-ay3u.onrender.com/healthz`** (returns lightweight `{ "ok": true, "uptime": ... }` JSON without querying RSS or AI).

3. **Capture 2–8 Store Screenshots for Play Console:**
   Because the Android app blocks screenshots via `FLAG_SECURE`, capture clean Play Store phone screenshots from the web preview instead:
   - Run `npm run dev`
   - Open `http://localhost:5173` in Chrome -> Open DevTools (`Cmd+Option+I`) -> Toggle Device Toolbar (`Cmd+Shift+M`) -> Set dimensions to `412 × 915` (or `1080 × 1920` scale)
   - Capture screenshots of **Home**, **News Brief + Calendar**, **Swipe Deck**, **Quiz / Mock Mode**, **Vault**, and **Profile** (`9:16` portrait PNG/JPEG).

---

## 3. Step-by-Step Upload in Google Play Console

### Step A — Create the App
1. Sign in to [Google Play Console](https://play.google.com/console).
2. Click **Create app**:
   - **App name:** `NewsQuest`
   - **Default language:** `English (India)` or `English (United States)`
   - **App or game:** `App`
   - **Free or paid:** `Free`
3. Check the **Developer Program Policies** and **US export laws** boxes -> **Create app**.

---

### Step B — Set Up App Content (Required Before Publishing)

Open **Policy -> App content** from the left sidebar and complete each declaration:

1. **Privacy policy:**
   - URL: `https://newsquest-ay3u.onrender.com/privacy`

2. **App access / Sign in details ("Is any part of your app restricted?"):**
   - Select **`No`** (*no part of your app is restricted; no account sign in required*).
   - Why: NewsQuest automatically starts inside an on-device Reader profile on first launch, so reviewers can immediately access Home, News, Exam Calendar, Quiz/Mock modes, Study Vault, Starred News, and Profile without registering or logging in. Multiple local profiles & optional PIN locks in settings are strictly optional on-device features with no server accounts.

3. **Ads:**
   - Select **"No, my app does not contain ads"**.

4. **Content rating (IARC questionnaire):**
   - Email: `zeonvikram@gmail.com`
   - Category: **Reference, News, or Educational** (or Utility/Productivity -> Educational)
   - Answer **No** to violence, sexuality, profanity, controlled substances, gambling, user-to-user messaging, and unrestricted web browsing (news links open externally in the user's browser) -> Save and apply rating.

5. **Target audience and content:**
   - Select **`18 and over`** (or `16–17, 18 and over`) — targeted at competitive exam aspirants (UPSC, SSC, Banking, State PSC).
   - Appeal to children: **No**.

6. **News apps declaration (IMPORTANT):**
   - If Play Console asks *"Is your app a news app?"*: select **Yes** if classifying as a news digest/current affairs app, then provide the required source transparency details:
     - NewsQuest aggregates public headlines/feeds from **Press Information Bureau (PIB)**, **Times of India**, and **The Hindu**, attributes every story to its original publisher, links to the original article, and includes a clear non-affiliation disclaimer in-app (`Independent Educational App` banner on **Sources** & **Privacy**).
     - **Note:** Choosing Category = **Education** + clearly disclosing independent exam-prep summarization matches NewsQuest accurately and keeps review smooth.

7. **Government apps declaration:**
   - If asked *"Is this app affiliated with a government entity?"*: select **No** (NewsQuest is an independent educational study app referencing public PIB press releases with explicit non-affiliation notices).

8. **Data safety:**
   - *"Does your app collect or share any of the required user data types?"*: **No** (all user profiles, Vault questions, solved history, notes, reminders, and XP stay strictly on-device in local SQLite).
   - Confirm **"Is all of the user data collected by your app encrypted in transit?"**: **Yes** (HTTPS / TLS for public news bundle sync).
   - No user account deletion URL is required when no server-side personal user accounts exist (and local account deletion + JSON export live right inside **Profile**).

9. **Financial features / Health / Advertising ID:**
   - Confirm **No** financial features, **No** health claims, and **No** Advertising ID usage.

---

### Step C — Configure Store Listing

Go to **Grow users -> Store presence -> Main store listing**:

- **App name (30 chars max):**
  `NewsQuest: Exam News & Quiz`
- **Short description (80 chars max):**
  `Daily PIB, Hindu & TOI news briefs with AI MCQs, Mock Tests & offline Vault.`
- **Full description (4000 chars max):**
  ```text
  NewsQuest turns daily current affairs into exam-ready 60-second briefs and active-recall practice quizzes — designed specifically for UPSC, SSC, Banking, CDS, NDA, and State PSC aspirants.

  KEY FEATURES
  • Latest Editions & Section Digests: Read structured summaries sourced from PIB (Government of India), The Hindu, and Times of India across National, Economy, Polity & Governance, Science & Tech, Defence, and International Affairs.
  • Exam Calendar Archives: Tap any date from the past 12 months to fetch news and practice questions for that exact day.
  • Multiple Quiz Modes: Switch between Practice, Timed Blitz, Daily Challenge, and realistic Negative-Marking Mock Exams.
  • Smart Vault & Spaced Review: Save any story's MCQs or missed questions to your Vault for spaced repetition and personal revision notes.
  • Study Capsules (PDF & Audio): Listen to section digests hands-free with Speed Control or export clean printable PDF study capsules.
  • Zero-Cloud Local Storage: Your profiles, solved history, Vault cards, notes, streaks, and XP stay securely on your own phone in local SQLite — fast and private, even offline after syncing.
  • Screen Protection Built In: Blocks screenshots, screen recording, and screen sharing during study sessions.

  Note: NewsQuest is an independent educational application and is not affiliated with, endorsed by, or sponsored by the Government of India, PIB, The Hindu, or Times of India.
  ```
- **App category:** `Education` (Tags: `Exam preparation`, `Current affairs`, `Quiz`)
- **Store listing contact:** `zeonvikram@gmail.com`
- **Graphics to upload:**
  - App icon (`512 × 512`): `playstore/app-icon-512.png`
  - Feature graphic (`1024 × 500`): `playstore/feature-graphic-1024x500.png`
  - Phone screenshots (`2–8` images): captured from Chrome mobile view (`412 × 915`)

---

### Step D — Upload Signed AAB & Roll Out

1. In Play Console, go to **Test and release -> Testing -> Internal testing** (recommended first for 15-minute sanity check) or **Production**:
   - **Important for new personal Play Console accounts (created after Nov 2023):** Google requires a **Closed testing** track with at least 12 testers opted-in for 14 continuous days before Production access unlocks. Organization accounts can publish directly to Production.
2. Click **Create new release**.
3. Under **App signing**, let Google Play manage your App Signing Key (**Use Google-generated key** / **Play App Signing** — your local `newsquest-upload.jks` acts as your **Upload Key**).
4. Drag and drop:
   - `playstore/newsquest-v1.0.0-release-signed.aab`
   *(or `client/android/app/build/outputs/bundle/release/app-release.aab`)*
5. Set **Release name:** `1.0.0 (1)`
6. **Release notes (`en-US` / `en-IN`):**
   ```text
   Initial production release of NewsQuest:
   - Daily section-wise news digests & swipe story deck
   - Past 12 months Exam Calendar archives
   - AI-enhanced briefs, Mock Exam mode, PDF export & Audio briefs
   - Save-to-Vault spaced repetition flashcards
   - System screenshot & screen-sharing protection
   ```
7. Click **Next -> Save -> Review release** -> fix any warnings -> **Start rollout**.

---

## 4. Releasing Future App Updates

1. Increment `versionCode` (e.g., `1` -> `2`) and `versionName` (e.g., `"1.0.0"` -> `"1.0.1"`) in `client/android/app/build.gradle`.
2. Run:
   ```bash
   npm run typecheck && npm run build && npm run selftest && npm run test:api
   npm run android:aab
   ```
3. Upload the newly built `client/android/app/build/outputs/bundle/release/app-release.aab` using the **same** `client/android/newsquest-upload.jks` keystore (back up `newsquest-upload.jks` and `keystore.properties` in a secure password manager — if lost, upload key reset must be requested through Play Console Support).
