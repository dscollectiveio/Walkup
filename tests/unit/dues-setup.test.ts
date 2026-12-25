import { describe, expect, it } from "vitest";
import { hasWayToPay } from "@/lib/dues/payment-details";
import { duesStep, parseDues, snapStart, startMonths } from "@/lib/setup/dues";

describe("dues wizard rules", () => {
  it("opens the first screen that still needs an answer", () => {
    expect(duesStep({ amounts: 0, wayToPay: true })).toBe("amount");
    expect(duesStep({ amounts: 3, wayToPay: false })).toBe("day");
    expect(duesStep({ amounts: 3, wayToPay: true })).toBe("done");
  });
  it("reads plain amounts and refuses the rest", () => {
    expect(parseDues("$1,250")).toBe("1250.00");
    expect(parseDues("416.67")).toBe("416.67");
    for (const bad of ["", "0", "-5", "12.345", "abc", "100 a month"]) expect(parseDues(bad)).toBeNull();
  });
  it("offers January of this year to a year ahead, and snaps to the schedule", () => {
    const m = startMonths("2026-12-22");
    expect([m[0], m.at(-1), m.length]).toEqual(["2026-01-01", "2027-12-01", 24]);
    expect(startMonths("2026-01-05").at(-1)).toBe("2027-01-01");
    expect(snapStart("2026-12-01", "monthly")).toBe("2026-12-01");
    expect(snapStart("2026-12-01", "quarterly")).toBe("2026-10-01");
    expect(snapStart("2026-12-01", "annual")).toBe("2026-01-01");
  });
  it("counts a way to pay only when owners could really use it", () => {
    expect(hasWayToPay({ dues_payee_name: "Oak Condo" })).toBe(false);
    expect(hasWayToPay({ dues_payee_name: "Oak Condo", dues_account_number: "123456" })).toBe(false);
    expect(hasWayToPay({ dues_mailing_address: "1 Main St" })).toBe(true);
    expect(hasWayToPay({ dues_zelle_phone: "(312) 555-0142" })).toBe(true);
  });
});
