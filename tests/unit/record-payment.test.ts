// 3.007: one form for money from an owner. What it posts, run against the server action with a stand-in for Supabase.
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/dates", async (orig) => ({ ...(await orig<typeof import("@/lib/dates")>()), buildingTodayIso: () => "2026-12-22" }));

type Row = Record<string, unknown>;
const calls: { name: string; args: Row }[] = [];
let tables: Record<string, Row[]> = {};
function builder(table: string) {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "is", "not", "lte", "gte", "limit", "order", "neq"]) chain[m] = () => chain;
  chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: tables[table] ?? [], error: null }).then(resolve);
  return chain;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (t: string) => builder(t),
    rpc: async (name: string, args: Row) => {
      calls.push({ name, args });
      if (name === "prepare_dues_books") return { data: `fy-${String(args.p_date).slice(0, 4)}`, error: null };
      return { data: name === "is_board" || name === "has_role_in" ? true : "e1", error: null };
    },
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
  }),
}));

import { recordPayment } from "@/app/delinquency/actions";

const UNIT = "11111111-1111-4111-8111-111111111111";
const form = (over: Record<string, string> = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ unit_id: UNIT, amount: "150.15", received_on: "2025-06-03", method: "check", filed_as: "dues", ...over })) f.set(k, v);
  return f;
};
const posted = (name: string) => calls.filter((c) => c.name === name).map((c) => c.args);

beforeEach(() => {
  calls.length = 0;
  tables = {
    associations: [{ id: "a1" }],
    accounts: ["1000", "1010", "1200", "4010"].map((code) => ({ id: `acct-${code}`, code })),
    funds: [{ id: "op", kind: "operating" }, { id: "res", kind: "reserve" }],
    fiscal_years: [{ status: "open" }],
    units: [{ id: UNIT, label: "Unit 3" }],
    charge_balances: [{ id: "c1", balance: "100.10", due_on: "2025-05-01" }, { id: "c2", balance: "200.00", due_on: "2025-06-01" }],
  };
});

it("a dues payment goes into the year it arrived, oldest charge first", async () => {
  expect(await recordPayment(null, form())).toEqual({ ok: true });
  expect(posted("record_payment")).toEqual([
    expect.objectContaining({
      p_fiscal_year_id: "fy-2025",
      p_amount: 150.15,
      p_fund_id: "op",
      p_cash_account_id: "acct-1000",
      p_ar_account_id: "acct-1200",
      p_allocations: [{ charge_id: "c1", amount: 100.1 }, { charge_id: "c2", amount: 50.05 }],
    }),
  ]);
});

it("a reserve gift is reserve income, and pays no dues", async () => {
  expect(await recordPayment(null, form({ filed_as: "reserve" }))).toEqual({ ok: true });
  expect(posted("record_payment")).toEqual([]);
  expect(posted("post_journal_entry")[0]).toMatchObject({
    p_fiscal_year_id: "fy-2025",
    p_lines: [
      { account_id: "acct-1010", fund_id: "res", debit: 150.15 },
      { account_id: "acct-4010", fund_id: "res", credit: 150.15 },
    ],
  });
});

it("refuses a future date, a closed year and a switched-off category in plain words, posting nothing", async () => {
  expect((await recordPayment(null, form({ received_on: "2026-12-23" })))?.error).toMatch(/not a future date/);
  tables.fiscal_years = [{ status: "closed" }];
  expect((await recordPayment(null, form()))?.error).toMatch(/books for 2025 are closed/);
  tables.fiscal_years = [{ status: "open" }];
  tables.accounts = [];
  expect((await recordPayment(null, form()))?.error).toMatch(/"Operating Cash" is switched off/);
  expect([...posted("record_payment"), ...posted("post_journal_entry")]).toEqual([]);
});
