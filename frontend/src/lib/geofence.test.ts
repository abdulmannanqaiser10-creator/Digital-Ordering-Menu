import assert from "node:assert/strict";
import test from "node:test";
import {
  TABLE_GEOFENCE_RADIUS_M,
  distanceMeters,
  effectiveGeofenceLimit,
} from "./geofence.ts";

test("haversine distance is zero for the same point", () => {
  assert.equal(distanceMeters(24.86, 67.00, 24.86, 67.00), 0);
});

test("nearby restaurant coordinates stay within tens of meters", () => {
  const meters = distanceMeters(24.8607, 67.0011, 24.8610, 67.0014);
  assert.ok(meters > 20 && meters < 80, `unexpected distance ${meters}`);
});

test("geofence limit includes an accuracy buffer so indoor GPS does not hard-lock", () => {
  assert.equal(TABLE_GEOFENCE_RADIUS_M, 50);
  assert.ok(effectiveGeofenceLimit(10) >= 75);
  assert.ok(effectiveGeofenceLimit(100) >= TABLE_GEOFENCE_RADIUS_M + 25);
  assert.ok(effectiveGeofenceLimit(null) >= TABLE_GEOFENCE_RADIUS_M + 25);
});
