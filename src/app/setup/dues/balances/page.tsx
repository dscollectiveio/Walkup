import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient, getUser } from "@/lib/supabase/server";
import { WizardFrame, wizardButton } from "@/components/setup/wizard";
import { money } from "@/components/ui";
import { buildingTodayIso, longDate } from "@/lib/dates";
import { balancesAsOf, type UnitBalance } from "@/lib/setup/dues";
import { BalancesForm } from "./balances-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Who already owes | Walkup" };

/** From the Dues setup's "Add more details": what each unit owed, or had as a credit, before Walkup's own dues begin. */
export default async function UnitBalancesPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  if (!(await getUser())) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase.from("associations").select("id").order("created_at").order("id").limit(1);
  const id = data?.[0]?.id as string | undefined;
  if (!id) redirect("/onboarding");
  const { data: isAdmin } = await supabase.rpc("has_role_in", { assoc: id, roles: ["board_admin"] });
  if (isAdmin !== true) redirect("/dues");

  const [unitsRes, savedRes, chargeRes, planRes] = await Promise.all([
    supabase.from("units").select("id, label").eq("association_id", id).order("sort_order").order("label"),
    supabase.rpc("unit_starting_balances", { p_association_id: id }),
    supabase.from("assessment_charges").select("due_on").eq("association_id", id).eq("charge_type", "assessment").is("waived_at", null).is("written_off_at", null).order("due_on").limit(1),
    supabase.from("assessment_schedules").select("starts_on").eq("association_id", id).eq("is_special", false).order("starts_on").limit(1),
  ]);
  if (unitsRes.error || savedRes.error || chargeRes.error || planRes.error) throw new Error("Balances could not be loaded");
  if (!unitsRes.data.length) redirect("/setup/building?step=units");

  const saved = new Map(((savedRes.data ?? []) as { unit_id: string; amount: string; as_of: string; locked: boolean }[]).map((s) => [s.unit_id, s]));
  const units: UnitBalance[] = unitsRes.data.map((u) => {
    const s = saved.get(u.id);
    const n = Number(s?.amount ?? 0);
    return { id: u.id, label: u.label, amount: n === 0 ? "" : Math.abs(n).toFixed(2), credit: n < 0, asOf: s?.as_of ?? null, locked: s?.locked ?? false };
  });
  const today = buildingTodayIso();
  const asOf =
    units.find((u) => u.asOf && !u.locked)?.asOf ??
    balancesAsOf(today, (chargeRes.data[0]?.due_on as string | undefined) ?? null, (planRes.data[0]?.starts_on as string | undefined) ?? null);

  if ((await searchParams).saved) {
    const listed = units.filter((u) => u.amount);
    return (
      <WizardFrame area="Dues" total={1} title={listed.length ? "Starting balances saved" : "Nobody owed anything"} hint="Walkup adds every charge and payment after this date to these.">
        {listed.length ? (
          <ul className="divide-y divide-line rounded-lg border border-line px-4">
            {listed.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 py-3 text-[15px]">
                <span className="min-w-0 break-words font-semibold text-ink">{u.label}</span>
                <span className="figures text-right text-ink">
                  {money(Number(u.amount))} <span className="text-[13px] text-mute">{u.credit ? "credit" : "owed"} on {longDate(u.asOf ?? asOf)}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-6">
          <Link href="/dues" className={wizardButton}>See where every unit stands</Link>
          <p className="mt-1 text-center">
            <Link href="/setup/dues/balances" className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-ink underline underline-offset-4 hover:no-underline">Change these</Link>
          </p>
        </div>
      </WizardFrame>
    );
  }

  return (
    <WizardFrame
      area="Dues"
      step={1}
      total={1}
      title="Did anyone already owe?"
      hint="Enter what each unit owed before Walkup started charging dues, or had paid ahead. Leave a unit blank if it was even."
      backHref="/setup/dues"
      exitHref="/dues"
    >
      <BalancesForm units={units} asOf={asOf} today={today} />
      <p className="mt-5 text-[13px] text-mute">
        Have a spreadsheet? <Link href="/building/import/new?kind=opening_units" className="text-ink underline underline-offset-4">Upload it instead</Link>
      </p>
    </WizardFrame>
  );
}
