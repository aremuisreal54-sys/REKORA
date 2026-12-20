import { describe, expect, it } from "vitest";
import { buildEvent, redactSensitive } from "@/lib/monitoring";

describe("monitoring redaction", () => {
  it("removes email addresses", () => {
    expect(redactSensitive("sign in failed for tunde@example.com")).toBe(
      "sign in failed for [email]"
    );
  });

  it("removes Nigerian phone numbers", () => {
    expect(redactSensitive("OTP for 08034128890 expired")).toBe(
      "OTP for [phone] expired"
    );
    expect(redactSensitive("OTP for +2348034128890 expired")).toBe(
      "OTP for [phone] expired"
    );
  });

  it("removes naira amounts and six-digit codes", () => {
    expect(redactSensitive("total ₦45,000 was paid with NGN 30000")).toBe(
      "total [amount] was paid with [amount]"
    );
    expect(redactSensitive("wrong code 123456 entered")).toBe(
      "wrong code [code] entered"
    );
  });

  it("sanitises event context and caps message length", () => {
    const event = buildEvent(
      {
        type: "error",
        level: "error",
        name: "Error",
        message: "x".repeat(2500),
        context: {
          target: "08034128890",
          retry: 2,
          skipped: null,
        },
      },
      "2026-12-20T00:00:00.000Z"
    );

    expect(event.message).toHaveLength(2000);
    expect(event.context).toEqual({ target: "[phone]", retry: 2 });
    expect(event.timestamp).toBe("2026-12-20T00:00:00.000Z");
    expect(event.sessionId).toBeTruthy();
  });
});
