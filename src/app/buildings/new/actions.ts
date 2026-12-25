"use server";

import { createClient } from "@/lib/supabase/server";
import { readBuildingAddress } from "@/lib/address/building-address";
import { shortNameFromStreet } from "@/lib/address/short-name";

/** Sets up another building for someone who has one. The page then switches to it, which loads the app again. */
export async function createAnotherBuilding(_prev: unknown, formData: FormData): Promise<{ id: string } | { error: string }> {
  const read = readBuildingAddress(formData);
  if ("error" in read) return { error: read.error };
  const { address } = read;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_another_building", {
    p_display_name: shortNameFromStreet(address.street_address),
    p_street: address.street_address, p_city: address.city, p_state: address.state_code, p_postal: address.postal_code, p_county: address.county,
  });
  if (error || typeof data !== "string") {
    if (error?.hint === "already_here" || error?.code === "42501" || error?.code === "22023") return { error: error.message };
    console.error("create_another_building failed", error?.code);
    return { error: "Your building couldn't be created. Try again." };
  }
  return { id: data };
}
