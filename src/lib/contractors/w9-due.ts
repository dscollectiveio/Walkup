import type { SupabaseClient } from "@supabase/supabase-js";
import { toCents } from "@/lib/tax/form1120h";

/**
 * Which contractors are worth asking for a W-9: paid close to the amount that makes a 1099 due this calendar year. In
 * January and February last year still counts, because its 1099s are being prepared.
 */
export const W9_NEAR_SHARE = 0.75;

export interface PaidTotal {
  vendorId: string;
  totalCents: number;
}

/** With no threshold on file nothing can be called small, so anyone paid counts. */
export function w9DueFrom(totals: PaidTotal[], thresholdCents: number | null): Set<string> {
  const from = thresholdCents === null ? 1 : Math.ceil(thresholdCents * W9_NEAR_SHARE);
  return new Set(totals.filter((t) => t.totalCents >= from).map((t) => t.vendorId));
}

/** Empty for anyone who can't read the books: the view answers with nothing. */
export async function loadW9Due(supabase: SupabaseClient, todayIso: string): Promise<Set<string>> {
  const year = Number(todayIso.slice(0, 4));
  const years = Number(todayIso.slice(5, 7)) <= 2 ? [year - 1, year] : [year];
  const [{ data: totals }, { data: rows }] = await Promise.all([
    supabase.from("vendor_1099_calendar_totals").select("vendor_id, calendar_year, total_paid::text").in("calendar_year", years),
    supabase.from("tax_parameters").select("numeric_value, effective_from, effective_to").eq("key", "form_1099_nec_threshold"),
  ]);
  const thresholds = (rows ?? []).map((p) => ({
    value: Number(p.numeric_value),
    effectiveFrom: p.effective_from as string,
    effectiveTo: (p.effective_to as string | null) ?? null,
  }));
  const due = new Set<string>();
  for (const y of years) {
    const t = thresholds.find((p) => p.effectiveFrom <= `${y}-12-31` && (p.effectiveTo === null || p.effectiveTo > `${y}-12-31`));
    const paid = (totals ?? []).filter((r) => r.calendar_year === y).map((r) => ({ vendorId: r.vendor_id as string, totalCents: toCents(String(r.total_paid)) }));
    for (const id of w9DueFrom(paid, t ? Math.round(t.value * 100) : null)) due.add(id);
  }
  return due;
}
