"use client";

import { useActionState, useState } from "react";
import { btnDanger, btnPrimary, btnSecondary } from "@/components/repairs/styles";
import {
  refreshOnlinePaymentsStatus,
  startOnlinePaymentsSetup,
  turnOffOnlinePayments,
  type OnlinePaymentsState,
} from "./online-payments-actions";
import { Icon, SectionHeading } from "./section-heading";

export type OnlinePaymentsStatus = "off" | "pending" | "ready";

/** What came back from Stripe's page, from ?online= on the return trip. */
export const RETURN_NOTICE: Record<string, { tone: "good" | "bad"; text: string }> = {
  connected: { tone: "good", text: "Stripe is connected." },
  canceled: { tone: "bad", text: "Setup was canceled on Stripe's page. Nothing changed." },
  expired: { tone: "bad", text: "That setup link expired or belonged to another sign-in. Start again." },
  taken: { tone: "bad", text: "That Stripe account is already connected to another association." },
  mode: { tone: "bad", text: "That Stripe account is in the wrong mode (test vs live). Nothing changed." },
  error: { tone: "bad", text: "Something went wrong connecting Stripe. Nothing changed. Try again." },
};

const FEE_LINE = "You pay Stripe's fee: 0.8% per payment, never more than $5. Owners pay exactly what they owe.";

/** The steps, start to finish, as short as they can be. Same in every state. */
const STEPS = [
  "A board admin connects Stripe, once.",
  "Owners tap Pay and link their bank on Stripe's page.",
  "Money reaches your bank in about 4 business days.",
  "Walkup records a deposit that matches exactly. Anything unclear waits for you in the bank feed.",
];

/** Each is true of how the feature is built (DECISIONS #57). */
const GOOD_TO_KNOW = [
  "Owners see their full balance filled in, and can pay part of it.",
  "No autopay. Owners press Pay each time.",
  "A failed payment counts as not paid.",
];

function HowItWorks() {
  return (
    <aside aria-labelledby="online-how-title">
      <h4 id="online-how-title" className="text-[11px] font-medium uppercase tracking-wide text-mute-soft">
        How it works
      </h4>
      <ol className="mt-2 grid gap-x-6 gap-y-1.5 lg:grid-cols-2">
        {STEPS.map((text, i) => (
          <li key={text} className="flex items-start gap-2 text-[12px] leading-snug text-mute">
            <span className="mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brass text-[10px] font-semibold text-on-brass" aria-hidden>
              {i + 1}
            </span>
            <span className="min-w-0">{text}</span>
          </li>
        ))}
      </ol>
      <h4 className="mt-3 text-[11px] font-medium uppercase tracking-wide text-mute-soft">Good to know</h4>
      <ul className="mt-1.5 grid gap-x-6 gap-y-1 lg:grid-cols-2">
        {GOOD_TO_KNOW.map((text) => (
          <li key={text} className="flex items-start gap-2 text-[12px] leading-snug text-mute">
            <span className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-mute-soft" aria-hidden />
            <span className="min-w-0">{text}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** "stripe" set in Stripe's purple. A text mark, not the official logo file. */
function StripeMark() {
  return (
    <span
      role="img"
      aria-label="Stripe"
      className="rounded-md bg-[#635bff]/10 px-2 py-0.5 text-[17px] font-bold lowercase leading-none tracking-tight text-[#635bff]"
    >
      stripe
    </span>
  );
}

function Message({ state }: { state: OnlinePaymentsState | null }) {
  if (!state) return null;
  if (state.error) return <p role="alert" className="mt-2 text-[12px] text-bad-text">{state.error}</p>;
  if (state.ok) return <p role="status" className="mt-2 text-[12px] text-good-text">{state.ok}</p>;
  return null;
}

export function OnlinePaymentsPanel({
  status,
  canManage,
  configProblem,
  returnNotice,
}: {
  status: OnlinePaymentsStatus;
  /** Board admin: may set up, re-check and turn off. Everyone else reads the status. */
  canManage: boolean;
  /** Set when Walkup itself isn't configured for Connect (no client id, no Stripe key). */
  configProblem: string | null;
  returnNotice: string | null;
}) {
  const [setupState, setup, settingUp] = useActionState(async () => startOnlinePaymentsSetup(), null);
  const [checkState, check, checking] = useActionState(async () => refreshOnlinePaymentsStatus(), null);
  const [offState, turnOff, turningOff] = useActionState(async () => turnOffOnlinePayments(), null);
  const [confirmOff, setConfirmOff] = useState(false);
  const notice = returnNotice ? RETURN_NOTICE[returnNotice] : null;

  const turnOffControl =
    canManage && status !== "off" ? (
      confirmOff ? (
        <form action={turnOff} className="mt-3 rounded-lg border border-bad-line bg-bad-tint/40 p-3">
          <p className="text-[13px] text-ink">
            Turn off online payments? Owners stop seeing the Pay button. Payments already started still finish.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="submit" disabled={turningOff} className={btnDanger}>
              {turningOff ? "Turning off…" : "Turn off"}
            </button>
            <button type="button" onClick={() => setConfirmOff(false)} className={btnSecondary}>
              Keep it on
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setConfirmOff(true)}
            className="inline-flex min-h-[44px] items-center text-[13px] text-mute underline underline-offset-2 hover:text-ink sm:min-h-0"
          >
            Turn off online payments
          </button>
        </div>
      )
    ) : null;

  return (
    <section id="online-payments" aria-labelledby="online-payments-title" className="mt-7 border-t-2 border-line-strong pt-6">
      <SectionHeading id="online-payments-title" icon="shield" title="Online payments">
        <StripeMark />
        <span
          className={`rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
            status === "ready" ? "bg-good-tint text-good-text" : status === "pending" ? "bg-warning-tint text-warning-text" : "bg-fill text-mute"
          }`}
        >
          {status === "ready" ? "On" : status === "pending" ? "Waiting on Stripe" : "Off"}
        </span>
      </SectionHeading>

      {notice ? (
        <p role="status" className={`mt-2 text-[12px] ${notice.tone === "good" ? "text-good-text" : "text-bad-text"}`}>
          {notice.text}
        </p>
      ) : null}

      <div className="mt-3 grid gap-5 md:grid-cols-[35fr_auto_65fr] md:gap-6">
        {/* Left: what it is (top) and what to do (pinned to the bottom of the section) */}
        <div className="flex min-w-0 flex-col">
          <div>
            {status === "off" ? (
              <>
                <p className="text-[16px] font-semibold leading-snug text-ink">Let owners pay dues by bank transfer right here.</p>
                <p className="mt-1.5 max-w-prose text-[12px] text-mute">{FEE_LINE}</p>
              </>
            ) : null}
            {status === "pending" ? (
              <>
                <p className="text-[16px] font-semibold leading-snug text-ink">Stripe needs a few more details before owners can pay.</p>
                <p className="mt-1 max-w-prose text-[13px] text-mute">Finish them in the association&rsquo;s Stripe account, then check again.</p>
              </>
            ) : null}
            {status === "ready" ? (
              <>
                <p className="text-[16px] font-semibold leading-snug text-ink">Owners can pay their dues by bank transfer.</p>
                <p className="mt-1.5 max-w-prose text-[12px] text-mute">{FEE_LINE}</p>
              </>
            ) : null}
          </div>

          <div className="mt-auto pt-4">
            <p className="mb-3 flex items-start gap-1.5 text-[12px] leading-snug text-mute">
              <span className="mt-px shrink-0 text-good-text">
                <Icon name="lock" size={14} />
              </span>
              Walkup never sees bank numbers or holds the money. Stripe is PCI Level 1 certified.
            </p>
            {status === "off" ? (
              canManage ? (
                configProblem ? (
                  <p className="text-[12px] text-mute">{configProblem}</p>
                ) : (
                  <form action={setup}>
                    <button type="submit" disabled={settingUp} className={`${btnPrimary} w-full justify-center`}>
                      {settingUp ? "Opening Stripe…" : "Set up online payments"}
                    </button>
                    <Message state={setupState} />
                  </form>
                )
              ) : (
                <p className="text-[12px] text-mute">A board admin can turn this on.</p>
              )
            ) : null}

            {status === "pending" && canManage ? (
              <div className="flex flex-wrap items-center gap-2">
                <a href="https://dashboard.stripe.com/" target="_blank" rel="noopener noreferrer" className={`${btnPrimary} flex-1 justify-center text-center`}>
                  Open Stripe
                </a>
                <form action={check}>
                  <button type="submit" disabled={checking} className={btnSecondary}>
                    {checking ? "Checking…" : "Check again"}
                  </button>
                </form>
              </div>
            ) : null}
            {status === "pending" ? <Message state={checkState} /> : null}

            {turnOffControl}
            <Message state={offState} />
          </div>
        </div>

        {/* A line between the two, short of the top and bottom */}
        <div className="mx-0 hidden w-px self-stretch bg-line md:my-3 md:block" aria-hidden />

        {/* Right: how it works */}
        <HowItWorks />
      </div>
    </section>
  );
}
