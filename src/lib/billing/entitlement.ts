import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { billingEnabled, billingEnforced } from "./config";
import { computeEntitlement, factsFromRow, type BillingFacts, type Entitlement } from "./entitlement-rules";
import { noticeFromRow, type BillingNotice } from "./notices";
import { refundEligibilityFromRow, type RefundEligibility } from "./refund";

/**
 * The single entitlement helper (subscriptions plan 2.7). Reads the board's
 * billing facts once per request (billing_status, 0062, which answers only to
 * the association's board) and applies BILLING_ENABLED / BILLING_ENFORCE.
 * Both switches are off by default. Whether the building is read-only right now is
 * the database's answer (write_is_paused, 0120), the same one that blocks a change.
 */
export interface BillingView {
  facts: BillingFacts;
  entitlement: Entitlement;
  /** The notices the Terms promise, newest effective date first (migration 0084). */
  notices: BillingNotice[];
  /** Whether a yearly refund can be requested now (migration 0087); null when it could not be read. */
  refund: RefundEligibility | null;
}

/** Billing facts and entitlement for a board member of the association; null for anyone else. */
export const getBilling = cache(async (associationId: string): Promise<BillingView | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("billing_status", { p_association_id: associationId });
  if (error) {
    console.error("[walkup-billing] status_failed", error.code ?? "-");
    return null;
  }
  const facts = factsFromRow((Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined);
  if (!facts) return null;
  const noticeRows = await supabase.rpc("billing_notices_for", { p_association_id: associationId });
  if (noticeRows.error) console.error("[walkup-billing] notices_failed", noticeRows.error.code ?? "-");
  const notices = ((noticeRows.data ?? []) as Record<string, unknown>[]).map(noticeFromRow).filter((n): n is BillingNotice => n !== null);
  const paused = await supabase.rpc("write_is_paused", { p_association_id: associationId });
  const refundRows = await supabase.rpc("billing_refund_eligibility", { p_association_id: associationId });
  const refund = refundEligibilityFromRow((Array.isArray(refundRows.data) ? refundRows.data[0] : refundRows.data) as Record<string, unknown> | undefined);
  return {
    facts,
    notices,
    refund,
    entitlement: computeEntitlement(facts, {
      enabled: billingEnabled(),
      enforced: billingEnforced(),
      // If it could not be read, nobody is shown as read-only on a guess.
      noticeGiven: paused.data === true && !paused.error,
    }),
  };
});
