import { Pool } from "pg";
import { attachDatabasePool } from "@vercel/functions";

const globalForPg = globalThis as unknown as { pgPool?: Pool };

export const pool =
  globalForPg.pgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL_POOLED ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL,
    max: 20,
  });

attachDatabasePool(pool);

if (process.env.NODE_ENV !== "production") {
  globalForPg.pgPool = pool;
}
