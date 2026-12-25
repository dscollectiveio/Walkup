import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

const CASH = "acc00000-0000-0000-0000-000000001000";
const CASH2 = "acc00000-0000-0000-0000-000000001010";
const EQ_OP = "acc00000-0000-0000-0000-000000003000";
const EQ_RES = "acc00000-0000-0000-0000-000000003100";
const UTILITIES = "acc00000-0000-0000-0000-00000000e001";
const OTHER_INCOME = "acc00000-0000-0000-0000-00000000b001";
const OPERATING = "ffff0000-0000-0000-0000-000000000001";
const RESERVE = "ffff0000-0000-0000-0000-000000000002";
const BANK = "bc000000-0000-0000-0000-000000000001";
const BANK2 = "bc000000-0000-0000-0000-000000000002";

type Account = { id: string; suggested: string | null; saved: string | null };
type Status = { cash_account_id: string; starts_on: string; confirmed: boolean; accounts: Account[] };

const PAYOUT = `insert into stripe_payouts (association_id, payment_account_id, stripe_payout_id, amount, status, journal_entry_id)
  values ($1, gen_random_uuid(), 'po_1', 75, 'paid', $2)`;

describe("starting balance and one-step sorting (0115)", () => {
  let db: PGlite;
  let f: Fixture;
  let seq = 0;

  const as = <T>(user: string, sql: string, args: unknown[] = []) => asUser(db, user, async () => (await db.query<T>(sql, args)).rows);
  const status = async (user: string = f.cyUser) =>
    as<Status>(user, `select cash_account_id, starts_on::text, confirmed, accounts from public.starting_balance_status($1)`, [f.damen]);
  const confirm = (amounts: Record<string, string>, user: string = f.cyUser, cash = CASH) =>
    as(user, `select public.confirm_starting_balance($1, $2::jsonb)`, [cash, JSON.stringify(amounts)]);
  const balance = async (account: string, fund?: string) =>
    Number(
      (
        await db.query<{ n: string }>(
          `select coalesce(sum(l.debit - l.credit), 0)::text as n from journal_lines l join journal_entries e on e.id = l.journal_entry_id
            where e.is_posted and l.account_id = $1 and ($2::uuid is null or l.fund_id = $2::uuid)`,
          [account, fund ?? null],
        )
      ).rows[0].n,
    );
  const add = async (on: string, amount: number, o: { bank?: string; acct?: string | null; pending?: boolean; kind?: string; account?: string } = {}) =>
    (
      await db.query<{ id: string }>(
        `insert into bank_transactions (association_id, bank_connection_id, plaid_transaction_id, plaid_account_id, posted_on, amount, description, pending, posting_kind, account_id)
         values ($1, $2, $3, $4, $5, $6, 'x', $7, $8, $9) returning id`,
        [f.damen, o.bank ?? BANK, `t${++seq}`, o.acct === undefined ? "chk" : o.acct, on, amount, o.pending ?? false, o.kind ?? null, o.account ?? null],
      )
    ).rows[0].id;
  const tx = async (id: string) =>
    (
      await db.query<{ posting_kind: string | null; journal_entry_id: string | null; excluded_at: string | null; transfer_match_id: string | null; account_id: string | null; matched_unit_id: string | null }>(
        `select posting_kind, journal_entry_id, excluded_at, transfer_match_id, account_id, matched_unit_id from bank_transactions where id = $1`,
        [id],
      )
    ).rows[0];

  beforeEach(async () => {
    db = await freshDb();
    f = await seed(db);
    // Books with nothing in them, so the cash account holds only what a test puts there.
    await db.exec(`
      insert into accounts (id, association_id, code, name, type, is_cash_account) values
        ('${CASH2}', '${f.damen}', '1010', 'Second Cash', 'asset', true),
        ('${EQ_OP}', '${f.damen}', '3000', 'Operating Fund Balance', 'equity', false),
        ('${EQ_RES}', '${f.damen}', '3100', 'Reserve Fund Balance', 'equity', false);
      insert into accounts (id, association_id, code, name, type, is_exempt_expenditure) values ('${UTILITIES}', '${f.damen}', '5010', 'Utilities', 'expense', true);
      insert into accounts (id, association_id, code, name, type, is_exempt_function_income) values ('${OTHER_INCOME}', '${f.damen}', '4900', 'Other Income', 'income', true);
      update associations set books_start_on = '2026-01-01' where id = '${f.damen}';
      insert into bank_connections (id, association_id, institution_name, plaid_item_id, status, created_by, cash_account_id, fund_id, last_synced_at, history_complete_at) values
        ('${BANK}', '${f.damen}', 'Bank', 'i1', 'active', '${f.cyUser}', '${CASH}', '${OPERATING}', now(), now());
      insert into bank_account_balances (bank_connection_id, plaid_account_id, association_id, name, account_type, current_balance, as_of, source) values
        ('${BANK}', 'chk', '${f.damen}', 'Checking', 'depository', 1000, now(), 'live');
    `);
  });
  afterEach(async () => {
    await db.close();
  });

  const addSavings = () =>
    db.exec(`
      insert into bank_account_balances (bank_connection_id, plaid_account_id, association_id, name, account_type, current_balance, as_of, source)
        values ('${BANK}', 'sav', '${f.damen}', 'Savings', 'depository', 5000, now(), 'live');
      insert into bank_account_funds (bank_connection_id, plaid_account_id, association_id, fund_id) values ('${BANK}', 'sav', '${f.damen}', '${RESERVE}');
    `);

  it("works the balance back from today, and books it so cash matches the bank", async () => {
    const base = await balance(CASH);
    await add("2026-01-01", 200); // on the first day: after the starting balance, not in it
    await add("2026-02-01", -50.25);
    const [s] = await status();
    expect(s).toMatchObject({ starts_on: "2026-01-01", confirmed: false });
    expect(s.accounts[0].suggested).toBe("850.25");
    await confirm({ chk: "850.25" });
    expect((await balance(CASH)) - base).toBe(850.25);
    expect(await balance(EQ_OP, OPERATING)).toBe(-850.25);
    expect((await status())[0]).toMatchObject({ confirmed: true, accounts: [{ saved: "850.25" }] });
    const [month] = await as<{ inflow: string; opening_inflow: string }>(
      f.cyUser,
      `select sum(inflow::numeric)::text as inflow, sum(opening_inflow::numeric)::text as opening_inflow from monthly_cash_activity where month = '2026-01-01'`,
    );
    expect(Number(month.opening_inflow)).toBe(850.25);
  });

  it("asks instead of guessing when anything is missing", async () => {
    await add("2026-01-10", 10);
    const suggested = async () => (await status())[0].accounts[0].suggested;
    expect(await suggested()).toBe("990.00");
    const pending = await add("2026-02-01", -5, { pending: true });
    expect(await suggested()).toBeNull();
    await db.query(`delete from bank_transactions where id = $1`, [pending]);
    const stray = await add("2026-02-01", -5, { acct: "gone" });
    expect(await suggested()).toBeNull();
    await db.query(`delete from bank_transactions where id = $1`, [stray]);
    for (const [change, back] of [
      ["update bank_connections set history_complete_at = null", "update bank_connections set history_complete_at = now()"],
      ["update bank_connections set status = 'error'", "update bank_connections set status = 'active'"],
      ["update bank_connections set last_synced_at = now() - interval '3 days'", "update bank_connections set last_synced_at = now()"],
      ["update bank_transactions set posted_on = '2026-06-01'", "update bank_transactions set posted_on = '2026-01-10'"],
      ["update bank_account_balances set current_balance = null", "update bank_account_balances set current_balance = 1000"],
    ]) {
      await db.exec(change);
      expect(await suggested(), change).toBeNull();
      await db.exec(back);
    }
    expect(await suggested()).toBe("990.00");
  });

  it("puts savings in the reserve fund, and handles an overdrawn account", async () => {
    await addSavings();
    await confirm({ chk: "-20", sav: "5000" });
    expect(await balance(EQ_OP, OPERATING)).toBe(20);
    expect(await balance(EQ_RES, RESERVE)).toBe(-5000);
  });

  it("changing it replaces the old amount and keeps both entries", async () => {
    const base = await balance(CASH);
    await confirm({ chk: "100" });
    await confirm({ chk: "250.50" });
    expect((await balance(CASH)) - base).toBe(250.5);
    await confirm({ chk: "0" });
    expect((await balance(CASH)) - base).toBe(0);
    expect((await status())[0].confirmed).toBe(true);
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from journal_entries where memo like '%Starting balance'`);
    expect(rows[0].n).toBe(4);
  });

  it("goes back to unconfirmed when its entry is reversed on the ledger", async () => {
    const open = async (user = f.cyUser as string) => (await as<{ o: boolean }>(user, `select public.starting_balance_open($1) as o`, [f.damen]))[0].o;
    expect(await open()).toBe(true);
    expect(await open(f.adaUser)).toBe(false);
    await confirm({ chk: "100" });
    expect(await open()).toBe(false);
    await as(f.cyUser, `select public.reverse_journal_entry((select entry_id from starting_balances))`);
    expect((await status())[0].confirmed).toBe(false);
  });

  it("refuses missing or odd amounts, other people, and direct writes", async () => {
    await addSavings();
    for (const bad of [{ chk: "1" }, { chk: "1", sav: "" }, { chk: "1", sav: "1.234" }, { chk: "1", sav: "NaN" }, { chk: "1", nope: "1" }] as Record<string, string>[]) {
      await expect(confirm(bad)).rejects.toThrow(/what each account held/);
    }
    await expect(confirm({ chk: "1", sav: "1" }, f.adaUser)).rejects.toThrow(/board admin/);
    expect(await status(f.adaUser)).toEqual([]);
    await expect(
      as(f.cyUser, `insert into starting_balances (cash_account_id, association_id, starts_on, amounts) values ('${CASH}', '${f.damen}', '2026-01-01', '{}')`),
    ).rejects.toThrow();
    expect(await as(f.adaUser, `select * from starting_balances`)).toEqual([]);
  });

  it("refuses when an opening was already entered another way", async () => {
    const [{ fy }] = await as<{ fy: string }>(f.cyUser, `select id as fy from fiscal_years where '2026-01-01' between starts_on and ends_on`);
    const lines = [
      { account_id: CASH, fund_id: OPERATING, debit: 5 },
      { account_id: EQ_OP, fund_id: OPERATING, credit: 5 },
    ];
    await as(f.cyUser, `select public.post_journal_entry($1, $2, '2026-01-01', 'Opening', 'manual', $3::jsonb)`, [f.damen, fy, JSON.stringify(lines)]);
    await expect(confirm({ chk: "100" })).rejects.toThrow(/already have an opening/);
  });

  it("won't post a transaction from before the starting balance", async () => {
    const early = await add("2025-12-30", -10, { kind: "expense", account: UTILITIES });
    await confirm({ chk: "100" });
    await expect(as(f.cyUser, `select public.post_bank_transaction($1)`, [early])).rejects.toThrow(/before your books begin/);
  });

  describe("moves between own accounts", () => {
    beforeEach(() =>
      db.exec(`insert into bank_connections (id, association_id, institution_name, plaid_item_id, status, created_by, cash_account_id, fund_id)
        values ('${BANK2}', '${f.damen}', 'Second', 'i2', 'active', '${f.cyUser}', '${CASH2}', '${RESERVE}')`),
    );
    const pair = (out: string, into: string, user: string = f.cyUser) => as(user, `select public.post_transfer_pair($1, $2)`, [out, into]);

    it("records both halves once, and undoing frees the other half", async () => {
      const base = await balance(CASH);
      const out = await add("2026-03-01", -300);
      const into = await add("2026-03-03", 300, { bank: BANK2, acct: "s2" });
      await pair(out, into);
      expect((await balance(CASH)) - base).toBe(-300);
      expect(await balance(CASH2)).toBe(300);
      expect(await tx(into)).toMatchObject({ posting_kind: "excluded", transfer_match_id: out, journal_entry_id: null });
      // The other half can't be posted on its own, which would count the money twice.
      await expect(as(f.cyUser, `update bank_transactions set posting_kind = 'income', account_id = '${OTHER_INCOME}' where id = $1`, [into])).rejects.toThrow(/other half/);
      await expect(as(f.cyUser, `update bank_transactions set transfer_match_id = null, posting_kind = null where id = $1`, [into])).rejects.toThrow(/Walkup only/);
      await as(f.cyUser, `select public.unpost_bank_transaction($1)`, [out]);
      expect(await balance(CASH2)).toBe(0);
      expect(await tx(into)).toMatchObject({ posting_kind: null, transfer_match_id: null, excluded_at: null });
    });

    it("keeps a move inside one cash account out of the books", async () => {
      const base = await balance(CASH);
      const out = await add("2026-03-01", -40);
      const into = await add("2026-03-01", 40);
      await pair(out, into);
      expect(await balance(CASH)).toBe(base);
      expect(await tx(out)).toMatchObject({ posting_kind: "excluded", journal_entry_id: null });
    });

    it("refuses halves that don't match, are far apart, already posted, or asked by an owner", async () => {
      const out = await add("2026-03-01", -300);
      const wrong = await add("2026-03-01", 299, { bank: BANK2, acct: "s2" });
      const late = await add("2026-03-20", 300, { bank: BANK2, acct: "s2" });
      const good = await add("2026-03-02", 300, { bank: BANK2, acct: "s2" });
      await expect(pair(out, wrong)).rejects.toThrow(/two halves/);
      await expect(pair(out, late)).rejects.toThrow(/two halves/);
      await expect(pair(good, out)).rejects.toThrow(/two halves/);
      await expect(pair(out, good, f.adaUser)).rejects.toThrow(/not authorized/);
      await pair(out, good);
      await expect(pair(out, good)).rejects.toThrow(/has changed/);
    });
  });

  describe("change a posted transaction", () => {
    const change = (id: string, kind: string, account: string | null, unit: string | null, user: string = f.cyUser) =>
      as(user, `select public.change_posted_transaction($1, $2, $3, $4)`, [id, kind, account, unit]);
    const post = (id: string) => as(f.cyUser, `select public.post_bank_transaction($1)`, [id]);

    it("moves income to dues for a unit and back, leaving cash unchanged", async () => {
      const id = await add("2026-03-01", 75, { kind: "income", account: OTHER_INCOME });
      await post(id);
      const cash = await balance(CASH);
      const [{ unit }] = await as<{ unit: string }>(f.cyUser, `select id as unit from units where association_id = $1 order by label limit 1`, [f.damen]);
      await change(id, "dues", null, unit);
      expect(await tx(id)).toMatchObject({ posting_kind: "dues", matched_unit_id: unit, account_id: null });
      expect(await balance(OTHER_INCOME)).toBe(0);
      await change(id, "income", OTHER_INCOME, null);
      expect(await balance(OTHER_INCOME)).toBe(-75);
      expect(await balance(CASH)).toBe(cash);
      expect((await db.query(`select 1 from payments where journal_entry_id = $1`, [(await tx(id)).journal_entry_id])).rows).toEqual([]);
    });

    it("turns an expense into a transfer", async () => {
      const id = await add("2026-03-01", -60, { kind: "expense", account: UTILITIES });
      await post(id);
      await change(id, "transfer", CASH2, null);
      expect(await balance(UTILITIES)).toBe(0);
      expect(await balance(CASH2)).toBe(60);
      expect((await db.query(`select 1 from expenses where journal_entry_id = $1`, [(await tx(id)).journal_entry_id])).rows).toEqual([]);
    });

    it("changes nothing when the new choice is wrong, and refuses anyone but a board admin", async () => {
      const id = await add("2026-03-01", 75, { kind: "income", account: OTHER_INCOME });
      await post(id);
      const before = await tx(id);
      await expect(change(id, "expense", UTILITIES, null)).rejects.toThrow(/coming in/);
      await expect(change(id, "transfer", CASH, null)).rejects.toThrow(/same account/);
      await expect(change(id, "dues", null, null)).rejects.toThrow(/choose the unit/);
      await expect(change(id, "income", "acc00000-0000-0000-0000-00000000dead", null)).rejects.toThrow(/not available/);
      await expect(change(id, "income", OTHER_INCOME, null, f.adaUser)).rejects.toThrow(/not authorized/);
      expect(await tx(id)).toEqual(before);
      await change(id, "income", OTHER_INCOME, null);
      expect(await tx(id)).toEqual(before);
    });

    it("leaves an online payout alone", async () => {
      const id = await add("2026-03-01", 75, { kind: "income", account: OTHER_INCOME });
      await post(id);
      await db.exec(`set session_replication_role = replica`);
      await db.query(PAYOUT, [f.damen, (await tx(id)).journal_entry_id]);
      await db.exec(`set session_replication_role = origin`);
      await expect(change(id, "income", OTHER_INCOME, null)).rejects.toThrow(/online payments/);
    });
  });
});
