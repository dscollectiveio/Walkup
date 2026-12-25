import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Where a switch may land. Never an address from the form. */
const LANDING: Record<string, string> = { setup: "/setup/building" };

/**
 * Switches the signed-in person to another of their buildings (DECISIONS #73). A plain form post, not a server action, so
 * the browser loads the whole app again and nothing from the last building stays on screen. The database checks that they
 * have a role there.
 */
export async function POST(request: NextRequest) {
  const home = new URL("/", request.nextUrl.origin);
  // Another site can't switch someone's building.
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.get("host")) return new NextResponse(null, { status: 403 });

  const form = await request.formData().catch(() => null);
  const supabase = await createClient();
  const { error } = await supabase.rpc("choose_building", { p_association_id: String(form?.get("building") ?? "") });
  if (error) {
    console.error("choose_building failed", error.code);
    return NextResponse.redirect(home, 303);
  }
  const landing = LANDING[String(form?.get("then") ?? "")];
  return NextResponse.redirect(landing ? new URL(landing, request.nextUrl.origin) : home, 303);
}
