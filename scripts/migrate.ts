import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";

async function ensureDatabase(dbUrl: string) {
  const url = new URL(dbUrl);
  if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") return;
  const targetDb = url.pathname.replace(/^\//, "");
  if (!targetDb) return;

  const adminUrl = new URL(dbUrl);
  adminUrl.pathname = "/postgres";

  const client = new Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    const res = await client.query(`SELECT 1 FROM pg_database WHERE datname = $1`, [targetDb]);
    if (res.rowCount === 0) {
      if (!/^[a-zA-Z0-9_]+$/.test(targetDb)) {
        throw new Error(`Unsafe database name: ${targetDb}`);
      }
      await client.query(`CREATE DATABASE "${targetDb}"`);
      console.log(`Created database ${targetDb}`);
    }
  } finally {
    await client.end();
  }
}

async function main() {
  const dbUrl = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!dbUrl) throw new Error("DATABASE_URL is not set");

  await ensureDatabase(dbUrl);

  const sql = readFileSync(resolve(process.cwd(), "schema.sql"), "utf8");
  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    await client.query(sql);
    console.log("Schema migration complete.");
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
