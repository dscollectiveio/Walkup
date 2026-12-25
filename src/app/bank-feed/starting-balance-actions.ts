"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseBalance } from "@/lib/books/starting-balance";

/** Records what the bank held when the books began. The database checks the role and every account, and books it once. */
export async function confirmStartingBalance(input: {
  cashAccountId: string;
  amounts: Record<string, string>;
}): Promise<{ ok?: true; error?: string }> {
  const amounts: Record<string, string> = {};
  for (const [id, raw] of Object.entries(input.amounts ?? {})) {
    const value = parseBalance(String(raw));
    if (value === null) return { error: "Enter each amount as dollars and cents, like 1,250.00." };
    amounts[id] = value;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_starting_balance", { p_cash_account_id: input.cashAccountId, p_amounts: amounts });
  if (error) {
    if (error.code === "42501") return { error: "Only a board admin can confirm the starting balance." };
    if (error.hint === "has_opening") return { error: "Your books already have an opening balance, so this one isn't needed. Reload the page." };
    if (error.hint === "no_bank" || error.hint === "amount_bad") return { error: "Your bank accounts have changed. Reload the page and try again." };
    console.error("confirm_starting_balance failed", error.code);
    return { error: "The starting balance couldn't be saved. Nothing changed. Try again." };
  }
  for (const path of ["/bank-feed", "/", "/financial-statements", "/ledger"]) revalidatePath(path);
  return { ok: true };
}
