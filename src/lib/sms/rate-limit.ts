import crypto from "node:crypto";

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();

function hashKey(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 16);
}

/**
 * In-memory sliding-window rate limiter keyed by hashed identifier (never stores raw phone numbers).
 */
export function checkSlidingWindowLimit(options: {
  scope: "phone" | "ip";
  identifier: string;
  maxRequests: number;
  windowMs: number;
  nowMs?: number;
}): { allowed: boolean; retryAfterSeconds: number } {
  const {
    scope,
    identifier,
    maxRequests,
    windowMs,
    nowMs = Date.now(),
  } = options;

  const key = `${scope}:${hashKey(identifier)}`;
  const cutoff = nowMs - windowMs;
  const existing = buckets.get(key);
  const recent = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? nowMs;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - nowMs) / 1000)
    );
    buckets.set(key, { timestamps: recent });
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(nowMs);
  buckets.set(key, { timestamps: recent });
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetRateLimitsForTest(): void {
  buckets.clear();
}
