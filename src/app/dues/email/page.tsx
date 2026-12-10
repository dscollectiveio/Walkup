import { redirect } from "next/navigation";

/** The email cards moved to the Settings tab. Old links (and the #log anchor, which the browser keeps) land there. */
export default async function EmailRedirect({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (v ? [[k, v]] : [])));
  redirect(`/dues/settings${qs.size > 0 ? `?${qs}` : ""}`);
}
