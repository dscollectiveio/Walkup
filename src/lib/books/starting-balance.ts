import type { SupabaseClient } from "@supabase/supabase-js";

/** What one checking or savings account held when the books began. Amounts are plain "1234.56" text. */
export interface StartingAccount {
  id: string;
  name: string;
  mask: string | null;
  saved: string | null;
  /** Worked back from today's balance; null when something is missing, so the board is asked instead. */
  suggested: string | null;
}

export interface StartingBalance {
  cashAccountId: string;
  cashAccountName: string;
  startsOn: string;
  confirmed: boolean;
  accounts: StartingAccount[];
}

/**
 * The starting balance question for each of the building's banks. Empty when there is nothing to ask: no bank yet, or an
 * opening balance already entered another way.
 */
export async function loadStartingBalances(supabase: SupabaseClient, associationId: string): Promise<StartingBalance[]> {
  const [{ data, error }, { data: open, error: openError }] = await Promise.all([
    supabase.rpc("starting_balance_status", { p_association_id: associationId }),
    supabase.rpc("starting_balance_open", { p_association_id: associationId }),
  ]);
  if (error || openError) throw new Error("The starting balance could not be loaded");
  type Row = { cash_account_id: string; cash_account_name: string; starts_on: string; confirmed: boolean; accounts: StartingAccount[] };
  return ((data ?? []) as Row[])
    .filter((r) => r.accounts.length > 0 && (r.confirmed || open === true))
    .map((r) => ({
      cashAccountId: r.cash_account_id,
      cashAccountName: r.cash_account_name,
      startsOn: r.starts_on,
      confirmed: r.confirmed,
      accounts: r.accounts,
    }));
}

/** "$1,234.5", "-20" or "(20.00)" to "1234.50", "-20.00"; null when it isn't one plain amount. An overdrawn account is negative. */
export function parseBalance(raw: string): string | null {
  const text = raw.trim().replace(/−/g, "-");
  const bracketed = /^\((.*)\)$/.exec(text);
  const m = /^(-?)\s*\$?\s*(-?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec((bracketed ? bracketed[1] : text).trim());
  if (!m || (m[1] && m[2]) || (bracketed && (m[1] || m[2]))) return null;
  const whole = m[3].replace(/,/g, "").replace(/^0+(?=\d)/, "");
  if (whole.length > 10) return null;
  const value = `${whole}.${(m[4] ?? "").padEnd(2, "0")}`;
  return (bracketed || m[1] || m[2]) && Number(value) !== 0 ? `-${value}` : value;
}
