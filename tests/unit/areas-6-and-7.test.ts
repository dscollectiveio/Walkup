import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { complianceFor } from "@/lib/contractors/compliance";
import { w9DueFrom } from "@/lib/contractors/w9-due";
import { periodLabel } from "@/lib/insurance/format";
import { premiumTotals } from "@/lib/insurance/premium";
import { byNewestStart, policyStatus } from "@/lib/insurance/status";
import { isCopiedLine } from "@/lib/tax/copied-lines";
import { formatEin } from "@/lib/tax/ein";

describe("EIN", () => {
  it("accepts nine digits however they are typed and refuses anything else", () => {
    expect(formatEin("123456789")).toBe("12-3456789");
    expect(formatEin("12-3456789")).toBe("12-3456789");
    expect(formatEin("12345678")).toBeNull();
    expect(formatEin("12-34567890")).toBeNull();
    expect(formatEin("ab-cdefghi")).toBeNull();
  });
});

describe("confirming copied lines in one go", () => {
  const line = { source: "setting" as const, source_ref_json: { setting: "ein" }, value: "12-3456789", confidence: "high", proposed_value: null, confirmed_at: null };
  it("covers what the board saved, never a payment total or a line already changed", () => {
    expect(isCopiedLine(line)).toBe(true);
    expect(isCopiedLine({ ...line, source: "contractors", source_ref_json: { contractor: "v1" } })).toBe(true);
    expect(isCopiedLine({ ...line, source: "contractors", source_ref_json: { contractor: "v1", expense_ids: ["e1"] } })).toBe(false);
    expect(isCopiedLine({ ...line, source: "ledger" as never })).toBe(false);
    expect(isCopiedLine({ ...line, proposed_value: "98-7654321" })).toBe(false);
    expect(isCopiedLine({ ...line, value: null })).toBe(false);
  });
});

describe("asking for a W-9", () => {
  const base = {
    insured_until: "2030-01-01", license_number: "1", license_expires_on: null, w9_on_file: false, is_1099_exempt: false,
    status: "okay", archived_at: null, inUse: true, tradeNeedsLicense: false, trades: ["plumbing"],
  };

  it("starts at three quarters of the 1099 threshold", () => {
    const due = w9DueFrom([{ vendorId: "small", totalCents: 1_499_99 }, { vendorId: "near", totalCents: 1_500_00 }], 2_000_00);
    expect([...due]).toEqual(["near"]);
  });

  it("counts anyone paid when no threshold is on file", () => {
    expect([...w9DueFrom([{ vendorId: "a", totalCents: 5_00 }, { vendorId: "b", totalCents: 0 }], null)]).toEqual(["a"]);
  });

  it("raises nothing below it", () => {
    expect(complianceFor({ ...base, w9Due: false }, "2026-12-24").items).toEqual([]);
    expect(complianceFor({ ...base, w9Due: true }, "2026-12-24").items.map((i) => i.key)).toEqual(["w9_missing"]);
  });
});

describe("a policy with only an insurer and a renewal date", () => {
  const p = {
    id: "p1", coverage: "other", effective_from: null, effective_to: "2027-06-01", archived_at: null,
    replaced_by_policy_id: null, replaced_at: null, renewal_reminder_days: 60,
  };

  it("is active until the renewal date passes, whatever is missing", () => {
    expect(policyStatus(p, null, "2026-12-24")).toBe("active");
    expect(policyStatus(p, null, "2027-06-01")).toBe("active");
    expect(policyStatus(p, null, "2027-06-02")).toBe("expired");
  });

  it("never invents a start date or a premium", () => {
    expect(periodLabel(null, "2027-06-01")).toMatch(/^Renews /);
    expect(premiumTotals([{ annual_premium: null }, { annual_premium: "1200.00" }])).toBe("1200.00");
  });

  it("sorts after policies whose start is known", () => {
    expect([p, { ...p, id: "p2", effective_from: "2020-01-01" }].sort(byNewestStart).map((x) => x.id)).toEqual(["p2", "p1"]);
  });
});
