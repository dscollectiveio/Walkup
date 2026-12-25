import type { FieldSource } from "./autofill";

export interface CopiedLineInput {
  source: FieldSource;
  source_ref_json: unknown;
  value: string | null;
  confidence: string;
  proposed_value: string | null;
  confirmed_at: string | null;
}

/**
 * A line copied word for word from what the board already saved: the association's name, address, EIN and dates, or a
 * contractor's name and address. These can be confirmed together. Totals, tax answers and anything Walkup suggests are
 * never in this group: a person says yes to each of those (7.018).
 */
export function isCopiedLine(f: CopiedLineInput): boolean {
  if (!f.value || f.confirmed_at || f.proposed_value !== null || f.confidence !== "high") return false;
  const ref = (f.source_ref_json ?? {}) as Record<string, unknown>;
  if (f.source === "setting") return typeof ref.setting === "string";
  // A payment total cites its payments; a name or address cites the contractor.
  return f.source === "contractors" && typeof ref.contractor === "string" && !("expense_ids" in ref);
}
