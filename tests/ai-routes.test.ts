import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

const session = vi.hoisted(() => ({ signedIn: true }));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: session.signedIn ? { id: "user-1" } : null },
        error: null,
      }),
    },
  }),
}));

const owing = vi.hoisted(() => ({ orders: [] as unknown[] }));

vi.mock("@/lib/data/repository", () => ({
  listOwing: vi.fn(async () => owing.orders),
}));

vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

import { POST as interpretVoice } from "@/app/api/ai/interpret-voice/route";
import { POST as extractPayment } from "@/app/api/ai/extract-payment/route";
import { resetRateLimitsForTest } from "@/lib/sms/rate-limit";

const ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "GOOGLE_API_KEY",
] as const;
const saved: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

function stubGemini(json: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status < 400,
    status,
    json: async () =>
      status < 400
        ? { candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }] }
        : { error: { message: "upstream failure" } },
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function call(
  handler: (request: Request) => Promise<Response>,
  body: unknown
) {
  return handler(
    new Request("http://localhost:3000/api/ai/test", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "203.0.113.9",
      },
      body: JSON.stringify(body),
    })
  );
}

function supabaseMode(on: boolean) {
  if (on) {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://rekora-test.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
  } else {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  }
}

const SALE_JSON = {
  intent: "sale",
  itemDescription: "3 shirts",
  quantity: 3,
  totalKobo: 4500000,
  amountPaidKobo: 3000000,
  paymentMethod: "transfer",
  customerName: "Ada",
  transcript: "I sold three shirts for 45k, paid 30k by transfer",
  confidence: 0.9,
  notes: [],
};

beforeEach(() => {
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  session.signedIn = true;
  owing.orders = [];
  resetRateLimitsForTest();
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

describe("POST /api/ai/interpret-voice", () => {
  it("requires a signed-in owner when sign-in is configured", async () => {
    supabaseMode(true);
    session.signedIn = false;

    const response = await call(interpretVoice, { transcript: "sold 2 shirts" });

    expect(response.status).toBe(401);
  });

  it("refuses anonymous use in production when sign-in is not configured", async () => {
    supabaseMode(false);
    vi.stubEnv("NODE_ENV", "production");
    try {
      const response = await call(interpretVoice, { transcript: "sold 2 shirts" });
      expect(response.status).toBe(503);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("rejects an empty note", async () => {
    const response = await call(interpretVoice, { transcript: "   " });
    expect(response.status).toBe(400);
  });

  it("returns a validated draft whose balance is recomputed, not taken from the model", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    const fetchMock = stubGemini({ ...SALE_JSON, balanceKobo: 99999999 });

    const response = await call(interpretVoice, { transcript: SALE_JSON.transcript });
    const data = (await response.json()) as {
      draft: { balanceKobo: number; source: string; amountPaidKobo: number };
      followUp: string | null;
      warning: string | null;
    };

    expect(response.status).toBe(200);
    expect(data.draft.balanceKobo).toBe(1500000);
    expect(data.draft.source).toBe("gemini");
    expect(data.followUp).toBeNull();
    expect(data.warning).toBeNull();

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const sent = String(init.body);
    expect(sent).not.toContain("test-key"); // key travels in a header only
    expect(sent).not.toContain("knownCustomers");
    expect(sent).not.toContain("openSales");
  });

  it("sends only the spoken note to the AI — never the owner's customer records", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    owing.orders = [
      {
        id: "sale-1",
        customer_name: "Chiamaka Okafor",
        description: "Secret wholesale order",
        balance_kobo: 900000,
        sale_date: "2026-12-20",
      },
    ];
    const fetchMock = stubGemini({
      intent: "payment_received",
      amountPaidKobo: 1000000,
      customerName: "John",
      paymentMethod: "transfer",
      transcript: "John just paid me ten thousand naira",
      confidence: 0.9,
      notes: [],
    });

    const response = await call(interpretVoice, {
      transcript: "John just paid me ten thousand naira for his order",
    });
    const data = (await response.json()) as {
      candidateOrders: Array<{ id: string }>;
      orderNeedsChoice: boolean;
      followUp: string | null;
    };

    expect(response.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const sent = String(init.body);
    expect(sent).not.toContain("Chiamaka");
    expect(sent).not.toContain("wholesale");

    // No open order for John: the assistant says so instead of guessing, but
    // still offers the open orders so the owner can pick one (the spoken name
    // may be a nickname). Nothing is chosen for them.
    expect(data.followUp).toMatch(/couldn't find an open order/i);
    expect(data.orderNeedsChoice).toBe(true);
    expect(data.candidateOrders.map((order) => ({ id: order.id }))).toEqual([
      { id: "sale-1" },
    ]);
  });

  it("caps the orders offered for a name with no match", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    owing.orders = Array.from({ length: 12 }, (_, index) => ({
      id: `sale-${index}`,
      customer_name: `Customer ${index}`,
      description: `Order ${index}`,
      balance_kobo: 1000,
      sale_date: "2026-12-20",
    }));
    stubGemini({
      intent: "payment_received",
      amountPaidKobo: 1000000,
      customerName: "Somebody",
      paymentMethod: "cash",
      transcript: "Somebody paid me ten thousand naira",
      confidence: 0.9,
      notes: [],
    });

    const response = await call(interpretVoice, {
      transcript: "Somebody paid me ten thousand naira",
    });
    const data = (await response.json()) as {
      candidateOrders: Array<{ id: string }>;
      orderNeedsChoice: boolean;
    };

    expect(response.status).toBe(200);
    expect(data.candidateOrders).toHaveLength(8);
    expect(data.orderNeedsChoice).toBe(true);
  });

  it("offers the matching open order and asks nothing when the payment is clear", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    owing.orders = [
      {
        id: "sale-1",
        customer_name: "John",
        description: "Shoes",
        balance_kobo: 900000,
        sale_date: "2026-12-20",
      },
    ];
    stubGemini({
      intent: "payment_received",
      amountPaidKobo: 1000000,
      customerName: "John",
      paymentMethod: "transfer",
      transcript: "John just paid me ten thousand naira",
      confidence: 0.9,
      notes: [],
    });

    const response = await call(interpretVoice, {
      transcript: "John just paid me ten thousand naira",
    });
    const data = (await response.json()) as {
      candidateOrders: Array<{ id: string }>;
      orderNeedsChoice: boolean;
      followUp: string | null;
    };

    expect(data.candidateOrders.map((order) => order.id)).toEqual(["sale-1"]);
    expect(data.orderNeedsChoice).toBe(false);
    expect(data.followUp).toBeNull();
  });

  it("asks which order when the customer has several, and offers all of them", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    owing.orders = [
      {
        id: "sale-1",
        customer_name: "John",
        description: "Shoes",
        balance_kobo: 900000,
        sale_date: "2026-12-20",
      },
      {
        id: "sale-2",
        customer_name: "John",
        description: "Caps",
        balance_kobo: 400000,
        sale_date: "2026-12-21",
      },
    ];
    stubGemini({
      intent: "payment_received",
      amountPaidKobo: 1000000,
      customerName: "John",
      paymentMethod: "transfer",
      transcript: "John just paid me ten thousand naira",
      confidence: 0.9,
      notes: [],
    });

    const response = await call(interpretVoice, {
      transcript: "John just paid me ten thousand naira",
    });
    const data = (await response.json()) as {
      candidateOrders: Array<{ id: string }>;
      orderNeedsChoice: boolean;
      followUp: string | null;
    };

    expect(data.candidateOrders.map((order) => order.id)).toEqual([
      "sale-1",
      "sale-2",
    ]);
    expect(data.orderNeedsChoice).toBe(true);
    expect(data.followUp).toMatch(/which order/i);
  });

  it("falls back to basic parsing with a visible warning when the AI is not configured", async () => {
    const response = await call(interpretVoice, {
      transcript:
        "I sold three shirts for forty-five thousand naira. The customer paid thirty thousand by transfer and owes me fifteen thousand.",
    });
    const data = (await response.json()) as {
      draft: { source: string; totalKobo: number; amountPaidKobo: number };
      warning: string | null;
    };

    expect(response.status).toBe(200);
    expect(data.draft.source).toBe("local");
    expect(data.draft.totalKobo).toBe(4500000);
    expect(data.draft.amountPaidKobo).toBe(3000000);
    expect(data.warning).toMatch(/basic speech parsing/i);
  });

  it("falls back with a visible warning when the AI service fails", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    stubGemini(null, 500);

    const response = await call(interpretVoice, { transcript: "I sold two shoes for 20k" });
    const data = (await response.json()) as {
      draft: { source: string };
      warning: string | null;
    };

    expect(response.status).toBe(200);
    expect(data.draft.source).toBe("local");
    expect(data.warning).toMatch(/temporarily unavailable/i);
  });
});

describe("POST /api/ai/interpret-voice — recorded speech fallback", () => {
  const audio = { audioBase64: "YXVkaW8=", mimeType: "audio/webm" };

  it("is unavailable without the AI service (no local parser can hear audio)", async () => {
    const response = await call(interpretVoice, audio);
    expect(response.status).toBe(503);
  });

  it("rejects audio formats the AI cannot read", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    const response = await call(interpretVoice, { ...audio, mimeType: "video/mp4" });
    expect(response.status).toBe(400);
  });

  it("rejects recordings that are too long", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    const response = await call(interpretVoice, {
      ...audio,
      audioBase64: "A".repeat(5 * 1024 * 1024 + 1),
    });
    expect(response.status).toBe(400);
  });

  it("transcribes and interprets a recording", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    const fetchMock = stubGemini(SALE_JSON);

    const response = await call(interpretVoice, audio);
    const data = (await response.json()) as {
      transcript: string;
      draft: { intent: string; totalKobo: number };
    };

    expect(response.status).toBe(200);
    expect(data.transcript).toBe(SALE_JSON.transcript);
    expect(data.draft.intent).toBe("sale");
    expect(data.draft.totalKobo).toBe(4500000);

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      contents: Array<{ parts: Array<{ inlineData?: { mimeType: string; data: string } }> }>;
    };
    expect(body.contents[0]!.parts[1]!.inlineData).toEqual({
      mimeType: "audio/webm",
      data: "YXVkaW8=",
    });
  });

  it("fails clearly when the AI cannot hear the recording (never invents a draft)", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    stubGemini(null, 500);

    const response = await call(interpretVoice, audio);
    const data = (await response.json()) as { error: string; draft?: unknown };

    expect(response.status).toBe(502);
    expect(data.draft).toBeUndefined();
    expect(data.error).toMatch(/couldn't listen/i);
  });
});

describe("POST /api/ai/interpret-voice — rate limit", () => {
  it("throttles a flood of requests", async () => {
    supabaseMode(false);
    let last: Response | null = null;
    // The voice scope allows 40 requests per 10 minutes.
    for (let i = 0; i < 41; i += 1) {
      last = await call(interpretVoice, { transcript: "sold one bag" });
    }
    expect(last!.status).toBe(429);
  });
});

describe("POST /api/ai/extract-payment", () => {
  // A plain transfer receipt names two people but says nothing about whose
  // phone it was photographed on, so the reader must not claim a direction.
  const RECEIPT_JSON = {
    direction: "unknown",
    amount: "₦25,000.00",
    paidOn: "2026-12-24",
    reference: "OP-998877",
    sender: "John Okafor",
    recipient: "Ada Fabrics",
    provider: "OPay",
    status: "successful",
    confidence: 0.9,
  };

  it("requires a signed-in owner when sign-in is configured", async () => {
    supabaseMode(true);
    session.signedIn = false;
    const response = await call(extractPayment, { imageBase64: "aW1n", mimeType: "image/jpeg" });
    expect(response.status).toBe(401);
  });

  it("is unavailable without the AI service (there is no honest local fallback for images)", async () => {
    const response = await call(extractPayment, { imageBase64: "aW1n", mimeType: "image/jpeg" });
    expect(response.status).toBe(503);
  });

  it("validates the image type, encoding and size", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    expect(
      (await call(extractPayment, { imageBase64: "aW1n", mimeType: "text/html" })).status
    ).toBe(400);
    expect(
      (await call(extractPayment, { imageBase64: "not base64!!", mimeType: "image/jpeg" })).status
    ).toBe(400);
    expect(
      (
        await call(extractPayment, {
          imageBase64: "A".repeat(3 * 1024 * 1024 + 10),
          mimeType: "image/jpeg",
        })
      ).status
    ).toBe(413);
  });

  it("reads the receipt and fingerprints the exact bytes on the server", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    const bytes = Buffer.from("fake-jpeg-bytes-for-test");
    const fetchMock = stubGemini(RECEIPT_JSON);

    const response = await call(extractPayment, {
      imageBase64: bytes.toString("base64"),
      mimeType: "image/jpeg",
    });
    const data = (await response.json()) as {
      extraction: {
        imageHash: string;
        amountKobo: number;
        reference: string;
        direction: string;
        sender: string | null;
        recipient: string | null;
        unconfirmedFields: string[];
        needsVerification: boolean;
      };
    };

    expect(response.status).toBe(200);
    expect(data.extraction.imageHash).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(data.extraction.amountKobo).toBe(2500000);
    expect(data.extraction.reference).toBe("OP-998877");
    // Both parties are kept; the direction is the owner's call, not the reader's.
    expect(data.extraction.direction).toBe("unknown");
    expect(data.extraction.unconfirmedFields).toContain("direction");
    expect(data.extraction.sender).toBe("John Okafor");
    expect(data.extraction.recipient).toBe("Ada Fabrics");
    // A screenshot is never treated as proof of settlement.
    expect(data.extraction.needsVerification).toBe(true);

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      contents: Array<{ parts: Array<{ inlineData?: unknown }> }>;
    };
    expect(body.contents[0]!.parts[1]!.inlineData).toEqual({
      mimeType: "image/jpeg",
      data: bytes.toString("base64"),
    });
  });

  it("does not record a guessed direction when the receipt only says 'successful'", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    stubGemini({
      ...RECEIPT_JSON,
      direction: "sent",
      directionEvidence: "Transfer successful",
    });

    const response = await call(extractPayment, { imageBase64: "aW1n", mimeType: "image/jpeg" });
    const data = (await response.json()) as {
      extraction: { direction: string; unconfirmedFields: string[] };
    };

    expect(response.status).toBe(200);
    expect(data.extraction.direction).toBe("unknown");
    expect(data.extraction.unconfirmedFields).toContain("direction");
  });

  it("fails clearly when the AI cannot read the image", async () => {
    process.env.GOOGLE_API_KEY = "test-key";
    stubGemini(null, 500);

    const response = await call(extractPayment, { imageBase64: "aW1n", mimeType: "image/png" });

    expect(response.status).toBe(502);
  });
});
