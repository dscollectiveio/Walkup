import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";
import { computeStatus, factsFromRow } from "@/lib/billing/entitlement-rules";

/** Migration 0120: read-only mode. Off by default, fails open, and keeps the promises in DECISIONS #44. */
const BLOCKED = /read-only until a plan is chosen/;
/** Tables a read-only building still writes to. Adding a table here is a decision: see section 4 of 0120. */
const OPEN = [
  "access_reviews", "announcement_reads", "association_payment_accounts", "attorney_shares", "audit_log", "bank_account_balances", "bank_connection_secrets",
  "billing_accounts", "billing_comps", "billing_notice_deliveries", "billing_notices", "billing_refund_requests", "billing_webhook_events", "board_positions",
  "building_emergency_contacts", "building_emergency_info", "contractor_search_cache", "email_log", "email_outbox", "email_preferences", "email_suppressions",
  "google_api_calls", "invites", "online_dues_payments", "owner_document_notices", "person_contact_details", "persons", "platform_admin_notes",
  "platform_signup_alerts", "repairs_seen", "role_grants", "saved_views", "session_buildings", "stripe_connect_events", "stripe_payouts", "unit_owners", "unit_property_managers",
];

describe("read-only mode (0120)", () => {
  let db: PGlite;
  let f: Fixture;
  beforeAll(async () => {
    db = await freshDb();
    f = await seed(db);
    await db.exec(`insert into public.vendors (association_id, name) values ('${f.damen}', 'Old Vendor')`);
  });
  afterAll(async () => { await db.close(); });

  const enforce = (on: boolean) => asService(db, () => db.query("select public.set_read_only_enforced($1)", [on]));
  /** Damen's trial ended 30 days ago; the notice went out 10 days ago. */
  const lapse = (set = "trial_ends_at = now() - interval '30 days', subscription_status = null, current_period_end = null, payment_failed_at = null") =>
    db.exec(`delete from public.billing_notices; delete from public.billing_comps where association_id = '${f.damen}';
      insert into public.billing_accounts (association_id) values ('${f.damen}') on conflict do nothing;
      update public.billing_accounts set ${set} where association_id = '${f.damen}';`);
  const notice = (emailedDaysAgo: number | null, effectiveDaysAgo: number) =>
    db.query(`insert into public.billing_notices (association_id, kind, effective_on, dedupe_key, emailed_at)
              values ($1, 'read_only', current_date - $2::int, gen_random_uuid()::text, now() - make_interval(days => $3::int))`, [f.damen, effectiveDaysAgo, emailedDaysAgo]);
  const readOnly = async () => (await db.query<{ r: boolean }>("select public.building_is_read_only($1) as r", [f.damen])).rows[0].r;
  const addVendor = (user: string, assoc: string = f.damen) =>
    asUser(db, user, () => db.query("insert into public.vendors (association_id, name) values ($1, 'New')", [assoc]));

  beforeEach(async () => { await lapse(); await notice(10, 3); await enforce(true); });

  it("is off until switched on, and only the service can switch it", async () => {
    await enforce(false);
    expect(await readOnly()).toBe(false);
    await expect(addVendor(f.cyUser)).resolves.toBeTruthy();
    await expect(asUser(db, f.cyUser, () => db.query("select public.set_read_only_enforced(true)"))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, f.cyUser, () => db.query("update public.read_only_switch set enforced = true"))).rejects.toThrow(/permission denied/);
    const fresh = await freshDb();
    expect((await fresh.query("select enforced from public.read_only_switch")).rows).toEqual([{ enforced: false }]);
    await fresh.close();
  });

  it("refuses the board's new, changed and deleted records, and says why", async () => {
    await expect(addVendor(f.cyUser)).rejects.toThrow(BLOCKED);
    await expect(asUser(db, f.cyUser, () => db.query("update public.vendors set name = 'X' where name = 'Old Vendor'"))).rejects.toThrow(BLOCKED);
    await expect(asUser(db, f.cyUser, () => db.query("delete from public.vendors where name = 'Old Vendor'"))).rejects.toThrow(BLOCKED);
    await expect(asUser(db, f.cyUser, () => db.query("update public.associations set display_name = 'X' where id = $1", [f.damen]))).rejects.toThrow(BLOCKED);
  });

  it("blocks through a function that runs with the owner's rights too", async () => {
    await expect(asUser(db, f.cyUser, () => db.query("select public.prepare_dues_books($1)", [f.damen]))).rejects.toThrow(BLOCKED);
  });

  it("covers every building table that is not deliberately left open", async () => {
    const { rows } = await db.query<{ t: string }>(`select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'association_id' and not a.attisdropped
      where n.nspname = 'public' and c.relkind = 'r' and not exists (select 1 from pg_trigger g where g.tgrelid = c.oid and g.tgname = 'a_read_only') order by 1`);
    expect(rows.map((r) => r.t)).toEqual(OPEN);
  });

  it("still lets the board read everything, choose who has access, and leaves another building alone", async () => {
    await asUser(db, f.cyUser, async () => {
      expect((await db.query("select 1 from public.vendors where name = 'Old Vendor'")).rows).toHaveLength(1);
      await db.query("insert into public.persons (association_id, full_name) values ($1, 'New Member')", [f.damen]);
      await db.query("insert into public.invites (association_id, role, email, created_by) values ($1, 'board_member', 'n@example.test', $2)", [f.damen, f.cyUser]);
    });
    expect((await db.query<{ r: boolean }>("select public.building_is_read_only($1) as r", [f.hoyne])).rows[0].r).toBe(false);
  });

  it("does not affect owners", async () => {
    await asUser(db, f.adaUser, async () => {
      expect((await db.query<{ p: boolean }>("select public.write_is_paused($1) as p", [f.damen])).rows[0].p).toBe(false);
      await db.query("insert into public.tickets (association_id, unit_id, reported_by, title) values ($1, $2, $3, 'Leak')", [f.damen, f.unit1, f.adaPerson]);
    });
    expect((await asUser(db, f.cyUser, () => db.query<{ p: boolean }>("select public.write_is_paused($1) as p", [f.damen]))).rows[0].p).toBe(true);
  });

  it("does not stop a scheduled job or a Stripe message, which have nobody signed in", async () => {
    await expect(asService(db, () => db.query("insert into public.vendors (association_id, name) values ($1, 'Job')", [f.damen]))).resolves.toBeTruthy();
  });

  it("pauses files the same way", async () => {
    const paused = (u: string, name: string) => asUser(db, u, () => db.query<{ p: boolean }>("select public.file_write_is_paused($1) as p", [name]));
    expect((await paused(f.cyUser, `${f.damen}/a.pdf`)).rows[0].p).toBe(true);
    expect((await paused(f.adaUser, `${f.damen}/a.pdf`)).rows[0].p).toBe(false);
    expect((await paused(f.cyUser, "irs/f1120h.pdf")).rows[0].p).toBe(false);
  });

  it("never starts without an email at least 7 days before, about this lapse", async () => {
    await db.exec("delete from public.billing_notices");
    expect(await readOnly()).toBe(false);
    await notice(null, 3);
    expect(await readOnly()).toBe(false);
    await notice(6, 0);
    expect(await readOnly()).toBe(false);
    await notice(200, 190); // an earlier lapse, since paid
    expect(await readOnly()).toBe(false);
    await notice(8, 1);
    expect(await readOnly()).toBe(true);
  });

  it("ends the moment a plan is paid for or free access is given", async () => {
    expect(await readOnly()).toBe(true);
    await db.exec(`update public.billing_accounts set subscription_status = 'active' where association_id = '${f.damen}'`);
    expect(await readOnly()).toBe(false);
    await lapse(); await notice(10, 3);
    await db.exec(`insert into public.billing_comps (association_id, kind, reason) values ('${f.damen}', 'friend', 'test')`);
    expect(await readOnly()).toBe(false);
  });

  it("fails open when there are no billing facts", async () => {
    expect((await db.query<{ r: boolean }>("select public.building_is_read_only(gen_random_uuid()) as r")).rows[0].r).toBe(false);
    await lapse("trial_ends_at = null, subscription_status = null, current_period_end = null, payment_failed_at = null");
    await notice(10, 3);
    expect(await readOnly()).toBe(false);
  });

  it("agrees with the app's own rules on every kind of lapse", async () => {
    const ago = (d: number | null) => (d === null ? "null" : `now() - interval '${d} days'`);
    for (const sub of [null, "active", "trialing", "past_due", "unpaid", "canceled", "incomplete_expired", "paused"])
      for (const trial of [-5, 5, 30])
        for (const end of [null, 5, 40])
          for (const failed of [null, 5, 40]) {
            await lapse(`subscription_status = ${sub ? `'${sub}'` : "null"}, trial_ends_at = ${ago(trial)}, current_period_end = ${ago(end)}, payment_failed_at = ${ago(failed)}`);
            const { rows } = await db.query<Record<string, unknown>>("select * from public.billing_accounts where association_id = $1", [f.damen]);
            const row = Object.fromEntries(Object.entries(rows[0]).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v]));
            const app = computeStatus(factsFromRow(row)).status === "read_only";
            await notice(8, 0);
            expect(await readOnly(), `${sub} trial ${trial} end ${end} failed ${failed}`).toBe(app);
          }
  });

  it("pauses the board's automatic jobs", async () => {
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from pg_proc where prosrc like '%building_is_read_only%'
      and proname in ('dues_run_auto_charge', 'dues_run_auto_match', 'email_run_rules', 'email_run_statement_rule')`);
    expect(rows[0].n).toBe(4);
  });
});
