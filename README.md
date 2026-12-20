# KrishiConnect

KrishiConnect is a farmer-friendly, multilingual smart agricultural marketplace demonstration featuring onboarding, local demo account management, three role-specific portals (**Small Farmer**, **Farmer**, and **Buyer**), and the **Small Farmer Sell Produce** workflow with **Google Gemini AI** crop identification.

> **Current Project Status:** The multilingual onboarding workflow (`en`, `kn`, `hi`), `localStorage` demo authentication, three portal dashboards, and the Small Farmer Sell Produce workflow (`sell-produce.html`, `identify-produce.html`, `produce-details.html`, `review-submit.html`, `My Produce` CRUD, IndexedDB image storage, and `POST /api/produce/identify` Gemini backend endpoint) are implemented and verified. Production authentication, Supabase database/storage, Buyer/Farmer bidding modules, and BHASHINI dynamic translation are **not** connected in this phase. See [documentation/IMPLEMENTATION_STATUS.md](documentation/IMPLEMENTATION_STATUS.md) for full details and test results.

---

## Table of Contents

1. [Project Objective](#project-objective)
2. [Three User Roles](#three-user-roles)
3. [Complete User Workflow](#complete-user-workflow)
4. [Small Farmer Sell Produce & Gemini AI](#small-farmer-sell-produce--gemini-ai)
5. [Folder Structure](#folder-structure)
6. [Technologies Used & Purpose](#technologies-used--purpose)
7. [How Demo Persistence Works (localStorage + IndexedDB)](#how-demo-persistence-works-localstorage--indexeddb)
8. [Gemini API Configuration (Backend Only)](#gemini-api-configuration-backend-only)
9. [Environment Variables](#environment-variables)
10. [Installation & Running Instructions](#installation--running-instructions)
11. [Testing & Verification](#testing--verification)
12. [Current Limitations & Security Notice](#current-limitations--security-notice)
13. [Future Development Roadmap](#future-development-roadmap)

---

## 1. Project Objective

Provide an accessible, mobile-first, multilingual web application where Small Farmers, Farmers, and Buyers onboard in English, Kannada, or Hindi, and Small Farmers can list harvested produce using camera capture, gallery upload with Google Gemini AI crop recognition, or manual six-category selection.

## 2. Three User Roles

KrishiConnect permits **exactly three portals** (there is no Admin portal):

| Role | Portal Entry | Purpose |
|---|---|---|
| **Small Farmer** | `frontend/small-farmer/index.html` | Sell Produce workflow (Camera / Gallery + Gemini AI / Manual selection), My Produce management, and upcoming collective selling/bids. |
| **Farmer** | `frontend/farmer/index.html` | Direct bulk harvest portal (upcoming marketplace modules). |
| **Buyer** | `frontend/buyer/index.html` | Direct produce sourcing portal for individuals and businesses (upcoming marketplace modules). |

## 3. Complete User Workflow

```text
Welcome & Language Selection (frontend/index.html)
  └─▶ Role Selection (frontend/pages/role-selection.html)
        └─▶ Login / Create Account (frontend/pages/account.html)
              ├─▶ [Login] Verify mobile + password + matching role ─▶ Role Dashboard
              └─▶ [Create Account] 3-Step Registration ─▶ Review & Success ─▶ Role Dashboard

Small Farmer Portal (frontend/small-farmer/index.html)
  ├─▶ Sell Produce (frontend/small-farmer/pages/sell-produce.html)
  │     ├─ Take Photo / Upload from Gallery ─▶ POST /api/produce/identify (Gemini AI)
  │     └─ Select Produce Manually (6 categories, 34 crops, searchable)
  │           └─▶ Identify & Confirm (frontend/small-farmer/pages/identify-produce.html)
  │                 └─▶ Produce Details (frontend/small-farmer/pages/produce-details.html)
  │                       └─▶ Review & Submit (frontend/small-farmer/pages/review-submit.html)
  │                             └─▶ Active Listing in My Produce (localStorage + IndexedDB)
  └─▶ My Produce (Edit / Delete with confirmation)
```

## 4. Small Farmer Sell Produce & Gemini AI

- **Photo Capture & Gallery Upload:** Accepts `JPEG`, `JPG`, `PNG`, and `WEBP` up to `8 MB`, validates type and size client-side and server-side (magic bytes + MIME + size), previews via `URL.createObjectURL`, and supports Retake/Replace or Remove before identification.
- **Google Gemini AI Recognition (`@google/genai`):** Sent from `sell-produce.js` to the backend endpoint `POST /api/produce/identify` (`multipart/form-data` in memory, never saved to disk). Gemini returns structured JSON identifying distinct harvested crops, mapping canonical IDs, flagging uncertain detections, and never guessing grades, weights, prices, or publishing listings automatically.
- **Manual Selection & Confirmation:** Supports 6 categories (*Vegetables*, *Fruits*, *Flowers*, *Grains and Cereals*, *Pulses and Legumes*, *Spices and Other Produce*) with 34 localized crops, live search, multi-crop selection, confirmation, correction, removal, and adding extra crops.
- **Individual Crop Details & Immediate Demo Publication:** Each selected crop has independent quantity, unit (`kg`, `quintal`, `ton`), quality/grade (`Premium`, `Grade A`, `Grade B`, `Mixed / Other`), optional non-future harvest date, optional expected price per kg, selling preference (`Sell Individually` / `Open to Collective Selling`), and optional description. Validated submissions save immediately with status `"active"` (no Admin approval).

## 5. Folder Structure

```text
KrishiConnect/
├── frontend/
│   ├── index.html                                  # Welcome & language selection
│   ├── pages/                                      # Role selection, account, registration, review
│   ├── shared/
│   │   ├── assets/                                 # Brand logo SVG & welcome illustration SVG
│   │   ├── css/                                    # base.css, onboarding.css, forms.css, dashboard.css
│   │   ├── js/
│   │   │   ├── components/                         # icons.js, language-switcher.js, portal-dashboard.js
│   │   │   ├── onboarding/                         # storage, language, navigation, validation, auth
│   │   │   └── services/api-client.js              # REST & multipart upload client
│   │   └── translations/                           # en.json, kn.json, hi.json (391 keys each)
│   ├── small-farmer/
│   │   ├── index.html                              # Small Farmer dashboard + My Produce
│   │   ├── css/sell-produce.css                    # Sell Produce & My Produce styles
│   │   ├── js/
│   │   │   ├── dashboard.js                        # Dashboard + My Produce CRUD
│   │   │   ├── produce-catalogue.js                # 6 categories, 34 crops, validators
│   │   │   ├── produce-storage.js                  # localStorage listings + IndexedDB image blobs
│   │   │   ├── sell-produce-shared.js              # Auth guard, object URLs, error mapping
│   │   │   ├── sell-produce.js                     # Camera, gallery, AI upload, manual picker
│   │   │   ├── identify-produce.js                 # Confirm, correct, remove, add items
│   │   │   ├── produce-details.js                  # Per-crop details & edit listing mode
│   │   │   └── review-submit.js                    # Final validation, submission & success view
│   │   └── pages/
│   │       ├── sell-produce.html
│   │       ├── identify-produce.html
│   │       ├── produce-details.html
│   │       └── review-submit.html
│   ├── farmer/                                     # Farmer portal
│   └── buyer/                                      # Buyer portal
├── backend/
│   ├── package.json                                # Express, @google/genai, multer, dotenv, cors
│   ├── src/
│   │   ├── app.js                                  # /api/health & /api/produce routes
│   │   ├── server.js
│   │   ├── config/
│   │   │   ├── env.js                              # Loads root .env (PORT, GEMINI_API_KEY, GEMINI_MODEL)
│   │   │   └── supabase.js                         # Preserved config (unused in demo)
│   │   ├── controllers/
│   │   │   ├── health.controller.js
│   │   │   └── produce.controller.js               # POST /api/produce/identify handler
│   │   ├── middleware/errorHandler.js
│   │   ├── routes/
│   │   │   ├── health.routes.js
│   │   │   └── produce.routes.js                   # Multer memoryStorage upload (max 8 MB)
│   │   ├── services/geminiProduce.service.js       # @google/genai vision client + timeout/error map
│   │   └── validators/produceIdentify.validator.js # Image magic-bytes & JSON schema validation
│   └── tests/produceIdentify.test.js               # Backend unit & HTTP endpoint tests
├── database/                                       # Reserved for future PostgreSQL/Supabase schema
├── documentation/
│   ├── TECH_STACK_AND_ARCHITECTURE.md
│   ├── IMPLEMENTATION_STATUS.md
│   ├── USER_WORKFLOW.md
│   └── TRANSLATION_GUIDE.md
├── .env.example
├── .gitignore
└── README.md
```

## 6. Technologies Used & Purpose

| Technology | Role in KrishiConnect |
|---|---|
| **HTML5 & CSS3** | Accessible Green + White farmer-friendly layout across onboarding, Sell Produce stages, and dashboards. |
| **JavaScript ES6** | Native browser ES modules (`import`/`export`) and Node.js ESM backend without extra build tools. |
| **JSON** | Project-owned fixed UI translations (`en.json`, `kn.json`, `hi.json`, 391 matching keys). |
| **localStorage** | Demo accounts (`10`/role, `30` total), sessions, language, drafts, and produce listing metadata (`krishiconnect_small_farmer_produce`, `krishiconnect_sell_produce_draft`). |
| **IndexedDB** | Browser binary storage (`KrishiConnectProduceDB` / `produceImages`) for uploaded produce image blobs, preventing `localStorage` bloat. |
| **Node.js & Express.js** | Backend HTTP server exposing `GET /api/health` and `POST /api/produce/identify`. |
| **Multer** | In-memory `multipart/form-data` image upload handling (no server disk storage). |
| **Google Gemini (`@google/genai`)** | External vision AI provider used exclusively on the backend for crop identification. |
| **Supabase** | Existing configuration preserved for future database/storage phases; **not connected or called** in this demo. |
| **BHASHINI** | Planned future backend dynamic translation service; **not connected** in this demo. |

## 7. How Demo Persistence Works (`localStorage` + `IndexedDB`)

- **Accounts & Sessions (`localStorage`):** `krishiconnect_demo_accounts`, `krishiconnect_demo_session`, `krishiconnect_language`, `krishiconnect_selected_role`, `krishiconnect_registration_draft`.
- **Produce Listings (`localStorage`):** `krishiconnect_small_farmer_produce` (isolated per `accountId`) and `krishiconnect_sell_produce_draft`. No raw Base64 images are stored in `localStorage`.
- **Produce Photographs (`IndexedDB`):** `KrishiConnectProduceDB` object store `produceImages` stores image blobs keyed by `imageId`. Multiple listings created from one photo reuse the same `imageId` without duplicating blobs, and deleting a listing cleans up unreferenced blobs.

## 8. Gemini API Configuration (Backend Only)

1. Copy `.env.example` to `.env` in the repository root (`KrishiConnect/.env`).
2. Set your own local Google Gemini API key and a stable vision-capable Gemini model name:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=your_configured_gemini_model
   ```
3. Never place `GEMINI_API_KEY` inside `frontend/`, `.env.example`, documentation, or git commits. `.gitignore` already excludes `.env`.
4. If `GEMINI_API_KEY` is missing or invalid, the backend returns a safe structured error (`503 MISSING_API_KEY` or `502 INVALID_API_KEY`) and the UI offers immediate fallback to **Manual Produce Selection**.

## 9. Environment Variables

Defined in `.env.example`:
- `PORT` (default `3000`)
- `NODE_ENV` (default `development`)
- `SUPABASE_URL`, `SUPABASE_ANON_KEY` (preserved for future phase; unused now)
- `GEMINI_API_KEY` (required on backend for live Gemini crop recognition)
- `GEMINI_MODEL` (configured stable Gemini model name, e.g. a Gemini Flash vision model)

## 10. Installation & Running Instructions

### 1. Start the Backend (Required for Gemini Crop Recognition)

```bash
cd backend
npm install
npm run dev
```

Verify health endpoint: `http://localhost:3000/api/health`

### 2. Start the Frontend (Local HTTP Server)

> Serve `frontend/` over HTTP (e.g., VS Code **Live Server**). Do **not** open HTML files via `file://`.

1. Open `KrishiConnect` in Visual Studio Code.
2. Start Live Server on `frontend/index.html` (or serve `frontend/` on `http://127.0.0.1:4173`).
3. Onboarding and manual produce listing work even if the backend is stopped; photo AI identification calls `http://<host>:3000/api/produce/identify` automatically when running locally on ports other than `3000`.

## 11. Testing & Verification

- **Backend Lint & Unit Tests:** `cd backend && npm run lint && npm test` (6/6 tests pass using mocked Gemini SDK responses + live HTTP validation).
- **Frontend Static, Translation & Storage Checks:** 391 translation keys verified across `en`, `kn`, and `hi`; unit checks passed for produce catalogue, validation, account isolation, and `localStorage`/IndexedDB handling.
- **Live Browser End-to-End Verification:** Verified onboarding, Small Farmer Sell Produce (photo upload validation, `503 MISSING_API_KEY` fallback, manual 6-category selection, search, multi-crop identification/correction, per-crop details, review/submit, My Produce reload persistence, edit/delete, account isolation, Farmer/Buyer isolation, Kannada/Hindi UI, and `375x812` mobile viewport). See [documentation/IMPLEMENTATION_STATUS.md](documentation/IMPLEMENTATION_STATUS.md).

## 12. Current Limitations & Security Notice

- **Browser-local demo storage:** Accounts and produce listings are stored in the current browser's `localStorage` and `IndexedDB`. Listings are not visible to Buyers or other devices yet.
- **Demo-only authentication:** `localStorage` is not secure for production passwords; no real SMS/OTP verification is active.
- **Live Gemini API call:** Real Gemini recognition requires configuring your own `GEMINI_API_KEY` and `GEMINI_MODEL` in root `.env`.

## 13. Future Development Roadmap

1. Provision PostgreSQL schema in `database/` and connect Express + Supabase Database/Storage for cross-device listings and cloud image storage.
2. Implement production authentication (hashed passwords, OTP/session tokens) replacing demo `localStorage` auth.
3. Build Buyer produce browsing, Farmer bulk listings, Collective Selling Groups, and Offers/Bids modules.
4. Integrate backend BHASHINI translation service for dynamic produce descriptions and messages.

---

## Additional Documentation

- [documentation/TECH_STACK_AND_ARCHITECTURE.md](documentation/TECH_STACK_AND_ARCHITECTURE.md)
- [documentation/USER_WORKFLOW.md](documentation/USER_WORKFLOW.md)
- [documentation/TRANSLATION_GUIDE.md](documentation/TRANSLATION_GUIDE.md)
- [documentation/IMPLEMENTATION_STATUS.md](documentation/IMPLEMENTATION_STATUS.md)
