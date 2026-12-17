import { getAdmin } from "@/lib/admin";
import { getDefaultDashboardHeroTree, getPageTree } from "@/lib/editor";
import { getSiteSettings } from "@/lib/settings";
import DashboardOverview from "@/components/DashboardOverview";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  const sp = await searchParams;
  const isPreview = sp.preview === "1" && Boolean(await getAdmin());
  const s = await getSiteSettings();
  const heroTree = (await getPageTree("dashboard_hero", isPreview, s)) ?? getDefaultDashboardHeroTree(s.site_name);
  return <DashboardOverview heroTree={heroTree} isPreview={isPreview} />;
}
