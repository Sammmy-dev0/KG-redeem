import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pool } from "../src/lib/db";

const TABLES = [
  "site_settings",
  "products",
  "inventory",
  "redeem_keys",
  "users",
  "orders",
  "redemptions",
  "account_replacements",
  "entitlement_transfers",
  "support_tickets",
  "support_messages",
  "notifications",
  "audit_logs",
];

async function main() {
  const backup: Record<string, unknown[]> = {};
  for (const table of TABLES) {
    const { rows } = await pool.query(`SELECT * FROM ${table}`);
    backup[table] = rows.map((row) => {
      const serialized: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row)) {
        serialized[k] = Buffer.isBuffer(v) ? v.toString("base64") : v;
      }
      return serialized;
    });
  }

  const dir = resolve(process.cwd(), "backups");
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = resolve(dir, `backup-${stamp}.json`);
  writeFileSync(file, JSON.stringify({ createdAt: new Date().toISOString(), tables: backup }, null, 2));
  console.log(`Backup written to ${file}`);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
