/**
 * The spendable figure: available when the bank sends it, else the regular balance. A credit card or loan always
 * shows its regular balance, because "available" there is credit left, not what is owed.
 */
export function spendableCents(a: { type: string; currentCents: number | null; availableCents?: number | null }): number | null {
  if (a.type !== "depository") return a.currentCents;
  return a.availableCents ?? a.currentCents;
}
