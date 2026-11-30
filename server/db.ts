import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@shared/schema";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set. Did you forget to provision a database?");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 10_000,
  idleTimeoutMillis: 30_000,
  keepAlive: true,
});
// pg removes broken idle clients and creates replacements on the next checkout.
// Without these listeners, pg's EventEmitter error terminates the Node process.
pool.on("error", (error) => console.warn("Database idle connection dropped:", error.message));
pool.on("connect", client => {
  client.on("error", error => console.warn("Database connection dropped:", error.message));
});
export const db = drizzle(pool, { schema });
