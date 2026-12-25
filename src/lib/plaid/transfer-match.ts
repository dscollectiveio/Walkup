/** One settled, unsorted bank transaction from a checking or savings account that is linked to the books. */
export interface TransferCandidate {
  id: string;
  posted_on: string;
  description: string;
  amount: string | number;
  raw_category: string | null;
  plaid_account_id: string;
  bank_connection_id: string;
}

export interface TransferPair {
  outId: string;
  inId: string;
}

const DAYS = 7;
const MOVING = /\b(transfers?|xfer|trnsfr|tfr|sweep|moved? (?:to|from)|(?:to|from) (?:checking|savings|reserve|chk|sav))\b/i;
const day = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000;
const cents = (v: string | number) => Math.round(Number(v) * 100);
const soundsLikeMove = (t: TransferCandidate) => MOVING.test(t.description) || /transfer/i.test(t.raw_category ?? "");

/**
 * Finds the two halves of a move between the association's own accounts: the same amount out of one and into another within a
 * week, where at least one side reads like a transfer. A half that could belong to two moves is left for a person.
 */
export function matchTransfers(rows: TransferCandidate[]): TransferPair[] {
  const incoming = new Map<number, TransferCandidate[]>();
  for (const t of rows) {
    const c = cents(t.amount);
    if (c > 0) incoming.set(c, [...(incoming.get(c) ?? []), t]);
  }
  const outsFor = new Map<string, string[]>();
  const insFor = new Map<string, string[]>();
  for (const o of rows) {
    const c = cents(o.amount);
    if (c >= 0) continue;
    for (const i of incoming.get(-c) ?? []) {
      if (i.plaid_account_id === o.plaid_account_id && i.bank_connection_id === o.bank_connection_id) continue;
      if (Math.abs(day(i.posted_on) - day(o.posted_on)) > DAYS) continue;
      if (!soundsLikeMove(o) && !soundsLikeMove(i)) continue;
      insFor.set(o.id, [...(insFor.get(o.id) ?? []), i.id]);
      outsFor.set(i.id, [...(outsFor.get(i.id) ?? []), o.id]);
    }
  }
  return [...insFor]
    .filter(([, ins]) => ins.length === 1 && outsFor.get(ins[0])!.length === 1)
    .map(([outId, [inId]]) => ({ outId, inId }));
}
