import { describe, expect, it } from "vitest";
import { complianceFor, isUtility } from "@/lib/contractors/compliance";
import { needsInsuranceUpload, needsW9, paperworkState, monthDay } from "@/lib/contractors/paperwork-label";
import { TRADES } from "@/lib/contractors/trades";
import { recentLabel } from "@/lib/contractors/search-history";
import { WANT_LABEL } from "@/lib/contractors/find-params";

const base = {
  insured_until: null,
  license_number: null,
  license_expires_on: null,
  w9_on_file: false,
  is_1099_exempt: false, w9Due: true,
  status: "preferred",
  archived_at: null,
  inUse: true,
  tradeNeedsLicense: false,
};

describe("utility contractors owe no paperwork", () => {
  it("has a Utility kind of work", () => {
    expect(TRADES.some((t) => t.slug === "utility" && t.label === "Utility")).toBe(true);
  });
  it("is left out of every check", () => {
    const r = complianceFor({ ...base, trades: ["utility"] }, "2026-11-13");
    expect(r.items).toEqual([]);
    expect(isUtility(["utility"])).toBe(true);
    expect(paperworkState({ utility: true, worst: r.items[0], insuredUntil: null, licenseExpiresOn: null })).toEqual({ kind: "none-needed" });
  });
  it("still flags a normal contractor", () => {
    const r = complianceFor({ ...base, trades: ["plumbing"] }, "2026-11-13");
    expect(needsW9(r.items)).toBe(true);
    expect(needsInsuranceUpload(r.items)).toBe(true);
  });
});

describe("paperwork wording", () => {
  const item = (key: string) => ({ key, tone: "warning", text: "", action: null }) as never;
  it("says it in a few words", () => {
    expect(paperworkState({ utility: false, worst: item("w9_missing"), insuredUntil: null, licenseExpiresOn: null })).toEqual({ kind: "problem", text: "W-9 missing" });
    expect(paperworkState({ utility: false, worst: item("coi_soon"), insuredUntil: "2026-11-30", licenseExpiresOn: null })).toEqual({ kind: "problem", text: "Insurance ends Nov 30" });
    expect(paperworkState({ utility: false, worst: item("coi_missing"), insuredUntil: null, licenseExpiresOn: null })).toEqual({ kind: "problem", text: "No insurance on file" });
    expect(paperworkState({ utility: false, worst: undefined, insuredUntil: null, licenseExpiresOn: null })).toEqual({ kind: "ok", text: "All set" });
    expect(monthDay("2026-03-04")).toBe("Mar 4");
  });
});

describe("search card wording", () => {
  it("shortens the labels", () => {
    expect(WANT_LABEL.condo_work).toBe("Works on condo buildings");
    expect(recentLabel({ href: "/repairs/find", job: "", tradeLabel: "Plumbing", phrase: "", miles: 15, minRating: 0, minReviews: 0, emergency: false, at: "" })).toBe("Plumbing · 15 mi");
  });
});
