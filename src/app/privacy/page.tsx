import Link from "next/link";
import { getAdmin } from "@/lib/admin";
import { getDefaultLegalTree, getPageTree } from "@/lib/editor";
import { getSiteSettings } from "@/lib/settings";
import PageRenderer from "@/components/PageRenderer";

export const dynamic = "force-dynamic";

export default async function PrivacyPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  const sp = await searchParams;
  const isPreview = sp.preview === "1" && Boolean(await getAdmin());
  const s = await getSiteSettings();
  const tree = (await getPageTree("privacy", isPreview, s)) ?? getDefaultLegalTree("Privacy Policy", s.privacy_text);

  return (
    <main className="mx-auto max-w-4xl px-4 py-12">
      <Link href="/" className="text-sm text-[var(--vault-accent)] hover:underline">
        &larr; Back to {s.site_name}
      </Link>
      <div className="mt-4">
        <PageRenderer tree={tree} />
      </div>
    </main>
  );
}
