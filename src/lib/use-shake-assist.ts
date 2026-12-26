"use client";

import { useEffect, useRef, useState } from "react";
import {
  createShakeDetector,
  pulseShakeFeedback,
  SHAKE_THRESHOLDS,
  type ShakeSensitivity,
} from "@/lib/shake";

export type { ShakeSensitivity };

type MotionPermission = "unknown" | "granted" | "denied" | "unsupported";

interface DeviceMotionEventWithPermission extends DeviceMotionEvent {
  requestPermission?: () => Promise<"granted" | "denied">;
}

/**
 * Foreground-only shake shortcut for Smart Payment Capture.
 *
 * Rules (also stated to the owner in Help):
 *  - off until the owner turns it on; never fires when disabled;
 *  - listens only while REKORA is the visible tab, and not while a sheet is
 *    open, so the motion sensor is not kept running in the background;
 *  - needs an intentional shake pattern (see lib/shake), with a cooldown;
 *  - cannot detect shakes while another app is in the foreground, and never
 *    captures another app's screen.
 */
export function useShakeAssist(options: {
  enabled: boolean;
  sensitivity: ShakeSensitivity;
  active: boolean;
  onShake: () => void;
}) {
  const { enabled, sensitivity, active, onShake } = options;
  const [permissionState, setPermissionState] =
    useState<MotionPermission>("unknown");
  const onShakeRef = useRef(onShake);
  onShakeRef.current = onShake;

  // Permission is only known once we can look at the API. iOS (13+) requires a
  // user-gesture request, offered as a button in settings; we never prompt on load.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.DeviceMotionEvent === "undefined") {
      setPermissionState((current) => (current === "unknown" ? "unsupported" : current));
      return;
    }
    const ctor = window.DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<"granted" | "denied">;
    };
    if (typeof ctor.requestPermission !== "function") {
      setPermissionState((current) => (current === "unknown" ? "granted" : current));
    }
  }, []);

  const listening = enabled && !active && permissionState === "granted";

  useEffect(() => {
    if (!listening) return;

    const detector = createShakeDetector({
      threshold: SHAKE_THRESHOLDS[sensitivity],
    });
    let attached = false;

    const handleMotion = (event: DeviceMotionEvent) => {
      const acceleration = event.accelerationIncludingGravity;
      if (detector.push(acceleration ? { x: acceleration.x, y: acceleration.y, z: acceleration.z } : null, Date.now())) {
        pulseShakeFeedback(
          typeof navigator !== "undefined" ? navigator.vibrate?.bind(navigator) : undefined
        );
        onShakeRef.current();
      }
    };

    const detach = () => {
      if (!attached) return;
      attached = false;
      window.removeEventListener("devicemotion", handleMotion);
      detector.reset();
    };
    const attach = () => {
      if (attached || document.hidden) return;
      attached = true;
      window.addEventListener("devicemotion", handleMotion);
    };

    // Keep the sensor off while the tab is hidden.
    const handleVisibility = () => {
      if (document.hidden) detach();
      else attach();
    };

    attach();
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      detach();
    };
  }, [listening, sensitivity]);

  const requestMotionPermission = async (): Promise<boolean> => {
    if (
      typeof window === "undefined" ||
      typeof window.DeviceMotionEvent === "undefined"
    ) {
      setPermissionState("unsupported");
      return false;
    }
    const ctor =
      window.DeviceMotionEvent as unknown as DeviceMotionEventWithPermission;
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
