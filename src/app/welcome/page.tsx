import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell, authButton } from "@/components/auth/auth-shell";
import { BackToSignIn } from "@/components/auth/back-to-sign-in";
import { createClient, getUser } from "@/lib/supabase/server";

export const metadata = { title: "Welcome | Walkup" };
export const dynamic = "force-dynamic";

/** The first page after sign-up: look around with made-up data, or set up a real building (1.022). */
export default async function WelcomePage() {
  const user = await getUser();
  if (!user) redirect("/login");
  const { data } = await (await createClient()).from("persons").select("id").eq("auth_user_id", user.id).limit(1);
  if (data?.length) redirect("/");
  return (
    <AuthShell step={1} title="You're in. What first?" footer={<BackToSignIn />}>
      <div className="space-y-6">
        <div>
          <Link href="/onboarding" className={authButton}>Set up my building</Link>
          <p className="mt-2 text-[13px] text-mute">Its address and how many units. About 2 minutes.</p>
        </div>
        <div>
          <Link
            href="/sample"
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-lg border border-line-strong bg-paper px-4 text-[15px] font-semibold text-ink hover:bg-fill"
          >
            Look around a sample building
          </Link>
          <p className="mt-2 text-[13px] text-mute">Made-up names and numbers. Nothing to fill in.</p>
        </div>
      </div>
    </AuthShell>
  );
}
