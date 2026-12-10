import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

describe("monthly statement emails (0103)", () => {
  let db: PGlite;
  let f: Fixture;

  const asCy = <T>(fn: () => Promise<T>) => asUser(db, f.cyUser, fn);
  const turnOn = (today = "2026-04-15") => asCy(() => db.query(`select dues_set_auto_statements($1::uuid, true, $2::date)`, [f.damen, today]));
  const run = (today: string) =>
    asService(db, () => db.query<{ association_id: string; batch_id: string; queued: number }>(`select * from email_run_statement_rule($1::date)`, [today]));
  const outbox = async () =>
    (await db.query<{ kind: string; status: string; facts: { units: { from: string; to: string }[] } }>(
      `select o.kind, o.status, o.facts from email_outbox o join email_batches b on b.id = o.batch_id where b.source = 'rule' and b.statement_rule_id is not null`,
    )).rows;

  beforeEach(async () => {
    db = await freshDb();
    f = await seed(db);
    await db.exec(`update associations set board_contact_email = 'board@example.test', board_contact_name = 'Cy Ferreira' where id = '${f.damen}'`);
    await asCy(() => db.query(`select email_set_sending($1::uuid, true)`, [f.damen]));
  });
  afterEach(async () => {
    await db.close();
  });

  it("will not switch on while email sending is off, and only for a board admin", async () => {
    await asCy(() => db.query(`select email_set_sending($1::uuid, false)`, [f.damen]));
    await expect(turnOn()).rejects.toThrow(/email sending/i);
    await asCy(() => db.query(`select email_set_sending($1::uuid, true)`, [f.damen]));
    await expect(asUser(db, f.adaUser, () => db.query(`select dues_set_auto_statements($1::uuid, true, '2026-04-15'::date)`, [f.damen]))).rejects.toThrow(/board admin/i);
  });

  it("sends nothing the day it is switched on; the first statements go on the next 1st, for the month before", async () => {
    await turnOn("2026-04-15");
    expect((await run("2026-04-15")).rows).toHaveLength(0);
    expect((await run("2026-04-30")).rows).toHaveLength(0);
    const may = await run("2026-05-01");
    expect(may.rows[0].queued).toBeGreaterThan(0);
    const rows = await outbox();
    expect(rows.length).toBe(may.rows[0].queued);
    expect(rows.every((r) => r.kind === "statement" && r.status === "queued")).toBe(true);
    expect(rows[0].facts.units[0]).toMatchObject({ from: "2026-04-01", to: "2026-04-30" });
  });

  it("sends once a month: a second run, or a later day, queues nothing more until the next month", async () => {
    await turnOn("2026-04-15");
    await run("2026-05-01");
    const before = (await outbox()).length;
    expect((await run("2026-05-01")).rows).toHaveLength(0);
    expect((await run("2026-05-20")).rows).toHaveLength(0);
    expect((await outbox()).length).toBe(before);
    // The weekly one-email-per-person limit counts real time, so age May's rows before June's run.
    await db.query(`update email_outbox set created_at = now() - interval '40 days', queued_at = now() - interval '40 days'`);
    expect((await run("2026-06-01")).rows[0].queued).toBeGreaterThan(0);
  });

  it("catches up a missed 1st the next day the job runs, for the same month", async () => {
    await turnOn("2026-04-15");
    const late = await run("2026-05-03");
    expect(late.rows[0].queued).toBeGreaterThan(0);
    expect((await outbox())[0].facts.units[0]).toMatchObject({ from: "2026-04-01", to: "2026-04-30" });
  });

  it("does not run while paused, switched off, or sending is off", async () => {
    await turnOn("2026-04-15");
    await db.query(`update statement_rules set paused_at = now()`);
    expect((await run("2026-05-01")).rows).toHaveLength(0);
    await db.query(`update statement_rules set paused_at = null`);
    await asCy(() => db.query(`select email_set_sending($1::uuid, false)`, [f.damen]));
    expect((await run("2026-05-01")).rows).toHaveLength(0);
  });

  it("switches itself off when email sending is turned off", async () => {
    await turnOn("2026-04-15");
    await asCy(() => db.query(`select email_set_sending($1::uuid, false)`, [f.damen]));
    const { rows } = await db.query<{ enabled: boolean }>(`select enabled from statement_rules`);
    expect(rows[0].enabled).toBe(false);
  });

  it("never runs for a signed-in user, only the service role", async () => {
    await turnOn("2026-04-15");
    await expect(asCy(() => db.query(`select * from email_run_statement_rule('2026-05-01'::date)`))).rejects.toThrow();
  });

  it("hands the job the statement figures for a unit, service role only", async () => {
    const data = await asService(db, () => db.query<{ d: { unit_label: string; lines: unknown[]; position: { owed: string } } }>(`select email_statement_pdf_data($1::uuid, '2026-01-01'::date, '2026-04-30'::date) as d`, [f.unit1]));
    expect(data.rows[0].d.unit_label).toBe("Unit 1");
    expect(Array.isArray(data.rows[0].d.lines)).toBe(true);
    expect(data.rows[0].d.position.owed).toBeDefined();
    await expect(asCy(() => db.query(`select email_statement_pdf_data($1::uuid, '2026-01-01'::date, '2026-04-30'::date)`, [f.unit1]))).rejects.toThrow();
  });
});
