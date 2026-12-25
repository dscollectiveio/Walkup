import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient, getUser } from "@/lib/supabase/server";
import { currentAssociationId } from "@/lib/documents/access";
import { buildingTodayIso } from "@/lib/dates";
import { AddMoreDetails, WizardFrame, wizardButton } from "@/components/setup/wizard";
import { OwnerNamesForm } from "./owner-names-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Add owner names | Walkup" };

/** "Who owns each unit?": one screen, names only, offered once dues are set up and any time from Building & Owners. */
export default async function OwnerNamesPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const user = await getUser();
  if (!user) redirect("/login");
  const supabase = await createClient();
  const associationId = await currentAssociationId(supabase);
  if (!associationId) redirect("/onboarding");
  const { data: isBoard } = await supabase.rpc("has_role_in", { assoc: associationId, roles: ["board_admin", "board_member"] });
  if (isBoard !== true) redirect("/");

  const [unitsRes, ownersRes, meRes] = await Promise.all([
    supabase.from("units").select("id, label").eq("association_id", associationId).order("sort_order").order("label"),
    supabase.from("unit_owners").select("unit_id, effective_to, persons(full_name)").eq("association_id", associationId),
    supabase.from("persons").select("full_name").eq("association_id", associationId).eq("auth_user_id", user.id).limit(1),
  ]);
  if (unitsRes.error || ownersRes.error) throw new Error("Units could not be loaded");
  const units = (unitsRes.data ?? []) as { id: string; label: string }[];
  if (units.length === 0) redirect("/setup/building");

  const today = buildingTodayIso();
  const current = new Map<string, string[]>();
  const everOwned = new Set<string>();
  for (const o of ownersRes.data ?? []) {
    everOwned.add(o.unit_id as string);
    if (o.effective_to && (o.effective_to as string) < today) continue;
    const name = (o.persons as unknown as { full_name: string } | null)?.full_name ?? "Owner";
    current.set(o.unit_id as string, [...(current.get(o.unit_id as string) ?? []), name]);
  }
  // A unit whose earlier owner left needs a date, which Building & Owners asks for.
  const open = units.filter((u) => !everOwned.has(u.id));

  if ((await searchParams).step !== "done" && open.length > 0) {
    return (
      <WizardFrame
        area="Owners"
        step={1}
        total={1}
        title="Who owns each unit?"
        hint="Names only. Leave any you don't know. Nobody is emailed or invited."
        skipHref="/"
      >
        <OwnerNamesForm units={open} me={(meRes.data?.[0]?.full_name as string | undefined) ?? null} />
      </WizardFrame>
    );
  }

  const missing = units.filter((u) => !current.has(u.id)).length;
  return (
    <WizardFrame
      area="Owners"
      total={1}
      title="You're set"
      hint={missing > 0 ? `${missing} ${missing === 1 ? "unit has" : "units have"} no owner yet. Add ${missing === 1 ? "it" : "them"} any time.` : "Every unit has an owner."}
    >
      <ul className="divide-y divide-line rounded-lg bg-fill px-4">
        {units.map((u) => (
          <li key={u.id} className="flex justify-between gap-4 py-2.5 text-[14px] text-ink">
            <span className="font-semibold">{u.label}</span>
            <span className={current.has(u.id) ? "text-right" : "text-right text-mute"}>{current.get(u.id)?.join(", ") ?? "No owner yet"}</span>
          </li>
        ))}
      </ul>
      <div className="mt-6">
        <Link href="/" className={wizardButton}>Go to Home</Link>
      </div>
      <AddMoreDetails
        items={[
          { label: "Emails, co-owners and invites", href: "/building#units-and-people" },
          { label: "Ownership percentages", href: "/building#units-and-people" },
        ]}
      />
    </WizardFrame>
  );
}
