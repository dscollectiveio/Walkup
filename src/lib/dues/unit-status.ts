/** The one status on the right of a unit's row. Pure, so the rules are testable. */
export type UnitStatus =
  | { kind: "paid_up" }
  | { kind: "due_soon"; cents: number; dueLabel: string }
  | { kind: "past_due"; cents: number }
  | { kind: "credit"; cents: number }
  | { kind: "not_charged" }
  /** An online payment on its way covers everything due. Still owed until the deposit is confirmed. */
  | { kind: "pending"; pendingCents: number }
  /** An online payment on its way covers part of what is due. `overdue` says the rest is past due. */
  | { kind: "partial_pending"; remainingCents: number; dueLabel: string; overdue: boolean; pendingCents: number }
  | { kind: "no_dues" }
  /** Had dues charges earlier this year, but nothing since: the plan ended or was never carried forward. */
  | { kind: "dues_stopped"; afterLabel: string };

export function unitStatusFor(input: {
  overdueCents: number;
  dueSoonCents: number;
  dueLabel: string;
  creditCents: number;
  setUp: boolean;
  /** Installments of the unit's plan that have no charge yet. */
  unchargedInstallments: number;
  /** Online money started or settled at Stripe but not yet confirmed into the books. Never counted as paid. */
  pendingCents: number;
  /** The month of the last dues charge when dues have stopped (see stoppedDues), else null. */
  stoppedAfter?: string | null;
}): UnitStatus {
  const due = input.overdueCents + input.dueSoonCents;
  if (input.pendingCents > 0 && due > 0) {
    if (input.pendingCents >= due) return { kind: "pending", pendingCents: input.pendingCents };
    return {
      kind: "partial_pending",
      remainingCents: due - input.pendingCents,
      dueLabel: input.dueLabel,
      overdue: input.overdueCents > 0,
      pendingCents: input.pendingCents,
    };
  }
  if (input.overdueCents > 0) return { kind: "past_due", cents: input.overdueCents };
  if (input.unchargedInstallments > 0) return { kind: "not_charged" };
  if (input.stoppedAfter) return { kind: "dues_stopped", afterLabel: input.stoppedAfter };
  if (input.dueSoonCents > 0) return { kind: "due_soon", cents: input.dueSoonCents, dueLabel: input.dueLabel };
  if (input.creditCents > 0) return { kind: "credit", cents: input.creditCents };
  return input.setUp ? { kind: "paid_up" } : { kind: "no_dues" };
}
