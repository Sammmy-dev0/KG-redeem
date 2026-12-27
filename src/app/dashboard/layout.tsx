import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getSiteSettings } from "@/lib/settings";
import Shell from "@/components/Shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [user, settings] = await Promise.all([getSessionUser(), getSiteSettings()]);
  if (!user) redirect("/login");
  return (
    <Shell username={user.username} settings={settings}>
      {children}
    </Shell>
  );
}
