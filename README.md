# NewsQuest — *Read today. Master tomorrow.*

An Android mobile current-affairs trainer backed by a lightweight stateless Render API. It pulls daily releases from the **Press Information Bureau (PIB), Government of India**, **The Times of India**, and **The Hindu**, generates section-wise digests and 14 types of exam-style MCQs, and stores all per-account progress—solved questions, XP, streaks, coins, achievements, and starred **Vault** questions—directly on the user's phone (SQLite on Android, IndexedDB on web) with zero cloud database hosting required.

**Attribution & Independence:** Every story and question credits its source and opens the original article in the user's default browser. Deep Read full-text fetching is restricted to public PIB releases. NewsQuest is an independent educational app and is not affiliated with or endorsed by the Government of India or any news publisher.

## Architecture

- **`server/` (Stateless Render API, zero database):**
  - Express 4 + in-memory RSS/NLP/MCQ pipeline (`newsStore.js`, `pipeline.js`, `nlp/`, `quiz/`).
  - Serves `/api/bundle`, `/api/meta`, `/api/news`, `/api/articles/:id`, `/api/articles/:id/deep` (PIB only), `/api/articles/:id/ai` (optional `OPENAI_API_KEY`), `/api/stream` (SSE), and standalone `/privacy` HTML for Google Play Console.
- **`client/` (Capacitor Android Mobile App + Web):**
  - React 18 + TypeScript + Tailwind + Framer Motion.
  - Local SQLite (`@capacitor-community/sqlite`) on Android and `IndexedDB` fallback on web via `src/storage/localDb.ts`.
  - Bundled offline Demo Archive + NLP/question engine (`src/engine/`) so the app works immediately offline even before syncing with Render.
  - Multi-account local profiles on device, JSON backup export/import, Vault CSV/JSON export, and mobile bottom-tab navigation.

## Quick Start (Local Development)

Requires **Node 22.15+**. No PostgreSQL or Neon database needed.

```bash
npm install
npm run dev            # Stateless API on :8787 + Vite on :5173
```

## Deploying the Stateless Backend to Render

- **Build Command:** `npm install && npm run build` (or `npm install` for API-only)
- **Start Command:** `npm start`
- **Environment Variables:**
  - `NODE_ENV=production`
  - `FETCH_INTERVAL_MINUTES=15`
  - `MAX_ARTICLE_AGE_DAYS=7`
  - `MAX_LIVE_ARTICLES=250`
  - `DEMO_FALLBACK=true`
  - `FULL_TEXT_MODE=ondemand`
  - *(Optional)* `OPENAI_API_KEY` for AI bonus questions

## Building the Android APK & Google Play `.aab`

Configure your live Render URL in `client/.env` (or inside the app under **Sources**):

```env
VITE_API_BASE_URL=https://your-render-service.onrender.com
```

Build & sync Android:

```bash
npm run android:apk    # Builds client/android/app/build/outputs/apk/debug/app-debug.apk
npm run android:aab    # Builds client/android/app/build/outputs/bundle/release/app-release.aab
```

> For Google Play Console release signing, create an upload keystore with `keytool` and configure `signingConfigs.release` in `client/android/app/build.gradle` (or sign via Android Studio **Build → Generate Signed Bundle / APK**).

## Verification

| Script | What it does |
| --- | --- |
| `npm run typecheck` | Client TypeScript check |
| `npm run build` | Builds client SPA into `client/dist` |
| `npm run selftest` | Verifies offline Demo Archive, NLP digest, and MCQ generation |
| `npm run test:api` | Verifies stateless Render API endpoints, `/api/bundle`, Capacitor CORS, and `/privacy` |
