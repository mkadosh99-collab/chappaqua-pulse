import { refreshCommunity } from "../server/community-data";
import { pool } from "../server/db";

try {
  console.log(JSON.stringify(await refreshCommunity(process.argv.includes("--force")), null, 2));
} catch (error) {
  console.error("Collection failed", error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
