import type { DuesFrequency } from "./period";

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** First day of the period that comes before the one `todayIso` is in: the last full period. */
export function lastFullPeriodStart(frequency: DuesFrequency, todayIso: string): string {
  const step = frequency === "quarterly" ? 3 : frequency === "annual" ? 12 : 1;
  let y = Number(todayIso.slice(0, 4));
  const m0 = Number(todayIso.slice(5, 7)) - 1;
  let start = frequency === "annual" ? 0 : Math.floor(m0 / step) * step;
  start -= step;
  while (start < 0) {
    start += 12;
    y -= 1;
  }
  return `${y}-${pad(start + 1)}-01`;
}

export interface StoppedInput {
  /** The unit's regular dues charges (not fees, not extra reserve contributions), any year. */
  charges: { period_start: string; due_on: string; status: string }[];
  /** The unit's plan cadence; a unit with no plan is read as monthly. */
  frequency: DuesFrequency | null;
  todayIso: string;
}

/**
 * Dues have stopped when a unit was charged dues earlier this year and its latest charge is older than the last
 * full period. Returns the last charge's period, due date and month name; null when nothing has stopped.
 * A unit never charged this year is "no dues set up", not stopped.
 */
export function stoppedDues(input: StoppedInput): { periodStart: string; dueOn: string; monthName: string } | null {
  const year = input.todayIso.slice(0, 4);
  const mine = input.charges
    .filter((c) => c.status !== "waived" && c.status !== "written_off" && c.period_start.slice(0, 4) === year)
    .sort((a, b) => (a.period_start < b.period_start ? 1 : -1));
  const last = mine[0];
  if (!last) return null;
  if (last.period_start >= lastFullPeriodStart(input.frequency ?? "monthly", input.todayIso)) return null;
  return { periodStart: last.period_start, dueOn: last.due_on, monthName: MONTHS[Number(last.period_start.slice(5, 7)) - 1] };
}
