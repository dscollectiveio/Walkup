"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { buildingTodayIso } from "@/lib/dates";
import { duesBooks } from "@/lib/dues/books";
import { allocateOldestFirst } from "@/lib/dues/file-payment";
import { recordReserveContribution } from "@/app/dues/actions";

/**
 * The RPC (record_payment, 0015) has existed with no way to call it from the
 * app — every payment on record was written by a migration or seed script.
 * This is the form.
 *
 * Allocated oldest-charge-first, not left unallocated. record_payment
 * supports an unallocated payment (prepaid assessment / unapplied cash), but
 * this form is reached from the Who-owes page specifically to pay down what
 * a unit is behind on — leaving it unallocated would record the cash
 * correctly while the aging table kept showing the unit as fully
 * delinquent, since delinquency_aging reads charge_balances, which is
 * driven by payment_allocations, not by the payment total. Any amount left
 * over after every open charge is covered is passed through unallocated on
 * purpose, as a genuine prepayment.
 */
export async function recordPayment(_prev: unknown, formData: FormData) {
  const unitId = String(formData.get("unit_id") ?? "");
  const amount = Number(formData.get("amount") ?? "");
  const receivedOn = String(formData.get("received_on") ?? "");
  // The database only takes these five; anything else typed or posted becomes "other" instead of a raw error.
  const rawMethod = String(formData.get("method") ?? "").trim().toLowerCase();
  const method = !rawMethod ? null : ["check", "ach", "cash", "card", "other"].includes(rawMethod) ? rawMethod : "other";
  const reference = String(formData.get("reference") ?? "").trim() || null;

  if (!unitId) return { error: "Choose a unit." };
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: "Enter an amount greater than zero." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn)) return { error: "Enter the date received." };
  if (receivedOn > buildingTodayIso()) return { error: "Enter the date the money arrived, not a future date." };
  // The form shows how the money will be filed before it is saved. A reserve gift is income, not a payment of dues.
  if (formData.get("filed_as") === "reserve") {
    formData.set("contribution_amount", String(amount));
    const gift = await recordReserveContribution(null, formData);
    return gift.error ? { error: gift.error } : { ok: true };
  }

  const supabase = await createClient();

  const { data: associations } = await supabase.from("associations").select("id").order("created_at").order("id").limit(1);
  const associationId = associations?.[0]?.id as string | undefined;
  if (!associationId) return { error: "No association is visible to you." };
  // The year that covers the date the money arrived, not the newest one.
  const books = await duesBooks(supabase, associationId, receivedOn, ["1000", "1200"]);
  if ("error" in books) return { error: books.error };
  const { data: openCharges, error: chargesError } = await supabase
    .from("charge_balances")
    .select("id, balance, due_on")
    .eq("unit_id", unitId)
    .in("status", ["open", "partial"])
    .order("due_on", { ascending: true })
    .order("id");
  if (chargesError) return { error: "Something went wrong saving that. Try again." };
  const cents = Math.round(amount * 100);
  const allocations = allocateOldestFirst(cents, (openCharges ?? []).map((c) => ({ id: c.id as string, balanceCents: Math.round(Number(c.balance) * 100) })));

  const { error } = await supabase.rpc("record_payment", {
    p_association_id: associationId,
    p_unit_id: unitId,
    p_fiscal_year_id: books.fiscalYearId,
    p_received_on: receivedOn,
    p_amount: cents / 100,
    p_fund_id: books.fund("operating"),
    p_cash_account_id: books.account("1000"),
    p_ar_account_id: books.account("1200"),
    p_method: method,
    p_reference: reference,
    p_allocations: allocations,
  });

  if (error) {
    if (error.code === "42501") return { error: "Only a board member can record a payment." };
    console.error("[record payment]", error.code ?? "-");
    return { error: "Something went wrong saving that. Try again." };
  }

  revalidatePath("/dues");
  revalidatePath("/delinquency");
  revalidatePath("/");
  revalidatePath("/building");
  return { ok: true };
}
