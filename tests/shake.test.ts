import { describe, expect, it } from "vitest";
import {
  createShakeDetector,
  SHAKE_COOLDOWN_MS,
  SHAKE_THRESHOLDS,
  type ShakeSample,
} from "@/lib/shake";

const G = 9.81; // gravity, always present in accelerationIncludingGravity
const REST: ShakeSample = { x: 0, y: 0, z: G };

type Step = { sample: ShakeSample; at: number };

/** A back-and-forth shake of the given strength on the x axis. */
function shakeTrace(strength: number, count: number, stepMs = 80): Step[] {
  return Array.from({ length: count }, (_, i) => ({
    sample: { x: i % 2 === 0 ? strength : -strength, y: 0, z: G },
    at: (i + 1) * stepMs,
  }));
}

function run(trace: Step[], threshold = SHAKE_THRESHOLDS.medium) {
  const detector = createShakeDetector({ threshold });
  const firedAt: number[] = [];
  detector.push(REST, 0);
  for (const { sample, at } of trace) {
    if (detector.push(sample, at)) firedAt.push(at);
  }
  return { firedAt, fires: firedAt.length };
}

describe("shake detection (intentional gesture only)", () => {
  it("fires once for a real back-and-forth shake", () => {
    const { fires, firedAt } = run(shakeTrace(30, 8));
    expect(fires).toBe(1);
    // The fourth direction-changing spike completes the gesture.
    expect(firedAt).toEqual([320]);
  });

  it("does not fire for a single jolt (putting the phone down)", () => {
    // Impact, rebound, settle: a knock makes at most three spikes.
    const oneKnock: Step[] = [
      { sample: { x: 60, y: 0, z: G }, at: 100 },
      { sample: { x: -40, y: 0, z: G }, at: 180 },
      { sample: REST, at: 260 },
      { sample: REST, at: 340 },
      { sample: REST, at: 420 },
    ];
    expect(run(oneKnock).fires).toBe(0);
  });

  it("does not fire for walking or ordinary movement, even at high sensitivity", () => {
    const walking: Step[] = Array.from({ length: 60 }, (_, i) => ({
      sample: { x: Math.sin(i / 2) * 5, y: Math.cos(i / 3) * 4, z: G + Math.sin(i) * 3 },
      at: (i + 1) * 60,
    }));
    expect(run(walking).fires).toBe(0);
    expect(run(walking, SHAKE_THRESHOLDS.high).fires).toBe(0);
  });

  it("does not fire for strong movement in one direction (no reversal)", () => {
    // Every change is +30 in the same direction: many spikes, never a shake.
    const push: Step[] = Array.from({ length: 12 }, (_, i) => ({
      sample: { x: i * 30, y: 0, z: G },
      at: (i + 1) * 80,
    }));
    expect(run(push).fires).toBe(0);
  });

  it("spikes spread too far apart in time are not one gesture", () => {
    const spaced: Step[] = Array.from({ length: 6 }, (_, i) => ({
      sample: { x: i % 2 === 0 ? 40 : -40, y: 0, z: G },
      at: (i + 1) * 900, // one reversal every 0.9 s: never 4 inside 1.5 s
    }));
    expect(run(spaced).fires).toBe(0);
  });

  it("honours the cooldown so a long shake cannot open capture repeatedly", () => {
    // ~4.8 s of continuous shaking; the gesture completes every 320 ms.
    const { firedAt } = run(shakeTrace(30, 60));
    expect(firedAt[0]).toBe(320);
    expect(firedAt.length).toBe(2);
    expect(firedAt[1]! - firedAt[0]!).toBeGreaterThanOrEqual(SHAKE_COOLDOWN_MS);
  });

  it("forgets the pattern when the sensor reports a gap", () => {
    const detector = createShakeDetector({ threshold: SHAKE_THRESHOLDS.medium });
    let t = 0;
    const push = (sample: ShakeSample | null) => detector.push(sample, (t += 80));

    push(REST);
    expect(push({ x: 30, y: 0, z: G })).toBe(false);
    expect(push({ x: -30, y: 0, z: G })).toBe(false);
    expect(push(null)).toBe(false); // hidden tab / sensor pause

    // After the gap the count starts over: the first sample only sets a
    // baseline, so four more spikes are needed for a complete gesture.
    expect(push({ x: 30, y: 0, z: G })).toBe(false); // baseline
    expect(push({ x: -30, y: 0, z: G })).toBe(false); // spike 1
    expect(push({ x: 30, y: 0, z: G })).toBe(false); // spike 2
    expect(push({ x: -30, y: 0, z: G })).toBe(false); // spike 3
    expect(push({ x: 30, y: 0, z: G })).toBe(true); // spike 4
  });

  it("higher sensitivity needs a weaker shake", () => {
    // Each swing changes acceleration by twice the amplitude (22 m/s² here).
    const gentle = shakeTrace(11, 8);
    expect(run(gentle, SHAKE_THRESHOLDS.high).fires).toBe(1);
    expect(run(gentle, SHAKE_THRESHOLDS.medium).fires).toBe(0);
    expect(run(gentle, SHAKE_THRESHOLDS.low).fires).toBe(0);
  });

  it("ignores samples with missing axes instead of throwing", () => {
    const detector = createShakeDetector({ threshold: 20 });
    expect(detector.push({ x: null, y: null, z: null }, 0)).toBe(false);
    expect(detector.push({ x: 25, y: null, z: null }, 80)).toBe(false);
  });

  it("reset() drops the previous sample so the next reading is not a false spike", () => {
    const detector = createShakeDetector({ threshold: 20 });
    detector.push({ x: 100, y: 0, z: G }, 0);
    detector.reset();
    // Same value, but no previous sample to compare against after reset.
    expect(detector.push({ x: 100, y: 0, z: G }, 80)).toBe(false);
  });
});
