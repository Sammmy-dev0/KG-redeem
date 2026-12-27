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
  const [user, settings, { error }] = await Promise.all([
    getSessionUser(),
    getSiteSettings(),
    searchParams,
  ]);
  if (user) redirect("/dashboard");
  return <AuthForm mode="signup" siteName={settings.site_name} logoUrl={settings.logo_url} initialError={error ?? ""} />;
}
