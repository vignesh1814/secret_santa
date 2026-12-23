import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth-guards";
import { MatchPanel } from "@/components/MatchPanel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your Match — XploR XR Secret Santa",
  robots: { index: false, follow: false },
};

export default async function MatchPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/");
  }

  return <MatchPanel userRole={session.user.role} />;
}
