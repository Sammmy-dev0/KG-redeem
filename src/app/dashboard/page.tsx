import { getSiteSettings } from "@/lib/settings";
import DashboardOverview from "@/components/DashboardOverview";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const s = await getSiteSettings();
  return <DashboardOverview siteName={s.site_name} />;
}
