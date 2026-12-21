import { describe, expect, it } from "vitest";
import { sanitizeNextPath } from "@/lib/auth/redirect";

describe("sanitizeNextPath", () => {
  it("keeps safe in-app paths and falls back to home", () => {
    expect(sanitizeNextPath("/owing")).toBe("/owing");
    expect(sanitizeNextPath("/sales/123?tab=payments")).toBe(
      "/sales/123?tab=payments"
    );
    expect(sanitizeNextPath(null)).toBe("/");
    expect(sanitizeNextPath("")).toBe("/");
    expect(sanitizeNextPath("https://evil.example")).toBe("/");
    expect(sanitizeNextPath("//evil.example")).toBe("/");
    expect(sanitizeNextPath("/\\evil.example")).toBe("/");
  });
});
