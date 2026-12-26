/**
 * Shared-receipt handoff between the service worker (public/sw.js) and the
 * open app. Kept free of React so the rules can be unit-tested.
 */

/** Must match the cache name and key prefix in public/sw.js. */
export const SHARE_CACHE = "rekora-shared-receipts-v1";
const SHARE_KEY_PREFIX = "/__shared/";
const SHARE_TTL_MS = 24 * 60 * 60 * 1000;

export const SHARE_NOTICES = {
  unsupported:
    "Only payment screenshots (images) can be shared to REKORA. Take a screenshot of the receipt and share that instead.",
  "too-large":
    "That shared image is too large. Crop it to the receipt and share it again.",
  failed:
    "The shared screenshot couldn't be opened. Please share it again, or import it from your gallery.",
} as const;

export type SharedReceiptPickup =
  | { file: File }
  | { expired: true }
  | { empty: true };

/**
 * Reads the oldest screenshot the service worker parked for this app and
 * removes it from the cache so it is offered exactly once. The picture never
 * leaves the device until the owner confirms it for reading.
 */
export async function takeSharedReceipt(
  cacheStorage: Pick<CacheStorage, "open">,
  now: number = Date.now()
): Promise<SharedReceiptPickup> {
  if (!cacheStorage?.open) return { empty: true };
  const cache = await cacheStorage.open(SHARE_CACHE);
  const keys = (await cache.keys()).filter((request) =>
    new URL(String(request.url)).pathname.startsWith(SHARE_KEY_PREFIX)
  );
  if (keys.length === 0) return { empty: true };

  // Time-prefixed keys sort oldest-first.
  keys.sort((a, b) => String(a.url).localeCompare(String(b.url)));
  const cached = await cache.match(keys[0]!);
  await cache.delete(keys[0]!);

  const sharedAt = Number(cached?.headers.get("X-Shared-At") ?? 0);
  if (!cached || !sharedAt || now - sharedAt > SHARE_TTL_MS) {
    return { expired: true };
  }
  const blob = await cached.blob();
  if (!blob.type.startsWith("image/") || blob.size === 0) return { expired: true };

  return {
    file: new File([blob], "shared-receipt", {
      type: blob.type,
      lastModified: sharedAt,
    }),
  };
}
