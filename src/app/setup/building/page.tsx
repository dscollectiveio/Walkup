import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient, getUser } from "@/lib/supabase/server";
import { AddMoreDetails, WizardFrame, wizardButton } from "@/components/setup/wizard";
import { BuildingAddressForm } from "@/app/onboarding/create-building-form";
import { saveAddress } from "./actions";
import { leaveSetup, newBuilding } from "@/lib/setup/building-access";
import { UnitsForm } from "./units-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set up your building | Walkup" };

const TOTAL = 2;

/**
 * The Building wizard once a building exists. With no step in the address it opens the first screen that still needs an
 * answer, worked out from what is saved, so leaving and coming back carries on in the right place.
 */
export default async function BuildingSetupPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  if (!(await getUser())) redirect("/login");
  const supabase = await createClient();
  // Before two-step, a new account's own empty building is read through one narrow function (0118).
  const fresh = await newBuilding(supabase);
  const { data } = fresh ? { data: [{ ...fresh, board_contact_email: null }] } : await supabase
    .from("associations")
    .select("id, display_name, street_address, city, state_code, postal_code, county, board_contact_email")
    .order("created_at")
    .order("id")
    .limit(1);
  const building = data?.[0];
  if (!building) return leaveSetup(supabase);
  const { data: isAdmin } = fresh ? { data: true } : await supabase.rpc("has_role_in", { assoc: building.id, roles: ["board_admin"] });
  if (isAdmin !== true) redirect("/");
  const { data: unitRows, error } = fresh ? { data: fresh.units, error: null } : await supabase.from("units").select("id, label").eq("association_id", building.id).order("sort_order").order("label");
  if (error) throw new Error("Units could not be loaded");
  const units = (unitRows ?? []) as { id: string; label: string }[];

  const asked = (await searchParams).step;
  const step =
    asked === "address" || asked === "units"
      ? asked
      : !building.street_address
        ? "address"
        : units.length === 0
          ? "units"
          : "done";

  if (step === "address") {
    return (
      <WizardFrame area="Building" step={1} total={TOTAL} title="Where is your building?" exitHref={fresh ? null : "/"}>
        <BuildingAddressForm
          action={saveAddress}
          askName={false}
          address={{
            street: building.street_address ?? "",
            city: building.city ?? "",
            state: building.state_code ?? "",
            postalCode: building.postal_code ?? "",
            county: building.county ?? null,
          }}
        />
      </WizardFrame>
    );
  }

  if (step === "units") {
    return (
      <WizardFrame area="Building" step={2} total={TOTAL} title="How many units are there?" backHref="/setup/building?step=address" exitHref={fresh ? null : "/"}>
        <UnitsForm existing={units} />
      </WizardFrame>
    );
  }

  return (
    <WizardFrame area="Building" total={TOTAL} title="You're set" hint={`${building.display_name} is ready.`} backHref="/setup/building?step=units">
      <div className="rounded-lg bg-fill p-4">
        <p className="text-[15px] font-semibold text-ink">
          {units.length} {units.length === 1 ? "unit" : "units"}
        </p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {units.slice(0, 24).map((u) => (
            <li key={u.id} className="rounded-md border border-line bg-paper px-2.5 py-1 text-[13px] text-ink">{u.label}</li>
          ))}
          {units.length > 24 ? <li className="px-1 py-1 text-[13px] text-mute">and {units.length - 24} more</li> : null}
        </ul>
      </div>
      <div className="mt-6">
        <Link href="/setup/bank" className={wizardButton}>Next: see your money</Link>
        <p className="mt-2 text-center text-[13px] text-mute">Connect your bank to see what came in and what went out. Walkup can never move money.</p>
        {fresh ? (
          <p className="mt-1 text-center text-[13px] text-mute">First you&rsquo;ll add a second step to your sign-in, so a stolen password can&rsquo;t open your building&rsquo;s money.</p>
        ) : (
          <p className="mt-1 text-center">
            <Link href="/" className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-ink underline underline-offset-4 hover:no-underline">Go to Home</Link>
          </p>
        )}
      </div>
      <AddMoreDetails
        items={[
          { label: "Owner names", href: "/setup/owners" },
          { label: "Ownership percentages", href: "/building#units-and-people" },
          {
            label: building.board_contact_email ? `Who owners write to (now ${building.board_contact_email})` : "Who owners write to",
            href: "/building?edit=board_contact_email",
          },
        ]}
      />
    </WizardFrame>
  );
}
