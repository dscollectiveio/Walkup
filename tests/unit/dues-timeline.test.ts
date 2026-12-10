import { describe, expect, it } from "vitest";
import { buildMoneyRows, type ChargeInfo, type PaymentInfo, type RawLine } from "@/lib/dues/timeline";

const dues = (id: string, period: string, by: string | null = "automatically"): [string, ChargeInfo] => [id, { type: "assessment", periodStart: period, dueOn: period, by }];

describe("unit timeline rows", () => {
  it("builds rows newest first with the right balance state", () => {
    const lines: RawLine[] = [
      { seq: 1, date: "2026-10-01", kind: "charge", cents: 41667, balanceCents: 41667, chargeId: "c1", paymentId: null, description: null },
      { seq: 2, date: "2026-11-01", kind: "charge", cents: 41667, balanceCents: 83334, chargeId: "c2", paymentId: null, description: null },
    ];
    const rows = buildMoneyRows(lines, new Map([dues("c1", "2026-10-01"), dues("c2", "2026-11-01")]), new Map(), "2026-11-13", 0);
    expect(rows.map((r) => r.text)).toEqual(["November dues charged", "October dues charged"]);
    // October's installment was already past due on Nov 1, and November's is past due today: both brick.
    expect(rows[0].balance).toEqual({ kind: "owed", cents: 83334, pastDue: true });
    // Right after it was charged and before anything was late, October's balance was not past due.
    expect(rows[1].balance).toEqual({ kind: "owed", cents: 41667, pastDue: false });
    expect(rows[0].by).toBe("automatically");
  });

  it("leaves out lines dated after today", () => {
    const lines: RawLine[] = [{ seq: 1, date: "2026-12-31", kind: "charge", cents: 10000, balanceCents: 10000, chargeId: "x", paymentId: null, description: null }];
    expect(buildMoneyRows(lines, new Map(), new Map(), "2026-11-13", 0)).toEqual([]);
  });

  it("shows paid at zero and a credit below it", () => {
    const lines: RawLine[] = [
      { seq: 1, date: "2026-10-01", kind: "charge", cents: 10000, balanceCents: 10000, chargeId: "c1", paymentId: null, description: null },
      { seq: 2, date: "2026-10-05", kind: "payment", cents: 10000, balanceCents: 0, chargeId: null, paymentId: "p1", description: null },
      { seq: 3, date: "2026-10-20", kind: "payment", cents: 2500, balanceCents: -2500, chargeId: null, paymentId: "p2", description: null },
    ];
    const pays = new Map<string, PaymentInfo>([
      ["p1", { method: "zelle", by: "Doug Smart", allocations: [{ chargeId: "c1", cents: 10000 }] }],
      ["p2", { method: "check", by: null, allocations: [] }],
    ]);
    const rows = buildMoneyRows(lines, new Map([dues("c1", "2026-10-01")]), pays, "2026-11-13", 0);
    expect(rows[0].balance).toEqual({ kind: "credit", cents: 2500 });
    expect(rows[1].balance).toEqual({ kind: "paid" });
    expect(rows[1].text).toBe("Paid by Zelle");
    expect(rows[1].by).toBe("Doug Smart");
  });

  it("makes one row of a charge a payment covered in full the same day", () => {
    const lines: RawLine[] = [
      { seq: 1, date: "2026-10-01", kind: "charge", cents: 41667, balanceCents: 41667, chargeId: "c1", paymentId: null, description: null },
      { seq: 2, date: "2026-10-01", kind: "payment", cents: 41667, balanceCents: 0, chargeId: null, paymentId: "p1", description: null },
    ];
    const pays = new Map<string, PaymentInfo>([["p1", { method: "ach", by: "automatically", allocations: [{ chargeId: "c1", cents: 41667 }] }]]);
    const rows = buildMoneyRows(lines, new Map([dues("c1", "2026-10-01")]), pays, "2026-11-13", 0);
    expect(rows).toHaveLength(1);
    expect(rows[0].text).toBe("October dues · paid by ACH");
    expect(rows[0].amountCents).toBe(41667);
    expect(rows[0].balance).toEqual({ kind: "paid" });
  });

  it("keeps two rows when the payment was on another day", () => {
    const lines: RawLine[] = [
      { seq: 1, date: "2026-10-01", kind: "charge", cents: 10000, balanceCents: 10000, chargeId: "c1", paymentId: null, description: null },
      { seq: 2, date: "2026-10-03", kind: "payment", cents: 10000, balanceCents: 0, chargeId: null, paymentId: "p1", description: null },
    ];
    const pays = new Map<string, PaymentInfo>([["p1", { method: "check", by: null, allocations: [{ chargeId: "c1", cents: 10000 }] }]]);
    expect(buildMoneyRows(lines, new Map([dues("c1", "2026-10-01")]), pays, "2026-11-13", 0)).toHaveLength(2);
  });
});
