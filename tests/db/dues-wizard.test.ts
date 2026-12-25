import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

describe("dues wizard (0116)", () => {
  let db: PGlite;
  let f: Fixture;
  let units: string[];
  let month: string;
  type Plan = { unit_id: string; frequency: string; amount: string; starts_on: string };
  type Row = { id: string; unit_id: string; frequency: string; total: string; annual: string; starts: string };

  beforeEach(async () => {
    db = await freshDb();
    f = await seed(db);
    await db.exec(`set session_replication_role = replica`);
    await db.query(`delete from public.assessment_charges`);
    await db.query(`delete from public.assessment_schedules`);
    await db.exec(`set session_replication_role = origin`);
    units = (await db.query<{ id: string }>(`select id from public.units where association_id = $1 order by sort_order, id`, [f.damen])).rows.map((r) => r.id);
    month = (await db.query<{ d: string }>(`select date_trunc('month', current_date)::date::text d`)).rows[0].d;
  });
  afterEach(async () => {
    await db.close();
  });

  const save = async (plans: Partial<Plan>[], user: string = f.cyUser) =>
    (await asUser(db, user, () => db.query<{ n: number }>(`select public.set_unit_dues($1, $2::jsonb) n`, [f.damen, JSON.stringify(plans)]))).rows[0].n;
  const plan = (unit_id: string, amount: string, o: Partial<Plan> = {}) => ({ unit_id, amount, frequency: "monthly", starts_on: month, ...o });
  const rows = async () =>
    (
      await db.query<Row>(
        `select id, unit_id, frequency, total_amount::text total, annual_amount::text annual, starts_on::text starts from public.assessment_schedules where unit_id is not null order by created_at, id`,
      )
    ).rows;

  it("gives every unit its own plan and charges nobody", async () => {
    expect(await save(units.map((u) => plan(u, "250.00")))).toBe(units.length);
    const saved = await rows();
    expect(saved).toHaveLength(units.length);
    expect(saved.every((r) => r.total === "250.00" && r.annual === "3000.00" && r.starts === month)).toBe(true);
    expect((await db.query(`select 1 from public.assessment_charges`)).rows).toHaveLength(0);
  });

  it("saving again changes nothing, and never adds a second plan", async () => {
    await save([plan(units[0], "416.67")]);
    await db.query(`update public.assessment_schedules set annual_amount = 5000`);
    expect(await save([plan(units[0], "416.67")])).toBe(0);
    expect(await rows()).toMatchObject([{ annual: "5000.00" }]);
    expect(await save([plan(units[0], "300.00")])).toBe(1);
    expect(await rows()).toMatchObject([{ total: "300.00", annual: "3600.00", starts: month }]);
  });

  it("saves all the units or none", async () => {
    await expect(save([plan(units[0], "250.00"), plan(units[1], "0")])).rejects.toMatchObject({ hint: "amount_bad" });
    expect(await rows()).toHaveLength(0);
  });

  it("refuses bad amounts, schedules, starts and empty lists", async () => {
    for (const amount of ["-5", "1.234", "abc", ""]) await expect(save([plan(units[0], amount)])).rejects.toMatchObject({ hint: "amount_bad" });
    await expect(save([plan(units[0], "10", { frequency: "one_time" })])).rejects.toMatchObject({ hint: "amount_bad" });
    await expect(save([plan(units[0], "10", { starts_on: "2001-01-01" })])).rejects.toMatchObject({ hint: "start_bad" });
    await expect(save([plan(units[0], "10", { starts_on: month.slice(0, 8) + "02" })])).rejects.toMatchObject({ hint: "start_bad" });
    await expect(save([])).rejects.toMatchObject({ hint: "no_amounts" });
  });

  it("refuses when one schedule already charges the whole building", async () => {
    await db.query(
      `insert into public.assessment_schedules (association_id, name, frequency, fund_id, allocation_method, starts_on, total_amount)
       select $1, 'All', 'monthly', id, 'fixed_per_unit', $2, 100 from public.funds where association_id = $1 and kind = 'operating'`,
      [f.damen, month],
    );
    await expect(save([plan(units[0], "250.00")])).rejects.toMatchObject({ hint: "building_schedule" });
  });

  it("is for this building's board admin and its own units only", async () => {
    await expect(save([plan(units[0], "250.00")], f.adaUser)).rejects.toMatchObject({ code: "42501" });
    const other = (await db.query<{ id: string }>(`select id from public.units where association_id <> $1 limit 1`, [f.damen])).rows[0];
    await expect(save([plan(other.id, "250.00")])).rejects.toMatchObject({ code: "42501" });
    const anon = await db.query<{ ok: boolean }>(`select has_function_privilege('anon', 'public.set_unit_dues(uuid, jsonb)', 'execute') ok`);
    expect(anon.rows[0].ok).toBe(false);
  });
});
