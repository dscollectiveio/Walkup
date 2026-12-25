import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

const CONN = "bc000000-0000-0000-0000-000000000001";
const GONE = "bc000000-0000-0000-0000-000000000002";

describe("bank wizard (0114)", () => {
  let db: PGlite;
  let f: Fixture;
  beforeEach(async () => {
    db = await freshDb();
    f = await seed(db);
  });
  afterEach(async () => {
    await db.close();
  });

  const setYear = (user: string, month: number) =>
    asUser(db, user, () => db.query(`select public.set_books_year_end($1, $2)`, [f.damen, month]));
  const oneOpenYear = async () => {
    await db.exec(`set session_replication_role = replica`);
    await db.query(`delete from public.journal_entries where association_id = $1`, [f.damen]);
    await db.query(`delete from public.fiscal_years where association_id = $1`, [f.damen]);
    await db.exec(`set session_replication_role = origin`);
    await db.query(
      `insert into public.fiscal_years (association_id, label, starts_on, ends_on)
       values ($1, extract(year from current_date)::text, date_trunc('year', current_date)::date, (date_trunc('year', current_date) + interval '1 year - 1 day')::date)`,
      [f.damen],
    );
  };

  it("moves the year row with the month, to twelve months that hold today", async () => {
    await oneOpenYear();
    for (const month of [6, 2, 12]) {
      await setYear(f.cyUser, month);
      const { rows } = await db.query<{ ok: boolean; m: number; n: number }>(
        `select bool_and(current_date between y.starts_on and y.ends_on
                and y.ends_on = (y.starts_on + interval '1 year - 1 day')::date
                and extract(month from y.ends_on) = $2) as ok, max(a.fiscal_year_end_month)::int as m, count(*)::int as n
           from public.fiscal_years y join public.associations a on a.id = y.association_id where a.id = $1`,
        [f.damen, month],
      );
      expect(rows[0]).toEqual({ ok: true, m: month, n: 1 });
    }
  });

  it("refuses once there is a second year, and changes nothing", async () => {
    await oneOpenYear();
    await db.query(
      `insert into public.fiscal_years (association_id, label, starts_on, ends_on) values ($1, '2001', '2001-01-01', '2001-12-31')`,
      [f.damen],
    );
    await expect(setYear(f.cyUser, 6)).rejects.toThrow(/already started/);
    const { rows } = await db.query<{ m: number }>(`select fiscal_year_end_month::int as m from public.associations where id = $1`, [f.damen]);
    expect(rows[0].m).toBe(12);
  });

  it("refuses anyone who is not a board admin, and a month that doesn't exist", async () => {
    await oneOpenYear();
    await expect(setYear(f.adaUser, 6)).rejects.toThrow(/board admin/);
    await expect(setYear(f.cyUser, 13)).rejects.toThrow(/January to December/);
  });

  it("adds up settled cash since the date, and shows an owner nothing", async () => {
    await db.query(
      `insert into public.bank_connections (id, association_id, institution_name, plaid_item_id, status, created_by)
       values ($1, $3, 'Bank', 'i1', 'active', $4), ($2, $3, 'Old bank', 'i2', 'disconnected', $4)`,
      [CONN, GONE, f.damen, f.cyUser],
    );
    await db.query(
      `insert into public.bank_account_balances (bank_connection_id, plaid_account_id, association_id, name, account_type, current_balance, as_of, source)
       values ($1, 'chk', $2, 'Checking', 'depository', 1, now(), 'live'), ($1, 'card', $2, 'Card', 'credit', 1, now(), 'live')`,
      [CONN, f.damen],
    );
    const add = (id: string, conn: string, acct: string, on: string, amount: number, pending = false, removed = false) =>
      db.query(
        `insert into public.bank_transactions (association_id, bank_connection_id, plaid_transaction_id, plaid_account_id, posted_on, amount, description, pending, removed_at)
         values ($1, $2, $3, $4, $5, $6, $3, $7, case when $8 then now() end)`,
        [f.damen, conn, id, acct, on, amount, pending, removed],
      );
    await add("in", CONN, "chk", "2026-01-01", 500.25);
    await add("out", CONN, "chk", "2026-02-01", -120.1);
    await add("before", CONN, "chk", "2025-12-31", 999);
    await add("pending", CONN, "chk", "2026-02-02", 999, true);
    await add("retracted", CONN, "chk", "2026-02-02", 999, false, true);
    await add("card", CONN, "card", "2026-02-02", -999);
    await add("gone", GONE, "chk", "2026-02-02", 999);

    const read = (user: string) =>
      asUser(db, user, async () => {
        const { rows } = await db.query<{ i: string; o: string; n: number }>(
          `select money_in::text as i, money_out::text as o, transactions::int as n from public.bank_money_summary($1, '2026-01-01')`,
          [f.damen],
        );
        return { i: Number(rows[0].i), o: Number(rows[0].o), n: rows[0].n };
      });
    expect(await read(f.cyUser)).toEqual({ i: 500.25, o: 120.1, n: 2 });
    expect(await read(f.adaUser)).toEqual({ i: 0, o: 0, n: 0 });
  });
});
