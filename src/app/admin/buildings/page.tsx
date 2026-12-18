import { redirect } from "next/navigation";

/** The list of buildings moved to /admin (the platform admin hub). */
export default function AdminBuildingsRedirect() {
  redirect("/admin");
}
