import Link from "next/link";
import { createClient, getUser } from "@/lib/supabase/server";
import { Lockup } from "@/components/mark";
import { InviteSignupForm } from "./invite-signup-form";
import { RedeemInviteForm } from "./redeem-invite-form";

export const dynamic = "force-dynamic";

/**
 * Three states, depending on who's looking:
 *  - no session yet: sign up (the invite token rides along, see signUp() in
 *    login/actions.ts and the PENDING_INVITE_COOKIE it sets).
 *  - signed in, MFA-verified, no persons row anywhere: redeem this invite.
 *  - signed in and already in another building: this one is added to the same
 *    login (DECISIONS #73), and the page switches to it.
 *
 * Deliberately does not preview which building/role the invite is for before
 * redemption — invites_select requires is_board(), which a recipient isn't
 * yet, so only the redeem_invite() RPC itself can actually read the row.
 */
export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const user = await getUser();

  if (!user) {
    return (
      <div className="mx-auto max-w-sm py-16">
        <Lockup />
        <h1 className="mt-4 text-[20px] font-bold tracking-tight text-ink">
          You&rsquo;ve been invited
        </h1>
        <p className="mt-2 text-mute">
          Create an account to join. It only takes a minute.
        </p>
        <InviteSignupForm token={token} />
        <p className="mt-6 text-[13px] text-mute">
          Already use Walkup?{" "}
          <Link href="/login" className="text-ink underline underline-offset-2">Sign in</Link>, then open this link again.
        </p>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("persons")
    .select("full_name")
    .eq("auth_user_id", user.id)
    .limit(1);

  // The name the board has on file, only when this login's email is the one on that record (my_invite, 0119).
  const { data: mine } = await supabase.rpc("my_invite", { p_token: token });
  const adding = Boolean(existing?.length);
  // Someone who already uses Walkup joins under the name they have.
  const knownName = (mine as { full_name?: string } | null)?.full_name?.trim() || (existing?.[0]?.full_name as string | undefined)?.trim() || null;

  return (
    <div className="mx-auto max-w-sm py-16">
      <Lockup />
      <h1 className="mt-4 text-[20px] font-bold tracking-tight text-ink">
        Join this building
      </h1>
      <p className="mt-2 text-mute">{adding ? "It is added to the login you already have. Your other building stays as it is, and you can switch between them at the top of the page." : knownName ? "The board already has your details." : "One more step: confirm your name."}</p>
      <RedeemInviteForm token={token} knownName={knownName} />
    </div>
  );
}
