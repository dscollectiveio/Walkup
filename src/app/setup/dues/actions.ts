"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { buildingTodayIso } from "@/lib/dates";
import { formatUsPhone, isValidEmail, paymentDetailsProblem } from "@/lib/dues/payment-details";
import { planStartsOn } from "@/lib/dues/plan";
import { isPlanFrequency, parseUnitBalance, parseDues, snapStart, startMonths, type PlanFrequency } from "@/lib/setup/dues";

type Result = { error?: string; field?: string } | null;
const ADMIN_ONLY = "Only a board admin can set up dues.";
const TRY_AGAIN = "That couldn't be saved. Try again.";

/** The building being set up, if the caller is its board admin. The database checks again on every write. */
async function adminBuilding() {
  const supabase = await createClient();
  const { data } = await supabase.from("associations").select("id").order("created_at").order("id").limit(1);
  const id = data?.[0]?.id as string | undefined;
  if (!id) return null;
  const { data: isAdmin } = await supabase.rpc("has_role_in", { assoc: id, roles: ["board_admin"] });
  return isAdmin === true ? { supabase, id } : null;
}

/** Screen 1: what each unit pays. One plan per unit, all of them or none. Nothing is charged. */
export async function saveDuesAmounts(_prev: Result, form: FormData): Promise<Result> {
  const ctx = await adminBuilding();
  if (!ctx) return { error: ADMIN_ONLY };
  const { supabase, id } = ctx;
  const today = buildingTodayIso();
  const different = form.get("mode") === "different";
  const everyone = String(form.get("frequency") ?? "");
  const month = String(form.get("start_month") ?? "");
  if (month && !startMonths(today).includes(month)) return { error: "Choose the month dues start." };

  const [{ data: units, error: unitsError }, { data: plans, error: plansError }, { data: charges, error: chargesError }] = await Promise.all([
    supabase.from("units").select("id, label").eq("association_id", id).order("sort_order").order("label"),
    supabase.from("assessment_schedules").select("unit_id").eq("association_id", id).eq("is_special", false).not("unit_id", "is", null).is("ends_on", null),
    supabase.from("assessment_charges").select("unit_id, period_start").eq("association_id", id).eq("charge_type", "assessment").gte("period_start", `${today.slice(0, 4)}-01-01`),
  ]);
  if (unitsError || plansError || chargesError) return { error: TRY_AGAIN };
  if (!units?.length) return { error: "Add your units first." };

  const running = new Set((plans ?? []).map((p) => p.unit_id as string));
  const charged = new Set((charges ?? []).map((c) => `${c.unit_id}:${c.period_start}`));
  const now = new Date(`${today}T12:00:00`);
  const rows: { unit_id: string; frequency: PlanFrequency; amount: string; starts_on: string }[] = [];
  for (const u of units) {
    const raw = String(form.get(different ? `amount:${u.id}` : "amount") ?? "").trim();
    if (different && !raw) {
      if (running.has(u.id)) return { error: `${u.label} already has dues. Enter an amount for it.`, field: u.id };
      continue;
    }
    const amount = parseDues(raw);
    if (!amount) return { error: different ? `Enter an amount above zero for ${u.label}, like 250.` : "Enter an amount above zero, like 250.", field: different ? u.id : "amount" };
    const frequency = String((different && form.get(`frequency:${u.id}`)) || everyone);
    if (!isPlanFrequency(frequency)) return { error: "Choose how often dues are charged." };
    // Without a chosen month: this period, or the next one when this one is already charged.
    const thisPeriod = planStartsOn(frequency, now, false);
    const starts_on = month && !running.has(u.id) ? snapStart(month, frequency) : planStartsOn(frequency, now, charged.has(`${u.id}:${thisPeriod}`));
    rows.push({ unit_id: u.id, frequency, amount, starts_on });
  }
  if (rows.length === 0) return { error: "Enter what at least one unit pays." };

  const { error } = await supabase.rpc("set_unit_dues", { p_association_id: id, p_plans: rows });
  if (error) {
    if (error.code === "42501") return { error: ADMIN_ONLY };
    if (error.hint === "building_schedule") return { error: "Your building already charges dues with one schedule for everyone. Change it on the Dues settings page." };
    console.error("[dues setup]", error.code ?? "-");
    return { error: TRY_AGAIN };
  }
  revalidatePath("/", "layout");
  redirect("/setup/dues?step=day");
}

/** Screen 2: one due day for the whole building. */
export async function saveDueDay(_prev: Result, form: FormData): Promise<Result> {
  const day = Number(form.get("due_day"));
  if (!Number.isInteger(day) || day < 1 || day > 28) return { error: "Choose a day from 1 to 28, so every month has it." };
  const ctx = await adminBuilding();
  if (!ctx) return { error: ADMIN_ONLY };
  const { data, error } = await ctx.supabase.from("associations").update({ dues_due_day: day }).eq("id", ctx.id).select("id");
  if (error || !data?.length) return { error: TRY_AGAIN };
  revalidatePath("/", "layout");
  redirect("/setup/dues?step=pay");
}

/** Screen 3: only the ways that are ticked are kept, with the same checks as the Dues settings page. */
export async function saveWaysToPay(_prev: Result, form: FormData): Promise<Result> {
  const on = (way: string) => form.get(`way:${way}`) === "on";
  const text = (key: string) => String(form.get(key) ?? "").trim() || null;
  if (!on("zelle") && !on("check") && !on("bank")) return { error: "Tick at least one way for owners to pay." };

  const zelle = on("zelle") ? text("zelle") : null;
  const isEmail = Boolean(zelle?.includes("@"));
  if (on("zelle") && !zelle) return { error: "Enter the email or mobile number your Zelle uses.", field: "zelle" };
  if (zelle && isEmail && !isValidEmail(zelle)) return { error: "This email doesn't look right. Check it for a typo.", field: "zelle" };
  if (on("check") && !text("mailing")) return { error: "Enter the address where owners should mail checks.", field: "mailing" };
  if (on("bank") && !text("routing")) return { error: "Enter the routing number.", field: "routing" };

  const bank = on("bank");
  const fields: Record<string, string | null> = {
    dues_mailing_address: on("check") ? text("mailing") : null,
    dues_routing_number: bank ? text("routing") : null,
    dues_account_number: bank ? text("account") : null,
    dues_zelle_handle: isEmail ? zelle : null,
    dues_zelle_phone: isEmail ? null : zelle,
  };
  const problem = paymentDetailsProblem({
    payee: bank ? text("payee") : null,
    bank: null,
    routing: fields.dues_routing_number,
    account: fields.dues_account_number,
    zelleEmail: fields.dues_zelle_handle,
    zellePhone: fields.dues_zelle_phone,
    mailing: fields.dues_mailing_address,
  });
  if (problem) {
    const field = { dues_payee_name: "payee", dues_routing_number: "routing", dues_account_number: "account", dues_zelle_handle: "zelle", dues_zelle_phone: "zelle", form: "" }[problem.field];
    return { error: problem.message.replace(", or clear the bank transfer section", ""), field };
  }
  if (bank) fields.dues_payee_name = text("payee");
  else fields.dues_bank_name = null;
  if (!zelle) fields.dues_zelle_name = null;
  if (fields.dues_zelle_phone) fields.dues_zelle_phone = formatUsPhone(fields.dues_zelle_phone);
  if (fields.dues_routing_number) fields.dues_routing_number = fields.dues_routing_number.replace(/[\s-]/g, "");

  const ctx = await adminBuilding();
  if (!ctx) return { error: ADMIN_ONLY };
  const { data: saved } = await ctx.supabase.from("associations").select("dues_zelle_handle, dues_zelle_phone").eq("id", ctx.id).limit(1);
  // One box here, two on the settings page: changing one never drops the other.
  const both = saved?.[0]?.dues_zelle_handle && saved[0].dues_zelle_phone;
  if (zelle && both) delete fields[isEmail ? "dues_zelle_phone" : "dues_zelle_handle"];
  const { data, error } = await ctx.supabase.from("associations").update(fields).eq("id", ctx.id).select("id");
  if (error || !data?.length) return { error: TRY_AGAIN };
  revalidatePath("/", "layout");
  redirect("/setup/dues?step=done");
}

/** "Who already owes": what each unit owed, or had as a credit, before Walkup's own dues begin. All of them or none. */
export async function saveUnitBalances(_prev: Result, form: FormData): Promise<Result> {
  const ctx = await adminBuilding();
  if (!ctx) return { error: ADMIN_ONLY };
  const { supabase, id } = ctx;
  const asOf = String(form.get("as_of") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || asOf > buildingTodayIso()) return { error: "Choose a date that isn't in the future.", field: "as_of" };
  const [{ data: units, error: unitsError }, { data: saved, error: savedError }] = await Promise.all([
    supabase.from("units").select("id, label").eq("association_id", id).order("sort_order").order("label"),
    supabase.rpc("unit_starting_balances", { p_association_id: id }),
  ]);
  if (unitsError || savedError || !units) return { error: TRY_AGAIN };
  const has = new Set(((saved ?? []) as { unit_id: string }[]).map((s) => s.unit_id));
  const rows: { unit_id: string; amount: string }[] = [];
  for (const u of units) {
    const raw = form.get(`balance:${u.id}`);
    // Shown but not editable: left as it is.
    if (raw === null) continue;
    const amount = parseUnitBalance(String(raw));
    if (amount === undefined) return { error: `Enter an amount for ${u.label}, like 250 or 250.50.`, field: u.id };
    if (amount) rows.push({ unit_id: u.id, amount: form.get(`kind:${u.id}`) === "credit" ? `-${amount}` : amount });
    else if (has.has(u.id)) rows.push({ unit_id: u.id, amount: "0" });
  }
  if (rows.length > 0) {
    const { error } = await supabase.rpc("set_unit_balances", { p_association_id: id, p_as_of: asOf, p_balances: rows });
    if (error) {
      const unit = units.find((u) => u.label === error.message);
      if (error.hint === "in_use") return { error: `${error.message}'s balance came from an import or has already been paid toward, so it can't be changed here.`, field: unit?.id };
      if (error.hint === "after_dues") return { error: `Walkup already charged ${error.message} dues before that date, so they would be counted twice. Choose an earlier date.`, field: "as_of" };
      if (error.hint === "date_bad") return { error: "Check the date. It should be within the last three years.", field: "as_of" };
      if (error.hint === "account_off") return { error: "A category dues are filed under is switched off. Switch it back on, then try again." };
      if (error.code === "42501") return { error: ADMIN_ONLY };
      console.error("[unit balances]", error.code ?? "-", error.hint ?? "-");
      return { error: TRY_AGAIN };
    }
    revalidatePath("/", "layout");
  }
  redirect("/setup/dues/balances?saved=1");
}
