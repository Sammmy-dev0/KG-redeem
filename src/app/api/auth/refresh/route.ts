import { NextResponse } from "next/server";
import { refreshCustomerSession, sameOrigin } from "@/lib/auth";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const res = await refreshCustomerSession(req);
  if (!res.valid) return NextResponse.json({ valid: false }, { status: 401 });
  return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
}
