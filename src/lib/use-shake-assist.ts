"use client";

import { useEffect, useRef, useState } from "react";
import type { ShakeSensitivity } from "./assistant-settings";

const THRESHOLDS: Record<ShakeSensitivity, number> = {
  low: 28,
  medium: 19,
  high: 13,
};
const COOLDOWN_MS = 8000;

interface DeviceMotionEventWithPermission extends DeviceMotionEvent {
  requestPermission?: () => Promise<"granted" | "denied">;
}

/**
 * Foreground-only shake assist: listens ONLY while REKORA is visible and the
 * user has enabled it. It cannot detect shakes while another app is foreground,
 * and never captures another app's screen.
 */
export function useShakeAssist(options: {
  enabled: boolean;
  sensitivity: ShakeSensitivity;
  active: boolean;
  onShake: () => void;
}) {
  const { enabled, sensitivity, active, onShake } = options;
  const [permissionState, setPermissionState] = useState<
    "unknown" | "granted" | "denied" | "unsupported"
  >("unknown");
  const lastShakeRef = useRef(0);
  const lastAccelerationRef = useRef<{ x: number; y: number; z: number } | null>(
    null
  );
  const onShakeRef = useRef(onShake);
  onShakeRef.current = onShake;

  useEffect(() => {
    if (!enabled || active || typeof window === "undefined") return;
    if (typeof window.DeviceMotionEvent === "undefined") {
      setPermissionState("unsupported");
      return;
    }
    // iOS 13+ requires an explicit user-gesture permission request; we don't
    // silently prompt on load. The settings panel offers a "Enable motion" tap.
    const motionWithPermission = window.DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<"granted" | "denied">;
    };
    if (typeof motionWithPermission.requestPermission === "function") {
      return;
    }
    setPermissionState("granted");
  }, [enabled, active]);

  useEffect(() => {
    if (!enabled || active || permissionState !== "granted") return;

    const threshold = THRESHOLDS[sensitivity];
    const handleMotion = (event: DeviceMotionEvent) => {
      const acc = event.accelerationIncludingGravity;
      if (!acc) return;
      const x = acc.x ?? 0;
      const y = acc.y ?? 0;
      const z = acc.z ?? 0;
      const prev = lastAccelerationRef.current;
      lastAccelerationRef.current = { x, y, z };
      if (!prev) return;

      const delta =
        Math.abs(x - prev.x) + Math.abs(y - prev.y) + Math.abs(z - prev.z);
      const now = Date.now();
      if (delta >= threshold && now - lastShakeRef.current > COOLDOWN_MS) {
        lastShakeRef.current = now;
        onShakeRef.current();
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        lastAccelerationRef.current = null;
      }
    };

    window.addEventListener("devicemotion", handleMotion);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("devicemotion", handleMotion);
      document.removeEventListener("visibilitychange", handleVisibility);
      lastAccelerationRef.current = null;
    };
  }, [enabled, active, permissionState, sensitivity]);

  const requestMotionPermission = async (): Promise<boolean> => {
    if (typeof window === "undefined" || typeof window.DeviceMotionEvent === "undefined") {
      setPermissionState("unsupported");
      return false;
    }
    const ctor = window.DeviceMotionEvent as unknown as DeviceMotionEventWithPermission;
    if (typeof ctor.requestPermission !== "function") {
      setPermissionState("granted");
      return true;
    }
    try {
      const result = await ctor.requestPermission();
      setPermissionState(result === "granted" ? "granted" : "denied");
      return result === "granted";
    } catch {
      setPermissionState("denied");
      return false;
    }
  };

  return { permissionState, requestMotionPermission };
}
