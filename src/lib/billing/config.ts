import { PLANS } from "@/lib/site-config";

/**
 * Walkup's own subscription (docs/specs/subscriptions-plan.md). Pure
 * configuration: the plan tiers come from the same PLANS list the landing page
 * renders, and Stripe price ids come from the environment, one per tier and
 * interval, so test-mode and live-mode prices are a Vercel setting, not code.
 *
 * Billing is Walkup's fee only. Nothing in src/lib/billing reads or writes the
 * association's books, bank feed or dues (a unit test enforces it).
 */

export type PlanKey = "starter" | "building" | "association";
export type BillingInterval = "month" | "year";

export interface PlanTier {
  key: PlanKey;
  name: string;
  /** Inclusive unit range. Starter also covers a building with fewer than 2 units on file. */
  minUnits: number;
  maxUnits: number;
  /** Whole dollars, for display only. Stripe holds the real price. */
  month: number;
  year: number;
}

const KEYS: PlanKey[] = ["starter", "building", "association"];
const RANGES: [number, number][] = [
  [0, 6],
  [7, 12],
  [13, 20],
];

export const PLAN_TIERS: PlanTier[] = PLANS.map((p, i) => ({
  key: KEYS[i],
  name: p.name,
  minUnits: RANGES[i][0],
  maxUnits: RANGES[i][1],
  month: p.month,
  year: p.year,
}));

export const MAX_SELF_SERVE_UNITS = 20;

/** Days of free trial a new association gets. Must match the trigger in 0118_two_step_at_bank.sql. */
export const TRIAL_DAYS = 30;

/** Days after a failed payment (or a lapse) during which everything keeps working. */
export const GRACE_DAYS = 14;

/** Each unit above MAX_SELF_SERVE_UNITS, in cents, on top of the largest plan (1.041). A year is 10 months' price, like the plans. */
export const EXTRA_UNIT_CENTS: Record<BillingInterval, number> = { month: 250, year: 2500 };

export function extraUnits(unitCount: number): number {
  return Math.max(0, Math.floor(unitCount) - MAX_SELF_SERVE_UNITS);
}

/** What a building of this size pays, in whole cents. For display: Stripe holds the real prices. */
export function totalCents(unitCount: number, interval: BillingInterval): number {
  return tierForUnits(unitCount)[interval] * 100 + extraUnits(unitCount) * EXTRA_UNIT_CENTS[interval];
}

/** "$59" or "$71.50". */
export function planMoney(cents: number): string {
  return cents % 100 === 0 ? `$${(cents / 100).toLocaleString("en-US")}` : `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
}

/** The tier for a unit count, the largest one for any size above it. */
export function tierForUnits(unitCount: number): PlanTier {
  const n = Math.max(0, Math.floor(unitCount));
  return PLAN_TIERS.find((t) => n >= t.minUnits && n <= t.maxUnits) ?? PLAN_TIERS[PLAN_TIERS.length - 1];
}

export function planByKey(key: string | null | undefined): PlanTier | null {
  return PLAN_TIERS.find((t) => t.key === key) ?? null;
}

/** Env var holding the Stripe price id for a tier and interval, e.g. STRIPE_PRICE_STARTER_MONTH. */
export function priceEnvName(key: PlanKey, interval: BillingInterval): string {
  return `STRIPE_PRICE_${key.toUpperCase()}_${interval.toUpperCase()}`;
}

export function priceIdFor(key: PlanKey, interval: BillingInterval, env: NodeJS.ProcessEnv = process.env): string | null {
  const v = env[priceEnvName(key, interval)]?.trim();
  return v && /^price_[A-Za-z0-9_]+$/.test(v) ? v : null;
}

/** The Stripe price for one unit above 20 (STRIPE_PRICE_EXTRA_UNIT_MONTH and _YEAR), or null when it is not set up. */
export function extraUnitPriceId(interval: BillingInterval, env: NodeJS.ProcessEnv = process.env): string | null {
  const v = env[`STRIPE_PRICE_EXTRA_UNIT_${interval.toUpperCase()}`]?.trim();
  return v && /^price_[A-Za-z0-9_]+$/.test(v) ? v : null;
}

/** Reverse lookup for the webhook: which tier and interval a Stripe price id is. */
export function planForPriceId(
  priceId: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): { key: PlanKey; interval: BillingInterval } | null {
  if (!priceId) return null;
  for (const key of KEYS) {
    for (const interval of ["month", "year"] as const) {
      if (priceIdFor(key, interval, env) === priceId) return { key, interval };
    }
  }
  return null;
}

const on = (v: string | undefined) => v === "1" || v?.toLowerCase() === "true" || v?.toLowerCase() === "on";

/**
 * BILLING_ENABLED: billing pages show real status and the Choose a plan /
 * Manage billing buttons work. Off by default: everyone is treated as entitled.
 */
export function billingEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return on(env.BILLING_ENABLED);
}

/**
 * BILLING_ENFORCE: a building whose access has lapsed becomes read-only. Off
 * by default, and meaningless unless BILLING_ENABLED is also on.
 */
export function billingEnforced(env: NodeJS.ProcessEnv = process.env): boolean {
  return billingEnabled(env) && on(env.BILLING_ENFORCE);
}

/** Why Stripe cannot be used right now, in plain words, or null when it can. */
export function stripeConfigProblem(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = env.STRIPE_SECRET_KEY?.trim();
  if (!key) return "Payments are not set up yet.";
  if (!/^(sk|rk)_(test|live)_/.test(key)) return "Payments are not set up correctly.";
  // A live key anywhere but production would charge real cards from a preview or laptop.
  if (/^(sk|rk)_live_/.test(key) && env.VERCEL_ENV !== "production") return "Live payments only run on walkuphoa.com.";
  return null;
}

/** Whether the configured key is a live-mode key (events must then be livemode too). */
export function stripeIsLive(env: NodeJS.ProcessEnv = process.env): boolean {
  return /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY?.trim() ?? "");
}
