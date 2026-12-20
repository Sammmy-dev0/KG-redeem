import { NextResponse } from "next/server";
import {
  sameOrigin,
  loginSchema,
  authenticate,
  createSession,
  clientIp,
  issueUser2faChallenge,
  userHas2fa,
} from "@/lib/auth";

const MESSAGES = {
  invalid: ["Invalid credentials", 401],
  locked: ["Too many failed attempts. Try again in 15 minutes.", 429],
  suspended: ["This account is suspended. Contact support.", 403],
} as const;

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const parsed = loginSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const result = await authenticate(parsed.data, clientIp(req));
  if ("error" in result) {
    const [error, status] = MESSAGES[result.error];
    return NextResponse.json({ error }, { status });
  }

  if (!result.viaRecovery && (await userHas2fa(result.userId))) {
    await issueUser2faChallenge(result.userId, parsed.data.remember, req);
    return NextResponse.json({ ok: true, requires2fa: true });
  }

  await createSession(result.userId, parsed.data.remember, req);
  return NextResponse.json({ ok: true, requires2fa: false, mustResetPassword: result.viaRecovery });
}
