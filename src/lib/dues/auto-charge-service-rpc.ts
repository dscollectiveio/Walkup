import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * The only place the service key is read for the dues automations (migrations 0101 and 0102). It can call three
 * functions and nothing else: dues_run_auto_charge posts each plan installment on its due day, and
 * dues_run_auto_match applies deposits from payers already matched twice to one unit, each only for associations
 * whose board admin switched it on, and dues_run_payout_match (0117) records Stripe payouts that match a deposit exactly. No table can be read or written from here.
 */
export const AUTO_CHARGE_SERVICE_RPC_ALLOWED = ["dues_run_auto_charge", "dues_run_auto_match", "dues_run_payout_match"] as const;

export type AutoChargeRpcName = (typeof AUTO_CHARGE_SERVICE_RPC_ALLOWED)[number];

export async function autoChargeServiceRpc<T = unknown>(
  name: AutoChargeRpcName,
  args: Record<string, unknown>,
): Promise<{ data: T | null; error: { code?: string; message: string } | null }> {
  if (!(AUTO_CHARGE_SERVICE_RPC_ALLOWED as readonly string[]).includes(name)) {
    throw new Error(`autoChargeServiceRpc: ${String(name)} is not an allowed function`);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { data: null, error: { message: "The service key is not configured." } };

  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.rpc(name, args);
  if (error) return { data: null, error: { code: error.code, message: error.message } };
  return { data: data as T, error: null };
}
