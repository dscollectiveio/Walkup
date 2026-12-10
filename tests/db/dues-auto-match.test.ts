import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

const CASH = "acc00000-0000-0000-0000-000000001000";
const OPERATING = "ffff0000-0000-0000-0000-000000000001";

describe("automatic deposit matching (0102)", () => {
  let db: PGlite;
  let f: Fixture;
  let connectionId: string;
  let seq = 0;

  const tx = async (amount: number, description: string, postedOn = "2026-04-10", extra: { unit?: string } = {}) => {
    seq += 1;
    const { rows } = await db.query<{ id: string }>(
      `insert into public.bank_transactions
         (association_id, bank_connection_id, plaid_transaction_id, posted_on, amount, description, posting_kind, matched_unit_id)
       values ($1::uuid, $2::uuid, $3, $4::date, $5, $6, $7, $8::uuid) returning id`,
      [f.damen, connectionId, `plaid-am-${seq}`, postedOn, amount, description, extra.unit ? "dues" : null, extra.unit ?? null],
    );
    return rows[0].id;
  };
  // Two earlier, human matches to the unit (the history tally counts categorized rows).
  const learnPayer = async (payer: string, unit = f.unit1) => {
    await tx(500, payer, "2026-02-03", { unit });
    await tx(500, payer, "2026-03-03", { unit });
  };
  const turnOn = () => asUser(db, f.cyUser, () => db.query(`select dues_set_auto_match($1::uuid, true, '2026-04-01'::date)`, [f.damen]));
  const run = () => db.query<{ association_id: string; matched: number }>(`select * from dues_run_auto_match('2026-04-10'::date)`);
  const openCharge = (amount = 500) =>
    db.query(
      `insert into assessment_charges (association_id, unit_id, charge_type, period_start, due_on, amount)
       values ($1::uuid, $2::uuid, 'assessment', '2026-04-01', '2026-04-01', $3)`,
      [f.damen, f.unit1, amount],
    );
  const kind = async (id: string) =>
    (await db.query<{ posting_kind: string | null; journal_entry_id: string | null; matched_unit_id: string | null }>(
      `select posting_kind, journal_entry_id, matched_unit_id from bank_transactions where id = $1::uuid`,
      [id],
    )).rows[0];

  beforeEach(async () => {
    db = await freshDb();
    f = await seed(db);
    connectionId = await asUser(db, f.cyUser, async () => {
      const { rows } = await db.query<{ store_bank_connection: string }>(
        `select public.store_bank_connection($1::uuid, 'BMO Harris', 'item-1', 'tok')`,
        [f.damen],
      );
      await db.query(`update public.bank_connections set cash_account_id = $2::uuid, fund_id = $3::uuid where id = $1::uuid`, [
        rows[0].store_bank_connection,
        CASH,
        OPERATING,
      ]);
      return rows[0].store_bank_connection;
    });
  });
  afterEach(async () => {
    await db.close();
  });

  it("does nothing until a board admin switches it on", async () => {
    await learnPayer("ZELLE FROM ADA LOVELACE");
    await openCharge();
    const d = await tx(500, "ZELLE FROM ADA LOVELACE");
    expect((await run()).rows).toHaveLength(0);
    expect((await kind(d)).posting_kind).toBeNull();
  });

  it("only a board admin can switch it on", async () => {
    await expect(asUser(db, f.adaUser, () => db.query(`select dues_set_auto_match($1::uuid, true, '2026-04-01'::date)`, [f.damen]))).rejects.toThrow(/board admin/i);
  });

  it("applies a deposit from a payer matched twice to the same unit, with a balanced payment and a log row", async () => {
    await learnPayer("ZELLE FROM ADA LOVELACE 123");
    await openCharge();
    await turnOn();
    const d = await tx(500, "ZELLE FROM ADA LOVELACE 456");
    const res = await run();
    expect(res.rows[0].matched).toBe(1);
    expect(await kind(d)).toMatchObject({ posting_kind: "dues", matched_unit_id: f.unit1 });
    expect((await kind(d)).journal_entry_id).not.toBeNull();
    const alloc = await db.query<{ n: string }>(`select coalesce(sum(a.amount),0)::text as n from payment_allocations a join payments p on p.id = a.payment_id where p.journal_entry_id = (select journal_entry_id from bank_transactions where id = $1::uuid)`, [d]);
    expect(alloc.rows[0].n).toBe("500.00");
    const log = await db.query<{ unit_id: string }>(`select unit_id from dues_auto_match_log where bank_transaction_id = $1::uuid`, [d]);
    expect(log.rows[0].unit_id).toBe(f.unit1);
    // Running again matches nothing new.
    expect((await run()).rows).toHaveLength(0);
  });

  it("leaves a first-time payer, and a payer matched only once, in Needs you", async () => {
    await openCharge();
    await turnOn();
    await tx(500, "ZELLE FROM NEW PERSON", "2026-03-03", { unit: f.unit1 });
    const once = await tx(500, "ZELLE FROM NEW PERSON");
    const never = await tx(500, "CHECK DEPOSIT STRANGER");
    expect((await run()).rows).toHaveLength(0);
    expect((await kind(once)).posting_kind).toBeNull();
    expect((await kind(never)).posting_kind).toBeNull();
  });

  it("leaves a payer whose history names two units, or other filings, alone", async () => {
    await openCharge();
    await turnOn();
    await tx(500, "ZELLE FROM SPLIT PAYER", "2026-02-03", { unit: f.unit1 });
    await tx(500, "ZELLE FROM SPLIT PAYER", "2026-03-03", { unit: f.unit1 });
    await tx(500, "ZELLE FROM SPLIT PAYER", "2026-03-04", { unit: f.unit2 });
    const d = await tx(500, "ZELLE FROM SPLIT PAYER");
    expect((await run()).rows).toHaveLength(0);
    expect((await kind(d)).posting_kind).toBeNull();
  });

  it("leaves a deposit larger than the unit's open charges for a person", async () => {
    await learnPayer("ZELLE FROM ADA LOVELACE");
    await openCharge();
    await turnOn();
    const d = await tx(99999, "ZELLE FROM ADA LOVELACE");
    expect((await run()).rows).toHaveLength(0);
    expect((await kind(d)).posting_kind).toBeNull();
  });

  it("skips deposits dated before it was turned on, and payers marked Not dues", async () => {
    await learnPayer("ZELLE FROM ADA LOVELACE");
    await openCharge();
    await turnOn();
    const early = await tx(500, "ZELLE FROM ADA LOVELACE", "2026-03-20");
    await db.query(`insert into dues_deposit_ignores (association_id, pattern) values ($1::uuid, 'ada lovelace')`, [f.damen]);
    const ignored = await tx(500, "ZELLE FROM ADA LOVELACE");
    expect((await run()).rows).toHaveLength(0);
    expect((await kind(early)).posting_kind).toBeNull();
    expect((await kind(ignored)).posting_kind).toBeNull();
  });

  it("undo reverses the posting, returns the deposit to Needs you, and the job never re-matches it", async () => {
    await learnPayer("ZELLE FROM ADA LOVELACE");
    await openCharge();
    await turnOn();
    const d = await tx(500, "ZELLE FROM ADA LOVELACE");
    await run();
    const { rows: log } = await db.query<{ id: string }>(`select id from dues_auto_match_log where bank_transaction_id = $1::uuid`, [d]);
    await asUser(db, f.cyUser, () => db.query(`select dues_undo_auto_match($1::uuid)`, [log[0].id]));
    expect(await kind(d)).toMatchObject({ posting_kind: null, journal_entry_id: null, matched_unit_id: null });
    const paid = await db.query<{ n: string }>(`select count(*)::text as n from payments where reference = (select plaid_transaction_id from bank_transactions where id = $1::uuid)`, [d]);
    expect(paid.rows[0].n).toBe("0");
    expect((await run()).rows).toHaveLength(0);
    expect((await kind(d)).posting_kind).toBeNull();
  });

  it("is callable by the service role only", async () => {
    await expect(asUser(db, f.cyUser, () => run())).rejects.toThrow(/permission denied/i);
  });
});
