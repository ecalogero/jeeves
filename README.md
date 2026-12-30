# Jeeves

A London-focused AI personal stylist. Jeeves helps you pick outfits for calendar meetings, plan commutes, manage your wardrobe, and get AI-powered shopping recommendations — all contextualised around live London weather, TfL status, and your schedule.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Tailwind CSS v4 |
| Backend | Express 4 (TypeScript, ESM) |
| AI | Google Gemini (`@google/genai`) — image generation + Google Search grounding |
| Auth | Firebase Authentication (Google OAuth) |
| Database | PostgreSQL via Prisma ORM (Supabase or Neon) |
| File Storage | AWS S3 (wardrobe photo uploads) |
| Maps | Google Maps Platform (`@vis.gl/react-google-maps`) |
| Calendar | Google Calendar API + Microsoft Graph (Teams/Outlook) + iCal |
| Weather | Open-Meteo API (no key required) |
| TfL | TfL Unified API (no key required) |
| Build | Vite 8, tsx (dev runner) |
| Tests | Vitest + Testing Library + jest-axe |
| Deploy | Docker → Google Cloud Build → Google Cloud Run |

---

## Architecture

```
jeeves/
├── server.ts              # Express entry point (dev + prod)
├── src/
│   ├── App.tsx            # Root component; all global state lives here
│   ├── components/        # Tab view components (see below)
│   ├── utils/             # Pure engine functions (no side effects)
│   ├── services/          # Async service clients (Firebase, Calendar, API)
│   ├── routes/            # Express REST handlers
│   ├── middleware/        # Firebase token verification
│   ├── data/              # Seed wardrobe items and default preferences
│   ├── types/index.ts     # Single source of truth for all domain types
│   └── tests/             # Vitest test suite
├── prisma/schema.prisma   # DB schema (User, WardrobeItem, UserPreferences, etc.)
├── Dockerfile
├── cloudbuild.yaml
└── deploy.sh
```

### Server (`server.ts`)

The same Express instance handles both the API and the frontend:

- **Dev mode** — Vite runs as Express middleware, giving full HMR
- **Production** — serves the `dist/` static build from `npm run build`

API routes registered at startup:

| Route | Description |
|---|---|
| `POST /api/stylist/preview-outfit` | Calls Gemini image generation to superimpose an outfit on a user photo |
| `POST /api/shopper/recommendations` | Calls Gemini with Google Search grounding to find purchasable items |
| `GET /api/ical-proxy` | Server-side iCal fetch proxy to avoid CORS |
| `/api/wardrobe` | CRUD for wardrobe items (requires `DATABASE_URL`) |
| `/api/preferences` | User style preferences (requires `DATABASE_URL`) |
| `/api/outfit-history` | Outfit log for feedback learning (requires `DATABASE_URL`) |
| `/api/shopper-cache` | 24 h cache for shopper recommendations (requires `DATABASE_URL`) |

All DB-backed routes require a valid Firebase ID token (`Authorization: Bearer <token>`), verified by `src/middleware/auth.ts`.

### Frontend

Single-page React app. All global state (wardrobe, meetings, preferences, auth) lives in `App.tsx` and is passed down as props — no context, no store.

**Five tabs:**

| Tab | Component | Purpose |
|---|---|---|
| Stylist | `StylistView` | Outfit suggestions scored against meeting formality, weather, and preferences |
| Wardrobe | `WardrobeCatalog` | CRUD for wardrobe items; photo upload to S3 for authenticated users |
| Shopper | `PersonalShopperView` | AI shopping recommendations grounded with Google Search |
| Commute | `CommuteMapView` | Route planning, TfL disruption status, departure timer |
| Trainer | `PreferencesTrainer` | Thumbs up/down feedback loop that adjusts outfit scoring weights |

**Persistent state:** `localStorage` keys `sartorial_wardrobe` and `sartorial_preferences` are used as the fallback when no database is configured. On sign-in, any locally saved non-seed items are migrated to the DB automatically. Seed items (IDs prefixed `w-`) are always stripped on login so users start with a clean wardrobe.

### Core Engines (`src/utils/`)

Pure functions — no API calls, no side effects (unless noted):

- `outfitEngine.ts` — scores and ranks wardrobe items; `trainPreferences()` adjusts weights on feedback
- `commuteCalculator.ts` — departure time and ≤10-minute alert logic
- `commuteFareCalculator.ts` — TfL peak/off-peak fare estimates
- `shopperEngine.ts` — wardrobe gap detection and readiness score
- `packingEngine.ts` / `weeklyPlanEngine.ts` — trip packing and weekly outfit planning
- `tflService.ts` — **async**, calls `api.tfl.gov.uk` for real-time disruption data
- `weatherUtils.ts` — **async**, calls Open-Meteo for real-time weather (no API key)

### Database Schema

```
User (firebase_uid PK)
  ├── WardrobeItem[]    — clothing catalog with S3 image URLs
  ├── UserPreferences   — style weights, colour/material preferences
  ├── OutfitHistory[]   — worn outfit log with feedback
  └── ShopperCache[]    — 24 h cached AI shopping recommendations
```

---

## Local Development

### Prerequisites

- [Node.js 20+](https://nodejs.org/) or [Bun](https://bun.sh/)
- [gcloud CLI](https://cloud.google.com/sdk/docs/install) (for Gemini via Application Default Credentials)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` and fill in the required values (see [Environment Variables](#environment-variables) below). At minimum you need `GEMINI_API_KEY` or Application Default Credentials for the AI features to work.

For Gemini via ADC (no API key needed):

```bash
gcloud auth application-default login
```

### 3. Run the dev server

```bash
bun run dev
# or
npm run dev
```

Vite HMR + Express API are served together on [http://localhost:3000](http://localhost:3000).

### Database (optional)

The app works fully without a database — wardrobe and preferences fall back to `localStorage`. To enable persistent server-side storage, the production database is **Cloud SQL for PostgreSQL** (`europe-west2`, instance: `jeeves-db`).

For local development, connect via the Cloud SQL Auth Proxy:

```bash
# Download the proxy (macOS ARM)
curl -sLo cloud-sql-proxy https://storage.googleapis.com/cloud-sql-connectors/cloud-sql-proxy/v2.14.1/cloud-sql-proxy.darwin.arm64
chmod +x cloud-sql-proxy

# Start the proxy (runs in background)
./cloud-sql-proxy casebook-511221:europe-west2:jeeves-db --port=5433 &
```

Then set in `.env`:
```
DATABASE_URL="postgresql://postgres:PASSWORD@127.0.0.1:5433/jeeves"
```

#### Making schema changes (Prisma Migrate)

The project uses **Prisma Migrate** to track schema changes as versioned SQL files. This is safe for production — it only ever applies incremental additions and never drops data.

**Never use `prisma db push` on the production database** — it can reset tables and cause data loss.

To apply a schema change:

```bash
# 1. Edit prisma/schema.prisma
# 2. Generate and apply the migration locally (proxy must be running)
npx prisma migrate dev --name describe_your_change

# 3. Commit the generated migration file alongside your code change
git add prisma/migrations/
```

On the next deploy, `prisma migrate deploy` runs automatically at container startup and applies any pending migrations to Cloud SQL.

#### Connecting the Cloud SQL Auth Proxy

The proxy must be running whenever you use Prisma locally (migrations, `prisma studio`, etc.):

```bash
# If your ADC credentials have expired, re-authenticate first:
gcloud auth application-default login

# Kill any stale proxy process, then start a fresh one:
pkill -f cloud-sql-proxy
cloud-sql-proxy casebook-511221:europe-west2:jeeves-db --port 5433 &
```

If `prisma migrate dev` fails non-interactively, run it directly in your terminal (it needs a TTY).

### Running tests

```bash
bun run test                                          # run once
bun run test:watch                                    # watch mode
bun run test:coverage                                 # with coverage
bun run test src/tests/components/Navbar.test.tsx     # single file
```

> The test suite is intentionally **red** in a fresh clone — each test asserts the desired fixed behaviour for a tracked GitHub issue. Tests pass once the corresponding fix is applied.

### Type checking

```bash
bun run lint    # tsc --noEmit
```

---

## Environment Variables

Copy `.env.example` to `.env`. Variables prefixed `VITE_` are baked into the frontend bundle at build time by Vite; all others are runtime server variables.

### Required

| Variable | Description |
|---|---|
| `GEMINI_API_KEY` | Gemini API key for AI outfit preview and shopping recommendations. Get one at [aistudio.google.com](https://aistudio.google.com/apikey). Alternatively, omit this and use Application Default Credentials (`gcloud auth application-default login`). |
| `VITE_FIREBASE_API_KEY` | Firebase Web SDK config — from your Firebase project settings |
| `VITE_FIREBASE_PROJECT_ID` | Firebase project ID |
| `VITE_FIREBASE_APP_ID` | Firebase app ID |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase auth domain |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase storage bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase messaging sender ID |
| `FIREBASE_PROJECT_ID` | Firebase project ID for the backend Admin SDK token verification |

### Optional

| Variable | Description |
|---|---|
| `DATABASE_URL` | Local dev connection string via Cloud SQL Auth Proxy. Format: `postgresql://postgres:PASSWORD@127.0.0.1:5433/jeeves` |
| `CLOUD_RUN_DATABASE_URL` | Production connection string using Unix socket. Format: `postgresql://postgres:PASSWORD@localhost/jeeves?host=/cloudsql/casebook-511221:europe-west2:jeeves-db`. Read by `deploy.sh`. |
| `VITE_GOOGLE_MAPS_API_KEY` | Required for the commute map view. Enable the Maps JavaScript API in GCP. |
| `VITE_MICROSOFT_CLIENT_ID` | Required for Microsoft Teams/Outlook calendar sync. Register an app in [Azure AD](https://portal.azure.com) with `Calendars.Read` (delegated) and a SPA redirect URI. |
| `AWS_ACCESS_KEY_ID` | AWS credentials for wardrobe photo upload to S3 |
| `AWS_SECRET_ACCESS_KEY` | AWS secret key |
| `AWS_REGION` | S3 bucket region (e.g. `us-east-1`) |
| `AWS_S3_BUCKET` | S3 bucket name. The bucket must allow public `GetObject` reads so uploaded photo URLs are accessible. |
| `APP_URL` | Public URL of the deployed app. Used for OAuth callbacks. |

---

## Cloud Deployment (Google Cloud Run)

The app deploys to Cloud Run via Google Cloud Build using Docker.

### Prerequisites

- [gcloud CLI](https://cloud.google.com/sdk/docs/install) installed and authenticated
- A GCP project with Cloud Build, Cloud Run, and Artifact Registry APIs enabled
- All required values populated in `.env`

### Deploy

```bash
bash deploy.sh
```

This script:

1. Loads your `.env` file
2. Submits a build to Cloud Build using `cloudbuild.yaml`
3. Cloud Build builds the Docker image, pushes it to Artifact Registry, and deploys it to Cloud Run in `europe-west2`

`VITE_*` variables are passed as Docker build args (baked into the frontend bundle). Runtime server variables (`DATABASE_URL`, `GEMINI_API_KEY`, AWS credentials, etc.) must be set on the Cloud Run service directly — either via the GCP console or by adding them to the `--update-env-vars` flag in `cloudbuild.yaml`.

### Setting runtime environment variables on Cloud Run

After the first deploy you can update runtime env vars without rebuilding:

```bash
gcloud run services update jeeves \
  --region=europe-west2 \
  --update-env-vars="DATABASE_URL=...,GEMINI_API_KEY=...,FIREBASE_PROJECT_ID=..."
```

Or set them in the GCP console under Cloud Run > jeeves > Edit & Deploy New Revision > Variables & Secrets.

### Setting up AWS S3 for photo uploads

1. Create an S3 bucket in your chosen region
2. Disable "Block all public access" on the bucket
3. Add a bucket policy granting `s3:GetObject` to `*` (public read):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::YOUR_BUCKET_NAME/*"
    }
  ]
}
```

4. Create an IAM user with `s3:PutObject` permission on the bucket and generate access keys
5. Set `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, and `AWS_S3_BUCKET` in `.env`

Uploaded photos are stored under `wardrobe/{firebase-uid}/{timestamp}.{ext}` and their public URLs are saved in the `image_url` column of `wardrobe_items`.

### Docker

The `Dockerfile` uses `node:20-slim`. The build sequence is:

```
npm install → npx prisma generate → npm run build (Vite)
```

At startup: `prisma migrate deploy` runs first to apply any pending migrations to Cloud SQL, then `tsx server.ts` starts the Express server. The container exposes port `8080` and sets `NODE_ENV=production`, causing Express to serve the pre-built `dist/` directory instead of mounting Vite middleware.
