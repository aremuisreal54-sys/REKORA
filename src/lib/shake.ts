/**
 * Pure shake detection over DeviceMotion samples. Extracted from the React hook
 * so the gesture rules can be unit-tested without a browser.
 *
 * A shake is an INTENTIONAL pattern: several strong changes in acceleration
 * that reverse direction within a short window. One bump (putting the phone
 * down), or steady movement (walking), never fires.
 */

export type ShakeSensitivity = "low" | "medium" | "high";

export interface ShakeSample {
  x: number | null;
  y: number | null;
  z: number | null;
}

export interface ShakeDetectorOptions {
  /** Minimum total change between two samples (m/s²) to count as a spike. */
  threshold: number;
  /** Spikes must fall inside this window to count together. */
  windowMs?: number;
  /** Minimum spikes inside the window. */
  minSpikes?: number;
  /** Minimum gap between two detected shakes. */
  cooldownMs?: number;
}

/** Total acceleration change (m/s²) between samples needed for a spike. */
export const SHAKE_THRESHOLDS: Record<ShakeSensitivity, number> = {
  low: 34,
  medium: 27,
  high: 21,
};

export const SHAKE_WINDOW_MS = 1500;
/**
 * A hard knock (impact, rebound, settle) produces at most three spikes; a
 * real shake keeps reversing. Four is the smallest count that separates them.
 */
export const SHAKE_MIN_SPIKES = 4;
export const SHAKE_COOLDOWN_MS = 2500;

export function createShakeDetector(options: ShakeDetectorOptions) {
  const windowMs = options.windowMs ?? SHAKE_WINDOW_MS;
  const minSpikes = options.minSpikes ?? SHAKE_MIN_SPIKES;
  const cooldownMs = options.cooldownMs ?? SHAKE_COOLDOWN_MS;
  const threshold = options.threshold;

  let previous: { x: number; y: number; z: number } | null = null;
  let spikes: number[] = [];
  let lastDirection = 0;
  let reversed = false;
  let lastFiredAt = Number.NEGATIVE_INFINITY;

  const clearPattern = () => {
    spikes = [];
    lastDirection = 0;
    reversed = false;
  };

  return {
    /** Feed one sample; returns true exactly once per intentional shake. */
    push(sample: ShakeSample | null, nowMs: number): boolean {
      // A sensor gap (hidden tab, paused device) breaks any pattern.
      if (!sample) {
        previous = null;
        clearPattern();
        return false;
      }

      const current = {
        x: sample.x ?? 0,
        y: sample.y ?? 0,
        z: sample.z ?? 0,
      };

      if (previous) {
        const dx = current.x - previous.x;
        const dy = current.y - previous.y;
        const dz = current.z - previous.z;
        const magnitude = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);

        if (magnitude >= threshold) {
          // Direction of the strongest axis tells a shake (back and forth)
          // apart from a single knock.
          const strongest =
            Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) >= Math.abs(dz)
              ? dx
              : Math.abs(dy) >= Math.abs(dz)
              ? dy
              : dz;
          const direction = Math.sign(strongest);
          if (lastDirection !== 0 && direction !== lastDirection) reversed = true;
          lastDirection = direction;
          spikes.push(nowMs);
        }
      }
      previous = current;

      spikes = spikes.filter((time) => nowMs - time <= windowMs);
      if (spikes.length === 0) {
        reversed = false;
        lastDirection = 0;
        return false;
      }

      if (spikes.length >= minSpikes && reversed) {
        clearPattern();
        if (nowMs - lastFiredAt >= cooldownMs) {
          lastFiredAt = nowMs;
          return true;
        }
      }
      return false;
    },
    reset() {
      previous = null;
      clearPattern();
    },
  };
}

/** Haptic tap where the device supports it (no-op on iOS Safari and desktop). */
export function pulseShakeFeedback(vibrate?: (pattern: number) => boolean): void {
  try {
    vibrate?.(35);
  } catch {
    // Vibration is optional.
  }
}
