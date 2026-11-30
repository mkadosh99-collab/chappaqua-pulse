import { setTimeout as delay } from "node:timers/promises";

export function isConnectionError(error: unknown): boolean {
  const e = error as { code?: string; message?: string; cause?: unknown } | null;
  if (!e) return false;
  return /^(08|57P0[123]$|ECONNRESET$|ECONNREFUSED$|EPIPE$|ETIMEDOUT$)/.test(e.code || "") ||
    /connection (?:terminated|closed)|terminating connection|connection timeout|timeout exceeded when trying to connect/i.test(e.message || "") ||
    Boolean(e.cause && isConnectionError(e.cause));
}

// Only use for reads or idempotent upserts / whole atomic replacement transactions.
export async function withDatabaseRetry<T>(operation: () => Promise<T>, wait = 500): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (attempt >= 2 || !isConnectionError(error)) throw error;
      console.warn(`Database connection dropped; reconnecting (retry ${attempt + 1}/2)`);
      await delay(wait * (attempt + 1));
    }
  }
}
