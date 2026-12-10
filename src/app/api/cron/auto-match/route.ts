import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { buildingTodayIso } from "@/lib/dates";
import { autoChargeServiceRpc } from "@/lib/dues/auto-charge-service-rpc";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

function bearerMatches(header: string | null, secret: string): boolean {
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(header ?? ""), digest(`Bearer ${secret}`));
}

/**
 * Daily automatic deposit matching. Vercel Cron calls it with `Authorization: Bearer $CRON_SECRET`. The work is one
 * SQL function (dues_run_auto_match) that applies deposits from payers already matched twice to one unit, for
 * associations whose board admin turned it on. Calling it twice in a day matches nothing new: every deposit is
 * logged once.
 * Counts only in the response: no name or amount leaves this route.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 500 });
  if (!bearerMatches(request.headers.get("authorization"), cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const res = await autoChargeServiceRpc<{ association_id: string; matched: number }[]>("dues_run_auto_match", {
    p_today: buildingTodayIso(),
  });
  if (res.error) {
    console.error("[walkup-auto-match] run_failed", res.error.code ?? "-");
    return NextResponse.json({ error: "Could not run automatic matching." }, { status: 500 });
  }
  const rows = res.data ?? [];
  return NextResponse.json({ associations: rows.length, matched: rows.reduce((n, r) => n + r.matched, 0) });
}
