"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  GEO_HIGH_ACCURACY,
  GEO_LOW_ACCURACY,
  GEO_ORIGIN_MAX_ACCURACY_M,
  TABLE_GEOFENCE_RADIUS_M,
  clearGeoOrigin,
  distanceMeters,
  effectiveGeofenceLimit,
  geoBypassStorageKey,
  geoOriginStorageKey,
  isSecureGeolocationContext,
  readGeoBypass,
  readGeoOrigin,
  writeGeoBypass,
  writeGeoOrigin,
  type GeoOrigin,
} from "@/lib/geofence";

export type TableGeofenceStatus =
  | "idle"
  | "unsupported"
  | "insecure"
  | "requesting"
  | "denied"
  | "error"
  | "active";

export type TableGeofenceState = {
  status: TableGeofenceStatus;
  locked: boolean;
  bypassed: boolean;
  distanceM: number | null;
  accuracyM: number | null;
  limitM: number;
  message: string | null;
  retry: () => void;
  resetOrigin: () => void;
  continueWithoutLocation: () => void;
};

function getPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

async function readPositionWithFallback(): Promise<GeolocationPosition> {
  try {
    return await getPosition(GEO_HIGH_ACCURACY);
  } catch (highError) {
    try {
      return await getPosition(GEO_LOW_ACCURACY);
    } catch {
      throw highError;
    }
  }
}

function errorMessage(err: GeolocationPositionError): { status: TableGeofenceStatus; message: string } {
  if (err.code === err.PERMISSION_DENIED) {
    return {
      status: "denied",
      message: "Location access is off. You can still order — enable location in the browser for table distance checks.",
    };
  }
  if (err.code === err.TIMEOUT) {
    return {
      status: "error",
      message: "Location timed out. Check GPS signal, or continue without location for this visit.",
    };
  }
  return {
    status: "error",
    message: "Could not read your location. Try again outdoors or near a window, or continue without location.",
  };
}

export function useTableGeofence(slug: string, tableNumber: number): TableGeofenceState {
  const originKey = geoOriginStorageKey(slug, tableNumber);
  const bypassKey = geoBypassStorageKey(slug, tableNumber);
  const [status, setStatus] = useState<TableGeofenceStatus>("idle");
  const [locked, setLocked] = useState(false);
  const [bypassed, setBypassed] = useState(false);
  const [distanceM, setDistanceM] = useState<number | null>(null);
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const originRef = useRef<GeoOrigin | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);

  const clearWatch = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const applyPosition = useCallback(
    (pos: GeolocationPosition) => {
      if (cancelledRef.current) return;
      if (readGeoBypass(bypassKey)) {
        setBypassed(true);
        setLocked(false);
        setStatus("active");
        setMessage("Location check paused for this visit. You can keep ordering.");
        return;
      }

      const { latitude: lat, longitude: lng, accuracy } = pos.coords;
      const accuracyValue = Number.isFinite(accuracy) ? accuracy : null;
      setAccuracyM(accuracyValue);

      let origin = originRef.current ?? readGeoOrigin(originKey);
      const readingIsUsable = accuracyValue === null || accuracyValue <= GEO_ORIGIN_MAX_ACCURACY_M;

      if (!origin) {
        if (!readingIsUsable) {
          setStatus("active");
          setLocked(false);
          setDistanceM(null);
          setMessage("Waiting for a clearer GPS signal before locking your table location.");
          return;
        }
        origin = { lat, lng, accuracy: accuracyValue ?? undefined, savedAt: Date.now() };
        originRef.current = origin;
        writeGeoOrigin(originKey, origin);
      } else if (
        readingIsUsable &&
        typeof origin.accuracy === "number" &&
        accuracyValue !== null &&
        accuracyValue + 15 < origin.accuracy
      ) {
        origin = { lat, lng, accuracy: accuracyValue, savedAt: Date.now() };
        originRef.current = origin;
        writeGeoOrigin(originKey, origin);
      }

      const distance = distanceMeters(origin.lat, origin.lng, lat, lng);
      const limit = effectiveGeofenceLimit(accuracyValue);
      const away = distance > limit;

      setDistanceM(Math.round(distance));
      setStatus("active");
      setLocked(away);
      setBypassed(false);
      setMessage(
        away
          ? `You appear more than about ${TABLE_GEOFENCE_RADIUS_M}m from where this table menu opened. Return to your table, reset the table pin, or continue without location.`
          : null
      );
    },
    [bypassKey, originKey]
  );

  const startWatch = useCallback(() => {
    clearWatch();
    watchIdRef.current = navigator.geolocation.watchPosition(
      applyPosition,
      (err) => {
        if (cancelledRef.current) return;
        if (err.code === err.PERMISSION_DENIED) {
          const info = errorMessage(err);
          setStatus(info.status);
          setLocked(false);
          setMessage(info.message);
          clearWatch();
        }
      },
      GEO_LOW_ACCURACY
    );
  }, [applyPosition, clearWatch]);

  const bootstrap = useCallback(async () => {
    cancelledRef.current = false;
    clearWatch();

    if (typeof window === "undefined" || !navigator.geolocation) {
      setStatus("unsupported");
      setLocked(false);
      setMessage("This browser cannot share location. You can still browse and place orders.");
      return;
    }

    if (!isSecureGeolocationContext()) {
      setStatus("insecure");
      setLocked(false);
      setMessage("Location needs a secure connection (HTTPS). You can still order from this table link.");
      return;
    }

    if (readGeoBypass(bypassKey)) {
      setBypassed(true);
      setLocked(false);
      setStatus("active");
      setMessage("Location check paused for this visit.");
      return;
    }

    originRef.current = readGeoOrigin(originKey);
    setStatus("requesting");
    setLocked(false);
    setMessage("Checking your table location…");

    try {
      const position = await readPositionWithFallback();
      if (cancelledRef.current) return;
      applyPosition(position);
      startWatch();
    } catch (error) {
      if (cancelledRef.current) return;
      const info =
        error && typeof error === "object" && "code" in error
          ? errorMessage(error as GeolocationPositionError)
          : {
              status: "error" as const,
              message: "Could not read your location. You can retry or continue without location.",
            };
      setStatus(info.status);
      setLocked(false);
      setDistanceM(null);
      setMessage(info.message);
    }
  }, [applyPosition, bypassKey, clearWatch, originKey, startWatch]);

  useEffect(() => {
    void bootstrap();
    return () => {
      cancelledRef.current = true;
      clearWatch();
    };
  }, [bootstrap, clearWatch, tick]);

  const retry = useCallback(() => {
    writeGeoBypass(bypassKey, false);
    setBypassed(false);
    setTick((value) => value + 1);
  }, [bypassKey]);

  const resetOrigin = useCallback(() => {
    clearGeoOrigin(originKey);
    originRef.current = null;
    writeGeoBypass(bypassKey, false);
    setBypassed(false);
    setLocked(false);
    setDistanceM(null);
    setTick((value) => value + 1);
  }, [bypassKey, originKey]);

  const continueWithoutLocation = useCallback(() => {
    writeGeoBypass(bypassKey, true);
    clearWatch();
    setBypassed(true);
    setLocked(false);
    setStatus("active");
    setMessage("Location check paused for this visit. You can keep ordering.");
  }, [bypassKey, clearWatch]);

  return {
    status,
    locked,
    bypassed,
    distanceM,
    accuracyM,
    limitM: effectiveGeofenceLimit(accuracyM),
    message,
    retry,
    resetOrigin,
    continueWithoutLocation,
  };
}
