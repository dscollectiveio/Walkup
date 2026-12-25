"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient, getUser } from "@/lib/supabase/server";
import { readBuildingAddress } from "@/lib/address/building-address";
import { shortNameFromStreet } from "@/lib/address/short-name";
import { validateBoardContact } from "@/lib/owner/board-contact";

/**
 * Screen 1 of the Building wizard for someone with no building yet: creates it from a name and an address. The short name
 * comes from the street and can be changed later. The legal name is left empty (0112), never copied from the short one.
 */
export async function createBuilding(_prev: unknown, formData: FormData) {
  const fullName = String(formData.get("full_name") ?? "").trim();
  if (!fullName) return { error: "Enter your name." };
  const read = readBuildingAddress(formData);
  if ("error" in read) return { error: read.error };
  const { address } = read;

  const user = await getUser();
  if (!user) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data: associationId, error } = await supabase.rpc("create_association_and_owner", {
    p_legal_name: null,
    p_display_name: shortNameFromStreet(address.street_address),
    p_state_code: address.state_code,
    p_full_name: fullName,
    p_email: user.email ?? null,
  });

  if (error) {
    if (error.code === "23505") {
      return { error: "This email is already used with another building. Sign up with a different email." };
    }
    console.error("create_association_and_owner failed", error);
    return { error: "Your building couldn't be created. Try again." };
  }

  // The new board admin can edit their own association (associations_update). If this save fails the building still
  // exists, so the wizard opens the address screen again instead of moving on as if it had been kept.
  // Owners write to the person who set the building up until the board says otherwise; confirmed when email is turned on.
  const mine = { name: fullName, email: user.email ?? null, phone: null };
  const contact = mine.email && !validateBoardContact(mine) ? { board_contact_name: mine.name, board_contact_email: mine.email } : {};
  let next = "/setup/building";
  if (associationId) {
    // A new account has no authenticator yet, so the address goes through the setup function (0118).
    const { error: setupError } = await supabase.rpc("setup_save_address", {
      p_display_name: shortNameFromStreet(address.street_address),
      p_street: address.street_address, p_city: address.city, p_state: address.state_code, p_postal: address.postal_code, p_county: address.county,
    });
    const { data: saved, error: addressError } = !setupError ? { data: [associationId], error: null } : await supabase.from("associations").update({ ...address, ...contact }).eq("id", associationId as string).select("id");
    if (addressError || !saved?.length) next = "/setup/building?step=address";
  }

  revalidatePath("/", "layout");
  redirect(next);
}
