import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { READ_ONLY_COOKIE, isReadOnlyRefusal } from "@/lib/billing/read-only-paths";
import { BUILDING_HEADER, SWITCHED_COOKIE, isSwitchedRefusal } from "@/lib/tab-building";

/**
 * Supabase client for Server Components and Server Actions.
 *
 * Uses the publishable (anon) key only. There is no service-role client
 * anywhere in this codebase, deliberately: the service role bypasses RLS
 * entirely, and every policy in 0002 exists precisely so that authorization
 * does not depend on application code remembering to scope a query.
 *
 * If something genuinely needs to bypass RLS later, it should be a
 * SECURITY DEFINER function with its own authorization check — the pattern
 * post_journal_entry already uses — not a privileged client.
 */
export async function createClient() {
  const cookieStore = await cookies();
  // Only on a save: the building the tab was opened for (src/proxy.ts). The database refuses it if another is chosen now.
  const building = (await headers()).get(BUILDING_HEADER);

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: {
        // When the database refuses a change because the building is read-only (0120), tell the banner, whatever words the
        // screen itself uses. A page that is only being read can't set a cookie, and doesn't need to.
        fetch: async (input, init) => {
          const sent = new Headers(init?.headers);
          if (building) sent.set(BUILDING_HEADER, building);
          const res = await fetch(input, building ? { ...init, headers: sent } : init);
          if (res.status >= 400) {
            const body = await res.clone().text().catch(() => "");
            const cookie = isReadOnlyRefusal(body) ? READ_ONLY_COOKIE : isSwitchedRefusal(body) ? SWITCHED_COOKIE : null;
            try {
              if (cookie) cookieStore.set(cookie, String(Date.now()), { maxAge: 1, httpOnly: true, sameSite: "lax", path: "/" });
            } catch {}
          }
          return res;
        },
      },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Server Components cannot set cookies. The middleware refreshes
            // the session instead, so swallowing this is correct rather than
            // merely convenient.
          }
        },
      },
    },
  );
}

/**
 * The few user fields display code needs, read from verified JWT claims
 * (supabase.auth.getClaims()). Not for gating anything: use getUser() for that.
 */
export type SessionUser = { id: string; email: string; user_metadata: Record<string, unknown> };

export function sessionUser(
  claims: { sub?: string; email?: string; user_metadata?: Record<string, unknown> } | null | undefined,
): SessionUser | null {
  if (!claims?.sub) return null;
  return { id: claims.sub, email: claims.email ?? "", user_metadata: claims.user_metadata ?? {} };
}

/**
 * The signed-in user, verified against the auth server.
 *
 * getUser() rather than getSession(): getSession reads the cookie and trusts
 * it, so it must never gate anything. getUser revalidates the token.
 */
export async function getUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}
