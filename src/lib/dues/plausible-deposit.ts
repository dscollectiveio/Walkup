import { isMatchableDescription, normalizeDescription } from "@/lib/plaid/similar";
import { suggestUnitForDeposit, type UnitHint } from "./status";

/** Everything the page already knows that decides whether a deposit could be dues. */
export interface PlausibleContext {
  units: UnitHint[];
  /** Amounts of charges still open or partly paid, one entry per charge (installments included). */
  openChargeCents: number[];
  /** Payee keys (normalizeDescription) of deposits the board has already filed as dues. */
  priorDuesPayers: Set<string>;
  /** Payee-key patterns the board said are never dues. */
  ignoredPatterns: string[];
  /** Single deposits the board said are not dues. */
  ignoredIds: Set<string>;
}

/** "Within $1" of a unit's open balance or one installment. */
export const WITHIN_CENTS = 100;

export type DepositWhy = "amount" | "mention" | "payer" | null;

/** "unit 4", "apt 4" or "#4" in the memo, with the unit's own label. */
function mentionsUnit(description: string, label: string): boolean {
  const l = label.trim().replace(/^(unit|apt|apartment|#)\s*/i, "");
  if (l === "") return false;
  const esc = l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:\\bunit|\\bapt|\\bapartment|#)\\s*${esc}(?![a-z0-9])`, "i").test(description);
}

export function isIgnoredDeposit(d: { id: string; description: string }, ctx: Pick<PlausibleContext, "ignoredPatterns" | "ignoredIds">): boolean {
  if (ctx.ignoredIds.has(d.id)) return true;
  const key = normalizeDescription(d.description);
  return ctx.ignoredPatterns.some((p) => p !== "" && key.includes(p));
}

/**
 * Why a deposit could plausibly be dues, or null when it should stay on the bank feed:
 * (a) the amount matches a unit's open balance, one period's dues, or an open charge,
 * (b) the memo or payer names a unit or an owner, or
 * (c) the payer has been filed as dues before.
 */
export function whyPlausibleDues(d: { id: string; description: string; amountCents: number }, ctx: PlausibleContext): DepositWhy {
  if (isIgnoredDeposit(d, ctx)) return null;
  if (d.amountCents <= 0) return null;
  const nameOrReport = suggestUnitForDeposit({ description: d.description, amountCents: d.amountCents }, ctx.units);
  const near = (target: number) => target > 0 && Math.abs(target - d.amountCents) <= WITHIN_CENTS;
  if (ctx.units.some((u) => near(u.owedCents) || near(u.perPeriodCents ?? 0))) return "amount";
  if (ctx.openChargeCents.some(near)) return "amount";
  if (ctx.units.some((u) => mentionsUnit(d.description, u.label))) return "mention";
  if (nameOrReport && nameOrReport.confidence === "high") return "mention";
  const key = normalizeDescription(d.description);
  if (isMatchableDescription(key) && ctx.priorDuesPayers.has(key)) return "payer";
  return null;
}
