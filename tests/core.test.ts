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
