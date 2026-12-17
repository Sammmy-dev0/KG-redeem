import { NextResponse } from "next/server";
import { sameOrigin, destroySession } from "@/lib/auth";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  await destroySession();
  return NextResponse.json({ ok: true });
}
