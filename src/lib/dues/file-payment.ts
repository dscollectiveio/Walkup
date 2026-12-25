/** How a payment from a unit is filed: toward its dues, or as a voluntary gift to the reserve. */
export type FiledAs = "dues" | "reserve";

export interface UnitMoney {
  /** What the unit owes now, in cents. */
  owedCents: number;
  /** What is left of an extra reserve contribution the unit agreed to give, in cents. Null when it agreed to none, or it is a charge. */
  pledgeLeftCents: number | null;
  /** The extra contribution was charged to the unit this year, so money for it is a payment. */
  required: boolean;
}

/**
 * Walkup's filing, shown on the form and changeable. Money goes to what the unit owes first. It is a reserve gift only when
 * the unit owes nothing and the amount fits what it agreed to give. Anything else is a payment, which leaves a credit.
 */
export function filePayment(amountCents: number, unit: UnitMoney): FiledAs {
  if (unit.required || unit.owedCents > 0 || amountCents <= 0) return "dues";
  return unit.pledgeLeftCents !== null && amountCents <= unit.pledgeLeftCents ? "reserve" : "dues";
}

/** Oldest charge first. What is left over stays on the unit as a credit. */
export function allocateOldestFirst(amountCents: number, charges: { id: string; balanceCents: number }[]): { charge_id: string; amount: number }[] {
  const out: { charge_id: string; amount: number }[] = [];
  let left = amountCents;
  for (const c of charges) {
    if (left <= 0) break;
    const use = Math.min(left, c.balanceCents);
    if (use <= 0) continue;
    out.push({ charge_id: c.id, amount: use / 100 });
    left -= use;
  }
  return out;
}
