import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

const AR = "acc00000-0000-0000-0000-000000001200";
const INCOME = "acc00000-0000-0000-0000-000000004000";
const CASH = "acc00000-0000-0000-0000-000000001000";
const OPERATING = "ffff0000-0000-0000-0000-000000000001";

describe("dues, the rest of area 4 (0117)", () => {
  let db: PGlite;
  let f: Fixture;
  const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const code = async (p: Promise<unknown>) => p.then(() => ({ code: "ok" }), (e: { code: string; hint?: string }) => ({ code: e.code, hint: e.hint }));

  beforeEach(async () => {
    db = await freshDb();
    f = await seed(db);
  });
  afterEach(async () => {
    await db.close();
  });

  describe("what each unit already owed (2.042)", () => {
    const save = (rows: [string, string][], asOf = "2025-12-31", user: string = f.cyUser) =>
      asUser(db, user, async () =>
        (await q<{ n: number }>(`select public.set_unit_balances($1::uuid, $2::date, $3::jsonb) as n`, [f.damen, asOf, JSON.stringify(rows.map(([unit_id, amount]) => ({ unit_id, amount })))]))[0].n);
    const read = () => asUser(db, f.cyUser, () => q(`select unit_id, amount::text, as_of::text, locked from public.unit_starting_balances($1::uuid) order by unit_id`, [f.damen]));
    const books = () => q<{ code: string; net: string }>(
      `select a.code, sum(l.debit - l.credit)::text as net from public.journal_lines l join public.accounts a on a.id = l.account_id
        join public.journal_entries e on e.id = l.journal_entry_id and e.is_posted
        where l.journal_entry_id <> '3e000000-0000-0000-0000-000000000001' group by a.code having sum(l.debit - l.credit) <> 0 order by a.code`);

    it("posts money owed as a charge and a credit as an unused payment, both balanced", async () => {
      expect(await save([[f.unit1, "120.50"], [f.unit3, "-80"]])).toBe(2);
      expect(await books()).toEqual([
        { code: "1200", net: "40.50" },
        { code: "3000", net: "80.00" },
        { code: "4000", net: "-120.50" },
      ]);
      expect(await q(`select charge_type, due_on::text, amount::text from public.assessment_charges where unit_id = $1::uuid and charge_type = 'other'`, [f.unit1])).toEqual([
        { charge_type: "other", due_on: "2025-12-31", amount: "120.50" },
      ]);
      expect(await q(`select amount_unapplied::text from public.payment_unapplied where unit_id = $1::uuid`, [f.unit3])).toEqual([{ amount_unapplied: "80.00" }]);
      expect(await read()).toEqual([
        { unit_id: f.unit1, amount: "120.50", as_of: "2025-12-31", locked: false },
        { unit_id: f.unit3, amount: "-80.00", as_of: "2025-12-31", locked: false },
      ]);
    });

    it("saving the same thing again changes nothing; a correction replaces it and zero clears it", async () => {
      await save([[f.unit1, "120"], [f.unit3, "-80"]]);
      const before = (await q(`select id from public.journal_entries`)).length;
      expect(await save([[f.unit1, "120.00"], [f.unit3, "-80"]])).toBe(0);
      expect(await q(`select id from public.journal_entries`)).toHaveLength(before);
      expect(await save([[f.unit1, "-15"], [f.unit3, "0"]])).toBe(2);
      expect(await books()).toEqual([
        { code: "1200", net: "-15.00" },
        { code: "3000", net: "15.00" },
      ]);
      expect(await read()).toEqual([{ unit_id: f.unit1, amount: "-15.00", as_of: "2025-12-31", locked: false }]);
    });

    it("a balance someone has paid toward can't be changed, and nothing else in that save goes through", async () => {
      await save([[f.unit1, "120"]]);
      const [c] = await q<{ id: string }>(`select id from public.assessment_charges where unit_id = $1::uuid and charge_type = 'other'`, [f.unit1]);
      await asUser(db, f.cyUser, () =>
        q(`select public.record_payment($1::uuid, $2::uuid, 'f1500000-0000-0000-0000-000000000001', '2026-02-01', 20, $3::uuid, $4::uuid, $5::uuid, 'check', null,
             jsonb_build_array(jsonb_build_object('charge_id', $6::text, 'amount', 20)))`, [f.damen, f.unit1, OPERATING, CASH, AR, c.id]));
      expect(await code(save([[f.unit3, "10"], [f.unit1, "150"]]))).toEqual({ code: "22023", hint: "in_use" });
      expect(await read()).toEqual([{ unit_id: f.unit1, amount: "120.00", as_of: "2025-12-31", locked: true }]);
      // Left as it is, it doesn't stand in the way of the others.
      expect(await save([[f.unit3, "10"], [f.unit1, "120"]])).toBe(1);
    });

    it("counts a balance that came from an import as the same balance", async () => {
      await asUser(db, f.cyUser, () =>
        q(`select public.record_assessment_charge($1::uuid, 'f1500000-0000-0000-0000-000000000001', $2::uuid, 'other', '2026-01-01', '2026-01-01', 60, $3::uuid, $4::uuid, $5::uuid, null, 'Balance carried forward')`,
          [f.damen, f.unit3, OPERATING, AR, INCOME]));
      expect(await save([[f.unit3, "60"]], "2026-01-01")).toBe(0);
    });

    it("refuses a date after dues Walkup already charged, a future date, bad amounts, repeats and other buildings", async () => {
      expect(await code(save([[f.unit1, "10"]], "2026-01-01"))).toEqual({ code: "22023", hint: "after_dues" });
      expect(await code(save([[f.unit1, "10"]], "2999-01-01"))).toEqual({ code: "22023", hint: "date_bad" });
      expect(await code(save([[f.unit1, "1e3"]]))).toEqual({ code: "22023", hint: "amount_bad" });
      expect(await code(save([[f.unit1, "1"], [f.unit1, "2"]]))).toEqual({ code: "22023", hint: "no_amounts" });
      expect((await code(save([[f.hoyneUnit, "1"]]))).code).toBe("42501");
      expect(await read()).toEqual([]);
    });

    it("is for the books duty only, and an owner reads nothing", async () => {
      expect((await code(save([[f.unit1, "1"]], "2025-12-31", f.adaUser))).code).toBe("42501");
      expect((await code(save([[f.unit1, "1"]], "2025-12-31", f.niaUser))).code).toBe("42501");
      await save([[f.unit1, "1"]]);
      expect(await asUser(db, f.adaUser, () => q(`select * from public.unit_starting_balances($1::uuid)`, [f.damen]))).toEqual([]);
    });

    it("a credit is not mistaken for the building's opening balance", async () => {
      await save([[f.unit1, "-25"]]);
      expect(await asUser(db, f.cyUser, () => q(`select public.has_other_opening($1::uuid) as x`, [f.damen]))).toEqual([{ x: false }]);
    });
  });

  describe("missing books are created (3.002, 3.008)", () => {
    const prepare = (user: string, date = "2026-03-01", assoc: string = f.damen) =>
      asUser(db, user, () => q<{ y: string }>(`select public.prepare_dues_books($1::uuid, $2::date) as y`, [assoc, date]));

    it("adds only what is missing, once, and returns the year that covers the date", async () => {
      await db.query(`delete from public.funds where association_id = $1::uuid and kind = 'reserve'`, [f.damen]);
      expect((await prepare(f.cyUser))[0].y).toBe("f1500000-0000-0000-0000-000000000001");
      await prepare(f.cyUser);
      expect(await q(`select name, kind, is_restricted from public.funds where association_id = $1::uuid order by kind`, [f.damen])).toEqual([
        { name: "Operating", kind: "operating", is_restricted: false },
        { name: "Reserve", kind: "reserve", is_restricted: true },
      ]);
      expect(await q(`select code, is_cash_account, is_exempt_function_income from public.accounts where association_id = $1::uuid and code in ('1010', '4010') order by code`, [f.damen])).toEqual([
        { code: "1010", is_cash_account: true, is_exempt_function_income: null },
        { code: "4010", is_cash_account: false, is_exempt_function_income: true },
      ]);
      const [{ y }] = await prepare(f.cyUser, "2025-06-01");
      expect(await q(`select starts_on::text, ends_on::text from public.fiscal_years where id = $1::uuid`, [y])).toEqual([{ starts_on: "2025-01-01", ends_on: "2025-12-31" }]);
    });

    it("leaves an account the board switched off alone", async () => {
      await db.query(`update public.accounts set is_active = false where id = $1::uuid`, [INCOME]);
      await prepare(f.cyUser);
      expect(await q(`select is_active from public.accounts where association_id = $1::uuid and code = '4000'`, [f.damen])).toEqual([{ is_active: false }]);
    });

    it("refuses owners, other buildings and a mistyped year", async () => {
      expect((await code(prepare(f.adaUser))).code).toBe("42501");
      expect((await code(prepare(f.cyUser, "2026-03-01", f.hoyne))).code).toBe("42501");
      expect(await code(prepare(f.cyUser, "2003-03-01"))).toEqual({ code: "22023", hint: "date_bad" });
    });
  });

  it("a note may link to Walkup or name the board contact, and nothing that only looks like them (3.022)", async () => {
    await db.query(`update public.associations set board_contact_email = 'Board@damen.test' where id = $1::uuid`, [f.damen]);
    const ok = async (note: string) => (await q<{ ok: boolean }>(`select public.board_note_allowed($1::uuid, $2) as ok`, [f.damen, note]))[0].ok;
    for (const good of ["Thanks!", "Pay at https://www.walkuphoa.com/owner/pay.", "See walkuphoa.com or www.walkuphoa.com/owner", "Write to board@damen.test, please"]) {
      expect(await ok(good), good).toBe(true);
    }
    for (const bad of [
      "https://evil.test", "www.evil.test", "x@evil.test", "http://www.walkuphoa.com/owner", "https://walkuphoa.com.evil.test/owner", "https://walkuphoa.com@evil.test",
      "https://evil.test/walkuphoa.com", "https://www.walkuphoa.com/x?next=https://evil.test", "https://xwalkuphoa.com", "board@damen.test.evil.test", "[pay](https://evil.test)",
    ]) {
      expect(await ok(bad), bad).toBe(false);
    }
  });
});
