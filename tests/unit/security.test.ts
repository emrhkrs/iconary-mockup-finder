import { describe, expect, it } from "vitest";
import { hashEmail, maskEmail, randomToken, safeEqual, sha256 } from "@/lib/security/tokens";

describe("tokens", () => {
  it("generates unique 256-bit url-safe tokens", () => {
    const a = randomToken();
    const b = randomToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
  it("hashes deterministically and never returns the input", () => {
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("compares in constant time and handles bad input", () => {
    expect(safeEqual("secret", "secret")).toBe(true);
    expect(safeEqual("secret", "secreT")).toBe(false);
    expect(safeEqual("secret", "secret-longer")).toBe(false);
    expect(safeEqual(undefined, "x")).toBe(false);
  });
  it("normalizes emails before hashing", () => {
    expect(hashEmail(" Jane@Example.COM ")).toBe(hashEmail("jane@example.com"));
  });
  it("masks emails for admin display", () => {
    expect(maskEmail("jane.doe@gmail.com")).toBe("j•••e@gmail.com");
    expect(maskEmail("ab@x.io")).toBe("a@x.io");
  });
});
