import { describe, expect, it } from "vitest";
import { bankStep, booksYearLabel, booksYearStart, looksLikeSavings, startDateProblem } from "@/lib/setup/bank";

describe("Bank wizard choices", () => {
  it("names the books year and finds its first day", () => {
    expect(booksYearLabel(12)).toBe("January to December");
    expect(booksYearLabel(6)).toBe("July to June");
    expect(booksYearStart(12, "2026-12-22")).toBe("2026-01-01");
    expect(booksYearStart(6, "2026-12-22")).toBe("2026-07-01");
    expect(booksYearStart(6, "2026-06-30")).toBe("2025-07-01");
    expect(booksYearStart(11, "2026-12-01")).toBe("2026-12-01");
  });

  it("refuses a start date the bank can't honor", () => {
    expect(startDateProblem("2026-01-01", "2026-12-22")).toBeNull();
    expect(startDateProblem("2026-12-23", "2026-12-22")).toMatch(/earlier/);
    expect(startDateProblem("2020-01-01", "2026-12-22")).toMatch(/two years/);
    expect(startDateProblem("2026-02-31", "2026-12-22")).toBe("Pick a date.");
    expect(startDateProblem("", "2026-12-22")).toBe("Pick a date.");
  });

  it("asks about accounts only when there are several and one is unanswered", () => {
    expect(bankStep({ connected: false, cashAccounts: 0, answered: 0 })).toBe("connect");
    expect(bankStep({ connected: true, cashAccounts: 1, answered: 0 })).toBe("done");
    expect(bankStep({ connected: true, cashAccounts: 2, answered: 1 })).toBe("accounts");
    expect(bankStep({ connected: true, cashAccounts: 2, answered: 2 })).toBe("done");
  });

  it("pre-answers savings from the bank's own type, then the name", () => {
    expect(looksLikeSavings({ name: "Main", subtype: "savings" })).toBe(true);
    expect(looksLikeSavings({ name: "Savings Plus", subtype: "checking" })).toBe(false);
    expect(looksLikeSavings({ name: "Reserve fund" })).toBe(true);
  });
});
