import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient, getUser } from "@/lib/supabase/server";
import { AddMoreDetails, WizardFrame, wizardButton } from "@/components/setup/wizard";
import { money } from "@/components/ui";
import { buildingTodayIso } from "@/lib/dates";
import { dueOnFor, ordinal, periodStartsThrough } from "@/lib/dues/installments";
import { hasWayToPay } from "@/lib/dues/payment-details";
import { connectConfigProblem } from "@/lib/payments/connect";
import { duesStep, EVERY, isPlanFrequency, monthLabel, startMonths, type PlanFrequency } from "@/lib/setup/dues";
import { AmountForm } from "./amount-form";
import { DayForm } from "./day-form";
import { PayForm } from "./pay-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set up dues | Walkup" };

const TOTAL = 3;

/** The Dues wizard: how much, which day, how owners pay, then each unit's dues. Nothing here charges anyone. */
export default async function DuesSetupPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  if (!(await getUser())) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase
    .from("associations")
    .select(
      "id, display_name, legal_name, street_address, city, state_code, postal_code, dues_due_day, dues_payee_name, dues_routing_number, dues_account_number, dues_zelle_handle, dues_zelle_phone, dues_mailing_address",
    )
    .order("created_at")
    .order("id")
    .limit(1);
  const building = data?.[0];
  if (!building) redirect("/onboarding");
  const { data: isAdmin } = await supabase.rpc("has_role_in", { assoc: building.id, roles: ["board_admin"] });
  if (isAdmin !== true) redirect("/dues");

  const today = buildingTodayIso();
  const [{ data: units, error: unitsError }, { data: schedules, error: schedulesError }, { count: banks }] = await Promise.all([
    supabase.from("units").select("id, label").eq("association_id", building.id).order("sort_order").order("label"),
    supabase
      .from("assessment_schedules")
      .select("unit_id, frequency, total_amount, starts_on, ends_on")
      .eq("association_id", building.id)
      .eq("is_special", false)
      .or(`ends_on.is.null,ends_on.gte.${today}`)
      .order("starts_on"),
    supabase.from("bank_connections").select("id", { count: "exact", head: true }).eq("association_id", building.id).neq("status", "disconnected"),
  ]);
  if (unitsError || schedulesError) throw new Error("Dues could not be loaded");
  if (units.length === 0) redirect("/setup/building?step=units");
  // One schedule for the whole building already charges every unit; plans per unit would charge them twice.
  if (schedules.some((s) => s.unit_id === null)) redirect("/dues/settings");

  const planOf = new Map(schedules.filter((s) => s.ends_on === null && isPlanFrequency(s.frequency)).map((s) => [s.unit_id as string, s]));
  const wayToPay = hasWayToPay(building);
  const next = duesStep({ amounts: planOf.size, wayToPay });
  const asked = (await searchParams).step;
  const step = asked === "amount" || ((asked === "day" || asked === "pay") && planOf.size > 0) ? asked : next;
  const dueDay = Number(building.dues_due_day ?? 1);

  if (step === "amount") {
    return (
      <WizardFrame area="Dues" step={1} total={TOTAL} title="How much does each unit pay?" hint="Regular dues only. Late fees and special assessments can wait.">
        <AmountForm
          units={units.map((u) => {
            const plan = planOf.get(u.id);
            return { id: u.id, label: u.label, amount: plan ? Number(plan.total_amount).toFixed(2).replace(/\.00$/, "") : "", frequency: (plan?.frequency as PlanFrequency) ?? null };
          })}
          months={startMonths(today)}
          thisMonth={`${today.slice(0, 7)}-01`}
        />
      </WizardFrame>
    );
  }
  if (step === "day") {
    return (
      <WizardFrame area="Dues" step={2} total={TOTAL} title="Which day are dues due?" hint="The same day for every owner. Most buildings use the 1st." backHref="/setup/dues?step=amount">
        <DayForm day={dueDay} />
      </WizardFrame>
    );
  }
  if (step === "pay") {
    const cityLine = [building.city, [building.state_code, building.postal_code].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    return (
      <WizardFrame area="Dues" step={3} total={TOTAL} title="How do owners pay?" hint="Tick every way you accept. Owners see this on their payment page." backHref="/setup/dues?step=day">
        <PayForm
          saved={{
            zelle: building.dues_zelle_handle ?? building.dues_zelle_phone ?? "",
            mailing: building.dues_mailing_address ?? "",
            routing: building.dues_routing_number ?? "",
            account: building.dues_account_number ?? "",
          }}
          payee={building.dues_payee_name ?? building.legal_name ?? ""}
          address={building.street_address ? [building.legal_name ?? building.display_name, building.street_address, cityLine].filter(Boolean).join("\n") : ""}
        />
      </WizardFrame>
    );
  }

  const thisMonth = `${today.slice(0, 7)}-01`;
  const monthEnd = `${today.slice(0, 7)}-28`;
  const rows = units.map((u) => {
    const plan = planOf.get(u.id);
    const frequency = plan?.frequency as PlanFrequency | undefined;
    const due = plan && frequency ? periodStartsThrough(frequency, plan.starts_on, plan.ends_on, monthEnd).includes(thisMonth) : false;
    return { id: u.id, label: u.label, amount: plan ? Number(plan.total_amount) : null, frequency, due };
  });
  const dueNow = rows.filter((r) => r.due);
  const total = dueNow.reduce((sum, r) => sum + Math.round((r.amount ?? 0) * 100), 0) / 100;

  return (
    <WizardFrame area="Dues" total={TOTAL} title="Dues are set up" hint="Nothing has been charged or sent to owners." backHref="/setup/dues?step=pay">
      <div className="rounded-lg bg-fill p-4">
        <p className="text-[13px] text-mute">Dues for {monthLabel(thisMonth)}</p>
        <p className="text-[30px] font-bold leading-tight tabular-nums text-ink">{money(total)}</p>
        <p className="mt-0.5 text-[13px] text-mute">
          {dueNow.length > 0 ? `Due ${monthLabel(thisMonth).split(" ")[0]} ${Number(dueOnFor("monthly", thisMonth, dueDay).slice(8))}` : `Nothing is due this month. Dues are due on the ${ordinal(dueDay)}.`}
        </p>
        <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
          {rows.map((r) => (
            <li key={r.id} className="flex items-baseline justify-between gap-4 text-[14px] text-ink">
              <span className="min-w-0 break-words">{r.label}</span>
              {r.amount === null || !r.frequency ? (
                <span className="shrink-0 text-mute">Not added yet</span>
              ) : (
                <span className="shrink-0 tabular-nums">
                  {money(r.amount)} <span className="text-mute">{EVERY[r.frequency].per}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 text-[14px] leading-relaxed text-mute">Who has paid and who owes shows up once bank deposits are matched to units.</p>
      <div className="mt-6">
        {banks ? (
          <Link href="/dues" className={wizardButton}>Match deposits to units</Link>
        ) : (
          <Link href="/setup/bank" className={wizardButton}>Next: connect your bank</Link>
        )}
        <p className="mt-1 text-center">
          <Link href="/" className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-ink underline underline-offset-4 hover:no-underline">Go to Home</Link>
        </p>
      </div>
      <AddMoreDetails
        items={[
          { label: "Owner names", href: "/setup/owners" },
          { label: "Who already owes", href: "/setup/dues/balances" },
          { label: "Late fees", href: "/dues/settings#late-fees" },
          { label: "Remind owners by email", href: "/dues/settings#email-status" },
          ...(connectConfigProblem() ? [] : [{ label: "Online payments", href: "/dues/settings#online-payments" }]),
        ]}
      />
    </WizardFrame>
  );
}
