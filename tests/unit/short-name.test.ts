import { describe, expect, it } from "vitest";
import { shortNameFromStreet } from "@/lib/address/short-name";

describe("short name from a street address", () => {
  it("drops the street type", () => {
    expect(shortNameFromStreet("2158 N Damen Ave")).toBe("2158 N Damen");
    expect(shortNameFromStreet("2158 N. Damen Ave.")).toBe("2158 N. Damen");
    expect(shortNameFromStreet("123 Main St")).toBe("123 Main");
    expect(shortNameFromStreet("45 Lake Shore Drive")).toBe("45 Lake Shore");
  });
  it("drops a unit, a direction after the type, and anything after a comma", () => {
    expect(shortNameFromStreet("123 Main St Apt 4")).toBe("123 Main");
    expect(shortNameFromStreet("123 Main St NW")).toBe("123 Main");
    expect(shortNameFromStreet("123 Main St, Chicago, IL")).toBe("123 Main");
  });
  it("keeps a street named like a street type", () => {
    expect(shortNameFromStreet("100 Court St")).toBe("100 Court");
    expect(shortNameFromStreet("9 Park Ave")).toBe("9 Park");
  });
  it("returns the text as typed when there is nothing safe to drop", () => {
    expect(shortNameFromStreet("Maple Court")).toBe("Maple Court");
    expect(shortNameFromStreet("12 Broadway")).toBe("12 Broadway");
    expect(shortNameFromStreet("")).toBe("");
  });
});
