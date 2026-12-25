import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

// 1.016 and 1.019 (docs/specs/two-step-at-bank.md): what a session can do before a code, and what a remembered device is worth.
const NEW = "99990000-0000-0000-0000-000000000001";
const OTHER = "99990000-0000-0000-0000-000000000002";
const HASH = "a".repeat(64);
const p1 = { aal: "aal1" as const };

describe("before two-step, and remembered devices (0118)", () => {
  let db: PGlite;
  let f: Fixture;
  beforeEach(async () => {
    db = await freshDb();
    f = await seed(db);
    await db.exec(`insert into auth.users (id, email, encrypted_password) values ('${NEW}', 'new@example.test', 'pw1'), ('${OTHER}', 'other@example.test', 'pw1');
      update auth.users set encrypted_password = 'pw1' where id in ('${f.cyUser}', '${f.boUser}');
      insert into auth.mfa_factors (user_id, factor_type, status) values ('${f.cyUser}', 'totp', 'verified'), ('${f.boUser}', 'totp', 'verified');`);
  });
  afterEach(async () => { await db.close(); });

  const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0];
  const create = (user: string) =>
    asUser(db, user, async () => (await one<{ id: string }>(`select create_association_and_owner(null, 'Elm St', 'IL', 'New Person', 'new@example.test') id`)).id, p1);
  const address = `select setup_save_address('12 Elm', '12 Elm St', 'Chicago', 'IL', '60647', 'Cook')`;
  const windowOf = (user: string) => asUser(db, user, async () => (await one<{ w: string | null }>(`select setup_window() w`)).w, p1);

  describe("the setup window", () => {
    it("lets a new account set up its own building and nothing else", async () => {
      const id = await create(NEW);
      await asUser(db, NEW, async () => {
        await db.query(address);
        await db.query(`select setup_save_units(array[null,null]::uuid[], array['Unit 1','Unit 2'])`);
        const b = (await one<{ b: { id: string; street_address: string; units: { id: string; label: string }[] } }>(`select setup_building() b`)).b;
        expect([b.id, b.street_address, b.units.map((u) => u.label)]).toEqual([id, "12 Elm St", ["Unit 1", "Unit 2"]]);
        await db.query(`select setup_save_units(array['${b.units[0].id}']::uuid[], array['Garden'])`);
        // The tables themselves stay shut, its own building's included.
        for (const t of ["associations", "units", "role_grants", "accounts", "funds", "bank_connections", "bank_transactions", "journal_entries", "documents", "billing_accounts", "invites", "unit_owners", "vendors"]) {
          expect((await db.query(`select 1 from ${t}`)).rows, t).toEqual([]);
        }
        expect((await db.query(`select 1 from persons where auth_user_id is distinct from '${NEW}'`)).rows).toEqual([]);
        await expect(db.query(`insert into invites (association_id, role, email, created_by) values ('${id}', 'board_admin', 'x@example.test', '${NEW}')`)).rejects.toThrow();
        await expect(db.query(`insert into units (association_id, label) values ('${id}', 'Direct')`)).rejects.toThrow(/row-level security/);
      }, p1);
      expect((await db.query(`select label from units where association_id = '${id}' order by sort_order`)).rows).toEqual([{ label: "Garden" }, { label: "Unit 2" }]);
    });

    it("cannot touch another building's units", async () => {
      await create(NEW);
      await asUser(db, NEW, () => expect(db.query(`select setup_save_units(array['${f.unit1}']::uuid[], array['Mine'])`)).rejects.toThrow(/another window/), p1);
    });

    it("is closed to an account that has an authenticator, so a stolen password opens nothing", async () => {
      expect(await windowOf(f.cyUser)).toBeNull();
      await create(NEW);
      await db.exec(`insert into auth.mfa_factors (user_id, factor_type, status) values ('${NEW}', 'totp', 'verified')`);
      await asUser(db, NEW, async () => {
        expect((await one<{ b: unknown }>(`select (select setup_building()) b`)).b).toBeNull();
        await expect(db.query(address)).rejects.toThrow(/two-step/);
      }, p1);
    });

    it("closes once a bank is connected or someone else has a login", async () => {
      const id = await create(NEW);
      expect(await windowOf(NEW)).toBe(id);
      await db.exec(`insert into persons (association_id, full_name, auth_user_id) values ('${id}', 'Second', '${OTHER}')`);
      expect(await windowOf(NEW)).toBeNull();
      expect(await windowOf(OTHER)).toBeNull();
      await db.exec(`delete from persons where auth_user_id = '${OTHER}'`);
      await db.exec(`insert into bank_connections (association_id, plaid_item_id, institution_name, created_by) values ('${id}', 'item-new', 'Bank', '${NEW}')`);
      expect(await windowOf(NEW)).toBeNull();
    });

    it("is not open to an owner or a board member who did not create the building", async () => {
      await db.exec(`delete from auth.mfa_factors`);
      for (const u of [f.adaUser, f.boUser, f.cyUser]) expect(await windowOf(u)).toBeNull();
    });
  });

  describe("a remembered device", () => {
    const charges = (user: string, sessionId: string) =>
      asUser(db, user, async () => (await db.query(`select 1 from assessment_charges`)).rows.length, { ...p1, sessionId });
    const remember = (age = 10) => asUser(db, f.cyUser, () => db.query(`select trust_this_device('${HASH}')`), { codeAgeSeconds: age, sessionId: "s0" });
    const use = (user: string, sessionId: string) =>
      asUser(db, user, async () => (await one<{ ok: boolean }>(`select use_trusted_device('${HASH}') ok`)).ok, { ...p1, sessionId });

    it("needs a code entered in the last 15 minutes to be remembered", async () => {
      await expect(remember(1000)).rejects.toThrow(/Enter a code/);
      await asUser(db, f.cyUser, () => expect(db.query(`select trust_this_device('${HASH}')`)).rejects.toThrow(/Enter a code/), { ...p1, codeAgeSeconds: 5 });
    });

    it("vouches for the session that used it, and only that one", async () => {
      await remember();
      expect(await charges(f.cyUser, "s1")).toBe(0);
      expect(await use(f.cyUser, "s1")).toBe(true);
      expect(await charges(f.cyUser, "s1")).toBeGreaterThan(0);
      expect(await charges(f.cyUser, "s2")).toBe(0);
    });

    it("is worth nothing to another account, and nobody can read the table", async () => {
      await remember();
      expect(await use(f.boUser, "s3")).toBe(false);
      expect(await charges(f.boUser, "s3")).toBe(0);
      await asUser(db, f.cyUser, () => expect(db.query(`select * from trusted_devices`)).rejects.toThrow(/permission denied/));
      await asUser(db, f.cyUser, () => expect(db.query(`insert into trusted_sessions values ('s9','${f.cyUser}', gen_random_uuid())`)).rejects.toThrow(/permission denied/));
    });

    const enders: [string, string][] = [
      ["it is 30 days old", `update trusted_devices set expires_at = now() - interval '1 second'`],
      ["the password changes", `update auth.users set encrypted_password = 'pw2'`],
      ["the authenticator is replaced", `delete from auth.mfa_factors; insert into auth.mfa_factors (user_id, status) select id, 'verified' from auth.users`],
      ["the authenticator is removed", `delete from auth.mfa_factors`],
    ];
    it.each(enders)("ends, for running sessions too, when %s", async (_n, sql) => {
      await remember();
      await use(f.cyUser, "s1");
      await db.exec(sql);
      expect(await charges(f.cyUser, "s1")).toBe(0);
      expect(await use(f.cyUser, "s4")).toBe(false);
    });

    it("ends on Forget all devices", async () => {
      await remember();
      await use(f.cyUser, "s1");
      await asUser(db, f.cyUser, () => db.query(`select forget_trusted_devices()`));
      expect(await charges(f.cyUser, "s1")).toBe(0);
    });

    it("is never a platform admin and cannot make recovery codes", async () => {
      await db.exec(`insert into platform_admins (user_id) values ('${f.cyUser}')`);
      await remember();
      await use(f.cyUser, "s1");
      await asUser(db, f.cyUser, async () => {
        expect((await one<{ a: boolean }>(`select is_platform_admin() a`)).a).toBe(false);
        await expect(db.query(`select mfa_recovery_set_codes(array['x'], array['y'])`)).rejects.toThrow();
      }, { ...p1, sessionId: "s1" });
      await asUser(db, f.cyUser, async () => expect((await one<{ a: boolean }>(`select is_platform_admin() a`)).a).toBe(true));
    });
  });

  describe("trial and Terms", () => {
    const days = async (id: string) =>
      Number((await one<{ d: string }>(`select round(extract(epoch from trial_ends_at - now()) / 86400) d from billing_accounts where association_id = '${id}'`)).d);

    it("gives 30 days once per account email", async () => {
      const first = await create(NEW);
      expect(await days(first)).toBe(30);
      // The same email again, as a new login after the first was removed.
      // Past the guard that keeps a last admin's login: this stands in for a building that was removed.
      await db.exec(`set session_replication_role = replica; update persons set auth_user_id = null where auth_user_id = '${NEW}'; set session_replication_role = origin; update auth.users set email = 'NEW@example.test ' where id = '${OTHER}'`);
      expect(await days(await create(OTHER))).toBe(0);
    });

    it("records the agreement once, dated at sign-up, and only the person can see it", async () => {
      await db.exec(`update auth.users set raw_user_meta_data = '{"terms_version":"2026-11-13"}', created_at = '2026-12-01' where id = '${NEW}'`);
      await asUser(db, NEW, () => db.query(`select record_my_terms_acceptance()`), p1);
      await db.exec(`update auth.users set raw_user_meta_data = '{"terms_version":"edited"}' where id = '${NEW}'`);
      await asUser(db, NEW, async () => {
        await db.query(`select record_my_terms_acceptance()`);
        expect((await db.query(`select terms_version, accepted_at::date::text d from terms_acceptances`)).rows).toEqual([{ terms_version: "2026-11-13", d: "2026-12-01" }]);
        await expect(db.query(`insert into terms_acceptances (user_id, terms_version) values ('${NEW}', 'x')`)).rejects.toThrow(/permission denied/);
      }, p1);
      await asUser(db, OTHER, async () => {
        await db.query(`select record_my_terms_acceptance()`);
        expect((await db.query(`select 1 from terms_acceptances`)).rows).toEqual([]);
      }, p1);
    });
  });
});
