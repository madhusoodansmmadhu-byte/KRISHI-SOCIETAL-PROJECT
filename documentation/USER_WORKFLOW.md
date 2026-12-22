# KrishiConnect – User Workflow Guide

This document describes the complete user workflows across **Multilingual Onboarding**, **Small Farmer Portal**, **Farmer Portal**, and the **Unified Buyer Portal**.

---

## Part 1: Onboarding & Authentication Workflow

1. **Welcome & Language Selection (`frontend/index.html`)**: Select English (`en`), ಕನ್ನಡ (`kn`), or हिन्दी (`hi`).
2. **Role Selection (`frontend/pages/role-selection.html`)**: Choose strictly one portal: **Small Farmer**, **Farmer**, or **Buyer** (no Admin role exists).
3. **Login or Create Account (`frontend/pages/account.html`)**: Existing demo login remains available as a controlled fallback. New secure authentication uses Supabase Auth; existing demo accounts require explicit account claiming or re-registration. Demo passwords are never migrated.

---

## Part 2: Small Farmer Portal Workflow

1. **Small Farmer Dashboard (`frontend/small-farmer/index.html`)**: Displays **Sell Produce**, **My Produce**, **Buyer Offers & Orders** (`#kc-sf-offers-section`), and **Account Summary**.
2. **Sell Produce (`small-farmer/pages/sell-produce.html`)**: Take Photo, Upload from Gallery (JPEG/PNG/WEBP ≤ 8 MB, `POST /api/produce/identify` Gemini AI), or Select Produce Manually across 6 categories and 34 crops.
3. **Identify & Confirm (`small-farmer/pages/identify-produce.html`)**: Confirm, correct, remove, or add crops manually.
4. **Produce Details (`small-farmer/pages/produce-details.html`)** & **Review & Submit (`small-farmer/pages/review-submit.html`)**: Enter quantity, unit, grade, optional harvest date/price, selling preference (`Sell Individually` or `Open to Collective Selling`), and optional **Confirmed Farm Location** (`village`, `taluk`, `district`, `state`, `pinCode` or one-click `"Use My Registered Address"`), then publish immediately as `active`.
5. **Respond to Buyer Requests (`small-farmer/index.html#kc-sf-offers-section`)**: Accept requests (reserves stock), send counteroffers, reject, mark confirmed orders as Completed, or cancel. Deletion of a listing with an active reserved Buyer order is blocked.

---

## Part 3: Farmer Portal Workflows

All Farmer pages require `requireRoleSession("farmer")`.

1. **Farmer Dashboard (`frontend/farmer/index.html`)**: Displays 8 live computed stats, 6 quick actions, overview panels, and live **Buyer Offers & Orders** counts.
2. **My Farms Management (`farmer/pages/my-farms.html`)**: Add, view, search, edit, and safely delete multiple farms per Farmer account (`Owned`, `Leased`, `Managed`).
3. **Sell Produce & Pre-Harvest Estimation (`sell-produce.html` → `identify-produce.html` → `estimate-produce.html` → `review-submit.html`)**: Select one or multiple farms, use Gemini AI or manual selection, enter grade-wise pre-harvest estimates (`sum(grades) === total`), expected harvest dates, crop condition, optional price/kg, and visibility (`Publish immediately` or `Keep private until harvest`).
4. **Combined Selling Across Same Farmer's Farms (`farmer/pages/combined-selling.html`)**: Combine the same crop across 2+ farms belonging to the same Farmer account, converting mixed units (`kg`, `quintal`, `tonne`), preserving farm-wise contributions and grade totals, and blocking duplicate commitments.
5. **My Produce (`farmer/pages/my-produce.html`) & Harvest Management (`farmer/pages/harvest-management.html`)**: Filter Individual and Combined listings, edit estimates, pause/reactivate/close, view history, and record actual full/partial harvests while preserving original pre-harvest estimates.
6. **Buyer Offers (`farmer/pages/buyer-offers.html`) & My Orders (`farmer/pages/my-orders.html`)**: Accept, counteroffer, reject, confirm, complete, or cancel incoming Buyer requests for individual and combined listings. Active Buyer commitments prevent accidental deletion of estimates or combined listings.
7. **Earnings & Profit (`earnings.html`)** & **Profile (`profile.html`)**: Honest empty state for future settlement/expenses; persisted notification preferences.

---

## Part 4: Unified Buyer Portal Workflow

All Buyer pages require `requireRoleSession("buyer")`. One Buyer account seamlessly accesses both **Nearby Produce** and **Bulk Produce**.

1. **Buyer Dashboard (`frontend/buyer/index.html`)**:
   - **Header**: Welcome message, Buyer name, registered location, **Edit Profile** shortcut, and **Notifications** bell icon with unread count.
   - **Nearby Produce Card**: Live eligible count within 50 km + **Explore** CTA.
   - **Bulk Produce Card**: Live eligible statewide count + **Explore** CTA.
   - **Recent Purchase Requests & Orders**: Latest buyer requests/orders with **View All** link (or clean empty state).
   - **Recently Added Produce**: Latest eligible listings sorted by actual creation/update timestamp.
2. **Nearby Produce (`buyer/pages/nearby-produce.html`)**:
   - Discovers active Small Farmer listings (`Individual` and `Collective`) strictly within **50 km** between the confirmed `listing.farmLocation` and the Buyer's registered address.
   - Excludes listings with missing `farmLocation` or distance `> 50 km`; prompts Buyer to update address if incomplete.
3. **Bulk Produce (`buyer/pages/bulk-produce.html`)**:
   - Discovers eligible Farmer individual farm listings and same-Farmer multi-farm combined listings across Karnataka without double-counting combined contributions.
   - Clearly separates **Expected Pre-Harvest Supply** from **Confirmed Stock**, and offers a collapsible crop-wise available quantity summary.
4. **Search & Single Filter Panel**:
   - Search by crop name in English, Kannada, or Hindi across all UI languages.
   - Click **Filter** to filter by category, grade, minimum quantity (`kg`, `Quintal`, `Tonne`), village/taluk/district/state, harvest vs expected date, fixed vs negotiable price range, and sort order (`Latest`, `Highest/Lowest Qty`, `Lowest/Highest Price`, `Nearest`, `Earliest Harvest`).
5. **Produce Details & Request to Buy (`buyer/pages/produce-details.html`)**:
   - Inspect images, confirmed vs expected stock, grade breakdown, farmer/farm location & distance (or combined farm-wise contributions).
   - Fill **Request to Buy**: Required Quantity, Optional Expected Price (blank allowed for farmer counteroffer), Pickup/Delivery preference, and optional message → **Review** → **Confirm & Send Request** (`stockReserved: false`).
6. **My Orders & Negotiations (`buyer/pages/my-orders.html`)**:
   - Filter by status (`Pending`, `Counteroffer`, `Accepted`, `Confirmed`, `Completed`, `Cancelled / Rejected`).
   - Respond to Seller counteroffers (**Accept Counteroffer**, **Send Another Offer**, **Reject**), confirm accepted orders, cancel orders (releasing reserved stock), and inspect the timestamped **Negotiation Timeline**.
7. **In-App Notifications (`buyer/pages/notifications.html`)**:
   - View deduplicated alerts for relevant Nearby/Bulk listings, farmer accept/reject/counteroffer responses, and order state updates; mark individual items or all items as read.
8. **Buyer Profile (`buyer/pages/profile.html`)**:
   - Update full name, email, registered address (used for 50 km Nearby matching), and Buyer type/business details; logout cleanly.
