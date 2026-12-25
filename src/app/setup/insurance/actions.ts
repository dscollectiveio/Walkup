"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { buildingTodayIso } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

type Result = { error?: string; field?: string } | null;

/** The insurer and the renewal date are enough to never miss a renewal. The database decides who may save. */
export async function saveQuickPolicy(_prev: Result, form: FormData): Promise<Result> {
  const carrier = String(form.get("carrier") ?? "").trim();
  const renewsOn = String(form.get("renews_on") ?? "").trim();
  const token = String(form.get("token") ?? "");
  if (!carrier) return { error: "Enter the insurance company's name.", field: "carrier" };
  if (carrier.length > 200) return { error: "That name is too long.", field: "carrier" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(renewsOn)) return { error: "Enter the renewal date.", field: "renews_on" };
  if (renewsOn < buildingTodayIso()) return { error: "That date has passed. Enter the date the current policy renews.", field: "renews_on" };
  if (!/^[0-9a-f-]{36}$/i.test(token)) return { error: "Reload the page and try again." };

  const supabase = await createClient();
  const { data: building } = await supabase.from("associations").select("id").order("created_at").order("id").limit(1);
  const id = building?.[0]?.id as string | undefined;
  if (!id) return { error: "Add your building first." };
  const { data, error } = await supabase.rpc("quick_add_policy", { p_association_id: id, p_carrier: carrier, p_renews_on: renewsOn, p_client_token: token });
  if (error) {
    if (error.code === "42501") return { error: "Only a board member can save a policy." };
    if (error.code === "22023") return { error: error.message };
    return { error: "That couldn't be saved. Try again." };
  }
  for (const path of ["/", "/insurance", "/setup/insurance"]) revalidatePath(path);
  redirect(`/setup/insurance?step=done${typeof data === "string" ? `&policy=${data}` : ""}`);
}
