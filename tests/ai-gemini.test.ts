import { afterEach, describe, expect, it, vi } from "vitest";
import {
  extractPaymentWithGemini,
  interpretVoiceAudioWithGemini,
  interpretVoiceWithGemini,
} from "@/lib/ai/gemini";

const ORIGINAL_KEY = process.env.GOOGLE_API_KEY;

afterEach(() => {
  vi.unstubAllGlobals();
  if (ORIGINAL_KEY === undefined) delete process.env.GOOGLE_API_KEY;
  else process.env.GOOGLE_API_KEY = ORIGINAL_KEY;
});

function mockGeminiJson(json: unknown) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(json) }],
          },
        },
      ],
    }),
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("server-only Gemini integration", () => {
  it("interprets a spoken sale and recomputes the balance independently", async () => {
    process.env.GOOGLE_API_KEY = "test-secret-key";
    const fetchMock = mockGeminiJson({
      intent: "sale",
      itemDescription: "3 shirts",
      quantity: 3,
      totalKobo: 4500000,
      amountPaidKobo: 3000000,
      balanceKobo: 12345,
      paymentMethod: "transfer",
      customerName: "Ada",
      confidence: 0.95,
    });

    const draft = await interpretVoiceWithGemini(
      "I sold three shirts for 45k, paid 30k by transfer",
      "2026-12-24"
    );

    expect(draft.intent).toBe("sale");
    expect(draft.balanceKobo).toBe(1500000);
    expect(draft.source).toBe("gemini");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain("test-secret-key");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(
      "test-secret-key"
    );
  });

  it("never sends customer or open-sale records to the model (privacy)", async () => {
    process.env.GOOGLE_API_KEY = "test-secret-key";
    const fetchMock = mockGeminiJson({
      intent: "sale",
      totalKobo: 1000000,
      amountPaidKobo: 0,
      transcript: "sold 2 shirts",
      confidence: 0.8,
      notes: [],
    });

    await interpretVoiceWithGemini("sold 2 shirts", "2026-12-24");

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      contents?: Array<{ parts?: Array<{ text?: string }> }>;
    };
    const sentText = (body.contents?.[0]?.parts ?? [])
      .map((part) => part.text ?? "")
      .join(" ");
    expect(sentText).not.toContain("knownCustomers");
    expect(sentText).not.toContain("openSales");
  });

  it("transcribes and interprets a recorded audio note (speech fallback)", async () => {
    process.env.GOOGLE_API_KEY = "test-secret-key";
    const fetchMock = mockGeminiJson({
      intent: "sale",
      itemDescription: "3 shirts",
      quantity: 3,
      totalKobo: 4500000,
      amountPaidKobo: 3000000,
      paymentMethod: "transfer",
      customerName: null,
      transcript: "I sold three shirts for 45k, paid 30k by transfer",
      confidence: 0.9,
      notes: [],
    });

    const result = await interpretVoiceAudioWithGemini({
      audioBase64: "YXVkaW8tYnl0ZXM=",
      mimeType: "audio/webm",
      todayLagos: "2026-12-24",
    });

    expect(result.transcript).toMatch(/three shirts|45k/i);
    expect(result.draft.intent).toBe("sale");
    expect(result.draft.totalKobo).toBe(4500000);
    expect(result.draft.balanceKobo).toBe(1500000);

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      contents?: Array<{ parts?: Array<{ inlineData?: { mimeType?: string } }> }>;
    };
    expect(body.contents?.[0]?.parts?.[1]?.inlineData?.mimeType).toBe(
      "audio/webm"
    );
  });

  it("extracts receipt fields without treating the screenshot as settled", async () => {
    process.env.GOOGLE_API_KEY = "test-secret-key";
    mockGeminiJson({
      direction: "received",
      amount: "₦25,000.00",
      paidOn: "2026-12-24",
      reference: "OP-998877",
      counterparty: "John Okafor",
      provider: "OPay",
      status: "successful",
      confidence: 0.88,
    });

    const extraction = await extractPaymentWithGemini({
      imageBase64: "aW1hZ2UtYnl0ZXM=",
      mimeType: "image/jpeg",
      todayLagos: "2026-12-24",
    });

    expect(extraction.amountKobo).toBe(2500000);
    expect(extraction.reference).toBe("OP-998877");
    expect(extraction.needsVerification).toBe(true);
  });

  it("throws a clear error when Gemini is not configured or returns invalid JSON", async () => {
    delete process.env.GOOGLE_API_KEY;
    await expect(
      interpretVoiceWithGemini("sold 2 shirts", "2026-12-24")
    ).rejects.toThrow(/not configured/i);

    process.env.GOOGLE_API_KEY = "test-secret-key";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: "not json" }] } }] }),
      })
    );
    await expect(
      extractPaymentWithGemini({
        imageBase64: "aW1hZ2UtYnl0ZXM=",
        mimeType: "image/jpeg",
        todayLagos: "2026-12-24",
      })
    ).rejects.toThrow(/could not read/i);
  });
});
