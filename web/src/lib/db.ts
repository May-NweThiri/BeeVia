import "server-only";
import * as schema from "acadehive-db/schema";
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

config({ path: "../.env" });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is missing.");
}

const globalForDb = globalThis as unknown as {
  acadehivePool?: Pool;
  acadehiveDb?: ReturnType<typeof drizzle<typeof schema>>;
};

export const pool = globalForDb.acadehivePool ?? new Pool({ connectionString });
export const db = globalForDb.acadehiveDb ?? drizzle(pool, { schema });

if (process.env.NODE_ENV !== "production") {
  globalForDb.acadehivePool = pool;
  globalForDb.acadehiveDb = db;
}
