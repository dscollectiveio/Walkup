import type { BillingFacts, ComputedStatus } from "@/lib/billing/entitlement-rules";

/**
 * What needs the platform admin's attention in a building. Pure, so every rule is table-tested. Reads only the
 * billing facts and the health flags (migration 0108): no ledger, bank, owner or document data.
 */

export type FlagSeverity = "bad" | "warn" | "info";

export interface AttentionFlag {
  key: string;
  label: string;
  severity: FlagSeverity;
}

/** The health row for one building (platform_buildings_health, 0108), camel-cased. */
export interface BuildingHealth {
  bankConnected: boolean;
  bankError: boolean;
  /** none, started, ready, disconnected */
  connectStatus: string;
  emailSending: boolean;
  emailSuspendedAt: string | null;
  emailSuspendedReason: string | null;
  lastSignInAt: string | null;
  adminSignedIn: boolean;
  termsAcceptedAt: string | null;
  openRefunds: number;
  failedSyncs: number;
}

export interface AttentionInput {
  deleted: boolean;
  createdAt: string;
  facts: BillingFacts | null;
  status: ComputedStatus | "none";
  readOnlyFrom: Date | null;
  health: BuildingHealth | null;
  /** While billing is switched off nobody is restricted, so the billing rules stay quiet. Default true. */
  billingOn?: boolean;
}

const DAY = 86_400_000;
export const SEVERITY_RANK: Record<FlagSeverity, number> = { bad: 3, warn: 2, info: 1 };

const daysFrom = (iso: string | null | undefined, now: Date): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso.length === 10 ? `${iso}T23:59:59Z` : iso);
  return Number.isNaN(t) ? null : Math.ceil((t - now.getTime()) / DAY);
};

const inDays = (n: number) => (n <= 0 ? "today" : n === 1 ? "in 1 day" : `in ${n} days`);

export function attentionFlags(input: AttentionInput, now: Date = new Date()): AttentionFlag[] {
  if (input.deleted) return [];
  const { facts, status, health } = input;
  const out: AttentionFlag[] = [];
  const billingOn = input.billingOn !== false;

  if (billingOn && status === "read_only") out.push({ key: "read_only", label: "Read-only", severity: "bad" });
  if (billingOn && (status === "past_due" || facts?.paymentFailedAt)) {
    if (status !== "read_only") out.push({ key: "payment_failed", label: "Payment failed", severity: "bad" });
  }
  if (billingOn && (status === "grace" || status === "past_due") && input.readOnlyFrom) {
    const d = daysFrom(input.readOnlyFrom.toISOString(), now);
    if (d !== null && d <= 7) out.push({ key: "read_only_soon", label: `Read-only ${inDays(d)}`, severity: "bad" });
  }
  if (billingOn && status === "trialing" && !facts?.hasSubscription) {
    const d = daysFrom(facts?.trialEndsAt, now);
    if (d !== null && d >= 0 && d <= 7) out.push({ key: "trial_ending", label: `Trial ends ${inDays(d)}`, severity: "warn" });
  }
  if (billingOn && status === "grace" && !input.readOnlyFrom) out.push({ key: "grace", label: "Trial or plan ended", severity: "warn" });
  if (billingOn && facts?.compActive && facts.compExpiresOn) {
    const d = daysFrom(facts.compExpiresOn, now);
    if (d !== null && d >= 0 && d <= 30) out.push({ key: "comp_ending", label: `Comp ends ${inDays(d)}`, severity: "warn" });
  }
  if (billingOn && status === "active" && facts?.cancelAtPeriodEnd) out.push({ key: "cancelling", label: "Cancels at period end", severity: "info" });

  if (health) {
    if (health.failedSyncs > 0) out.push({ key: "failed_sync", label: "Stripe sync failed", severity: "bad" });
    if (health.emailSuspendedAt) out.push({ key: "email_suspended", label: "Email suspended", severity: "warn" });
    if (health.openRefunds > 0) out.push({ key: "refund_open", label: "Refund request open", severity: "warn" });
    if (health.bankError) out.push({ key: "bank_error", label: "Bank connection error", severity: "warn" });
    if (health.connectStatus === "started") out.push({ key: "connect_unfinished", label: "Stripe Connect not finished", severity: "info" });
    const age = daysFrom(input.createdAt, now);
    if (!health.adminSignedIn && age !== null && age <= -2) out.push({ key: "no_admin", label: "No admin has signed in", severity: "warn" });
  }
  return out.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
}

export const topSeverity = (flags: AttentionFlag[]): number => flags.reduce((m, f) => Math.max(m, SEVERITY_RANK[f.severity]), 0);
