import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadTaxContext } from "@/app/tax/data";
import { AddMoreDetails, WizardFrame, wizardButton } from "@/components/setup/wizard";
import { buildingTodayIso, longDate } from "@/lib/dates";
import { createClient, getUser } from "@/lib/supabase/server";
import { nextDeadline } from "@/lib/tax/deadlines";
import { DateForm, IdentityForm } from "./forms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set up taxes | Walkup" };

const TOTAL = 2;

/** The Taxes wizard: legal name and EIN, then the incorporation date. Both can wait; the end says what is still missing. */
export default async function TaxesSetupPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  if (!(await getUser())) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase
    .from("associations")
    .select("id, legal_name, incorporated_on, state_code")
    .order("created_at")
    .order("id")
    .limit(1);
  const building = data?.[0];
  if (!building) redirect("/onboarding");
  const { data: isAdmin } = await supabase.rpc("has_role_in", { assoc: building.id, roles: ["board_admin"] });
  if (isAdmin !== true) redirect("/tax");
  const { data: taxIds, error } = await supabase.from("association_tax_ids").select("ein").eq("association_id", building.id).limit(1);
  if (error) throw new Error("Taxes could not be loaded");
  const legalName = (building.legal_name as string | null)?.trim() ?? "";
  const ein = (taxIds?.[0]?.ein as string | null) ?? "";
  const incorporatedOn = (building.incorporated_on as string | null) ?? "";

  const asked = (await searchParams).step;
  const next = !legalName || !ein ? "ein" : !incorporatedOn ? "date" : "done";
  const step = asked === "ein" || asked === "date" || asked === "done" ? asked : next;

  if (step === "ein") {
    return (
      <WizardFrame area="Taxes" step={1} total={TOTAL} title="Who files the taxes?" hint="Tax forms ask for these two. Don't have one handy? Add it later." skipHref="/setup/taxes?step=date">
        <IdentityForm legalName={legalName} ein={ein} />
      </WizardFrame>
    );
  }
  if (step === "date") {
    return (
      <WizardFrame
        area="Taxes"
        step={2}
        total={TOTAL}
        title="When was the association incorporated?"
        hint={
          building.state_code === "IL"
            ? "Your yearly state report is due by this date. You can look it up on the Illinois Secretary of State's website."
            : "Many states set the due date of a yearly report by this date. It is on your articles of incorporation."
        }
        backHref="/setup/taxes?step=ein"
        skipHref="/setup/taxes?step=done"
      >
        <DateForm value={incorporatedOn} max={buildingTodayIso()} />
      </WizardFrame>
    );
  }

  const ctx = await loadTaxContext(supabase, {});
  const due = ctx ? nextDeadline(ctx.deadlines) : null;
  const missing = [
    ...(legalName ? [] : [{ label: "Legal name", href: "/setup/taxes?step=ein" }]),
    ...(ein ? [] : [{ label: "EIN", href: "/setup/taxes?step=ein" }]),
    ...(incorporatedOn ? [] : [{ label: "Incorporation date", href: "/setup/taxes?step=date" }]),
  ];
  return (
    <WizardFrame area="Taxes" total={TOTAL} title={due?.dueOn ? "Your next tax date" : "Taxes are started"}>
      {due?.dueOn ? (
        <div className="rounded-lg border border-line bg-bone p-4">
          <p className="tabular text-[22px] font-bold text-ink">{longDate(due.dueOn)}</p>
          <p className="mt-1 text-[14px] text-ink">{due.name}</p>
          {due.basis === "verified" ? null : <p className="mt-1 text-[13px] text-mute">Walkup&rsquo;s estimate. Check it with your CPA.</p>}
        </div>
      ) : (
        <p className="text-[15px] text-mute">There is no tax date to show yet. Walkup only shows a date it can work out.</p>
      )}
      {missing.length > 0 ? (
        <div className="mt-5">
          <p className="text-[13px] font-semibold text-ink">Not added yet</p>
          <ul>
            {missing.map((m) => (
              <li key={m.label}>
                <Link href={m.href} className="inline-flex min-h-[44px] items-center text-[14px] text-ink underline underline-offset-4 hover:no-underline">{m.label}</Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <Link href="/tax" className={`${wizardButton} mt-6`}>See your tax forms</Link>
      <AddMoreDetails
        items={[
          { label: "Add your tax accountant", href: "/tax" },
          { label: "Contractor W-9s", href: "/repairs?view=contractors" },
        ]}
      />
    </WizardFrame>
  );
}
