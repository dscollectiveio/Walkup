import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/security/safe-next";
import { AuthShell } from "@/components/auth/auth-shell";
import { BackToSignIn } from "@/components/auth/back-to-sign-in";
import { MfaSetupForm } from "./mfa-setup-form";

export const dynamic = "force-dynamic";

const enrolledJustNow = (createdAt: string) => Date.now() - new Date(createdAt).getTime() < 10 * 60 * 1000;

/**
 * Two-step setup. proxy.ts sends a signed-in person here the first time they
 * open anything beyond the sample building and the setup of their own empty
 * building (docs/specs/two-step-at-bank.md): the bank connection, for most.
 */
export default async function MfaSetupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next, "/");
  const supabase = await createClient();

  const { data: factorsData } = await supabase.auth.mfa.listFactors();
  const totpFactors = factorsData?.all.filter((f) => f.factor_type === "totp") ?? [];

  const verified = totpFactors.find((f) => f.status === "verified");
  if (verified) {
    // Just enrolled (this render follows the verify action): stay, so the
    // recovery codes on screen survive. Anyone else with a factor has no
    // business here.
    if (!enrolledJustNow(verified.created_at)) redirect(next);
    return (
      <AuthShell step={2} title="Secure your account" footer={<BackToSignIn />}>
        <MfaSetupForm factorId="" qrCode="" secret="" uri="" next={next} completed />
      </AuthShell>
    );
  }

  // Clear abandoned attempts before starting fresh — Supabase caps how many
  // unverified factors one account can hold, and a stale one from a reload
  // would otherwise make enroll() fail.
  const stale = totpFactors.filter((f) => f.status === "unverified");
  for (const staleFactor of stale) {
    await supabase.auth.mfa.unenroll({ factorId: staleFactor.id });
  }

  const { data: enrolled, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `Walkup ${new Date().toISOString().slice(0, 10)}`,
  });

  if (error || !enrolled) {
    return (
      <AuthShell step={2} title="Couldn't start two-step sign-in" subtitle={error?.message ?? "Try refreshing the page."} footer={<BackToSignIn />}>
        <a href="/account/mfa" className="font-semibold text-ink underline underline-offset-2">Try again</a>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      step={2}
      title="Secure your account"
      footer={<BackToSignIn />}
      subtitle={
        <>Your building&rsquo;s money is next, so sign-in gets a second step: a 6-digit code from an app on your phone. It takes about a minute.</>
      }
      aside={{
        heading: "Two-step sign-in protects the books if a password is stolen.",
        body: "From now on, signing in is your password plus a code from your phone. It takes seconds, and it means a leaked password alone can't open your association's records.",
      }}
    >
      <MfaSetupForm factorId={enrolled.id} qrCode={enrolled.totp.qr_code} secret={enrolled.totp.secret} uri={enrolled.totp.uri} next={next} />
    </AuthShell>
  );
}
