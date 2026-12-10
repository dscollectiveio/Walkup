"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveReminderRule } from "../email-actions";
import { setAutoCharge, setAutoMatch, setAutoStatements, undoAutoCharge, undoAutoMatch } from "../actions";
import type { RuleView } from "./settings-client";

function Switch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange?: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? "border-good bg-good" : "border-line-strong bg-fill"
      }`}
    >
      <span className={`inline-block h-4 w-4 rounded-full bg-paper shadow transition-transform ${checked ? "translate-x-6" : "translate-x-1"}`} />
    </button>
  );
}

const times = (n: number) => (n === 1 ? "once" : `up to ${n} times`);

function Row({ sentence, note, children }: { sentence: React.ReactNode; note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0 text-[13px] text-ink">
        <p>{sentence}</p>
        {note ? <p className="mt-0.5 text-[12px] text-mute">{note}</p> : null}
      </div>
      {children}
    </li>
  );
}

/**
 * The standing things Walkup does by itself. Two of the five run on an engine that exists today (the daily
 * reminder rules). The other three have no engine yet, so their switches are off and cannot be flipped: a saved
 * "on" would start charging or matching by itself the day the engine ships.
 */
export interface TodaysAutoCharge {
  id: string;
  unit: string;
  amount: string;
  label: string;
}

export interface RecentAutoMatch {
  id: string;
  unit: string;
  payer: string;
  amount: string;
  when: string;
}

export function AutomationsCard({
  upcoming,
  overdue,
  sendingOn,
  canAdmin,
  autoCharge,
  autoChargeSince,
  todays,
  autoMatch,
  autoMatchSince,
  matches,
  autoStatements,
  autoStatementsPaused,
}: {
  upcoming: RuleView;
  overdue: RuleView;
  sendingOn: boolean;
  canAdmin: boolean;
  autoCharge: boolean;
  autoChargeSince: string | null;
  todays: TodaysAutoCharge[];
  autoMatch: boolean;
  autoMatchSince: string | null;
  matches: RecentAutoMatch[];
  autoStatements: boolean;
  autoStatementsPaused: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const flip = (rule: RuleView, enabled: boolean) => {
    setError(null);
    start(async () => {
      const res = await saveReminderRule({
        kind: rule.kind,
        days: rule.days,
        minAmount: rule.minAmount,
        repeatEveryDays: rule.repeatEveryDays,
        maxReminders: rule.maxReminders,
        enabled,
      });
      if ("error" in res) setError(res.error);
      else router.refresh();
    });
  };

  const flipCharge = (enabled: boolean) => {
    setError(null);
    start(async () => {
      const res = await setAutoCharge(enabled);
      if ("error" in res && res.error) setError(res.error);
      else router.refresh();
    });
  };
  const flipMatch = (enabled: boolean) => {
    setError(null);
    start(async () => {
      const res = await setAutoMatch(enabled);
      if ("error" in res && res.error) setError(res.error);
      else router.refresh();
    });
  };
  const flipStatements = (enabled: boolean) => {
    setError(null);
    start(async () => {
      const res = await setAutoStatements(enabled);
      if ("error" in res && res.error) setError(res.error);
      else router.refresh();
    });
  };
  const undoMatch = (id: string) => {
    setError(null);
    start(async () => {
      const res = await undoAutoMatch(id);
      if ("error" in res && res.error) setError(res.error);
      else router.refresh();
    });
  };
  const undo = (id: string) => {
    setError(null);
    start(async () => {
      const res = await undoAutoCharge(id);
      if ("error" in res && res.error) setError(res.error);
      else router.refresh();
    });
  };

  const reminderNote = sendingOn ? null : "Emails open as drafts in your email app. Set up sending to let Walkup send them after you approve.";

  return (
    <div>
      <ul className="divide-y divide-line">
        <Row
          sentence="Charge dues automatically on the due day. Each charge is logged on the unit and can be undone the same day."
          note={
            autoCharge
              ? `On since ${autoChargeSince ?? "today"}. Charges for earlier dates stay in Needs you for you to catch up.`
              : "No more “Charge what's due” catch-ups. Only installments due from the day you turn this on are charged."
          }
        >
          <Switch checked={autoCharge} disabled={!canAdmin || pending} label="Charge dues automatically on the due day" onChange={flipCharge} />
        </Row>
        <Row
          sentence="Match deposits from payers you’ve matched before. Logged with Undo."
          note={`After a payer has been matched to the same unit twice, future deposits from them apply automatically, when the deposit fits what the unit owes. First-time payers still land in Needs you. Stripe payments always apply to the paying unit.${
            autoMatch ? ` On since ${autoMatchSince ?? "today"}; earlier deposits are left for you.` : ""
          }`}
        >
          <Switch checked={autoMatch} disabled={!canAdmin || pending} label="Match deposits from payers you've matched before" onChange={flipMatch} />
        </Row>
        <Row sentence={`Remind owners ${upcoming.days} day${upcoming.days === 1 ? "" : "s"} before dues are due.`} note={reminderNote}>
          <Switch
            checked={upcoming.enabled}
            disabled={!canAdmin || pending}
            label="Remind owners before dues are due"
            onChange={(next) => flip(upcoming, next)}
          />
        </Row>
        <Row
          sentence={`Remind owners when dues are ${overdue.days} days late, then every ${overdue.repeatEveryDays} days, ${times(overdue.maxReminders)}.`}
          note={reminderNote}
        >
          <Switch
            checked={overdue.enabled}
            disabled={!canAdmin || pending}
            label="Remind owners when dues are late"
            onChange={(next) => flip(overdue, next)}
          />
        </Row>
        <Row
          sentence="Email each owner a statement on the 1st."
          note={
            autoStatements
              ? autoStatementsPaused
                ? "Paused."
                : "Covers the month before, with the PDF attached. The first one goes out on the next 1st."
              : sendingOn
                ? "Covers the month before, with the PDF attached. Starts on the next 1st."
                : "Emails open as drafts in your email app. Set up sending to let Walkup send them after you approve."
          }
        >
          {autoStatements || sendingOn ? (
            <Switch checked={autoStatements} disabled={!canAdmin || pending} label="Email each owner a statement on the 1st" onChange={flipStatements} />
          ) : (
            <a href="#email-status" className="inline-flex h-8 shrink-0 items-center rounded-md bg-ink px-3 text-[12px] font-medium text-paper hover:bg-ink-mid">
              Set up email sending
            </a>
          )}
        </Row>
      </ul>
      {todays.length > 0 ? (
        <div className="mt-3 rounded-md border border-line bg-fill px-3 py-2">
          <p className="text-[12px] font-medium text-ink">Charged automatically today</p>
          <ul className="mt-1 divide-y divide-line">
            {todays.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-1.5 text-[12px] text-ink">
                <span>
                  {t.unit} · {t.label} · {t.amount}
                </span>
                <button type="button" disabled={pending || !canAdmin} onClick={() => undo(t.id)} className="text-[12px] font-medium text-ink underline underline-offset-2 disabled:opacity-50">
                  Undo
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {matches.length > 0 ? (
        <div className="mt-3 rounded-md border border-line bg-fill px-3 py-2">
          <p className="text-[12px] font-medium text-ink">Matched automatically, last 14 days</p>
          <ul className="mt-1 divide-y divide-line">
            {matches.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-1.5 text-[12px] text-ink">
                <span className="min-w-0">
                  {m.payer} → {m.unit} · {m.amount} · {m.when}
                </span>
                <button type="button" disabled={pending || !canAdmin} onClick={() => undoMatch(m.id)} className="shrink-0 text-[12px] font-medium text-ink underline underline-offset-2 disabled:opacity-50">
                  Undo
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {!canAdmin ? <p className="mt-2 text-[12px] text-mute">Only a board admin can change these.</p> : null}
      {error ? (
        <p role="alert" className="mt-2 text-[12px] text-bad-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}
