"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { MIN_PASSWORD } from "@/lib/security/password";
import { forgetDevices } from "@/lib/security/trusted-device";

export type AccountResult = { ok: true; message: string } | { error: string } | null;

/**
 * Changes the signed-in person's password from the Account page. The session
 * is already two-step verified (proxy.ts sends anyone else to the code
 * screen), which is what Supabase checks before allowing the change. Unlike
 * the reset-link flow, this stays on the page and keeps the person signed in.
 */
export async function changePassword(_prev: AccountResult, formData: FormData): Promise<AccountResult> {
  const password = String(formData.get("password") ?? "");
  if (password.length < MIN_PASSWORD) {
    return { error: `Use at least ${MIN_PASSWORD} characters. A few random words works well.` };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { error: "That's your current password. Choose a new one." };
    // A remembered device skipped the code at sign-in; a new password always needs one.
    if (error.code === "insufficient_aal") redirect(`/confirm-sign-in?next=${encodeURIComponent("/account?tab=security")}&why=password`);
    if (error.code === "weak_password") return { error: "That password is too easy to guess or has appeared in a data breach. Choose another." };
    if (error.code === "reauthentication_needed") return { error: "For safety, sign out and back in, then change your password." };
    return { error: "Couldn't change your password. Try again." };
  }
  return { ok: true, message: "Password changed. Use it the next time you sign in. Remembered devices will ask for a code again." };
}

/** Signs this person out everywhere except this browser: a lost phone, a shared computer. */
export async function signOutOtherDevices(): Promise<AccountResult> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) return { error: "Couldn't sign out your other devices. Try again." };
  revalidatePath("/account");
  return { ok: true, message: "Signed out everywhere else. This browser stays signed in." };
}

/** Every remembered browser, this one included, asks for a code at its next sign-in. */
export async function forgetAllDevices(): Promise<AccountResult> {
  const supabase = await createClient();
  if (!(await forgetDevices(supabase))) return { error: "Couldn't forget your devices. Try again." };
  revalidatePath("/account");
  return { ok: true, message: "Done. Every device will ask for a code at the next sign-in." };
}
