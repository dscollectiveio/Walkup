import "server-only";
import { redirect } from "next/navigation";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface SetupBuilding {
  id: string;
  display_name: string;
  street_address: string | null;
  city: string | null;
  state_code: string | null;
  postal_code: string | null;
  county: string | null;
  units: { id: string; label: string }[];
}

/**
 * The building a brand-new account may set up before two-step (0118): its own, still empty of money and of anyone else.
 * Null for everyone else, who goes through the ordinary tables and their two-step rule.
 */
export async function newBuilding(supabase: Supabase): Promise<SetupBuilding | null> {
  const { data, error } = await supabase.rpc("setup_building");
  return error ? null : ((data as SetupBuilding | null) ?? null);
}

/** No building was readable. Either there is none yet, or this session still has to pass two-step to see it. */
export async function leaveSetup(supabase: Supabase): Promise<never> {
  const { data } = await supabase.rpc("session_is_aal2");
  if (data === true) redirect("/onboarding");
  const { data: me } = await supabase.from("persons").select("id").limit(1);
  redirect(me?.length ? `/account/mfa?next=${encodeURIComponent("/setup/building")}` : "/onboarding");
}
