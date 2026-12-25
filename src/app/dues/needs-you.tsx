"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { markSentByHand, prepareReminders } from "./email-actions";
import { SETUP_DUES_EVENT } from "./setup-dues-event";
import { addUnitCharge, chargeDueNow, chargeDuesPeriod, confirmDepositAsDues, dismissPaymentReport, markDepositNotDues, markDepositsNotDues } from "./actions";

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export interface UnitOption {
  id: string;
  label: string;
  ownerName: string | null;
  ownerEmail: string | null;
  /** Who a draft is addressed to when that is not the owner (the property manager as main contact). */
  contactName?: string | null;
}

export interface DepositEntry {
  bankTransactionId: string;
  description: string;
  postedOn: string;
  amountCents: number;
  suggestedUnitId: string | null;
  reason: string | null;
  /** An owner's report this deposit appears to settle. */
  reportId: string | null;
}

export type NeedsYouItem =
  | { kind: "charge_all"; unitsLeft: number; installments: number; totalCents: number; periodWords: string; currentOnly: boolean }
  | { kind: "charge"; scheduleId: string; periodLabel: string; unitsLeft: number; amountCents: number }
  | {
      kind: "deposit_group";
      payerKey: string;
      payer: string;
      /** Oldest first. */
      deposits: DepositEntry[];
    }
  | {
      kind: "report";
      reportId: string;
      unitId: string;
      amountCents: number;
      paidOn: string;
      method: string;
      note: string | null;
    }
  | { kind: "dues_stopped"; unitId: string; label: string; sinceLabel: string }
  | { kind: "late_fee"; unitId: string; periodLabel: string; daysOverdue: number; amountCents: number; periodStart: string }
  | {
      kind: "remind";
      unitId: string;
      label: string;
      ownerName: string | null;
      overdueCents: number;
      daysOverdue: number;
      lastReminderOn: string | null;
      /** A reminder drafted but not yet marked as sent. */
      draft: { id: string; on: string } | null;
      remindersSent: number;
      /** A reminder can go now. When false, `why` says why not. */
      canRemind: boolean;
      why: string | null;
      /** Set on the last reminder line only: how reminders go out. */
      email: { line: string; href: string; linkText: string } | null;
    };

const METHOD_WORDS: Record<string, string> = {
  zelle: "by Zelle",
  check: "by check",
  cash: "in cash",
  bank_transfer: "by bank transfer",
  other: "another way",
};

const btnPrimary =
  "inline-flex h-11 items-center rounded-md bg-ink px-3 text-[12px] font-medium text-paper hover:bg-ink-mid disabled:opacity-50 sm:h-8";
// Every button on this card is the same navy with white text.
const btnGhost = btnPrimary;
const link = "inline-flex min-h-[44px] items-center text-[12px] text-mute sm:min-h-0 underline-offset-2 hover:text-ink hover:underline";

/**
 * One decision per line, one button per decision. Everything here is a
 * person confirming something the page noticed; nothing applies itself.
 */
const GROUPS_SHOWN = 5;

export function NeedsYou({ items, units }: { items: NeedsYouItem[]; units: UnitOption[] }) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [showAllGroups, setShowAllGroups] = useState(false);
  const [pending, start] = useTransition();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const unitById = new Map(units.map((u) => [u.id, u]));
  const router = useRouter();

  const hide = (key: string) => setHidden((h) => new Set(h).add(key));
  const run = (key: string, fn: () => Promise<{ error?: string; warning?: string }>) => {
    setBusyKey(key);
    setErrors((e) => ({ ...e, [key]: "" }));
    start(async () => {
      const result = await fn();
      setBusyKey(null);
      if (result.error) setErrors((e) => ({ ...e, [key]: result.error as string }));
      else if (result.warning) setErrors((e) => ({ ...e, [key]: result.warning as string }));
      else hide(key);
    });
  };

  const live = items.filter((it) => !hidden.has(keyOf(it)));
  const groupCount = live.filter((it) => it.kind === "deposit_group").length;
  const groupKeys = live.filter((it) => it.kind === "deposit_group").map(keyOf);
  const visible = live.filter((it) => it.kind !== "deposit_group" || showAllGroups || groupKeys.indexOf(keyOf(it)) < GROUPS_SHOWN);
  if (visible.length === 0) return null;
  const lastGroupIndex = visible.map((it) => it.kind).lastIndexOf("deposit_group");

  return (
    <ul className="divide-y divide-line">
      {visible.map((it, index) => {
        // Only the first decision is filled; the rest are outlined so one thing leads.
        const btnMain = index === 0 || it.kind === "remind" ? btnPrimary : btnGhost;
        const key = keyOf(it);
        const busy = pending && busyKey === key;
        const err = errors[key];
        return (
          <li key={key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            {it.kind === "charge_all" ? (
              <>
                <div className="min-w-0 text-[13px]">
                  <span className="font-medium text-ink">
                    {it.currentOnly
                      ? `${it.periodWords} dues aren’t charged yet`
                      : "Dues aren’t charged yet"}
                  </span>
                  <span className="ml-2 text-mute">
                    {it.unitsLeft} unit{it.unitsLeft === 1 ? "" : "s"}
                    {it.currentOnly ? "" : ` · ${it.installments} installment${it.installments === 1 ? "" : "s"}`} · {money(it.totalCents)}
                  </span>
                </div>
                <button type="button" disabled={busy} onClick={() => run(key, () => chargeDueNow())} className={btnMain}>
                  {busy ? "Charging…" : "Charge what's due"}
                </button>
              </>
            ) : null}

            {it.kind === "charge" ? (
              <>
                <div className="min-w-0 text-[13px]">
                  <span className="font-medium text-ink">{it.periodLabel} dues aren&rsquo;t charged yet</span>
                  <span className="ml-2 text-mute">
                    {it.unitsLeft} unit{it.unitsLeft === 1 ? "" : "s"} · {money(it.amountCents)} each
                  </span>
                </div>
                <button type="button" disabled={busy} onClick={() => run(key, () => chargeDuesPeriod(it.scheduleId))} className={btnMain}>
                  {busy ? "Charging…" : `Charge ${it.periodLabel}`}
                </button>
              </>
            ) : null}

            {it.kind === "dues_stopped" ? (
              <>
                <div className="min-w-0 text-[13px]">
                  <span className="font-medium text-ink">
                    {it.label} · No dues charged since {it.sinceLabel}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    document.getElementById(`unit-${it.unitId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                    window.dispatchEvent(new CustomEvent(SETUP_DUES_EVENT, { detail: it.unitId }));
                  }}
                  className={btnMain}
                >
                  Set up dues
                </button>
              </>
            ) : null}

            {it.kind === "deposit_group" ? (
              <DepositGroup item={it} units={units} primaryClass={btnMain} onGone={() => hide(key)} />
            ) : null}

            {it.kind === "report" ? (
              <ReportLine
                item={it}
                unit={unitById.get(it.unitId) ?? null}
                busy={busy}
                onDismiss={(note) => run(key, () => dismissPaymentReport(it.reportId, note))}
                onLater={() => hide(key)}
              />
            ) : null}

            {it.kind === "late_fee" ? (
              <>
                <div className="min-w-0 text-[13px]">
                  <span className="font-medium text-ink">
                    {unitById.get(it.unitId)?.label ?? "A unit"} is {it.daysOverdue} days late on {it.periodLabel}
                  </span>
                  <span className="ml-2 text-mute">late fee would be {money(it.amountCents)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      run(key, () =>
                        addUnitCharge({
                          unitId: it.unitId,
                          amount: it.amountCents / 100,
                          kind: "late_fee",
                          periodStart: it.periodStart,
                          memo: `Late fee: ${it.periodLabel} dues`,
                        }),
                      )
                    }
                    className={btnMain}
                  >
                    {busy ? "Adding…" : `Add the ${money(it.amountCents)} fee`}
                  </button>
                  <button type="button" onClick={() => hide(key)} className={link}>
                    Skip this time
                  </button>
                </div>
              </>
            ) : null}

            {it.kind === "remind" ? (
              <>
                <div className="min-w-0 text-[13px]">
                  <div className="font-medium text-bad">
                    {it.label}
                    {it.ownerName ? ` · ${it.ownerName}` : ""} · {money(it.overdueCents)} past due
                  </div>
                  <div className="text-[12px] text-mute">
                    {it.daysOverdue} day{it.daysOverdue === 1 ? "" : "s"} overdue ·{" "}
                    {it.draft ? (
                      <>
                        Reminder drafted {day(it.draft.on)} ·{" "}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setBusyKey(key);
                            start(async () => {
                              const res = await markSentByHand(it.draft!.id);
                              setBusyKey(null);
                              if ("error" in res) setErrors((e) => ({ ...e, [key]: res.error }));
                              else router.refresh();
                            });
                          }}
                          className="text-ink underline underline-offset-2 disabled:opacity-50"
                        >
                          Mark as sent
                        </button>
                      </>
                    ) : it.lastReminderOn ? (
                      `Last reminder ${day(it.lastReminderOn)}`
                    ) : (
                      "Never reminded"
                    )}
                    {it.remindersSent >= 2 ? " · Consider a call." : ""}
                  </div>
                  {it.canRemind ? null : it.why ? <div className="text-[12px] text-mute">{it.why}</div> : null}
                </div>
                <div className="flex flex-col items-start gap-1.5 sm:items-end">
                  {it.canRemind ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setBusyKey(key);
                        setErrors((e) => ({ ...e, [key]: "" }));
                        start(async () => {
                          const res = await prepareReminders({ unitIds: [it.unitId] });
                          if ("error" in res) {
                            setBusyKey(null);
                            setErrors((e) => ({ ...e, [key]: res.error }));
                          } else router.push(`/dues/send/${res.batchId}`);
                        });
                      }}
                      className={btnMain}
                    >
                      {busy ? "Preparing…" : it.lastReminderOn ? "Send another reminder" : "Send a first reminder"}
                    </button>
                  ) : null}
                  {it.email ? (
                    <div className="mt-1.5 text-[12px] text-mute sm:text-right">
                      {it.email.line}{" "}
                      <Link href={it.email.href} className="text-ink underline underline-offset-2">
                        {it.email.linkText}
                      </Link>
                    </div>
                  ) : null}
                </div>
              </>
            ) : null}

            {err ? <p className="w-full text-[12px] text-bad-text">{err}</p> : null}
            {index === lastGroupIndex && groupCount > GROUPS_SHOWN ? (
              <button type="button" onClick={() => setShowAllGroups((v) => !v)} className={`${link} w-full`}>
                {showAllGroups ? "Show fewer" : `Show all ${groupCount}`}
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function keyOf(it: NeedsYouItem): string {
  switch (it.kind) {
    case "charge_all":
      return "charge_all";
    case "charge":
      return `charge:${it.scheduleId}`;
    case "deposit_group":
      return `deposits:${it.payerKey}`;
    case "report":
      return `report:${it.reportId}`;
    case "dues_stopped":
      return `stopped:${it.unitId}`;
    case "late_fee":
      return `fee:${it.unitId}:${it.periodStart}`;
    case "remind":
      return `remind:${it.unitId}`;
  }
}

/** "Not dues" for some deposits, then the one-click offer to remember the payer. */
function NotDuesControl({
  payer,
  ids,
  disabled,
  onGone,
}: {
  payer: string;
  ids: string[];
  disabled: boolean;
  onGone: () => void;
}) {
  const [phase, setPhase] = useState<"idle" | "asking">("idle");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (phase === "asking") {
    return (
      <span className="flex flex-wrap items-center gap-2 text-[12px] text-ink">
        Always for &ldquo;{payer}&rdquo;?
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await markDepositNotDues({ bankTransactionId: ids[0], always: true });
              if (res.error) setError(res.error);
              else onGone();
            })
          }
          className={btnGhost}
        >
          Yes
        </button>
        <button type="button" disabled={pending} onClick={onGone} className={btnGhost}>
          No
        </button>
        {error ? <span className="text-bad-text">{error}</span> : null}
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={disabled || pending}
        onClick={() =>
          start(async () => {
            const res = await markDepositsNotDues({ ids });
            if (res.error) setError(res.error);
            else setPhase("asking");
          })
        }
        className={btnGhost}
      >
        {pending ? "Saving…" : "Not dues"}
      </button>
      {error ? <span className="text-[12px] text-bad-text">{error}</span> : null}
    </span>
  );
}

const unitSelect =
  "h-11 max-w-full rounded-md border border-line-strong bg-paper px-2 text-[16px] text-ink sm:h-8 sm:text-[12px]";

function DepositGroup({
  item,
  units,
  primaryClass,
  onGone,
}: {
  item: Extract<NeedsYouItem, { kind: "deposit_group" }>;
  units: UnitOption[];
  primaryClass: string;
  onGone: () => void;
}) {
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const rows = item.deposits.filter((d) => !gone.has(d.bankTransactionId));
  const suggestions = new Set(rows.map((d) => d.suggestedUnitId ?? ""));
  const common = suggestions.size === 1 ? ([...suggestions][0] || "") : "";
  const [unitId, setUnitId] = useState(common);
  if (rows.length === 0) return null;

  const total = rows.reduce((t, d) => t + d.amountCents, 0);
  const same = rows.every((d) => d.amountCents === rows[0].amountCents);
  const first = rows[0].postedOn;
  const last = rows[rows.length - 1].postedOn;
  const n = rows.length;
  const unit = units.find((u) => u.id === unitId);
  const suggested = units.find((u) => u.id === common);
  const why = [...new Set(rows.map((d) => d.reason))];

  const postAll = () => {
    setError(null);
    start(async () => {
      for (const d of rows) {
        const res = await confirmDepositAsDues({ bankTransactionId: d.bankTransactionId, unitId, reportId: d.reportId });
        if (res.error) {
          setError(res.error);
          return;
        }
        setGone((g) => new Set(g).add(d.bankTransactionId));
      }
      onGone();
    });
  };

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 text-[13px]">
          <div>
            <span className="font-medium text-ink">{item.payer}</span>
            <span className="text-ink">
              {" · "}
              {same ? `${n} deposit${n === 1 ? "" : "s"} of ${money(rows[0].amountCents)}` : `${n} deposits · ${money(total)}`}
            </span>
          </div>
          <div className="text-[12px] text-mute">{first === last ? day(first) : `${day(first)} to ${day(last)}`}</div>
          {suggested ? (
            <div className="text-[12px] text-mute">
              Looks like <span className="font-medium text-ink">{suggested.label}</span>
              {suggested.ownerName ? ` (${suggested.ownerName})` : ""}
              {why.length === 1 && why[0] ? `, ${why[0]}` : ""}.
            </div>
          ) : null}
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <select value={unitId} onChange={(e) => setUnitId(e.target.value)} aria-label={`Unit for ${item.payer}`} className={`${unitSelect} w-full sm:w-auto`}>
            <option value="">Choose a unit…</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
                {u.ownerName ? ` · ${u.ownerName}` : ""}
              </option>
            ))}
          </select>
          {unitId ? (
            <button type="button" disabled={pending} onClick={postAll} className={primaryClass}>
              {pending ? "Posting…" : `Post ${n === 1 ? "as dues" : `${n} as dues`}${unit ? ` to ${unit.label}` : ""}`}
            </button>
          ) : null}
          <NotDuesControl payer={item.payer} ids={rows.map((d) => d.bankTransactionId)} disabled={pending} onGone={onGone} />
        </div>
      </div>
      {n > 1 || rows[0].suggestedUnitId ? (
        <button type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded} className={`${link} mt-1`}>
          {expanded ? "Hide the individual deposits" : "Review one by one"}
        </button>
      ) : null}
      {error ? <p className="mt-1 text-[12px] text-bad-text">{error}</p> : null}
      {expanded ? (
        <ul className="mt-2 divide-y divide-line border-t border-line pl-3">
          {rows.map((d) => (
            <li key={d.bankTransactionId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
              <DepositRow
                item={d}
                payer={item.payer}
                units={units}
                onGone={() => setGone((g) => new Set(g).add(d.bankTransactionId))}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function DepositRow({
  item,
  payer,
  units,
  onGone,
}: {
  item: DepositEntry;
  payer: string;
  units: UnitOption[];
  onGone: () => void;
}) {
  const [unitId, setUnitId] = useState(item.suggestedUnitId ?? "");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const suggested = units.find((u) => u.id === item.suggestedUnitId);
  const post = (id: string) => {
    setError(null);
    start(async () => {
      const res = await confirmDepositAsDues({ bankTransactionId: item.bankTransactionId, unitId: id, reportId: item.reportId });
      if (res.error) setError(res.error);
      else onGone();
    });
  };
  return (
    <>
      <div className="min-w-0 text-[13px]">
        <span className="font-medium text-ink">
          {money(item.amountCents)} came in on {day(item.postedOn)}
        </span>
        <span className="ml-2 text-mute">&ldquo;{item.description}&rdquo;</span>
        {suggested ? (
          <div className="text-[12px] text-mute">
            Looks like <span className="font-medium text-ink">{suggested.label}</span>
            {suggested.ownerName ? ` (${suggested.ownerName})` : ""}, {item.reason}.
          </div>
        ) : null}
        {error ? <div className="text-[12px] text-bad-text">{error}</div> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {suggested ? (
          <button type="button" disabled={pending} onClick={() => post(suggested.id)} className={btnGhost}>
            {pending ? "Posting…" : `Yes, ${suggested.label}`}
          </button>
        ) : null}
        <select value={unitId} onChange={(e) => setUnitId(e.target.value)} aria-label="Unit this deposit is from" className={unitSelect}>
          <option value="">{suggested ? "A different unit…" : "Choose a unit…"}</option>
          {units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
              {u.ownerName ? ` · ${u.ownerName}` : ""}
            </option>
          ))}
        </select>
        {unitId && unitId !== item.suggestedUnitId ? (
          <button type="button" disabled={pending} onClick={() => post(unitId)} className={btnGhost}>
            {pending ? "Posting…" : "Post as dues"}
          </button>
        ) : null}
        <NotDuesControl payer={payer} ids={[item.bankTransactionId]} disabled={pending} onGone={onGone} />
      </div>
    </>
  );
}

function ReportLine({
  item,
  unit,
  busy,
  onDismiss,
  onLater,
}: {
  item: Extract<NeedsYouItem, { kind: "report" }>;
  unit: UnitOption | null;
  busy: boolean;
  onDismiss: (note: string) => void;
  onLater: () => void;
}) {
  const [dismissing, setDismissing] = useState(false);
  const [note, setNote] = useState("");
  return (
    <>
      <div className="min-w-0 text-[13px]">
        <span className="font-medium text-ink">
          {unit?.label ?? "A unit"} says they paid {money(item.amountCents)} {METHOD_WORDS[item.method] ?? ""} on{" "}
          {day(item.paidOn)}
        </span>
        <div className="text-[12px] text-mute">
          {item.note ? `“${item.note}” · ` : ""}No matching deposit has shown up on the bank feed yet. It usually
          takes a few days.
        </div>
      </div>
      {dismissing ? (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note to the owner (optional)"
            className="h-11 w-full min-w-0 rounded-md border border-line-strong bg-paper px-2 text-[16px] text-ink sm:h-8 sm:w-auto sm:min-w-[14rem] sm:text-[12px]"
          />
          <button type="button" disabled={busy} onClick={() => onDismiss(note)} className={btnPrimary}>
            {busy ? "Saving…" : "Mark not received"}
          </button>
          <button type="button" onClick={() => setDismissing(false)} className={link}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={onLater} className={btnGhost}>
            Keep waiting
          </button>
          <button type="button" onClick={() => setDismissing(true)} className={link}>
            Not received
          </button>
        </div>
      )}
    </>
  );
}
