import { describe, expect, it } from "vitest";
import {
  enableAppLock,
  isValidPinFormat,
  isValidRecoveryCodeFormat,
  normalizeRecoveryCode,
} from "@/lib/app-lock";

describe("app lock helpers", () => {
  it("accepts only 4 to 6 digit PINs", () => {
    expect(isValidPinFormat("1234")).toBe(true);
    expect(isValidPinFormat("123456")).toBe(true);
    expect(isValidPinFormat("123")).toBe(false);
    expect(isValidPinFormat("1234567")).toBe(false);
    expect(isValidPinFormat("12ab")).toBe(false);
  });

  it("normalises recovery codes without ambiguous characters", () => {
    expect(normalizeRecoveryCode(" ab-12 34 ")).toBe("AB1234");
    expect(isValidRecoveryCodeFormat("AB1234")).toBe(true);
    expect(isValidRecoveryCodeFormat("AB12")).toBe(false);
  });

  it("refuses to enable the lock with an invalid PIN", async () => {
    await expect(enableAppLock("123")).rejects.toThrow(/4 to 6 digits/);
  });
});
