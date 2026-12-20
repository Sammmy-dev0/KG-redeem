import { NextResponse } from "next/server";
import { z } from "zod";
import { sameOrigin, verifyUser2faChallenge } from "@/lib/auth";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const parsed = z
    .object({ code: z.string().min(6).max(12) })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter the 6-digit code from your authenticator app." }, { status: 400 });
  }

  const r = await verifyUser2faChallenge(parsed.data.code, req);
  if (r === "locked") {
    return NextResponse.json({ error: "Too many failed 2FA attempts. Try again in 15 minutes." }, { status: 429 });
  }
  if (r === "expired") {
    return NextResponse.json({ error: "2FA session expired. Please log in again." }, { status: 401 });
  }
  if (r === "invalid") {
    return NextResponse.json({ error: "Invalid 6-digit authenticator code." }, { status: 401 });
  }
  return NextResponse.json({ ok: true });
}
