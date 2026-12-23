import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth-guards";
import { AdminDashboard } from "@/components/AdminDashboard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Organizer Console — XploR XR Secret Santa",
  robots: { index: false, follow: false },
};

/**
 * STRICT ANTI-SPOILER RULE:
 * This Server Component NEVER queries `assignments` or passes raw pairings in SSR props.
 */
export default async function AdminPage() {
  const session = await getServerSession();
  if (!session || session.user.role !== "admin") {
    redirect("/");
  }

  return (
    <section>
      <h1>Organizer Dashboard (Blind Mode)</h1>
      <AdminDashboard />
    </section>
  );
}
