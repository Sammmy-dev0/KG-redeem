import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin";
import { getSiteSettings } from "@/lib/settings";
import AdminApp from "@/components/AdminApp";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  const s = await getSiteSettings();
  return <AdminApp email={admin.email} role={admin.role} siteName={s.site_name} initialTheme={s.theme} />;
}
