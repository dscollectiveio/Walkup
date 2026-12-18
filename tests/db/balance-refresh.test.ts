import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

const CONN = "bc000000-0000-0000-0000-0000000000a1";

/** Migration 0109: available balance and subtype are kept, and a paid live check is limited per bank. */
describe("balance refresh (0109)", () => {
  let db: PGlite;
  let f: Fixture;

  const record = (accounts: unknown[], source = "live", user?: string) =>
    user
      ? asUser(db, user, () => db.query(`select public.record_bank_balances($1, $2::jsonb, $3)`, [CONN, JSON.stringify(accounts), source]))
      : asService(db, () => db.query(`select public.record_bank_balances($1, $2::jsonb, $3)`, [CONN, JSON.stringify(accounts), source]));
  const rows = async () =>
    (await db.query<{ plaid_account_id: string; current_balance: string | null; available_balance: string | null; account_subtype: string | null; iso_currency_code: string | null }>(
      `select plaid_account_id, current_balance, available_balance, account_subtype, iso_currency_code from public.bank_account_balances where bank_connection_id = $1 order by plaid_account_id`,
      [CONN],
    )).rows;
  const claim = (user: string | null, secs = 300) =>
    user
      ? asUser(db, user, async () => (await db.query<{ ok: boolean }>(`select public.bank_balance_refresh_claim($1, $2) as ok`, [CONN, secs])).rows[0].ok)
      : asService(db, async () => (await db.query<{ ok: boolean }>(`select public.bank_balance_refresh_claim($1, $2) as ok`, [CONN, secs])).rows[0].ok);

  beforeEach(async () => {
    db = await freshDb();
    f = await seed(db);
    await db.query(
      `insert into public.bank_connections (id, association_id, institution_name, plaid_item_id, status, created_by) values ($1, $2, 'Test Bank', 'item-1', 'active', $3)`,
      [CONN, f.damen, f.cyUser],
    );
  });
  afterEach(async () => {
    await db.close();
  });

  it("stores available, subtype and currency next to the regular balance", async () => {
    await record([{ account_id: "a1", name: "Checking", type: "depository", subtype: "checking", current: 100.5, available: 90.25, currency: "USD" }]);
    expect(await rows()).toEqual([{ plaid_account_id: "a1", current_balance: "100.50", available_balance: "90.25", account_subtype: "checking", iso_currency_code: "USD" }]);
  });

  it("keeps available null when the bank does not send it", async () => {
    await record([{ account_id: "a1", name: "Checking", type: "depository", current: 10 }]);
    const [r] = await rows();
    expect(r.available_balance).toBeNull();
    expect(r.current_balance).toBe("10.00");
  });

  it("keeps a subtype learned earlier when a later answer does not carry one", async () => {
    await record([{ account_id: "a1", name: "Reserve", type: "depository", subtype: "savings", current: 5 }]);
    await record([{ account_id: "a1", name: "Reserve", type: "depository", current: 6 }], "sync");
    const [r] = await rows();
    expect(r.account_subtype).toBe("savings");
    expect(r.current_balance).toBe("6.00");
  });

  it("still lets a board admin record, and refuses an owner", async () => {
    await record([{ account_id: "a1", name: "C", type: "depository", current: 1 }], "live", f.cyUser);
    await expect(record([{ account_id: "a1", name: "C", type: "depository", current: 1 }], "live", f.adaUser)).rejects.toThrow(/not authorized/);
  });

  it("gives one live check per gap, whoever asks", async () => {
    expect(await claim(f.cyUser)).toBe(true);
    expect(await claim(f.cyUser)).toBe(false);
    expect(await claim(null)).toBe(false);
    await db.query(`update public.bank_connections set balance_refresh_at = now() - interval '10 minutes' where id = $1`, [CONN]);
    expect(await claim(null)).toBe(true);
  });

  it("lets only a board admin or the service role claim, and never a disconnected bank", async () => {
    await expect(claim(f.adaUser)).rejects.toThrow(/not authorized/);
    await expect(claim(f.niaUser)).rejects.toThrow(/not authorized/);
    await db.query(`update public.bank_connections set status = 'disconnected' where id = $1`, [CONN]);
    expect(await claim(f.cyUser)).toBe(false);
  });

  it("rejects a nonsense gap", async () => {
    await expect(claim(f.cyUser, -1)).rejects.toThrow(/bad gap/);
  });
});
