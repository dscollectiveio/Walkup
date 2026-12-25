import { Card, Empty } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { connectConfigProblem } from "@/lib/payments/connect";
import { dueDaySentence } from "@/lib/dues/installments";
import { currentPeriodStart, periodLabel, type DuesFrequency } from "@/lib/dues/period";
import { DuesScheduleCard, type ScheduleView } from "./dues-schedule-card";
import { DueDayForm, LateFeeRuleForm, OneOffChargeForm } from "./charge-forms";
import { EditPaymentDetailsButton } from "./edit-payment-button";
import { MaskedAccount } from "./masked-account";
import { OnlinePaymentsPanel, type OnlinePaymentsStatus } from "./online-payments-panel";
import { PaymentInstructionsForm } from "./payment-instructions-form";
import { SectionHeading } from "./section-heading";
import { buildingTodayIso } from "@/lib/dates";

/**
 * Everything a board sets up once and rarely touches: how owners pay (with the due day and Stripe),
 * late fees and one-off charges, and the building-wide dues schedules. Lives on the Settings tab so
 * Collections stays the page a board member opens weekly.
 */
export async function DuesSetupCards({ returnNotice }: { returnNotice: string | null }) {
  const supabase = await createClient();
  const { data: associations } = await supabase
    .from("associations")
    .select(
      "id, legal_name, dues_payee_name, dues_bank_name, dues_account_number, dues_routing_number, dues_zelle_handle, dues_zelle_phone, dues_zelle_name, dues_payment_notes, dues_mailing_address, dues_late_fee_amount, dues_late_fee_grace_days",
    )
    .limit(1);
  const association = associations?.[0];
  if (!association) return null;
  // Read on its own so a database without the column (0100) still shows the page; the due day then reads as 1.
  const { data: dueDayRows } = await supabase.from("associations").select("dues_due_day").eq("id", association.id).limit(1);
  const dueDay = Math.min(28, Math.max(1, Number(dueDayRows?.[0]?.dues_due_day ?? 1)));
  const todayKey = buildingTodayIso();
  const today = new Date(`${todayKey}T00:00:00`);

  const [{ data: isAdminRes }, { data: paymentAccount }, { data: units }, { data: scheduleRows }] = await Promise.all([
    supabase.rpc("has_role_in", { assoc: association.id, roles: ["board_admin"] }),
    supabase
      .from("association_payment_accounts")
      .select("charges_enabled, payouts_enabled")
      .eq("association_id", association.id)
      .is("disconnected_at", null)
      .maybeSingle(),
    supabase.from("units").select("id, label, sort_order").order("sort_order"),
    supabase
      .from("assessment_schedules")
      .select("id, name, frequency, allocation_method, total_amount, starts_on, ends_on, unit_id")
      .eq("is_special", false)
      .is("unit_id", null)
      .order("starts_on", { ascending: false }),
  ]);
  const isBoardAdmin = isAdminRes === true;
  const unitList = units ?? [];

  const scheduleIds = (scheduleRows ?? []).map((s) => s.id);
  const { data: periodCharges } =
    scheduleIds.length > 0
      ? await supabase.from("assessment_charges").select("schedule_id, period_start").in("schedule_id", scheduleIds)
      : { data: [] as { schedule_id: string | null; period_start: string }[] };
  const schedules: ScheduleView[] = (scheduleRows ?? []).map((s) => {
    const frequency = s.frequency as DuesFrequency;
    const periodStart = currentPeriodStart(frequency, today, s.starts_on, s.ends_on);
    return {
      id: s.id,
      name: s.name,
      frequency: s.frequency,
      allocation_method: s.allocation_method,
      total_amount: Number(s.total_amount ?? 0),
      starts_on: s.starts_on,
      periodStart,
      periodLabel: periodStart ? periodLabel(frequency, periodStart) : null,
      chargedUnits: periodStart ? (periodCharges ?? []).filter((c) => c.schedule_id === s.id && c.period_start === periodStart).length : 0,
    };
  });

  const hasPaymentInfo = Boolean(
    association.dues_payee_name || association.dues_account_number || association.dues_zelle_handle || association.dues_zelle_phone || association.dues_mailing_address,
  );
  const onlineStatus: OnlinePaymentsStatus = !paymentAccount
    ? "off"
    : paymentAccount.charges_enabled && paymentAccount.payouts_enabled
      ? "ready"
      : "pending";
  const onlineParam = returnNotice;

  return (
    <>
      <Card
        navy
        title="How owners pay"
        action={isBoardAdmin ? <EditPaymentDetailsButton /> : undefined}
        hint={
          onlineStatus === "ready"
            ? "Owners can pay online by bank transfer, or from their own bank by bill pay, Zelle or check."
            : "Owners pay from their own bank by bill pay, Zelle or check."
        }
      >
    <>
      {isBoardAdmin ? (
        <div className="mb-5 border-b border-line pb-5">
          <DueDayForm dueDay={dueDay} />
        </div>
      ) : null}
      <SectionHeading id="manual-payments-title" icon="mail" title="Manual payments">
        <span className="rounded-full bg-fill px-2.5 py-0.5 text-[12px] font-medium text-mute">Bill pay, Zelle or check</span>
      </SectionHeading>
      <div className="mt-3" />
      {!hasPaymentInfo ? (
        isBoardAdmin ? null : <Empty>The board hasn&rsquo;t added payment details yet.</Empty>
      ) : (
        <dl className="grid gap-x-6 gap-y-3 break-words text-[13px] sm:grid-cols-2">
          {association.dues_payee_name ? (
            <div>
              <dt className="text-[11px] text-mute">Payee name</dt>
              <dd className="figures text-ink">{association.dues_payee_name}</dd>
            </div>
          ) : null}
          {association.dues_bank_name ? (
            <div>
              <dt className="text-[11px] text-mute">Bank</dt>
              <dd className="text-ink">{association.dues_bank_name}</dd>
            </div>
          ) : null}
          {association.dues_account_number ? (
            <div>
              <dt className="text-[11px] text-mute">Account number</dt>
              <dd className="text-ink"><MaskedAccount value={association.dues_account_number} /></dd>
            </div>
          ) : null}
          {association.dues_routing_number ? (
            <div>
              <dt className="text-[11px] text-mute">Routing number</dt>
              <dd className="figures text-ink">{association.dues_routing_number}</dd>
            </div>
          ) : null}
          {association.dues_zelle_handle ? (
            <div>
              <dt className="text-[11px] text-mute">Zelle email</dt>
              <dd className="text-ink">{association.dues_zelle_handle}</dd>
            </div>
          ) : null}
          {association.dues_zelle_phone ? (
            <div>
              <dt className="text-[11px] text-mute">Zelle phone</dt>
              <dd className="figures text-ink">{association.dues_zelle_phone}</dd>
            </div>
          ) : null}
          {association.dues_zelle_name && (association.dues_zelle_handle || association.dues_zelle_phone) ? (
            <div>
              <dt className="text-[11px] text-mute">Name shown in Zelle</dt>
              <dd className="text-ink">{association.dues_zelle_name}</dd>
            </div>
          ) : null}
          {association.dues_mailing_address ? (
            <div>
              <dt className="text-[11px] text-mute">Mail checks to</dt>
              <dd className="whitespace-pre-wrap text-ink">{association.dues_mailing_address}</dd>
            </div>
          ) : null}
          {isBoardAdmin ? null : (
            <div className="sm:col-span-2">
              <dt className="text-[11px] text-mute">When dues are due</dt>
              <dd className="text-ink">{dueDaySentence(dueDay)}</dd>
            </div>
          )}
          {association.dues_payment_notes ? (
            <div className="sm:col-span-2">
              <dt className="text-[11px] text-mute">Notes</dt>
              <dd className="text-ink">{association.dues_payment_notes}</dd>
            </div>
          ) : null}
        </dl>
      )}
      {isBoardAdmin ? (
        <div className="mt-4">
          <PaymentInstructionsForm
            legalName={association.legal_name}
            instructions={{
              dues_payee_name: association.dues_payee_name,
              dues_bank_name: association.dues_bank_name,
              dues_account_number: association.dues_account_number,
              dues_routing_number: association.dues_routing_number,
              dues_zelle_handle: association.dues_zelle_handle,
              dues_zelle_phone: association.dues_zelle_phone,
              dues_zelle_name: association.dues_zelle_name,
              dues_payment_notes: association.dues_payment_notes,
              dues_mailing_address: association.dues_mailing_address,
            }}
          />
        </div>
      ) : null}
      {onlineStatus !== "off" || (isBoardAdmin && !connectConfigProblem()) ? (
        <OnlinePaymentsPanel
          status={onlineStatus}
          canManage={isBoardAdmin}
          configProblem={isBoardAdmin ? connectConfigProblem() : null}
          returnNotice={onlineParam ?? null}
        />
      ) : null}
    </>
      </Card>

      <div id="late-fees" className="scroll-mt-20">
      <Card navy title="Late fees and one-off charges" hint="Proposed or typed by a board member, then posted like any other charge. Check your bylaws first.">
        <div className="space-y-4">
          {isBoardAdmin ? (
            <div>
              <LateFeeRuleForm
                amount={association.dues_late_fee_amount === null ? null : Number(association.dues_late_fee_amount)}
                graceDays={association.dues_late_fee_grace_days}
              />
            </div>
          ) : null}
          <div className="border-t border-line pt-4">
            <OneOffChargeForm units={unitList.map((u) => ({ id: u.id, label: u.label }))} />
          </div>
        </div>
      </Card>
      </div>

      {schedules.length > 0 ? <DuesScheduleCard schedules={schedules} unitCount={unitList.length} canManage={isBoardAdmin} /> : null}
    </>
  );
}
