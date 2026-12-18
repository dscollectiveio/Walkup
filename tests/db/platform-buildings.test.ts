import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

/**
 * Migration 0086: the owner's view of every building, and the note when a new one signs up. Only a platform admin
 * sees the view; only the service role claims alerts; each building is announced once.
 */

const DOUG = "dddd0000-0000-0000-0000-0000000000ff";

describe("platform buildings view and signup alerts (0086)", () => {
  let db: PGlite;
  let f: Fixture;

  beforeEach(async () => {
    db = await freshDb();
    f = await seed(db);
    await db.query(`insert into auth.users (id, email) values ($1, 'doug@example.test')`, [DOUG]);
    await db.query(`insert into public.platform_admins (user_id, note) values ($1, 'Doug')`, [DOUG]);
  });
  afterEach(async () => {
    await db.close();
  });

  it("shows every building and the people with a role in it to a platform admin only", async () => {
    const rows = await asUser(db, DOUG, async () => (await db.query<{ display_name: string; unit_count: number; people: { name: string; roles: string[] }[] }>(`select display_name, unit_count, people from public.platform_buildings_overview()`)).rows);
    expect(rows).toHaveLength(2);
    const damen = rows.find((r) => r.unit_count === 3);
    expect(damen).toBeTruthy();
    const names = (damen?.people ?? []).map((p) => p.name);
    expect(names).toContain("Cy Ferreira");
    const cy = damen?.people.find((p) => p.name === "Cy Ferreira");
    expect(cy?.roles).toContain("board_admin");
    // Owners are counted, not listed.
    expect((damen?.people ?? []).every((p) => !p.roles.includes("owner"))).toBe(true);

    for (const user of [f.cyUser, f.adaUser, f.niaUser]) {
      await expect(asUser(db, user, () => db.query(`select * from public.platform_buildings_overview()`)), user).rejects.toThrow(/platform admin/);
    }
  });

  it("keeps the alert functions away from signed-in users", async () => {
    for (const call of [`select * from public.platform_signup_alerts_claim()`, `select public.platform_signup_alert_mark('${f.damen}')`, `select public.platform_building_people('${f.damen}')`]) {
      await expect(asUser(db, DOUG, () => db.query(call)), call).rejects.toThrow(/permission denied/);
    }
    await expect(asUser(db, DOUG, () => db.query(`select * from public.platform_signup_alerts`))).rejects.toThrow(/permission denied/);
  });

  it("announces a new building once, to the platform admins, and not an old one", async () => {
    await db.query(`update public.associations set created_at = now() - interval '30 days' where id = $1`, [f.hoyne]);
    const claim = () => asService(db, async () => (await db.query<{ association_id: string; recipients: string[]; people: unknown[] }>(`select * from public.platform_signup_alerts_claim()`)).rows);
    const first = await claim();
    expect(first.map((r) => r.association_id)).toEqual([f.damen]);
    expect(first[0].recipients).toEqual(["doug@example.test"]);
    expect(first[0].people.length).toBeGreaterThan(0);

    await asService(db, () => db.query(`select public.platform_signup_alert_mark($1)`, [f.damen]));
    expect(await claim()).toHaveLength(0);
    await asService(db, () => db.query(`select public.platform_signup_alert_mark($1)`, [f.damen]));
  });

  // ---- 0108: health flags, Stripe events and private notes ------------------------------------------------------

  it("shows health flags to a platform admin only, and never to a password-only session", async () => {
    const health = await asUser(db, DOUG, async () => (await db.query<{ association_id: string; display_name: string; connect_status: string; bank_connected: boolean }>(`select association_id, display_name, connect_status, bank_connected from public.platform_buildings_health()`)).rows);
    expect(health).toHaveLength(2);
    expect(health.every((h) => typeof h.connect_status === "string")).toBe(true);
    for (const user of [f.cyUser, f.adaUser, f.niaUser]) {
      await expect(asUser(db, user, () => db.query(`select * from public.platform_buildings_health()`)), user).rejects.toThrow(/platform admin/);
    }
    await expect(asUser(db, DOUG, () => db.query(`select * from public.platform_buildings_health()`), { aal: "aal1" })).rejects.toThrow(/platform admin/);
    await expect(asUser(db, null, () => db.query(`select * from public.platform_buildings_health()`))).rejects.toThrow();
  });

  it("returns flags and counts only: no ledger, bank, bill, document or owner columns", async () => {
    const cols = (await db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'platform_buildings_health' union select a.attname from pg_proc p join pg_namespace n on n.oid = p.pronamespace, unnest(p.proargnames) as a(attname) where n.nspname = 'public' and p.proname = 'platform_buildings_health'`)).rows.map((r) => r.column_name);
    for (const bad of ["balance", "amount", "account_number", "routing", "owner_name", "owner_email", "person", "document", "memo"]) {
      expect(cols.some((c) => c.includes(bad)), bad).toBe(false);
    }
  });

  it("keeps the service-only functions away from signed-in users, and gives the service the admin emails", async () => {
    for (const call of [`select * from public.platform_health_core()`, `select public.platform_admin_emails()`]) {
      await expect(asUser(db, DOUG, () => db.query(call)), call).rejects.toThrow(/permission denied/);
    }
    const emails = await asService(db, async () => (await db.query<{ e: string[] }>(`select public.platform_admin_emails() as e`)).rows[0].e);
    expect(emails).toEqual(["doug@example.test"]);
    const core = await asService(db, async () => (await db.query(`select * from public.platform_health_core()`)).rows);
    expect(core).toHaveLength(2);
  });

  it("flags a failed Stripe sync and an admin who has never signed in", async () => {
    await db.query(`insert into public.billing_webhook_events (stripe_event_id, type, stripe_created, association_id, outcome) values ('evt_1', 'invoice.paid', now(), $1, 'failed')`, [f.damen]);
    const row = await asUser(db, DOUG, async () => (await db.query<{ failed_syncs: number; admin_signed_in: boolean }>(`select failed_syncs, admin_signed_in from public.platform_buildings_health() where association_id = $1`, [f.damen])).rows[0]);
    expect(row.failed_syncs).toBe(1);
    expect(row.admin_signed_in).toBe(false);
    await db.query(`update auth.users set last_sign_in_at = now() where id = $1`, [f.cyUser]);
    const after = await asUser(db, DOUG, async () => (await db.query<{ admin_signed_in: boolean }>(`select admin_signed_in from public.platform_buildings_health() where association_id = $1`, [f.damen])).rows[0]);
    expect(after.admin_signed_in).toBe(true);
  });

  it("lists recent Stripe events for a platform admin only", async () => {
    await db.query(`insert into public.billing_webhook_events (stripe_event_id, type, stripe_created, association_id, outcome) values ('evt_2', 'customer.subscription.updated', now(), $1, 'applied')`, [f.damen]);
    const rows = await asUser(db, DOUG, async () => (await db.query<{ type: string; outcome: string }>(`select type, outcome from public.platform_webhook_events($1)`, [f.damen])).rows);
    expect(rows).toEqual([{ type: "customer.subscription.updated", outcome: "applied" }]);
    await expect(asUser(db, f.cyUser, () => db.query(`select * from public.platform_webhook_events($1)`, [f.damen]))).rejects.toThrow(/platform admin/);
  });

  it("keeps private notes readable and writable by the platform admin alone", async () => {
    const id = await asUser(db, DOUG, async () => (await db.query<{ id: string }>(`select public.platform_note_add($1, '  Called about the invoice.  ') as id`, [f.damen])).rows[0].id);
    const notes = await asUser(db, DOUG, async () => (await db.query<{ id: string; body: string }>(`select id, body from public.platform_notes_for($1)`, [f.damen])).rows);
    expect(notes).toEqual([{ id, body: "Called about the invoice." }]);

    for (const user of [f.cyUser, f.adaUser, f.niaUser]) {
      await expect(asUser(db, user, () => db.query(`select * from public.platform_notes_for($1)`, [f.damen])), user).rejects.toThrow(/platform admin/);
      await expect(asUser(db, user, () => db.query(`select public.platform_note_add($1, 'x')`, [f.damen])), user).rejects.toThrow(/platform admin/);
      await expect(asUser(db, user, () => db.query(`select public.platform_note_delete($1)`, [id])), user).rejects.toThrow(/platform admin/);
      await expect(asUser(db, user, () => db.query(`select * from public.platform_admin_notes`)), user).rejects.toThrow(/permission denied/);
    }
    await expect(asUser(db, DOUG, () => db.query(`select public.platform_note_add($1, '   ')`, [f.damen]))).rejects.toThrow();
    await expect(asUser(db, DOUG, () => db.query(`select public.platform_note_add('00000000-0000-0000-0000-000000000000', 'x')`))).rejects.toThrow(/not found/);

    await asUser(db, DOUG, () => db.query(`select public.platform_note_delete($1)`, [id]));
    expect(await asUser(db, DOUG, async () => (await db.query(`select * from public.platform_notes_for($1)`, [f.damen])).rows)).toHaveLength(0);
  });
});
