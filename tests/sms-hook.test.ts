import { afterEach, describe, expect, it } from "vitest";
import { GET as healthGet } from "@/app/api/health/route";
import { POST as smsHookPost } from "@/app/api/auth/sms-hook/route";
import { formatOtpSmsText } from "@/lib/sms/providers";
import { resetRateLimitsForTest } from "@/lib/sms/rate-limit";
import {
  signStandardWebhookPayload,
  verifyStandardWebhookSignature,
} from "@/lib/sms/webhook";

const TEST_SECRET = "v1,whsec_dGVzdC1zZWNyZXQta2V5LTEyMzQ1Njc4OTA=";

afterEach(() => {
  resetRateLimitsForTest();
  delete process.env.SUPABASE_AUTH_HOOK_SECRET;
});

describe("SMS webhook verification & route", () => {
  const rawBody = JSON.stringify({
    user: { phone: "+2348034128890" },
    sms: { otp: "123456" },
  });

  it("accepts a valid Standard Webhooks signature within timestamp window", () => {
    const now = 1766100000;
    const webhookId = "msg_123";
    const webhookTimestamp = String(now);
    const sig = signStandardWebhookPayload(
      TEST_SECRET,
      webhookId,
      webhookTimestamp,
      rawBody
    );

    expect(
      verifyStandardWebhookSignature({
        secret: TEST_SECRET,
        webhookId,
        webhookTimestamp,
        webhookSignature: sig,
        rawBody,
        nowSeconds: now + 10,
      })
    ).toBe(true);
  });

  it("rejects tampered payloads and expired timestamps", () => {
    const now = 1766100000;
    const webhookId = "msg_123";
    const webhookTimestamp = String(now);
    const sig = signStandardWebhookPayload(
      TEST_SECRET,
      webhookId,
      webhookTimestamp,
      rawBody
    );

    expect(
      verifyStandardWebhookSignature({
        secret: TEST_SECRET,
        webhookId,
        webhookTimestamp,
        webhookSignature: sig,
        rawBody: '{"tampered":true}',
        nowSeconds: now,
      })
    ).toBe(false);

    expect(
      verifyStandardWebhookSignature({
        secret: TEST_SECRET,
        webhookId,
        webhookTimestamp,
        webhookSignature: sig,
        rawBody,
        nowSeconds: now + 600,
      })
    ).toBe(false);
  });

  it("formats warm OTP SMS copy without leaking extra details", () => {
    expect(formatOtpSmsText("482910")).toContain("482910");
    expect(formatOtpSmsText("482910")).toContain("REKORA");
  });

  it("rejects unsigned POST /api/auth/sms-hook with 401 and dispatches signed requests with 200 and 429 rate-limit", async () => {
    process.env.SUPABASE_AUTH_HOOK_SECRET = TEST_SECRET;
    const nowSec = Math.floor(Date.now() / 1000);

    const badReq = new Request("http://localhost:3000/api/auth/sms-hook", {
      method: "POST",
      headers: {
        "webhook-id": "msg_bad",
        "webhook-timestamp": String(nowSec),
        "webhook-signature": "v1,invalid",
      },
      body: rawBody,
    });
    const badRes = await smsHookPost(badReq);
    expect(badRes.status).toBe(401);

    const sig = signStandardWebhookPayload(
      TEST_SECRET,
      "msg_good",
      String(nowSec),
      rawBody
    );

    for (let i = 0; i < 5; i++) {
      const okReq = new Request("http://localhost:3000/api/auth/sms-hook", {
        method: "POST",
        headers: {
          "webhook-id": "msg_good",
          "webhook-timestamp": String(nowSec),
          "webhook-signature": sig,
          "x-forwarded-for": "102.89.1.10",
        },
        body: rawBody,
      });
      const okRes = await smsHookPost(okReq);
      expect(okRes.status).toBe(200);
    }

    const limitedReq = new Request("http://localhost:3000/api/auth/sms-hook", {
      method: "POST",
      headers: {
        "webhook-id": "msg_good",
        "webhook-timestamp": String(nowSec),
        "webhook-signature": sig,
        "x-forwarded-for": "102.89.1.10",
      },
      body: rawBody,
    });
    const limitedRes = await smsHookPost(limitedReq);
    expect(limitedRes.status).toBe(429);
  });

  it("reports health readiness at GET /api/health", async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      timezone: string;
      ai: { provider: string };
    };
    expect(json.ok).toBe(true);
    expect(json.timezone).toBe("Africa/Lagos");
    expect(json.ai.provider).toBe("google-gemini");
  });
});
