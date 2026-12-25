"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveReminderRule } from "../email-actions";
import { setAutoCharge, setAutoMatch, setAutoStatements, undoAutoCharge, undoAutoMatch } from "../actions";
import { RulesCard, type RuleView } from "./settings-client";
import { btnPrimary, btnSecondary } from "@/components/repairs/styles";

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
 * The standing things Walkup does by itself, each off until a board admin turns it on.
 */
export interface RecentAutoCharge {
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
  charges,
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
  charges: RecentAutoCharge[];
  autoMatch: boolean;
  autoMatchSince: string | null;
  matches: RecentAutoMatch[];
  autoStatements: boolean;
  autoStatementsPaused: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [confirming, setConfirming] = useState(false);
  const [changing, setChanging] = useState(false);
  const rules = [upcoming, overdue];
  const remindersOn = rules.some((r) => r.enabled);
  const bothOn = rules.every((r) => r.enabled);
  /** One switch for both rules. Off turns off only what is on; each keeps its own days. */
  const flipReminders = (enabled: boolean) => {
    setError(null);
    start(async () => {
      for (const rule of rules.filter((r) => r.enabled !== enabled)) {
        const res = await saveReminderRule({
          kind: rule.kind,
          days: rule.days,
          minAmount: rule.minAmount,
          repeatEveryDays: rule.repeatEveryDays,
          maxReminders: rule.maxReminders,
          enabled,
        });
        if ("error" in res) {
          setError(res.error);
          break;
        }
      }
      setConfirming(false);
      router.refresh();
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

  const before = `${upcoming.days} day${upcoming.days === 1 ? "" : "s"} before dues are due`;
  const late = `when they are ${overdue.days} day${overdue.days === 1 ? "" : "s"} late, then every ${overdue.repeatEveryDays} days, ${times(overdue.maxReminders)}`;

  return (
    <div>
      <ul className="divide-y divide-line">
        <Row
          sentence="Charge dues automatically on the due day. Each charge is logged on the unit and can be undone until something is paid toward it."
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
        <Row
          sentence="Email owners reminders about dues."
          note={
            <>
              {remindersOn && !bothOn ? `On for one of the two: ${upcoming.enabled ? before : late}.` : `Recommended: ${before}, and again ${late}.`}{" "}
              <button type="button" onClick={() => setChanging(!changing)} aria-expanded={changing} className="inline-flex min-h-[44px] items-center font-medium text-ink underline underline-offset-2 sm:min-h-0">
                {changing ? "Done" : "Change"}
              </button>
            </>
          }
        >
          {remindersOn || sendingOn ? (
            <Switch
              checked={remindersOn}
              disabled={!canAdmin || pending}
              label="Email owners reminders about dues"
              onChange={(next) => (next ? setConfirming(true) : flipReminders(false))}
            />
          ) : (
            <a href="#email-status" className="inline-flex min-h-[44px] shrink-0 items-center rounded-md bg-ink px-3 text-[12px] font-medium text-paper hover:bg-ink-mid sm:h-8 sm:min-h-0">
              Set up email sending
            </a>
          )}
        </Row>
        {confirming ? (
          <li className="py-3">
            <div className="rounded-lg border border-line bg-fill p-3 text-[13px] text-ink">
              <p>Walkup will email owners on its own under these two rules, once a day at about 9 a.m., without asking each time. You can turn it off any time. Turn it on?</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-mute">
                <li>Never more than one email per owner per week.</li>
                <li>Never to anyone who unsubscribed.</li>
                <li>Never for a balance the ledger doesn&apos;t show.</li>
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btnPrimary} disabled={pending} onClick={() => flipReminders(true)}>
                  Turn on reminders
                </button>
                <button type="button" className={btnSecondary} disabled={pending} onClick={() => setConfirming(false)}>
                  Not now
                </button>
              </div>
            </div>
          </li>
        ) : null}
        {changing ? (
          <li className="py-3">
            <RulesCard rules={rules} sendingOn={sendingOn} canAdmin={canAdmin} canBoard />
          </li>
        ) : null}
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
      {charges.length > 0 ? (
        <div className="mt-3 rounded-md border border-line bg-fill px-3 py-2">
          <p className="text-[12px] font-medium text-ink">Charged automatically, last 14 days</p>
          <ul className="mt-1 divide-y divide-line">
            {charges.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-1.5 text-[12px] text-ink">
                <span>
                  {t.unit} · {t.amount} · {t.label}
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
