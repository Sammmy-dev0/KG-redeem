import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getSiteSettings } from "@/lib/settings";
import AuthForm from "@/components/AuthForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect("/dashboard");
  const settings = await getSiteSettings();
  return <AuthForm mode="login" siteName={settings.site_name} logoUrl={settings.logo_url} />;
}
