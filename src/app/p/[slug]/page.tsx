import Link from "next/link";
import { notFound } from "next/navigation";
import { KeyRound } from "lucide-react";
import { getAdmin } from "@/lib/admin";
import { getPageTree } from "@/lib/editor";
import { getSiteSettings } from "@/lib/settings";
import PageRenderer from "@/components/PageRenderer";

export const dynamic = "force-dynamic";

export default async function CustomPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const isPreview = sp.preview === "1" && Boolean(await getAdmin());
  const s = await getSiteSettings();
  const tree = await getPageTree(`custom-${slug}`, isPreview, s);
  if (!tree) notFound();

  return (
    <div className="min-h-screen bg-gradient-to-b from-[var(--vault-bg)] via-[var(--vault-secondary)] to-[var(--vault-bg)] text-[#F5F7F5]">
      {isPreview && (
        <div className="bg-[#2d79f3] px-4 py-2 text-center text-xs font-semibold text-white">
          Preview Mode (Draft) —{" "}
          <Link href="/admin" className="underline">
            Return to Visual Editor
          </Link>
        </div>
      )}

      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Link href="/" className="flex items-center gap-3">
          {s.logo_url ? (
            <img src={s.logo_url} alt={s.site_name} className="h-9 w-9 rounded-xl object-cover" />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--vault-accent)]/15 text-[var(--vault-accent)]">
              <KeyRound className="h-5 w-5" />
            </div>
          )}
          <span className="text-xl font-bold tracking-tight text-[var(--vault-accent)]">{s.site_name}</span>
        </Link>
        <div className="flex items-center gap-3">
          <Link href="/" className="text-sm text-[#A5B5A9] hover:text-white">
            Home
          </Link>
          <Link
            href="/login"
            className="rounded-xl border border-white/15 px-4 py-2 text-sm font-medium hover:bg-white/5"
          >
            Log in
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-20 sm:px-6">
        <PageRenderer tree={tree} />
      </main>
    </div>
  );
}
