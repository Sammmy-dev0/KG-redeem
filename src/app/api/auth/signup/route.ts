import { NextResponse } from "next/server";
import { sameOrigin, signupSchema, registerUser, createSession } from "@/lib/auth";
import { formatRecoveryCode } from "@/lib/crypto";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const parsed = signupSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ errors: parsed.error.flatten().fieldErrors }, { status: 400 });
  }
  try {
    const { userId, recoveryCode } = await registerUser(parsed.data);
    await createSession(userId, false, req);
    return NextResponse.json({ recoveryCode: formatRecoveryCode(recoveryCode) }, { status: 201 });
  } catch (e: unknown) {
    const err = e as { code?: string; constraint?: string };
    if (err?.code === "23505") {
      const field = String(err.constraint).includes("email") ? "email" : "username";
      return NextResponse.json({ errors: { [field]: [`That ${field} is already registered`] } }, { status: 409 });
    }
    throw e;
  }
}
