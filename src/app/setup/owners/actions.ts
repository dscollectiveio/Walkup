"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient, getUser } from "@/lib/supabase/server";
import { currentAssociationId } from "@/lib/documents/access";
import { OWNER_BEFORE_WALKUP } from "@/lib/building/owner-since";
import { newPeople, readOwnerNames, sameName } from "@/lib/setup/owner-names";

type Result = { error: string } | null;

/**
 * Saves the names typed on "Who owns each unit?". Names only: no email, no sign-in and no role is created here. A unit that
 * already has an owner is never touched, and one that had an earlier owner is left to Building & Owners, which asks when.
 */
export async function saveOwnerNames(_prev: Result, formData: FormData): Promise<Result> {
  const ids = formData.getAll("unit_id").map(String);
  const names = formData.getAll("name").map(String);
  if (ids.length !== names.length || new Set(ids).size !== ids.length) return { error: "Something went wrong. Reload the page and try again." };

  const supabase = await createClient();
  const associationId = await currentAssociationId(supabase);
  if (!associationId) return { error: "No building is visible to you." };
  const { data: isBoard } = await supabase.rpc("has_role_in", { assoc: associationId, roles: ["board_admin", "board_member"] });
  if (isBoard !== true) return { error: "Only the board can add owners." };

  const [units, people, owned] = await Promise.all([
    supabase.from("units").select("id").eq("association_id", associationId),
    supabase.from("persons").select("id, full_name, auth_user_id").eq("association_id", associationId),
    supabase.from("unit_owners").select("unit_id").eq("association_id", associationId),
  ]);
  if (units.error || people.error || owned.error) return { error: "Your units couldn't be loaded. Try again." };
  const known = new Set((units.data ?? []).map((u) => u.id as string));
  const taken = new Set((owned.data ?? []).map((o) => o.unit_id as string));
  if (ids.some((id) => !known.has(id) || taken.has(id))) return { error: "Your units changed in another window. Reload the page." };

  const user = await getUser();
  const me = ((people.data ?? []).find((p) => user && p.auth_user_id === user.id)?.id as string | undefined) ?? null;
  const read = readOwnerNames(ids.map((unitId, i) => ({ unitId, name: names[i] })), (people.data ?? []) as { id: string; full_name: string }[], me);
  if ("error" in read) return read;

  const fresh = newPeople(read.named);
  let added: { id: string; full_name: string }[] = [];
  if (fresh.length) {
    const { data, error } = await supabase
      .from("persons")
      .insert(fresh.map((full_name) => ({ association_id: associationId, full_name })))
      .select("id, full_name");
    if (error || data?.length !== fresh.length) return { error: "The names couldn't be saved. Try again." };
    added = data as { id: string; full_name: string }[];
  }
  // One statement, so every unit gets its owner or none does. Trying again finds the people already added by name.
  const { error } = await supabase.from("unit_owners").insert(
    read.named.map((n) => ({
      association_id: associationId,
      unit_id: n.unitId,
      person_id: n.personId ?? added.find((p) => sameName(p.full_name, n.name))!.id,
      effective_from: OWNER_BEFORE_WALKUP,
    })),
  );
  if (error) return { error: "The names were saved, but not who owns which unit. Try again." };
  revalidatePath("/", "layout");
  redirect("/setup/owners?step=done");
}
