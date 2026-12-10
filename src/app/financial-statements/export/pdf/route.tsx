import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildReportPdf } from "./build";

export const dynamic = "force-dynamic";

/**
 * PDF export, same data.ts loader as the page and the Excel export. The same builder produces the PDF that the
 * "Email report" action attaches to the email Walkup sends.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const built = await buildReportPdf(supabase, request.nextUrl.searchParams);
  if (!built.ok) return NextResponse.json({ error: built.error }, { status: built.status });

  const { filename, buffer } = built;
  // HTTP headers must be plain ASCII (an em dash in a header throws and the download 500s),
  // so send an ASCII fallback plus the real name in the RFC 5987 form.
  const asciiName = filename.replace(/[^\x20-\x7e]/g, "-");

  return new NextResponse(buffer as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  });
}
