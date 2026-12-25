import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient, getUser } from "@/lib/supabase/server";
import { WizardFrame } from "@/components/setup/wizard";
import { AnotherBuildingForm } from "./another-building-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set up another building" };

/** Screen 1 of the Building wizard for someone who already has a building. Their first one is made at /onboarding. */
export default async function NewBuildingPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  const supabase = await createClient();
  const { data: existing } = await supabase.from("persons").select("id").eq("auth_user_id", user.id).limit(1);
  if (!existing?.length) redirect("/onboarding");

  return (
    <WizardFrame
      area="Building"
      step={1}
      total={2}
      title="Where is the other building?"
      hint="It gets its own books, owners and plan. The free trial only covers the first building you set up."
      backHref="/account"
    >
      <AnotherBuildingForm />
    </WizardFrame>
  );
}
