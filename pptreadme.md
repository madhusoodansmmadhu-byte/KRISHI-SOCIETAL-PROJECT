# KrishiConnect – Project Presentation & Report Reference (`pptreadme.md`)

> **Purpose of this file:** Complete, factual reference for creating presentations (PPT) and academic/project reports for **KrishiConnect** — covering the problem statement, objectives, 3-portal architecture, end-to-end workflows, technology stack, AI crop identification, storage & inventory rules, testing summary, and honest demonstration boundaries.

---

## 1. Project Overview

**Project Name:** KrishiConnect  
**Tagline / Theme:** Multilingual Farm-to-Buyer Marketplace & Agricultural Produce Management Platform (Green + White, Mobile-First)  
**Supported Languages:** English (`en`), Kannada (`kn` – ಕನ್ನಡ), Hindi (`hi` – हिन्दी) — **992** synchronized translation keys per language.  
**User Portals (Strictly 3 Roles — No Admin Portal):**
1. **Small Farmer Portal** (`frontend/small-farmer/`) — Quick selling of harvested smallholding produce with AI photo recognition, optional confirmed farm location, and direct Buyer request handling.
2. **Farmer Portal** (`frontend/farmer/`) — Multi-farm management, pre-harvest grade-wise production estimation, actual harvest tracking, same-farmer multi-farm combined selling, and Buyer offer/order management.
3. **Unified Buyer Portal** (`frontend/buyer/`) — Single Buyer account connecting to both **Nearby Produce** (Small Farmers within 50 km) and **Bulk Produce** (Farmers across Karnataka), with multilingual search, filtering, purchase requests, counteroffer negotiation, order tracking, and in-app notifications.

---

## 2. Problem Statement & Solution Highlights

### Problems Addressed
- **Language barrier:** Rural farmers and local buyers need simple, farmer-friendly regional language interfaces (Kannada and Hindi alongside English) without relying on unreliable automatic browser translation.
- **Smallholder discovery & AI entry:** Small farmers often struggle with manual digital cataloging; uploading or capturing a produce photo lets **Google Gemini AI** pre-identify one or multiple crops automatically, with instant manual fallback.
- **Pre-harvest visibility & multi-farm scale:** Larger farmers manage multiple plots/farms, need to declare pre-harvest grade-wise estimates separately from confirmed physical harvest stock, and benefit from pooling the same crop across their own farms without double-counting inventory.
- **Buyer fragmentation:** Buyers need one simple interface to source both hyper-local fresh produce (`<= 50 km` verified farm distance) and statewide bulk lots, with flexible negotiation (optional buyer price + farmer counteroffers).

### Key KrishiConnect Innovations
1. **Unified 3-Role Onboarding & Strict Role Isolation**: Single onboarding pipeline (`Welcome → Language → Role → Account → 3-Step Registration → Review → Dashboard`) with role-guarded routes (`requireRoleSession()`).
2. **AI + Manual Hybrid Produce Entry (`POST /api/produce/identify`)**: Backend Express proxy using `@google/genai` with `multer` in-memory upload, magic-byte validation (`JPEG`/`PNG`/`WEBP`, 8 MB), canonical 34-crop mapping, structured JSON schema validation, 25s timeout, and zero secret exposure.
3. **Strict 50 km Nearby Geo-Matching (`location-matcher.js`)**: Uses offline Karnataka district/taluk/PIN-prefix coordinates and the Haversine formula strictly between `listing.farmLocation` and Buyer's registered address — never substituting farmer home address or fabricating distances.
4. **Pre-Harvest vs. Confirmed Stock + Combined Inventory Protection + Deterministic Price & Profit Engine**: Keeps pre-harvest estimates separate from confirmed harvest stock, validates `sum(grades) === total`, converts units (`1 Quintal = 100 kg`, `1 Tonne = 1,000 kg`), subtracts combined allocations to prevent double-counting, reserves stock only upon offer acceptance/confirmation, and calculates Gross Revenue, Net Sale Proceeds, Net Profit, and OSRM road-route legs deterministically (`price-profit-engine.mjs`).
5. **Native Audio-to-Audio Gemini Live Voice Assistants**: Available on every Small Farmer and Farmer page (and excluded from Buyer Portal) via single-use backend ephemeral tokens (`POST /api/voice/token`, `gemini-live-1`), streaming `16 kHz` PCM audio in and `24 kHz` PCM audio out in Kannada, Hindi, and English with read-only context/calculator tools.
6. **Multilingual Search Across All 3 Languages**: Buyers can search crop names in English, Kannada, or Hindi regardless of active UI language.

---

## 3. Complete Application Architecture

```text
KrishiConnect/
├── frontend/
│   ├── index.html                        # Welcome + Language selection (en / kn / hi)
│   ├── pages/                            # role-selection, account, registration, review
│   ├── shared/
│   │   ├── css/                          # base.css, onboarding.css, forms.css, dashboard.css
│   │   ├── js/
│   │   │   ├── components/               # icons.js, language-switcher.js, portal-dashboard.js, seller-offers.js
│   │   │   ├── onboarding/               # language.js, navigation.js, storage.js, validation.js, authentication.js
│   │   │   └── services/api-client.js    # apiRequest(), apiUploadFormData()
│   │   └── translations/                 # en.json, kn.json, hi.json (867 matching keys each)
│   ├── small-farmer/                     # Sell Produce (4 stages), My Produce, Farm Location, Buyer Offers
│   ├── farmer/                           # Dashboard, My Farms, Sell Produce, Combined Selling, My Produce, Harvest, Buyer Offers, My Orders, Earnings, Profile
│   └── buyer/                            # Dashboard, Nearby Produce (<=50km), Bulk Produce, Produce Details, Request to Buy, My Orders, Notifications, Profile
├── backend/
│   └── src/
│       ├── app.js & server.js            # Express ES module server (port 3000)
│       ├── config/env.js                 # Root .env loader (GEMINI_API_KEY, GEMINI_MODEL)
│       ├── config/supabase.js            # Preserved infrastructure (NOT connected/used in demo)
│       ├── routes/                       # health.routes.js, produce.routes.js
│       ├── controllers/                  # produce.controller.js
│       ├── services/                     # geminiProduce.service.js (@google/genai)
│       └── validators/                   # produceUpload.validator.js (magic bytes + schema)
├── database/                             # Reserved schema/, migrations/, seed/ for future DB phase
├── documentation/                        # TECH_STACK_AND_ARCHITECTURE.md, USER_WORKFLOW.md, TRANSLATION_GUIDE.md, IMPLEMENTATION_STATUS.md
├── .env.example                          # Template env vars (no real keys)
├── README.md                             # Main setup & project documentation
└── pptreadme.md                          # Presentation & report summary reference
```

---

## 4. Technology Stack (For PPT Slides)

| Layer | Technology | Role in KrishiConnect |
|---|---|---|
| **Structure** | HTML5 | Semantic, accessible multi-portal pages |
| **Styling** | CSS3 | Mobile-first responsive Green + White design system (375px, 768px, 1366px+) |
| **Client Logic** | Native JavaScript (ES6 Modules) | Zero-bundler modular state, validation, distance matching, and negotiation engine |
| **Multilingual UI** | Project-owned JSON (`en.json`, `kn.json`, `hi.json`) | 867 farmer-friendly keys; live DOM updates & `<html lang>` sync |
| **Demo Persistence** | Browser `localStorage` + `IndexedDB` | Account-isolated metadata in `localStorage`; produce/farm image blobs in `IndexedDB` (`KrishiConnectProduceDB`, `KrishiConnectFarmerMediaDB`) |
| **Backend Server** | Node.js + Express.js (ES Modules) | REST API (`/api/health`, `/api/produce/identify`), CORS, centralized error handling |
| **Image Upload** | Multer (`memoryStorage`) + Magic-Byte Validator | Validates JPEG/PNG/WEBP (`<= 8 MB`) in memory without permanent server disk storage |
| **Vision AI** | Google Gemini API (`@google/genai`) | Multi-crop produce recognition from photos with strict JSON schema validation |
| **Future Infrastructure (Unused in Demo)** | Supabase (`supabase.js`) & BHASHINI | Preserved/planned for cloud PostgreSQL/Auth/Storage & dynamic user-text translation |

---

## 5. Portal-by-Portal Workflow Summary (For Flowcharts / Diagrams)

### A. Onboarding Flow
`Welcome & Language (en/kn/hi)` → `Role Selection (Small Farmer | Farmer | Buyer)` → `Login / Create Account` → `3-Step Registration (Personal → Address → Role Details)` → `Review & Confirm` → `Role Dashboard`

### B. Small Farmer Flow
`Dashboard` → `Sell Produce (Camera / Gallery / Manual 6 Categories, 34 Crops)` → `Identify & Confirm (Gemini AI or Manual)` → `Produce Details (+ Optional Confirmed Farm Location)` → `Review & Submit (Active)` → `My Produce (Edit / Safe Delete)` & `Buyer Offers & Orders (Accept / Counteroffer / Reject / Complete)`

### C. Farmer Flow
`Dashboard (8 Computed KPIs)` → `My Farms (Add / Edit / Details / Safe Delete)` → `Sell Produce (Multi-Farm Select + Photo/Manual)` → `Pre-Harvest Estimation (Sum of Grades == Total, Visibility Control)` → `Combined Selling (Same Farmer, 2+ Farms, Unit Conversion)` → `Harvest Management (Actual vs. Original Estimate + Logs)` → `Buyer Offers & My Orders`

### D. Unified Buyer Flow
`Buyer Dashboard (5 Sections + Unread Bell)` → `Nearby Produce (<= 50 km Small Farmer)` **OR** `Bulk Produce (Statewide Farmer Individual & Combined)` → `Search (en/kn/hi) & Single Filter Panel` → `Produce Details` → `Request to Buy (Optional Price, Pickup/Delivery, Review)` → `Negotiations & My Orders (Accept/Counter/Reject/Confirm/Cancel + Timeline)` → `Notifications` & `Profile`

---

## 6. Crop Catalogue & Business Rules

- **6 Categories, 34 Crops:**
  - *Vegetables (9):* Tomato, Onion, Potato, Carrot, Beans, Cabbage, Brinjal, Green Chilli, Cucumber
  - *Fruits (7):* Apple, Banana, Mango, Grapes, Orange, Papaya, Watermelon
  - *Flowers (5):* Rose, Jasmine, Marigold, Chrysanthemum, Lotus
  - *Grains & Cereals (5):* Rice, Wheat, Maize, Ragi, Jowar
  - *Pulses & Legumes (4):* Toor Dal, Green Gram, Black Gram, Chickpeas
  - *Spices & Other Produce (4):* Turmeric, Ginger, Garlic, Coriander
- **Demo Account Limits:** Up to `10` per role, `30` total accounts; globally unique 10-digit mobile numbers.
- **Stock & Inventory Guarantees:**
  - Submitting a Purchase Request does **not** reserve stock (`stockReserved: false`).
  - Acceptance / confirmation re-verifies remaining available kg (`totalKg - combinedCommittedKg - reservedBuyerKg`) and reserves stock (`stockReserved: true`).
  - Cancelling or rejecting releases reserved stock (`stockReserved: false`).
  - Listings/estimates/combined offerings with active Buyer commitments cannot be deleted.

---

## 7. Security, Privacy & Honest Demo Limitations

- **API Key Protection:** `GEMINI_API_KEY` is read exclusively in backend `.env` (`backend/src/config/env.js`), never sent to the browser or committed to `.env.example`.
- **Browser-Local Demo Scope:** Accounts, listings, orders, and images persist in the local browser (`localStorage` + `IndexedDB`) and are **not** synced across devices.
- **Authentication Scope:** Demo passwords and sessions are browser-local for demonstration only (not production password hashing or SMS OTP verification).
- **Deferred Production Features:** Cloud PostgreSQL/Supabase persistence, signed object storage, payment gateway, logistics dispatch, native push notifications, and BHASHINI dynamic chat translation.

---

## 8. How to Run & Verify Locally

1. **Frontend (Required for ES Modules + JSON translations):**
   - Serve `frontend/` over HTTP (e.g., VS Code Live Server or `node serve-frontend.mjs` at `http://127.0.0.1:4173`), then open `index.html`.
2. **Backend (Optional for onboarding/Buyer; Required for Gemini `/api/produce/identify`):**
   - Configure root `.env` with `GEMINI_API_KEY` and `GEMINI_MODEL` (see `.env.example`).
   - Run `cd backend; npm install; npm run dev` (listens on `http://localhost:3000`; health check at `/api/health`).
3. **Verification Coverage:**
   - **Backend:** ESLint clean + `6/6` Node unit/HTTP tests passing (`produceIdentify.test.js`, mocked `@google/genai` SDK).
   - **Frontend Unit Suites:** Onboarding & `867`-key parity (`verify.mjs`), Small Farmer catalogue/storage (`verify-produce.mjs`), Farmer farms/estimates/harvest/combined selling (`verify-farmer.mjs`), and Buyer 50 km/Bulk/negotiation/stock-reservation (`verify-buyer.mjs`).
   - **End-to-End Browser QA:** Verified across all three portals (`375x812`, `768x1024`, `1366x900`) with `0` console errors, `0` failed HTTP requests, and `0` Supabase network calls. Live Gemini photo recognition with a real API key requires configuring a user `GEMINI_API_KEY` in `.env`.
