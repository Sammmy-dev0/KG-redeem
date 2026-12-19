import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getSiteSettings } from "@/lib/settings";
import AuthForm from "@/components/AuthForm";

export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getSessionUser();
  if (user) redirect("/dashboard");
  const settings = await getSiteSettings();
  const { error } = await searchParams;
  return <AuthForm mode="signup" siteName={settings.site_name} logoUrl={settings.logo_url} initialError={error ?? ""} />;
}
