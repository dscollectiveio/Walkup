"use client";

import { keepForm } from "@/lib/keep-form";
import { useActionState, useState, useTransition } from "react";
import { deleteFormerMember, extendAccountantAccess, redactPerson, updatePerson } from "./actions";
import { MoveOutButton, MoveOutForm } from "./move-out";
import { PhoneInput } from "@/components/phone-input";
import { InviteToSignIn } from "./invite-to-sign-in";
import { AddressInput } from "@/components/address-input";
import { longDate } from "@/lib/dates";
import { APP_ROLES, ROLE_HINT, ROLE_LABEL as ROLE_NAMES } from "@/lib/access/outside-roles";

export interface PersonRecord {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  mailing_address: string | null;
}

const ROLE_LABEL: Record<string, string> = ROLE_NAMES;

// The four original roles and the three outside roles (property manager, attorney, observer), highest first.
// The accountant and the property manager end after 90 days unless a board admin renews them (0119).
export const ROLE_OPTIONS: { value: string; label: string; hint: string }[] = APP_ROLES.map((value) => ({
  value,
  label: ROLE_NAMES[value],
  hint: ROLE_HINT[value],
}));

export function PersonRow({
  person,
  roles,
  canEdit,
  canEditRoles,
  canMoveOut = false,
  canRedact = false,
  canDeleteFormer = false,
  invite = null,
  accessEnds = null,
}: {
  person: PersonRecord;
  roles: string[];
  canEdit: boolean;
  canEditRoles: boolean;
  /** Board admin viewing another person who owns a unit: ends ownership and access in one step. */
  canMoveOut?: boolean;
  /** Board admin viewing someone with no access and no current unit. */
  canRedact?: boolean;
  /** Board admin viewing a "Former member" (details already removed): the row itself can be deleted. */
  canDeleteFormer?: boolean;
  /**
   * Set for a person with no login who has an owner role or a unit: the row
   * offers "Invite to sign in" (owner-portal-spec 5.3).
   */
  invite?: { associationName: string; boardContactName: string | null } | null;
  /** When this person holds a role that ends by itself (accountant or an outside role): the day it ends (yyyy-mm-dd) and whose it is. */
  accessEnds?: { on: string; label: string } | null;
}) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, startDelete] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [extending, startExtend] = useTransition();
  const [extendError, setExtendError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [movingOut, setMovingOut] = useState(false);
  const [confirmingRedact, setConfirmingRedact] = useState(false);
  const [redacting, startRedact] = useTransition();
  const [redactError, setRedactError] = useState<string | null>(null);
  const [state, action, pending] = useActionState(updatePerson, null);

  // Close only on a *new* successful submission — see add-unit-form.tsx.
  const [prevState, setPrevState] = useState(state);
  if (state !== prevState) {
    setPrevState(state);
    if (state?.ok) setEditing(false);
  }

  if (editing) {
    return (
      <li className="py-3">
        <form onSubmit={keepForm(action)} className="space-y-3">
          <input type="hidden" name="person_id" value={person.id} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`name-${person.id}`} className="block text-[12px] font-medium text-ink">
                Full name
              </label>
              <input
                id={`name-${person.id}`}
                name="full_name"
                required
                defaultValue={person.full_name}
                className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 text-[16px] sm:text-[13px] text-ink"
              />
            </div>
            <div>
              <label htmlFor={`email-${person.id}`} className="block text-[12px] font-medium text-ink">
                Email
              </label>
              <input
                id={`email-${person.id}`}
                name="email"
                type="email"
                defaultValue={person.email ?? ""}
                className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 text-[16px] sm:text-[13px] text-ink"
              />
            </div>
            <div>
              <label htmlFor={`phone-${person.id}`} className="block text-[12px] font-medium text-ink">
                Phone
              </label>
              <PhoneInput
                id={`phone-${person.id}`}
                name="phone"
                defaultValue={person.phone}
                className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 text-[16px] sm:text-[13px] text-ink"
              />
            </div>
            <div>
              <label htmlFor={`addr-${person.id}`} className="block text-[12px] font-medium text-ink">
                Mailing address
              </label>
              <AddressInput
                id={`addr-${person.id}`}
                name="mailing_address"
                defaultValue={person.mailing_address}
                className="mt-1 w-full rounded-lg border border-line-strong px-3 py-2 text-[16px] sm:text-[13px] text-ink"
              />
            </div>
          </div>
          {canEditRoles ? (
            <div>
              <input type="hidden" name="roles_submitted" value="1" />
              <span className="block text-[12px] font-medium text-ink">Access</span>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
                {ROLE_OPTIONS.map((r) => (
                  <label key={r.value} className="flex items-center gap-1.5 text-[12px] text-ink max-sm:min-h-[44px]">
                    <input
                      type="checkbox"
                      name="roles"
                      value={r.value}
                      defaultChecked={roles.includes(r.value)}
                      className="rounded border-line-strong"
                    />
                    {r.label}
                    <span className="text-mute-soft">({r.hint})</span>
                  </label>
                ))}
              </div>
            </div>
          ) : null}
          {state?.error ? <p className="text-[12px] text-bad-text">{state.error}</p> : null}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={pending}
              className="rounded-md bg-ink px-3 py-1.5 max-sm:min-h-[44px] text-[12px] font-medium text-paper hover:bg-ink-mid disabled:opacity-50"
            >
              {pending ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-md border border-line-strong px-3 py-1.5 max-sm:min-h-[44px] text-[12px] text-ink hover:bg-fill"
            >
              Cancel
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-medium text-ink">{person.full_name}</span>
          {roles.map((r) => (
            <span
              key={r}
              className="rounded-full border border-line bg-fill px-2 py-0.5 text-[10px] text-mute"
            >
              {ROLE_LABEL[r] ?? r}
            </span>
          ))}
        </div>
        <div className="mt-1 break-words text-[12px] text-mute">
          {[person.email, person.phone].filter(Boolean).join(" · ") || "No contact info on file"}
        </div>
        {person.mailing_address ? (
          <div className="break-words text-[12px] sm:text-[11px] text-mute-soft">{person.mailing_address}</div>
        ) : null}
        {accessEnds ? (
          <div className="mt-1 text-[12px] sm:text-[11px] text-mute">
            {accessEnds.label} access ends {longDate(accessEnds.on)}.
            {canEditRoles ? (
              <>
                {" "}
                <button
                  type="button"
                  disabled={extending}
                  onClick={() =>
                    startExtend(async () => {
                      setExtendError(null);
                      const r = await extendAccountantAccess(person.id);
                      if (r.error) setExtendError(r.error);
                    })
                  }
                  className="font-medium text-ink underline underline-offset-2"
                >
                  {extending ? "Extending…" : "Extend 90 days"}
                </button>
              </>
            ) : null}
            {extendError ? <span className="ml-1 text-bad-text">{extendError}</span> : null}
          </div>
        ) : null}
        {invite ? (
          <div className="mt-2">
            <InviteToSignIn
              personId={person.id}
              associationName={invite.associationName}
              boardContactName={invite.boardContactName}
            />
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {canEdit ? (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-[12px] text-mute underline-offset-2 hover:underline max-sm:inline-flex max-sm:min-h-[44px] max-sm:items-center"
          >
            Edit
          </button>
        ) : null}
        {canMoveOut && !movingOut ? <MoveOutButton onClick={() => setMovingOut(true)} /> : null}
        {canRedact ? (
          confirmingRedact ? (
            <span className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={redacting}
                onClick={() =>
                  startRedact(async () => {
                    setRedactError(null);
                    const result = await redactPerson(person.id);
                    if (result.error) setRedactError(result.error);
                    else setConfirmingRedact(false);
                  })
                }
                className="rounded-md border border-bad-line bg-bad-tint px-2.5 py-1 max-sm:min-h-[44px] text-[12px] sm:text-[11px] font-medium text-bad-text"
              >
                {redacting ? "Removing…" : "Permanently remove"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingRedact(false)}
                className="text-[12px] sm:text-[11px] text-mute underline-offset-2 hover:underline max-sm:inline-flex max-sm:min-h-[44px] max-sm:items-center"
              >
                Cancel
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingRedact(true)}
              title="Clears name, email, phone, and address here and in the audit log. Their payment and ownership history stays, as “Former member.”"
              className="text-[12px] sm:text-[11px] text-bad-text underline-offset-2 hover:underline max-sm:inline-flex max-sm:min-h-[44px] max-sm:items-center"
            >
              Remove personal data
            </button>
          )
        ) : null}
        {canDeleteFormer ? (
          confirmingDelete ? (
            <span className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() =>
                  startDelete(async () => {
                    setDeleteError(null);
                    const result = await deleteFormerMember(person.id);
                    if ("error" in result) setDeleteError(result.error);
                    else setConfirmingDelete(false);
                  })
                }
                className="rounded-md border border-bad-line bg-bad-tint px-2.5 py-1 max-sm:min-h-[44px] text-[12px] sm:text-[11px] font-medium text-bad-text"
              >
                {deleting ? "Deleting…" : "Delete for good"}
              </button>
              <button type="button" onClick={() => setConfirmingDelete(false)} className="text-[12px] sm:text-[11px] text-mute underline-offset-2 hover:underline max-sm:inline-flex max-sm:min-h-[44px] max-sm:items-center">
                Cancel
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              title="Deletes this former member. It only works when no payment, ownership, email, repair or document still refers to them."
              className="text-[12px] sm:text-[11px] text-bad-text underline-offset-2 hover:underline max-sm:inline-flex max-sm:min-h-[44px] max-sm:items-center"
            >
              Delete former member
            </button>
          )
        ) : null}
        {deleteError ? <p className="max-w-[16rem] text-right text-[12px] sm:text-[11px] text-bad-text">{deleteError}</p> : null}
        {redactError ? <p className="max-w-[16rem] text-right text-[12px] sm:text-[11px] text-bad-text">{redactError}</p> : null}
      </div>
      {movingOut ? <MoveOutForm personId={person.id} fullName={person.full_name} onClose={() => setMovingOut(false)} /> : null}
    </li>
  );
}
