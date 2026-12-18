import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describePlaidError, isLoginRequired, isProductNotEnabled, plaidClient, plaidErrorLog } from "@/lib/plaid";
import { storeBankBalances, type StoredAccountInput } from "@/lib/bank/balances-store";

/**
 * The one place Walkup asks the bank for a balance. Called by the scheduled run (every six hours) and by the admin's
 * "Refresh balances" button, never by a page view. Real-time Balance is billed per call, so the caller must have taken
 * bank_balance_refresh_claim first. When Plaid has not enabled real-time Balance for this client, it falls back to the
 * cached accountsGet answer and says so (source "last_sync"). The answer is stored (0063, 0109) so every screen reads
 * the same figure.
 */

export type RefreshResult =
  | { ok: true; source: "live" | "last_sync"; accounts: number }
  | { ok: false; error: string; needsReconnect?: boolean };

interface PlaidAccount {
  account_id: string;
  name: string;
  mask?: string | null;
  type: unknown;
  subtype?: unknown;
  balances: { current?: number | null; available?: number | null; iso_currency_code?: string | null };
}

const cents = (n: number | null | undefined) => (n === null || n === undefined ? null : Math.round(n * 100));

export function toStoredAccounts(accounts: PlaidAccount[]): StoredAccountInput[] {
  return accounts.map((a) => ({
    accountId: a.account_id,
    name: a.name,
    mask: a.mask ?? null,
    type: String(a.type),
    subtype: a.subtype ? String(a.subtype) : null,
    currentCents: cents(a.balances.current),
    availableCents: cents(a.balances.available),
    currency: a.balances.iso_currency_code ?? null,
  }));
}

export async function refreshConnectionBalances(
  supabase: SupabaseClient,
  connectionId: string,
  accessToken: string,
): Promise<RefreshResult> {
  const markSignIn = async () => {
    await supabase.from("bank_connections").update({ status: "error" }).eq("id", connectionId).neq("status", "disconnected");
  };
  let source: "live" | "last_sync" = "live";
  let accounts: PlaidAccount[];
  try {
    accounts = (await plaidClient().accountsBalanceGet({ access_token: accessToken })).data.accounts as PlaidAccount[];
  } catch (cause) {
    if (isLoginRequired(cause)) {
      await markSignIn();
      return { ok: false, error: describePlaidError(cause), needsReconnect: true };
    }
    if (!isProductNotEnabled(cause)) {
      console.error("Plaid accountsBalanceGet failed", plaidErrorLog(cause));
      return { ok: false, error: describePlaidError(cause) };
    }
    console.warn("Plaid Balance isn't enabled for this client; using cached balances from accountsGet.");
    try {
      accounts = (await plaidClient().accountsGet({ access_token: accessToken })).data.accounts as PlaidAccount[];
      source = "last_sync";
    } catch (fallback) {
      if (isLoginRequired(fallback)) {
        await markSignIn();
        return { ok: false, error: describePlaidError(fallback), needsReconnect: true };
      }
      console.error("Plaid accountsGet failed", plaidErrorLog(fallback));
      return { ok: false, error: describePlaidError(fallback) };
    }
  }
  if (accounts.length === 0) return { ok: true, source, accounts: 0 };
  const stored = toStoredAccounts(accounts);
  await storeBankBalances(supabase, connectionId, stored, source);
  return { ok: true, source, accounts: stored.length };
}
