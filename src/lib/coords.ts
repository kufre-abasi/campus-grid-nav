/**
 * Coordinate helpers.
 *
 * Campus survey sheets from the field are recorded in UTM metres
 * (eastings / northings). University of Uyo sits in UTM zone 32N, so uploads
 * that carry E/N columns are converted to WGS84 latitude / longitude before
 * anything is stored.
 */

const A = 6378137;
const F = 1 / 298.257223563;
const K0 = 0.9996;
const E2 = F * (2 - F);
const E1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
const EP2 = E2 / (1 - E2);

export const DEFAULT_UTM_ZONE = 32;

/** Inverse transverse Mercator: UTM metres → WGS84 degrees. */
export function utmToLatLng(
  easting: number,
  northing: number,
  zone = DEFAULT_UTM_ZONE,
  northernHemisphere = true,
): { lat: number; lng: number } {
  const x = easting - 500000;
  const y = northernHemisphere ? northing : northing - 10000000;

  const m = y / K0;
  const mu = m / (A * (1 - E2 / 4 - (3 * E2 * E2) / 64 - (5 * E2 ** 3) / 256));
  const phi1 =
    mu +
    ((3 * E1) / 2 - (27 * E1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * E1 ** 2) / 16 - (55 * E1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * E1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * E1 ** 4) / 512) * Math.sin(8 * mu);

  const sin1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);
  const c1 = EP2 * cos1 * cos1;
  const t1 = tan1 * tan1;
  const n1 = A / Math.sqrt(1 - E2 * sin1 * sin1);
  const r1 = (A * (1 - E2)) / Math.pow(1 - E2 * sin1 * sin1, 1.5);
  const d = x / (n1 * K0);

  const lat =
    phi1 -
    ((n1 * tan1) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * EP2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * EP2 - 3 * c1 * c1) * d ** 6) / 720);

  const lngRad =
    (d -
      ((1 + 2 * t1 + c1) * d ** 3) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * EP2 + 24 * t1 * t1) * d ** 5) / 120) /
    cos1;

  const lon0 = ((zone - 1) * 6 - 180 + 3) * (Math.PI / 180);
  return { lat: (lat * 180) / Math.PI, lng: ((lon0 + lngRad) * 180) / Math.PI };
}

/** True when a number pair looks like UTM metres rather than degrees. */
export function looksLikeUtm(a: number, b: number) {
  return Math.abs(a) > 1000 || Math.abs(b) > 1000;
}

/**
 * Accepts whatever the sheet gives us (degrees or UTM metres, in either order)
 * and returns WGS84 degrees, or null when the pair is unusable.
 */
export function toLatLng(
  first: number | null,
  second: number | null,
  zone = DEFAULT_UTM_ZONE,
): { lat: number; lng: number } | null {
  if (first === null || second === null || !Number.isFinite(first) || !Number.isFinite(second))
    return null;
  if (looksLikeUtm(first, second)) {
    // Eastings for zone 32 are ~200k–800k, northings are far larger here.
    const easting = Math.abs(first) < Math.abs(second) ? first : second;
    const northing = easting === first ? second : first;
    const p = utmToLatLng(easting, northing, zone);
    return Number.isFinite(p.lat) && Number.isFinite(p.lng) ? p : null;
  }
  const lat = Math.abs(first) <= 90 ? first : second;
  const lng = lat === first ? second : first;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/** Parses "386325.00,557415.00" or "5.0407, 7.9768" style cells. */
export function parseCoordinatePair(
  value: unknown,
  zone = DEFAULT_UTM_ZONE,
): { lat: number; lng: number } | null {
  if (value == null) return null;
  const nums = String(value)
    .replace(/[^\d.,\-\s]/g, " ")
    .split(/[,\s]+/)
    .map((s) => parseFloat(s))
    .filter((n) => Number.isFinite(n));
  if (nums.length < 2) return null;
  return toLatLng(nums[0], nums[1], zone);
}

/**
 * Rounds a coordinate (latitude/longitude) to a uniform number of decimal places (default 4).
 * Returns null if the value is null, undefined, or not finite.
 */
export function roundCoord(value: number | null | undefined, decimals = 4): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Number(n.toFixed(decimals));
}

/**
 * Formats a coordinate to a fixed number of decimal places (default 4).
 * Returns an empty string if null, undefined, or not finite.
 */
export function formatCoord(value: number | null | undefined, decimals = 4): string {
  if (value == null) return "";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "";
  return n.toFixed(decimals);
}

