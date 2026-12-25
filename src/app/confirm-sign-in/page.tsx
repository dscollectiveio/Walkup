import { AuthShell } from "@/components/auth/auth-shell";
import { safeNext } from "@/lib/security/safe-next";
import { ConfirmSignInForm } from "./confirm-sign-in-form";

export const metadata = { title: "Confirm your sign-in | Walkup" };
export const dynamic = "force-dynamic";

/** Why the code is asked for, in plain words. `why` only picks one of these; its text is never shown. */
const REASONS: Record<string, string> = {
  bank: "Walkup checks it's really you before a bank is connected.",
  password: "Walkup checks it's really you before your password changes.",
  access: "Walkup checks it's really you before anyone's access changes.",
  default: "Walkup checks it's really you before this change.",
};

/**
 * Asked for before roles or invites change, a bank is connected or a password is changed (SECURITY_POLICY 4d). The proxy has
 * already required a two-step session to get here; this asks for a code again
 * so the change is tied to someone at the keyboard right now.
 */
export default async function ConfirmSignInPage({ searchParams }: { searchParams: Promise<{ next?: string; why?: string }> }) {
  const { next, why } = await searchParams;
  return (
    <AuthShell
      title="Confirm your sign-in"
      subtitle={`${REASONS[why ?? ""] ?? REASONS.default} Enter the 6-digit code from your authenticator app.`}
      aside={{
        heading: "A quick check first.",
        body: "If someone else is at your computer, they can't do this without your phone.",
      }}
    >
      <ConfirmSignInForm next={safeNext(next, "/building")} />
    </AuthShell>
  );
}
