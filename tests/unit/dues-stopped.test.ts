import { describe, expect, it } from "vitest";
import { lastFullPeriodStart, stoppedDues } from "@/lib/dues/stopped";
import { unitStatusFor } from "@/lib/dues/unit-status";
import { yearCharged, type ChargeLine } from "@/lib/dues/status";

const charge = (period: string, over: Partial<{ status: string }> = {}) => ({ period_start: period, due_on: period, status: over.status ?? "paid" });

describe("stopped dues", () => {
  it("finds the last full period", () => {
    expect(lastFullPeriodStart("monthly", "2026-11-13")).toBe("2026-10-01");
    expect(lastFullPeriodStart("monthly", "2026-01-05")).toBe("2025-12-01");
    expect(lastFullPeriodStart("quarterly", "2026-11-13")).toBe("2026-07-01");
    expect(lastFullPeriodStart("annual", "2026-11-13")).toBe("2025-01-01");
  });

  it("flags a unit whose dues were charged January to June and nothing since", () => {
    const charges = ["01", "02", "03", "04", "05", "06"].map((m) => charge(`2026-${m}-01`));
    expect(stoppedDues({ charges, frequency: null, todayIso: "2026-11-13" })).toEqual({ periodStart: "2026-06-01", dueOn: "2026-06-01", monthName: "June" });
  });

  it("does not flag a unit charged through the last full period", () => {
    expect(stoppedDues({ charges: [charge("2026-09-01"), charge("2026-10-01")], frequency: "monthly", todayIso: "2026-11-13" })).toBeNull();
    expect(stoppedDues({ charges: [charge("2026-10-01")], frequency: "quarterly", todayIso: "2026-11-13" })).toBeNull();
  });

  it("does not flag a unit never charged this year, or one only charged last year", () => {
    expect(stoppedDues({ charges: [], frequency: null, todayIso: "2026-11-13" })).toBeNull();
    expect(stoppedDues({ charges: [charge("2025-12-01")], frequency: null, todayIso: "2026-11-13" })).toBeNull();
  });

  it("ignores waived charges", () => {
    expect(stoppedDues({ charges: [charge("2026-10-01", { status: "waived" }), charge("2026-06-01")], frequency: null, todayIso: "2026-11-13" })?.monthName).toBe("June");
  });

  it("shows 'dues stopped' in place of paid up, but past due still comes first", () => {
    const base = { overdueCents: 0, dueSoonCents: 0, dueLabel: "soon", creditCents: 0, setUp: true, unchargedInstallments: 0, pendingCents: 0, stoppedAfter: "June" };
    expect(unitStatusFor(base)).toEqual({ kind: "dues_stopped", afterLabel: "June" });
    expect(unitStatusFor({ ...base, overdueCents: 5000 })).toEqual({ kind: "past_due", cents: 5000 });
    expect(unitStatusFor({ ...base, stoppedAfter: null })).toEqual({ kind: "paid_up" });
  });
});

describe("year bar leaves out charges dated after today", () => {
  const line = (period: string, due: string, amountCents: number, balanceCents: number): ChargeLine => ({
    id: period,
    unit_id: "u",
    charge_type: "assessment",
    period_start: period,
    due_on: due,
    amountCents,
    balanceCents,
    status: balanceCents === 0 ? "paid" : "open",
    days_overdue: 0,
  });
  it("counts only what is due today or earlier", () => {
    const lines = [line("2026-10-01", "2026-10-01", 10000, 0), line("2026-12-31", "2026-12-31", 10000, 10000)];
    expect(yearCharged(lines, "2026", "2026-11-13")).toEqual({ chargedCents: 10000, paidCents: 10000 });
    expect(yearCharged(lines, "2026")).toEqual({ chargedCents: 20000, paidCents: 10000 });
  });
});
