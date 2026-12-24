import crypto from "node:crypto";

interface HandoffEntry {
  base64: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  createdAt: number;
}

/**
 * Short-lived, in-memory, single-use handoff for PWA share-target images.
 * Never written to disk or the database; expires after 60 seconds.
 */
const pending = new Map<string, HandoffEntry>();
const TTL_MS = 60_000;
const MAX_ENTRIES = 10;

export function storeSharedImage(
  base64: string,
  mimeType: HandoffEntry["mimeType"]
): string {
  const now = Date.now();
  for (const [key, entry] of pending) {
    if (now - entry.createdAt > TTL_MS) pending.delete(key);
  }
  while (pending.size >= MAX_ENTRIES) {
    const oldest = pending.keys().next().value;
    if (!oldest) break;
    pending.delete(oldest);
  }

  const token = crypto.randomUUID();
  pending.set(token, { base64, mimeType, createdAt: now });
  return token;
}

export function takeSharedImage(token: string): HandoffEntry | null {
  if (!/^[a-f0-9-]{36}$/i.test(token)) return null;
  const entry = pending.get(token);
  pending.delete(token);
  if (!entry || Date.now() - entry.createdAt > TTL_MS) return null;
  return entry;
}
