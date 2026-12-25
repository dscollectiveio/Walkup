import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

/** Migration 0123: one login, more than one building. */
describe("a second building (0123)", () => {
  let db: PGlite;
  let f: Fixture;
  const S = "session-1";
  beforeEach(async () => {
    db = await freshDb();
    f = await seed(db);
    // Damen is the older building, so "the oldest" and "the one joined first" differ for Zara.
    await db.exec(`update public.associations set created_at = now() - interval '1 year' where id = '${f.damen}'`);
  });
  afterEach(async () => { await db.close(); });

  const as = <T>(user: string, fn: () => Promise<T>, session = S, aal: "aal1" | "aal2" = "aal2") => asUser(db, user, fn, { sessionId: session, aal });
  const one = async <T>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0];
  const invite = async (assoc: string, role = "owner", email: string | null = null) =>
    (await one<{ token: string }>("insert into public.invites (association_id, role, email, created_by) values ($1, $2::public.app_role, $3, $4) returning token", [assoc, role, email, f.cyUser])).token;
  const redeem = (user: string, token: string, session = S, aal: "aal1" | "aal2" = "aal2") =>
    as(user, () => db.query("select public.redeem_invite($1, 'Zara')", [token]), session, aal);
  const buildings = async (user: string, session = S) =>
    (await as(user, () => db.query<{ id: string; chosen: boolean }>("select id, chosen from public.my_buildings()"), session)).rows;
  const another = (street = "10 Elm St", user: string = f.cyUser) =>
    as(user, () => db.query<{ id: string }>("select public.create_another_building('10 Elm', $1, 'Chicago', 'IL', '60647', null) as id", [street]));

  it("joins by invite, opens the new building here, and leaves other sign-ins where they were", async () => {
    expect(await buildings(f.zaraUser)).toEqual([{ id: f.hoyne, chosen: true }]);
    await redeem(f.zaraUser, await invite(f.damen));
    expect(await buildings(f.zaraUser)).toEqual([{ id: f.hoyne, chosen: false }, { id: f.damen, chosen: true }]);
    expect(await buildings(f.zaraUser, "phone")).toEqual([{ id: f.hoyne, chosen: true }, { id: f.damen, chosen: false }]);
  });

  it("can't join without two-step, twice, with someone else's link, or after losing access", async () => {
    await expect(redeem(f.zaraUser, await invite(f.damen), S, "aal1")).rejects.toThrow(/two-step/);
    await expect(redeem(f.zaraUser, await invite(f.damen, "board_admin", "someone@example.test"))).rejects.toThrow(/email address this invite was sent to/);
    const token = await invite(f.damen);
    await redeem(f.zaraUser, token);
    await expect(redeem(f.cyUser, token)).rejects.toThrow(/already been used/);
    await expect(redeem(f.zaraUser, await invite(f.damen))).rejects.toThrow(/already belong to this building/);
    await db.query("update public.role_grants set revoked_at = now() where association_id = $1 and person_id = (select id from public.persons where association_id = $1 and auth_user_id = $2)", [f.damen, f.zaraUser]);
    await expect(redeem(f.zaraUser, await invite(f.damen))).rejects.toThrow(/in this building before/);
  });

  it("sets up another building with its own books, address and an ended trial", async () => {
    // Cy set up Damen before trial emails were kept, so only the grant shows it.
    await db.query("update public.role_grants set granted_by = $1 where association_id = $2 and role = 'board_admin'", [f.cyUser, f.damen]);
    const id = (await another()).rows[0].id;
    expect(await buildings(f.cyUser)).toEqual([{ id: f.damen, chosen: true }, { id, chosen: false }]);
    await as(f.cyUser, () => db.query("select public.choose_building($1)", [id]));
    const seen = await as(f.cyUser, async () => ({
      a: (await db.query("select street_address, city, postal_code from public.associations")).rows,
      funds: (await db.query<{ n: number }>("select count(*)::int as n from public.funds")).rows[0].n,
      accounts: (await db.query<{ n: number }>("select count(*)::int as n from public.accounts")).rows[0].n,
      units: (await db.query<{ n: number }>("select count(*)::int as n from public.units")).rows[0].n,
    }));
    expect(seen).toEqual({ a: [{ street_address: "10 Elm St", city: "Chicago", postal_code: "60647" }], funds: 2, accounts: 28, units: 0 });
    expect((await one<{ over: boolean }>("select trial_ends_at <= now() as over from public.billing_accounts where association_id = $1", [id])).over).toBe(true);
  });

  it("gives the free trial to someone who only joined their first building by invite", async () => {
    const id = (await another("20 Oak St", f.zaraUser)).rows[0].id;
    expect((await one<{ left: boolean }>("select trial_ends_at > now() + interval '29 days' as left from public.billing_accounts where association_id = $1", [id])).left).toBe(true);
  });

  it("makes one building from two presses, and none without two-step or a first building", async () => {
    await another();
    await expect(another("10 elm st ")).rejects.toThrow(/already have a building at this address/);
    await expect(as(f.cyUser, () => db.query("select public.create_another_building('X', '1 X St', 'Chicago', 'IL', '60647', null)"), S, "aal1")).rejects.toThrow(/two-step/);
    await db.query("insert into auth.users (id, email) values ('aaaa0000-0000-0000-0000-00000000fff1', 'nobody@example.test')");
    await expect(another("1 X St", "aaaa0000-0000-0000-0000-00000000fff1")).rejects.toThrow(/first building/);
  });

  it("keeps the parts that skip checks out of reach", async () => {
    const { rows } = await db.query<{ n: string }>(`select proname as n from pg_proc where pronamespace = 'public'::regnamespace
      and (proname = 'make_building' or proname like 'new\\_building\\_%') and (has_function_privilege('authenticated', oid, 'execute') or has_function_privilege('anon', oid, 'execute'))`);
    expect(rows).toEqual([]);
    expect((await one<{ n: number }>(`select count(*)::int as n from pg_proc where pronamespace = 'public'::regnamespace and (proname = 'make_building' or proname like 'new\\_building\\_%')`)).n).toBe(3);
  });

  it("gives an owner in one building and admin in another only the role of the building they are in", async () => {
    await redeem(f.cyUser, await invite(f.hoyne));
    const roles = async () => (await as(f.cyUser, () => db.query("select public.is_board($1) as damen, public.is_board($2) as hoyne", [f.damen, f.hoyne]))).rows[0];
    expect(await roles()).toEqual({ damen: false, hoyne: false }); // an owner in Hoyne, and Damen is out of reach
    await as(f.cyUser, () => db.query("select public.choose_building($1)", [f.damen]));
    expect(await roles()).toEqual({ damen: true, hoyne: false });
  });
});
