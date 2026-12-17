// Demo data. Run: npx tsx --env-file=.env scripts/seed.ts  (re-running adds more stock and keys)
import { pool } from "../lib/db";
import { encrypt, randomCode } from "../lib/crypto";

const products = [
  ["acme-antivirus", "Acme Antivirus Pro", "1-year license, 3 devices", "Software"],
  ["pixelforge-studio", "PixelForge Studio", "Lifetime photo editing license", "Software"],
  ["starfall-odyssey", "Starfall Odyssey", "PC game key", "Games"],
];

async function main() {
  for (const [slug, name, description, category] of products) {
    const { rows: [p] } = await pool.query(
      `INSERT INTO products (slug, name, description, category) VALUES ($1,$2,$3,$4)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [slug, name, description, category]);
    for (let i = 0; i < 5; i++)
      await pool.query(`INSERT INTO inventory (product_id, payload_enc, instructions) VALUES ($1,$2,$3)`,
        [p.id, encrypt([1, 2, 3, 4].map(() => randomCode(5)).join("-")), "Open the app, choose Activate License and paste this key."]);
    for (let i = 0; i < 3; i++) {
      const code = randomCode(16);
      await pool.query(`INSERT INTO redeem_keys (code, product_id) VALUES ($1,$2)`, [code, p.id]);
      console.log(name.padEnd(22), code.match(/.{4}/g)!.join("-"));
    }
  }
  await pool.end();
}
main();
