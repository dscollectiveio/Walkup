"use client";

import { UnitTimeline } from "./unit-timeline";
import type { UnitStatus } from "@/lib/dues/unit-status";
import { useActionState, useCallback, useEffect, useState, useTransition } from "react";
import { recordReserveContribution, removePropertyManager, saveDuesPlan, savePropertyManager, setMainContact } from "./actions";
import { FREQUENCY_WORDS, PLAN_FREQUENCIES, perPeriodCents } from "@/lib/dues/plan";
import { moneyToCents } from "@/lib/format/money-input";
import { MoneyInput } from "@/components/money-input";
import { SETUP_DUES_EVENT } from "./setup-dues-event";

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);

/** What the card shows about a unit's Additional Agreed Assessment this year. */
export interface AdditionalView {
  /** The agreed amount, or the charge's amount when it is required. */
  agreedCents: number | null;
  /** Required means it has been charged to the unit for this year. */
  required: boolean;
  /** The day it is charged: the charge's due date once charged, else the scheduled day. Null when voluntary. */
  dueOn: string | null;
  /** Contributions, payments applied to it, and extra dues rolled over. */
  givenCents: number;
  /** 0 to 100, for the bar. */
  pct: number;
  /** Extra regular dues that rolled over into it. */
  rolledOverCents: number;
  /** Given voluntarily on its own (not counting roll-over). */
  voluntaryGivenCents: number;
}

/** A unit's property manager and who Walkup's email goes to for the unit. */
export interface ManagerView {
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  main: "owner" | "manager";
}

export type { UnitStatus };

export interface UnitPlan {
  annualCents: number;
  frequency: (typeof PLAN_FREQUENCIES)[number];
  note: string | null;
  /** The first installment's period start, YYYY-MM-DD. */
  startsOn: string;
}

/** What the bar along the bottom of a row shows. */
export interface UnitBar {
  paidCents: number;
  chargedCents: number;
  /** More was paid this year than was charged. */
  overpaid: boolean;
  /** Of an overpayment, the credit that came from last year. */
  carriedCents: number;
  carriedYear: string;
}

const monthDay = (iso: string, withYear = false) =>
  new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", withYear ? { month: "short", day: "numeric", year: "numeric" } : { month: "short", day: "numeric" });

const UNIT_OPEN_EVENT = "walkup:unit-open";

const field =
  "figures h-11 w-full rounded-md border border-line-strong bg-paper px-2 text-right text-[16px] text-ink sm:h-9 sm:text-[13px]";
const primary =
  "inline-flex h-11 items-center whitespace-nowrap sm:h-8 rounded-md bg-ink px-3 text-[12px] font-medium text-paper transition-colors hover:bg-ink-mid focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass disabled:opacity-50";
const quiet =
  "inline-flex h-11 items-center whitespace-nowrap sm:h-8 rounded-md border border-line-strong px-3 text-[12px] font-medium text-ink transition-colors hover:bg-fill";

/**
 * One unit as its own card in "Where every unit stands": who and where it
 * stands (passed in from the page), the dues plan, the voluntary annual
 * reserve contribution, and the year's progress along the bottom, the full
 * width of the card. Editing the plan keeps the bar in step as the yearly
 * amount is typed.
 */
export function UnitCard({
  unitId,
  label,
  ownerName,
  ownerNoEmail,
  status,
  bar,
  suggestedStart,
  plan,
  canEdit,
  year,
  todayKey,
  isAdmin,
  additional,
  manager,
  ownerEmail,
}: {
  unitId: string;
  /** The unit's name, e.g. "Unit 3". */
  label: string;
  ownerName: string | null;
  /** The owner has no email on file. */
  ownerNoEmail: boolean;
  /** The one status on the right of the row, from the two buckets (past due, due soon) and nothing else. */
  status: UnitStatus;
  /** This year's charges and how much is paid. Null when the unit has no charges this year: no bar. */
  bar: UnitBar | null;
  /** For a unit whose dues stopped: the month after its last charge, as "YYYY-MM", offered as the new plan's first month. */
  suggestedStart: string | null;
  plan: UnitPlan | null;
  canEdit: boolean;
  /** The calendar year shown, e.g. "2026". */
  year: string;
  todayKey: string;
  /** Only a board admin can make an Additional Agreed Assessment required. */
  isAdmin: boolean;
  additional: AdditionalView;
  manager: ManagerView | null;
  /** The owner's email, for showing who the main contact is. */
  ownerEmail: string | null;
}) {
  const [open, setOpen] = useState(false);
  // One unit open at a time: opening this one tells the others to close.
  useEffect(() => {
    const onOther = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== unitId) setOpen(false);
    };
    window.addEventListener(UNIT_OPEN_EVENT, onOther);
    return () => window.removeEventListener(UNIT_OPEN_EVENT, onOther);
  }, [unitId]);
  const announceOpen = useCallback(() => window.dispatchEvent(new CustomEvent(UNIT_OPEN_EVENT, { detail: unitId })), [unitId]);
  const [showManager, setShowManager] = useState(false);
  const [editingPlan, setEditingPlan] = useState(false);
  const [mode, setMode] = useState<"voluntary" | "required">("voluntary");
  const [editingManager, setEditingManager] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactBusy, startContact] = useTransition();
  const [managerState, managerAction, managerPending] = useActionState(savePropertyManager, null);
  const [prevManager, setPrevManager] = useState(managerState);
  if (managerState !== prevManager) {
    setPrevManager(managerState);
    if (managerState && "ok" in managerState) setEditingManager(false);
  }
  const managerHasEmail = !!manager && (manager.email ?? "").trim() !== "";
  const choose = (main: "owner" | "manager") =>
    startContact(async () => {
      setContactError(null);
      const r = await setMainContact(unitId, main);
      if ("error" in r) setContactError(r.error);
    });
  const [recording, setRecording] = useState(false);
  const [annual, setAnnual] = useState(plan ? String(plan.annualCents / 100) : "");
  const [frequency, setFrequency] = useState<UnitPlan["frequency"]>(plan?.frequency ?? "monthly");

  const [planState, planAction, planPending] = useActionState(saveDuesPlan, null);
  const [prevPlan, setPrevPlan] = useState(planState);
  if (planState !== prevPlan) {
    setPrevPlan(planState);
    if (planState && "ok" in planState) setEditingPlan(false);
  }
  const [giveState, giveAction, givePending] = useActionState(recordReserveContribution, null);
  const [prevGive, setPrevGive] = useState(giveState);
  if (giveState !== prevGive) {
    setPrevGive(giveState);
    if (giveState && "ok" in giveState) setRecording(false);
  }

  const annualCents = editingPlan ? moneyToCents(annual) : (plan?.annualCents ?? 0);
  const preview = annualCents > 0 ? perPeriodCents(annualCents, frequency) : 0;
  const agreed = additional.agreedCents;
  const hasAdditional = agreed !== null && agreed > 0;
  const lastDay = `${year}-12-31`;
  /** One panel at a time under the buttons: opening one closes the other and any form left half open. */
  const openPanel = (which: "plan" | "manager") => {
    const next = { plan: which === "plan" && !editingPlan, manager: which === "manager" && !showManager };
    setEditingPlan(next.plan);
    setShowManager(next.manager);
    setEditingManager(false);
    setRecording(false);
  };
  const textLink = "inline-flex min-h-[44px] items-center text-[13px] font-medium text-ink underline underline-offset-2 hover:text-ink-mid sm:min-h-0";
  /** Open the row with the dues plan editor showing: the "Set up" link and the summary line's link. */
  const openSetup = () => {
    announceOpen();
    setOpen(true);
    setEditingPlan(true);
    setShowManager(false);
  };
  useEffect(() => {
    const onSetup = (e: Event) => {
      if ((e as CustomEvent<string>).detail === unitId) {
        announceOpen();
        setOpen(true);
        setEditingPlan(true);
        setShowManager(false);
      }
    };
    window.addEventListener(SETUP_DUES_EVENT, onSetup);
    return () => window.removeEventListener(SETUP_DUES_EVENT, onSetup);
  }, [unitId, announceOpen]);

  return (
    <article id={`unit-${unitId}`} className="flex flex-col border-b border-line bg-paper">
      {/* One row: the whole row opens it. The Remind button and the Set up link stop that click. */}
      <div
        onClick={() => {
          if (!open) announceOpen();
          setOpen((v) => !v);
        }}
        className="cursor-pointer px-1 py-3 hover:bg-fill/40 sm:px-2"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
            className="flex min-h-[44px] min-w-0 items-center gap-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass sm:min-h-0"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className={`shrink-0 text-mute transition-transform ${open ? "rotate-90" : ""}`}>
              <path d="M4 2l4 4-4 4" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="shrink-0 text-[15px] font-bold text-ink">{label}</span>
            <span className="hidden min-w-0 truncate text-[13px] text-mute sm:inline">
              {ownerName ?? "no owner on file"}
              {ownerName && ownerNoEmail ? " · no email" : ""}
            </span>
          </button>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
            <StatusText status={status} onSetup={canEdit ? openSetup : undefined} />
          </div>
        </div>
        <p className="mt-0.5 pl-6 text-[13px] text-mute sm:hidden">
          {ownerName ?? "no owner on file"}
          {ownerName && ownerNoEmail ? " · no email" : ""}
        </p>
        {bar ? (
          <div className="mt-1.5 flex flex-col gap-1 pl-6 sm:flex-row sm:items-center sm:gap-3">
            <div
              className="h-1 flex-1 overflow-hidden rounded-full bg-line"
              role="img"
              aria-label={bar.overpaid ? `${money(bar.paidCents)} paid, ${money(bar.chargedCents)} charged` : `${money(bar.paidCents)} of ${money(bar.chargedCents)} paid this year`}
            >
              <div className="h-full rounded-full bg-good" style={{ width: `${Math.min(100, bar.chargedCents > 0 ? (bar.paidCents / bar.chargedCents) * 100 : 0)}%` }} />
            </div>
            <span className="figures whitespace-nowrap text-[12px] text-mute sm:text-right">
              {bar.overpaid ? (
                <>
                  {money(bar.paidCents)} paid · {money(bar.chargedCents)} charged
                  {bar.carriedCents > 0 ? <span className="block text-mute-soft sm:inline"> · includes {money(bar.carriedCents)} credit from {bar.carriedYear}</span> : null}
                </>
              ) : (
                <>
                  {money(bar.paidCents)} of {money(bar.chargedCents)} paid this year
                </>
              )}
            </span>
          </div>
        ) : null}
      </div>

      {open ? (
      <>
      <div className="flex-1 p-4 md:p-5">
        <div className="space-y-2 text-[13px]">
          <p className="text-ink">
            {plan ? (
              <>
                <span className="figures">{money(plan.annualCents)}</span> a year, {FREQUENCY_WORDS[plan.frequency]} (
                <span className="figures">{money(perPeriodCents(plan.annualCents, plan.frequency))}</span>) since {monthDay(plan.startsOn, plan.startsOn.slice(0, 4) !== todayKey.slice(0, 4))}
              </>
            ) : (
              <span className="text-mute">No dues plan yet</span>
            )}
            {canEdit ? (
              <>
                <span aria-hidden="true" className="mx-1 hidden text-mute sm:inline">·</span>
                <button type="button" onClick={() => openPanel("plan")} aria-expanded={editingPlan} className={textLink}>
                  {plan ? "Edit dues" : "Set up dues"}
                </button>
              </>
            ) : null}
          </p>
          {hasAdditional || additional.givenCents > 0 ? (
            <p className="figures text-mute">
              Extra reserve contribution {money(hasAdditional ? (agreed as number) : additional.givenCents)}
              {hasAdditional && additional.dueOn ? `, due ${monthDay(additional.dueOn)}` : !hasAdditional ? ` given in ${year}` : ""}
            </p>
          ) : null}
          <p>
            <button type="button" onClick={() => openPanel("manager")} aria-expanded={showManager} className={textLink}>
              Who pays
            </button>
          </p>
          <UnitTimeline unitId={unitId} canMark={canEdit} />
        </div>

        <div className="mt-4 space-y-4">

        {/* Dues plan and the extra reserve contribution: one form, opened by "Edit dues" */}
        {editingPlan ? (
        <div className="border-t border-line pt-4">
            <form action={planAction} className="space-y-4">
              <input type="hidden" name="unit_id" value={unitId} />
              <div>
                <h4 className="text-[13px] font-bold text-ink">{plan ? "Edit the dues plan" : "Set the dues plan"}</h4>
                <p className="mt-0.5 text-[12px] text-mute">
                  Charges already in the books stay as they are. Months between the first month and today that were never charged are added the next time you press Charge what&rsquo;s due.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block text-[12px] font-medium text-ink">
                  Dues for the year
                  <MoneyInput
                    name="annual_amount"
                    defaultValue={plan ? plan.annualCents / 100 : null}
                    onValueChange={setAnnual}
                    placeholder="$5,400"
                    autoFocus
                    className="figures mt-1 block h-11 w-full rounded-md border border-line-strong bg-paper px-3 text-right text-[16px] text-ink sm:text-[14px]"
                  />
                </label>
                <label className="block text-[12px] font-medium text-ink">
                  How often they pay
                  <select
                    name="frequency"
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as UnitPlan["frequency"])}
                    className="mt-1 block h-11 w-full rounded-md border border-line-strong bg-paper px-3 text-[16px] text-ink sm:text-[14px]"
                  >
                    {PLAN_FREQUENCIES.map((f) => (
                      <option key={f} value={f}>
                        {FREQUENCY_WORDS[f]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-[12px] font-medium text-ink">
                  First month charged
                  <input
                    type="month"
                    name="starts_month"
                    defaultValue={plan ? plan.startsOn.slice(0, 7) : (suggestedStart ?? "")}
                    min={`${year}-01`}
                    className="mt-1 block h-11 w-full rounded-md border border-line-strong bg-paper px-3 text-[16px] text-ink sm:text-[14px]"
                  />
                </label>
                <label className="block text-[12px] font-medium text-ink">
                  Note <span className="font-normal text-mute-soft">(optional)</span>
                  <input
                    name="note"
                    defaultValue={plan?.note ?? ""}
                    placeholder="includes parking spot"
                    className="mt-1 block h-11 w-full rounded-md border border-line-strong bg-paper px-3 text-[16px] text-ink sm:text-[14px]"
                  />
                </label>
              </div>

              {additional.required ? (
                <p className="text-[12px] text-mute">
                  The extra reserve contribution of <span className="figures">{money(agreed as number)}</span> is required this year and already charged. Record a payment to apply to it.
                </p>
              ) : (
                <fieldset className="space-y-3 border-t border-line pt-4">
                  <legend className="text-[12px] font-bold text-ink">Extra reserve contribution</legend>
                  <p className="text-[12px] text-mute">
                    An extra amount this unit puts toward the reserve each year, on top of dues. Voluntary means nothing is owed. Required is charged to the unit on the due date below, never before. Leave the amount blank for none.
                  </p>
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="block min-w-[9rem] flex-1 text-[11px] text-mute">
                      Amount for {year}
                      <MoneyInput name="agreed_amount" defaultValue={hasAdditional ? (agreed as number) / 100 : null} placeholder="$500" className={`${field} mt-0.5 block`} />
                    </label>
                    {isAdmin ? (
                      <>
                        <input type="hidden" name="mode" value={mode} />
                        <div role="radiogroup" aria-label="Voluntary or required" className="flex items-center gap-4 pb-2 text-[12px] text-ink">
                          <label className="flex min-h-[44px] items-center gap-1.5 sm:min-h-0">
                            <input type="radio" checked={mode === "voluntary"} onChange={() => setMode("voluntary")} /> Voluntary
                          </label>
                          <label className="flex min-h-[44px] items-center gap-1.5 sm:min-h-0">
                            <input type="radio" checked={mode === "required"} onChange={() => setMode("required")} /> Required
                          </label>
                        </div>
                        {mode === "required" ? (
                          <label className="block text-[11px] text-mute">
                            Due on
                            <input
                              type="date"
                              name="due_on"
                              defaultValue={additional.dueOn ?? lastDay}
                              min={todayKey}
                              max={lastDay}
                              required
                              className="mt-0.5 block h-11 rounded-md border border-line-strong bg-paper px-2 text-[16px] text-ink sm:h-9 sm:text-[13px]"
                            />
                          </label>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </fieldset>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={planPending} className={primary}>
                  {planPending ? "Saving…" : "Save"}
                </button>
                <button type="button" onClick={() => setEditingPlan(false)} className="h-11 px-2 text-[12px] text-mute hover:underline sm:h-8 sm:px-0">
                  Cancel
                </button>
                <span className="figures text-[13px] text-mute">{preview > 0 ? `That is ${money(preview)} ${FREQUENCY_WORDS[frequency]}.` : ""}</span>
              </div>
              {planState && "error" in planState ? <p className="text-[12px] text-bad-text">{planState.error}</p> : null}
            </form>

            {!additional.required ? (
              <div className="mt-4 border-t border-line pt-4">
                {recording ? (
                  <form action={giveAction} className="flex flex-wrap items-end gap-3">
                    <input type="hidden" name="unit_id" value={unitId} />
                    <label className="block min-w-[9rem] flex-1 text-[11px] text-mute">
                      Amount given
                      <MoneyInput name="contribution_amount" placeholder="$250" required autoFocus className={`${field} mt-0.5 block`} />
                    </label>
                    <label className="block text-[11px] text-mute">
                      Date received
                      <input
                        type="date"
                        name="received_on"
                        defaultValue={todayKey}
                        required
                        className="mt-0.5 block h-11 rounded-md border border-line-strong bg-paper px-2 text-[16px] text-ink sm:h-9 sm:text-[13px]"
                      />
                    </label>
                    <button type="submit" disabled={givePending} className={primary}>
                      {givePending ? "Recording…" : "Record"}
                    </button>
                    <button type="button" onClick={() => setRecording(false)} className="h-11 px-2 text-[12px] text-mute hover:underline sm:h-8 sm:px-0">
                      Cancel
                    </button>
                    <p className="w-full text-[11px] text-mute-soft">
                      Goes to the reserve fund as extra reserve contribution income for this unit. For a check, cash, or money already in the reserve
                      account. If the bank feed already shows this deposit, don&rsquo;t record it here too.
                    </p>
                    {giveState && "error" in giveState ? <p className="w-full text-[11px] text-bad-text">{giveState.error}</p> : null}
                  </form>
                ) : (
                  <button type="button" onClick={() => setRecording(true)} className={quiet}>
                    Record a contribution
                  </button>
                )}
              </div>
            ) : null}
        </div>
        ) : null}

        {/* Property manager and the main contact, opened by its button */}
        {showManager ? (
        <div className="border-t border-line pt-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="min-w-0 text-[13px]">
              <div className="text-[11px] font-medium uppercase tracking-wide text-mute">Who pays</div>
              {manager ? (
                <div className="mt-0.5 space-y-0.5">
                  <div className="text-ink">
                    {manager.name}
                    {manager.company ? <span className="text-mute"> · {manager.company}</span> : null}
                  </div>
                  <div className="text-[12px] text-mute">
                    {manager.email ? (
                      <a href={`mailto:${manager.email}`} className="break-all underline underline-offset-2 hover:text-ink">
                        {manager.email}
                      </a>
                    ) : (
                      <span className="text-warning-text">no email yet</span>
                    )}
                    {manager.phone ? (
                      <>
                        {" · "}
                        <a href={`tel:${manager.phone.replace(/[^\d+]/g, "")}`} className="underline underline-offset-2 hover:text-ink">
                          {manager.phone}
                        </a>
                      </>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div className="mt-0.5 text-mute-soft">none</div>
              )}
            </div>
            {canEdit && !editingManager ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setEditingManager(true)} className={quiet}>
                  {manager ? "Edit" : "Add a property manager"}
                </button>
                {manager ? (
                  <button
                    type="button"
                    disabled={contactBusy}
                    onClick={() =>
                      startContact(async () => {
                        setContactError(null);
                        const r = await removePropertyManager(unitId);
                        if ("error" in r) setContactError(r.error);
                      })
                    }
                    className={quiet}
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {editingManager ? (
            <form action={managerAction} className="mt-3 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="unit_id" value={unitId} />
              <label className="block text-[11px] text-mute">
                Name
                <input name="manager_name" defaultValue={manager?.name ?? ""} required autoFocus className="mt-0.5 block h-11 w-full rounded-md border border-line-strong bg-paper px-2 text-[16px] text-ink sm:h-9 sm:text-[13px]" />
              </label>
              <label className="block text-[11px] text-mute">
                Company <span className="text-mute-soft">(optional)</span>
                <input name="manager_company" defaultValue={manager?.company ?? ""} className="mt-0.5 block h-11 w-full rounded-md border border-line-strong bg-paper px-2 text-[16px] text-ink sm:h-9 sm:text-[13px]" />
              </label>
              <label className="block text-[11px] text-mute">
                Email
                <input name="manager_email" type="email" defaultValue={manager?.email ?? ""} className="mt-0.5 block h-11 w-full rounded-md border border-line-strong bg-paper px-2 text-[16px] text-ink sm:h-9 sm:text-[13px]" />
              </label>
              <label className="block text-[11px] text-mute">
                Phone <span className="text-mute-soft">(optional)</span>
                <input name="manager_phone" type="tel" defaultValue={manager?.phone ?? ""} className="mt-0.5 block h-11 w-full rounded-md border border-line-strong bg-paper px-2 text-[16px] text-ink sm:h-9 sm:text-[13px]" />
              </label>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <button type="submit" disabled={managerPending} className={primary}>
                  {managerPending ? "Saving…" : "Save"}
                </button>
                <button type="button" onClick={() => setEditingManager(false)} className="h-11 px-2 text-[12px] text-mute hover:underline sm:h-8 sm:px-0">
                  Cancel
                </button>
                <p className="text-[11px] text-mute-soft">
                  The manager has no sign-in. Nothing goes to them until you make them the main contact below.
                </p>
              </div>
              {managerState && "error" in managerState ? <p className="text-[11px] text-bad-text sm:col-span-2">{managerState.error}</p> : null}
            </form>
          ) : null}

          {manager ? (
            <div className="mt-3">
              <div className="text-[11px] font-medium uppercase tracking-wide text-mute">Main contact</div>
              <div role="radiogroup" aria-label="Main contact" className="mt-1 inline-flex rounded-full border border-line bg-paper p-0.5">
                {(["owner", "manager"] as const).map((who) => {
                  const active = manager.main === who;
                  const blocked = who === "manager" && !managerHasEmail;
                  return (
                    <button
                      key={who}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={!canEdit || contactBusy || blocked}
                      onClick={() => !active && choose(who)}
                      className={`inline-flex min-h-[44px] items-center rounded-full sm:min-h-[36px] px-4 text-[12px] font-medium transition-colors duration-300 disabled:cursor-not-allowed ${
                        active ? "bg-ink text-paper" : "text-mute hover:text-ink disabled:opacity-50"
                      }`}
                    >
                      {who === "owner" ? "Owner" : "Property manager"}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[11px] text-mute-soft">
                {manager.main === "manager"
                  ? `Walkup's emails for this unit (reminders, statements, announcements) go to ${manager.name}, and drafts open to them. They don't go to the owner.`
                  : `Walkup's emails for this unit go to the owner${ownerEmail ? ` (${ownerEmail})` : ""}. Choose the property manager to send them there instead.`}
                {!managerHasEmail ? " Add the manager's email to choose them." : ""}
              </p>
              {contactError ? <p className="mt-1 text-[11px] text-bad-text">{contactError}</p> : null}
            </div>
          ) : null}
        </div>
        ) : null}

        </div>
      </div>

      </>
      ) : null}
    </article>
  );
}

/** The one status on the right of a row. Past due is brick, a credit is green, a due date is navy. */
function StatusText({ status, onSetup }: { status: UnitStatus; onSetup?: () => void }) {
  switch (status.kind) {
    case "paid_up":
      return <span className="whitespace-nowrap text-[13px] text-mute">Paid up</span>;
    case "due_soon":
      return (
        <span className="figures whitespace-nowrap text-[13px] font-medium text-ink">
          {money(status.cents)} due {status.dueLabel}
        </span>
      );
    case "past_due":
      return <span className="figures whitespace-nowrap text-[13px] font-semibold text-bad">{money(status.cents)} past due</span>;
    case "not_charged":
      return <span className="whitespace-nowrap text-[13px] font-medium text-warning-text">Dues not charged yet</span>;
    case "pending":
      return <span className="figures whitespace-nowrap text-[13px] text-mute">{money(status.pendingCents)} payment pending</span>;
    case "partial_pending":
      return (
        <span className="figures whitespace-nowrap text-[13px] text-mute">
          <span className={status.overdue ? "font-semibold text-bad" : "font-medium text-ink"}>
            {money(status.remainingCents)} {status.overdue ? "past due" : `due ${status.dueLabel}`}
          </span>
          {" · "}
          {money(status.pendingCents)} pending
        </span>
      );
    case "credit":
      return <span className="figures whitespace-nowrap text-[13px] font-medium text-good-text">{money(status.cents)} credit</span>;
    case "dues_stopped":
      return (
        <span className="whitespace-nowrap text-[13px] font-medium text-warning-text">
          Dues stopped after {status.afterLabel}
          {onSetup ? (
            <>
              {" · "}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSetup();
                }}
                className="underline underline-offset-2 hover:text-ink"
              >
                Set up dues
              </button>
            </>
          ) : null}
        </span>
      );
    case "no_dues":
      return (
        <span className="whitespace-nowrap text-[13px] text-mute">
          No dues set up
          {onSetup ? (
            <>
              {" · "}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSetup();
                }}
                className="underline underline-offset-2 hover:text-ink"
              >
                Set up
              </button>
            </>
          ) : null}
        </span>
      );
  }
}
