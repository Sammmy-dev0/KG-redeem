import { NextResponse } from "next/server";
import { getRequestOrigin } from "@/lib/discord";
import {
  getOrCreatePurgeCronSecret,
  runDueChannelPurges,
  verifyConstantTimeSecret,
} from "@/lib/discordPurge";

async function handleCron(req: Request) {
  const url = new URL(req.url);
  const querySecret = url.searchParams.get("secret")?.trim() || null;
  const authHeader = req.headers.get("authorization");
  const bearerSecret = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  const provided = querySecret || bearerSecret;

  const [dbSecret, envSecret] = await Promise.all([
    getOrCreatePurgeCronSecret(),
    Promise.resolve(process.env.CRON_SECRET?.trim() || null),
  ]);

  const authorized =
    verifyConstantTimeSecret(provided, dbSecret) ||
    (envSecret ? verifyConstantTimeSecret(provided, envSecret) : false);

  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const baseOrigin = getRequestOrigin(req);
  const summary = await runDueChannelPurges({ baseOrigin });
  return NextResponse.json({ ok: true, ...summary }, { headers: { "Cache-Control": "no-store" } });
}

export async function GET(req: Request) {
  return handleCron(req);
}

export async function POST(req: Request) {
  return handleCron(req);
}
