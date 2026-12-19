import { afterEach, describe, expect, it, vi } from "vitest";
import { sendOtpSms } from "@/lib/sms/providers";
import {
  checkSlidingWindowLimit,
  resetRateLimitsForTest,
} from "@/lib/sms/rate-limit";

afterEach(() => {
  resetRateLimitsForTest();
  delete process.env.SMS_PROVIDER;
  delete process.env.TERMII_API_KEY;
  delete process.env.AFRICASTALKING_API_KEY;
  delete process.env.AFRICASTALKING_USERNAME;
});

describe("SMS rate limiter", () => {
  it("blocks requests over the sliding window limit and recovers after window expires", () => {
    const base = 1_700_000_000_000;
    for (let i = 0; i < 3; i++) {
      const res = checkSlidingWindowLimit({
        scope: "phone",
        identifier: "+2348034128890",
        maxRequests: 3,
        windowMs: 60_000,
        nowMs: base + i * 1000,
      });
      expect(res.allowed).toBe(true);
    }

    const blocked = checkSlidingWindowLimit({
      scope: "phone",
      identifier: "+2348034128890",
      maxRequests: 3,
      windowMs: 60_000,
      nowMs: base + 5_000,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    const recovered = checkSlidingWindowLimit({
      scope: "phone",
      identifier: "+2348034128890",
      maxRequests: 3,
      windowMs: 60_000,
      nowMs: base + 65_000,
    });
    expect(recovered.allowed).toBe(true);
  });
});

describe("SMS provider dispatch and failover", () => {
  it("falls back to Africa's Talking when Termii fails", async () => {
    process.env.SMS_PROVIDER = "termii";
    process.env.TERMII_API_KEY = "termii-test";
    process.env.AFRICASTALKING_API_KEY = "at-test";
    process.env.AFRICASTALKING_USERNAME = "rekora";

    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("Termii down", { status: 502 }))
      .mockResolvedValueOnce(new Response("OK", { status: 201 }));

    const result = await sendOtpSms("+2348034128890", "123456", mockFetch);

    expect(result.ok).toBe(true);
    expect(result.provider).toBe("africastalking");
    expect(result.fallbackUsed).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("treats Africa's Talking recipient statusCode >= 400 as a failed delivery and fails over", async () => {
    process.env.SMS_PROVIDER = "africastalking";
    process.env.TERMII_API_KEY = "termii-test";
    process.env.AFRICASTALKING_API_KEY = "at-test";
    process.env.AFRICASTALKING_USERNAME = "rekora";

    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            SMSMessageData: {
              Recipients: [{ statusCode: 403, status: "InvalidPhoneNumber" }],
            },
          }),
          { status: 201 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "ok" }), { status: 200 })
      );

    const result = await sendOtpSms("+2348034128890", "654321", mockFetch);

    expect(result.ok).toBe(true);
    expect(result.provider).toBe("termii");
    expect(result.fallbackUsed).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
