// The short paperwork line in the contractors table: one dot and a few words. Pure.

import type { ComplianceItem } from "./compliance";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-30" -> "Nov 30". */
export function monthDay(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return m >= 1 && m <= 12 && d ? `${MONTHS[m - 1]} ${d}` : iso;
}

/** "2026-11-30" -> "Nov 2026". */
export function monthYearShort(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return m >= 1 && m <= 12 ? `${MONTHS[m - 1]} ${y}` : iso;
}

export type PaperworkState = { kind: "none-needed" } | { kind: "ok"; text: "All set" } | { kind: "problem"; text: string };

/**
 * What the Paperwork cell says. A utility owes nothing. Otherwise the worst problem in a few words, or "All set".
 * W-9 comes first as a missing item; the dates come from the contractor's own record.
 */
export function paperworkState(opts: {
  utility: boolean;
  worst: ComplianceItem | undefined;
  insuredUntil: string | null;
  licenseExpiresOn: string | null;
}): PaperworkState {
  if (opts.utility) return { kind: "none-needed" };
  const w = opts.worst;
  if (!w) return { kind: "ok", text: "All set" };
  switch (w.key) {
    case "w9_missing":
      return { kind: "problem", text: "W-9 missing" };
    case "coi_missing":
      return { kind: "problem", text: "No insurance on file" };
    case "coi_soon":
      return { kind: "problem", text: opts.insuredUntil ? `Insurance ends ${monthDay(opts.insuredUntil)}` : "Insurance ending soon" };
    case "coi_expired":
      return { kind: "problem", text: opts.insuredUntil ? `Insurance ended ${monthDay(opts.insuredUntil)}` : "Insurance date unclear" };
    case "license_missing":
      return { kind: "problem", text: "License missing" };
    case "license_soon":
      return { kind: "problem", text: opts.licenseExpiresOn ? `License ends ${monthDay(opts.licenseExpiresOn)}` : "License ending soon" };
    case "license_expired":
      return { kind: "problem", text: opts.licenseExpiresOn ? `License ended ${monthDay(opts.licenseExpiresOn)}` : "License date unclear" };
  }
}

/** Insurance missing, or ending within `days`: offer "Upload insurance". */
export function needsInsuranceUpload(items: ComplianceItem[]): boolean {
  return items.some((i) => i.key === "coi_missing" || i.key === "coi_soon" || i.key === "coi_expired");
}

export const needsW9 = (items: ComplianceItem[]): boolean => items.some((i) => i.key === "w9_missing");
