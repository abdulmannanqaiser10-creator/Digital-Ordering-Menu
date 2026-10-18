/** Earth-radius haversine distance in meters. */
export function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Soft table radius. Indoor GPS is often ±20–50m, so 10m false-locks guests. */
export const TABLE_GEOFENCE_RADIUS_M = 50;

/** Ignore readings worse than this when setting the table origin. */
export const GEO_ORIGIN_MAX_ACCURACY_M = 120;

/** Extra slack added to the radius using the current reading's accuracy. */
export const GEO_ACCURACY_BUFFER_M = 25;

export type GeoOrigin = {
  lat: number;
  lng: number;
  accuracy?: number;
  savedAt?: number;
};

export function geoOriginStorageKey(slug: string, tableNumber: number) {
  return `4am-geo-origin:v2:${slug}:${tableNumber}`;
}

export function geoBypassStorageKey(slug: string, tableNumber: number) {
  return `4am-geo-bypass:v1:${slug}:${tableNumber}`;
}

export function readGeoOrigin(key: string): GeoOrigin | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GeoOrigin;
    if (typeof parsed.lat === "number" && typeof parsed.lng === "number") {
      return parsed;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function writeGeoOrigin(key: string, origin: GeoOrigin) {
  try {
    sessionStorage.setItem(key, JSON.stringify(origin));
  } catch {
    /* ignore */
  }
}

export function clearGeoOrigin(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function readGeoBypass(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function writeGeoBypass(key: string, value: boolean) {
  try {
    if (value) sessionStorage.setItem(key, "1");
    else sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function effectiveGeofenceLimit(accuracyM: number | null | undefined): number {
  const accuracy = typeof accuracyM === "number" && Number.isFinite(accuracyM) ? accuracyM : GEO_ACCURACY_BUFFER_M;
  return TABLE_GEOFENCE_RADIUS_M + Math.min(Math.max(accuracy, GEO_ACCURACY_BUFFER_M), 80);
}

export function isSecureGeolocationContext(): boolean {
  if (typeof window === "undefined") return false;
  if (window.isSecureContext) return true;
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1";
}

export const GEO_HIGH_ACCURACY: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 15_000,
  timeout: 12_000,
};

export const GEO_LOW_ACCURACY: PositionOptions = {
  enableHighAccuracy: false,
  maximumAge: 60_000,
  timeout: 20_000,
};
