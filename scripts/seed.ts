import argon2 from "argon2";
import { pool } from "../src/lib/db";
import { encrypt, formatRecoveryCode, hmac, newRecoveryCode, randomCode, serializePayload } from "../src/lib/crypto";
import { ensureSystemPages } from "../src/lib/editor";
import { getSiteSettings } from "../src/lib/settings";

const DEMO_PRODUCTS = [
  {
    slug: "netflix-4k-1m",
    name: "Netflix Premium 4K (1 Month)",
    description: "Ultra HD 4K streaming access on authorized private profile.",
    category: "Netflix",
    price_cents: 1499,
    transferable: true,
    transfer_rules: "Eligible for one-time transfer to another registered account.",
    kind: "account",
    instructions: "Sign in at netflix.com using the credentials above. Do not change the account password or billing settings.",
    notices: "Valid for 30 days from activation. Use the assigned profile only.",
  },
  {
    slug: "prime-video-3m",
    name: "Amazon Prime Video (3 Months)",
    description: "Full HD & 4K Originals streaming entitlement for 90 days.",
    category: "Amazon Prime Video",
    price_cents: 1999,
    transferable: true,
    transfer_rules: "Transferable to active registered accounts.",
    kind: "account",
    instructions: "Log in on primevideo.com with the provided email and password.",
    notices: "Keep login details private. Contact support if verification is requested.",
  },
  {
    slug: "disney-plus-1m",
    name: "Disney+ Bundle (1 Month)",
    description: "Stream Disney, Pixar, Marvel, Star Wars, and National Geographic.",
    category: "Disney+",
    price_cents: 1199,
    transferable: false,
    transfer_rules: "Non-transferable single-customer entitlement.",
    kind: "account",
    instructions: "Open Disney+ and sign in with the delivered email and password.",
    notices: "Profile PIN is disabled by default.",
  },
  {
    slug: "paramount-plus-1m",
    name: "Paramount+ Essential (1 Month)",
    description: "Live sports, originals, and blockbuster movies on demand.",
    category: "Paramount+",
    price_cents: 799,
    transferable: false,
    transfer_rules: "Non-transferable.",
    kind: "account",
    instructions: "Visit paramountplus.com/account and enter the credentials.",
    notices: "Supports up to 2 concurrent streams.",
  },
  {
    slug: "spotify-individual-3m",
    name: "Spotify Premium Individual (3 Months)",
    description: "Ad-free music, offline downloads, and unlimited skips.",
    category: "Spotify",
    price_cents: 2499,
    transferable: true,
    transfer_rules: "Transferable between verified platform accounts.",
    kind: "account",
    instructions: "Log into Spotify with the delivered account credentials or redeem the activation link.",
    notices: "Do not modify recovery email.",
  },
  {
    slug: "acme-antivirus-pro",
    name: "Acme Antivirus Pro (1 Year)",
    description: "Multi-device endpoint security and real-time threat protection.",
    category: "Other digital products",
    price_cents: 2999,
    transferable: true,
    transfer_rules: "Transferable license seat.",
    kind: "license",
    instructions: "Open Acme Antivirus -> Activate License -> Paste the license key.",
    notices: "Covers up to 3 devices for 12 months.",
  },
];

async function main() {
  await pool.query(`UPDATE site_settings SET site_name = 'Kami Games Keys' WHERE id = 1 AND site_name = 'KeyVault'`);
  await pool.query(`UPDATE admin_users SET email = 'admin@kamigames.local' WHERE email = 'admin@keyvault.local'`);
  await pool.query(`UPDATE admin_users SET email = 'support@kamigames.local' WHERE email = 'support@keyvault.local'`);
  await pool.query(`UPDATE users SET email = 'demo@kamigames.local' WHERE email = 'demo@keyvault.local'`);

  // 1. Seed Admins
  const adminPass = await argon2.hash("789789789", { type: argon2.argon2id });
  const supportPass = await argon2.hash("SupportVault!2026", { type: argon2.argon2id });

  await pool.query(
    `INSERT INTO admin_users (email, password_hash, role, active) VALUES ($1, $2, 'owner', true)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, active = true`,
    ["support.kamigames@gmail.com", adminPass]
  );
  await pool.query(
    `INSERT INTO admin_users (email, password_hash, role, active) VALUES ($1, $2, 'support', false) ON CONFLICT (email) DO NOTHING`,
    ["support@kamigames.local", supportPass]
  );

  // 2. Seed Demo Customer
  const existingDemo = await pool.query(`SELECT id FROM users WHERE username = 'demo_user'`);
  let demoRecovery: string | null = null;
  if (existingDemo.rowCount === 0) {
    demoRecovery = newRecoveryCode();
    const demoPass = await argon2.hash("DemoCustomer!2026", { type: argon2.argon2id });
    await pool.query(
      `INSERT INTO users (username, email, password_hash, recovery_code_hash) VALUES ($1, $2, $3, $4)`,
      ["demo_user", "demo@kamigames.local", demoPass, hmac(demoRecovery)]
    );
  }

  // 3. Seed Products, Encrypted Stock, and Redeem Keys
  const sampleKeys: Array<{ product: string; code: string }> = [];

  for (const p of DEMO_PRODUCTS) {
    const {
      rows: [prod],
    } = await pool.query(
      `INSERT INTO products (slug, name, description, category, price_cents, transferable, transfer_rules)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [p.slug, p.name, p.description, p.category, p.price_cents, p.transferable, p.transfer_rules]
    );

    const invCount = await pool.query(
      `SELECT count(*)::int AS n FROM inventory WHERE product_id = $1 AND status = 'available'`,
      [prod.id]
    );
    if (invCount.rows[0].n === 0) {
      for (let i = 1; i <= 6; i++) {
        const payload =
          p.kind === "license"
            ? serializePayload({
                accessKey: [1, 2, 3, 4].map(() => randomCode(5)).join("-"),
                notes: "3-device annual seat",
              })
            : serializePayload({
                email: `${p.slug.split("-")[0]}.${i}.${randomCode(4).toLowerCase()}@delivery.kamigames.local`,
                password: `KV#${randomCode(10)}!`,
                notes: `Authorized slot #${i}`,
              });

        await pool.query(
          `INSERT INTO inventory (product_id, payload_enc, instructions, notices)
           VALUES ($1, $2, $3, $4)`,
          [prod.id, encrypt(payload), p.instructions, p.notices]
        );
      }
    }

    const keyCount = await pool.query(
      `SELECT count(*)::int AS n FROM redeem_keys WHERE product_id = $1 AND status = 'active' AND redeemed_count = 0`,
      [prod.id]
    );
    if (keyCount.rows[0].n === 0) {
      for (let i = 0; i < 4; i++) {
        const code = randomCode(16);
        await pool.query(`INSERT INTO redeem_keys (code, product_id) VALUES ($1, $2) ON CONFLICT (code) DO NOTHING`, [
          code,
          prod.id,
        ]);
        sampleKeys.push({
          product: p.name,
          code: code.match(/.{1,4}/g)!.join("-"),
        });
      }
    }
  }

  const siteSettings = await getSiteSettings();
  await ensureSystemPages(siteSettings);

  console.log("=== Seed Summary ===");
  console.log("Admin (owner): admin@kamigames.local / 789789789");
  console.log("Admin (support): support@kamigames.local / SupportVault!2026");
  console.log("Demo customer: demo_user (demo@kamigames.local) / DemoCustomer!2026");
  if (demoRecovery) {
    console.log("Demo recovery code:", formatRecoveryCode(demoRecovery));
  }
  if (sampleKeys.length > 0) {
    console.log("Sample active 16-char redeem keys:");
    for (const k of sampleKeys) {
      console.log(`  ${k.product.padEnd(36)} ${k.code}`);
    }
  }
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
