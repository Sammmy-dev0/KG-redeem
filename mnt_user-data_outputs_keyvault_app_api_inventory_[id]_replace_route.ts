import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, sameOrigin } from "@/lib/auth";
import { replaceAccount, type ReplaceError } from "@/lib/replace";

const MESSAGES: Record<ReplaceError, [string, number]> = {
  not_found: ["We couldn't find that order.", 404],
  limit: ["You've used all 7 account changes in the last 24 hours. Try again later.", 429],
  product_limit: ["You've reached the change limit for this product. Try again later.", 429],
  cooldown: ["Please wait a minute before requesting another account for this product.", 429],
  out_of_stock: ["No replacement accounts are available right now. Your current account is unchanged. Try again later or contact support.", 503],
};

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: MESSAGES.not_found[0] }, { status: 404 });
  const r = await replaceAccount(user.id, id.data, null);
  if ("error" in r) { const [error, status] = MESSAGES[r.error]; return NextResponse.json({ error }, { status }); }
  return NextResponse.json({ ok: true, remaining: r.remaining });
}
