# KrishiConnect – Tech Stack and Architecture

## 1. Architectural Overview

KrishiConnect separates presentation, browser-local demo persistence, and AI backend processing across four directories:

1. **`frontend/`**: Static HTML5, CSS3, and native ES6 JavaScript modules implementing:
   - Shared multilingual onboarding (`index.html`, `pages/*.html`)
   - **Small Farmer Portal** (`small-farmer/`): Sell Produce + My Produce CRUD + confirmed Farm Location + Buyer Offers & Orders
   - **Farmer Portal** (`farmer/`): Multi-Farm Management, Multi-Farm Sell Produce, Pre-Harvest Grade-Wise Estimation, Individual & Same-Farmer Multi-Farm Combined Selling, My Produce Management, Harvest Management, Buyer Offers & My Orders, and Profile
   - **Unified Buyer Portal** (`buyer/`): Buyer Dashboard, Nearby Produce (`<= 50 km`), Bulk Produce (Karnataka/statewide), Search & Filters, Produce Details + Request to Buy, Negotiations & My Orders, In-App Notifications, and Profile
2. **`backend/`**: Node.js + Express.js ES module server providing:
   - `GET /api/health`
   - `POST /api/produce/identify` (multipart memory upload + `@google/genai` vision recognition)
3. **`database/`**: Reserved directory structure (`schema/`, `migrations/`, `seed/`) for future PostgreSQL/Supabase persistence.
4. **`documentation/`**: Architecture, workflow, translation, and implementation status documentation (plus root `pptreadme.md` for presentation/report summary).

---

## 2. Technology Stack Breakdown

### Frontend Technologies
- **HTML5 & CSS3**: Semantic pages styled with shared `base.css`, `onboarding.css`, `forms.css`, `dashboard.css`, Small Farmer `sell-produce.css`, Farmer `farmer.css`, and Buyer `buyer.css`.
- **JavaScript ES6 Modules**: Zero-bundler native browser ES modules.
- **JSON Dictionaries**: `frontend/shared/translations/{en,kn,hi}.json` (**867** matching keys).
- **Browser `localStorage` + `IndexedDB`**:
  - `localStorage` holds structured demo records (accounts, sessions, Small Farmer listings, Farmer farms/estimates/combined listings/harvest logs, Buyer purchase requests/negotiations/notifications/filter preferences).
  - Small Farmer images use `KrishiConnectProduceDB` (`produceImages`); Farmer farm/produce images use `KrishiConnectFarmerMediaDB` (`farmerImages`).
  - Buyer portal reads images read-only via `loadMarketplaceImageUrl()` without duplicating blobs.

### Backend Technologies
- **Node.js & Express.js (`backend/src/app.js`)**: HTTP server with CORS, JSON parsing, and centralized error handling (`errorHandler.js`).
- **Multer (`backend/src/routes/produce.routes.js`)**: `multer.memoryStorage()` limiting uploads to 1 file under `8 MB` (`image` field).
- **Google Gemini SDK (`@google/genai`)**: Called exclusively from `backend/src/services/geminiProduce.service.js` using `env.geminiApiKey` and `env.geminiModel`.
- **Preserved Infrastructure (Unused in Demo)**: `backend/src/config/supabase.js` and `@supabase/supabase-js` remain intact without being connected.

---

## 3. File Responsibilities

### Shared Onboarding & Components (`frontend/shared/js/`)
- `onboarding/storage.js`: Demo accounts (`10`/role, `30` total), safe profile updates (`updateDemoAccountProfile`), global mobile uniqueness, sessions, language, and draft persistence.
- `onboarding/language.js`: Translation loader, `<html lang>` updater, `[data-i18n*]` translator, `t(key, params)` with English fallback.
- `onboarding/navigation.js`: Relative root prefix resolution across directory depths (`./`, `../`, `../../`) and role validation (`small-farmer`, `farmer`, `buyer`).
- `onboarding/validation.js` & `onboarding/authentication.js`: Onboarding form validation, login, logout, and `requireRoleSession()` guard.
- `services/api-client.js`: `apiRequest()` and `apiUploadFormData()` (with timeout and `ApiError` propagation).
- `components/portal-dashboard.js`: Shared dashboard renderer supporting `onDashboardRender` hooks used by Small Farmer and Farmer dashboards.
- `components/seller-offers.js`: Shared Seller Offer & Order response panel used on Small Farmer Dashboard and Farmer `buyer-offers.html` / `my-orders.html`.

### Small Farmer Portal (`frontend/small-farmer/`)
- `produce-catalogue.js` (6 categories, 34 crops), `produce-storage.js` (listings + IndexedDB + optional `farmLocation` + active buyer reservation deletion guard), `sell-produce-shared.js`, `sell-produce.js`, `identify-produce.js`, `produce-details.js`, `review-submit.js`, `dashboard.js` (My Produce + Seller Offers).

### Farmer Portal (`frontend/farmer/`)
- `css/farmer.css`, `js/farmer-catalogue.js`, `js/farm-storage.js`, `js/farmer-produce-storage.js` (with active buyer reservation deletion guard), `js/farmer-shared.js`, `js/farms.js`, `js/sell-produce.js`, `js/identify-produce.js`, `js/pre-harvest-estimation.js`, `js/farmer-review-submit.js`, `js/combined-selling.js`, `js/my-produce.js`, `js/harvest-management.js`, `js/dashboard.js`, `js/future-pages.js` (Profile + live `buyer-offers` / `my-orders` + upcoming `earnings`).

### Unified Buyer Portal (`frontend/buyer/`)
- `css/buyer.css`: Mobile-first green+white theme, 4-item mobile bottom bar + desktop top nav, header notification bell badge, marketplace cards, tabs, filter panel, order status chips, negotiation timeline, and notification cards.
- `js/buyer-storage.js`: Manages `krishiconnect_purchase_requests`, `krishiconnect_buyer_notifications`, `krishiconnect_buyer_filter_state`, and `getReservedBuyerKgForListing()`.
- `js/location-matcher.js`: Offline coordinate table for Karnataka districts/taluks and 6-digit PIN prefixes + `haversineKm()` enforcing the strict `NEARBY_MAX_RADIUS_KM = 50` check between confirmed `listing.farmLocation` and Buyer's registered address.
- `js/marketplace-service.js`: Read-only adapters reading Small Farmer & Farmer `localStorage` across accounts, `ensureMultilingualCropSearchIndex()` (`en`/`kn`/`hi`), `filterAndSortListings()`, `getBulkCropSummaries()`, `getLiveListingAvailabilityKg()`, and `loadMarketplaceImageUrl()`. Prevents combined-listing double-counting and separates Expected Pre-Harvest Supply from Confirmed Stock.
- `js/purchase-requests.js`: Validates required quantity against live available kg, optional expected price, pickup/delivery preference, and creates non-reserving purchase requests (`stockReserved: false`).
- `js/negotiations.js`: Shared Buyer-Seller state machine (`sellerAcceptRequest`, `sellerRejectRequest`, `sellerSendCounteroffer`, `buyerAcceptCounteroffer`, `buyerRejectCounteroffer`, `buyerSubmitCounteroffer`, `confirmAcceptedOrder`, `completeConfirmedOrder`, `cancelOrderOrRequest`) reserving stock only upon acceptance/confirmation with live stock re-verification.
- `js/notifications.js`: Synchronizes deduplicated in-app notifications for new Nearby/Bulk listings and drives `notifications.html`.
- `js/buyer-shared.js`, `js/dashboard.js`, `js/nearby-produce.js`, `js/bulk-produce.js`, `js/produce-details.js`, `js/my-orders.js`, `js/profile.js`: UI page controllers.

---

## 4. Storage Keys & Future Database Migration

### All `localStorage` Keys
- **Onboarding:** `krishiconnect_demo_accounts`, `krishiconnect_demo_session`, `krishiconnect_language`, `krishiconnect_selected_role`, `krishiconnect_registration_draft`
- **Small Farmer:** `krishiconnect_small_farmer_produce`, `krishiconnect_sell_produce_draft`
- **Farmer:** `krishiconnect_farmer_farms`, `krishiconnect_farmer_estimates`, `krishiconnect_farmer_combined_listings`, `krishiconnect_farmer_harvest_logs`, `krishiconnect_farmer_sell_draft`, `krishiconnect_farmer_settings`
- **Buyer & Cross-Portal Orders:** `krishiconnect_purchase_requests`, `krishiconnect_buyer_notifications`, `krishiconnect_buyer_filter_state`

### Future Database Migration Considerations
Because all persistence sits behind dedicated service modules (`storage.js`, `produce-storage.js`, `farm-storage.js`, `farmer-produce-storage.js`, `buyer-storage.js`), migrating to PostgreSQL/Supabase requires:
1. Replacing `localStorage` service calls with REST endpoints backed by relational tables (`accounts`, `farms`, `produce_listings`, `produce_estimates`, `harvest_logs`, `combined_listings`, `purchase_requests`, `notifications`).
2. Replacing IndexedDB blob storage with signed cloud object storage uploads.
3. Enforcing server-side row-level authorization, transactional database row locks on stock reservation (`stockReserved`), server-side spatial distance queries (`PostGIS`), and real-time push/WebSocket notifications.
