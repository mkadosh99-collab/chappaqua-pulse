// Run after npm run build, in the development workspace only.
// Exercises the deployed npm start command and authenticated HTTP pull.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import assert from "node:assert/strict";

const password = randomBytes(32).toString("hex");
const port = 5001;
const base = `http://127.0.0.1:${port}`;
const started = new Date();
const server = spawn("npm", ["run", "start"], {
  env: { ...process.env, PORT: String(port), ADMIN_PASSWORD: password },
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
});
// Test-only password exists only in this process and the isolated child.
server.stdout.on("data", chunk => {
  for (const line of chunk.toString().split("\n")) {
    if (!line.includes(" :: ") && line.trim()) console.log(line);
  }
});
server.stderr.on("data", chunk => process.stderr.write(chunk));
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error("Compiled server exited before ready");
    try { ready = (await fetch(base)).ok; } catch {}
    if (ready) break;
    await delay(250);
  }
  assert.ok(ready, "Compiled server must start");
  const response = await fetch(`${base}/api/refresh?force=true`, {
    method: "POST", headers: { "x-admin-password": password },
    signal: AbortSignal.timeout(300_000),
  });
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));
  assert.equal(result.result.skipped, false, "Full pull must actually run");
  const { rows } = await pool.query(`
    SELECT id, status, last_success,
      CASE WHEN jsonb_typeof(payload)='array' THEN jsonb_array_length(payload)
      ELSE jsonb_array_length(payload->'journeys') END AS count
    FROM source_snapshots WHERE id NOT LIKE '\\_%' ORDER BY id`);
  const expected = ["library", "town-calendar", "recreation", "pac-town", "pac", "town-news", "inside-press", "mta"];
  for (const id of expected) {
    const row = rows.find(row => row.id === id);
    assert.ok(row && row.status === "ok" && row.count > 0, `${id}: nonzero saved results required`);
    assert.ok(new Date(row.last_success) >= started, `${id}: must be newly saved, not stale cache`);
    assert.equal(result.result.sources.find(source => source.id === id)?.count, row.count);
  }
  const trains = await (await fetch(`${base}/api/trains`)).json();
  assert.ok(trains.departures.length > 0, "Saved MTA timetable must yield departures");
  assert.ok((await fetch(base)).ok, "Server must respond after collection");
  assert.equal(server.exitCode, null, "Server must stay up");
  console.log(JSON.stringify({ compiledBuildPullPassed: true, started, finished: new Date(), savedSources: rows, events: result.result.events, departures: trains.departures.length, serverStayedUp: true }, null, 2));
} finally {
  await pool.end();
  try { process.kill(-server.pid, "SIGTERM"); } catch {}
}
