import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

const OPERATING = "ffff0000-0000-0000-0000-000000000001";

describe("automatic dues charging (0101)", () => {
  let db: PGlite;
  let f: Fixture;

  const plan = (unit: string, startsOn = "2026-01-01", frequency = "monthly", amount = 300) =>
    db.query(
      `insert into assessment_schedules
         (association_id, unit_id, name, frequency, fund_id, allocation_method, starts_on, is_special, total_amount, annual_amount)
       values ($1::uuid, $2::uuid, 'Unit dues', $3, $4::uuid, 'fixed_per_unit', $5::date, false, $6, $6)`,
      [f.damen, unit, frequency, OPERATING, startsOn, amount],
    );
  const run = (today: string) =>
    db.query<{ association_id: string; charged: number; skipped: number }>(`select * from dues_run_auto_charge($1::date)`, [today]);
  const turnOn = (today: string) =>
    asUser(db, f.cyUser, () => db.query(`select dues_set_auto_charge($1::uuid, true, $2::date)`, [f.damen, today]));
  const charges = async () =>
    (await db.query<{ period_start: string; due_on: string; amount: string }>(`select period_start::text, due_on::text, amount::text from assessment_charges where schedule_id is not null order by period_start`)).rows;

  beforeEach(async () => {
    db = await freshDb();
    f = await seed(db);
  });
  afterEach(async () => {
    await db.close();
  });

  it("does nothing until a board admin switches it on", async () => {
    await plan(f.unit1);
    expect((await run("2026-03-05")).rows).toHaveLength(0);
    expect(await charges()).toHaveLength(0);
  });

  it("only a board admin can switch it on", async () => {
    await expect(asUser(db, f.adaUser, () => db.query(`select dues_set_auto_charge($1::uuid, true, '2026-03-01'::date)`, [f.damen]))).rejects.toThrow(/board admin/i);
  });

  it("charges installments due from the turn-on day, not earlier ones, and only once the due day arrives", async () => {
    await plan(f.unit1);
    await turnOn("2026-03-01");
    // Due day is the 1st by default. March 1 is due today; Jan and Feb are left for a person.
    const first = await run("2026-03-01");
    expect(first.rows[0].charged).toBe(1);
    expect(await charges()).toEqual([{ period_start: "2026-03-01", due_on: "2026-03-01", amount: "300.00" }]);

    // Running again the same day, or any day before April 1, charges nothing new.
    expect((await run("2026-03-01")).rows).toHaveLength(0);
    expect((await run("2026-03-31")).rows).toHaveLength(0);
    expect((await run("2026-04-01")).rows[0].charged).toBe(1);
    expect(await charges()).toHaveLength(2);
  });

  it("honors a later due day", async () => {
    await plan(f.unit1);
    await db.query(`update associations set dues_due_day = 15 where id = $1::uuid`, [f.damen]);
    await turnOn("2026-03-01");
    expect((await run("2026-03-14")).rows).toHaveLength(0);
    expect((await run("2026-03-15")).rows[0].charged).toBe(1);
    expect((await charges())[0].due_on).toBe("2026-03-15");
  });

  it("posts a balanced entry on the receivable and income accounts", async () => {
    await plan(f.unit1);
    await turnOn("2026-03-01");
    await run("2026-03-01");
    const { rows } = await db.query<{ code: string; debit: string; credit: string }>(
      `select a.code, l.debit::text, l.credit::text from journal_lines l join accounts a on a.id = l.account_id join journal_entries e on e.id = l.journal_entry_id join dues_auto_charge_log g on g.entry_id = e.id order by a.code`,
    );
    expect(rows).toEqual([
      { code: "1200", debit: "300.00", credit: "0.00" },
      { code: "4000", debit: "0.00", credit: "300.00" },
    ]);
  });

  it("undo works the same day, reverses the entry, and the job never re-charges it", async () => {
    await plan(f.unit1);
    await turnOn("2026-03-01");
    await run("2026-03-01");
    const { rows: log } = await db.query<{ id: string }>(`select id from dues_auto_charge_log`);
    await asUser(db, f.cyUser, () => db.query(`select dues_undo_auto_charge($1::uuid, '2026-03-01'::date)`, [log[0].id]));
    expect(await charges()).toHaveLength(0);
    const net = await db.query<{ n: string }>(`select coalesce(sum(debit - credit), 0)::text as n from journal_lines l join journal_entries e on e.id = l.journal_entry_id where e.id in (select entry_id from dues_auto_charge_log) or e.reverses_entry_id in (select entry_id from dues_auto_charge_log)`);
    expect(net.rows[0].n).toBe("0.00");
    expect((await run("2026-03-02")).rows).toHaveLength(0);
    expect(await charges()).toHaveLength(0);
  });

  describe("undo on a later day", () => {
    let logId: string;
    let chargeId: string;
    const undo = (who: string = f.cyUser) => asUser(db, who, () => db.query(`select dues_undo_auto_charge($1::uuid, '2026-05-20'::date)`, [logId]));
    beforeEach(async () => {
      await plan(f.unit1);
      await turnOn("2026-03-01");
      await run("2026-03-01");
      const { rows } = await db.query<{ id: string; charge_id: string }>(`select id, charge_id from dues_auto_charge_log`);
      logId = rows[0].id;
      chargeId = rows[0].charge_id;
    });

    it("works while nothing depends on the charge, and is reversed in its own month", async () => {
      await undo();
      expect(await charges()).toHaveLength(0);
      const { rows } = await db.query<{ day: string; n: string }>(
        `select e.entry_date::text as day, sum(l.debit)::text as n from journal_entries e join journal_lines l on l.journal_entry_id = e.id
          where e.source = 'reversal' group by 1`,
      );
      expect(rows).toEqual([{ day: "2026-03-01", n: "300.00" }]);
      await expect(undo()).rejects.toThrow(/already undone/i);
    });

    it("is refused once a payment has been applied", async () => {
      await asUser(db, f.cyUser, () =>
        db.query(
          `select record_payment($1::uuid, $2::uuid, 'f1500000-0000-0000-0000-000000000001', '2026-03-05', 100, $3::uuid,
             'acc00000-0000-0000-0000-000000001000', 'acc00000-0000-0000-0000-000000001200', 'check', null,
             jsonb_build_array(jsonb_build_object('charge_id', $4::text, 'amount', 100)))`,
          [f.damen, f.unit1, OPERATING, chargeId],
        ),
      );
      await expect(undo()).rejects.toThrow(/payment has already been applied/i);
    });

    it("is refused for a waived charge, one with a late fee, and by an owner", async () => {
      await expect(undo(f.adaUser)).rejects.toThrow(/only a board member/i);
      await db.query(`update assessment_charges set waived_at = now() where id = $1::uuid`, [chargeId]);
      await expect(undo()).rejects.toThrow(/waived/i);
      await db.query(`update assessment_charges set waived_at = null where id = $1::uuid`, [chargeId]);
      await db.query(
        `insert into assessment_charges (association_id, unit_id, charge_type, period_start, due_on, amount) values ($1::uuid, $2::uuid, 'late_fee', '2026-03-01', '2026-03-20', 25)`,
        [f.damen, f.unit1],
      );
      await expect(undo()).rejects.toThrow(/late fee/i);
      expect(await charges()).toHaveLength(1);
    });
  });

  it("skips an installment in a closed or missing fiscal year instead of failing the run", async () => {
    await plan(f.unit1, "2027-01-01");
    await turnOn("2027-01-01");
    // No 2027 fiscal year exists in the fixture.
    const res = await run("2027-01-01");
    expect(res.rows[0]).toMatchObject({ charged: 0, skipped: 1 });
  });

  it("is callable by the service role only", async () => {
    await expect(asUser(db, f.cyUser, () => run("2026-03-01"))).rejects.toThrow(/permission denied/i);
  });
});
