# KrishiConnect Storage and Supabase Inspection Report

Inspection mode: **READ-ONLY**

No application source, browser storage, Supabase data, database schema, storage bucket, policy, environment file, or migration was modified.

## A. Overall storage architecture

KrishiConnect currently has two separate storage architectures:

1. **The active portal UI is browser-local.**
   - Accounts, sessions, registration drafts, language, selected role, produce, farms, estimates, harvest logs, combined listings, buyer requests, notifications, filter preferences, and settings are stored in browser LocalStorage.
   - Small Farmer and Farmer images are stored as Blob records in browser IndexedDB.
   - Buyer browsing reads seller LocalStorage records and IndexedDB image Blobs.
   - The current onboarding and portal UI does not call Supabase Auth or the Supabase business/image APIs.

2. **A Supabase-backed backend and migration path exists but is not wired into the current portal UI.**
   - Express `/api/auth/*`, `/api/business/*`, and `/api/business/images/*` routes exist.
   - Backend Supabase Auth, profile, business table, and Storage APIs are implemented.
   - `frontend/dev/browser-migration.js` is a developer-only migration utility that can move browser records to Supabase after a Supabase session is established.
   - The current registration, login, dashboard, listing, farm, and buyer pages do not import or call the Supabase frontend services.

### Active mechanisms

| Mechanism | Current active use |
|---|---|
| LocalStorage | Active demo accounts, session, onboarding, language, role, portal business data, buyer requests, notifications, filters, settings |
| SessionStorage | Flash notice; Supabase access token for the optional Supabase frontend API wrapper |
| IndexedDB | Small Farmer and Farmer image Blob storage |
| Supabase Auth | Backend endpoints exist; current UI does not call them |
| Supabase PostgreSQL | Schema/migrations exist; current UI does not call it |
| Supabase Storage | Backend image routes and migration utility exist; current UI does not call them |
| Backend memory | Voice token rate-limit map and OSRM route cache only |

No backend file-based application database was found.

## B. LocalStorage inventory

The exact application keys found in source are listed below.

| Storage key | Portal | Data type | Purpose | Write location/function | Read location/function | Data destination | Classification |
|---|---|---|---|---|---|---|---|
| `krishiconnect_demo_accounts` | Shared | Account | Demo account records, including plain-text demo password, address, role details, timestamps | `frontend/shared/js/onboarding/storage.js` → `createDemoAccount`, `updateDemoAccountProfile` | `getAccountsState`, `findAccountByMobile`, `findAccountById` | Local only in current UI | Demo-oriented; current UI active |
| `krishiconnect_demo_session` | Shared | Session | Current demo session account ID, role, name, mobile, login time | `storage.js` → `saveStoredSession` | `getStoredSession`, `getActiveAuthenticatedUser` | Local only | Demo-oriented; current UI active |
| `krishiconnect_language` | Shared | Settings | App UI language (`en`, `kn`, `hi`) | `storage.js` → `setStoredLanguage` | `getStoredLanguage` | Local only | Current app setting |
| `krishiconnect_selected_role` | Shared | Settings | Temporary selected portal role | `storage.js` → `setSelectedRole` | `getSelectedRole` | Local only | Current onboarding state |
| `krishiconnect_registration_draft` | Shared | Registration | Multi-step registration draft, including password and personal/address fields | `storage.js` → `saveRegistrationDraft`; `registration.js` syncs form input | `getRegistrationDraft`; `review.js` consumes it | Local only | Temporary demo draft |
| `krishiconnect_small_farmer_produce` | Small Farmer | Produce listings | Active/paused/closed Small Farmer listings and image IDs | `frontend/small-farmer/js/produce-storage.js` → `writeAllListings`, `submitProduceListings`, update/delete functions | `readListingsState`, `getListingsForAccount`, `getListingById` | Local only in current UI | Demo-oriented but current application data |
| `krishiconnect_sell_produce_draft` | Small Farmer | Draft | In-progress sell produce draft, account ID, items, image ID | `produce-storage.js` → `saveSellProduceDraft` | `getSellProduceDraft`; `clearSellProduceDraft` | Local only | Temporary current draft |
| `krishiconnect_farmer_farms` | Farmer | Farms | Farm metadata, location, area, crops, season, image ID | `frontend/farmer/js/farm-storage.js` → `writeAllFarms`, create/update/delete functions | `readFarmsState`, `getFarmsForAccount`, `getFarmById` | Local only in current UI | Demo-oriented but current application data |
| `krishiconnect_farmer_estimates` | Farmer | Produce estimates/listings | Pre-harvest estimates, actual harvest quantities, history, image ID | `frontend/farmer/js/farmer-produce-storage.js` → `readArray`/`writeArray`, submit/update/delete functions | `getEstimatesForAccount`, `getEstimateById` | Local only in current UI | Demo-oriented but current application data |
| `krishiconnect_farmer_combined_listings` | Farmer | Combined listings | Combined listing totals, contributions, status, image references | `farmer-produce-storage.js` → `readArray`/`writeArray`, create/update/delete functions | `getCombinedListingsForAccount` | Local only in current UI | Demo-oriented but current application data |
| `krishiconnect_farmer_harvest_logs` | Farmer | Harvest records | Incremental/completed harvest log records | `farmer-produce-storage.js` → `recordHarvestUpdate` writes through `writeArray` | `getHarvestLogsForAccount` | Local only in current UI | Demo-oriented but current application data |
| `krishiconnect_farmer_sell_draft` | Farmer | Draft | In-progress farmer sell/estimate draft, selected farms, items, image ID | `farmer-produce-storage.js` → `saveFarmerSellDraft` | `getFarmerSellDraft`, `clearFarmerSellDraft` | Local only | Temporary current draft |
| `krishiconnect_farmer_settings` | Farmer | Settings | Per-account harvest reminders and offer alerts | `farmer-produce-storage.js` → `saveFarmerSettings` | `getFarmerSettings` | Local only | Current app setting |
| `krishiconnect_purchase_requests` | Buyer/Seller shared | Orders/requests | Buyer purchase requests, negotiation history, agreed quantities/prices, reservation/status | `frontend/buyer/js/buyer-storage.js` → `readArray`/`writeArray`, `saveAllPurchaseRequests` | `getAllPurchaseRequests`, `getRequestsForBuyer`, `getRequestsForSeller` | Local only in current UI | Demo-oriented but current application data |
| `krishiconnect_buyer_notifications` | Buyer | Notifications | Per-buyer notification records, dedupe event key, read state | `buyer-storage.js` → `addNotificationIfUnique`, `markNotificationRead`, `markAllNotificationsRead` | `getNotificationsForUser`, `getUnreadNotificationCount` | Local only | Current app data |
| `krishiconnect_buyer_filter_state` | Buyer | Settings | Per-buyer, per-scope browse filter state | `buyer-storage.js` → `saveBuyerFilters` | `getSavedBuyerFilters` | Local only | Current app setting |

### SessionStorage keys

| Key | Purpose | Write/read |
|---|---|---|
| `krishiconnect_flash_notice` | One-time navigation notice | `storage.js` → `setFlashNotice` / `consumeFlashNotice` |
| `krishiconnect_supabase_access_token` | Optional Supabase access token for the frontend API wrapper | `api-client.js` → `setSupabaseAccessToken`, `getSupabaseAccessToken`, `clearSupabaseAccessToken` |

The access-token key is only used by optional Supabase frontend services. The current portal UI does not set it.

### Temporary/probe key

`__kc_storage_test__` is written and removed by `isStorageAvailable()` as a temporary LocalStorage availability probe. It is not application data.

### Actual shared-browser inspection

The currently shared browser page was inspected read-only at `http://localhost:4173`.

- LocalStorage contained one key: `krishiconnect_demo_accounts`.
- That key contained one array entry with role `small-farmer`.
- No `krishiconnect_demo_session` was present.
- SessionStorage was empty.
- No IndexedDB database was listed.

This proves only the currently shared browser state. It does not prove that another browser profile, device, or user has no additional data.

## C. IndexedDB inventory

### `KrishiConnectProduceDB` v1

- Object store: `produceImages`
- Key path: `imageId`
- Indexes: none declared
- Portal: Small Farmer
- Source: `frontend/small-farmer/js/produce-storage.js`
- Record shape:
  - `imageId`
  - `blob`
  - `mimeType`
  - `fileName`
  - `size`
  - `createdAt`
- Functions:
  - `openProduceDatabase`
  - `saveProduceImageBlob`
  - `getProduceImageRecord`
  - `deleteProduceImageBlob`
  - `createStoredImageObjectUrl`
- Cleanup:
  - `clearSellProduceDraft` deletes an unreferenced draft image.
  - `deleteProduceListing` deletes an image if no remaining listing or draft references it.
  - Replacement flows also delete old images.

### `KrishiConnectFarmerMediaDB` v1

- Object store: `farmerImages`
- Key path: `imageId`
- Indexes: none declared
- Portal: Farmer
- Source: `frontend/farmer/js/farm-storage.js`
- Record shape:
  - `imageId`
  - `blob`
  - `mimeType`
  - `fileName`
  - `size`
  - `createdAt`
- Functions:
  - `openFarmerMediaDb`
  - `saveFarmerImageBlob`
  - `getFarmerImageRecord`
  - `deleteFarmerImageBlob`
  - `createFarmerImageObjectUrl`
- Cleanup:
  - `deleteFarmSafely` deletes the farm image Blob.
  - `deleteFarmerEstimateSafely` deletes an unreferenced estimate image.
  - Farm and sell-page replacement flows delete old Blobs.

### Buyer IndexedDB access

The Buyer portal does not create a separate database. `frontend/buyer/js/marketplace-service.js` → `loadMarketplaceImageUrl()` opens:

- `KrishiConnectProduceDB` / `produceImages`
- `KrishiConnectFarmerMediaDB` / `farmerImages`

It reads the Blob and creates a temporary object URL. It does not retrieve from Supabase Storage.

### Actual browser IndexedDB

The shared browser listed no IndexedDB databases. This does not prove that other browser profiles or devices contain no database.

## D. Supabase project configuration

### Project identity

- Project reference: `ljdiykojcpmouvjzrpjm`
- Organization: `iipswkmhcxegvaljxwwm`
- Project URL: `https://ljdiykojcpmouvjzrpjm.supabase.co`
- Supabase CLI project name: `KrishiConnect`
- The project is linked in `supabase/.temp/linked-project.json`.

No API key, access token, service-role key, or database password is included in this report.

### Frontend

There is no direct frontend `createClient()` initialization.

The frontend uses:

- `frontend/shared/js/services/supabase-auth.js` as a backend API wrapper.
- `frontend/shared/js/services/supabase-data.js` as a backend business API wrapper.
- `frontend/shared/js/services/api-client.js` for same-origin `/api/...` calls and sessionStorage access-token headers.

These frontend services are not imported by current registration, login, dashboard, listing, farm, buyer, or profile pages.

### Backend

- `backend/src/config/env.js` loads the root `.env`.
- `backend/src/config/supabase.js` creates:
  - A normal anon-key client via `getSupabaseClient()`.
  - An authenticated anon-key client with a user access token via `getAuthenticatedSupabaseClient()`.
- Required variables:
  - `SUPABASE_URL`
  - `SUPABASE_ANON_KEY`
- No service-role key is used or configured in source.
- Frontend and backend are configured for the same hosted project URL.

### Remote verification performed

- Supabase Auth endpoint connectivity check: **PASS (HTTP 200)**.
- Remote migration history check: all three local/remote migrations were present:
  - `20261221073921`
  - `20261221080031`
  - `20261221080454`
- A remote public-schema dump was attempted but could not run because Docker/Podman is unavailable in this environment.
- The remote PostgREST schema endpoint returned `401 Secret API key required` for the configured publishable key.

Therefore:

- The hosted project URL/Auth endpoint is reachable.
- The migration history is verified.
- Actual remote table metadata, bucket settings, bucket contents, and table contents remain unverified by this inspection.

## E. Supabase database inventory

The migrations define 13 public tables.

| Table | Purpose | Relevant columns/keys | Relationships | Current application use |
|---|---|---|---|---|
| `profiles` | Supabase Auth-linked KrishiConnect profile | `id` UUID PK; `auth_user_id` unique FK to `auth.users.id`; `legacy_id` unique; `role`; `full_name`; `mobile`; `email`; `address`; `role_details` | Auth user -> profile | Backend `/api/auth/profile` and business auth middleware; current UI not calling |
| `farms` | Farmer farms | `id`; `owner_profile_id`; `farm_code`; `name`; `location`; `area`; `area_unit`; `management_type`; `crops`; dates; `image_id` | Owner profile | Business API resource `farms`; browser migration utility |
| `produce_listings` | Small Farmer listings | `id`; `owner_profile_id`; category/crop; quantity/unit/grade; price; selling preference; location; status | Owner profile | Business API resource `produce`; browser migration utility |
| `produce_images` | Image metadata and object reference | `id`; `owner_profile_id`; `listing_id`; `farm_id`; `harvest_estimate_id`; bucket/object path; file/mime/size | Owner profile; listing/farm/estimate | Image API and browser migration utility |
| `harvest_estimates` | Farmer estimates/individual listings | `id`; `owner_profile_id`; `farm_id`; crop/quantity/grades; actual harvest/sold quantities; visibility/status; `image_id`; history | Owner profile; farm; optional image | Business API resource `estimates`; browser migration utility |
| `harvest_logs` | Farmer actual harvest updates | `id`; `owner_profile_id`; `estimate_id`; `farm_id`; quantities; status/date | Owner profile; estimate; farm | Business API resource `harvest_logs`; browser migration utility |
| `combined_listings` | Farmer combined listings | `id`; `owner_profile_id`; crop/totals/grades/dates/visibility/status | Owner profile | Business API resource `combined`; browser migration utility |
| `combined_listing_contributions` | Farm contributions to combined listings | `id`; `combined_listing_id`; `estimate_id`; `farm_id`; quantity/grade breakdown | Combined listing; estimate; farm | Business API resource `combined_contributions`; browser migration utility |
| `buyer_requests` | Buyer requests and negotiations | `id`; buyer/seller profile IDs; listing-kind references; quantities/prices; status; reservation; latest offer | Buyer/seller profiles; exactly one listing reference | Business API resource `requests`; browser migration utility |
| `offers` | Negotiation offer rows | `id`; `request_id`; `actor_profile_id`; actor role/action/quantity/price/message | Request; actor profile | Business API resource configured, but current UI/migration does not use |
| `orders` | Confirmed/completed/cancelled orders | `id`; `request_id` unique; buyer/seller profile IDs; agreed quantities/prices/status/dates | Request; buyer/seller profiles | Business API resource configured, but current UI/migration does not use |
| `order_items` | Order line items | `id`; `order_id`; listing-kind reference; quantity/unit/price | Order; listing reference | Business API resource configured, but current UI/migration does not use |
| `notifications` | Per-profile notifications | `id`; `owner_profile_id`; event key/type/title/body/params/link/ref/read | Owner profile | Business API resource `notifications`; browser migration utility |

### Schema relationships

- `profiles.auth_user_id` uniquely links to `auth.users.id`.
- `farms.owner_profile_id` -> `profiles.id`.
- `produce_listings.owner_profile_id` -> `profiles.id`.
- `harvest_estimates.owner_profile_id` -> `profiles.id`; `farm_id` -> `farms.id`.
- `harvest_logs.owner_profile_id` -> `profiles.id`; `estimate_id` -> `harvest_estimates.id`; `farm_id` -> `farms.id`.
- `combined_listings.owner_profile_id` -> `profiles.id`.
- `combined_listing_contributions.combined_listing_id` -> `combined_listings.id`; `estimate_id` -> `harvest_estimates.id`; `farm_id` -> `farms.id`.
- `buyer_requests.buyer_profile_id/seller_profile_id` -> `profiles.id`; exactly one of `produce_listing_id`, `harvest_estimate_id`, or `combined_listing_id` is required by a check constraint.
- `offers.request_id` -> `buyer_requests.id`; `actor_profile_id` -> `profiles.id`.
- `orders.request_id` -> `buyer_requests.id` unique; buyer/seller profile IDs -> `profiles.id`.
- `order_items.order_id` -> `orders.id`; one listing reference is present.
- `notifications.owner_profile_id` -> `profiles.id`.

### RLS and database functions

The migration enables RLS on all application tables. Policies use `auth.uid()`, `profiles.auth_user_id`, and trusted role checks.

Notable database functions:

- `public.current_profile_role()`
- `public.set_updated_at()`
- `public.prevent_profile_identity_change()`
- `public.quantity_to_kg()`
- `public.reserve_buyer_request_stock()` (security invoker)

The remote actual policy metadata was not dumped. The migration SQL is the source proof for the policy definitions.

### Tables used by current UI

The current portal UI uses browser LocalStorage for all business data. No current portal page imports `supabase-data.js` or calls `/api/business/*`.

The browser migration utility is the only frontend code that uses the business API resources.

## F. Supabase Auth and registration workflow

### Current registration UI

The current registration workflow is identical for Small Farmer, Farmer, and Buyer:

1. `frontend/pages/registration.html`
2. `frontend/shared/js/onboarding/registration.js`
3. `frontend/shared/js/onboarding/review.js`
4. `frontend/shared/js/onboarding/storage.js`
5. `frontend/shared/js/onboarding/authentication.js`

The final confirm button calls:

- `createDemoAccount(...)`
- `startDemoSession(...)`
- `clearRegistrationDraft()`

It does **not** call:

- `signUpSupabaseUser()`
- `loginSupabaseUser()`
- `createSupabaseProfile()`

### Current registration result by portal

| Portal | Supabase Auth user | Supabase profile table | Current storage category |
|---|---|---|---|
| Small Farmer | No, current UI does not call signUp | No, current UI does not call profile endpoint | A. Browser LocalStorage only |
| Farmer | No, current UI does not call signUp | No, current UI does not call profile endpoint | A. Browser LocalStorage only |
| Buyer | No, current UI does not call signUp | No, current UI does not call profile endpoint | A. Browser LocalStorage only |

### Backend Supabase Auth endpoints that exist

`backend/src/controllers/auth.controller.js` implements:

- `POST /api/auth/signup`
  - Calls `getSupabaseClient().auth.signUp({ email, password })`.
  - Returns `userId`, access token, refresh token, and email-confirmation state.
- `POST /api/auth/login`
  - Calls `auth.signInWithPassword({ email, password })`.
  - Returns access/refresh tokens and user ID.
- `POST /api/auth/profile`
  - Requires a valid access token.
  - Inserts `profiles` with `auth_user_id`, role, name, mobile, email, address, and role details.

The backend uses the anon key plus a user access token for profile insert. It does not use a service-role key.

### Login

Current UI login:

- `frontend/shared/js/onboarding/account.js`
- `frontend/shared/js/onboarding/authentication.js`
- `loginDemoUser(...)`

It compares the entered mobile/password to `krishiconnect_demo_accounts` and creates `krishiconnect_demo_session`.

It does not call Supabase Auth sign-in.

### Registration failure behavior

- Current UI registration failures are LocalStorage/account-limit/validation failures.
- Supabase signup/profile failures cannot make the current UI fail because the current UI never calls Supabase.
- The backend endpoints return structured errors for invalid input, signup failure, login failure, invalid role, and profile insert failure.
- The current UI can therefore show a successful demo registration even if Supabase is unavailable.

### Duplicate mobile checks

- Current UI checks duplicate mobile only inside `krishiconnect_demo_accounts`.
- Supabase `profiles.mobile` is not unique in the migration.
- Supabase Auth signUp uses email/password only.
- There is no backend mobile uniqueness check.

### Auth/profile link

The backend profile endpoint correctly sets `profiles.auth_user_id` from the verified Supabase Auth user ID. The profile insert is not an upsert. A second profile insert for the same auth user would violate the unique `auth_user_id` constraint and return `PROFILE_CREATE_FAILED`.

### Supabase Dashboard verification locations

To verify a future/new Supabase registration manually:

1. **Authentication → Users**
   - Confirm the email/user exists.
   - Compare the user UUID with the profile row.
2. **Table Editor → public.profiles**
   - Filter `auth_user_id` to the Auth user UUID.
   - Confirm `role`, `full_name`, `mobile`, `email`, `address`, and `role_details`.
3. **Table Editor → public.farms**, `produce_listings`, `harvest_estimates`, `buyer_requests`, etc.
   - Confirm `owner_profile_id`, `buyer_profile_id`, or `seller_profile_id` points to the profile UUID.
4. **Storage → Buckets**
   - Confirm both private bucket names and object paths.

The current UI registration cannot be proven to create any of those remote records because it never calls Supabase.

## G. Supabase Storage and image lifecycle

### Bucket definitions in migrations

| Bucket | Public | Limit | Allowed MIME types | Purpose |
|---|---|---|---|---|
| `krishiconnect-small-farmer-images` | No/private | 8 MiB | JPEG, PNG, WebP | Small Farmer listing images |
| `krishiconnect-farmer-images` | No/private | 8 MiB | JPEG, PNG, WebP | Farmer farm/estimate images |

Actual remote bucket existence/settings were not independently confirmed by a Storage API inspection.

### Object paths

- Small Farmer: `small-farmer/{auth_user_id}/{listing_id}/{image_id}`
- Farmer: `farmer/{auth_user_id}/{farm_id}/{image_id}`

### Storage policies

The migration creates owner policies for authenticated users:

- Owner select/insert/update/delete.
- Folder's second segment must equal `auth.uid()`.
- Role checks require `small-farmer` or `farmer`.
- Buyer select is allowed only when:
  - Small Farmer object is linked through `produce_images` to an active `produce_listings` row.
  - Farmer object is linked through `produce_images` to an active/eligible `harvest_estimates` row.

### Backend image API

`backend/src/controllers/images.controller.js` implements:

- `POST /api/business/images`
  - Requires authenticated Supabase user/profile.
  - Accepts one image in memory.
  - Limit: 8 MiB.
  - Validates declared MIME and magic bytes.
  - Uploads to private bucket.
  - Inserts `produce_images` metadata.
  - If metadata insert fails after upload, returns an orphan object descriptor in the error.
- `GET /api/business/images/:id/signed-url`
  - Reads metadata.
  - Creates a one-hour signed URL.
- `DELETE /api/business/images/:id`
  - Removes the storage object first.
  - Deletes metadata second.

No public URL generation is used.

### Current Small Farmer image lifecycle

1. User selects camera/gallery image.
2. Browser previews it using a temporary object URL.
3. `saveProduceImageBlob()` stores the Blob in `KrishiConnectProduceDB/produceImages`.
4. Listing metadata stores `imageId` in `krishiconnect_small_farmer_produce`.
5. Current UI does not upload to Supabase Storage.
6. Buyer reads the Blob from IndexedDB and creates a temporary object URL.

### Current Farmer image lifecycle

1. User selects a farm or produce image.
2. Browser previews it.
3. `saveFarmerImageBlob()` stores the Blob in `KrishiConnectFarmerMediaDB/farmerImages`.
4. Farm/estimate metadata stores `imageId` in LocalStorage.
5. Current UI does not upload to Supabase Storage.
6. Buyer reads the Blob from IndexedDB.

### Browser migration image lifecycle

`frontend/dev/browser-migration.js`:

1. Reads browser LocalStorage business records.
2. Reads both IndexedDB databases.
3. Requires an existing Supabase access token.
4. Creates/claims a profile.
5. Creates records in dependency order.
6. Uploads each local Blob through `/api/business/images`.
7. Inserts `produce_images` metadata through the backend.
8. Does not delete or modify source browser data.

This utility is not linked from the current UI.

### Image integrity risks

- A Supabase image upload that succeeds but metadata insert fails leaves an orphan storage object.
- A storage delete that succeeds but metadata delete fails leaves metadata pointing to a missing object.
- Local records can reference missing IndexedDB Blobs.
- Supabase metadata can reference missing storage objects.
- Current UI has no global orphan scan or reconciliation.

## H. Business data storage

| Data type | Current portal storage | Supabase table | Current UI Supabase-backed? |
|---|---|---|---|
| Small Farmer profile/account | `krishiconnect_demo_accounts` | `profiles` | No |
| Farmer profile/account | `krishiconnect_demo_accounts` | `profiles` | No |
| Buyer profile/account | `krishiconnect_demo_accounts` | `profiles` | No |
| Farms | `krishiconnect_farmer_farms` | `farms` | No |
| Small Farmer produce | `krishiconnect_small_farmer_produce` | `produce_listings` | No |
| Produce photographs | IndexedDB `KrishiConnectProduceDB` | `produce_images` + Storage bucket | No |
| Farmer photographs | IndexedDB `KrishiConnectFarmerMediaDB` | `produce_images` + Storage bucket | No |
| Pre-harvest estimates | `krishiconnect_farmer_estimates` | `harvest_estimates` | No |
| Harvest logs | `krishiconnect_farmer_harvest_logs` | `harvest_logs` | No |
| Combined listings | `krishiconnect_farmer_combined_listings` | `combined_listings` | No |
| Combined contributions | Embedded in combined listing records | `combined_listing_contributions` | No |
| Buyer requests/orders | `krishiconnect_purchase_requests` | `buyer_requests`, `orders`, `order_items` | No |
| Negotiation history | Embedded in purchase request records | `offers` | No |
| Notifications | `krishiconnect_buyer_notifications` | `notifications` | No |
| Buyer filters | `krishiconnect_buyer_filter_state` | No table in migration | Local only |
| Farmer settings | `krishiconnect_farmer_settings` | No table in migration | Local only |
| Language | `krishiconnect_language` | No table in migration | Local only |

The current UI's seller/buyer marketplace modules all read the browser-local records. The buyer portal does not call Supabase.

## I. Data flow diagrams

### Current registration flow

```text
Registration page
  -> registration.js saves draft to krishiconnect_registration_draft
  -> review.js validates draft
  -> createDemoAccount()
       -> krishiconnect_demo_accounts
  -> startDemoSession()
       -> krishiconnect_demo_session
  -> dashboard

No Supabase Auth call
No profiles insert
No remote account persistence
```

### Available but unused Supabase registration flow

```text
Frontend Supabase wrapper
  -> POST /api/auth/signup
  -> Supabase Auth signUp
  -> access token returned
  -> POST /api/auth/profile
  -> backend verifies access token
  -> INSERT public.profiles
  -> auth_user_id links to auth.users.id

The current portal UI does not invoke this flow.
```

### Current photograph flow

```text
Camera/gallery input
  -> browser preview object URL
  -> save*ImageBlob()
  -> IndexedDB Blob record
  -> LocalStorage listing/farm/estimate stores imageId
  -> Buyer reads IndexedDB and creates temporary object URL

No Supabase Storage upload
No produce_images metadata row
No signed URL
```

### Available browser migration photograph flow

```text
Browser LocalStorage + IndexedDB
  -> authenticated Supabase session required
  -> create/claim profiles row
  -> create business rows in dependency order
  -> POST /api/business/images
  -> backend validates image
  -> Storage upload
  -> INSERT produce_images metadata
  -> signed URL available through backend

Source browser data is not deleted.
```

## J. Duplication and cleanup risk

### Data that may be duplicated

- Local demo account + Supabase profile if browser migration/claiming has been used.
- Local business records + Supabase table rows after browser migration.
- Local IndexedDB image Blob + Supabase Storage object after browser migration.
- Local LocalStorage `imageId` + Supabase `produce_images` metadata.

The browser migration utility is designed to report duplicates and not delete source data, but it does not prove that a previous migration was complete.

### Orphan risks

- Supabase Storage object exists but `produce_images` metadata insert failed.
- `produce_images` metadata exists but Storage object is missing.
- Local listing/farm/estimate references an image ID missing from IndexedDB.
- Local account exists but no matching Supabase profile.
- Supabase profile exists but no matching LocalStorage account.
- Supabase request references a listing that no longer exists.

### Cleanup classification

| Item | Classification |
|---|---|
| `krishiconnect_demo_accounts` | **Uncertain ownership / preserve**. It is current demo storage, but a record may be old demo or current user data. |
| `krishiconnect_demo_session` | **Current application state** if present; actual shared browser has none. |
| `krishiconnect_language`, `krishiconnect_selected_role` | **Current settings/onboarding state**; preserve unless user confirms stale. |
| `krishiconnect_registration_draft` | **Temporary/uncertain**. It may be abandoned, but it can contain current unfinished registration data. Preserve until confirmed old. |
| `krishiconnect_small_farmer_produce` | **Current application data**. Preserve. |
| `krishiconnect_sell_produce_draft` | **Current draft / uncertain**. Preserve until confirmed abandoned. |
| `krishiconnect_farmer_farms` | **Current application data**. Preserve. |
| `krishiconnect_farmer_estimates` | **Current application data**. Preserve. |
| `krishiconnect_farmer_combined_listings` | **Current application data**. Preserve. |
| `krishiconnect_farmer_harvest_logs` | **Current application data**. Preserve. |
| `krishiconnect_farmer_sell_draft` | **Current draft / uncertain**. Preserve until confirmed abandoned. |
| `krishiconnect_farmer_settings` | **Current settings**. Preserve. |
| `krishiconnect_purchase_requests` | **Current application data**. Preserve. |
| `krishiconnect_buyer_notifications` | **Current application data**. Preserve. |
| `krishiconnect_buyer_filter_state` | **Current settings**. Preserve. |
| `KrishiConnectProduceDB` | **Current application data**. Preserve. Actual shared browser has no database. |
| `KrishiConnectFarmerMediaDB` | **Current application data**. Preserve. Actual shared browser has no database. |
| Supabase Auth users/profiles/tables/buckets | **Supabase-backed data**. Preserve. |
| `krishiconnect_supabase_access_token` | **Current optional Supabase session** if present; sessionStorage only. |
| `krishiconnect_flash_notice` | **Ephemeral**. Safe to clear only if stale, but not needed for cleanup. |

## K. Unverified information

The following remain unverified:

- Actual remote table row contents.
- Actual remote Auth user contents.
- Actual remote profile/account linkage for a newly registered account.
- Actual remote bucket existence/settings beyond migration definitions.
- Actual remote Storage object contents or orphan objects.
- Actual browser LocalStorage/IndexedDB in other browser profiles, devices, or user accounts.
- Whether a previous browser migration completed or partially completed.
- Whether a remote Supabase profile has a matching legacy browser account.
- Whether a remote Storage object has a matching `produce_images` row.
- Whether a `produce_images` row has a matching Storage object.

The remote public-schema dump could not run because Docker/Podman is unavailable. The PostgREST schema endpoint rejected the configured publishable key because it requires a secret API key for that endpoint.

## L. Recommended safe next steps

1. **Verify current account persistence**
   - Do not create an account.
   - In Supabase Dashboard, check Authentication → Users.
   - Check Table Editor → `public.profiles`.
   - Confirm whether the current browser demo account has any matching Auth user/profile.

2. **Verify new account persistence before changing UI**
   - Use a separately approved test account only if the user authorizes it.
   - Confirm `auth.users.id` equals `profiles.auth_user_id`.
   - Confirm `profiles.role` matches the intended portal.
   - Confirm no duplicate profile is created.

3. **Verify image uploads and references**
   - In Storage → Buckets, confirm both private buckets.
   - In Table Editor → `produce_images`, compare `bucket_id/object_path` to bucket objects.
   - Check for orphan objects and missing object references.

4. **Identify old browser demo records**
   - Export/read the current browser's LocalStorage key inventory only.
   - Compare `accountId` ownership across:
     - `krishiconnect_demo_accounts`
     - `krishiconnect_small_farmer_produce`
     - `krishiconnect_farmer_farms`
     - `krishiconnect_farmer_estimates`
     - `krishiconnect_farmer_combined_listings`
     - `krishiconnect_purchase_requests`
   - Confirm the account owner before deleting any record.

5. **Remove only confirmed old demo data**
   - Start with abandoned registration drafts and flash notices.
   - Do not remove account, listing, farm, estimate, request, notification, or image data until ownership and Supabase linkage are verified.
   - Never clear all LocalStorage or IndexedDB.

6. **Preserve current account/business data**
   - Keep LocalStorage and IndexedDB records until a verified Supabase copy exists.
   - Keep Supabase Auth users, profiles, table rows, and Storage objects until a verified backup/reconciliation is complete.

## M. Files inspected

Key source files inspected:

- `frontend/shared/js/onboarding/storage.js`
- `frontend/shared/js/onboarding/authentication.js`
- `frontend/shared/js/onboarding/account.js`
- `frontend/shared/js/onboarding/registration.js`
- `frontend/shared/js/onboarding/review.js`
- `frontend/shared/js/onboarding/navigation.js`
- `frontend/shared/js/services/api-client.js`
- `frontend/shared/js/services/supabase-auth.js`
- `frontend/shared/js/services/supabase-data.js`
- `frontend/dev/browser-migration.js`
- `frontend/small-farmer/js/produce-storage.js`
- `frontend/farmer/js/farm-storage.js`
- `frontend/farmer/js/farmer-produce-storage.js`
- `frontend/buyer/js/buyer-storage.js`
- `frontend/buyer/js/marketplace-service.js`
- `frontend/buyer/js/purchase-requests.js`
- `frontend/buyer/js/negotiations.js`
- `frontend/buyer/js/notifications.js`
- `backend/src/config/env.js`
- `backend/src/config/supabase.js`
- `backend/src/controllers/auth.controller.js`
- `backend/src/controllers/business.controller.js`
- `backend/src/controllers/images.controller.js`
- `backend/src/middleware/auth.middleware.js`
- `backend/src/services/business.service.js`
- `backend/src/routes/auth.routes.js`
- `backend/src/routes/business.routes.js`
- `backend/src/routes/images.routes.js`
- `backend/src/app.js`
- `backend/scripts/check-supabase-connection.js`
- `supabase/migrations/20261221073921_create_krishiconnect_core.sql`
- `supabase/migrations/20261221080031_tighten_krishiconnect_rls_and_stock.sql`
- `supabase/migrations/20261221080454_fix_storage_bucket_predicates.sql`
- `supabase/.temp/project-ref`
- `supabase/.temp/linked-project.json`
- `documentation/SUPABASE_MIGRATION.md`
