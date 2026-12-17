import { NextResponse } from "next/server";
import { sameOrigin, loginSchema, authenticate, createSession, clientIp } from "@/lib/auth";

const MESSAGES = {
  invalid: ["Invalid credentials", 401],
  locked: ["Too many attempts. Try again in 15 minutes.", 429],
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
  await createSession(result.userId, parsed.data.remember, req);
  // Recovery-code logins should be followed by a forced password change (next module).
  return NextResponse.json({ ok: true, mustResetPassword: result.viaRecovery });
}
