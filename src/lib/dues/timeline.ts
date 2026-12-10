import { isPastDue } from "./status";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** One money line from the unit's statement, oldest first. */
export interface RawLine {
  seq: number;
  /** YYYY-MM-DD. */
  date: string;
  kind: "charge" | "payment" | "adjustment";
  /** The line's amount, always positive. */
  cents: number;
  /** The unit's running balance after the line: positive owed, zero paid up, negative a credit. */
  balanceCents: number;
  chargeId: string | null;
  paymentId: string | null;
  description: string | null;
}

export interface ChargeInfo {
  type: string;
  periodStart: string;
  dueOn: string;
  /** "automatically", a board member's name, or null when it is not known. */
  by: string | null;
}

export interface PaymentInfo {
  method: string | null;
  by: string | null;
  allocations: { chargeId: string; cents: number }[];
}

export type Balance = { kind: "owed"; cents: number; pastDue: boolean } | { kind: "paid" } | { kind: "credit"; cents: number };

export interface MoneyRow {
  key: string;
  date: string;
  text: string;
  by: string | null;
  amountCents: number;
  balance: Balance;
  order: number;
}

const METHOD_NAMES: Record<string, string> = {
  ach: "ACH",
  zelle: "Zelle",
  check: "check",
  cash: "cash",
  bank_transfer: "bank transfer",
  card: "card",
};

/** "ACH", "check"; null for "other" or unknown, which reads as plain "Paid". */
export function methodName(method: string | null): string | null {
  if (!method || method === "other") return null;
  return METHOD_NAMES[method] ?? method.replace(/_/g, " ");
}

/** What a charge is called: "April dues", "Extra reserve contribution", "Late fee". */
export function chargeName(info: ChargeInfo | undefined, description: string | null): string {
  if (!info) return description || "Charge";
  if (info.type === "assessment") return `${MONTHS[Number(info.periodStart.slice(5, 7)) - 1]} dues`;
  if (info.type === "special_assessment") return "Extra reserve contribution";
  if (info.type === "late_fee") return "Late fee";
  return description || "Charge";
}

function balanceOf(cents: number, pastDue: boolean): Balance {
  if (cents > 0) return { kind: "owed", cents, pastDue };
  if (cents < 0) return { kind: "credit", cents: -cents };
  return { kind: "paid" };
}

/**
 * The unit's money lines as display rows, newest first. Lines dated after today are left out (a charge is never
 * counted before its due date). The balance after each row is "past due" when an unpaid charge was already past
 * its due date (plus the grace period) at that row's date; the newest row is judged as of today. A charge fully
 * covered by one payment on the same day becomes one row.
 */
export function buildMoneyRows(
  lines: RawLine[],
  charges: ReadonlyMap<string, ChargeInfo>,
  payments: ReadonlyMap<string, PaymentInfo>,
  todayIso: string,
  graceDays: number,
): MoneyRow[] {
  const ordered = lines.filter((l) => l.date <= todayIso).sort((a, b) => (a.date === b.date ? a.seq - b.seq : a.date < b.date ? -1 : 1));
  const outstanding: { dueOn: string; left: number }[] = [];
  let prev = 0;
  const rows: (MoneyRow & { chargeId: string | null; paymentId: string | null; cents: number })[] = [];

  ordered.forEach((l, i) => {
    const delta = l.balanceCents - prev;
    prev = l.balanceCents;
    if (l.kind === "charge") outstanding.push({ dueOn: charges.get(l.chargeId ?? "")?.dueOn ?? l.date, left: l.cents });
    else if (delta > 0) outstanding.push({ dueOn: l.date, left: delta });
    else {
      let rest = -delta;
      for (const o of outstanding) {
        if (rest <= 0) break;
        const take = Math.min(o.left, rest);
        o.left -= take;
        rest -= take;
      }
    }
    const ref = i === ordered.length - 1 ? todayIso : l.date;
    const pastDue = outstanding.some((o) => o.left > 0 && isPastDue(o.dueOn, ref, graceDays));

    const info = l.chargeId ? charges.get(l.chargeId) : undefined;
    let text: string;
    let by: string | null = null;
    if (l.kind === "charge") {
      const name = chargeName(info, l.description);
      text = info && (info.type === "assessment" || info.type === "special_assessment") ? `${name} charged` : name;
      by = info?.by ?? null;
    } else if (l.kind === "payment") {
      const pay = l.paymentId ? payments.get(l.paymentId) : undefined;
      const method = methodName(pay?.method ?? null);
      text = method ? `Paid by ${method}` : "Paid";
      by = pay?.by ?? null;
    } else {
      text = l.description || "Adjustment";
    }
    rows.push({
      key: `${l.kind[0]}-${l.seq}`,
      date: l.date,
      text,
      by,
      amountCents: l.cents,
      balance: balanceOf(l.balanceCents, pastDue),
      order: l.seq,
      chargeId: l.chargeId,
      paymentId: l.paymentId,
      cents: l.cents,
    });
  });

  // One row for a charge a single payment covered in full on its own day.
  const dropped = new Set<string>();
  for (const r of rows) {
    if (r.paymentId === null) continue;
    const pay = payments.get(r.paymentId);
    if (!pay || pay.allocations.length !== 1) continue;
    const alloc = pay.allocations[0];
    const target = rows.find((x) => x.chargeId === alloc.chargeId && x.paymentId === null);
    if (!target || target.date !== r.date || target.cents !== r.cents || alloc.cents !== r.cents) continue;
    const method = methodName(pay.method);
    r.text = `${chargeName(charges.get(alloc.chargeId), target.text)} · ${method ? `paid by ${method}` : "paid"}`;
    dropped.add(target.key);
  }

  return rows
    .filter((r) => !dropped.has(r.key))
    .map(({ key, date, text, by, amountCents, balance, order }) => ({ key, date, text, by, amountCents, balance, order }))
    .sort((a, b) => (a.date === b.date ? b.order - a.order : a.date < b.date ? 1 : -1));
}
