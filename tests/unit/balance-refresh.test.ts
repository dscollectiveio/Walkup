import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { spendableCents } from "@/lib/bank/spendable";
import { toStoredAccounts } from "@/lib/plaid/refresh-balances";

describe("spendableCents", () => {
  it("uses available when the bank sends it", () => {
    expect(spendableCents({ type: "depository", currentCents: 10000, availableCents: 9000 })).toBe(9000);
  });
  it("falls back to the regular balance when available is missing", () => {
    expect(spendableCents({ type: "depository", currentCents: 10000, availableCents: null })).toBe(10000);
    expect(spendableCents({ type: "depository", currentCents: 10000 })).toBe(10000);
  });
  it("keeps zero available, which is a real figure", () => {
    expect(spendableCents({ type: "depository", currentCents: 10000, availableCents: 0 })).toBe(0);
  });
  it("always uses the regular balance for a card or loan", () => {
    expect(spendableCents({ type: "credit", currentCents: 25000, availableCents: 475000 })).toBe(25000);
    expect(spendableCents({ type: "loan", currentCents: 90000, availableCents: null })).toBe(90000);
  });
  it("stays null when there is no balance at all", () => {
    expect(spendableCents({ type: "depository", currentCents: null, availableCents: null })).toBeNull();
  });
});

describe("toStoredAccounts", () => {
  it("converts to cents and keeps available, subtype and currency", () => {
    const [a] = toStoredAccounts([{ account_id: "a1", name: "Checking", mask: "1234", type: "depository", subtype: "checking", balances: { current: 100.5, available: 90.25, iso_currency_code: "USD" } }]);
    expect(a).toMatchObject({ accountId: "a1", currentCents: 10050, availableCents: 9025, subtype: "checking", currency: "USD", mask: "1234" });
  });
  it("keeps nulls as nulls", () => {
    const [a] = toStoredAccounts([{ account_id: "a2", name: "Card", type: "credit", balances: { current: null, available: null } }]);
    expect(a).toMatchObject({ currentCents: null, availableCents: null, subtype: null, mask: null });
  });
});
