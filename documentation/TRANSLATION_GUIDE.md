# KrishiConnect – Translation Guide

## 1. Overview

KrishiConnect supports three languages using project-owned JSON dictionaries:

| Language | Code | Translation File | Keys |
|---|---|---|---:|
| English | `en` | `frontend/shared/translations/en.json` | 992 |
| Kannada | `kn` | `frontend/shared/translations/kn.json` | 992 |
| Hindi | `hi` | `frontend/shared/translations/hi.json` | 992 |

All fixed UI text across onboarding, Small Farmer portal, Farmer portal, Shared Seller Offers, and **Unified Buyer Portal** is loaded from these files by `frontend/shared/js/onboarding/language.js`.

User-entered information (farmer/buyer names, farm names, addresses, varieties, quantities, prices, and negotiation messages) is **never translated**.

---

## 2. Canonical Identifiers & Multilingual Search

- Produce categories (`vegetables`, `fruits`, `flowers`, `grains_cereals`, `pulses_legumes`, `spices_other`) map to `produce.categories.<id>`.
- Crops (`tomato`, `onion`, `maize`, `ragi`, etc.) map to `produce.crops.<crop_id>`.
- The Buyer Portal preloads crop translations across all three languages (`ensureMultilingualCropSearchIndex()`) so a Buyer can search a crop name in English, Kannada, or Hindi regardless of which UI language is currently active.
- Changing languages updates `<html lang>` and the active DOM immediately via `onLanguageChange()` without losing unsaved drafts or session data.

---

## 3. Translation Key Sections

- `common`, `languages`, `welcome`, `roles`, `account`, `registration`, `review`, `success`, `dashboard`, `validation`, `errors`: Core onboarding and portal summaries.
- `produce`, `sellProduce`, `identifyProduce`, `produceDetails`, `reviewProduce`, `myProduce`, `produceErrors`: Shared crop catalogue and Small Farmer Sell Produce workflow (including `farmLocationHeading`, `farmLocationHint`, `useRegisteredAddress`).
- `farmerPortal`: Complete Farmer Portal keys (`nav`, `dashboard`, `stats`, `units`, `grades`, `conditions`, `visibility`, `harvestStatuses`, `listingStatuses`, `farms`, `sell`, `identify`, `estimation`, `review`, `combined`, `myProduce`, `harvest`, `offers`, `orders`, `earnings`, `profile`, `errors`).
- `sellerOffers`: Shared Seller Offer & Order response strings used across Small Farmer Dashboard and Farmer `buyer-offers.html` / `my-orders.html`.
- `buyerPortal`: Complete Unified Buyer Portal keys (`nav`, `common`, `dashboard`, `nearby`, `bulk`, `browse`, `filters`, `details`, `request`, `orderStatuses`, `orders`, `notifications`, `profile`, `errors`).
- `voiceAssistant`: Small Farmer & Farmer Native Gemini Live Voice Assistant UI controls, states, captions, and error messages.
- `priceEngine`: Farmer Price, Route & Profit Engine inputs, OSRM route status labels, missing-input guidance, and offer comparison labels.

---

## 4. Adding or Updating Translations

1. Add the new key to `en.json`, `kn.json`, and `hi.json` using simple, natural, farmer-friendly wording.
2. Keep identical nested key structures across all three JSON files and ensure no empty strings exist.
3. Run the translation audit script (`audit-keys.mjs` / `verify.mjs`) to verify 100% key parity across `en`, `kn`, and `hi` and zero missing keys in HTML/JS.

---

## 5. Future BHASHINI Integration Architecture (Not Connected)

**Current status:** BHASHINI is **not** connected or required in this phase. Fixed UI labels come from `en.json`, `kn.json`, and `hi.json`. In future marketplace phases (for user-written crop notes or buyer-farmer negotiation chat), a backend BHASHINI proxy service using `.env` credentials, an agricultural glossary, manual overrides, and response caching can be added without changing the JSON UI translation engine.
