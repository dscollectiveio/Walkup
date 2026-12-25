import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { PENDING_INVITE_COOKIE } from "@/lib/invite-cookie";
import { VOUCHED_COOKIE } from "@/lib/security/trusted-device-cookies";
import { ACTIVITY_COOKIE, decodeActivity, encodeActivity, idleDecision, isPrefetchRequest } from "@/lib/security/session-policy";

// Set once we've seen this user's persons row, so later requests skip that
// query. Convenience only (like the redirect it feeds): pages already degrade
// gracefully for someone with no association, and RLS is the real check.
const MEMBER_COOKIE = "walkup.member";

// /invite is public because a redeemer may not have an account yet — the
// invite page itself handles sign-up, and the redemption RPC is the real
// authorization check, not this list. /security, /privacy, and /policies
// are public because they're static trust pages (no data access) — a
// prospective board reads them before deciding to sign up at all, and
// /privacy specifically must be reachable pre-signup since signup requires
// agreeing to it.
const PUBLIC_PATHS = [
  // The public features page.
  "/features",
  "/form-1120-h",
  // Files crawlers and link previews fetch without signing in.
  "/sitemap.xml",
  "/opengraph-image",
  "/twitter-image",
  "/manifest.webmanifest",
  "/.well-known/security.txt",
  // Scheduled jobs call with a shared secret, never a login. Each route
  // checks `Authorization: Bearer $CRON_SECRET` itself and refuses without it
  // (see src/app/api/cron/*/route.ts). Without this entry the redirect below
  // sent the daily bank sync to /login and it never ran.
  "/api/cron",
  // Plaid posts webhooks with no session. The route verifies Plaid's ES256
  // signature over the raw body itself and 401s on anything else
  // (src/app/api/plaid/webhook/route.ts); exact path, not /api/plaid.
  "/api/plaid/webhook",
  // Resend posts delivery events (bounces, complaints) with no session. The
  // route verifies the Svix signature over the raw body itself and 400s on
  // anything else (src/app/api/email/webhook/route.ts); exact path.
  "/api/email/webhook",
  // Stripe posts billing events (Walkup's own subscription) with no session.
  // The route verifies the Stripe-Signature HMAC over the raw body itself and
  // 400s on anything else (src/app/api/stripe/webhook/route.ts); exact path.
  "/api/stripe/webhook",
  // Stripe posts events from associations' connected accounts (online dues,
  // DECISIONS #57) with no session; same signature check, its own secret
  // (src/app/api/stripe/connect/webhook/route.ts); exact path.
  "/api/stripe/connect/webhook",
  // An owner's unsubscribe link works signed out: the 48-byte token in it is the
  // whole credential, and the page only ever changes that person's email
  // preferences (src/app/unsubscribe, DECISIONS #36).
  "/unsubscribe",
  "/login", "/signup", "/forgot-password", "/auth", "/invite", "/security", "/privacy", "/terms", "/policies"];

// Reachable while signed in but not yet at AAL2, so a user can actually
// complete enrollment or the challenge instead of being redirected in place.
const MFA_EXEMPT_PATHS = ["/account/mfa", "/login/mfa-challenge"];

// Reachable once AAL2 is satisfied but before the caller has a persons row
// anywhere — creating a building, or redeeming an invite into one.
const ONBOARDING_EXEMPT_PATHS = ["/welcome", "/sample", "/onboarding", "/invite", "/api/address"];

// What an account with no authenticator yet may open (docs/specs/two-step-at-bank.md): the sample building, which is
// made up, and the setup of its own empty building, which goes through the 0118 setup functions. Everything else asks
// for two-step first, and the database refuses it regardless.
const BEFORE_TWO_STEP_PATHS = ["/welcome", "/sample", "/onboarding", "/setup/building", "/api/address"];

// An unsubscribe link must work for anyone who opens it, including a person who
// happens to be signed in at the first step of two-step sign-in, or signed in
// with no building yet. The page reads and changes only the token holder's own
// email preferences (0055), so it needs neither check.
const ALWAYS_REACHABLE_PREFIXES = ["/unsubscribe/"];

// After an idle sign-out these public pages stay where they are; every other
// path goes to /login with a notice.
const STAY_PUT_PUBLIC = (path: string) =>
  !(path === "/" || path === "/login" || path === "/signup" || path === "/forgot-password");

const activityCookieOptions = {
  path: "/",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  // Longer than the timeout so the proxy, not the browser, decides.
  maxAge: 60 * 60 * 24 * 30,
};

function isPublicPath(path: string): boolean {
  return path === "/" || PUBLIC_PATHS.some((p) => path.startsWith(p));
}

function idleLoginUrl(request: NextRequest): URL {
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("notice", "idle");
  return url;
}

/**
 * Refreshes the auth token on every request and redirects unauthenticated
 * traffic to /login, signed-in-but-not-MFA'd traffic to enrollment or a
 * challenge (except the few BEFORE_TWO_STEP_PATHS a new account may use), and MFA'd-but-association-less traffic to onboarding.
 *
 * The redirect is convenience, not security, for the auth check — every
 * table is behind RLS, so an unauthenticated request that slipped past this
 * would read nothing anyway. The MFA check is different: migration 0025
 * makes AAL2 a real database-level requirement (via session_is_aal2(), wired
 * into has_role_in/owned_unit_ids/current_person_id), so this redirect is a
 * UX convenience layered on top of an enforcement that holds even if this
 * file is ever misconfigured or bypassed. The onboarding check is convenience
 * too — every page that reads an association already fails gracefully
 * ("No association is visible to you.") for someone with none; this just
 * saves them from landing on that message instead of somewhere useful.
 */
export async function updateSession(request: NextRequest) {
  // The root layout reads this to give the landing page the whole width.
  request.headers.set("x-walkup-path", request.nextUrl.pathname);
  let response = NextResponse.next({ request });
  // Set once a signed-in request is seen, and re-applied if the Supabase
  // client swaps `response` for a new one while refreshing the token.
  let stampActivity: string | null = null;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
          if (stampActivity) response.cookies.set(ACTIVITY_COOKIE, stampActivity, activityCookieOptions);
        },
      },
    },
  );

  // getClaims verifies the access token's signature locally (no round trip to
  // the auth server) and refreshes it when it has expired — the same two jobs
  // getUser did here, without a network call on every navigation. Where the
  // project still uses a shared-secret JWT, supabase-js falls back to asking
  // the auth server itself, so this is never weaker than getUser was.
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims?.sub ? { id: claimsData.claims.sub } : null;

  const path = request.nextUrl.pathname;
  // "/" is the landing page for signed-out visitors (and the Dashboard for
  // everyone else), so it is public on its own — never as a prefix.
  const isPublic = isPublicPath(path);

  const now = Date.now();

  if (user) {
    // Idle timeout (SECURITY_POLICY 4d): a cookie, not a database call. It is
    // rewritten at most once a minute. A missing cookie is stamped, not
    // treated as expired, so sessions that began before this shipped survive.
    // Signed when ACTIVITY_COOKIE_SECRET is set, so the timestamp can't be written by hand. A prefetch (the browser
    // loading a link ahead of time) is not a person acting, so it never refreshes the stamp.
    const secret = process.env.ACTIVITY_COOKIE_SECRET?.trim() || undefined;
    const decision = idleDecision(await decodeActivity(request.cookies.get(ACTIVITY_COOKIE)?.value, secret, now), now);
    if (decision.action === "expire") {
      try {
        await supabase.auth.signOut();
      } catch {
        // The cookies are cleared below either way.
      }
      const expired = isPublicPath(path) && STAY_PUT_PUBLIC(path)
        ? response
        : NextResponse.redirect(idleLoginUrl(request));
      if (expired !== response) {
        for (const c of response.cookies.getAll()) expired.cookies.set(c);
      }
      expired.cookies.delete(ACTIVITY_COOKIE);
      expired.cookies.delete(MEMBER_COOKIE);
      return expired;
    }
    if (decision.action === "stamp" && !isPrefetchRequest(request.headers)) {
      stampActivity = await encodeActivity(now, secret);
      response.cookies.set(ACTIVITY_COOKIE, stampActivity, activityCookieOptions);
    }
  } else if (request.cookies.get(ACTIVITY_COOKIE)) {
    // Signed out: drop the stamp so the next sign-in starts clean instead of
    // inheriting a stale one.
    response.cookies.delete(ACTIVITY_COOKIE);
  }

  if (!user) {
    if (isPublic) return response;
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const hasVerifiedFactor = aal?.nextLevel === "aal2";
  let challengeCleared = aal?.currentLevel === "aal2";
  // A remembered device (0118). The cookie only says it is worth asking; the database gives the answer.
  if (hasVerifiedFactor && !challengeCleared && request.cookies.get(VOUCHED_COOKIE)) {
    const { data: vouched } = await supabase.rpc("session_is_aal2");
    challengeCleared = vouched === true;
    if (vouched === false) response.cookies.delete(VOUCHED_COOKIE);
  }

  const mfaTarget = !hasVerifiedFactor
    ? "/account/mfa"
    : !challengeCleared
      ? "/login/mfa-challenge"
      : null;

  // Only asked once MFA is fully satisfied — no point querying persons for
  // someone who's about to be redirected to enrollment anyway. persons_select
  // already permits "my own row" at AAL1 (DECISIONS #26's one accepted gap),
  // so this read is always safe regardless of AAL, it's just wasted work here.
  const beforeTwoStep = mfaTarget === "/account/mfa";
  const pendingInvite = request.cookies.get(PENDING_INVITE_COOKIE)?.value;
  let needsOnboarding = false;
  if ((!mfaTarget || beforeTwoStep) && request.cookies.get(MEMBER_COOKIE)?.value !== user.id) {
    const { data: ownPerson } = await supabase
      .from("persons")
      .select("id")
      .eq("auth_user_id", user.id)
      .limit(1);
    needsOnboarding = !ownPerson || ownPerson.length === 0;
    if (!needsOnboarding) {
      response.cookies.set(MEMBER_COOKIE, user.id, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 60 * 60 * 24 * 30,
      });
    }
  }

  // A pending invite (set by signUp() in login/actions.ts) takes the place of
  // the generic "create a building" page — someone who signed up from an
  // invite link should redeem that invite, not start a new building.
  const onboardingTarget = pendingInvite ? `/invite/${pendingInvite}` : "/welcome";

  // A new account: look around, or set up a building, before any authenticator. Someone joining by invite sets up
  // two-step first, because that building already holds other people's details.
  if (beforeTwoStep && !pendingInvite) {
    if (BEFORE_TWO_STEP_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) return response;
    if (path === "/" || path === "/login" || path === "/signup" || path === "/forgot-password") {
      const url = request.nextUrl.clone();
      url.pathname = needsOnboarding ? "/welcome" : "/setup/building";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  if (path === "/login" || path === "/signup" || path === "/forgot-password") {
    const url = request.nextUrl.clone();
    url.pathname = mfaTarget ?? (needsOnboarding ? onboardingTarget : "/");
    return NextResponse.redirect(url);
  }

  if (ALWAYS_REACHABLE_PREFIXES.some((p) => path.startsWith(p))) return response;

  if (mfaTarget && !MFA_EXEMPT_PATHS.includes(path)) {
    const url = request.nextUrl.clone();
    url.pathname = mfaTarget;
    url.search = "";
    // A password reset needs the two-step code first; come back afterwards.
    if (path === "/reset-password" || (beforeTwoStep && (path.startsWith("/setup/") || path.startsWith("/invite/")))) url.searchParams.set("next", path);
    return NextResponse.redirect(url);
  }

  if (
    !mfaTarget &&
    needsOnboarding &&
    !ONBOARDING_EXEMPT_PATHS.some((p) => path.startsWith(p))
  ) {
    const url = request.nextUrl.clone();
    url.pathname = onboardingTarget;
    return NextResponse.redirect(url);
  }

  return response;
}
