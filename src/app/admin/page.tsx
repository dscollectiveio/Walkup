import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Restricted } from "@/components/ui";
import { billingEnabled } from "@/lib/billing/config";
import { buildAdminBuildings } from "@/lib/admin/buildings";
import { BuildingsList } from "./buildings-list";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Platform admin" };

/**
 * Platform admin only (DECISIONS #31): every building that has an account, its status and subscription, one row each.
 * A row opens the building. Account facts, counts and flags only: no association's ledger, bank, documents or owner
 * names are read here.
 */
export default async function PlatformAdminPage() {
  const now = new Date();
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (isAdmin !== true) return <Restricted what="platform settings" />;

  const [overview, billing, health] = await Promise.all([
    supabase.rpc("platform_buildings_overview"),
    supabase.rpc("billing_admin_overview"),
    supabase.rpc("platform_buildings_health"),
  ]);
  const error = overview.error ?? billing.error ?? health.error;
  const rows = buildAdminBuildings(
    (overview.data ?? []) as Record<string, unknown>[],
    (billing.data ?? []) as Record<string, unknown>[],
    (health.data ?? []) as Record<string, unknown>[],
    now,
    billingEnabled(),
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[20px] font-bold tracking-tight text-ink">Platform admin</h1>
        <p className="mt-1 text-mute">
          Every building with an account, its status and subscription. Select one to see its details.{" "}
          {billingEnabled() ? "" : "Billing is off, so every building has full use. "}
          <Link href="/admin/billing" className="text-ink underline underline-offset-2">
            Billing, notices and refunds
          </Link>
          {" · "}
          <Link href="/admin/partners" className="text-ink underline underline-offset-2">
            Insurance partners
          </Link>
          {" · "}
          <Link href="/admin/tax-templates" className="text-ink underline underline-offset-2">
            Tax templates
          </Link>
          .
        </p>
      </div>
      {error ? <p className="text-[13px] text-bad-text">Couldn&rsquo;t load every building: {error.message}</p> : null}
      <BuildingsList rows={rows} now={now.getTime()} />
    </div>
  );
}
