import { describe, expect, it } from "vitest";
import { garmentCodeFromFileNumber, searchTerms, slugify } from "@/lib/catalog/normalize";
import { formatInZone } from "@/lib/format";

describe("catalog helpers", () => {
  it("expands common seller shorthand", () => {
    expect(searchTerms("CC Ivory tee")).toEqual(["comfort", "colors", "ivory", "t-shirt"]);
    expect(searchTerms("  women   back ")).toEqual(["woman", "back"]);
  });
  it("caps the number of terms", () => {
    expect(searchTerms("a b c d e f g h i j k").length).toBe(8);
  });
  it("detects garment codes from file numbers, longest suffix first", () => {
    expect(garmentCodeFromFileNumber("ivory12.c1717")).toBe("c1717");
    expect(garmentCodeFromFileNumber("pink3.5000b")).toBe("5000b");
    expect(garmentCodeFromFileNumber("black1.5000")).toBe("5000");
    expect(garmentCodeFromFileNumber("random")).toBe("");
  });
  it("slugifies bundle names", () => {
    expect(slugify("Comfort Colors C1717 Bundle 209")).toBe("comfort-colors-c1717-bundle-209");
  });
  it("formats dates with an explicit timezone", () => {
    expect(formatInZone("2026-12-10T14:00:00Z", "UTC")).toBe("Dec 10, 2026, 14:00 UTC");
    expect(formatInZone("2026-12-10T14:00:00Z", "America/New_York")).toBe("Dec 10, 2026, 09:00 EST");
  });
});

import { zonedLocalToUtc } from "@/lib/format";
describe("zonedLocalToUtc", () => {
  it("interprets admin-entered times in the business timezone", () => {
    expect(zonedLocalToUtc("2026-11-10T14:00", "UTC")?.toISOString()).toBe("2026-11-10T14:00:00.000Z");
    expect(zonedLocalToUtc("2026-11-10T09:00", "America/New_York")?.toISOString()).toBe("2026-11-10T14:00:00.000Z");
    expect(zonedLocalToUtc("2026-07-10T09:00", "America/New_York")?.toISOString()).toBe("2026-07-10T13:00:00.000Z");
    expect(zonedLocalToUtc("2026-11-10T12:00", "Europe/Istanbul")?.toISOString()).toBe("2026-11-10T09:00:00.000Z");
    expect(zonedLocalToUtc("2026-11-10", "UTC")?.toISOString()).toBe("2026-11-10T00:00:00.000Z");
    expect(zonedLocalToUtc("garbage", "UTC")).toBeNull();
  });
});
