import { Pool } from "pg";
import { attachDatabasePool } from "@vercel/functions";

const globalForPg = globalThis as unknown as { pgPool?: Pool };

export const pool =
  globalForPg.pgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL_POOLED ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
  });

attachDatabasePool(pool);

globalForPg.pgPool = pool;
