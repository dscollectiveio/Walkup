"use client";

import Link from "next/link";
import { useActionState } from "react";
import { btnPrimary } from "@/components/repairs/styles";
import { startOnlinePaymentsSetup } from "./online-payments-actions";
import type { OnlinePaymentsStatus } from "./online-payments-panel";

const STATUS: Record<OnlinePaymentsStatus, { text: string; cls: string }> = {
  ready: { text: "Online payments: On", cls: "bg-good-tint text-good-text" },
  pending: { text: "Online payments: Waiting on Stripe", cls: "bg-warning-tint text-warning-text" },
  off: { text: "Online payments: Not set up", cls: "bg-fill text-mute" },
};

/**
 * On the Collections page: "Set Up Online Payments" when Stripe is not connected (a board admin goes straight to
 * Stripe's page), "Update Online Payments" once it is (to the settings card), with the status beside it.
 */
export function OnlinePaymentsBar({ status, canManage, configProblem }: { status: OnlinePaymentsStatus; canManage: boolean; configProblem: string | null }) {
  const [state, setup, settingUp] = useActionState(async () => startOnlinePaymentsSetup(), null);
  const s = STATUS[status];
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className={`rounded-full px-2.5 py-1 text-[12px] font-medium ${s.cls}`}>{s.text}</span>
      {canManage ? (
        status === "off" && !configProblem ? (
          <form action={setup}>
            <button type="submit" disabled={settingUp} className={btnPrimary}>
              {settingUp ? "Opening Stripe…" : "Set Up Online Payments"}
            </button>
          </form>
        ) : (
          <Link href="/dues/settings#online-payments" className={btnPrimary}>
            {status === "off" ? "Set Up Online Payments" : "Update Online Payments"}
          </Link>
        )
      ) : null}
      {state?.error ? (
        <span role="alert" className="text-[12px] text-bad-text">
          {state.error}
        </span>
      ) : null}
    </div>
  );
}
