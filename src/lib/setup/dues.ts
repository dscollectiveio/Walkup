import { parseBalance } from "@/lib/books/starting-balance";
import type { DuesFrequency } from "@/lib/dues/period";

export type PlanFrequency = Exclude<DuesFrequency, "one_time">;
export type DuesStep = "amount" | "day" | "pay" | "done";

export const EVERY: Record<PlanFrequency, { per: string; every: string }> = {
  monthly: { per: "a month", every: "every month" },
  quarterly: { per: "a quarter", every: "every quarter" },
  annual: { per: "a year", every: "once a year" },
};
export const isPlanFrequency = (v: string): v is PlanFrequency => v in EVERY;

/** The first screen still waiting for an answer. The due day always has a value, so it is shown again on the way to paying. */
export function duesStep(i: { amounts: number; wayToPay: boolean }): DuesStep {
  if (i.amounts === 0) return "amount";
  return i.wayToPay ? "done" : "day";
}

/** "$1,250" to "1250.00"; null when it isn't one plain amount above zero. */
export function parseDues(raw: string): string | null {
  const v = parseBalance(raw);
  return v !== null && Number(v) > 0 && Number(v) < 100_000_000 ? v : null;
}

/** Months dues can start: January of this year through a year from now, as first days. */
export function startMonths(todayIso: string): string[] {
  const y = Number(todayIso.slice(0, 4));
  const last = Number(todayIso.slice(5, 7)) - 1 + 12;
  return Array.from({ length: last + 1 }, (_, i) => `${y + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`);
}

/** The first day of the quarter or year a month belongs to. */
export function snapStart(month: string, frequency: PlanFrequency): string {
  const step = frequency === "monthly" ? 1 : frequency === "quarterly" ? 3 : 12;
  const m = Math.floor((Number(month.slice(5, 7)) - 1) / step) * step + 1;
  return `${month.slice(0, 4)}-${String(m).padStart(2, "0")}-01`;
}

/** "2026-12-01" as "December 2026". */
export const monthLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export interface UnitBalance {
  id: string;
  label: string;
  /** Dollars, always positive; blank when nothing is saved. */
  amount: string;
  credit: boolean;
  asOf: string | null;
  /** Paid toward, or imported: shown, not changed here. */
  locked: boolean;
}

/**
 * The day before Walkup's own dues begin: the first charge, else the first plan's start, else yesterday. Anything owed
 * later is worked out by Walkup, so a balance dated here can't be counted twice.
 */
export function balancesAsOf(today: string, firstCharge: string | null, firstPlan: string | null): string {
  const before = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const first = [firstCharge ?? firstPlan, today].filter((d): d is string => !!d).sort()[0];
  return before(first);
}

/** What a balance box means: null when blank or zero, undefined when it can't be read. */
export function parseUnitBalance(raw: string): string | null | undefined {
  const clean = raw.replace(/[$,\s]/g, "");
  if (clean === "") return null;
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(clean)) return undefined;
  return Number(clean) === 0 ? null : Number(clean).toFixed(2);
}
