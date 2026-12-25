/** Plain-date helpers and choices for the Bank wizard. No database, no Plaid. */

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "January to December", from the month the books year ends in. */
export function booksYearLabel(endMonth: number): string {
  return `${MONTHS[endMonth % 12]} to ${MONTHS[endMonth - 1]}`;
}

/** First day of the books year that holds `today`. */
export function booksYearStart(endMonth: number, today: string): string {
  const [year, month] = today.split("-").map(Number);
  const startMonth = (endMonth % 12) + 1;
  const startYear = month >= startMonth ? year : year - 1;
  return `${startYear}-${String(startMonth).padStart(2, "0")}-01`;
}

/** Banks send two years at most. */
export function earliestStart(today: string): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 730);
  return d.toISOString().slice(0, 10);
}

/** What is wrong with a start date, or null. */
export function startDateProblem(value: string, today: string): string | null {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return "Pick a date.";
  if (value > today) return "Pick today or an earlier date.";
  if (value < earliestStart(today)) return "Banks send up to two years. Pick a later date.";
  return null;
}

/** Savings-like accounts are usually the money set aside. The bank's own type when it says, the name when it doesn't. */
export function looksLikeSavings(a: { name: string; subtype?: string | null }): boolean {
  if (a.subtype) return ["savings", "cd", "money market"].includes(a.subtype.toLowerCase());
  return /saving|reserve/i.test(a.name);
}

export type BankStep = "connect" | "accounts" | "done";

/** Which screen to open, from what is saved. The accounts question only exists when there is more than one. */
export function bankStep(i: { connected: boolean; cashAccounts: number; answered: number }): BankStep {
  if (!i.connected) return "connect";
  return i.cashAccounts > 1 && i.answered < i.cashAccounts ? "accounts" : "done";
}
