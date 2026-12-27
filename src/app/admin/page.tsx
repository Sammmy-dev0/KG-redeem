import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin";
import { getSiteSettings } from "@/lib/settings";
import AdminApp from "@/components/AdminApp";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const [admin, s] = await Promise.all([getAdmin(), getSiteSettings()]);
  if (!admin) redirect("/admin/login");
  return <AdminApp email={admin.email} role={admin.role} siteName={s.site_name} initialTheme={s.theme} />;
}
