import type { SupabaseClient } from "@supabase/supabase-js";

/** The categories dues are filed under, by the names the board sees. */
const NAMES: Record<string, string> = {
  "1000": "Operating Cash",
  "1010": "Reserve Cash",
  "1200": "Assessments Receivable",
  "4000": "Regular Assessments",
  "4010": "Special Assessments",
  "4020": "Late Fees",
};

export interface DuesBooks {
  fiscalYearId: string;
  account: (code: string) => string;
  fund: (kind: "operating" | "reserve") => string;
}

/**
 * The funds, accounts and fiscal year a dues entry needs, created first when the building has none yet
 * (prepare_dues_books, 0117). The error is a sentence that says what to fix.
 */
export async function duesBooks(supabase: SupabaseClient, associationId: string, date: string, codes: string[]): Promise<DuesBooks | { error: string }> {
  const { data: year, error } = await supabase.rpc("prepare_dues_books", { p_association_id: associationId, p_date: date });
  if (error || !year) {
    if (error?.code === "42501") return { error: "Only a board member can do that." };
    if (error?.hint === "date_bad") return { error: "Check the date. It should be within the last three years." };
    console.error("[dues books]", error?.code ?? "-");
    return { error: "Something went wrong saving that. Try again." };
  }
  const [{ data: accounts }, { data: funds }, { data: years }] = await Promise.all([
    supabase.from("accounts").select("id, code").eq("association_id", associationId).in("code", codes).eq("is_active", true),
    supabase.from("funds").select("id, kind").eq("association_id", associationId).in("kind", ["operating", "reserve"]).order("id"),
    supabase.from("fiscal_years").select("status").eq("id", year as string).limit(1),
  ]);
  const off = codes.find((c) => !accounts?.some((a) => a.code === c));
  if (off) return { error: `The category "${NAMES[off] ?? off}" is switched off, and dues are filed there. Switch it back on, then try again.` };
  if (years?.[0]?.status === "closed") return { error: `The books for ${date.slice(0, 4)} are closed, so nothing can be added to that year. Use a later date.` };
  const fundOf = (kind: string) => funds?.find((f) => f.kind === kind)?.id as string | undefined;
  if (!fundOf("operating") || !fundOf("reserve")) return { error: "Something went wrong saving that. Try again." };
  return {
    fiscalYearId: year as string,
    account: (code) => accounts!.find((a) => a.code === code)!.id as string,
    fund: (kind) => fundOf(kind)!,
  };
}
