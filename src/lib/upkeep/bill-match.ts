import { toCents } from "@/lib/tax/form1120h";
import { cleanPayeeName } from "@/lib/plaid/payee-name";
import { isMatchableDescription, normalizeDescription } from "@/lib/plaid/similar";
import { billNextDue, rollForward, type BillFrequency } from "./bills";

/**
 * Bills read from payments already in the books. Pure, and only ever a
 * suggestion: a person adds the bill, and a person saves the match.
 */

export interface PaidExpense {
  id: string;
  paid_on: string;
  /** numeric(14,2) text. */
  amount: string;
  memo: string | null;
  vendor_id: string | null;
  vendor_name: string | null;
  account_id: string;
}

export interface SuggestedBill {
  key: string;
  name: string;
  vendorId: string | null;
  accountId: string;
  frequency: BillFrequency;
  nextDueOn: string;
  /** The middle payment, as money text. */
  amount: string;
  sameAmount: boolean;
  count: number;
}

const DAY = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** The gap in days that counts as regular, and how many payments it takes to call it that. */
const RHYTHMS: { frequency: BillFrequency; min: number; max: number; payments: number; quietDays: number }[] = [
  { frequency: "monthly", min: 25, max: 36, payments: 3, quietDays: 50 },
  { frequency: "quarterly", min: 82, max: 101, payments: 3, quietDays: 130 },
  { frequency: "semiannual", min: 170, max: 195, payments: 3, quietDays: 240 },
  { frequency: "annual", min: 350, max: 380, payments: 2, quietDays: 420 },
];

const nameWords = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length > 2 && !["the", "and", "bill", "inc", "llc", "company"].includes(w));

function sharesName(a: string, b: string): boolean {
  const other = nameWords(b);
  return nameWords(a).some((w) => other.includes(w));
}

/** Payments that repeat on a steady rhythm and are not already a bill (archived ones included: the board decided on those). */
export function suggestBills(expenses: PaidExpense[], bills: { name: string; vendor_id: string | null }[], todayIso: string): SuggestedBill[] {
  const groups = new Map<string, PaidExpense[]>();
  for (const e of expenses) {
    const memo = normalizeDescription(e.memo ?? "");
    const key = e.vendor_id ? `v:${e.vendor_id}` : isMatchableDescription(memo) ? `m:${memo}` : null;
    if (key) groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const out: SuggestedBill[] = [];
  for (const [key, list] of groups) {
    const paid = [...list].sort((a, b) => a.paid_on.localeCompare(b.paid_on));
    const gaps = paid.slice(1).map((e, i) => daysBetween(paid[i].paid_on, e.paid_on));
    const rhythm = RHYTHMS.find((r) => paid.length >= r.payments && gaps.every((g) => g >= r.min && g <= r.max));
    const last = paid[paid.length - 1];
    if (!rhythm || daysBetween(last.paid_on, todayIso) > rhythm.quietDays) continue;
    const cents = paid.map((e) => toCents(e.amount)).sort((a, b) => a - b);
    // Wildly different amounts are separate jobs that happen to fall a month apart.
    if (cents[0] * 4 < cents[cents.length - 1]) continue;
    const name = (last.vendor_name ?? cleanPayeeName(last.memo ?? "")).trim().slice(0, 120);
    if (!name || bills.some((b) => (b.vendor_id !== null && b.vendor_id === last.vendor_id) || sharesName(b.name, `${name} ${last.memo ?? ""}`))) continue;
    const day = Number(last.paid_on.slice(8, 10));
    const middle = cents[Math.floor((cents.length - 1) / 2)];
    out.push({
      key,
      name,
      vendorId: last.vendor_id,
      accountId: last.account_id,
      frequency: rhythm.frequency,
      nextDueOn: rollForward(billNextDue(last.paid_on, rhythm.frequency, day), rhythm.frequency, day, todayIso),
      amount: `${Math.floor(middle / 100)}.${String(middle % 100).padStart(2, "0")}`,
      sameAmount: cents[0] === cents[cents.length - 1],
      count: paid.length,
    });
  }
  return out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/**
 * The one payment that looks like it paid this bill: near the due date, and
 * either from the same payee for a believable amount or the exact usual
 * amount. Two equally good answers is no answer.
 */
export function likelyPayment(
  bill: { name: string; vendor_id: string | null; typical_amount: string | null; next_due_on: string | null },
  payments: { id: string; paid_on: string; amount: string; memo: string | null; vendor_id: string | null; vendor_name: string | null }[],
  todayIso: string,
): string | null {
  const usual = bill.typical_amount ? toCents(bill.typical_amount) : null;
  const scored = payments
    .map((p) => {
      const off = daysBetween(bill.next_due_on ?? todayIso, p.paid_on);
      if (off < -15 || off > 25) return { id: p.id, score: 0 };
      const cents = toCents(p.amount);
      const exact = usual !== null && usual > 0 && cents === usual;
      const payee = (bill.vendor_id !== null && p.vendor_id === bill.vendor_id) || sharesName(bill.name, `${p.vendor_name ?? ""} ${p.memo ?? ""}`);
      const believable = !usual || (cents * 2 >= usual && cents <= usual * 2);
      return { id: p.id, score: payee && exact ? 3 : payee && believable ? 2 : exact ? 1 : 0 };
    })
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.length === 1 || (scored.length > 1 && scored[0].score > scored[1].score) ? scored[0].id : null;
}
