import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { buildReport, emailDraft, emailSubject, reportFilename } from "@/app/financial-statements/report";
import type { Statement } from "@/app/financial-statements/data";

const statement = {
  association: { display_name: "2158 N Damen HOA" },
  bounds: { label: "Oct 2026", start: "2026-10-01", end: "2026-10-31" },
  incomeRows: [{ account_name: "Assessments", amount: 1000 }],
  expenseRows: [{ account_name: "Insurance", amount: 400 }],
  totalIncome: 1000,
  totalExpenses: 400,
  netIncome: 600,
} as unknown as Statement;

describe("financial report email", () => {
  const report = buildReport([statement])!;
  it("says the PDF is attached when it is", () => {
    const text = emailDraft(report, "full", { attached: true });
    expect(text).toContain("Attached is the PDF of the Profit & Loss for Oct 2026");
    expect(text).not.toContain("if you'd like to attach it");
  });
  it("keeps the attach-it-yourself wording for the mail-app draft", () => {
    expect(emailDraft(report, "full")).toContain("if you'd like to attach it");
  });
  it("names the file and subject for the report that is sent", () => {
    expect(reportFilename(report, "expenses")).toBe("2158 N Damen HOA - Expenses - Oct 2026.pdf");
    expect(emailSubject(report, "full")).toBe("2158 N Damen HOA: Profit & Loss, Oct 2026");
  });
});
