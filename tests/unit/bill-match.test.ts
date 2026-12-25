import { describe, expect, it } from "vitest";
import { likelyPayment, suggestBills, type PaidExpense } from "@/lib/upkeep/bill-match";

const TODAY = "2026-12-22";
let n = 0;
const paid = (paid_on: string, amount: string, over: Partial<PaidExpense> = {}): PaidExpense => ({
  id: `e${++n}`, paid_on, amount, memo: "COMED UTILITY PAYMENT", vendor_id: null, vendor_name: null, account_id: "util", ...over,
});

describe("suggestBills", () => {
  const monthly = [paid("2026-09-20", "100.00"), paid("2026-10-20", "140.00"), paid("2026-11-20", "120.00"), paid("2026-12-20", "110.00")];
  it("spots a steady monthly payment and fills the bill in", () => {
    expect(suggestBills(monthly, [], TODAY)).toMatchObject([{ frequency: "monthly", nextDueOn: "2027-01-20", amount: "110.00", sameAmount: false, count: 4, accountId: "util" }]);
  });
  it("spots a yearly one after two payments, but nothing after one gap of a month", () => {
    const yearly = [paid("2025-04-01", "900.00"), paid("2026-04-03", "950.00")];
    expect(suggestBills(yearly, [], TODAY)).toMatchObject([{ frequency: "annual", nextDueOn: "2027-04-03" }]);
    expect(suggestBills(monthly.slice(0, 2), [], TODAY)).toEqual([]);
  });
  it("ignores irregular payments, ones that stopped, and very different amounts", () => {
    expect(suggestBills([paid("2026-08-01", "100.00"), paid("2026-10-20", "100.00"), paid("2026-12-01", "100.00")], [], TODAY)).toEqual([]);
    expect(suggestBills([paid("2026-01-20", "100.00"), paid("2026-02-20", "100.00"), paid("2026-03-20", "100.00")], [], TODAY)).toEqual([]);
    expect(suggestBills([paid("2026-10-20", "100.00"), paid("2026-11-20", "2000.00"), paid("2026-12-20", "110.00")], [], TODAY)).toEqual([]);
  });
  it("leaves out anything already a bill, by name or contractor", () => {
    expect(suggestBills(monthly, [{ name: "ComEd", vendor_id: null }], TODAY)).toEqual([]);
    const v = monthly.map((e) => ({ ...e, vendor_id: "v1", vendor_name: "Bright Cleaning", memo: null }));
    expect(suggestBills(v, [], TODAY)).toMatchObject([{ name: "Bright Cleaning", vendorId: "v1" }]);
    expect(suggestBills(v, [{ name: "Lobby", vendor_id: "v1" }], TODAY)).toEqual([]);
  });
});

describe("likelyPayment", () => {
  const bill = { name: "ComEd", vendor_id: null, typical_amount: "120.00", next_due_on: "2026-12-20" };
  it("finds the payee's payment near the due date", () => {
    expect(likelyPayment(bill, [{ ...paid("2026-12-18", "131.00"), id: "a" }, { ...paid("2026-11-20", "120.00"), id: "b" }], TODAY)).toBe("a");
  });
  it("accepts the exact usual amount without a name, but not a merely close one", () => {
    expect(likelyPayment(bill, [{ ...paid("2026-12-18", "120.00", { memo: "CHECK 1042" }), id: "a" }], TODAY)).toBe("a");
    expect(likelyPayment(bill, [{ ...paid("2026-12-18", "121.00", { memo: "CHECK 1042" }), id: "a" }], TODAY)).toBeNull();
  });
  it("picks nothing when two fit equally, or the amount is far off", () => {
    expect(likelyPayment(bill, [{ ...paid("2026-12-18", "131.00"), id: "a" }, { ...paid("2026-12-21", "118.00"), id: "b" }], TODAY)).toBeNull();
    expect(likelyPayment(bill, [{ ...paid("2026-12-18", "900.00"), id: "a" }], TODAY)).toBeNull();
  });
});
