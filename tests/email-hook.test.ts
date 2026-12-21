import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as emailHookPost } from "@/app/api/auth/email-hook/route";
import {
  formatOtpEmail,
  maskEmailForLog,
  sendOtpEmail,
} from "@/lib/email/resend";
import { resetRateLimitsForTest } from "@/lib/sms/rate-limit";
import {
  signStandardWebhookPayload,
  verifyStandardWebhookSignature,
} from "@/lib/sms/webhook";

const TEST_SECRET = "v1,whsec_dGVzdC1zZWNyZXQta2V5LWVtYWlsLTIwMjY=";

afterEach(() => {
  resetRateLimitsForTest();
  vi.unstubAllGlobals();
  delete process.env.SEND_EMAIL_HOOK_SECRET;
  delete process.env.SUPABASE_AUTH_HOOK_SECRET;
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_FROM_EMAIL;
});

describe("Resend confirmation-code delivery", () => {
  it("formats a warm confirmation email and masks addresses in logs", () => {
    const email = formatOtpEmail({ otp: "482910", emailActionType: "signup" });
    expect(email.subject).toContain("confirmation code");
    expect(email.text).toContain("482910");
    expect(email.html).toContain("482910");

    const magicLink = formatOtpEmail({
      otp: "482910",
      emailActionType: "magiclink",
    });
    expect(magicLink.subject).toContain("sign-in code");
    expect(maskEmailForLog("adaeze@example.com")).toBe("a***@example.com");
  });

  it("sends one-time codes through Resend and reports provider errors", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "REKORA <onboarding@resend.dev>";

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "msg_123" }), { status: 200 })
    );

    const ok = await sendOtpEmail({
      to: "owner@example.com",
      otp: "123456",
      emailActionType: "signup",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(ok.ok).toBe(true);
    expect(ok.provider).toBe("resend");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(
      (fetchMock.mock.calls[0]?.[1] as RequestInit).body as string
    ) as { to: string[]; subject: string };
    expect(body.to).toEqual(["owner@example.com"]);
    expect(body.subject).toContain("confirmation code");

    const failingFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ message: "Only verified recipients are allowed" }),
        { status: 403 }
      )
    );
    const failed = await sendOtpEmail({
      to: "other@example.com",
      otp: "123456",
      fetchImpl: failingFetch as unknown as typeof fetch,
    });
    expect(failed.ok).toBe(false);
    expect(failed.error).toContain("verified recipients");
  });

  it("rejects unsigned email-hook payloads and accepts signed ones", async () => {
    process.env.SEND_EMAIL_HOOK_SECRET = TEST_SECRET;
    process.env.RESEND_API_KEY = "re_test_key";

    const rawBody = JSON.stringify({
      user: { email: "owner@example.com" },
      email_data: { token: "123456", email_action_type: "signup" },
    });
    const now = Math.floor(Date.now() / 1000);
    const signature = signStandardWebhookPayload(
      TEST_SECRET,
      "msg_email_1",
      String(now),
      rawBody
    );

    expect(
      verifyStandardWebhookSignature({
        secret: TEST_SECRET,
        webhookId: "msg_email_1",
        webhookTimestamp: String(now),
        webhookSignature: signature,
        rawBody,
      })
    ).toBe(true);

    const badRes = await emailHookPost(
      new Request("http://localhost:3000/api/auth/email-hook", {
        method: "POST",
        headers: {
          "webhook-id": "msg_email_bad",
          "webhook-timestamp": String(now),
          "webhook-signature": "v1,invalid",
        },
        body: rawBody,
      })
    );
    expect(badRes.status).toBe(401);

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "msg_123" }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const okRes = await emailHookPost(
      new Request("http://localhost:3000/api/auth/email-hook", {
        method: "POST",
        headers: {
          "webhook-id": "msg_email_1",
          "webhook-timestamp": String(now),
          "webhook-signature": signature,
          "x-forwarded-for": "102.89.1.10",
        },
        body: rawBody,
      })
    );
    expect(okRes.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
