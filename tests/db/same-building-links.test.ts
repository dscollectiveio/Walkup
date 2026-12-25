import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

/** Migration 0121: no record links into another building, whoever saves it. */
const OTHER = /belongs to another building/;

describe("same-building links (0121)", () => {
  let db: PGlite;
  let f: Fixture;
  const one = async <T>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0];
  /** What a Hoyne board admin needs to post in their own books. */
  let h: { fy: string; fund: string; cash: string; ar: string; income: string };
  let damenFund: string;

  beforeAll(async () => {
    db = await freshDb();
    f = await seed(db);
    // Zara runs Hoyne and has nothing to do with Damen.
    await db.exec(`insert into public.role_grants (association_id, person_id, role, granted_on)
      select '${f.hoyne}', '${f.zaraPerson}', 'board_admin', current_date
       where not exists (select 1 from public.role_grants where person_id = '${f.zaraPerson}' and role = 'board_admin' and revoked_at is null);`);
    for (const a of [f.hoyne, f.damen]) {
      await db.exec(`
        insert into public.fiscal_years (association_id, label, starts_on, ends_on)
          select '${a}', 'Links', date_trunc('year', current_date)::date, (date_trunc('year', current_date) + interval '1 year - 1 day')::date
           where not exists (select 1 from public.fiscal_years where association_id = '${a}' and current_date between starts_on and ends_on);
        insert into public.funds (association_id, kind, name) select '${a}', 'operating', 'Operating'
           where not exists (select 1 from public.funds where association_id = '${a}' and kind = 'operating');`);
      for (const [code, name, type] of [["1000", "Checking", "asset"], ["1200", "Owed by owners", "asset"], ["4000", "Dues", "income"]])
        await db.query(`insert into public.accounts (association_id, code, name, type, is_exempt_function_income) select $1, $2, $3, $4::public.account_type, case when $4 = 'income' then true end
           where not exists (select 1 from public.accounts where association_id = $1 and code = $2)`, [a, code, name, type]);
    }
    const id = async (sql: string) => (await one<{ id: string }>(sql)).id;
    const acct = (code: string) => id(`select id from public.accounts where association_id = '${f.hoyne}' and code = '${code}'`);
    h = {
      fy: await id(`select id from public.fiscal_years where association_id = '${f.hoyne}' and current_date between starts_on and ends_on`),
      fund: await id(`select id from public.funds where association_id = '${f.hoyne}' and kind = 'operating' limit 1`),
      cash: await acct("1000"), ar: await acct("1200"), income: await acct("4000"),
    };
    damenFund = await id(`select id from public.funds where association_id = '${f.damen}' and kind = 'operating' limit 1`);
  });
  afterAll(async () => { await db.close(); });

  const charge = (unit: string, fund = h.fund) =>
    asUser(db, f.zaraUser, () => db.query("select public.record_assessment_charge($1, $2, $3, 'assessment', current_date, current_date, 100, $4, $5, $6) as id",
      [f.hoyne, h.fy, unit, fund, h.ar, h.income]));
  const pay = (unit: string, chargeId: string) =>
    asUser(db, f.zaraUser, () => db.query("select public.record_payment($1, $2, $3, current_date, 50, $4, $5, $6, null, null, $7::jsonb)",
      [f.hoyne, unit, h.fy, h.fund, h.cash, h.ar, JSON.stringify([{ charge_id: chargeId, amount: 50 }])]));
  const owed = async (unit: string) => (await one<{ o: string }>("select public.unit_open_balance($1)::text as o", [unit])).o;

  it("lets a board charge its own unit and take a payment for it", async () => {
    const id = ((await charge(f.hoyneUnit)).rows[0] as { id: string }).id;
    await expect(pay(f.hoyneUnit, id)).resolves.toBeTruthy();
    expect(await owed(f.hoyneUnit)).toBe("50.00");
  });

  it("refuses a charge or a payment that touches another building, and its owner's balance does not move", async () => {
    const before = [await owed(f.unit1), await owed(f.unit2)];
    await expect(charge(f.unit1)).rejects.toThrow(OTHER);
    await expect(charge(f.hoyneUnit, damenFund)).rejects.toThrow(OTHER);
    await expect(pay(f.unit2, f.boCharge)).rejects.toThrow(OTHER);
    await expect(pay(f.hoyneUnit, f.boCharge)).rejects.toThrow(OTHER);
    expect([await owed(f.unit1), await owed(f.unit2)]).toEqual(before);
  });

  it("refuses it for a job or a function that skips table rules, on a change as well as a new row", async () => {
    const bank = (await one<{ id: string }>(`insert into public.bank_connections (association_id, institution_name, plaid_item_id, created_by) values ('${f.damen}', 'Bank', 'item-links', '${f.cyUser}') returning id`)).id;
    await expect(db.query("insert into public.bank_account_funds (association_id, bank_connection_id, plaid_account_id, fund_id) values ($1, $2, 'acc', $3)", [f.hoyne, bank, h.fund])).rejects.toThrow(OTHER);
    await db.query("insert into public.bank_account_funds (association_id, bank_connection_id, plaid_account_id, fund_id) values ($1, $2, 'acc', $3)", [f.damen, bank, damenFund]);
    await expect(db.query("update public.bank_account_funds set fund_id = $1 where bank_connection_id = $2", [h.fund, bank])).rejects.toThrow(OTHER);
  });

  it("only lets an invite attach a login to a person", async () => {
    const admin = <T>(fn: () => Promise<T>) => asUser(db, f.zaraUser, fn);
    await expect(admin(() => db.query("insert into public.persons (association_id, full_name, auth_user_id) values ($1, 'X', $2)", [f.hoyne, f.adaUser]))).rejects.toThrow(/accepting an invite/);
    await admin(() => db.query("insert into public.persons (association_id, full_name) values ($1, 'No login')", [f.hoyne]));
    await expect(admin(() => db.query("update public.persons set auth_user_id = $1 where full_name = 'No login'", [f.adaUser]))).rejects.toThrow(/accepting an invite/);
  });

  it("checks every link between two building tables", async () => {
    const { rows } = await db.query<{ link: string }>(`
      select t.relname || '.' || a.attname as link
        from pg_constraint c join pg_class t on t.oid = c.conrelid join pg_class p on p.oid = c.confrelid
        join pg_attribute a on a.attrelid = t.oid and a.attnum = any (c.conkey)
       where c.contype = 'f' and c.connamespace = 'public'::regnamespace and a.attname <> 'association_id'
         and exists (select 1 from pg_attribute x where x.attrelid = t.oid and x.attname = 'association_id' and not x.attisdropped)
         and exists (select 1 from pg_attribute x where x.attrelid = p.oid and x.attname = 'association_id' and not x.attisdropped)
         and not exists (select 1 from pg_trigger g where g.tgrelid = t.oid and g.tgname = 'zz_same_building' and g.tgenabled = 'O'
                          and position('''' || a.attname || ''', ''' || p.relname || '''' in pg_get_triggerdef(g.oid)) > 0)
       order by 1`);
    expect(rows.map((r) => r.link)).toEqual([]);
  });
});
