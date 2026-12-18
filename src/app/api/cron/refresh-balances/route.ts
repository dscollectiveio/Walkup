import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { openSecret } from "@/lib/security/secret-box";
import { refreshConnectionBalances } from "@/lib/plaid/refresh-balances";
import { plaidErrorLog } from "@/lib/plaid";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Two checks of one bank are never closer than this, whoever runs them (the button uses the same gap). */
const MIN_GAP_SECONDS = 300;

/** Constant-time check of the bearer secret; hashing first keeps the length from leaking. */
function bearerMatches(header: string | null, secret: string): boolean {
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(header ?? ""), digest(`Bearer ${secret}`));
}

/**
 * Every six hours (vercel.json): ask each active bank for its balances and store them (0063, 0109), so every screen
 * reads a figure at most about six hours old. It reads no transaction and writes no ledger row. Like the daily sync it
 * runs as the service role with a shared secret, and this file is the only other place that does so for Plaid. Real-time
 * Balance is billed per call, so a connection checked in the last five minutes is skipped.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 500 });
  if (!bearerMatches(request.headers.get("authorization"), cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY." }, { status: 500 });
  const supabase = createServiceClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: connections, error } = await supabase.from("bank_connections").select("id").eq("status", "active");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let refreshed = 0;
  let skipped = 0;
  let failed = 0;
  for (const c of connections ?? []) {
    try {
      const { data: claimed } = await supabase.rpc("bank_balance_refresh_claim", { p_connection_id: c.id, p_min_seconds: MIN_GAP_SECONDS });
      if (claimed !== true) {
        skipped += 1;
        continue;
      }
      const { data: secret } = await supabase.from("bank_connection_secrets").select("plaid_access_token").eq("bank_connection_id", c.id).limit(1).maybeSingle();
      if (!secret) {
        failed += 1;
        continue;
      }
      const result = await refreshConnectionBalances(supabase, c.id, openSecret(secret.plaid_access_token));
      if (result.ok) refreshed += 1;
      else failed += 1;
    } catch (cause) {
      // One bank failing must not stop the others.
      console.error("Balance refresh failed for a connection", plaidErrorLog(cause));
      failed += 1;
    }
  }
  return NextResponse.json({ refreshed, skipped, failed });
}
