import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getSiteSettings } from "@/lib/settings";
import AuthForm from "@/components/AuthForm";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; verify2fa?: string }>;
}) {
  const [user, settings, { error, verify2fa }] = await Promise.all([
    getSessionUser(),
    getSiteSettings(),
    searchParams,
  ]);
  if (user) redirect("/dashboard");
  return (
    <AuthForm
      mode="login"
      siteName={settings.site_name}
      logoUrl={settings.logo_url}
      initialError={error ?? ""}
      initialVerify2fa={verify2fa === "1"}
    />
  );
}
