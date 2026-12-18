"use client";

import { useActionState, useEffect, useRef } from "react";
import { btnDanger, btnLink, btnPrimary, btnSecondary, errorClass, inputClass, labelClass } from "@/components/repairs/styles";
import { addNote, deleteNote, setEmailSuspended, type PlatformNoteState } from "./actions";

function Status({ state }: { state: PlatformNoteState | null }) {
  if (state?.error) return <p role="alert" className={errorClass}>{state.error}</p>;
  if (state?.ok) return <p className="text-[13px] text-good-text">Saved.</p>;
  return null;
}

export function AddNoteForm({ associationId }: { associationId: string }) {
  const [state, action, pending] = useActionState(addNote, null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);
  return (
    <form ref={formRef} action={action} className="space-y-2">
      <input type="hidden" name="association_id" value={associationId} />
      <label htmlFor="platform-note" className={labelClass}>
        Add a private note
      </label>
      <textarea id="platform-note" name="body" rows={3} maxLength={1000} required className={`${inputClass} w-full`} placeholder="Called about the invoice, will pay Friday." />
      <Status state={state} />
      <button type="submit" disabled={pending} className={btnPrimary}>
        {pending ? "Saving…" : "Save note"}
      </button>
    </form>
  );
}

export function DeleteNoteButton({ associationId, noteId }: { associationId: string; noteId: string }) {
  const [state, action, pending] = useActionState(deleteNote, null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm("Delete this note? This cannot be undone.")) e.preventDefault();
      }}
    >
      <input type="hidden" name="association_id" value={associationId} />
      <input type="hidden" name="note_id" value={noteId} />
      <button type="submit" disabled={pending} className={btnLink}>
        {pending ? "Deleting…" : "Delete"}
      </button>
      {state?.error ? <p role="alert" className={errorClass}>{state.error}</p> : null}
    </form>
  );
}

export function EmailSuspendForm({ associationId, name, suspended }: { associationId: string; name: string; suspended: boolean }) {
  const [state, action, pending] = useActionState(setEmailSuspended, null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        const msg = suspended
          ? `Let ${name} send email again?`
          : `Stop all email Walkup sends for ${name}? Dues reminders, statements and announcements will not go out until you turn it back on.`;
        if (!window.confirm(msg)) e.preventDefault();
      }}
      className="space-y-2"
    >
      <input type="hidden" name="association_id" value={associationId} />
      <input type="hidden" name="suspend" value={suspended ? "0" : "1"} />
      {suspended ? null : (
        <>
          <label htmlFor="suspend-reason" className={labelClass}>
            Reason (kept on record)
          </label>
          <input id="suspend-reason" name="reason" maxLength={300} required className={`${inputClass} w-full`} placeholder="Bounce rate too high, investigating." />
        </>
      )}
      <Status state={state} />
      <button type="submit" disabled={pending} className={suspended ? btnSecondary : btnDanger}>
        {pending ? "Saving…" : suspended ? "Allow email again" : "Suspend email"}
      </button>
    </form>
  );
}
