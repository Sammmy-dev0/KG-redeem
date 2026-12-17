import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/admin";
import { getSiteSettings } from "@/lib/settings";
import AdminLogin from "@/components/AdminLogin";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  const admin = await getAdmin();
  if (admin) redirect("/admin");
  const s = await getSiteSettings();
  return <AdminLogin siteName={s.site_name} />;
}
