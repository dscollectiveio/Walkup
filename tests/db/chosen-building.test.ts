import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

/** Migration 0122: one login in two buildings sees and changes only the chosen one. */
const DAMEN = "session-damen";
const HOYNE = "session-hoyne";

describe("chosen building (0122)", () => {
  let db: PGlite;
  let f: Fixture;
  beforeAll(async () => {
    db = await freshDb();
    f = await seed(db);
    // Cy, board admin in Damen, is also board admin in Hoyne (step 4 will allow this from the app).
    await db.exec(`
      insert into public.persons (id, association_id, full_name, email, auth_user_id)
        values ('eeee0000-0000-0000-0000-0000000000c2', '${f.hoyne}', 'Cy Ferreira', 'cy@example.test', '${f.cyUser}');
      insert into public.role_grants (association_id, person_id, role, granted_on)
        values ('${f.hoyne}', 'eeee0000-0000-0000-0000-0000000000c2', 'board_admin', current_date);
      update public.associations set created_at = now() - interval '1 day' where id = '${f.damen}';
      insert into public.vendors (association_id, name) values ('${f.damen}', 'Damen Plumber'), ('${f.hoyne}', 'Hoyne Plumber');
    `);
  });
  afterAll(async () => { await db.close(); });

  const as = <T>(session: string, fn: () => Promise<T>, user: string = f.cyUser) => asUser(db, user, fn, { sessionId: session });
  const choose = (session: string, id: string, user: string = f.cyUser) => as(session, () => db.query("select public.choose_building($1)", [id]), user);
  const names = async (session: string) => (await as(session, () => db.query<{ name: string }>("select name from public.vendors order by 1"))).rows.map((r) => r.name);
  /** Every table and view with a building column, including the views that skip table rules. */
  const relations = async () =>
    (await db.query<{ t: string; kind: string }>(`select c.relname as t, c.relkind as kind from pg_class c join pg_namespace n on n.oid = c.relnamespace
       join pg_attribute a on a.attrelid = c.oid and a.attname = 'association_id' and not a.attisdropped
      where n.nspname = 'public' and c.relkind in ('r', 'v') and has_table_privilege('authenticated', c.oid, 'select') order by 1`)).rows;

  it("starts in the oldest building and switches only when asked", async () => {
    expect(await names("new")).toEqual(["Damen Plumber"]);
    await choose(HOYNE, f.hoyne);
    expect(await names(HOYNE)).toEqual(["Hoyne Plumber"]);
    expect(await names(DAMEN)).toEqual(["Damen Plumber"]); // another device keeps its own choice
    const seen = await as(HOYNE, () => db.query<{ id: string }>("select id from public.associations"));
    expect(seen.rows).toEqual([{ id: f.hoyne }]);
  });

  it("shows nothing from the other building in any table or view", async () => {
    await choose(HOYNE, f.hoyne);
    for (const [session, other] of [[DAMEN, f.hoyne], [HOYNE, f.damen]]) {
      await as(session, async () => {
        for (const { t } of await relations()) {
          let n = 0;
          try {
            n = (await db.query<{ n: number }>(`select count(*)::int as n from public.${t} where association_id = $1`, [other])).rows[0].n;
          } catch (e) {
            if (!/permission denied/.test((e as Error).message)) throw e;
          }
          expect(n, `${t} in ${session}`).toBe(0);
        }
      });
    }
  });

  it("can't save, change or delete in the other building", async () => {
    await choose(HOYNE, f.hoyne);
    await expect(as(HOYNE, () => db.query("insert into public.vendors (association_id, name) values ($1, 'X')", [f.damen]))).rejects.toThrow(/row-level security/);
    await as(HOYNE, () => db.query("update public.vendors set name = 'X' where association_id = $1", [f.damen]));
    await as(HOYNE, () => db.query("delete from public.vendors where association_id = $1", [f.damen]));
    expect(await names(DAMEN)).toEqual(["Damen Plumber"]);
  });

  it("refuses the other building inside functions that skip table rules", async () => {
    await choose(HOYNE, f.hoyne);
    await expect(as(HOYNE, () => db.query("select public.prepare_dues_books($1)", [f.damen]))).rejects.toThrow();
    for (const fn of ["is_board", "can_read_financials", "is_member"]) {
      const { rows } = await as(HOYNE, () => db.query<{ a: boolean; b: boolean }>(`select public.${fn}($1) as a, public.${fn}($2) as b`, [f.damen, f.hoyne]));
      expect(rows[0], fn).toEqual({ a: false, b: true });
    }
  });

  it("keeps a file in the other building out of reach", async () => {
    await choose(HOYNE, f.hoyne);
    const q = "select public.file_in_current_building($1) as a, public.file_in_current_building($2) as b, public.file_in_current_building('irs/x.pdf') as c";
    expect((await as(HOYNE, () => db.query(q, [`${f.damen}/a.pdf`, `${f.hoyne}/a.pdf`]))).rows[0]).toEqual({ a: false, b: true, c: true });
  });

  it("only takes a building the person has a role in, and drops the choice when that ends", async () => {
    await expect(choose("ada", f.hoyne, f.adaUser)).rejects.toThrow(/don't have access/);
    await expect(asUser(db, f.cyUser, () => db.query("select public.choose_building($1)", [f.hoyne]))).rejects.toThrow(/Sign in again/);
    await expect(as(HOYNE, () => db.query("select * from public.session_buildings"))).rejects.toThrow(/permission denied/);
    await choose(HOYNE, f.hoyne);
    // Someone else reusing the session id does not take over the choice.
    await choose(HOYNE, f.damen, f.adaUser);
    expect(await names(HOYNE)).toEqual(["Hoyne Plumber"]);
    await db.exec(`update public.role_grants set revoked_at = now() where association_id = '${f.hoyne}' and person_id = 'eeee0000-0000-0000-0000-0000000000c2'`);
    expect(await names(HOYNE)).toEqual(["Damen Plumber"]);
    await db.exec(`update public.role_grants set revoked_at = null where person_id = 'eeee0000-0000-0000-0000-0000000000c2'`);
  });

  describe("a tab opened for a building that is no longer the chosen one", () => {
    const SWITCHED = /You switched buildings/;
    /** What the app's server sends with every save: the building the tab was opened for, or "none". */
    const from = async <T>(opened: string, fn: () => Promise<T>) => {
      await db.query("select set_config('request.headers', $1, false)", [JSON.stringify({ "x-walkup-building": opened })]);
      try { return await fn(); } finally { await db.exec("select set_config('request.headers', '', false)"); }
    };
    /** The current claim, as the layout reads it. */
    const claim = async (session: string) =>
      (await as(session, () => db.query<{ opened_for: string }>("select opened_for from public.my_buildings() limit 1"))).rows[0].opened_for;
    const rename = (session: string, user?: string) => as(session, () => db.query("update public.associations set display_name = display_name"), user);

    it("can't save anything", async () => {
      await choose(HOYNE, f.damen);
      const damen = await claim(HOYNE);
      await choose(HOYNE, f.hoyne);
      await from(damen, async () => {
        await expect(rename(HOYNE)).rejects.toThrow(SWITCHED);
        await expect(as(HOYNE, () => db.query("select id from public.associations"))).rejects.toThrow(SWITCHED);
        await expect(as(HOYNE, () => db.query("insert into public.vendors (association_id, name) values ($1, 'X')", [f.hoyne]))).rejects.toThrow(SWITCHED);
        await expect(as(HOYNE, () => db.query("select public.prepare_dues_books($1)", [f.hoyne]))).rejects.toThrow(SWITCHED);
      });
      await from(await claim(HOYNE), () => rename(HOYNE));
    });

    it("can't save after switching away and back", async () => {
      await choose(HOYNE, f.hoyne);
      const opened = await claim(HOYNE);
      await choose(HOYNE, f.hoyne); // the same building again is not a switch
      await from(opened, () => rename(HOYNE));
      await choose(HOYNE, f.damen);
      await choose(HOYNE, f.hoyne);
      await from(opened, async () => { await expect(rename(HOYNE)).rejects.toThrow(SWITCHED); });
      await from(f.hoyne, async () => { await expect(rename(HOYNE)).rejects.toThrow(SWITCHED); });
    });

    it("doesn't get in the way before two-step, when no records are open", async () => {
      await from("none", () => asUser(db, f.cyUser, () => db.query("select public.current_building()"), { aal: "aal1", sessionId: HOYNE }));
    });

    it("can't save when the save doesn't say which building, unless there is only one", async () => {
      await from("none", async () => {
        await expect(rename(HOYNE)).rejects.toThrow(SWITCHED);
        await rename("zara", f.zaraUser);
      });
    });

    it("can't slip into the oldest building when the role in the chosen one ends", async () => {
      await choose(HOYNE, f.hoyne);
      const opened = await claim(HOYNE);
      await db.exec(`update public.role_grants set revoked_at = now() where person_id = 'eeee0000-0000-0000-0000-0000000000c2'`);
      try {
        await from(opened, async () => { await expect(rename(HOYNE)).rejects.toThrow(SWITCHED); });
      } finally {
        await db.exec(`update public.role_grants set revoked_at = null where person_id = 'eeee0000-0000-0000-0000-0000000000c2'`);
      }
    });
  });

  it("keeps an owner's online payment to its own building", async () => {
    for (const fn of ["attach_online_dues_checkout(uuid, text)", "cancel_online_dues_payment(uuid)"]) {
      const { rows } = await db.query<{ d: string }>(`select pg_get_functiondef('public.${fn}'::regprocedure) as d`);
      expect(rows[0].d, fn).toContain("current_person_id(association_id) is not null");
    }
  });

  it("changes nothing for a person with one building", async () => {
    const { rows } = await asUser(db, f.zaraUser, () => db.query<{ id: string }>("select public.current_building() as id"));
    expect(rows[0].id).toBe(f.hoyne);
  });

  it("has the rule on every building table", async () => {
    const { rows } = await db.query<{ t: string }>(`select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'association_id' and not a.attisdropped
      where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname <> 'session_buildings'
        and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'current_building'
          and not p.polpermissive and p.polcmd = '*' and p.polroles = array['authenticated'::regrole::oid]
          and pg_get_expr(p.polqual, p.polrelid) = (select pg_get_expr(q.polqual, q.polrelid) from pg_policy q where q.polname = 'current_building' and q.polrelid = 'public.vendors'::regclass)
          and pg_get_expr(p.polwithcheck, p.polrelid) = pg_get_expr(p.polqual, p.polrelid)) order by 1`);
    expect(rows.map((r) => r.t)).toEqual([]);
  });

  it("has every function that skips table rules either check the role or be listed here", async () => {
    // The helpers that do the check, then functions that act only on the caller's own rows, on global facts, or through a function that does check.
    // A new name here needs that same answer first.
    const OK = [
      "accountant_document_category", "accountant_upload_allowed", "accountant_upload_pending_allowed", "accountant_upload_pending_count",
      "attach_online_dues_checkout", "attorney_document_category", "can_see_ticket", "cancel_online_dues_payment", "check_entry_balanced", "choose_building", "create_another_building",
      "create_association_and_owner", "current_building", "current_person_id", "has_role_in", "is_platform_admin", "owned_unit_ids", "email_preference_for_token", "email_unsubscribe", "file_in_current_building",
      "file_write_is_paused", "finish_ai_call", "forget_trusted_devices", "in_current_building", "manager_document_category", "mfa_recovery_redeem",
      "mfa_recovery_salts", "mfa_recovery_set_codes", "mfa_recovery_status", "my_building_ids", "my_buildings", "my_invite", "owner_finances_summary",
      "owner_shareable_category", "post_bank_transactions", "record_my_terms_acceptance", "redeem_invite", "session_entered_code", "session_is_aal2",
      "setup_building", "setup_save_address", "setup_save_units", "setup_window", "ticket_contractor_names", "ticket_photo_pending_count",
      "trust_this_device", "trusted_device_count", "unit_document_pending_allowed", "unit_document_pending_count", "unit_document_upload_allowed",
      "unpost_bank_transactions", "use_trusted_device", "write_is_paused",
    ];
    const { rows } = await db.query<{ n: string }>(`select distinct p.proname as n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef
      and p.prorettype <> 'trigger'::regtype and has_function_privilege('authenticated', p.oid, 'execute')
      and p.prosrc !~* '\\m(has_role_in|is_board|is_member|can_read_financials|can_manage_repairs|can_see_ticket|can_add_ticket_photo|current_person_id|owned_unit_ids|is_platform_admin|email_is_service|has_duty|has_position)\\s*\\('
      order by 1`);
    expect(rows.map((r) => r.n).filter((n) => !OK.includes(n))).toEqual([]);
  });
});
