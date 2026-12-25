import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AddMoreDetails, WizardFrame, wizardButton } from "@/components/setup/wizard";
import { aiConfigured } from "@/lib/ai/client";
import { buildingTodayIso, longDate } from "@/lib/dates";
import { daysBetween } from "@/lib/insurance/status";
import { loadInsuranceContext, loadPolicies } from "@/lib/insurance/queries";
import { createClient, getUser } from "@/lib/supabase/server";
import { QuickPolicyForm } from "./forms";

export const dynamic = "force-dynamic";
// The declarations page is read in the background after the upload.
export const maxDuration = 300;
export const metadata: Metadata = { title: "Set up insurance | Walkup" };

/** The Insurance wizard: one screen. Done once a policy has an insurer and a renewal date that has not passed. */
export default async function InsuranceSetupPage({ searchParams }: { searchParams: Promise<{ step?: string; policy?: string }> }) {
  if (!(await getUser())) redirect("/login");
  const supabase = await createClient();
  const ctx = await loadInsuranceContext(supabase);
  if (!ctx) redirect("/onboarding");
  if (!ctx.isBoard) redirect("/insurance");

  const active = (await loadPolicies(supabase, ctx.association.id, ctx.todayIso)).filter((p) => p.status === "active");
  const { step: asked, policy: justAdded } = await searchParams;
  // The one just added, or the next to renew.
  const next = active.find((p) => p.id === justAdded) ?? [...active].filter((p) => !p.renewed).sort((a, b) => a.effective_to.localeCompare(b.effective_to))[0] ?? active[0];

  if (!next || asked === "policy") {
    return (
      <WizardFrame area="Insurance" step={1} total={1} title="When does the building's insurance renew?" hint="That is enough to start. The rest can come later.">
        <QuickPolicyForm aiOn={aiConfigured()} min={buildingTodayIso()} />
      </WizardFrame>
    );
  }

  const daysLeft = daysBetween(ctx.todayIso, next.effective_to);
  const missing = [
    ...(next.coverage_stated === false ? ["Kind of policy"] : []),
    ...(next.effective_from ? [] : ["Start date"]),
    ...(next.annual_premium ? [] : ["Premium"]),
  ];
  return (
    <WizardFrame area="Insurance" total={1} title={daysLeft === 0 ? "Renews today" : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} until renewal`}>
      <div className="rounded-lg border border-line bg-bone p-4">
        <p className="text-[18px] font-bold text-ink">{next.carrier_name}</p>
        <p className="tabular mt-1 text-[14px] text-ink">Renews {longDate(next.effective_to)}</p>
        {missing.length > 0 ? <p className="mt-2 text-[13px] text-mute">Not added yet: {missing.join(", ").toLowerCase()}</p> : null}
      </div>
      <p className="mt-4 text-[14px] text-mute">Walkup reminds your board {next.renewal_reminder_days} days before it renews.</p>
      <Link href="/insurance" className={`${wizardButton} mt-6`}>See your insurance</Link>
      <AddMoreDetails
        items={[
          ...(missing.length > 0 ? [{ label: "Kind of policy, start date and premium", href: `/insurance/policies/${next.id}/edit` }] : []),
          { label: "Year built, roof, stories and construction", href: "/insurance/facts" },
          { label: "Add another policy", href: "/setup/insurance?step=policy" },
          { label: "Tell owners what is covered", href: "/insurance/owner-summary" },
        ]}
      />
    </WizardFrame>
  );
}
