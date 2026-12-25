import "server-only";
import type { createClient } from "@/lib/supabase/server";

/**
 * Keeps who agreed to the Terms, when, and which version (1.008). A new sign-up has no session until the email is
 * confirmed, so the version travels with the login and the first signed-in request records it (0118). A failure never
 * blocks anyone: the version stays on the login and the next sign-in tries again.
 */
export async function recordTermsAcceptance(supabase: Awaited<ReturnType<typeof createClient>>): Promise<void> {
  const { error } = await supabase.rpc("record_my_terms_acceptance");
  if (error) console.error("[terms] not recorded", error.code);
}
