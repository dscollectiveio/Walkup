"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { buildingTodayIso } from "@/lib/dates";
import { EIN_HELP, formatEin } from "@/lib/tax/ein";

type Result = { error?: string; field?: string } | null;
const ADMIN_ONLY = "Only a board admin can set up taxes.";
const TRY_AGAIN = "That couldn't be saved. Try again.";

async function adminBuilding() {
  const supabase = await createClient();
  const { data } = await supabase.from("associations").select("id").order("created_at").order("id").limit(1);
  const id = data?.[0]?.id as string | undefined;
  if (!id) return null;
  const { data: isAdmin } = await supabase.rpc("has_role_in", { assoc: id, roles: ["board_admin"] });
  return isAdmin === true ? { supabase, id } : null;
}

function revalidate() {
  for (const path of ["/", "/tax", "/building", "/setup/taxes"]) revalidatePath(path);
}

/** Screen 1. Either answer alone is saved; an empty box never wipes what is on file. */
export async function saveTaxIdentity(_prev: Result, form: FormData): Promise<Result> {
  const ctx = await adminBuilding();
  if (!ctx) return { error: ADMIN_ONLY };
  const legalName = String(form.get("legal_name") ?? "").trim();
  const rawEin = String(form.get("ein") ?? "").trim();
  if (!legalName && !rawEin) return { error: "Enter the legal name, the EIN, or both. You can also skip this for now." };
  if (legalName.length > 200) return { error: "That name is too long.", field: "legal_name" };
  const ein = rawEin ? formatEin(rawEin) : null;
  if (rawEin && !ein) return { error: EIN_HELP, field: "ein" };

  if (legalName) {
    const { data, error } = await ctx.supabase.from("associations").update({ legal_name: legalName }).eq("id", ctx.id).select("id");
    if (error || !data?.length) return { error: TRY_AGAIN };
  }
  if (ein) {
    const { error } = await ctx.supabase
      .from("association_tax_ids")
      .upsert({ association_id: ctx.id, ein, updated_at: new Date().toISOString() }, { onConflict: "association_id" });
    if (error) return { error: legalName ? "The name was saved, but the EIN wasn't. Try again." : TRY_AGAIN, field: "ein" };
  }
  revalidate();
  redirect("/setup/taxes?step=date");
}

/** Screen 2. */
export async function saveIncorporationDate(_prev: Result, form: FormData): Promise<Result> {
  const ctx = await adminBuilding();
  if (!ctx) return { error: ADMIN_ONLY };
  const day = String(form.get("incorporated_on") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < "1800-01-01" || day > buildingTodayIso()) {
    return { error: "Enter the date the association was incorporated. It can't be in the future.", field: "incorporated_on" };
  }
  const { data, error } = await ctx.supabase.from("associations").update({ incorporated_on: day }).eq("id", ctx.id).select("id");
  if (error || !data?.length) return { error: TRY_AGAIN };
  revalidate();
  redirect("/setup/taxes?step=done");
}
