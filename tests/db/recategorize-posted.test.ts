import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

const CASH = "acc00000-0000-0000-0000-000000001000";
const UTILITIES = "acc00000-0000-0000-0000-00000000e001";
const REPAIRS = "acc00000-0000-0000-0000-00000000e002";
const OTHER_INCOME = "acc00000-0000-0000-0000-00000000b001";
const OPERATING = "ffff0000-0000-0000-0000-000000000001";

describe("change the category of a posted transaction (0104)", () => {
  let db: PGlite;
  let f: Fixture;
  let tx: string;

  const asCy = <T>(fn: () => Promise<T>) => asUser(db, f.cyUser, fn);
  const row = async () =>
    (await db.query<{ account_id: string; journal_entry_id: string | null; posting_kind: string }>(
      `select account_id, journal_entry_id, posting_kind from bank_transactions where id = $1::uuid`,
      [tx],
    )).rows[0];

  beforeEach(async () => {
    db = await freshDb();
    f = await seed(db);
    await db.exec(`
      insert into accounts (id, association_id, code, name, type, is_exempt_expenditure) values
        ('${UTILITIES}', '${f.damen}', '5010', 'Utilities', 'expense', true),
        ('${REPAIRS}', '${f.damen}', '5020', 'Repairs', 'expense', true);
      insert into accounts (id, association_id, code, name, type, is_exempt_function_income) values
        ('${OTHER_INCOME}', '${f.damen}', '4900', 'Other Income', 'income', true);
    `);
    const conn = await asCy(async () => {
      const { rows } = await db.query<{ store_bank_connection: string }>(`select public.store_bank_connection($1::uuid, 'BMO', 'item-1', 'tok')`, [f.damen]);
      await db.query(`update public.bank_connections set cash_account_id = $2::uuid, fund_id = $3::uuid where id = $1::uuid`, [rows[0].store_bank_connection, CASH, OPERATING]);
      return rows[0].store_bank_connection;
    });
    tx = (
      await db.query<{ id: string }>(
        `insert into bank_transactions (association_id, bank_connection_id, plaid_transaction_id, posted_on, amount, description, posting_kind, account_id)
         values ($1::uuid, $2::uuid, 'p-1', '2026-04-10', -51, 'COMED', 'expense', $3::uuid) returning id`,
        [f.damen, conn, UTILITIES],
      )
    ).rows[0].id;
    await asCy(() => db.query(`select post_bank_transaction($1::uuid)`, [tx]));
  });
  afterEach(async () => {
    await db.close();
  });

  it("moves a posted expense to another category in one step, keeping the old entry and its reversal", async () => {
    const before = (await row()).journal_entry_id;
    await asCy(() => db.query(`select recategorize_bank_transaction($1::uuid, $2::uuid)`, [tx, REPAIRS]));
    const after = await row();
    expect(after.account_id).toBe(REPAIRS);
    expect(after.journal_entry_id).not.toBeNull();
    expect(after.journal_entry_id).not.toBe(before);
    // Utilities nets to zero, Repairs carries the expense.
    const { rows } = await db.query<{ account_id: string; net: string }>(
      `select l.account_id, sum(l.debit - l.credit)::text as net from journal_lines l
        join journal_entries e on e.id = l.journal_entry_id where l.account_id in ($1::uuid, $2::uuid) group by l.account_id`,
      [UTILITIES, REPAIRS],
    );
    const net = Object.fromEntries(rows.map((r) => [r.account_id, r.net]));
    expect(net[UTILITIES]).toBe("0.00");
    expect(net[REPAIRS]).toBe("51.00");
    const exp = await db.query<{ n: string }>(`select count(*)::text as n from expenses where journal_entry_id = $1::uuid`, [after.journal_entry_id]);
    expect(exp.rows[0].n).toBe("1");
  });

  it("does nothing when the category is the same", async () => {
    const before = (await row()).journal_entry_id;
    await asCy(() => db.query(`select recategorize_bank_transaction($1::uuid, $2::uuid)`, [tx, UTILITIES]));
    expect((await row()).journal_entry_id).toBe(before);
  });

  it("refuses an income account for an expense (nothing changes), and anyone but a board admin", async () => {
    const before = await row();
    await expect(asCy(() => db.query(`select recategorize_bank_transaction($1::uuid, $2::uuid)`, [tx, OTHER_INCOME]))).rejects.toThrow();
    expect(await row()).toEqual(before);
    await expect(asUser(db, f.adaUser, () => db.query(`select recategorize_bank_transaction($1::uuid, $2::uuid)`, [tx, REPAIRS]))).rejects.toThrow(/not authorized/i);
  });

  it("refuses a row that is not posted", async () => {
    await asCy(() => db.query(`select unpost_bank_transaction($1::uuid)`, [tx]));
    await expect(asCy(() => db.query(`select recategorize_bank_transaction($1::uuid, $2::uuid)`, [tx, REPAIRS]))).rejects.toThrow(/isn't posted/i);
  });
});
