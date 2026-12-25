import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AddMoreDetails, WizardFrame, wizardButton } from "@/components/setup/wizard";
import { buildingTodayIso, longDate } from "@/lib/dates";
import { createClient, getUser } from "@/lib/supabase/server";
import { ContactForm, JobsForm } from "./forms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set up maintenance | Walkup" };

const TOTAL = 2;

/** The Maintenance wizard: tick upkeep jobs, then who owners call in an emergency. Done once one job is on the calendar. */
export default async function MaintenanceSetupPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  if (!(await getUser())) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase.from("associations").select("id").order("created_at").order("id").limit(1);
  const building = data?.[0]?.id as string | undefined;
  if (!building) redirect("/onboarding");
  const { data: isBoard } = await supabase.rpc("has_role_in", { assoc: building, roles: ["board_admin", "board_member"] });
  if (isBoard !== true) redirect("/repairs");

  const [tasks, contacts] = await Promise.all([
    supabase.from("upkeep_tasks").select("name, next_due_on").eq("association_id", building).eq("is_active", true).order("next_due_on"),
    supabase.from("building_emergency_contacts").select("name, phone").eq("association_id", building).order("sort_order").limit(1),
  ]);
  if (tasks.error || contacts.error) throw new Error("Maintenance could not be loaded");
  const jobs = (tasks.data ?? []) as { name: string; next_due_on: string }[];
  const contact = contacts.data?.[0] as { name: string; phone: string } | undefined;

  const asked = (await searchParams).step;
  const next = jobs.length === 0 ? "jobs" : !contact ? "contact" : "done";
  const step = asked === "jobs" || asked === "contact" || asked === "done" ? asked : next;

  if (step === "jobs") {
    return (
      <WizardFrame
        area="Maintenance"
        step={1}
        total={TOTAL}
        title="Which jobs does your building need?"
        hint="These are the usual ones for a small building. Untick what doesn't apply."
        skipHref="/setup/maintenance?step=contact"
      >
        <JobsForm existing={jobs.map((j) => j.name)} />
      </WizardFrame>
    );
  }
  if (step === "contact") {
    return (
      <WizardFrame
        area="Maintenance"
        step={2}
        total={TOTAL}
        title="Who should owners call in an emergency?"
        hint={contact ? `${contact.name} is saved. Add another, or skip this.` : "A plumber, a board member or a neighbor. Owners will see this name and number."}
        backHref="/setup/maintenance?step=jobs"
        skipHref="/setup/maintenance?step=done"
      >
        <ContactForm />
      </WizardFrame>
    );
  }

  const today = buildingTodayIso();
  const due = jobs[0];
  return (
    <WizardFrame area="Maintenance" total={TOTAL} title={due ? "Your next upkeep job" : "No upkeep jobs yet"}>
      {due ? (
        <div className="rounded-lg border border-line bg-bone p-4">
          <p className="text-[18px] font-bold text-ink">{due.name}</p>
          <p className="tabular mt-1 text-[14px] text-ink">
            {due.next_due_on < today ? "Was due" : "Due"} {longDate(due.next_due_on)}
          </p>
          {jobs.length > 1 ? <p className="mt-1 text-[13px] text-mute">{jobs.length} jobs are on the calendar.</p> : null}
        </div>
      ) : (
        <p className="text-[15px] text-mute">Tick at least one job and Walkup will tell you when it is due.</p>
      )}
      {due ? null : (
        <Link href="/setup/maintenance?step=jobs" className={`${wizardButton} mt-6`}>Pick jobs</Link>
      )}
      {due ? <Link href="/repairs?view=upkeep" className={`${wizardButton} mt-6`}>See the calendar</Link> : null}
      <AddMoreDetails
        items={[
          { label: "Shutoff locations and more emergency contacts", href: "/repairs/emergency-info" },
          { label: "Add a contractor", href: "/repairs?view=contractors" },
          { label: "Add your own upkeep job", href: "/repairs?view=upkeep" },
        ]}
      />
    </WizardFrame>
  );
}
