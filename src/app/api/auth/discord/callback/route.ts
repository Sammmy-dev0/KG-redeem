import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createSession, issueUser2faChallenge, userHas2fa } from "@/lib/auth";
import { getDiscordConfig, getRequestOrigin, upsertDiscordUser } from "@/lib/discord";

function safeMatch(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = getRequestOrigin(req);
  const jar = await cookies();
  const rawCookie = jar.get("discord_oauth_state")?.value;

  // Clear one-time state cookie immediately
  jar.set("discord_oauth_state", "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/api/auth/discord",
    secure: origin.startsWith("https://"),
    maxAge: 0,
  });

  let savedState = "";
  let from: "login" | "signup" = "login";
  let remember = true;
  if (rawCookie) {
    try {
      const parsed = JSON.parse(rawCookie) as { state?: string; from?: string; remember?: boolean };
      if (typeof parsed.state === "string") savedState = parsed.state;
      if (parsed.from === "signup") from = "signup";
      remember = Boolean(parsed.remember);
    } catch {
      // ignore malformed cookie
    }
  }

  const fail = (message: string) =>
    NextResponse.redirect(`${origin}/${from}?error=${encodeURIComponent(message)}`);

  if (url.searchParams.get("error")) {
    return fail("Discord authorization was cancelled.");
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || !savedState || !safeMatch(state, savedState)) {
    return fail("Discord login session expired. Please try again.");
  }

  const cfg = getDiscordConfig();
  if (!cfg) {
    return fail("Discord login is not configured yet.");
  }

  const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: `${origin}/api/auth/discord/callback`,
    }),
  }).catch(() => null);

  if (!tokenRes || !tokenRes.ok) {
    return fail("Could not verify authorization with Discord.");
  }

  const tokenData = (await tokenRes.json().catch(() => null)) as { access_token?: string } | null;
  if (!tokenData?.access_token) {
    return fail("Discord did not return an access token.");
  }

  const userRes = await fetch("https://discord.com/api/users/@me", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  }).catch(() => null);

  if (!userRes || !userRes.ok) {
    return fail("Could not load your Discord profile.");
  }

  const profile = (await userRes.json().catch(() => null)) as {
    id?: string;
    username?: string;
    email?: string;
    verified?: boolean;
  } | null;

  if (!profile?.id || !profile.username) {
    return fail("Incomplete profile returned by Discord.");
  }

  const result = await upsertDiscordUser({
    id: profile.id,
    username: profile.username,
    email: profile.email ?? "",
    verified: Boolean(profile.verified),
  });

  if ("error" in result) {
    return fail(result.error);
  }

  if (await userHas2fa(result.userId)) {
    await issueUser2faChallenge(result.userId, remember, req);
    return NextResponse.redirect(`${origin}/login?verify2fa=1`);
  }

  await createSession(result.userId, remember, req);
  return NextResponse.redirect(`${origin}/dashboard`);
}
