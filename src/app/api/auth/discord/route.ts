import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDiscordConfig, getRequestOrigin } from "@/lib/discord";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const from = url.searchParams.get("from") === "signup" ? "signup" : "login";
  const remember = url.searchParams.get("remember") !== "0";
  const origin = getRequestOrigin(req);

  const cfg = getDiscordConfig();
  if (!cfg) {
    return NextResponse.redirect(
      `${origin}/${from}?error=${encodeURIComponent("Discord login is not configured yet. Add DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET.")}`
    );
  }

  const state = randomBytes(24).toString("base64url");
  const jar = await cookies();
  jar.set("discord_oauth_state", JSON.stringify({ state, from, remember }), {
    httpOnly: true,
    sameSite: "lax",
    path: "/api/auth/discord",
    secure: origin.startsWith("https://"),
    maxAge: 600,
  });

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: `${origin}/api/auth/discord/callback`,
    response_type: "code",
    scope: "identify email",
    state,
  });

  return NextResponse.redirect(`https://discord.com/oauth2/authorize?${params.toString()}`);
}
