import { computeStatus, factsFromRow, type BillingFacts, type ComputedStatus } from "@/lib/billing/entitlement-rules";
import { planByKey } from "@/lib/billing/config";
import { billingDate } from "@/lib/billing/copy";
import { attentionFlags, topSeverity, type AttentionFlag, type BuildingHealth } from "./attention";

/** The platform admin's list of buildings, built from three platform-admin functions (0086, 0062, 0108). */

export const COMP_KIND_LABELS: Record<string, string> = {
  early_access: "Early access",
  founding: "Founding (no longer offered)",
  friend: "Friend",
  pilot: "Pilot",
  nonprofit: "Nonprofit",
  other: "Other",
};

export type StatusKey = ComputedStatus | "none" | "deleted";

export const STATUS_LABEL: Record<StatusKey, string> = {
  comped: "Complimentary",
  trialing: "Trial",
  active: "Active",
  past_due: "Past due",
  grace: "Grace",
  read_only: "Read-only",
  none: "No billing",
  deleted: "Deleted",
};

export interface AdminPerson {
  name: string;
  email: string | null;
  roles: string[];
  last_sign_in_at: string | null;
}

export interface AdminBuilding {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  createdAt: string;
  deleted: boolean;
  units: number;
  ownersWithAccess: number;
  people: AdminPerson[];
  status: StatusKey;
  /** "Standard, yearly", "Trial ends Dec 20, 2026", "Comp: Early access until Mar 12, 2027". */
  subscription: string;
  /** The renewal, trial end or comp end, as an ISO date, for sorting and the "Renews or ends" column. */
  endsOn: string | null;
  lastSignInAt: string | null;
  flags: AttentionFlag[];
  facts: BillingFacts | null;
  health: BuildingHealth | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  stripeSyncedAt: string | null;
  compReason: string | null;
  pastComps: number;
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export function healthFromRow(r: Record<string, unknown> | undefined): BuildingHealth | null {
  if (!r) return null;
  return {
    bankConnected: r.bank_connected === true,
    bankError: r.bank_error === true,
    connectStatus: str(r.connect_status) ?? "none",
    emailSending: r.email_sending === true,
    emailSuspendedAt: str(r.email_suspended_at),
    emailSuspendedReason: str(r.email_suspended_reason),
    lastSignInAt: str(r.last_sign_in_at),
    adminSignedIn: r.admin_signed_in === true,
    termsAcceptedAt: str(r.terms_accepted_at),
    openRefunds: num(r.open_refunds),
    failedSyncs: num(r.failed_syncs),
  };
}

export function subscriptionText(status: StatusKey, facts: BillingFacts | null): string {
  if (status === "deleted") return "Deleted";
  if (status === "none" || !facts) return "No billing record";
  const plan = planByKey(facts.planKey)?.name ?? "Walkup";
  const every = facts.billingInterval === "year" ? "yearly" : facts.billingInterval === "month" ? "monthly" : null;
  switch (status) {
    case "comped":
      return `Comp: ${COMP_KIND_LABELS[facts.compKind ?? ""] ?? "Complimentary"}${facts.compExpiresOn ? ` until ${billingDate(facts.compExpiresOn)}` : ", no end"}`;
    case "trialing":
      return facts.hasSubscription ? `${plan}${every ? `, ${every}` : ""}, in trial` : facts.trialEndsAt ? `Free trial ends ${billingDate(facts.trialEndsAt)}` : "Free trial";
    case "active":
      return `${plan}${every ? `, ${every}` : ""}${facts.cancelAtPeriodEnd ? ", cancels at period end" : ""}`;
    case "past_due":
      return `${plan}${every ? `, ${every}` : ""}, payment failed`;
    case "grace":
    case "read_only":
      return facts.hasSubscription ? `${plan} ended` : facts.trialEndsAt ? `Trial ended ${billingDate(facts.trialEndsAt)}` : "Plan ended";
  }
}

export function endsOnFor(status: StatusKey, facts: BillingFacts | null): string | null {
  if (!facts) return null;
  if (status === "active") return facts.currentPeriodEnd;
  if (status === "trialing") return facts.hasSubscription ? facts.currentPeriodEnd : facts.trialEndsAt;
  if (status === "comped") return facts.compExpiresOn;
  return null;
}

/** Joins the three function results into one row per building. Any row without a match still shows. */
export function buildAdminBuildings(
  overview: Record<string, unknown>[],
  billing: Record<string, unknown>[],
  health: Record<string, unknown>[],
  now: Date = new Date(),
  billingOn = true,
): AdminBuilding[] {
  const billingById = new Map(billing.map((b) => [b.association_id as string, b]));
  const healthById = new Map(health.map((h) => [h.association_id as string, h]));
  return overview.map((o) => {
    const id = o.association_id as string;
    const b = billingById.get(id);
    const deleted = o.deleted === true;
    const hasRecord = Boolean(b && (b.trial_ends_at || b.stripe_subscription_id || b.stripe_customer_id || b.comp_kind));
    const facts = b && hasRecord ? factsFromRow(b) : null;
    const computed = facts ? computeStatus(facts, now) : null;
    const status: StatusKey = deleted ? "deleted" : computed ? computed.status : "none";
    const h = healthFromRow(healthById.get(id));
    const flags = attentionFlags(
      { deleted, createdAt: o.created_at as string, facts, status: status === "deleted" ? "none" : status, readOnlyFrom: computed?.readOnlyFrom ?? null, health: h, billingOn },
      now,
    );
    return {
      id,
      name: str(o.display_name) ?? "Unnamed building",
      city: str(o.city),
      state: str(o.state_code),
      createdAt: o.created_at as string,
      deleted,
      units: num(o.unit_count),
      ownersWithAccess: num(o.owner_count),
      people: (Array.isArray(o.people) ? o.people : []) as AdminPerson[],
      status,
      subscription: subscriptionText(status, facts),
      endsOn: deleted ? null : endsOnFor(status, facts),
      lastSignInAt: h?.lastSignInAt ?? null,
      flags,
      facts,
      health: h,
      stripeCustomerId: str(b?.stripe_customer_id),
      stripeSubscriptionId: str(b?.stripe_subscription_id),
      stripeSyncedAt: str(b?.stripe_synced_at),
      compReason: str(b?.comp_reason),
      pastComps: num(b?.past_comps),
    };
  });
}

export type SortKey = "attention" | "name" | "status" | "subscription" | "endsOn" | "units" | "lastSignIn" | "signedUp";
export interface ListQuery {
  q: string;
  status: StatusKey | "all" | "flagged";
  sort: SortKey;
  dir: "asc" | "desc";
}

export function filterBuildings(rows: AdminBuilding[], { q, status }: Pick<ListQuery, "q" | "status">): AdminBuilding[] {
  const needle = q.trim().toLowerCase();
  return rows.filter((r) => {
    if (status === "flagged" ? r.flags.length === 0 : status !== "all" && r.status !== status) return false;
    if (!needle) return true;
    const hay = [r.name, r.city, r.state, ...r.people.flatMap((p) => [p.name, p.email])].filter(Boolean).join(" ").toLowerCase();
    return hay.includes(needle);
  });
}

const cmpStr = (a: string | null, b: string | null) => (a ?? "").localeCompare(b ?? "");
const cmpDate = (a: string | null, b: string | null) => (a ? Date.parse(a) : -Infinity) - (b ? Date.parse(b) : -Infinity);

export function sortBuildings(rows: AdminBuilding[], { sort, dir }: Pick<ListQuery, "sort" | "dir">): AdminBuilding[] {
  const sign = dir === "asc" ? 1 : -1;
  const by: Record<SortKey, (a: AdminBuilding, b: AdminBuilding) => number> = {
    attention: (a, b) => topSeverity(a.flags) - topSeverity(b.flags) || a.flags.length - b.flags.length || cmpDate(a.createdAt, b.createdAt),
    name: (a, b) => cmpStr(a.name, b.name),
    status: (a, b) => cmpStr(STATUS_LABEL[a.status], STATUS_LABEL[b.status]),
    subscription: (a, b) => cmpStr(a.subscription, b.subscription),
    endsOn: (a, b) => cmpDate(a.endsOn, b.endsOn),
    units: (a, b) => a.units - b.units,
    lastSignIn: (a, b) => cmpDate(a.lastSignInAt, b.lastSignInAt),
    signedUp: (a, b) => cmpDate(a.createdAt, b.createdAt),
  };
  // Deleted buildings always sink to the bottom, whatever the order.
  return [...rows].sort((a, b) => Number(a.deleted) - Number(b.deleted) || sign * by[sort](a, b));
}
