import Link from "next/link";
import { getSiteSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function TermsPage() {
  const s = await getSiteSettings();
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <Link href="/" className="text-sm text-[var(--vault-accent)] hover:underline">
        &larr; Back to {s.site_name}
      </Link>
      <div className="mt-6 rounded-3xl border border-white/10 bg-gradient-to-br from-[var(--vault-card)] to-[var(--vault-secondary)] p-8">
        <h1 className="text-3xl font-semibold">Terms &amp; Conditions</h1>
        <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-[#A5B5A9]">{s.terms_text}</p>
      </div>
    </main>
  );
}
