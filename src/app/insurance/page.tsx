import { aiConfigured } from "@/lib/ai/client";
import { createClient } from "@/lib/supabase/server";
import { Restricted } from "@/components/ui";
import { runCoverageCheck } from "@/lib/insurance/coverage-check";
import { stateNameFor } from "@/lib/insurance/market-verify";
import { loadCheckInput, loadInsuranceContext, loadPolicies } from "@/lib/insurance/queries";
import { InsuranceTabs, viewFor } from "./components/insurance-tabs";
import { Disclaimer, InsuranceHeader } from "./components/page-header";
import { CoverageTab } from "./tabs/coverage";
import { MarketTab } from "./tabs/market";
import { OwnerView } from "./tabs/owner-view";
import { getViewer } from "@/lib/owner/viewer";
import type { QuotesSearch } from "./tabs/sent";

export const dynamic = "force-dynamic";
// Uploads on Your coverage start reads; Get quotes searches, quote requests and
// composing from a finding call the model (insurance-spec §3.1).
export const maxDuration = 300;

/**
 * /insurance (insurance-spec §3, §9): one page, two tabs, Your coverage and Get quotes. Readers (board and
 * accountant) see the tabs; owners see the owner view; anyone else sees Restricted.
 */
export default async function InsurancePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string } & QuotesSearch>;
}) {
  const sp = await searchParams;
  const view = viewFor(sp.view);
  const supabase = await createClient();
  const ctx = await loadInsuranceContext(supabase);
  if (!ctx) return <Restricted what="insurance records" />;
  if (!ctx.canRead) {
    if (ctx.isMember) {
      // The outside roles (0080) read the published summary; asking the board for a certificate is an owner's request.
      const viewer = await getViewer();
      const canAsk = !viewer || viewer.roles.some((r) => r === "owner" || r === "board_admin" || r === "board_member" || r === "accountant");
      return <OwnerView supabase={supabase} ctx={ctx} canAsk={canAsk} />;
    }
    return <Restricted what="insurance records" />;
  }

  const assoc = ctx.association.id;
  const [policies, checkInput, sent] = await Promise.all([
    loadPolicies(supabase, assoc, ctx.todayIso),
    loadCheckInput(supabase, ctx.association, ctx.todayIso),
    supabase.from("insurance_quote_requests").select("id", { count: "exact", head: true }).eq("association_id", assoc).eq("status", "sent"),
  ]);
  const check = runCoverageCheck(checkInput);
  const stateCode = (ctx.association.state_code ?? "").toUpperCase();
  const stateName = stateCode ? stateNameFor(stateCode) : "your state";
  const aiOn = aiConfigured();

  return (
    <div className="space-y-6">
      <InsuranceHeader isBoard={ctx.isBoard} />
      <InsuranceTabs active={view} sent={sent.count ?? 0} />
      {view === "market" ? (
        <MarketTab supabase={supabase} ctx={ctx} policies={policies} check={check} aiOn={aiOn} sp={sp} />
      ) : (
        <CoverageTab supabase={supabase} ctx={ctx} policies={policies} check={check} aiOn={aiOn} stateName={stateName} />
      )}
      <Disclaimer />
    </div>
  );
}
