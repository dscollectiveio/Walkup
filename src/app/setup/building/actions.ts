"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { readBuildingAddress } from "@/lib/address/building-address";
import { shortNameFromStreet } from "@/lib/address/short-name";
import { labelProblem } from "@/lib/setup/units";
import { newBuilding } from "@/lib/setup/building-access";

type Result = { error: string } | null;
const ADMIN_ONLY = "Only a board admin can set up the building.";

/** The building being set up, if the caller is its board admin. The database checks again on every write. */
async function adminBuilding() {
  const supabase = await createClient();
  const fresh = await newBuilding(supabase);
  if (fresh) return { supabase, building: fresh, fresh };
  const { data } = await supabase
    .from("associations")
    .select("id, display_name, street_address, city, state_code, postal_code")
    .order("created_at")
    .order("id")
    .limit(1);
  const building = data?.[0];
  if (!building) return null;
  const { data: isAdmin } = await supabase.rpc("has_role_in", { assoc: building.id, roles: ["board_admin"] });
  return isAdmin === true ? { supabase, building, fresh: null } : null;
}

function refresh() {
  revalidatePath("/", "layout");
}

/** Screen 1, when the building already exists: corrects the address. */
export async function saveAddress(_prev: Result, formData: FormData): Promise<Result> {
  const read = readBuildingAddress(formData);
  if ("error" in read) return { error: read.error };
  const ctx = await adminBuilding();
  if (!ctx) return { error: ADMIN_ONLY };
  const { supabase, building: b, fresh } = ctx;
  const { address: a } = read;

  const moved =
    b.street_address !== a.street_address || b.city !== a.city || b.state_code !== a.state_code || b.postal_code !== a.postal_code;
  // The short name follows the street only while it is still the one Walkup made from it.
  const madeByWalkup = Boolean(b.street_address) && b.display_name === shortNameFromStreet(b.street_address as string);
  if (fresh) {
    const { error } = await supabase.rpc("setup_save_address", {
      p_display_name: madeByWalkup || !b.street_address ? shortNameFromStreet(a.street_address) : b.display_name,
      p_street: a.street_address, p_city: a.city, p_state: a.state_code, p_postal: a.postal_code, p_county: a.county,
    });
    if (error) return { error: "The address couldn't be saved. Try again." };
    refresh();
    redirect("/setup/building?step=units");
  }
  const { data, error } = await supabase
    .from("associations")
    .update({
      ...a,
      ...(madeByWalkup ? { display_name: shortNameFromStreet(a.street_address) } : {}),
      // Old map coordinates are wrong for a new address; contractor search looks them up again.
      ...(moved ? { latitude: null, longitude: null } : {}),
    })
    .eq("id", b.id)
    .select("id");
  if (error || !data?.length) return { error: "The address couldn't be saved. Try again." };
  refresh();
  redirect("/setup/building?step=units");
}

/** Screen 2: adds new units and renames existing ones. It never removes a unit. */
export async function saveUnits(_prev: Result, formData: FormData): Promise<Result> {
  const ids = formData.getAll("unit_id").map(String);
  const labels = formData.getAll("label").map((l) => String(l).trim());
  if (ids.length !== labels.length) return { error: "Something went wrong. Reload the page and try again." };

  const ctx = await adminBuilding();
  if (!ctx) return { error: ADMIN_ONLY };
  const { supabase, building, fresh } = ctx;
  const { data: existing, error: readError } = fresh ? { data: fresh.units.map((u) => ({ ...u, sort_order: 0 })), error: null } : await supabase.from("units").select("id, label, sort_order").eq("association_id", building.id);
  if (readError) return { error: "Your units couldn't be loaded. Try again." };

  const now = new Map((existing ?? []).map((u) => [u.id as string, u.label as string]));
  if (ids.some((id) => id && !now.has(id))) return { error: "Your units changed in another window. Reload the page." };
  // Judge the whole building, including any unit added elsewhere since this screen opened.
  const others = [...now].filter(([id]) => !ids.includes(id)).map(([, label]) => label);
  const problem = labelProblem([...labels, ...others]);
  if (problem) return { error: problem };

  if (fresh) {
    const { error } = await supabase.rpc("setup_save_units", { p_ids: ids.map((id) => id || null), p_labels: labels });
    if (error) return { error: error.code === "23505" ? "Two units have the same name. Change one of them." : "Your units couldn't be saved. Try again." };
    refresh();
    redirect("/setup/building?step=done");
  }

  for (const [i, id] of ids.entries()) {
    if (!id || now.get(id) === labels[i]) continue;
    const { data, error } = await supabase.from("units").update({ label: labels[i] }).eq("id", id).select("id");
    if (error || !data?.length) return { error: `"${labels[i]}" couldn't be saved. Check that no other unit has that name.` };
  }
  const last = Math.max(0, ...(existing ?? []).map((u) => Number(u.sort_order) || 0));
  const added = labels.filter((_, i) => !ids[i]).map((label, i) => ({ association_id: building.id, label, sort_order: last + i + 1 }));
  if (added.length > 0) {
    // One statement, so the new units are all added or none are.
    const { error } = await supabase.from("units").insert(added);
    if (error) return { error: error.code === "23505" ? "One of those units already exists. Reload the page." : "Your units couldn't be saved. Try again." };
  }
  refresh();
  redirect("/setup/building?step=done");
}
