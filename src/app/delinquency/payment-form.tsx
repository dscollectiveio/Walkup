"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { recordPayment } from "./actions";
import { MoneyInput } from "@/components/money-input";
import { HEADER_BUTTON } from "@/components/ui";
import { btnPrimary } from "@/components/repairs/styles";
import { filePayment, type FiledAs } from "@/lib/dues/file-payment";
import { moneyToCents } from "@/lib/format/money-input";

const dollars = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

export interface PayingUnit {
  id: string;
  label: string;
  /** What the unit owes after any credit it holds, in dollars: the same figure its statement shows. */
  owed: number;
  /** What is left of an extra reserve contribution the unit agreed to give, in dollars. Null when there is none. */
  pledgeLeft?: number | null;
  /** The extra contribution was charged this year, so money for it pays that charge. */
  required?: boolean;
}

/** The one form for money from an owner. Walkup says where it will be filed before it is saved, and that can be changed. */
export function PaymentForm({
  units,
  today,
  header = false,
}: {
  units: PayingUnit[];
  /** Today in the building's time, YYYY-MM-DD. */
  today: string;
  /** In a navy card header: the light header button instead of the filled one. */
  header?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(recordPayment, null);

  const [unitId, setUnitId] = useState("");
  // Null until typed: the amount then follows the chosen unit's balance.
  const [typed, setTyped] = useState<string | null>(null);
  // The unit the amount box was filled for. It changes only while nothing has been typed.
  const [boxFor, setBoxFor] = useState("");
  const [chosen, setChosen] = useState<FiledAs | null>(null);
  const reset = () => {
    setUnitId("");
    setTyped(null);
    setBoxFor("");
    setChosen(null);
  };
  const [prev, setPrev] = useState(state);
  if (state !== prev) {
    setPrev(state);
    if (state?.ok) {
      setOpen(false);
      reset();
    }
  }
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  const close = () => {
    setOpen(false);
    reset();
  };
  const unit = units.find((u) => u.id === unitId);
  const owed = unit && unit.owed > 0 ? unit.owed : null;
  const amountCents = typed === null ? Math.round((owed ?? 0) * 100) : moneyToCents(typed);
  const suggested: FiledAs = unit
    ? filePayment(amountCents, {
        owedCents: Math.round(unit.owed * 100),
        pledgeLeftCents: unit.pledgeLeft == null ? null : Math.round(unit.pledgeLeft * 100),
        required: unit.required ?? false,
      })
    : "dues";
  const filedAs = unit?.required ? "dues" : (chosen ?? suggested);
  const leftOver = unit ? amountCents - Math.round(Math.max(0, unit.owed) * 100) : 0;

  const button = (
    <button type="button" onClick={() => setOpen(true)} className={header ? HEADER_BUTTON : btnPrimary}>
      Record a payment
    </button>
  );
  if (!open) return button;

  return (
    <>
      {button}
      {/* On the page itself, not in the card header it is opened from: the header can't hold a form on a phone. */}
      {createPortal(
        <dialog
          ref={dialog}
          aria-labelledby="record-payment-title"
          onClose={close}
          className="m-auto max-h-[90vh] w-[min(36rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-line bg-paper p-0 text-ink shadow-xl backdrop:bg-ink/40"
        >
    <form action={action} className="space-y-4 p-5">
      <h2 id="record-payment-title" className="text-[16px] font-bold text-ink">
        Record a payment
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="unit_id" className="block text-[12px] font-medium text-ink">
            Which unit paid?
          </label>
          <select
            id="unit_id"
            name="unit_id"
            required
            value={unitId}
            onChange={(e) => {
              setUnitId(e.target.value);
              if (typed === null) setBoxFor(e.target.value);
              setChosen(null);
            }}
            className="mt-1 w-full rounded-lg border border-line-strong bg-paper px-3 py-2 text-[16px] text-ink min-h-[44px] sm:min-h-0 sm:text-[13px]"
          >
            <option value="" disabled>
              Choose…
            </option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}: {u.owed > 0 ? `owes ${dollars(u.owed)}` : "owes nothing"}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="amount" className="block text-[12px] font-medium text-ink">
            Amount received
          </label>
          <MoneyInput
            key={boxFor}
            id="amount"
            name="amount"
            required
            defaultValue={owed}
            onValueChange={setTyped}
            placeholder="$0"
            className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 text-[16px] text-ink min-h-[44px] sm:min-h-0 sm:text-[13px]"
          />
        </div>

        <div>
          <label htmlFor="received_on" className="block text-[12px] font-medium text-ink">
            Date received
          </label>
          <input
            id="received_on"
            name="received_on"
            type="date"
            required
            defaultValue={today}
            max={today}
            className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 text-[16px] text-ink min-h-[44px] sm:min-h-0 sm:text-[13px]"
          />
        </div>

        <div>
          <label htmlFor="method" className="block text-[12px] font-medium text-ink">
            How
            <span className="ml-1 font-normal text-mute-soft">optional</span>
          </label>
          <select
            id="method"
            name="method"
            defaultValue=""
            className="mt-1 w-full rounded-lg border border-line-strong bg-paper px-3 py-2 text-[16px] text-ink min-h-[44px] sm:min-h-0 sm:text-[13px]"
          >
            <option value="">Not sure</option>
            <option value="check">Check</option>
            <option value="ach">Bank transfer (ACH or Zelle)</option>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="other">Other</option>
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="reference" className="block text-[12px] font-medium text-ink">
          Reference
          <span className="ml-1 font-normal text-mute-soft">optional: check number, confirmation code</span>
        </label>
        <input
          id="reference"
          name="reference"
          className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 text-[16px] text-ink min-h-[44px] sm:min-h-0 sm:text-[13px]"
        />
      </div>

      {unit ? (
        <div className="rounded-lg border border-line bg-fill/40 px-3 py-2.5 text-[13px] text-ink">
          <input type="hidden" name="filed_as" value={filedAs} />
          {filedAs === "reserve" ? (
            <p>
              Files as an <strong className="font-semibold">extra gift to the reserve</strong>. It won&rsquo;t pay any dues.
            </p>
          ) : (
            <p>
              Files as a <strong className="font-semibold">dues payment</strong>
              {owed === null
                ? ". Nothing is owed, so it stays on the unit as a credit."
                : leftOver > 0
                  ? `, oldest charge first. The extra ${dollars(leftOver / 100)} stays on the unit as a credit.`
                  : ", oldest charge first."}
            </p>
          )}
          {unit.required ? null : (
            <button
              type="button"
              onClick={() => setChosen(filedAs === "dues" ? "reserve" : "dues")}
              className="inline-flex min-h-[44px] items-center text-[13px] font-medium text-ink underline underline-offset-2 sm:min-h-0"
            >
              {filedAs === "dues" ? "It’s an extra gift to the reserve instead" : "It’s a dues payment instead"}
            </button>
          )}
          <p className="mt-1 text-[12px] text-mute">If the bank feed already shows this deposit, match it there instead of recording it here.</p>
        </div>
      ) : null}

      {state?.error ? (
        <p className="border-l-[3px] border-bad bg-bad-tint px-3 py-2 text-[13px] text-bad-text">
          {state.error}
        </p>
      ) : null}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className={btnPrimary}
        >
          {pending ? "Saving…" : "Record it"}
        </button>
        <button
          type="button"
          onClick={close}
          className="min-h-[44px] rounded-md border border-line-strong px-4 py-2 text-[13px] text-ink hover:bg-fill sm:min-h-0"
        >
          Cancel
        </button>
      </div>
    </form>
        </dialog>,
        document.body,
      )}
    </>
  );
}
