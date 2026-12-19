import { describe, expect, it } from "vitest";
import {
  formatNigerianPhoneForDisplay,
  maskPhoneForLog,
  normalizeNigerianPhone,
} from "@/lib/phone";

describe("Nigerian phone normalization", () => {
  it("normalizes local 11-digit and 234 numbers into E.164", () => {
    expect(normalizeNigerianPhone("0803 412 8890")).toBe("+2348034128890");
    expect(normalizeNigerianPhone("08034128890")).toBe("+2348034128890");
    expect(normalizeNigerianPhone("2348034128890")).toBe("+2348034128890");
    expect(normalizeNigerianPhone("+234 803 412 8890")).toBe("+2348034128890");
    expect(normalizeNigerianPhone("8034128890")).toBe("+2348034128890");
    expect(normalizeNigerianPhone("09130001122")).toBe("+2349130001122");
  });

  it("rejects invalid lengths and non-Nigerian prefixes", () => {
    expect(normalizeNigerianPhone("")).toBeNull();
    expect(normalizeNigerianPhone("0803123")).toBeNull();
    expect(normalizeNigerianPhone("01034128890")).toBeNull();
    expect(normalizeNigerianPhone("+447911123456")).toBeNull();
  });

  it("formats for display and masks for safe logs", () => {
    expect(formatNigerianPhoneForDisplay("+2348034128890")).toBe("0803 412 8890");
    expect(maskPhoneForLog("+2348034128890")).toBe("+234***890");
  });
});
