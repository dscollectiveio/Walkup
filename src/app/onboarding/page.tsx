import { redirect } from "next/navigation";
import { createClient, getUser } from "@/lib/supabase/server";
import { WizardFrame } from "@/components/setup/wizard";
import { createBuilding } from "./actions";
import { BuildingAddressForm } from "./create-building-form";

export const dynamic = "force-dynamic";

/**
 * Screen 1 of the Building wizard for someone with no building yet; screen 2 is /setup/building.
 * Reached from "Set up my building" on /welcome by a signed-in person with no persons row anywhere; an authenticator is not
 * needed yet (docs/specs/two-step-at-bank.md). Self-redirects home if that
 * stops being true, same pattern account/mfa/page.tsx already uses for "the
 * thing this page exists to fix no longer applies."
 */
export default async function OnboardingPage() {
  const user = await getUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("persons")
    .select("id")
    .eq("auth_user_id", user.id)
    .limit(1);
  if (existing && existing.length > 0) redirect("/");

  return (
    <WizardFrame area="Building" step={1} total={2} title="Where is your building?" backHref="/welcome" exitHref={null}>
      <BuildingAddressForm action={createBuilding} askName />
    </WizardFrame>
  );
}
