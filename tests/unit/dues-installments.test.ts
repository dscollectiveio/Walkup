import { describe, expect, it } from "vitest";
import { dueDaySentence, dueOnFor, installmentsDueNow, ordinal, periodStartsThrough, upcomingDueOn, upcomingInstallment } from "@/lib/dues/installments";

describe("installments", () => {
  it("lists every monthly period since the plan started", () => {
    expect(periodStartsThrough("monthly", "2026-01-01", null, "2026-04-10")).toEqual(["2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01"]);
  });
  it("starts a mid-month plan with the next period", () => {
    expect(periodStartsThrough("monthly", "2026-01-15", null, "2026-03-10")).toEqual(["2026-02-01", "2026-03-01"]);
  });
  it("lists quarters and years", () => {
    expect(periodStartsThrough("quarterly", "2026-01-01", null, "2026-11-13")).toEqual(["2026-01-01", "2026-04-01", "2026-07-01", "2026-10-01"]);
    expect(periodStartsThrough("annual", "2025-01-01", null, "2026-11-13")).toEqual(["2025-01-01", "2026-01-01"]);
  });
  it("stops at the plan's end and returns nothing before the start", () => {
    expect(periodStartsThrough("monthly", "2026-01-01", "2026-02-15", "2026-11-13")).toEqual(["2026-01-01", "2026-02-01"]);
    expect(periodStartsThrough("monthly", "2027-01-01", null, "2026-11-13")).toEqual([]);
  });
  it("puts the due day in the period's first month", () => {
    expect(dueOnFor("monthly", "2026-03-01", 5)).toBe("2026-03-05");
    expect(dueOnFor("quarterly", "2026-04-01", 5)).toBe("2026-04-05");
    expect(dueOnFor("one_time", "2026-04-09", 5)).toBe("2026-04-09");
  });
  it("says the day in words", () => {
    expect(ordinal(1)).toBe("1st");
    expect(ordinal(12)).toBe("12th");
    expect(ordinal(22)).toBe("22nd");
    expect(dueDaySentence(5)).toContain("the 5th of January, April, July and October");
  });
});


describe("upcomingDueOn", () => {
  it("finds next month's installment on the due day when this month is already charged", () => {
    const charged = new Set(["2026-11-01"]);
    expect(upcomingDueOn("monthly", "2026-01-01", null, "2026-11-13", 1, charged)).toBe("2026-12-01");
  });
  it("counts an uncharged installment that is due today", () => {
    expect(upcomingDueOn("monthly", "2026-01-01", null, "2026-11-01", 1, new Set())).toBe("2026-11-01");
  });
  it("follows the due day and the frequency", () => {
    expect(upcomingDueOn("quarterly", "2026-01-01", null, "2026-11-13", 5, new Set())).toBe("2027-01-05");
  });
  it("is null once a plan has ended", () => {
    expect(upcomingDueOn("monthly", "2026-01-01", "2026-10-31", "2026-11-13", 1, new Set())).toBeNull();
  });

  it("never counts an installment before its due date as due", () => {
    // Due on the 15th: on Nov 13 the November installment is coming up, not due.
    expect(installmentsDueNow("monthly", "2026-10-01", null, "2026-11-13", 15, new Set())).toEqual(["2026-10-01"]);
    expect(installmentsDueNow("monthly", "2026-10-01", null, "2026-11-15", 15, new Set())).toEqual(["2026-10-01", "2026-11-01"]);
    expect(installmentsDueNow("monthly", "2026-10-01", null, "2026-11-13", 1, new Set(["2026-10-01"]))).toEqual(["2026-11-01"]);
  });
  it("names the next installment that has no charge yet", () => {
    expect(upcomingInstallment("monthly", "2026-10-01", null, "2026-11-13", 1, new Set(["2026-10-01", "2026-11-01"]))).toEqual({
      periodStart: "2026-12-01",
      dueOn: "2026-12-01",
    });
  });
});
