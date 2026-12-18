import { describe, expect, it } from "vitest";
import { attentionFlags, type BuildingHealth } from "@/lib/admin/attention";
import { buildAdminBuildings, filterBuildings, sortBuildings, subscriptionText } from "@/lib/admin/buildings";
import { buildDigest, renderDigest } from "@/lib/admin/digest";
import type { BillingFacts } from "@/lib/billing/entitlement-rules";

const NOW = new Date("2026-12-10T12:00:00Z");
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();

const facts = (o: Partial<BillingFacts> = {}): BillingFacts => ({
  trialEndsAt: null, subscriptionStatus: null, planKey: null, billingInterval: null, currentPeriodEnd: null,
  cancelAtPeriodEnd: false, paymentFailedAt: null, compActive: false, compKind: null, compExpiresOn: null,
  unitCount: 10, hasSubscription: false, stripeCustomerId: null, ...o,
});
const health = (o: Partial<BuildingHealth> = {}): BuildingHealth => ({
  bankConnected: true, bankError: false, connectStatus: "ready", emailSending: true, emailSuspendedAt: null,
  emailSuspendedReason: null, lastSignInAt: day(-1), adminSignedIn: true, termsAcceptedAt: day(-30),
  openRefunds: 0, failedSyncs: 0, ...o,
});
const base = { deleted: false, createdAt: day(-60), facts: facts(), status: "active" as const, readOnlyFrom: null, health: health() };
const keys = (o: Partial<Parameters<typeof attentionFlags>[0]>) => attentionFlags({ ...base, ...o }, NOW).map((f) => f.key);

describe("attentionFlags", () => {
  it("is quiet for a healthy building", () => expect(keys({})).toEqual([]));
  it("is quiet for a deleted building", () => expect(keys({ deleted: true, status: "read_only" })).toEqual([]));
  it("flags read-only", () => expect(keys({ status: "read_only" })).toContain("read_only"));
  it("flags a failed payment", () => expect(keys({ status: "past_due", facts: facts({ paymentFailedAt: day(-2) }) })).toContain("payment_failed"));
  it("flags read-only within 7 days, not at 8", () => {
    expect(keys({ status: "grace", readOnlyFrom: new Date(day(7)) })).toContain("read_only_soon");
    expect(keys({ status: "grace", readOnlyFrom: new Date(day(8)) })).not.toContain("read_only_soon");
  });
  it("flags a trial ending within 7 days only", () => {
    expect(keys({ status: "trialing", facts: facts({ trialEndsAt: day(7) }) })).toContain("trial_ending");
    expect(keys({ status: "trialing", facts: facts({ trialEndsAt: day(9) }) })).not.toContain("trial_ending");
  });
  it("flags a comp ending within 30 days only", () => {
    const f = (d: number) => facts({ compActive: true, compExpiresOn: day(d).slice(0, 10) });
    expect(keys({ status: "comped", facts: f(29) })).toContain("comp_ending");
    expect(keys({ status: "comped", facts: f(40) })).not.toContain("comp_ending");
  });
  it("flags health problems", () => {
    expect(keys({ health: health({ failedSyncs: 1 }) })).toContain("failed_sync");
    expect(keys({ health: health({ emailSuspendedAt: day(-1) }) })).toContain("email_suspended");
    expect(keys({ health: health({ openRefunds: 1 }) })).toContain("refund_open");
    expect(keys({ health: health({ bankError: true }) })).toContain("bank_error");
    expect(keys({ health: health({ connectStatus: "started" }) })).toContain("connect_unfinished");
  });
  it("flags no admin sign-in only after two days", () => {
    expect(keys({ health: health({ adminSignedIn: false }) })).toContain("no_admin");
    expect(keys({ health: health({ adminSignedIn: false }), createdAt: day(-1) })).not.toContain("no_admin");
  });
  it("puts the most severe first", () => {
    const f = attentionFlags({ ...base, status: "read_only", health: health({ connectStatus: "started" }) }, NOW);
    expect(f[0].severity).toBe("bad");
  });
  it("stays quiet on billing while billing is off, but still reports health", () => {
    const f = attentionFlags({ ...base, status: "read_only", billingOn: false, health: health({ failedSyncs: 1 }) }, NOW).map((x) => x.key);
    expect(f).toEqual(["failed_sync"]);
  });
});

const overview = [
  { association_id: "a", display_name: "Birch Court", city: "Austin", state_code: "TX", created_at: day(-3), deleted: false, unit_count: 8, owner_count: 5, people: [{ name: "Pat Lee", email: "pat@example.com", roles: ["board_admin"], last_sign_in_at: null }] },
  { association_id: "b", display_name: "Aspen Lofts", city: "Denver", state_code: "CO", created_at: day(-90), deleted: false, unit_count: 20, owner_count: 12, people: [] },
  { association_id: "c", display_name: "Old Place", city: null, state_code: null, created_at: day(-200), deleted: true, unit_count: 4, owner_count: 0, people: [] },
];
const billing = [
  { association_id: "a", trial_ends_at: day(4), unit_count: 8 },
  { association_id: "b", stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1", subscription_status: "active", plan_key: null, billing_interval: "year", current_period_end: day(200), unit_count: 20 },
  { association_id: "c" },
];
const healthRows = [
  { association_id: "a", bank_connected: false, connect_status: "none", email_sending: false, admin_signed_in: false, last_sign_in_at: null, open_refunds: 0, failed_syncs: 0 },
  { association_id: "b", bank_connected: true, connect_status: "ready", email_sending: true, admin_signed_in: true, last_sign_in_at: day(-2), open_refunds: 0, failed_syncs: 0 },
];
const rows = buildAdminBuildings(overview, billing, healthRows, NOW);

describe("buildAdminBuildings", () => {
  it("computes status per building", () => {
    expect(rows.map((r) => r.status)).toEqual(["trialing", "active", "deleted"]);
  });
  it("describes the subscription", () => {
    expect(rows[0].subscription).toMatch(/^Free trial ends/);
    expect(rows[1].subscription).toBe("Walkup, yearly");
    expect(subscriptionText("none", null)).toBe("No billing record");
  });
  it("carries last sign-in and the trial end", () => {
    expect(rows[1].lastSignInAt).toBe(day(-2));
    expect(rows[0].endsOn).toBe(billing[0].trial_ends_at);
  });
  it("is not flagged as billing trouble when billing is off", () => {
    const off = buildAdminBuildings(overview, billing, healthRows, NOW, false);
    expect(off[0].flags.map((f) => f.key)).not.toContain("trial_ending");
  });
});

describe("filter and sort", () => {
  it("searches name, city and person email", () => {
    expect(filterBuildings(rows, { q: "denver", status: "all" }).map((r) => r.id)).toEqual(["b"]);
    expect(filterBuildings(rows, { q: "PAT@example", status: "all" }).map((r) => r.id)).toEqual(["a"]);
  });
  it("filters by status and by flagged", () => {
    expect(filterBuildings(rows, { q: "", status: "active" }).map((r) => r.id)).toEqual(["b"]);
    expect(filterBuildings(rows, { q: "", status: "flagged" }).every((r) => r.flags.length > 0)).toBe(true);
  });
  it("sorts by name both ways and sinks deleted buildings", () => {
    expect(sortBuildings(rows, { sort: "name", dir: "asc" }).map((r) => r.id)).toEqual(["b", "a", "c"]);
    expect(sortBuildings(rows, { sort: "name", dir: "desc" }).map((r) => r.id)).toEqual(["a", "b", "c"]);
  });
  it("puts the most flagged first by default", () => {
    expect(sortBuildings(rows, { sort: "attention", dir: "desc" })[0].id).toBe("a");
  });
});

describe("digest", () => {
  const cand = [{ association_id: "a", trial_ends_at: day(4), unit_count: 8 }];
  const hl = [
    { association_id: "a", display_name: "Birch <Court>", created_at: day(-3), bank_connected: false, connect_status: "none", admin_signed_in: false, open_refunds: 0, failed_syncs: 0 },
    { association_id: "b", display_name: "Quiet", created_at: day(-60), bank_connected: true, connect_status: "ready", admin_signed_in: true, open_refunds: 0, failed_syncs: 0 },
  ];
  it("lists only buildings with a warning or worse", () => {
    const items = buildDigest(cand, hl, NOW);
    expect(items.map((i) => i.name)).toEqual(["Birch <Court>"]);
  });
  it("is empty on a quiet day", () => expect(buildDigest([], [hl[1]], NOW)).toEqual([]));
  it("escapes names and uses no em dash", () => {
    const mail = renderDigest(buildDigest(cand, hl, NOW));
    expect(mail.html).toContain("Birch &lt;Court&gt;");
    expect(mail.subject + mail.text + mail.html).not.toContain("—");
    expect(mail.subject).toBe("Walkup: 1 building needs attention");
  });
});
