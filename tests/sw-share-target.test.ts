import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { takeSharedReceipt } from "@/lib/shared-receipt";

type FetchEvent = {
  request: Request;
  respondWith: (response: Response | Promise<Response>) => void;
};

/** In-memory Cache Storage with the parts of the API the service worker uses. */
function createFakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const keyOf = (request: string | Request) =>
    typeof request === "string" ? request : request.url;
  const storage = {
    open: async (name: string) => {
      let store = stores.get(name);
      if (!store) {
        store = new Map();
        stores.set(name, store);
      }
      const entries = store;
      return {
        put: async (request: string | Request, response: Response) => {
          entries.set(keyOf(request), response.clone());
        },
        match: async (request: string | Request) => entries.get(keyOf(request))?.clone(),
        delete: async (request: string | Request) => entries.delete(keyOf(request)),
        keys: async () => [...entries.keys()].map((url) => new Request(url)),
        addAll: async () => undefined,
      } as unknown as Cache;
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  return storage as unknown as CacheStorage;
}

const ORIGIN = "http://localhost:3000";
let handlers: Record<string, (event: unknown) => void | Promise<void>> = {};
let caches: ReturnType<typeof createFakeCaches>;

beforeEach(async () => {
  handlers = {};
  caches = createFakeCaches();
  vi.stubGlobal("caches", caches);
  vi.stubGlobal("self", {
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      handlers[type] = handler;
    },
    location: { origin: ORIGIN },
    skipWaiting: () => undefined,
    clients: { claim: async () => undefined },
  });
  vi.resetModules();
  // A plain service-worker script (not bundled, not typed).
  // @ts-expect-error untyped browser script
  await import("../public/sw.js");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Runs the service worker's fetch handler for a share POST and returns its response. */
async function share(file: Blob | string, name = "receipt"): Promise<Response | null> {
  const form = new FormData();
  form.append(name, file);
  const request = new Request(`${ORIGIN}/share`, { method: "POST", body: form });
  let parked: Promise<Response> | null = null;
  handlers.fetch!({
    request,
    respondWith: (response: Response | Promise<Response>) => {
      parked = Promise.resolve(response);
    },
  });
  // Always let the handler finish, even when it did not respond.
  await Promise.resolve();
  return parked ? await parked : null;
}

const PNG = new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], { type: "image/png" });

async function sharedEntries() {
  const cache = await caches.open("rekora-shared-receipts-v1");
  const keys = await cache.keys();
  return Promise.all(
    keys.map(async (key) => ({ key, response: await cache.match(key) }))
  );
}

describe("service worker: share target (Android installed app)", () => {
  it("parks a shared screenshot on the device and redirects into the app", async () => {
    const response = await share(PNG);

    expect(response!.status).toBe(303);
    expect(response!.headers.get("Location")).toBe(`${ORIGIN}/?share=received`);

    const entries = await sharedEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]!.response!.headers.get("Content-Type")).toBe("image/png");
    expect(Number(entries[0]!.response!.headers.get("X-Shared-At"))).toBeGreaterThan(0);
    expect(new Uint8Array(await entries[0]!.response!.arrayBuffer())).toEqual(
      new Uint8Array(await PNG.arrayBuffer())
    );
  });

  it("explains itself for anything that is not an image", async () => {
    const response = await share(new Blob(["hello"], { type: "text/plain" }));

    expect(response!.headers.get("Location")).toBe(`${ORIGIN}/?share=unsupported`);
    expect(await sharedEntries()).toHaveLength(0);
  });

  it("refuses an image that is too large", async () => {
    const big = new Blob([new Uint8Array(12 * 1024 * 1024 + 1)], { type: "image/jpeg" });
    const response = await share(big);

    expect(response!.headers.get("Location")).toBe(`${ORIGIN}/?share=too-large`);
    expect(await sharedEntries()).toHaveLength(0);
  });

  it("does not intercept ordinary page requests or other POSTs", () => {
    for (const request of [
      new Request(`${ORIGIN}/owing`),
      new Request(`${ORIGIN}/api/ai/extract-payment`, { method: "POST", body: "{}" }),
    ]) {
      const respondWith = vi.fn();
      handlers.fetch!({ request, respondWith });
      expect(respondWith).not.toHaveBeenCalled();
    }
  });

  it("keeps the share cache on activation, drops stale caches and prunes old receipts", async () => {
    const now = Date.now();
    const cache = await caches.open("rekora-shared-receipts-v1");
    await cache.put(
      `${ORIGIN}/__shared/${now - 25 * 3600_000}-old`,
      new Response(PNG, {
        headers: { "Content-Type": "image/png", "X-Shared-At": String(now - 25 * 3600_000) },
      })
    );
    await cache.put(
      `${ORIGIN}/__shared/${now - 1000}-fresh`,
      new Response(PNG, {
        headers: { "Content-Type": "image/png", "X-Shared-At": String(now - 1000) },
      })
    );
    await caches.open("stale-cache-from-an-old-deploy");

    let activation: Promise<unknown> | null = null;
    handlers.activate!({
      waitUntil: (promise: Promise<unknown>) => {
        activation = promise;
      },
    });
    await activation;

    // Activation used to delete every cache except the shell: the share cache
    // must survive it, while genuinely stale caches are removed.
    expect((await caches.keys()).slice().sort()).toEqual(["rekora-shared-receipts-v1"]);
    const keys = (await cache.keys()).map((request) => request.url);
    expect(keys).toHaveLength(1);
    expect(keys[0]).toContain("fresh");
  });
});

describe("app side: taking a shared receipt", () => {
  async function park(id: string, blob: Blob, sharedAt: number) {
    const cache = await caches.open("rekora-shared-receipts-v1");
    await cache.put(
      `${ORIGIN}/__shared/${id}`,
      new Response(blob, {
        headers: { "Content-Type": blob.type, "X-Shared-At": String(sharedAt) },
      })
    );
  }

  it("hands over the oldest receipt exactly once", async () => {
    const now = Date.now();
    await park(`${now - 5000}-a`, PNG, now - 5000);
    await park(`${now - 1000}-b`, new Blob([new Uint8Array([1])], { type: "image/jpeg" }), now - 1000);

    const first = await takeSharedReceipt(caches, now);
    expect("file" in first).toBe(true);
    if (!("file" in first)) return;
    expect(first.file.type).toBe("image/png");
    expect(new Uint8Array(await first.file.arrayBuffer())).toEqual(
      new Uint8Array(await PNG.arrayBuffer())
    );

    const second = await takeSharedReceipt(caches, now);
    expect("file" in second && second.file.type).toBe("image/jpeg");
    expect(await takeSharedReceipt(caches, now)).toEqual({ empty: true });
  });

  it("drops a receipt that sat unopened for more than a day", async () => {
    const now = Date.now();
    await park(`${now - 25 * 3600_000}-old`, PNG, now - 25 * 3600_000);

    expect(await takeSharedReceipt(caches, now)).toEqual({ expired: true });
    // Removed, so it is not offered again next time.
    expect(await sharedEntries()).toHaveLength(0);
  });

  it("ignores entries that are not images and storage that is unavailable", async () => {
    await park(`${Date.now()}-x`, new Blob(["nope"], { type: "text/plain" }), Date.now());
    expect(await takeSharedReceipt(caches)).toEqual({ expired: true });
    expect(await takeSharedReceipt(undefined as never)).toEqual({ empty: true });
  });

  it("end to end: a screenshot parked by the service worker is picked up intact", async () => {
    const response = await share(PNG);
    expect(response!.headers.get("Location")).toBe(`${ORIGIN}/?share=received`);

    const pickup = await takeSharedReceipt(caches);
    expect("file" in pickup && pickup.file.type).toBe("image/png");
    expect("file" in pickup && pickup.file.size).toBe(PNG.size);
  });
});
