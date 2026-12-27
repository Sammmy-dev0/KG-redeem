import { getAdmin } from "@/lib/admin";
import { getDefaultDashboardHeroTree, getPageTree, type EditorNode } from "@/lib/editor";
import { getSiteSettings } from "@/lib/settings";
import DashboardOverview from "@/components/DashboardOverview";

export const dynamic = "force-dynamic";

function stripQuickCtaRow(nodes: EditorNode[]): EditorNode[] {
  return nodes
    .filter((n) => n.id !== "dash-cta-row")
    .map((n) => (n.children ? { ...n, children: stripQuickCtaRow(n.children) } : n));
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  const sp = await searchParams;
  const [isPreview, s] = await Promise.all([
    sp.preview === "1" ? getAdmin().then(Boolean) : Promise.resolve(false),
    getSiteSettings(),
  ]);
  const rawTree = (await getPageTree("dashboard_hero", isPreview, s)) ?? getDefaultDashboardHeroTree(s.site_name);
  const heroTree = stripQuickCtaRow(rawTree);
  return <DashboardOverview heroTree={heroTree} isPreview={isPreview} />;
}
