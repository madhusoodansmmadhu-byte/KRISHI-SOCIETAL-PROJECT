/**
 * Offline geographic coordinate reference & Haversine distance calculator
 * for KrishiConnect Nearby Produce (50 km eligibility radius).
 *
 * Rules:
 * - Uses only explicit farm location on the listing (`listing.farmLocation`) vs Buyer's
 *   registered address (`buyer.address`). Never substitutes seller account address.
 * - Never invents a distance when coordinates cannot be reliably resolved.
 */

export const NEARBY_MAX_RADIUS_KM = 50;

// Offline reference coordinates (lat, lng) for Karnataka districts, taluks, and major Indian hubs
const PLACE_COORDS = Object.freeze({
  // Bengaluru Urban & Rural
  bengaluru: [12.9716, 77.5946],
  bangalore: [12.9716, 77.5946],
  yelahanka: [13.1007, 77.5963],
  anekal: [12.7109, 77.6955],
  devanahalli: [13.2473, 77.7118],
  doddaballapura: [13.2957, 77.5378],
  hoskote: [13.0707, 77.7981],
  nelamangala: [13.0996, 77.3936],
  // Mandya
  mandya: [12.5218, 76.8951],
  maddur: [12.5844, 77.0439],
  malavalli: [12.3834, 77.0581],
  nagamangala: [12.8206, 76.7541],
  pandavapura: [12.495, 76.6669],
  srirangapatna: [12.4237, 76.6829],
  krishnarajpet: [12.6602, 76.4894],
  // Mysuru
  mysuru: [12.2958, 76.6394],
  mysore: [12.2958, 76.6394],
  nanjangud: [12.1195, 76.6808],
  hunsur: [12.3067, 76.2869],
  t_narasipura: [12.2089, 76.9016],
  kr_nagar: [12.437, 76.3821],
  // Chamarajanagar
  chamarajanagar: [11.9261, 76.9437],
  kollegal: [12.1544, 77.1086],
  gundlupet: [11.8087, 76.6901],
  // Ramanagara
  ramanagara: [12.715, 77.2813],
  channapatna: [12.6518, 77.2067],
  kanakapura: [12.5462, 77.4199],
  magadi: [12.9571, 77.2242],
  // Tumakuru
  tumakuru: [13.3379, 77.1173],
  tumkur: [13.3379, 77.1173],
  tiptur: [13.2618, 76.4777],
  kunigal: [13.025, 77.0243],
  gubbi: [13.3119, 76.9412],
  sira: [13.741, 76.9041],
  madhugiri: [13.6626, 77.2116],
  // Kolar & Chikkaballapur
  kolar: [13.1362, 78.1291],
  bangarapet: [12.9912, 78.1778],
  mulbagal: [13.1642, 78.3961],
  malur: [13.0038, 77.9383],
  chikkaballapur: [13.4355, 77.7315],
  gowribidanur: [13.6114, 77.5174],
  chintamani: [13.4019, 78.0551],
  // Hassan & Kodagu & Chikkamagaluru
  hassan: [13.0033, 76.1004],
  belur: [13.1623, 75.865],
  arsikere: [13.3143, 76.2571],
  channarayapatna: [12.9036, 76.3905],
  holenarshipura: [12.7851, 76.2442],
  sakleshpur: [12.9442, 75.7866],
  kodagu: [12.4244, 75.7382],
  madikeri: [12.4244, 75.7382],
  chikkamagaluru: [13.3161, 75.772],
  chikmagalur: [13.3161, 75.772],
  kadur: [13.5539, 76.012],
  // Coastal & Malnad
  mangaluru: [12.9141, 74.856],
  mangalore: [12.9141, 74.856],
  dakshina_kannada: [12.9141, 74.856],
  puttur: [12.7595, 75.2022],
  udupi: [13.3409, 74.7421],
  kundapura: [13.6311, 74.6915],
  uttara_kannada: [14.8185, 74.1416],
  karwar: [14.8185, 74.1416],
  sirsi: [14.6196, 74.8354],
  shivamogga: [13.9299, 75.5681],
  shimoga: [13.9299, 75.5681],
  bhadravati: [13.8485, 75.705],
  sagara: [14.167, 75.029],
  // Central & North Karnataka
  chitradurga: [14.2251, 76.398],
  hiriyur: [13.9438, 76.617],
  davanagere: [14.4644, 75.9218],
  davangere: [14.4644, 75.9218],
  harihar: [14.5137, 75.8068],
  haveri: [14.7951, 75.3991],
  ranebennur: [14.6203, 75.622],
  gadag: [15.4315, 75.6355],
  dharwad: [15.4589, 75.0078],
  hubballi: [15.3647, 75.124],
  hubli: [15.3647, 75.124],
  belagavi: [15.8497, 74.4977],
  belgaum: [15.8497, 74.4977],
  gokak: [16.1691, 74.8239],
  athani: [16.7279, 75.0646],
  vijayapura: [16.8302, 75.71],
  bijapur: [16.8302, 75.71],
  bagalkot: [16.185, 75.6961],
  ballari: [15.1394, 76.9214],
  bellary: [15.1394, 76.9214],
  hospet: [15.2689, 76.3909],
  vijayanagara: [15.2689, 76.3909],
  koppal: [15.3547, 76.1548],
  raichur: [16.212, 77.3439],
  yadgir: [16.77, 77.1376],
  kalaburagi: [17.3297, 76.8343],
  gulbarga: [17.3297, 76.8343],
  bidar: [17.9104, 77.5199],
  // Other major hubs for cross-state edge testing
  indore: [22.7196, 75.8577],
  mumbai: [19.076, 72.8777],
  pune: [18.5204, 73.8567],
  chennai: [13.0827, 80.2707],
  hyderabad: [17.385, 78.4867],
  delhi: [28.6139, 77.209],
});

// 3-digit PIN prefix lookup for Karnataka postal regions
const PIN_PREFIX_COORDS = Object.freeze({
  "560": [12.9716, 77.5946], // Bengaluru
  "561": [13.15, 77.55], // Bengaluru Rural / Chikkaballapur
  "562": [12.85, 77.45], // Ramanagara / Bengaluru Rural
  "563": [13.1362, 78.1291], // Kolar / Chikkaballapur
  "570": [12.2958, 76.6394], // Mysuru
  "571": [12.5218, 76.8951], // Mandya / Chamarajanagar / Mysuru rural
  "572": [13.3379, 77.1173], // Tumakuru
  "573": [13.0033, 76.1004], // Hassan
  "574": [12.95, 74.98], // Dakshina Kannada
  "575": [12.9141, 74.856], // Mangaluru
  "576": [13.3409, 74.7421], // Udupi
  "577": [13.9299, 75.5681], // Shivamogga / Chikkamagaluru / Davanagere
  "580": [15.3647, 75.124], // Hubballi / Dharwad
  "581": [14.8, 75.1], // Haveri / Uttara Kannada
  "582": [15.4315, 75.6355], // Gadag / Koppal
  "583": [15.1394, 76.9214], // Ballari / Vijayanagara
  "584": [16.212, 77.3439], // Raichur
  "585": [17.3297, 76.8343], // Kalaburagi / Bidar / Yadgir
  "586": [16.8302, 75.71], // Vijayapura
  "587": [16.185, 75.6961], // Bagalkot
  "590": [15.8497, 74.4977], // Belagavi
  "591": [16.1691, 74.8239], // Belagavi rural
});

function normalizePlaceKey(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
}

function lookupPlace(value) {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw) return null;
  if (PLACE_COORDS[raw]) return PLACE_COORDS[raw];
  const underscored = normalizePlaceKey(raw);
  if (PLACE_COORDS[underscored]) return PLACE_COORDS[underscored];
  return null;
}

/**
 * Resolve `[lat, lng]` from a structured location object.
 * Supports Buyer `address` (`villageCity`, `taluk`, `district`, `state`, `pinCode`)
 * and confirmed `farmLocation` (`village`, `taluk`, `district`, `state`, `pinCode`).
 * Returns `null` if coordinates cannot be reliably resolved.
 *
 * @param {object|null|undefined} loc
 * @returns {{ coords: [number, number], precision: string }|null}
 */
export function resolveLocationCoordinates(loc) {
  if (!loc || typeof loc !== "object") return null;

  if (
    loc.lat !== null &&
    loc.lat !== undefined &&
    String(loc.lat).trim() !== "" &&
    loc.lng !== null &&
    loc.lng !== undefined &&
    String(loc.lng).trim() !== "" &&
    Number.isFinite(Number(loc.lat)) &&
    Number.isFinite(Number(loc.lng))
  ) {
    return { coords: [Number(loc.lat), Number(loc.lng)], precision: "exact" };
  }

  const villageMatch = lookupPlace(loc.village ?? loc.villageCity);
  if (villageMatch) return { coords: villageMatch, precision: "town" };

  const talukMatch = lookupPlace(loc.taluk);
  if (talukMatch) return { coords: talukMatch, precision: "taluk" };

  const districtMatch = lookupPlace(loc.district);
  if (districtMatch) return { coords: districtMatch, precision: "district" };

  const pin = String(loc.pinCode ?? "").trim();
  if (/^\d{6}$/.test(pin)) {
    const prefix = pin.slice(0, 3);
    if (PIN_PREFIX_COORDS[prefix]) {
      return { coords: PIN_PREFIX_COORDS[prefix], precision: "pin_region" };
    }
  }

  return null;
}

/**
 * Compute great-circle distance between two `[lat, lng]` pairs in kilometers.
 * @param {[number, number]} a
 * @param {[number, number]} b
 * @returns {number}
 */
export function haversineKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(R * c * 10) / 10;
}

/**
 * Check whether Buyer's registered address has enough information to determine location.
 * @param {object|null|undefined} address
 * @returns {{ complete: boolean, resolved: object|null }}
 */
export function checkBuyerLocationCompleteness(address) {
  if (!address || typeof address !== "object") {
    return { complete: false, resolved: null };
  }
  const hasFields = Boolean(
    String(address.villageCity ?? "").trim() &&
      String(address.district ?? "").trim() &&
      String(address.state ?? "").trim(),
  );
  const resolved = resolveLocationCoordinates(address);
  return {
    complete: hasFields && Boolean(resolved),
    hasFields,
    resolved,
  };
}

/**
 * Evaluate Nearby Produce 50 km eligibility strictly using `farmLocation` on the listing
 * and Buyer's registered `buyerAddress`.
 *
 * @param {object|null|undefined} farmLocation
 * @param {object|null|undefined} buyerAddress
 * @returns {{ eligible: boolean, distanceKm: number|null, reason: string }}
 */
export function evaluateNearbyEligibility(farmLocation, buyerAddress) {
  const buyerCheck = checkBuyerLocationCompleteness(buyerAddress);
  if (!buyerCheck.resolved) {
    return { eligible: false, distanceKm: null, reason: "buyer_location_incomplete" };
  }

  if (!farmLocation || typeof farmLocation !== "object") {
    return { eligible: false, distanceKm: null, reason: "farm_location_missing" };
  }

  const farmHasMinFields = Boolean(
    String(farmLocation.village ?? farmLocation.villageCity ?? "").trim() ||
      String(farmLocation.taluk ?? "").trim() ||
      String(farmLocation.district ?? "").trim() ||
      /^\d{6}$/.test(String(farmLocation.pinCode ?? "").trim()),
  );
  if (!farmHasMinFields) {
    return { eligible: false, distanceKm: null, reason: "farm_location_missing" };
  }

  const farmResolved = resolveLocationCoordinates(farmLocation);
  if (!farmResolved) {
    return { eligible: false, distanceKm: null, reason: "farm_location_unresolvable" };
  }

  const distanceKm = haversineKm(buyerCheck.resolved.coords, farmResolved.coords);
  if (distanceKm > NEARBY_MAX_RADIUS_KM) {
    return { eligible: false, distanceKm, reason: "outside_50km" };
  }

  return { eligible: true, distanceKm, reason: "within_50km" };
}
