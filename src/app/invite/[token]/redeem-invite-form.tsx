"use client";

import { useActionState } from "react";
import { OpenBuilding } from "@/components/building-switcher";
import { redeemInvite } from "./actions";
import { btnPrimary } from "@/components/repairs/styles";

export function RedeemInviteForm({ token, knownName }: { token: string; knownName: string | null }) {
  const [state, action, pending] = useActionState(redeemInvite, null);

  if (state && "joined" in state) return <OpenBuilding id={state.joined} />;

  return (
    <form action={action} className="mt-8 space-y-4">
      <input type="hidden" name="token" value={token} />

      {knownName ? (
        <p className="rounded-lg border border-line bg-bone px-4 py-3 text-[14px] text-ink">
          Joining as <strong>{knownName}</strong>
          <input type="hidden" name="full_name" value={knownName} />
        </p>
      ) : (
      <div>
        <label htmlFor="full_name" className="block text-[12px] font-medium text-ink">
          Your name
        </label>
        <input
          id="full_name"
          name="full_name"
          required
          className="mt-1 w-full rounded-lg border border-line-strong bg-paper px-3 py-2 text-[16px] sm:text-[13px] text-ink"
        />
      </div>
      )}

      {state?.error ? (
        <p className="border-l-[3px] border-bad bg-bad-tint px-3 py-2 text-[13px] text-bad-text">
          {state.error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className={`${btnPrimary} w-full`}
      >
        {pending ? "Joining…" : "Join"}
      </button>
    </form>
  );
}
