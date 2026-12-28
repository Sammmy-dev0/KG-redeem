import { describe, expect, it, beforeAll } from "vitest";
import { randomBytes } from "node:crypto";

beforeAll(() => {
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.HMAC_PEPPER = randomBytes(32).toString("hex");
});

describe("crypto & key helpers", async () => {
  const {
    encrypt,
    decrypt,
    hmac,
    newRecoveryCode,
    normalizeCode,
    formatRecoveryCode,
    formatKeyCode,
    randomCode,
    serializePayload,
    parsePayload,
  } = await import("@/lib/crypto");

  it("encrypts and decrypts payloads with AES-256-GCM", () => {
    const secret = serializePayload({ email: "user@example.com", password: "Secret!Password#99" });
    const blob = encrypt(secret);
    expect(blob.length).toBeGreaterThan(28);
    const plain = decrypt(blob);
    expect(parsePayload(plain)).toEqual({ email: "user@example.com", password: "Secret!Password#99" });
  });

  it("fails authentication tag verification when ciphertext is tampered", () => {
    const blob = encrypt("sensitive-key-12345");
    blob[blob.length - 1] ^= 0xff;
    expect(() => decrypt(blob)).toThrow();
  });

  it("generates 24-char recovery codes and normalizes/formats them", () => {
    const code = newRecoveryCode();
    expect(code).toMatch(/^[A-Z0-9]{24}$/);
    const formatted = formatRecoveryCode(code);
    expect(formatted.split("-")).toHaveLength(6);
    expect(normalizeCode(formatted.toLowerCase())).toBe(code);
  });

  it("formats 16-char redeem keys and strips separators", () => {
    const key = randomCode(16);
    expect(key).toHaveLength(16);
    expect(formatKeyCode(key)).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(normalizeCode("n3tlf4-on3m0-2346")).toBe("N3TLF4ON3M02346");
  });

  it("produces deterministic HMACs for identical normalized codes", () => {
    const c = newRecoveryCode();
    expect(hmac(c).equals(hmac(c))).toBe(true);
    expect(hmac(c).equals(hmac(newRecoveryCode()))).toBe(false);
  });
});

describe("auth schemas", async () => {
  const { signupSchema, loginSchema } = await import("@/lib/auth");

  it("rejects mismatched signup passwords", () => {
    const res = signupSchema.safeParse({
      username: "alice_01",
      email: "alice@example.com",
      password: "Password12345!",
      confirmPassword: "DifferentPassword!",
    });
    expect(res.success).toBe(false);
  });

  it("accepts password and recovery login variants", () => {
    expect(
      loginSchema.safeParse({ method: "password", identifier: "alice_01", password: "secret", remember: true }).success
    ).toBe(true);
    expect(
      loginSchema.safeParse({
        method: "recovery",
        recoveryCode: "ABCD-EFGH-JKLM-NPQR-STUV-WXYZ",
        remember: false,
      }).success
    ).toBe(true);
  });
});

describe("visual editor tree operations & validation", async () => {
  const { getDefaultHomeTree, editorTreeSchema } = await import("@/lib/editor");
  const {
    createComponentNode,
    duplicateNode,
    findNode,
    insertNode,
    moveNodeToTarget,
    removeNode,
    updateNodeStyle,
  } = await import("@/lib/editorTreeOps");

  it("validates default home tree against editorTreeSchema", () => {
    const tree = getDefaultHomeTree("Kami Games Keys", "Test desc");
    expect(editorTreeSchema.safeParse(tree).success).toBe(true);
  });

  it("inserts, duplicates, moves, styles by breakpoint, and removes nodes cleanly", () => {
    let tree = getDefaultHomeTree();
    const btn = createComponentNode("button");
    tree = insertNode(tree, btn, "home-hero-section");
    expect(findNode(tree, btn.id)?.type).toBe("button");

    tree = updateNodeStyle(tree, btn.id, "mobile", { fontSize: "12px", hidden: true });
    expect(findNode(tree, btn.id)?.mobile).toEqual({ fontSize: "12px", hidden: true });

    const dup = duplicateNode(tree, btn.id);
    expect(dup.newId).toBeTruthy();
    tree = dup.tree;

    tree = moveNodeToTarget(tree, dup.newId!, "home-features-section", "inside");
    const feat = findNode(tree, "home-features-section");
    expect(feat?.children?.some((c) => c.id === dup.newId)).toBe(true);

    tree = removeNode(tree, btn.id).tree;
    expect(findNode(tree, btn.id)).toBeNull();
  });
});

describe("delivery instructions & stock import helpers", async () => {
  const { sanitizeRichHtml, interpolatePlaceholders } = await import("@/lib/delivery");
  const { parseStockLines } = await import("@/lib/stockParse");

  it("sanitizes unsafe tags/scripts while preserving rich text formatting", () => {
    const clean = sanitizeRichHtml(
      `<p>Step 1: <strong>Sign in</strong> <a href="https://example.com" onclick="evil()">here</a></p><script>alert(1)</script>`
    );
    expect(clean).toContain("<strong>Sign in</strong>");
    expect(clean).toContain('href="https://example.com"');
    expect(clean).not.toContain("<script>");
    expect(clean).not.toContain("onclick");
  });

  it("interpolates customer placeholders and escapes HTML values", () => {
    const out = interpolatePlaceholders(
      `<p>Hi {{customer_username}}, your {{product_name}} ({{order_id}}) key is <code>{{credentials_key}}</code>.</p>`,
      {
        productName: "Pro <Pass>",
        customerUsername: "sam_01",
        customerEmail: "sam@example.com",
        orderId: "ORD-1234",
        redeemedDate: "Dec 17, 2026",
        credentialsKey: "ABCD-1234",
      }
    );
    expect(out).toContain("Hi sam_01");
    expect(out).toContain("Pro &lt;Pass&gt;");
    expect(out).toContain("<code>ABCD-1234</code>");
  });

  it("parses one-key-per-line, email:password, and CSV stock with duplicate detection", () => {
    const parsed = parseStockLines(
      [
        "payload,instructions,expires_at",
        "GAME-KEY-1111-2222",
        "GAME-KEY-1111-2222",
        "slot1@mail.com:Secret99,Change pin,2027-05-01,Private note",
        "SLOT1@MAIL.COM:Secret99",
      ].join("\n")
    );
    expect(parsed.uniqueRows).toHaveLength(2);
    expect(parsed.inBatchDuplicates).toBe(2);
    expect(parsed.invalidLines).toHaveLength(0);
    expect(parsed.uniqueRows[1].instructions).toBe("Change pin");
    expect(parsed.uniqueRows[1].expiresAt).toBe("2027-05-01");
    expect(parsed.uniqueRows[1].notices).toBe("Private note");
  });
});

describe("support helpers & attachment validation", async () => {
  const {
    CLOSED_TICKET_MESSAGE,
    OWNER_DISPLAY_NAME,
    SUPPORT_STATUSES,
    getAdminAuthorLabel,
    parseAttachmentDataUrl,
    parseAttachmentsInput,
  } = await import("@/lib/support");

  it("exposes all 5 canonical statuses and owner display label", () => {
    expect(SUPPORT_STATUSES).toEqual(["open", "in_progress", "waiting_customer", "resolved", "closed"]);
    expect(getAdminAuthorLabel({ role: "owner", email: "admin@example.com" })).toBe(OWNER_DISPLAY_NAME);
    expect(CLOSED_TICKET_MESSAGE).toBe(
      "Your issue has been resolved and this ticket is closed. If this was a mistake, please create a new ticket."
    );
  });

  it("validates PNG/JPEG/WEBP/PDF attachments and rejects unsupported formats or >2 MB", () => {
    const tinyPng = `data:image/png;base64,${Buffer.from("pngdata").toString("base64")}`;
    const tinyPdf = `data:application/pdf;base64,${Buffer.from("%PDF-1.4").toString("base64")}`;
    const parsed = parseAttachmentsInput([
      { name: "shot.png", dataUrl: tinyPng },
      { name: "receipt.pdf", dataUrl: tinyPdf },
    ]);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].mime).toBe("image/png");
    expect(parsed[1].mime).toBe("application/pdf");

    expect(() => parseAttachmentDataUrl("data:text/html;base64,PHNjcmlwdD4=", "bad.html")).toThrow();
    const oversized = `data:image/png;base64,${Buffer.alloc(2 * 1024 * 1024 + 10, 1).toString("base64")}`;
    expect(() => parseAttachmentDataUrl(oversized, "big.png")).toThrow(/2 MB/);
  });
});

describe("discord oauth helpers", async () => {
  const { sanitizeDiscordUsername, getRequestOrigin } = await import("@/lib/discord");

  it("normalizes Discord usernames to match schema rules", () => {
    expect(sanitizeDiscordUsername("Sam Gamer")).toBe("Sam_Gamer");
    expect(sanitizeDiscordUsername("🔥")).toMatch(/^[A-Za-z0-9_.-]{3,24}$/);
    const longWithSuffix = sanitizeDiscordUsername("very_long_discord_username_here", "_a1b2");
    expect(longWithSuffix).toHaveLength(24);
    expect(longWithSuffix.endsWith("_a1b2")).toBe(true);
    expect(longWithSuffix).toMatch(/^[A-Za-z0-9_.-]{3,24}$/);
  });

  it("resolves forwarded origin accurately for OAuth callbacks", () => {
    const req = new Request("http://internal/api/auth/discord", {
      headers: { "x-forwarded-host": "kg-redeem.vercel.app", "x-forwarded-proto": "https" },
    });
    expect(getRequestOrigin(req)).toBe("https://kg-redeem.vercel.app");

    const localReq = new Request("http://localhost:3000/api/auth/discord", {
      headers: { host: "localhost:3000" },
    });
    expect(getRequestOrigin(localReq)).toBe("http://localhost:3000");
  });
});

describe("daily replacement limit & local midnight reset", async () => {
  const { DAILY_LIMIT, parseValidTimeZone, getLocalDayBounds } = await import("@/lib/replace");

  it("sets DAILY_LIMIT to 10 replacements per day", () => {
    expect(DAILY_LIMIT).toBe(10);
  });

  it("validates IANA timezones and ignores invalid values", () => {
    expect(parseValidTimeZone("Asia/Kolkata")).toBe("Asia/Kolkata");
    expect(parseValidTimeZone("America/New_York")).toBe("America/New_York");
    expect(parseValidTimeZone("Mars/Olympus")).toBeNull();
    expect(parseValidTimeZone("")).toBeNull();
  });

  it("resets exactly at 12:00 AM local midnight across customer timezones", () => {
    // 23:59:59 IST (2026-12-19T18:29:59Z) -> still on 2026-12-19 IST day
    const beforeIstMidnight = getLocalDayBounds(new Date("2026-12-19T18:29:59Z"), "Asia/Kolkata");
    expect(beforeIstMidnight.dayStart.toISOString()).toBe("2026-12-18T18:30:00.000Z");
    expect(beforeIstMidnight.nextReset.toISOString()).toBe("2026-12-19T18:30:00.000Z");

    // 00:00:00 IST (2026-12-19T18:30:00Z) -> resets immediately to new local day
    const atIstMidnight = getLocalDayBounds(new Date("2026-12-19T18:30:00Z"), "Asia/Kolkata");
    expect(atIstMidnight.dayStart.toISOString()).toBe("2026-12-19T18:30:00.000Z");
    expect(atIstMidnight.nextReset.toISOString()).toBe("2026-12-20T18:30:00.000Z");

    // 23:59:59 EST vs 00:00:00 EST (UTC-05:00)
    const beforeEstMidnight = getLocalDayBounds(new Date("2026-12-20T04:59:59Z"), "America/New_York");
    expect(beforeEstMidnight.dayStart.toISOString()).toBe("2026-12-19T05:00:00.000Z");
    const atEstMidnight = getLocalDayBounds(new Date("2026-12-20T05:00:00Z"), "America/New_York");
    expect(atEstMidnight.dayStart.toISOString()).toBe("2026-12-20T05:00:00.000Z");
  });
});

describe("customer local timezone & relative time formatting", async () => {
  const { formatRelativeTime, formatCustomerTimestamp, formatResetLabel } = await import("@/lib/timeDisplay");

  it("formats past and future relative times clearly", () => {
    const now = new Date("2026-12-19T12:00:00.000Z");
    expect(formatRelativeTime("2026-12-19T11:59:40.000Z", now)).toBe("just now");
    expect(formatRelativeTime("2026-12-19T10:00:00.000Z", now)).toBe("2 hours ago");
    expect(formatRelativeTime("2026-12-19T17:00:00.000Z", now)).toBe("in 5 hours");
  });

  it("shows relative time alongside customer local timezone and reset wording", () => {
    const now = new Date("2026-12-19T12:00:00.000Z");
    const ts = formatCustomerTimestamp("2026-12-19T10:00:00.000Z", now, "America/New_York");
    expect(ts.relative).toBe("2 hours ago");
    expect(ts.display).toContain("2 hours ago");
    expect(ts.display).toContain("EST");
    expect(ts.localFull).toContain("your local time");

    const reset = formatResetLabel("2026-12-20T05:00:00.000Z", "America/New_York", now);
    expect(reset).toContain("12:00 AM");
    expect(reset).toContain("EST");
    expect(reset).toContain("local time");
  });
});

describe("persistent rolling sessions", async () => {
  const { SESSION_TTL_PERSISTENT, SESSION_TTL_STANDARD, shouldRefreshSession, isSecureRequest } = await import(
    "@/lib/auth"
  );

  it("configures 15-day and 30-day persistent TTLs", () => {
    expect(SESSION_TTL_STANDARD).toBe(15 * 86400);
    expect(SESSION_TTL_PERSISTENT).toBe(30 * 86400);
  });

  it("refreshes active sessions automatically after 24h and ignores expired ones", () => {
    const now = new Date("2026-12-20T12:00:00.000Z");
    const freshExpiry = new Date(now.getTime() + (30 * 86400 - 3600) * 1000);
    expect(shouldRefreshSession(freshExpiry, SESSION_TTL_PERSISTENT, now)).toBe(false);

    const agedExpiry = new Date(now.getTime() + 28 * 86400 * 1000);
    expect(shouldRefreshSession(agedExpiry, SESSION_TTL_PERSISTENT, now)).toBe(true);

    const expired = new Date(now.getTime() - 1000);
    expect(shouldRefreshSession(expired, SESSION_TTL_PERSISTENT, now)).toBe(false);
  });

  it("detects secure requests accurately for cookie flags", () => {
    const httpsReq = new Request("http://internal/api/auth/refresh", {
      headers: { "x-forwarded-proto": "https" },
    });
    expect(isSecureRequest(httpsReq)).toBe(true);
  });
});

describe("admin security: single email, TOTP 2FA, and Discord webhook validation", async () => {
  const { ALLOWED_ADMIN_EMAIL } = await import("@/lib/admin");
  const { generateTotpSecret, totpCodeAt, verifyTotpCode, generateBackupCodes } = await import("@/lib/totp");
  const { isValidDiscordWebhookUrl, maskWebhookUrl } = await import("@/lib/adminSecurity");

  it("locks admin authentication to support.kamigames@gmail.com", () => {
    expect(ALLOWED_ADMIN_EMAIL).toBe("support.kamigames@gmail.com");
  });

  it("verifies valid TOTP codes and prevents replay of already-used time steps", () => {
    const secret = generateTotpSecret();
    const nowMs = 1_797_787_200_000;
    const step = Math.floor(nowMs / 1000 / 30);
    const code = totpCodeAt(secret, step);
    expect(code).toMatch(/^\d{6}$/);

    const ok = verifyTotpCode(secret, code, nowMs, 1, null);
    expect(ok).toEqual({ valid: true, matchedStep: step });

    // Replaying the same step must be rejected
    const replay = verifyTotpCode(secret, code, nowMs, 1, step);
    expect(replay.valid).toBe(false);

    // Wrong code must fail
    const bad = verifyTotpCode(secret, "000000", nowMs, 1, null);
    if (code !== "000000") expect(bad.valid).toBe(false);
  });

  it("generates formatted 8-char backup codes and validates Discord webhooks strictly", () => {
    const codes = generateBackupCodes(8);
    expect(codes).toHaveLength(8);
    for (const c of codes) expect(c).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    expect(isValidDiscordWebhookUrl("https://discord.com/api/webhooks/1234567890123/AbCdEf_123-xyz")).toBe(true);
    expect(isValidDiscordWebhookUrl("http://discord.com/api/webhooks/123/abc")).toBe(false);
    expect(isValidDiscordWebhookUrl("https://evil.example.com/api/webhooks/123/abc")).toBe(false);
    expect(maskWebhookUrl("https://discord.com/api/webhooks/123456/secretToken99")).toContain("secret••••••");
  });
});

describe("product purchase_url normalization", async () => {
  const { normalizePurchaseUrl } = await import("@/lib/products");

  it("supports Discord, Telegram, HTTPS, bare domains, and internal paths", () => {
    expect(normalizePurchaseUrl("")).toBeNull();
    expect(normalizePurchaseUrl("https://discord.gg/kamigames")).toBe("https://discord.gg/kamigames");
    expect(normalizePurchaseUrl("discord.gg/kamigames")).toBe("https://discord.gg/kamigames");
    expect(normalizePurchaseUrl("https://t.me/kamigames")).toBe("https://t.me/kamigames");
    expect(normalizePurchaseUrl("tg://resolve?domain=kamigames")).toBe("tg://resolve?domain=kamigames");
    expect(normalizePurchaseUrl("/dashboard/support")).toBe("/dashboard/support");
  });

  it("rejects unsafe schemes", () => {
    expect(() => normalizePurchaseUrl("javascript:alert(1)")).toThrow();
    expect(() => normalizePurchaseUrl("data:text/html,hi")).toThrow();
  });
});

describe("discord poster helpers", async () => {
  const { FIXED_DISCORD_AVATAR_PATH, resolveDiscordImageUrl, buildDiscordPosterPayload } = await import(
    "@/lib/discordPoster"
  );

  it("normalizes banner and thumbnail URLs including GDrive, Dropbox, bare domains, and local assets", () => {
    const origin = "https://kg-redeem.vercel.app";
    expect(resolveDiscordImageUrl("", origin)).toBeUndefined();
    expect(resolveDiscordImageUrl("/api/assets/abc-123", origin)).toBe(
      "https://kg-redeem.vercel.app/api/assets/abc-123"
    );
    expect(
      resolveDiscordImageUrl("https://drive.google.com/file/d/1AbCdEfGhIjK/view?usp=sharing", origin)
    ).toBe("https://drive.google.com/uc?export=view&id=1AbCdEfGhIjK");
    expect(resolveDiscordImageUrl("https://www.dropbox.com/s/xyz/banner.png?dl=0", origin)).toBe(
      "https://www.dropbox.com/s/xyz/banner.png?raw=1"
    );
    expect(resolveDiscordImageUrl("cdn.example.com/banner.webp?v=2", origin)).toBe(
      "https://cdn.example.com/banner.webp?v=2"
    );
    expect(() => resolveDiscordImageUrl("javascript:alert(1)", origin)).toThrow();
    expect(() => resolveDiscordImageUrl("data:image/png;base64,AAA", origin)).toThrow();
  });

  it("builds a Discord payload with the fixed KG avatar and link buttons", () => {
    const payload = buildDiscordPosterPayload(
      {
        senderName: "KG Keys",
        title: "SPOTIFY LIFETIME",
        color: "#E50914",
        description: "- Lifetime Warranty\n- Instant delivery",
        thumbnailUrl: "/api/assets/thumb-1",
        bannerUrl: "https://cdn.example.com/banner.png",
        buttons: [
          { label: "Open a ticket", url: "https://discord.gg/kamigames", emoji: "🎫" },
          { label: "Purchase", url: "kg-redeem.vercel.app/signup", emoji: "🛒" },
        ],
      },
      "https://kg-redeem.vercel.app"
    );

    expect(payload.avatar_url).toBe(`https://kg-redeem.vercel.app${FIXED_DISCORD_AVATAR_PATH}`);
    expect(payload.embeds[0].color).toBe(0xe50914);
    expect(payload.embeds[0].thumbnail?.url).toBe("https://kg-redeem.vercel.app/api/assets/thumb-1");
    expect(payload.embeds[0].image?.url).toBe("https://cdn.example.com/banner.png");
    expect(payload.components?.[0].components).toHaveLength(2);
    expect(payload.components?.[0].components[1]).toMatchObject({
      type: 2,
      style: 5,
      label: "Purchase",
      url: "https://kg-redeem.vercel.app/signup",
    });
  });
});

describe("discord ticket bot helpers", async () => {
  const { generateKeyPairSync, sign } = await import("node:crypto");
  const {
    verifyDiscordSignature,
    extractModalValues,
    formatTicketChannelName,
    memberIsStaff,
    buildTicketPanelPayload,
    buildOpenTicketModal,
    renderTranscriptHtml,
  } = await import("@/lib/discordBot");

  it("verifies valid Ed25519 Discord interaction signatures and rejects tampering", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const spki = publicKey.export({ type: "spki", format: "der" }) as Buffer;
    const rawPubHex = spki.subarray(spki.length - 32).toString("hex");
    const ts = "1700000000";
    const body = JSON.stringify({ type: 1 });
    const sigHex = sign(null, Buffer.from(ts + body, "utf8"), privateKey).toString("hex");

    expect(verifyDiscordSignature(body, sigHex, ts, rawPubHex)).toBe(true);
    expect(verifyDiscordSignature(body + " ", sigHex, ts, rawPubHex)).toBe(false);
    expect(verifyDiscordSignature(body, "00".repeat(64), ts, rawPubHex)).toBe(false);
  });

  it("extracts values from modern Label (type 18) modals with StringSelect and TextInput", () => {
    const values = extractModalValues([
      {
        type: 18,
        component: { type: 3, custom_id: "topic", values: ["Key redemption"] },
      },
      {
        type: 18,
        component: { type: 4, custom_id: "field1", value: "  Netflix Premium  " },
      },
      {
        type: 1,
        components: [{ type: 4, custom_id: "field2", value: "Need TV code help" }],
      },
    ]);
    expect(values).toEqual({
      topic: "Key redemption",
      field1: "Netflix Premium",
      field2: "Need TV code help",
    });
  });

  it("formats ticket channel names and evaluates staff permissions cleanly", () => {
    expect(formatTicketChannelName("{prefix}-{number}-{username}", 42, "purchase", "Nayem.GG!")).toBe(
      "buy-0042-nayem-gg"
    );
    expect(formatTicketChannelName("{prefix}-{number}-{username}", 7, "support", "Sammy")).toBe(
      "ticket-0007-sammy"
    );

    expect(memberIsStaff({ permissions: "8", roles: [] }, [])).toBe(true);
    expect(memberIsStaff({ permissions: "0", roles: ["role_staff"] }, ["role_staff"])).toBe(true);
    expect(memberIsStaff({ permissions: "2048", roles: ["customer_role"] }, ["role_staff"])).toBe(false);
  });

  it("builds V2 support container panels and purchase product modals accurately", () => {
    const supportPanel = {
      id: "11111111-1111-1111-1111-111111111111",
      name: "KG Support",
      panel_type: "support" as const,
      target_channel_id: null,
      sent_message_id: null,
      accent_color: "#6c5ce7",
      title: "Support",
      banner_url: "/api/assets/banner-1",
      sections: [
        { text: "### Need help?", dividerAfter: true },
        { text: "**Topics**\n- General", dividerAfter: false },
      ],
      button_label: "Open a ticket",
      button_emoji: "🎟️",
      link_buttons: [{ label: "Site", url: "https://kg-redeem.vercel.app" }],
      modal_title: "Open a ticket",
      field1_label: "Order / Key",
      field1_placeholder: "Optional",
      field1_required: false,
      field2_label: "How can we help?",
      field2_placeholder: "Describe issue",
      field2_required: true,
      topics: [{ value: "General", label: "General", description: "Questions", emoji: "❓" }],
      welcome_title: "Support Opened",
      welcome_description: "Wait here",
      category_id: null,
      created_at: "",
    };

    const payload = buildTicketPanelPayload(supportPanel, "https://kg-redeem.vercel.app");
    expect((payload as { flags?: number }).flags).toBe(32768);
    expect((payload as { components: Array<{ type: number }> }).components[0].type).toBe(17);

    const purchaseModal = buildOpenTicketModal(
      {
        ...supportPanel,
        panel_type: "purchase",
        modal_title: "Purchase Ticket Information",
        field1_label: "What do you wanna buy?",
        field1_required: true,
        field2_label: "",
        topics: [],
      },
      "SPOTIFY LIFETIME"
    );
    expect(purchaseModal.type).toBe(9);
    expect(purchaseModal.data.title).toBe("Purchase Ticket Information");
    expect(purchaseModal.data.components).toHaveLength(1);
  });

  it("renders HTML transcripts safely in chronological order", () => {
    const html = renderTranscriptHtml({
      ticketNumber: 42,
      panelName: "Purchase Products",
      creatorUsername: "Nayem",
      topic: null,
      messages: [
        { id: "2", timestamp: "2026-12-22T10:05:00Z", content: "Second <script>xss()</script>", author: { username: "Admin" } },
        { id: "1", timestamp: "2026-12-22T10:00:00Z", content: "First hello", author: { username: "Nayem" } },
      ],
    });
    expect(html.indexOf("First hello")).toBeLessThan(html.indexOf("Second &lt;script&gt;xss()&lt;/script&gt;"));
    expect(html).not.toContain("<script>xss()");
  });

  it("includes both Purchase and Support interactive buttons in a single panel payload", () => {
    const combinedPayload = buildTicketPanelPayload(
      {
        id: "22222222-2222-2222-2222-222222222222",
        name: "KG Keys Main Panel",
        panel_type: "support",
        target_channel_id: null,
        sent_message_id: null,
        accent_color: "#6c5ce7",
        title: "KG Keys",
        banner_url: null,
        sections: [{ text: "### Need help or buying?", dividerAfter: false }],
        button_label: "Support",
        button_emoji: "🎟️",
        button_style: 1,
        extra_buttons: [
          {
            panel_id: "33333333-3333-3333-3333-333333333333",
            label: "Purchase",
            emoji: "🛒",
            style: 3,
          },
        ],
        link_buttons: [{ label: "Site", url: "https://kg-redeem.vercel.app" }],
        modal_title: "Open a ticket",
        field1_label: "Key",
        field1_placeholder: null,
        field1_required: false,
        field2_label: "Details",
        field2_placeholder: null,
        field2_required: true,
        topics: [],
        welcome_title: "Ticket Opened",
        welcome_description: "Wait here",
        category_id: null,
        created_at: "",
      },
      "https://kg-redeem.vercel.app"
    );

    const container = (combinedPayload as { components: Array<{ components: Array<{ type: number; components?: Array<{ custom_id?: string; label: string; style: number }> }> }> }).components[0];
    const actionRow = container.components.find((c) => c.type === 1);
    expect(actionRow?.components).toHaveLength(3);
    expect(actionRow?.components?.[0]).toMatchObject({
      label: "Purchase",
      style: 3,
      custom_id: "kg_tkt:open:33333333-3333-3333-3333-333333333333",
    });
    expect(actionRow?.components?.[1]).toMatchObject({
      label: "Support",
      style: 1,
      custom_id: "kg_tkt:open:22222222-2222-2222-2222-222222222222",
    });
  });
});

describe("giveaway helpers", async () => {
  const { pickWeightedWinners, buildDiscordGiveawayPayload } = await import("@/lib/giveaways");

  it("picks unique weighted winners without duplicates or excluded entries", () => {
    const entries = [
      { id: "e1", weight: 1 },
      { id: "e2", weight: 3 },
      { id: "e3", weight: 2 },
      { id: "e4", weight: 1 },
    ];
    const picked = pickWeightedWinners(entries, 2, new Set(["e1"]));
    expect(picked).toHaveLength(2);
    expect(new Set(picked.map((p) => p.id)).size).toBe(2);
    expect(picked.some((p) => p.id === "e1")).toBe(false);
  });

  it("builds Discord giveaway payloads for active and ended states", () => {
    const gw = {
      id: "44444444-4444-4444-4444-444444444444",
      title: "Netflix Drop",
      description: "Win free keys!",
      prize_type: "product" as const,
      product_id: null,
      product_name: "Netflix Premium",
      custom_prize: null,
      winner_count: 2,
      target_mode: "both" as const,
      accent_color: "#38e58c",
      banner_url: null,
      require_discord_member: true,
      required_role_id: null,
      bonus_role_id: null,
      bonus_multiplier: 2,
      min_redeems: 0,
      auto_deliver_keys: true,
      discord_channel_id: null,
      discord_message_id: null,
      status: "active" as const,
      ends_at: "2026-12-30T00:00:00.000Z",
      ended_at: null,
      created_at: "",
    };

    const activeMsg = buildDiscordGiveawayPayload({
      giveaway: gw,
      entryCount: 42,
      origin: "https://kg-redeem.vercel.app",
    });
    expect(activeMsg.components[0].components[0]).toMatchObject({
      custom_id: "kg_gw:enter:44444444-4444-4444-4444-444444444444",
      label: "Enter Giveaway",
      disabled: false,
    });
    expect(activeMsg.embeds[0].fields).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "👥 Entries", value: "**42**" })])
    );
    expect(activeMsg.components[0].components[1]).toMatchObject({
      style: 5,
      url: "https://kg-redeem.vercel.app/dashboard/giveaways",
    });

    const endedMsg = buildDiscordGiveawayPayload({
      giveaway: { ...gw, status: "ended" },
      entryCount: 42,
      origin: "https://kg-redeem.vercel.app",
      winners: [{ discord_id: "123", display_name: "Nayem" }],
    });
    expect(endedMsg.components[0].components[0]).toMatchObject({
      disabled: true,
      label: "Giveaway Ended",
    });
  });
});

describe("site themes", async () => {
  const { normalizeSiteTheme, resolveThemeColors } = await import("@/lib/theme");

  it("normalizes unknown theme values safely to classic", () => {
    expect(normalizeSiteTheme("aura")).toBe("aura");
    expect(normalizeSiteTheme("ONYX")).toBe("onyx");
    expect(normalizeSiteTheme("sellearn")).toBe("sellearn");
    expect(normalizeSiteTheme("HALFTONE")).toBe("halftone");
    expect(normalizeSiteTheme(" prime ")).toBe("prime");
    expect(normalizeSiteTheme(" classic ")).toBe("classic");
    expect(normalizeSiteTheme("neon-rainbow")).toBe("classic");
    expect(normalizeSiteTheme(null)).toBe("classic");
  });

  it("resolves preset palettes for all themes while preserving classic colors", () => {
    const base = {
      bg_color: "#071B10",
      secondary_color: "#102719",
      card_color: "#153522",
      accent_color: "#65D99A",
    };

    expect(resolveThemeColors({ ...base, theme: "aura" }).accent_color).toBe("#f472b6");
    expect(resolveThemeColors({ ...base, theme: "aura" }).bg_color).toBe("#050407");
    expect(resolveThemeColors({ ...base, theme: "aura" }).link_color).toBe("#f472b6");

    expect(resolveThemeColors({ ...base, theme: "onyx" }).accent_color).toBe("#ededed");
    expect(resolveThemeColors({ ...base, theme: "onyx" }).bg_color).toBe("#070709");
    expect(resolveThemeColors({ ...base, theme: "onyx" }).link_color).toBe("#60a5fa");

    expect(resolveThemeColors({ ...base, theme: "sellearn" }).accent_color).toBe("#a78bfa");
    expect(resolveThemeColors({ ...base, theme: "sellearn" }).bg_color).toBe("#07050c");
    expect(resolveThemeColors({ ...base, theme: "sellearn" }).link_color).toBe("#c4b5fd");

    expect(resolveThemeColors({ ...base, theme: "halftone" }).accent_color).toBe("#fbbf24");
    expect(resolveThemeColors({ ...base, theme: "halftone" }).bg_color).toBe("#09090b");
    expect(resolveThemeColors({ ...base, theme: "halftone" }).link_color).toBe("#fcd34d");

    expect(resolveThemeColors({ ...base, theme: "prime" }).accent_color).toBe("#38bdf8");
    expect(resolveThemeColors({ ...base, theme: "prime" }).bg_color).toBe("#050b1a");
    expect(resolveThemeColors({ ...base, theme: "prime" }).link_color).toBe("#7dd3fc");

    expect(resolveThemeColors({ ...base, theme: "classic" })).toEqual({
      ...base,
      link_color: base.accent_color,
    });
  });
});

describe("nftoken generator helpers", async () => {
  const { extractCookieDict, buildNfTokenLink, fetchNfToken } = await import("@/lib/nftoken");

  it("extracts URL-decoded cookies from raw header strings", () => {
    const parsed = extractCookieDict("NetflixId=v%3D3%26mac%3Dabc; SecureNetflixId=s%3Dxyz; nfvdid=foo123");
    expect(parsed).toEqual({
      NetflixId: "v=3&mac=abc",
      SecureNetflixId: "s=xyz",
      nfvdid: "foo123",
    });
  });

  it("extracts cookies from Netscape cookies.txt format", () => {
    const netscape = [
      "# Netscape HTTP Cookie File",
      ".netflix.com\tTRUE\t/\tTRUE\t1799999999\tNetflixId\tv%3DnetscapeToken",
      ".netflix.com\tTRUE\t/\tTRUE\t1799999999\tSecureNetflixId\tsecToken99",
    ].join("\n");
    expect(extractCookieDict(netscape)).toEqual({
      NetflixId: "v=netscapeToken",
      SecureNetflixId: "secToken99",
    });
  });

  it("extracts cookies from Cookie-Editor JSON array and object formats", () => {
    const jsonArr = JSON.stringify([
      { name: "NetflixId", value: "arrToken%3D1" },
      { name: "other", value: "ignored" },
      { name: "nfvdid", value: "nfv1" },
    ]);
    expect(extractCookieDict(jsonArr)).toEqual({ NetflixId: "arrToken=1", nfvdid: "nfv1" });

    const jsonObj = JSON.stringify({ cookies: [{ name: "NetflixId", value: "nestedObjToken" }] });
    expect(extractCookieDict(jsonObj)).toEqual({ NetflixId: "nestedObjToken" });
  });

  it("builds valid URL-encoded netflix.com nftoken links and rejects missing NetflixId", async () => {
    expect(buildNfTokenLink("ABC123TOKEN")).toBe("https://netflix.com/?nftoken=ABC123TOKEN");
    expect(buildNfTokenLink("Bgi/xOvc+A==")).toBe("https://netflix.com/?nftoken=Bgi%2FxOvc%2BA%3D%3D");
    await expect(fetchNfToken({ SecureNetflixId: "onlySec" })).rejects.toThrow(/Missing required cookie: NetflixId/);
  });

  it("strips sensitive nfCookie before exposing inventory credentials while enabling TV Login", async () => {
    const { inspectNfTokenCredentials } = await import("@/lib/nftoken");
    const sanitized = inspectNfTokenCredentials(
      {
        nfCookie: "NetflixId=v%3Dsecretcookie123; SecureNetflixId=sec",
        nfTokenUrl: "https://netflix.com/?nftoken=TOK999",
      },
      { name: "Netflix Premium 4K", category: "Streaming" }
    );
    expect(sanitized.safeCredentials.nfCookie).toBeUndefined();
    expect(sanitized.nfTokenUrl).toBe("https://netflix.com/?nftoken=TOK999");
    expect(sanitized.canRefreshNfToken).toBe(true);
    expect(sanitized.hasTvLogin).toBe(true);

    const nonNetflix = inspectNfTokenCredentials(
      { email: "buyer@example.com", password: "pw" },
      { name: "Spotify Duo", category: "Music" }
    );
    expect(nonNetflix.hasTvLogin).toBe(false);
    expect(nonNetflix.canRefreshNfToken).toBe(false);
  });

  it("parses NFToken URLs and NetflixId lines distinctly during bulk stock import", async () => {
    const { parseStockLines } = await import("@/lib/stockParse");
    const res = parseStockLines(
      [
        "https://netflix.com/?nftoken=TOKEN_ONE",
        "https://netflix.com/?nftoken=TOKEN_TWO",
        "NetflixId=cookieAlpha",
      ].join("\n")
    );
    expect(res.uniqueRows).toHaveLength(3);
  });

  it("normalizes NFToken URLs to / on PC and /unsupported on Mobile while preserving encoded +, /, and = tokens", async () => {
    const { formatDeviceNfTokenUrl } = await import("@/lib/nftoken");
    const unencodedWithPlus = "https://netflix.com/?nftoken=Bgi/xOvc+AxLCAeMU=";
    expect(formatDeviceNfTokenUrl(unencodedWithPlus, "pc")).toBe(
      "https://www.netflix.com/?nftoken=Bgi%2FxOvc%2BAxLCAeMU%3D"
    );
    expect(formatDeviceNfTokenUrl(unencodedWithPlus, "mobile")).toBe(
      "https://www.netflix.com/unsupported?nftoken=Bgi%2FxOvc%2BAxLCAeMU%3D"
    );
    expect(formatDeviceNfTokenUrl("https://www.netflix.com/account?nftoken=Bgi%2FxOvc%2BA", "pc")).toBe(
      "https://www.netflix.com/?nftoken=Bgi%2FxOvc%2BA"
    );
  });

  it("splits bulk pasted cookies across raw lines, divider blocks, and JSON arrays", async () => {
    const { parseBulkCookieInput } = await import("@/lib/nftoken");

    const multiRaw = [
      "NetflixId=cookieA; SecureNetflixId=secA",
      "NetflixId=cookieB; SecureNetflixId=secB",
      "NetflixId=cookieC; SecureNetflixId=secC",
    ].join("\n");
    expect(parseBulkCookieInput(multiRaw)).toHaveLength(3);

    const dividerNetscape = [
      ".netflix.com\tTRUE\t/\tTRUE\t1799999999\tNetflixId\tnet1",
      "---",
      ".netflix.com\tTRUE\t/\tTRUE\t1799999999\tNetflixId\tnet2",
    ].join("\n");
    expect(parseBulkCookieInput(dividerNetscape)).toHaveLength(2);

    const singleJsonArr = JSON.stringify([{ name: "NetflixId", value: "abc" }, { name: "nfvdid", value: "123" }]);
    expect(parseBulkCookieInput(singleJsonArr)).toHaveLength(1);
  });

  it("detects Netflix plan tiers from /YourAccount metadata and filename tags without false positives", async () => {
    const { detectPlanFromHtml, detectPlanFromTag } = await import("@/lib/nftoken");

    expect(detectPlanFromHtml('{"localizedPlanName":"Premium","maxStreams":4}')).toBe("premium");
    expect(detectPlanFromHtml('{"planName":"Standard with ads","maxStreams":2}')).toBe("standard");
    expect(detectPlanFromHtml('{"currentPlanName":"Basic","maxStreams":1}')).toBe("basic");
    expect(detectPlanFromHtml("<div>Upgrade to Premium footer text only</div>")).toBeNull();

    expect(detectPlanFromTag("[Premium] [DK] user@mail.txt")).toBe("premium");
    expect(detectPlanFromTag("[Standard] acc.json")).toBe("standard");
    expect(detectPlanFromTag("basic_acc_01.txt")).toBe("basic");
    expect(detectPlanFromTag("random_cookie.txt")).toBeNull();
  });

  it("skips dead cookies during claimVerifiedInventoryItem and delivers only a verified fresh NFToken", async () => {
    const { claimVerifiedInventoryItem } = await import("@/lib/stockClaim");
    const { encrypt, decrypt, serializePayload, parsePayload } = await import("@/lib/crypto");

    const rows = [
      { id: "11111111-1111-4111-8111-111111111111", status: "available", payload_enc: encrypt(serializePayload({ nfCookie: "NetflixId=dead1" })) },
      { id: "22222222-2222-4222-8222-222222222222", status: "available", payload_enc: encrypt(serializePayload({ nfCookie: "NetflixId=dead2" })) },
      { id: "33333333-3333-4333-8333-333333333333", status: "available", payload_enc: encrypt(serializePayload({ nfCookie: "NetflixId=live3", nfTokenUrl: "https://netflix.com/?nftoken=OLD" })) },
    ];

    const fakeDb = {
      async query(sql: string, params: any[]) {
        if (sql.includes("FROM inventory")) {
          const excluded = new Set(params[1] ?? []);
          const next = rows.find((r) => r.status === "available" && !excluded.has(r.id));
          return { rows: next ? [next] : [] };
        }
        if (sql.startsWith("UPDATE inventory SET status = 'expired'")) {
          const row = rows.find((r) => r.id === params[0]);
          if (row) row.status = "expired";
          return { rowCount: 1, rows: [] };
        }
        if (sql.startsWith("UPDATE inventory SET payload_enc")) {
          const row = rows.find((r) => r.id === params[0]);
          if (row) row.payload_enc = params[1];
          return { rowCount: 1, rows: [] };
        }
        return { rowCount: 1, rows: [] };
      },
    } as any;

    const claim = await claimVerifiedInventoryItem(fakeDb, {
      productId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      contextLabel: "test replace",
      verifyFn: async (cookieText: string) => {
        if (cookieText.includes("dead")) throw new Error("Expired cookie");
        return {
          token: "FRESH_TOKEN_XYZ",
          loginUrl: "https://netflix.com/?nftoken=FRESH_TOKEN_XYZ",
          expiresUnix: 1800000000,
          expiresIso: "2027-01-01T00:00:00.000Z",
          detectedKeys: ["NetflixId"],
        };
      },
    });

    expect(claim).toEqual({
      ok: true,
      itemId: "33333333-3333-4333-8333-333333333333",
      verifiedCookie: true,
      skippedDead: 2,
    });
    expect(rows[0].status).toBe("expired");
    expect(rows[1].status).toBe("expired");
    const updatedPayload = parsePayload(decrypt(rows[2].payload_enc));
    expect(updatedPayload.nfTokenUrl).toBe("https://netflix.com/?nftoken=FRESH_TOKEN_XYZ");
  });
});

describe("netflix TV /tv2 pairing helper", async () => {
  const { normalizeTvCode, extractTv2Tokens, pairNetflixTvCode } = await import("@/lib/netflixTv");

  it("normalizes 8-digit TV codes and rejects invalid lengths", () => {
    expect(normalizeTvCode("1234 5678")).toBe("12345678");
    expect(normalizeTvCode("9876-5432")).toBe("98765432");
    expect(normalizeTvCode("123456")).toBeNull();
    expect(normalizeTvCode("abcdefgh")).toBeNull();
  });

  it("extracts closest unescaped serverScreenUpdate and serverState tokens from /tv2 HTML", () => {
    const html = `
      <script>
        window.__CTX = {"serverState":"farState\\x3D0","padding":"000000000000000000000000000000000000000000000000","requestScreenUpdate_serverScreenUpdate":"upd\\x2B1\\x2F2\\x3D","serverState":"nearState\\x3D9"};
      </script>
    `;
    expect(extractTv2Tokens(html)).toEqual({
      serverScreenUpdate: "upd+1/2=",
      serverState: "nearState=9",
    });
  });

  it("pairs Smart TV on approved CLCSScreenUpdate and handles invalid codes & expired cookies", async () => {
    const cookieStr = "NetflixId=live_cookie_123; SecureNetflixId=sec_123";

    const okFetch = (async (url: string) => {
      if (url.includes("/browse")) {
        return new Response("<html>Browse</html>", { status: 200 });
      }
      if (url.includes("/tv2")) {
        return new Response(
          `{"requestScreenUpdate_serverScreenUpdate":"tok\\x2F1","serverState":"st\\x3D2"}`,
          { status: 200 }
        );
      }
      if (url.includes("/graphql")) {
        return new Response(
          JSON.stringify({
            data: {
              result: {
                __typename: "CLCSScreenUpdateEffect",
                screen: { loggingViewName: "rendezvousSuccess" },
              },
            },
          }),
          { status: 200 }
        );
      }
      return new Response("OK", { status: 200 });
    }) as unknown as typeof fetch;

    const okRes = await pairNetflixTvCode(cookieStr, "1234 5678", okFetch);
    expect(okRes.ok).toBe(true);

    const badCodeFetch = (async (url: string) => {
      if (url.includes("/browse")) return new Response("<html>Browse</html>", { status: 200 });
      if (url.includes("/tv2")) {
        return new Response(`{"serverScreenUpdate":"tok","serverState":"st"}`, { status: 200 });
      }
      if (url.includes("/graphql")) {
        return new Response(
          JSON.stringify({
            data: {
              result: {
                status: "invalid",
                screen: { loggingViewName: "rendezvousCodeEntry" },
              },
            },
          }),
          { status: 200 }
        );
      }
      return new Response("OK", { status: 200 });
    }) as unknown as typeof fetch;

    const badCodeRes = await pairNetflixTvCode(cookieStr, "88889999", badCodeFetch);
    expect(badCodeRes).toMatchObject({ ok: false, reason: "invalid_code" });

    const expiredFetch = (async (url: string) => {
      if (url.includes("/browse")) {
        return new Response("", {
          status: 302,
          headers: { location: "https://www.netflix.com/login" },
        });
      }
      return new Response("<html>Login</html>", { status: 200 });
    }) as unknown as typeof fetch;

    const expiredRes = await pairNetflixTvCode(cookieStr, "12345678", expiredFetch);
    expect(expiredRes).toMatchObject({ ok: false, reason: "expired_cookie" });
  });
});

describe("discord auto purge helpers", async () => {
  const { buildAutoPurgeEmbedPayload, verifyConstantTimeSecret } = await import("@/lib/discordPurge");

  it("builds branded Automatic Purge embed with Next Nuke & Last Nuked relative timestamps", () => {
    const purgedAt = new Date("2026-12-28T14:00:00.000Z");
    const lastUnix = Math.floor(purgedAt.getTime() / 1000);
    const nextUnix = lastUnix + 60 * 60;

    const payload = buildAutoPurgeEmbedPayload({
      title: "Automatic Purge",
      description: "Kami Games Keys cleans chatting channels every hour.",
      accentColor: "#E50914",
      intervalMinutes: 60,
      purgedAt,
      baseOrigin: "https://kg-redeem.vercel.app",
    });

    expect(payload.embeds[0].title).toBe("Automatic Purge");
    expect(payload.embeds[0].description).toContain(`Next Nuke:** <t:${nextUnix}:R>`);
    expect(payload.embeds[0].description).toContain(`Last Nuked:** <t:${lastUnix}:R>`);
    expect(payload.embeds[0].thumbnail?.url).toBe("https://kg-redeem.vercel.app/images/kg-discord-avatar.jpg");
  });

  it("verifies cron secrets in constant time", () => {
    expect(verifyConstantTimeSecret("kg_purge_abc123", "kg_purge_abc123")).toBe(true);
    expect(verifyConstantTimeSecret("kg_purge_abc124", "kg_purge_abc123")).toBe(false);
    expect(verifyConstantTimeSecret(null, "kg_purge_abc123")).toBe(false);
  });
});
