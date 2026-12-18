import assert from "node:assert/strict";
import { pool } from "../src/lib/db";

const BASE = "http://localhost:3000";

function mergeCookies(existing: string, setCookies: string[]): string {
  const map = new Map<string, string>();
  for (const part of existing.split(";").map((s) => s.trim()).filter(Boolean)) {
    const [k, ...v] = part.split("=");
    map.set(k, v.join("="));
  }
  for (const sc of setCookies) {
    const nv = sc.split(";")[0].trim();
    const [k, ...v] = nv.split("=");
    if (v.join("=") === "" || sc.toLowerCase().includes("max-age=0")) map.delete(k);
    else map.set(k, v.join("="));
  }
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

async function req(path: string, opts: { method?: string; body?: unknown; cookie?: string } = {}) {
  const headers: Record<string, string> = {
    Origin: BASE,
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.cookie) headers["Cookie"] = opts.cookie;

  const res = await fetch(`${BASE}${path}`, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    redirect: "manual",
  });
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-json
  }
  return { status: res.status, json, text, setCookies };
}

async function main() {
  const suffix = Date.now().toString().slice(-6);
  const userA = `e2e_a_${suffix}`;
  const emailA = `e2e_a_${suffix}@example.com`;
  const userB = `e2e_b_${suffix}`;
  const emailB = `e2e_b_${suffix}@example.com`;
  const pass = "SuperSecurePass!2026";

  // 1. Public pages & settings
  const home = await req("/");
  assert.equal(home.status, 200);
  const pubSettings = await req("/api/settings");
  assert.equal(pubSettings.status, 200);
  assert.ok(pubSettings.json.settings.site_name);

  // 2. Admin login + product + stock + key generation
  let adminCookie = "";
  const adminLogin = await req("/api/admin/login", {
    body: { password: "789789789" },
  });
  assert.equal(adminLogin.status, 200, "Admin login failed");
  adminCookie = mergeCookies(adminCookie, adminLogin.setCookies);

  const stats = await req("/api/admin/stats", { cookie: adminCookie });
  assert.equal(stats.status, 200);
  assert.ok(stats.json.customers >= 1);

  const prodRes = await req("/api/admin/products", {
    cookie: adminCookie,
    body: {
      name: `E2E Test Stream ${suffix}`,
      description: "Temporary E2E product",
      category: "Netflix",
      price_cents: 999,
      visible: true,
      available: true,
      daily_replacement_limit: 7,
      transferable: true,
      transfer_rules: "Allowed between active accounts",
      delivery_instructions:
        "<p>Hello <b>{{customer_username}}</b>, account: <code>{{credentials_email}}</code></p><script>alert(1)</script>",
      delivery_order: "lifo",
      low_stock_threshold: 2,
    },
  });
  assert.equal(prodRes.status, 201);
  const productId = prodRes.json.id as string;

  const bulkCsv = [
    `e2e1_${suffix}@delivery.local:PassOne!99,Sign in on web,2027-12-31`,
    `e2e2_${suffix}@delivery.local:PassTwo!99,Sign in on web,2027-12-31`,
    `e2e3_${suffix}@delivery.local:PassThree!99,Sign in on web,2027-12-31`,
    `E2E3_${suffix}@delivery.local:PassThree!99,Sign in on web,2027-12-31`,
  ].join("\n");

  const dupPreview = await req("/api/admin/stock/check-duplicates", {
    cookie: adminCookie,
    body: { productId, raw: bulkCsv },
  });
  assert.equal(dupPreview.status, 200);
  assert.equal(dupPreview.json.inBatchDuplicates, 1);
  assert.equal(dupPreview.json.netNewCount, 3);

  // Bulk upload 3 unique stock items (1 duplicate skipped)
  const bulkRes = await req("/api/admin/stock/bulk", {
    cookie: adminCookie,
    body: { productId, csv: bulkCsv },
  });
  assert.equal(bulkRes.status, 201, `stock/bulk failed: ${JSON.stringify(bulkRes.json)}`);
  assert.equal(bulkRes.json.added, 3);
  assert.equal(bulkRes.json.inBatchDuplicates, 1);

  // Generate 1 key with custom prefix
  const keyRes = await req("/api/admin/keys/generate", {
    cookie: adminCookie,
    body: {
      productId,
      quantity: 1,
      length: 16,
      prefix: "E2ET",
      charset: "safe",
      expiresAt: "",
      maxRedemptions: 1,
      status: "active",
    },
  });
  assert.equal(keyRes.status, 201);
  assert.equal(keyRes.json.count, 1);
  const testKey = keyRes.json.codes[0] as string;
  assert.ok(testKey.startsWith("E2ET"));

  // 3. Customer A signup -> recovery code -> duplicate blocked
  let cookieA = "";
  const signupA = await req("/api/auth/signup", {
    body: { username: userA, email: emailA, password: pass, confirmPassword: pass },
  });
  assert.equal(signupA.status, 201);
  assert.equal(signupA.json.recoveryCode.replace(/-/g, "").length, 24);
  const recoveryA = signupA.json.recoveryCode as string;
  cookieA = mergeCookies(cookieA, signupA.setCookies);

  const dupSignup = await req("/api/auth/signup", {
    body: { username: userA, email: `other_${emailA}`, password: pass, confirmPassword: pass },
  });
  assert.equal(dupSignup.status, 409);

  // Customer B signup
  let cookieB = "";
  const signupB = await req("/api/auth/signup", {
    body: { username: userB, email: emailB, password: pass, confirmPassword: pass },
  });
  assert.equal(signupB.status, 201);
  cookieB = mergeCookies(cookieB, signupB.setCookies);

  // Test login with recovery code for Customer A
  const loginRecA = await req("/api/auth/login", {
    body: { method: "recovery", recoveryCode: recoveryA, remember: false },
  });
  assert.equal(loginRecA.status, 200);
  assert.equal(loginRecA.json.mustResetPassword, true);
  cookieA = mergeCookies(cookieA, loginRecA.setCookies);

  // 4. Customer A redeems invalid key then valid key, then duplicate key
  const badRedeem = await req("/api/redeem", { cookie: cookieA, body: { code: "AAAA-BBBB-CCCC-DDDD" } });
  assert.equal(badRedeem.status, 404);

  const t0 = Date.now();
  const okRedeem = await req("/api/redeem", { cookie: cookieA, body: { code: testKey } });
  const elapsedMs = Date.now() - t0;
  assert.equal(okRedeem.status, 200);
  assert.ok(elapsedMs < 2000, `Redemption took too long: ${elapsedMs}ms`);
  const orderId = okRedeem.json.orderId as string;

  const dupRedeem = await req("/api/redeem", { cookie: cookieA, body: { code: testKey } });
  assert.equal(dupRedeem.status, 409);

  // 5. Inventory list hides credentials, detail decrypts them
  const invList = await req("/api/inventory", { cookie: cookieA });
  assert.equal(invList.status, 200);
  assert.equal(invList.json.items.length, 1);
  assert.equal(invList.json.items[0].payload, undefined);

  const invDetail = await req(`/api/inventory/${orderId}`, { cookie: cookieA });
  assert.equal(invDetail.status, 200);
  assert.ok(invDetail.json.credentials.email.includes(`@${"delivery.local"}`));
  assert.ok(invDetail.json.instructionsHtml?.includes(userA));
  assert.ok(!invDetail.json.instructionsHtml?.includes("<script>"));

  // 6. Get Different Account replacement
  const repRes = await req(`/api/inventory/${orderId}/replace`, {
    cookie: cookieA,
    body: { reason: "Testing replacement flow" },
  });
  assert.equal(repRes.status, 200);
  assert.equal(repRes.json.remaining, 6);

  const invDetail2 = await req(`/api/inventory/${orderId}`, { cookie: cookieA });
  assert.equal(invDetail2.status, 200);
  assert.notEqual(invDetail2.json.credentials.email, invDetail.json.credentials.email);

  // 7. Transfer entitlement from Customer A -> Customer B
  const trRes = await req(`/api/inventory/${orderId}/transfer`, {
    cookie: cookieA,
    body: { recipient: userB, note: "Gift transfer" },
  });
  assert.equal(trRes.status, 200);
  assert.equal(trRes.json.recipient, userB);

  const invAfterA = await req("/api/inventory", { cookie: cookieA });
  assert.equal(invAfterA.json.items.length, 0);
  const invAfterB = await req("/api/inventory", { cookie: cookieB });
  assert.equal(invAfterB.json.items.length, 1);

  // 8. Support ticket + 5-status admin reply + site notification + closed lock
  const tktRes = await req("/api/support", {
    cookie: cookieB,
    body: {
      productId,
      category: "Product Issue",
      subject: `E2E Ticket ${suffix}`,
      body: "Testing support ticket flow end to end.",
      attachments: [
        {
          name: "proof.png",
          dataUrl: `data:image/png;base64,${Buffer.from("fakepng").toString("base64")}`,
        },
      ],
    },
  });
  assert.equal(tktRes.status, 201);
  const ticketId = tktRes.json.id as string;
  assert.ok(String(tktRes.json.ticketCode).startsWith("TKT-"));

  const adminInProg = await req("/api/admin/support/update", {
    cookie: adminCookie,
    body: { id: ticketId, status: "in_progress" },
  });
  assert.equal(adminInProg.status, 200);

  const adminWait = await req("/api/admin/support/reply", {
    cookie: adminCookie,
    body: { id: ticketId, body: "SAM reviewing this ticket.", status: "waiting_customer" },
  });
  assert.equal(adminWait.status, 200);

  const notifB = await req("/api/notifications", { cookie: cookieB });
  assert.equal(notifB.status, 200);
  assert.ok(
    notifB.json.items.some((n: any) => String(n.title).includes(tktRes.json.ticketCode)),
    "Customer did not receive site notification for admin support reply"
  );

  const custThread = await req(`/api/support/${ticketId}`, { cookie: cookieB });
  assert.equal(custThread.status, 200);
  assert.equal(custThread.json.messages[1].author_name, "SAM (Owner)");

  const adminReply = await req("/api/admin/support/reply", {
    cookie: adminCookie,
    body: { id: ticketId, body: "Admin tested reply.", status: "closed" },
  });
  assert.equal(adminReply.status, 200);

  // Closed ticket cannot accept customer replies
  const lockedReply = await req(`/api/support/${ticketId}`, {
    cookie: cookieB,
    body: { body: "Trying to reply after closed" },
  });
  assert.equal(lockedReply.status, 403);
  assert.equal(
    lockedReply.json.error,
    "Your issue has been resolved and this ticket is closed. If this was a mistake, please create a new ticket."
  );

  // 9. Admin audit logs & backup download
  const auditRes = await req("/api/admin/audit", { cookie: adminCookie });
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.json.rows.length > 0);

  const backupRes = await req("/api/admin/backup", { cookie: adminCookie });
  assert.equal(backupRes.status, 200);
  assert.ok(backupRes.json.tables.products.length >= 1);

  // 10. Visual Website Editor: list, create custom page, save draft, publish, render, delete
  const edPages = await req("/api/admin/editor/pages", { cookie: adminCookie });
  assert.equal(edPages.status, 200);
  assert.ok(edPages.json.pages.some((p: any) => p.page_key === "home"));

  const customSlug = `e2e-${suffix}`;
  const edCreate = await req("/api/admin/editor/create", {
    cookie: adminCookie,
    body: { title: "E2E Custom Page", slug: customSlug },
  });
  assert.equal(edCreate.status, 201);
  const customKey = edCreate.json.pageKey as string;

  const customTree = [
    {
      id: "e2e-sec-1",
      type: "section",
      name: "E2E Section",
      styles: { padding: "24px" },
      children: [
        {
          id: "e2e-h1",
          type: "heading",
          tag: "h1",
          name: "E2E Heading",
          text: `Published Heading ${suffix}`,
          styles: { fontSize: "28px", color: "#F5F7F5" },
        },
      ],
    },
  ];
  const edSave = await req("/api/admin/editor/save", {
    cookie: adminCookie,
    body: { pageKey: customKey, tree: customTree },
  });
  assert.equal(edSave.status, 200);

  const draftPreview = await req(`/p/${customSlug}?preview=1`, { cookie: adminCookie });
  assert.equal(draftPreview.status, 200);
  assert.ok(draftPreview.text.includes(`Published Heading ${suffix}`));

  const edPub = await req("/api/admin/editor/publish", {
    cookie: adminCookie,
    body: { pageKey: customKey },
  });
  assert.equal(edPub.status, 200);

  const pubPage = await req(`/p/${customSlug}`);
  assert.equal(pubPage.status, 200);
  assert.ok(pubPage.text.includes(`Published Heading ${suffix}`));

  const edDel = await req("/api/admin/editor/delete", {
    cookie: adminCookie,
    body: { pageKey: customKey },
  });
  assert.equal(edDel.status, 200);

  // 11. Stock replace, history, and export
  const replaceRes = await req("/api/admin/stock/replace", {
    cookie: adminCookie,
    body: {
      productId,
      raw: `e2e4_${suffix}@delivery.local:PassFour!99\ne2e5_${suffix}@delivery.local:PassFive!99`,
      mode: "disable_old",
    },
  });
  assert.equal(replaceRes.status, 200);
  assert.equal(replaceRes.json.added, 2);

  const histRes = await req(`/api/admin/stock/history?product=${productId}`, { cookie: adminCookie });
  assert.equal(histRes.status, 200);
  assert.ok(histRes.json.rows.length >= 2);

  const histDel = await req("/api/admin/stock/history/delete", {
    cookie: adminCookie,
    body: { ids: [histRes.json.rows[0].id] },
  });
  assert.equal(histDel.status, 200);
  assert.equal(histDel.json.count, 1);

  const histAfter = await req(`/api/admin/stock/history?product=${productId}`, { cookie: adminCookie });
  assert.equal(histAfter.status, 200);
  assert.equal(histAfter.json.rows.length, histRes.json.rows.length - 1);

  // Verify bulk delete by amount + 20-per-page pagination metadata across admin lists
  const bulkDelAmt = await req("/api/admin/stock/bulk-delete-amount", {
    cookie: adminCookie,
    body: { productId, amount: 1, scope: "available", order: "oldest" },
  });
  assert.equal(bulkDelAmt.status, 200);
  assert.equal(bulkDelAmt.json.count, 1);

  for (const ep of [
    `/api/admin/stock?product=${productId}&page=1&pageSize=20`,
    "/api/admin/keys?page=1&pageSize=20",
    "/api/admin/customers?page=1&pageSize=20",
    "/api/admin/orders?page=1&pageSize=20",
    "/api/admin/replacements?page=1&pageSize=20",
  ]) {
    const pr = await req(ep, { cookie: adminCookie });
    assert.equal(pr.status, 200, `${ep} failed`);
    assert.equal(typeof pr.json.total, "number");
    assert.equal(pr.json.pageSize, 20);
  }
  const stPg = await req("/api/admin/stats?recentPage=1", { cookie: adminCookie });
  assert.equal(stPg.status, 200);
  assert.equal(typeof stPg.json.recentTotal, "number");
  assert.equal(stPg.json.recentPageSize, 20);

  const exportRes = await req(`/api/admin/stock/export?product=${productId}`, { cookie: adminCookie });
  assert.equal(exportRes.status, 200);
  assert.ok(exportRes.text.includes("ID,Product,Status"));

  // Cleanup temporary E2E records
  await pool.query(`DELETE FROM entitlement_transfers WHERE order_id = $1`, [orderId]);
  await pool.query(`DELETE FROM account_replacements WHERE order_id = $1`, [orderId]);
  await pool.query(`DELETE FROM redemptions WHERE order_id = $1`, [orderId]);
  await pool.query(`DELETE FROM orders WHERE id = $1`, [orderId]);
  await pool.query(`DELETE FROM redeem_keys WHERE product_id = $1`, [productId]);
  await pool.query(`DELETE FROM inventory WHERE product_id = $1`, [productId]);
  await pool.query(`DELETE FROM support_tickets WHERE id = $1`, [ticketId]);
  await pool.query(`DELETE FROM products WHERE id = $1`, [productId]);
  await pool.query(`DELETE FROM users WHERE username IN ($1, $2)`, [userA, userB]);
  await pool.query(`DELETE FROM notifications WHERE body LIKE $1 OR body LIKE $2`, [`%${suffix}%`, `%${suffix}%`]);
  await pool.end();

  console.log(`ALL E2E CHECKS PASSED (redeem latency: ${elapsedMs}ms)`);
}

main().catch((e) => {
  console.error("E2E FAILED:", e);
  process.exit(1);
});
