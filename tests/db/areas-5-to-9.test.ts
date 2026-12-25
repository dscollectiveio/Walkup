import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

/** Migration 0119: policies without every fact, invite dates, helpers with no end date, open board terms, moving out. */
const HELPER = "dddd0000-0000-0000-0000-0000000000a9";
let db: PGlite;
let f: Fixture;
beforeEach(async () => {
  db = await freshDb();
  f = await seed(db);
  await db.exec(`insert into auth.users (id, email) values ('${HELPER}', 'helper@example.test')`);
});
afterEach(async () => { await db.close(); });

const as = <T = Record<string, unknown>>(user: string, sql: string, p: unknown[] = []) => asUser(db, user, async () => (await db.query<T>(sql, p)).rows);
const raw = async <T = Record<string, unknown>>(sql: string) => (await db.query<T>(sql)).rows;

describe("a policy with only an insurer and a renewal date", () => {
  const TOKEN = "99990000-0000-0000-0000-000000000001";
  const add = (user: string) => as<{ id: string }>(user, `select quick_add_policy($1, 'Example Mutual', current_date + 100, $2) id`, [f.damen, TOKEN]);

  it("saves once, with nothing made up", async () => {
    const [{ id }] = await add(f.cyUser);
    expect((await add(f.cyUser))[0].id).toBe(id);
    expect(await raw(`select coverage::text, coverage_stated, effective_from, annual_premium from insurance_policies where id = '${id}'`)).toEqual([
      { coverage: "other", coverage_stated: false, effective_from: null, annual_premium: null },
    ]);
  });
  it("is refused for an owner and for another building", async () => {
    await expect(add(f.adaUser)).rejects.toThrow(/board member/);
    await expect(as(f.cyUser, `select quick_add_policy(gen_random_uuid(), 'X', current_date + 1, gen_random_uuid())`)).rejects.toThrow(/board member/);
  });
  it("counts the kind as stated once the board says it", async () => {
    const [{ id }] = await add(f.cyUser);
    await as(f.cyUser, `update insurance_policies set coverage = 'property' where id = $1`, [id]);
    expect((await raw<{ coverage_stated: boolean }>(`select coverage_stated from insurance_policies where id = '${id}'`))[0].coverage_stated).toBe(true);
  });
  it("still refuses an end date before the start date", async () => {
    const [{ id }] = await add(f.cyUser);
    await expect(as(f.cyUser, `update insurance_policies set effective_from = effective_to + 1 where id = $1`, [id])).rejects.toThrow(/check/);
  });
});

describe("invites", () => {
  const days = (role: string, email: string) =>
    as<{ d: number }>(f.cyUser, `insert into invites (association_id, role, email, created_by) values ($1, $2, $3, $4)
      returning round(extract(epoch from expires_at - now()) / 86400)::int d`, [f.damen, role, email, f.cyUser]);
  it("last 14 days for an owner and 7 for anyone else", async () => {
    expect((await days("owner", "o@example.test"))[0].d).toBe(14);
    expect((await days("accountant", "a@example.test"))[0].d).toBe(7);
  });
  it.each([["attorney", null], ["observer", null], ["property_manager", 90], ["accountant", 90]])("%s access ends after %s days", async (role, end) => {
    await days(role as string, "helper@example.test");
    const [{ token }] = await raw<{ token: string }>(`select token from invites`);
    await as(HELPER, `select redeem_invite($1, 'Hal Helper')`, [token]);
    expect((await raw<{ d: number | null }>(`select expires_on - current_date d from role_grants g join persons p on p.id = g.person_id where p.auth_user_id = '${HELPER}'`))[0].d).toBe(end);
  });
  it("refuses a property manager with no end date", async () => {
    await expect(raw(`insert into role_grants (association_id, person_id, role) values ('${f.damen}', '${f.adaPerson}', 'property_manager')`)).rejects.toThrow(/outside_role_ends/);
  });
  it("shows a name only to the person it is for, once signed in", async () => {
    await raw(`insert into persons (association_id, full_name, email) values ('${f.damen}', 'Hal Helper', 'Helper@example.test')`);
    await raw(`insert into invites (association_id, role, person_id, created_by) select association_id, 'owner', id, '${f.cyUser}' from persons where full_name = 'Hal Helper'`);
    const [{ token }] = await raw<{ token: string }>(`select token from invites`);
    expect((await as<{ m: unknown }>(HELPER, `select my_invite($1) m`, [token]))[0].m).toEqual({ full_name: "Hal Helper" });
    expect((await as<{ m: unknown }>(f.adaUser, `select my_invite($1) m`, [token]))[0].m).toBeNull();
    expect((await raw<{ a: boolean }>(`select has_function_privilege('anon', 'public.my_invite(text)', 'execute') a`))[0].a).toBe(false);
  });
});

it("a board position can have no term end, and a past one is still refused", async () => {
  await as(f.cyUser, `select change_board_position($1, 'treasurer', $2)`, [f.damen, f.boPerson]);
  expect(await raw(`select term_end from board_positions`)).toEqual([{ term_end: null }]);
  await expect(as(f.cyUser, `select change_board_position($1, 'secretary', $2, current_date - 1)`, [f.damen, f.boPerson])).rejects.toThrow(/future/);
});

describe("moving out", () => {
  const move = (user: string, person: string, day = "current_date - 1") => as(user, `select move_out_person($1, ${day})`, [person]);
  it("ends ownership and access together, and keeps the history", async () => {
    await move(f.cyUser, f.adaPerson);
    expect((await raw<{ n: number }>(`select count(*)::int n from role_grants where person_id = '${f.adaPerson}' and revoked_at is null`))[0].n).toBe(0);
    expect(await raw(`select effective_to = current_date - 1 ended from unit_owners where person_id = '${f.adaPerson}'`)).toEqual([{ ended: true }]);
    expect((await as(f.adaUser, `select 1 from assessment_charges`)).length).toBe(0);
    expect(await raw(`select full_name from persons where id = '${f.adaPerson}'`)).toEqual([{ full_name: "Ada Okonkwo" }]);
  });
  it("is for a board admin, never for yourself, and never in the future", async () => {
    await expect(move(f.adaUser, f.boPerson)).rejects.toThrow(/board admin/);
    await expect(move(f.cyUser, f.cyPerson)).rejects.toThrow(/yourself/);
    await expect(move(f.cyUser, f.adaPerson, "current_date + 1")).rejects.toThrow(/future/);
    await expect(move(f.cyUser, f.adaPerson, "'2018-01-01'")).rejects.toThrow(/before they became/);
  });
});
