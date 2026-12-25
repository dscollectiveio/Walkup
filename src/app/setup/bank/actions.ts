"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { buildingTodayIso } from "@/lib/dates";
import { startDateProblem } from "@/lib/setup/bank";
import { readBankToken } from "@/lib/plaid/token";
import { syncOneConnection } from "@/lib/plaid/sync";
import { claimAutoSync, releaseAutoSync } from "@/lib/plaid/auto-sync-claim";

type Result = { ok?: true; error?: string } | null;
const ADMIN_ONLY = "Only a board admin can set up the bank.";

/** The building being set up, if the caller is its board admin. The database checks again on every write. */
async function adminBuilding() {
  const supabase = await createClient();
  const { data } = await supabase.from("associations").select("id").order("created_at").order("id").limit(1);
  const id = data?.[0]?.id as string | undefined;
  if (!id) return null;
  const { data: isAdmin } = await supabase.rpc("has_role_in", { assoc: id, roles: ["board_admin"] });
  return isAdmin === true ? { supabase, id } : null;
}

export async function saveBooksYear(_prev: Result, formData: FormData): Promise<Result> {
  const month = Number(formData.get("end_month"));
  if (!Number.isInteger(month) || month < 1 || month > 12) return { error: "Pick a month." };
  const ctx = await adminBuilding();
  if (!ctx) return { error: ADMIN_ONLY };
  const { error } = await ctx.supabase.rpc("set_books_year_end", { p_association_id: ctx.id, p_end_month: month });
  if (error) {
    return { error: error.hint === "books_started" ? "Your books have already started, so the year can't be moved." : "That couldn't be saved. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveBooksStart(_prev: Result, formData: FormData): Promise<Result> {
  const date = String(formData.get("start_on") ?? "");
  const problem = startDateProblem(date, buildingTodayIso());
  if (problem) return { error: problem };
  const ctx = await adminBuilding();
  if (!ctx) return { error: ADMIN_ONLY };
  const { data, error } = await ctx.supabase.from("associations").update({ books_start_on: date }).eq("id", ctx.id).select("id");
  if (error || !data?.length) return { error: "That couldn't be saved. Try again." };
  revalidatePath("/setup/bank");
  return { ok: true };
}

/** Screen 2: which accounts are everyday money and which are savings. Every cash account gets an answer. */
export async function saveAccountKinds(_prev: Result, formData: FormData): Promise<Result> {
  const ctx = await adminBuilding();
  if (!ctx) return { error: ADMIN_ONLY };
  const { supabase, id } = ctx;
  const [{ data: accounts, error: accountsError }, { data: funds }] = await Promise.all([
    supabase
      .from("bank_account_balances")
      .select("bank_connection_id, plaid_account_id, bank_connections!inner(status)")
      .eq("association_id", id)
      .eq("account_type", "depository")
      .neq("bank_connections.status", "disconnected"),
    supabase.from("funds").select("id, kind").eq("association_id", id),
  ]);
  const operating = funds?.find((f) => f.kind === "operating")?.id;
  const reserve = funds?.find((f) => f.kind === "reserve")?.id;
  if (accountsError || !accounts || !operating || !reserve) return { error: "Your accounts couldn't be loaded. Try again." };

  const rows = [];
  for (const a of accounts) {
    const kind = formData.get(`kind:${a.plaid_account_id}`);
    if (kind !== "everyday" && kind !== "savings") return { error: "Choose Everyday or Savings for each account." };
    rows.push({
      bank_connection_id: a.bank_connection_id,
      plaid_account_id: a.plaid_account_id,
      association_id: id,
      fund_id: kind === "savings" ? reserve : operating,
      updated_at: new Date().toISOString(),
    });
  }
  const { error } = await supabase.from("bank_account_funds").upsert(rows);
  if (error) return { error: "That couldn't be saved. Try again." };
  revalidatePath("/", "layout");
  redirect("/setup/bank?step=done");
}

/**
 * One go at reading the bank's history, for the closing screen, which asks again until all of it is there. Nothing is
 * posted to the books from here. The claim keeps two tabs from reading the same bank at once.
 */
export async function pullBankHistory(): Promise<{ waiting: boolean; error?: string }> {
  const ctx = await adminBuilding();
  if (!ctx) return { waiting: false, error: ADMIN_ONLY };
  const { supabase, id } = ctx;
  const pending = () =>
    supabase
      .from("bank_connections")
      .select("id, association_id, sync_cursor, last_synced_at")
      .eq("association_id", id)
      .eq("status", "active")
      .is("history_complete_at", null);
  const { data: connections, error } = await pending();
  if (error) return { waiting: true, error: "Your bank couldn't be checked. Trying again." };

  let problem: string | undefined;
  for (const c of connections ?? []) {
    const claimedAt = new Date().toISOString();
    if (!(await claimAutoSync(supabase, c, claimedAt))) continue;
    let done = false;
    try {
      const { token } = await readBankToken(supabase, c.id);
      if (!token) {
        problem = "Walkup couldn't reach this bank. Open Bank to reconnect it.";
        continue;
      }
      const result = await syncOneConnection(supabase, c, token, { autoPost: false });
      if ("error" in result) problem = result.error;
      else done = true;
    } catch {
      problem = "Your bank couldn't be checked. Trying again.";
    } finally {
      if (!done) await releaseAutoSync(supabase, c, claimedAt);
    }
  }
  const { data: left } = await pending();
  revalidatePath("/", "layout");
  return { waiting: (left?.length ?? 0) > 0, ...(problem ? { error: problem } : {}) };
}
