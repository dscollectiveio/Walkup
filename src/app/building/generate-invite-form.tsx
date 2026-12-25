"use client";

import { useActionState, useState } from "react";
import { keepForm } from "@/lib/keep-form";
import { btnPrimary } from "@/components/repairs/styles";
import { OWNER_INVITE_DAYS, STAFF_INVITE_DAYS } from "@/lib/access/outside-roles";
import { createInvite } from "./actions";

const ROLES = [
  { value: "owner", label: "Owner: read-only, own unit" },
  { value: "board_admin", label: "Board admin: full read/write" },
  { value: "board_member", label: "Board member: full read, most write" },
  { value: "accountant", label: "Accountant: financials and tax, ends after 90 days" },
  { value: "property_manager", label: "Property manager: runs repairs, sees units and owners, ends after 90 days" },
  { value: "attorney", label: "Attorney: only the legal documents you share with them, read-only" },
  { value: "observer", label: "Observer: sees what an owner sees plus the finances summary, read-only" },
];

export interface InvitePerson {
  id: string;
  full_name: string;
  email?: string | null;
}

const field = "mt-1 w-full rounded-lg border border-line-strong bg-paper px-3 py-2 text-[16px] sm:text-[13px] text-ink max-sm:min-h-[44px]";
const label = "block text-[12px] font-medium text-ink";
const optional = <span className="ml-1 font-normal text-mute-soft">optional</span>;

/**
 * One screen: who, and the rest fills in. Someone already on file is invited as an owner with the email the board has;
 * someone new gives a role, and a new owner's name and unit are saved first so the link opens their own record.
 * A board admin can invite any role; any other board member can invite owners only (0060).
 */
export function GenerateInviteForm({
  people = [],
  units = [],
  canGiveAnyRole = false,
}: {
  /** People with no login yet. */
  people?: InvitePerson[];
  units?: { id: string; label: string }[];
  canGiveAnyRole?: boolean;
}) {
  const roles = canGiveAnyRole ? ROLES : ROLES.filter((r) => r.value === "owner");
  const [personId, setPersonId] = useState("");
  const [role, setRole] = useState("owner");
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(createInvite, null);
  const person = people.find((p) => p.id === personId) ?? null;
  const chosenRole = person ? "owner" : role;
  const newOwner = !person && chosenRole === "owner";

  const [prevState, setPrevState] = useState(state);
  if (state !== prevState) {
    setPrevState(state);
    if (state?.ok) {
      setOpen(false);
      setPersonId("");
      setRole("owner");
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        Invite someone
      </button>
    );
  }

  return (
    <form onSubmit={keepForm(action)} className="space-y-4 rounded-xl border border-line bg-paper p-5">
      <input type="hidden" name="role" value={chosenRole} />
      <div className="grid gap-4 sm:grid-cols-2">
        {people.length > 0 ? (
          <div>
            <label htmlFor="invite_person" className={label}>Who</label>
            <select id="invite_person" name="person_id" value={personId} onChange={(e) => setPersonId(e.target.value)} className={field}>
              <option value="">Someone not on file yet</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>{p.full_name}</option>
              ))}
            </select>
          </div>
        ) : null}
        <div>
          <label htmlFor="invite_role" className={label}>Role</label>
          {person ? (
            <p id="invite_role" className="mt-1 py-2 text-[13px] text-ink">Owner</p>
          ) : (
            <select id="invite_role" value={role} onChange={(e) => setRole(e.target.value)} className={field}>
              {roles.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
          )}
        </div>
        {newOwner ? (
          <div>
            <label htmlFor="invite_name" className={label}>Their name</label>
            <input id="invite_name" name="full_name" required autoComplete="off" className={field} />
          </div>
        ) : null}
        <div>
          <label htmlFor="invite_email" className={label}>Email they will sign in with</label>
          <input key={personId} id="invite_email" name="email" type="email" required autoComplete="off" defaultValue={person?.email ?? ""} className={field} />
        </div>
        {newOwner && units.length > 0 ? (
          <div>
            <label htmlFor="invite_unit" className={label}>Unit{optional}</label>
            <select id="invite_unit" name="unit_id" defaultValue="" className={field}>
              <option value="">Choose later</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>{u.label}</option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
      <p className="text-[12px] text-mute">
        The link works once, only for that email, for {chosenRole === "owner" ? OWNER_INVITE_DAYS : STAFF_INVITE_DAYS} days. We may ask for your authenticator code first, so nobody
        can hand out access from a browser you left open.
      </p>

      {state?.error ? (
        <p role="alert" className="border-l-[3px] border-bad bg-bad-tint px-3 py-2 text-[13px] text-bad-text">{state.error}</p>
      ) : null}

      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Creating…" : "Create invite link"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-md border border-line-strong px-4 py-2 max-sm:min-h-[44px] text-[13px] text-ink hover:bg-fill">
          Cancel
        </button>
      </div>
    </form>
  );
}
