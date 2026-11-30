import fetch from "node-fetch";
import { Agent } from "node:https";
import { Agent as HttpAgent } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

// One transport for all collectors. IPv4 avoids depending on outbound IPv6
// routing in the published container; requests are bounded including the body.
const agent = new Agent({ keepAlive: true, family: 4, maxSockets: 2 });
const httpAgent = new HttpAgent({ keepAlive: true, family: 4, maxSockets: 2 });
export async function fetchSource(
  url: string,
  { timeout = 60_000, maxBytes = 8_000_000, attempts = 2 } = {},
): Promise<Uint8Array> {
  for (let attempt = 1; ; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const started = Date.now();
    try {
      const response = await fetch(url, {
        agent: parsed => parsed.protocol === "https:" ? agent : httpAgent, signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; ChappaquaPulse/1.0; community calendar)",
          Accept: "text/html,application/rss+xml,application/xml,application/zip,*/*",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
      if (!response.ok) {
        controller.abort();
        throw new Error(`HTTP ${response.status}`);
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of response.body!) {
        const bytes = Buffer.from(chunk);
        size += bytes.length;
        if (size > maxBytes) {
          controller.abort();
          throw new Error("Source response exceeded size limit");
        }
        chunks.push(bytes);
      }
      console.info(`[source-fetch] ${new URL(url).hostname} attempt=${attempt} bytes=${size} ms=${Date.now()-started}`);
      return Buffer.concat(chunks);
    } catch (error) {
      const e = error as Error & { code?: string };
      console.warn(`[source-fetch] ${new URL(url).hostname} attempt=${attempt} ms=${Date.now()-started} ${e.code || e.name}: ${e.message}`);
      if (attempt >= attempts) throw error;
    } finally {
      clearTimeout(timer);
    }
    await delay(1500);
  }
}
