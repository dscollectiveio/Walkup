import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AddMoreDetails, WizardFrame, wizardButton, wizardLink } from "@/components/setup/wizard";
import { currentAssociationId, listCategories, listDocuments } from "@/lib/documents/access";
import { createClient, getUser } from "@/lib/supabase/server";
import { SetupUpload } from "./upload";

export const dynamic = "force-dynamic";
// Uploads run the document reader in after(), like the Documents page.
export const maxDuration = 300;
export const metadata: Metadata = { title: "Set up documents | Walkup" };

/** The Documents wizard: one screen, nothing required. Done after the first file. */
export default async function DocumentsSetupPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  if (!(await getUser())) redirect("/login");
  const supabase = await createClient();
  const associationId = await currentAssociationId(supabase);
  if (!associationId) redirect("/onboarding");
  const { data: board } = await supabase.rpc("is_board", { assoc: associationId });
  if (board !== true) redirect("/documents");

  const documents = (await searchParams).step === "done" ? await listDocuments(supabase, {}) : null;
  if (!documents || documents.length === 0) {
    return (
      <WizardFrame
        area="Documents"
        step={1}
        total={1}
        title="Drop in what you have"
        hint="The declaration, a budget, insurance, meeting minutes: anything. Walkup suggests where each one goes."
      >
        <SetupUpload />
      </WizardFrame>
    );
  }

  const labels = new Map((await listCategories(supabase)).map((c) => [c.id, c.label]));
  const reading = documents.filter((d) => d.extraction_state === "pending" || d.extraction_state === "running").length;
  const toCheck = documents.filter((d) => d.review_state === "needs_review").length;
  return (
    <WizardFrame area="Documents" total={1} title={`${documents.length} ${documents.length === 1 ? "file is" : "files are"} saved`} hint="Only your board can see them.">
      <ul className="divide-y divide-line rounded-lg border border-line px-4">
        {documents.slice(0, 8).map((d) => (
          <li key={d.id} className="flex items-baseline justify-between gap-4 py-3 text-[14px]">
            <Link href={`/documents/${d.id}`} className="min-w-0 font-medium text-ink underline-offset-4 [overflow-wrap:anywhere] hover:underline">
              {d.title}
            </Link>
            <span className="shrink-0 text-right text-[13px] text-mute">
              {d.category_id ? `${labels.get(d.category_id) ?? "Filed"}${d.review_state === "needs_review" ? "?" : ""}` : "Not filed yet"}
            </span>
          </li>
        ))}
      </ul>
      {reading > 0 ? (
        <p className="mt-3 text-[13px] text-mute">
          Walkup is still reading {reading} of them.{" "}
          <Link href="/setup/documents?step=done" className={wizardLink}>Check again</Link>
        </p>
      ) : null}
      <Link href={toCheck > 0 ? "/documents?view=review" : "/"} className={`${wizardButton} mt-6`}>
        {toCheck > 0 ? `Check ${toCheck} ${toCheck === 1 ? "suggestion" : "suggestions"}` : "Go to Home"}
      </Link>
      <AddMoreDetails
        items={[
          { label: "Add more files", href: "/setup/documents" },
          { label: "Share a document with owners", href: "/documents" },
        ]}
      />
    </WizardFrame>
  );
}
