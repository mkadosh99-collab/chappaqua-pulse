import { load } from "cheerio";
import { createHash } from "node:crypto";
import { fromZonedTime } from "date-fns-tz";
import type { InsertEvent } from "@shared/schema";
import { fetchSource } from "./source-fetch";

export const NY = "America/New_York";
export const stableId = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 32);
export const plainText = (html: string) => {
  // Some JSON-LD descriptions encode HTML twice; decode before stripping.
  const decoded = load(html).text();
  return load(decoded).text().replace(/\\n/g, " ").replace(/\s+/g, " ").trim();
};
export function safeUrl(value: string, base: string): string | null {
  try {
    const url = new URL(value, base);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}
export async function fetchText(url: string): Promise<string> {
  return Buffer.from(await fetchSource(url)).toString("utf8");
}

export type NewsItem = { id: string; title: string; url: string; section: "town" | "local"; publishedAt: string | null; sourceId: string };
export function parseNewsFeed(xml: string, url: string, sourceId: string, section: "town" | "local"): NewsItem[] {
  const $ = load(xml, { xmlMode: true });
  if (!$("rss, feed").length) throw new Error("Source did not return a readable RSS/Atom feed");
  const items: NewsItem[] = [];
  $("item, entry").each((_, element) => {
    const el = $(element);
    const title = plainText(el.find("title").first().text());
    const link = safeUrl(el.find("link").first().attr("href") || el.find("link").first().text(), url);
    // Do not present unrelated regional stories as Chappaqua news.
    if (section === "local" && !/\b(chappaqua|millwood|new castle)\b/i.test(el.text())) return;
    const date = new Date(el.find("pubDate, published, updated").first().text());
    if (title && link) items.push({ id: stableId(link), title, url: link, section, sourceId, publishedAt: isNaN(+date) ? null : date.toISOString() });
  });
  return Array.from(new Map(items.map(i => [i.url, i])).values()).slice(0, 20);
}

export function eventDate(value: string): Date | null {
  if (!/^\d{4}-\d\d-\d\d/.test(value)) return null;
  const d = /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? new Date(value) : fromZonedTime(value, NY);
  return isNaN(+d) ? null : d;
}

export function parsePacEvents(html: string, base: string): InsertEvent[] {
  const $ = load(html);
  const events: InsertEvent[] = [];
  function add(title: string, start: string, url: string, location: string, description = "") {
    const date = eventDate(start);
    const sourceUrl = safeUrl(url, base);
    if (!title || !date || !sourceUrl) return;
    events.push({ title: plainText(title), date, category: "performing-arts", source: "Chappaqua Performing Arts Center", sourceUrl, location: location || "Chappaqua Performing Arts Center", description: plainText(description).slice(0, 500) || null, time: start.includes("T") ? new Intl.DateTimeFormat("en-US", {timeZone: NY, hour: "numeric", minute: "2-digit"}).format(date) : null });
  }
  $("[itemtype='http://schema.org/Event'], [itemtype='https://schema.org/Event']").each((_, e) => {
    const el = $(e);
    const start = el.find("[itemprop=startDate]").first();
    const href = el.find("[itemprop=url]").attr("href") || el.find("a[href]").first().attr("href") || base;
    add(el.find("[itemprop=name]").first().text(), start.attr("content") || start.attr("datetime") || start.text(), href, el.find("[itemprop=location]").text());
  });
  function walk(obj: any) {
    if (!obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) { obj.forEach(walk); return; }
    if ([obj["@type"]].flat().some(t => typeof t === "string" && /Event$/.test(t))) {
      add(obj.name || "", obj.startDate || "", obj.url || base, typeof obj.location === "string" ? obj.location : obj.location?.name || "", obj.description || "");
    }
    Object.values(obj).filter(v => v && typeof v === "object").forEach(walk);
  }
  $("script[type='application/ld+json']").each((_, el) => { try { walk(JSON.parse($(el).text())); } catch { /* malformed JSON is not an event */ } });
  return dedupeEvents(events);
}

export function dedupeEvents(items: InsertEvent[]): InsertEvent[] {
  const seen = new Map<string, Set<string>>();
  return [...items].sort((a, b) => Number(Boolean(b.time)) - Number(Boolean(a.time))).filter(e => {
    const title = e.title.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: NY, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(e.date));
    const match = e.time?.match(/(\d{1,2})(?::(\d\d))?\s*([ap])\.?m/i);
    const time = match ? `${(+match[1] % 12) + (match[3].toLowerCase() === "p" ? 12 : 0)}:${match[2] || "00"}` : e.time?.replace(/\s/g, "").toLowerCase() || "";
    const key = `${title}|${date}`;
    const times = seen.get(key) || new Set<string>();
    // Ignore an untimed duplicate, but preserve separate matinee/evening shows.
    if (times.has(time) || (times.size && !time) || times.has("")) return false;
    times.add(time);
    seen.set(key, times);
    return true;
  });
}
