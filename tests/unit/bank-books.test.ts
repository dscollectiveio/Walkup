import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/bank-feed/actions", () => ({}));

import { stillNeed } from "@/app/bank-feed/transactions-table";
import { parseBalance } from "@/lib/books/starting-balance";
import { cashByMonth } from "@/lib/money/cash";
import { buildHistoryIndex, recommend } from "@/lib/plaid/recommend";
import { refreshAvailableAt } from "@/lib/plaid/refresh-gap";
import { matchTransfers, type TransferCandidate } from "@/lib/plaid/transfer-match";

describe("parseBalance", () => {
  it("reads one plain amount, negative when overdrawn", () => {
    expect(["$1,234.5", " 850.25 ", "0", "-20", "−20", "(20.00)", "$-3", "-$3", "-0"].map(parseBalance)).toEqual([
      "1234.50", "850.25", "0.00", "-20.00", "-20.00", "-20.00", "-3.00", "-3.00", "0.00",
    ]);
  });
  it("refuses anything it would have to interpret", () => {
    expect(["", "abc", "1.234", "1,23", "4k", "--5", "(-5)", "12345678901", "1 000"].map(parseBalance)).toEqual(Array(9).fill(null));
  });
});

describe("matchTransfers", () => {
  const t = (id: string, amount: string, acct: string, o: Partial<TransferCandidate> = {}): TransferCandidate => ({
    id, amount, plaid_account_id: acct, bank_connection_id: "b", posted_on: "2026-03-01", description: "Online transfer", raw_category: null, ...o,
  });
  it("pairs the same amount out of one account and into another within a week", () => {
    expect(matchTransfers([t("o", "-300.00", "chk"), t("i", "300", "sav", { posted_on: "2026-03-08", description: "Deposit" })])).toEqual([{ outId: "o", inId: "i" }]);
    expect(matchTransfers([t("o", "-300.00", "chk"), t("i", "300", "sav", { posted_on: "2026-03-09" })])).toEqual([]);
    expect(matchTransfers([t("o", "-300.00", "chk"), t("i", "300.01", "sav")])).toEqual([]);
  });
  it("never pairs within one account, or two payments that only share an amount", () => {
    expect(matchTransfers([t("o", "-300", "chk"), t("i", "300", "chk")])).toEqual([]);
    expect(matchTransfers([t("o", "-300", "chk", { description: "ACE PLUMBING" }), t("i", "300", "sav", { description: "CHECK DEPOSIT" })])).toEqual([]);
  });
  it("leaves it alone when more than one match is possible", () => {
    expect(matchTransfers([t("o", "-300", "chk"), t("i", "300", "sav"), t("i2", "300", "sav", { posted_on: "2026-03-02" })])).toEqual([]);
    expect(matchTransfers([t("o", "-300", "chk"), t("o2", "-300", "chk"), t("i", "300", "sav")])).toEqual([]);
  });
});

describe("dues by the owner's name", () => {
  const owners = [{ unitId: "u1", name: "Jane Q. Doe" }, { unitId: "u2", name: "Sam Lee" }];
  const ask = (description: string, amount: string, more = owners, manualPayments: { unit_id: string; amount: string; received_on: string }[] = []) =>
    recommend({ description, amount, posted_on: "2026-03-05" }, buildHistoryIndex([]), { expense: [], income: [] }, { owners: more, manualPayments });
  it("fills the unit, for a person to confirm", () => {
    expect(ask("ZELLE FROM JANE DOE", "450")).toMatchObject({ kind: "dues", unitId: "u1", needsPick: false, trusted: false });
  });
  it("does not guess when two units fit, or for money going out", () => {
    expect(ask("ZELLE FROM JANE DOE", "450", [...owners, { unitId: "u3", name: "Jane Doe" }])).toMatchObject({ kind: "dues", unitId: null, needsPick: true });
    expect(ask("ZELLE TO JANE DOE", "-450")?.kind).not.toBe("dues");
  });
  it("spots dues already recorded by hand", () => {
    expect(ask("ZELLE FROM JANE DOE", "450", owners, [{ unit_id: "u1", amount: "450.00", received_on: "2026-03-01" }])).toMatchObject({ kind: "excluded", source: "duplicate" });
  });
});

describe("small things the Bank page says", () => {
  it("knows when balances can be refreshed again", () => {
    const now = Date.parse("2026-03-01T12:00:00Z");
    expect(refreshAvailableAt(null, now)).toBeNull();
    expect(refreshAvailableAt("2026-03-01T11:58:00Z", now)).toBe("2026-03-01T12:03:00.000Z");
    expect(refreshAvailableAt("2026-03-01T11:55:00Z", now)).toBeNull();
  });
  it("counts the selected rows that still need a category", () => {
    expect(stillNeed(2, 5)).toMatch(/^2 of 5 still need a category\./);
    expect(stillNeed(1, 5)).toMatch(/^1 of 5 still needs a category\./);
    expect(stillNeed(1, 1)).toMatch(/^This one still needs a category\./);
  });
  it("leaves an opening balance out of money in, but not out of the balance", () => {
    const [m] = cashByMonth([
      { month: "2026-01-01", fund_kind: "operating", inflow: "1100.00", outflow: "40.00", transfer_inflow: "0", transfer_outflow: "0", opening_inflow: "1000.00", opening_outflow: "0" },
    ]);
    expect(m).toMatchObject({ inCents: 10000, outCents: 4000, balanceCents: 106000 });
  });
});
