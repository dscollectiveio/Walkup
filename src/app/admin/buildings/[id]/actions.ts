"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export interface PlatformNoteState {
  ok?: boolean;
  error?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function platformAdmin() {
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  return isAdmin === true ? supabase : null;
}

const idOf = (formData: FormData, key: string): string | null => {
  const v = String(formData.get(key) ?? "");
  return UUID.test(v) ? v : null;
};

export async function addNote(_prev: PlatformNoteState | null, formData: FormData): Promise<PlatformNoteState> {
  const supabase = await platformAdmin();
  if (!supabase) return { error: "Only a platform admin can keep notes." };
  const id = idOf(formData, "association_id");
  const body = String(formData.get("body") ?? "").trim();
  if (!id) return { error: "Pick a building." };
  if (!body) return { error: "Write something first." };
  if (body.length > 1000) return { error: "Keep a note under 1,000 characters." };
  const { error } = await supabase.rpc("platform_note_add", { p_association_id: id, p_body: body });
  if (error) return { error: error.message };
  revalidatePath(`/admin/buildings/${id}`);
  return { ok: true };
}

export async function deleteNote(_prev: PlatformNoteState | null, formData: FormData): Promise<PlatformNoteState> {
  const supabase = await platformAdmin();
  if (!supabase) return { error: "Only a platform admin can delete notes." };
  const noteId = idOf(formData, "note_id");
  const id = idOf(formData, "association_id");
  if (!noteId || !id) return { error: "Pick a note." };
  const { error } = await supabase.rpc("platform_note_delete", { p_note_id: noteId });
  if (error) return { error: error.message };
  revalidatePath(`/admin/buildings/${id}`);
  return { ok: true };
}

/** Stops (or restarts) every email Walkup sends for one building. The reason is kept and shown to the board. */
export async function setEmailSuspended(_prev: PlatformNoteState | null, formData: FormData): Promise<PlatformNoteState> {
  const supabase = await platformAdmin();
  if (!supabase) return { error: "Only a platform admin can suspend email." };
  const id = idOf(formData, "association_id");
  const suspend = formData.get("suspend") === "1";
  const reason = String(formData.get("reason") ?? "").trim();
  if (!id) return { error: "Pick a building." };
  if (suspend && !reason) return { error: "Give a short reason, so it is clear later why email was stopped." };
  const { error } = await supabase.rpc("email_suspend", { p_association_id: id, p_suspended: suspend, p_reason: suspend ? reason : "" });
  if (error) return { error: error.message };
  revalidatePath(`/admin/buildings/${id}`);
  revalidatePath("/admin");
  return { ok: true };
}
