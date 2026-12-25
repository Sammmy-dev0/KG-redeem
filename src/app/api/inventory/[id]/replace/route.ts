import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, sameOrigin } from "@/lib/auth";
import { replaceAccount, type ReplaceError } from "@/lib/replace";

const MESSAGES: Record<ReplaceError, [string, number]> = {
  not_found: ["We couldn't find that order.", 404],
  limit: ["You've used all 10 replacements today. Your limit resets at 12:00 AM local time.", 429],
  product_limit: ["You've reached today's replacement limit for this product. Your limit resets at 12:00 AM local time.", 429],
  cooldown: ["Please wait 1 minute before requesting another replacement for this product.", 429],
  out_of_stock: ["No verified working accounts are available right now. Your current account is unchanged.", 503],
};

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: MESSAGES.not_found[0] }, { status: 404 });

  const body = z
    .object({
      reason: z.string().max(300).optional(),
      timezone: z.string().max(64).optional(),
    })
    .safeParse(await req.json().catch(() => ({})));

  const hintTz = (body.success ? body.data.timezone : undefined) || req.headers.get("x-timezone");
  const r = await replaceAccount(user.id, id.data, body.success ? body.data.reason ?? null : null, hintTz);
  if ("error" in r) {
    const [error, status] = MESSAGES[r.error];
    return NextResponse.json({ error }, { status });
  }

  return NextResponse.json({
    ok: true,
    remaining: r.remaining,
    dailyLimit: r.dailyLimit,
    resetsAt: r.resetsAt,
    verified: r.verified,
    skippedDead: r.skippedDead,
  });
}
