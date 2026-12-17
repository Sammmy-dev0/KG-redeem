import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { Settings } from "@/components/CustomerPages";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const sp = await searchParams;
  return <Settings username={user.username} email={user.email} reset={sp.reset === "1"} />;
}
