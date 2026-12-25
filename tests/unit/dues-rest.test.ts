import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { allocateOldestFirst, filePayment } from "@/lib/dues/file-payment";
import { AUTO_CHARGE_SERVICE_RPC_ALLOWED } from "@/lib/dues/auto-charge-service-rpc";
import { balancesAsOf, parseUnitBalance } from "@/lib/setup/dues";

describe("where a payment is filed (3.007)", () => {
  const unit = { owedCents: 0, pledgeLeftCents: null, required: false };
  it("goes to dues whenever something is owed, or the contribution is required", () => {
    expect(filePayment(25000, { ...unit, owedCents: 1, pledgeLeftCents: 50000 })).toBe("dues");
    expect(filePayment(25000, { ...unit, pledgeLeftCents: 50000, required: true })).toBe("dues");
  });
  it("is a reserve gift only when nothing is owed and it fits what the unit agreed to give", () => {
    expect(filePayment(25000, { ...unit, pledgeLeftCents: 25000 })).toBe("reserve");
    expect(filePayment(25001, { ...unit, pledgeLeftCents: 25000 })).toBe("dues");
    expect(filePayment(25000, unit)).toBe("dues");
    expect(filePayment(0, { ...unit, pledgeLeftCents: 25000 })).toBe("dues");
  });
  it("pays the oldest charge first, to the cent, and never more than was received", () => {
    const charges = [{ id: "a", balanceCents: 10010 }, { id: "b", balanceCents: 20000 }, { id: "c", balanceCents: 5 }];
    expect(allocateOldestFirst(15015, charges)).toEqual([{ charge_id: "a", amount: 100.1 }, { charge_id: "b", amount: 50.05 }]);
    expect(allocateOldestFirst(99999, charges).reduce((t, x) => t + Math.round(x.amount * 100), 0)).toBe(30015);
    expect(allocateOldestFirst(500, [])).toEqual([]);
  });
});

describe("what a unit already owed (2.042)", () => {
  it("is dated the day before Walkup's own dues begin", () => {
    expect(balancesAsOf("2026-12-22", "2026-03-01", "2026-01-01")).toBe("2026-02-28");
    expect(balancesAsOf("2026-12-22", null, "2026-12-01")).toBe("2026-11-30");
    expect(balancesAsOf("2026-12-22", null, "2027-01-01")).toBe("2026-12-21");
    expect(balancesAsOf("2026-12-22", null, null)).toBe("2026-12-21");
  });
  it("reads an amount, a blank, and nothing else", () => {
    expect(parseUnitBalance("$1,250.5")).toBe("1250.50");
    expect([parseUnitBalance(""), parseUnitBalance("0")]).toEqual([null, null]);
    for (const bad of ["-5", "abc", "1.234", "1e3"]) expect(parseUnitBalance(bad), bad).toBeUndefined();
  });
});

it("the daily job can run only the three automatic dues functions", () => {
  expect([...AUTO_CHARGE_SERVICE_RPC_ALLOWED].sort()).toEqual(["dues_run_auto_charge", "dues_run_auto_match", "dues_run_payout_match"]);
});
