// Vercel entry point for Chappaqua Daily.
//
// Same pages and the same source readers as the Replit server (server/*.ts).
// The differences are deliberate and limited:
//   * no hand-typed event list: every event is read live from its source
//   * only today's and future events are returned
//   * the New Castle Historical Society is an added event source
//   * no database: the collected snapshot is held by Vercel's CDN cache
//
// Build with `npm run build:vercel-api`, which bundles this file to api/index.js.
import express, { type Request, type Response } from "express";
import { load } from "cheerio";
import { startOfWeek, endOfWeek, parseISO } from "date-fns";
import { fromZonedTime } from "date-fns-tz";
import type { InsertEvent, InsertRestaurant, InsertSpecial, DirectoryBusiness } from "@shared/schema";
import retailersData from "@shared/retailers.json";
import { scrapeLibraryEvents, scrapeRecreationEvents, scrapeTownCalendar } from "../server/scraper";
import { dedupeEvents, fetchText, parseNewsFeed, parsePacEvents, plainText, safeUrl, stableId, NY, type NewsItem } from "../server/source-parsers";
import { collectRotaryEvents, ROTARY_URL } from "../server/rotary-source";
import { collectTrains, nextTrains, type Timetable } from "../server/transit";
import { isPublicCommunityEvent } from "../server/event-visibility";
import { getChappaquaRestaurants, getRestaurantSpecials } from "../server/restaurant-data";

export const SCHEDULE = "Read live from each source and refreshed about every 3 hours";
const SNAPSHOT_TTL = 3 * 3600; // seconds the CDN serves a snapshot before re-collecting
const MEMORY_TTL = 15 * 60_000;

type Kind = "events" | "town" | "local" | "transit";
type Source = { id: string; name: string; url: string; kind: Kind; collect: () => Promise<unknown> };
type SourceStatus = { id: string; name: string; url: string; kind: Kind; status: "ok" | "unavailable"; message: string | null; lastAttempt: string | null; lastSuccess: string | null; count: number };
type PublicEvent = { id: string; title: string; description: string | null; date: string; endDate: string | null; time: string | null; location: string | null; category: string; source: string; sourceUrl: string | null; imageUrl: string | null };
type Snapshot = { collectedAt: string; sources: SourceStatus[]; events: PublicEvent[]; news: NewsItem[] };

const townRss = "https://www.mynewcastleny.gov/RSSFeed.aspx?ModID=1&CID=All-newsflash.xml";
const insideRss = "https://www.theinsidepress.com/category/happenings/feed/";
const NCHS_URL = "https://newcastlehs.org/exhibits-events/";
const MTA_URL = "https://www.mta.info/schedules/metro-north-railroad";

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: NY, year: "numeric", month: "2-digit", day: "2-digit" });
const nyDay = (value: Date | string) => dayFormat.format(new Date(value));

// ── New Castle Historical Society ──────────────────────────────────────────
const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const NCHS_DATE = /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:\s*[-–]\s*(?:(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+)?(\d{1,2}))?,?\s*(\d{4})/;
const NCHS_TIME = /\b(\d{1,2})(?::(\d\d))?\s*([ap])\.?m\.?/i;
const pad = (n: number) => String(n).padStart(2, "0");

export function parseHistoricalSociety(html: string, now = new Date()): InsertEvent[] {
  const $ = load(html);
  const seen = new Set<string>();
  const out: InsertEvent[] = [];
  const today = nyDay(now);
  $("a[href*='/event/']").each((_, a) => {
    const $a = $(a);
    const href = safeUrl($a.attr("href") || "", NCHS_URL);
    if (!href || seen.has(href)) return;
    let $c = $a.closest(".content");
    if (!$c.length) $c = $a.parent().parent();
    const text = $c.text().replace(/\s+/g, " ").trim();
    const m = text.match(NCHS_DATE);
    if (!m) return;
    const heading = plainText($c.find("h1, h2, h3, h4").first().text());
    const linkText = plainText($a.text());
    const title = heading || (/^(read|learn|more|details|register|view)\b/i.test(linkText) ? "" : linkText);
    if (!title) return;
    seen.add(href);
    const year = m[5];
    const start = `${year}-${pad(MON[m[1].toLowerCase()])}-${pad(+m[2])}`;
    const end = m[4] ? `${year}-${pad(MON[(m[3] || m[1]).toLowerCase()])}-${pad(+m[4])}` : start;
    if (end < today) return; // past events are never listed
    const t = text.match(NCHS_TIME);
    const hour = t ? (+t[1] % 12) + (t[3].toLowerCase() === "p" ? 12 : 0) : 0;
    const date = fromZonedTime(`${start}T${pad(hour)}:${t?.[2] || "00"}:00`, NY);
    out.push({
      title: title.slice(0, 200),
      date,
      endDate: end !== start ? fromZonedTime(`${end}T23:59:00`, NY) : null,
      time: t ? `${+t[1]}:${t[2] || "00"} ${t[3].toUpperCase()}M` : null,
      location: "New Castle Historical Society, 100 King Street",
      category: "community",
      source: "New Castle Historical Society",
      sourceUrl: href,
      description: null,
    });
  });
  return out;
}
async function collectHistoricalSociety() {
  const items = parseHistoricalSociety(await fetchText(NCHS_URL));
  if (!items.length) throw new Error("No upcoming dated Historical Society events are currently published. Visit newcastlehs.org for exhibits and programs.");
  return items;
}

// ── Sources: identical to the Replit list, plus the Historical Society ─────
export const sources: Source[] = [
  { id: "rotary", name: "Rotary Club of Chappaqua", url: ROTARY_URL, kind: "events", collect: collectRotaryEvents },
  { id: "library", name: "Chappaqua Library", url: "https://www.chappaqualibrary.org/events/upcoming", kind: "events", collect: scrapeLibraryEvents },
  { id: "town-calendar", name: "Town of New Castle calendar", url: "https://www.mynewcastleny.gov/calendar.aspx", kind: "events", collect: scrapeTownCalendar },
  { id: "recreation", name: "New Castle Recreation & Parks", url: "https://www.mynewcastleny.gov/158/Recreation-Parks", kind: "events", collect: scrapeRecreationEvents },
  { id: "pac-town", name: "Chapp PAC — Town calendar", url: "https://www.mynewcastleny.gov/calendar.aspx?CID=24", kind: "events", collect: async () => {
    const now = new Date();
    const pages: InsertEvent[][] = [];
    for (let i = 0; i < 3; i++) {
      const month = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const url = `https://www.mynewcastleny.gov/calendar.aspx?CID=24&month=${month.getMonth() + 1}&year=${month.getFullYear()}&view=month`;
      pages.push(parsePacEvents(await fetchText(url), url));
    }
    return dedupeEvents(pages.flat());
  } },
  { id: "pac", name: "Chappaqua Performing Arts Center", url: "https://chappaquapac.org/upcoming-events/", kind: "events", collect: async () => parsePacEvents(await fetchText("https://chappaquapac.org/upcoming-events/"), "https://chappaquapac.org/upcoming-events/") },
  { id: "historical-society", name: "New Castle Historical Society", url: NCHS_URL, kind: "events", collect: collectHistoricalSociety },
  { id: "town-news", name: "Town of New Castle news", url: "https://www.mynewcastleny.gov/CivicAlerts.aspx", kind: "town", collect: async () => parseNewsFeed(await fetchText(townRss), townRss, "town-news", "town") },
  { id: "inside-press", name: "Inside Press — Chappaqua happenings", url: "https://www.theinsidepress.com/category/happenings/", kind: "local", collect: async () => parseNewsFeed(await fetchText(insideRss), insideRss, "inside-press", "local") },
];
const mtaSource = { id: "mta", name: "MTA Metro-North schedules", url: MTA_URL, kind: "transit" as const };

function isUpcoming(e: { date: Date | string; endDate?: Date | string | null }, now = new Date()) {
  return nyDay(e.endDate || e.date) >= nyDay(now);
}

export async function collectSnapshot(): Promise<Snapshot> {
  const now = new Date();
  const stamp = now.toISOString();
  const results = await Promise.all(sources.map(async source => {
    try {
      const payload = await source.collect();
      if (Array.isArray(payload) && !payload.length) throw new Error("No readable matching items returned; please check the source directly");
      return { source, payload: payload as unknown[], error: null as string | null };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Source could not be read";
      console.warn(`${source.id}: ${message}`);
      return { source, payload: [] as unknown[], error: message };
    }
  }));
  const eventData = results.filter(r => r.source.kind === "events").flatMap(r => r.payload as InsertEvent[]);
  const events: PublicEvent[] = dedupeEvents(eventData)
    .filter(isPublicCommunityEvent)
    .filter(e => e.category !== "schools")
    .filter(e => isUpcoming(e, now))
    .map(e => ({
      id: stableId(`${e.title}|${new Date(e.date).toISOString()}|${e.time || ""}`),
      title: e.title,
      description: e.description ?? null,
      date: new Date(e.date).toISOString(),
      endDate: e.endDate ? new Date(e.endDate).toISOString() : null,
      time: e.time ?? null,
      location: e.location ?? null,
      category: e.category as string,
      source: e.source,
      sourceUrl: e.sourceUrl ?? null,
      imageUrl: e.imageUrl ?? null,
    }));
  const news = results.filter(r => ["town", "local"].includes(r.source.kind)).flatMap(r => r.payload as NewsItem[])
    .sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""));
  return {
    collectedAt: stamp,
    events,
    news,
    sources: results.map(r => ({
      id: r.source.id, name: r.source.name, url: r.source.url, kind: r.source.kind,
      status: r.error ? "unavailable" : "ok", message: r.error, lastAttempt: stamp, lastSuccess: r.error ? null : stamp, count: r.payload.length,
    })),
  };
}

// ── Shared cache: instance memory first, then Vercel's CDN, then a live pull ─
function selfOrigin(req: Request) {
  const host = (req.headers["x-forwarded-host"] as string) || req.headers.host || process.env.VERCEL_URL;
  return host ? `https://${host}` : null;
}
function cached<T>(path: string, ttl: number, valid: (data: T) => boolean, collect: () => Promise<T>) {
  let memory: { at: number; data: T } | null = null;
  let running: Promise<T> | null = null;
  const direct = () => {
    running ||= collect().then(data => { if (valid(data)) memory = { at: Date.now(), data }; return data; }).finally(() => { running = null; });
    return running;
  };
  const get = async (req: Request): Promise<T> => {
    if (memory && Date.now() - memory.at < ttl) return memory.data;
    const origin = selfOrigin(req);
    if (origin) {
      try {
        const response = await fetch(origin + path, { signal: AbortSignal.timeout(100_000) });
        if (response.ok && /json/.test(response.headers.get("content-type") || "")) {
          const data = await response.json() as T;
          if (valid(data)) { memory = { at: Date.now(), data }; return data; }
        }
      } catch { /* protected preview or cold CDN: fall through to a live pull */ }
    }
    try { return await direct(); }
    catch (error) { if (memory) return memory.data; throw error; }
  };
  return { get, direct };
}
const snapshotCache = cached<Snapshot>("/api/snapshot", MEMORY_TTL, s => Array.isArray(s?.events) && s.events.length > 0, collectSnapshot);
type StoredTimetable = { collectedAt: string; timetable: Timetable };
const timetableCache = cached<StoredTimetable>("/api/timetable", 12 * 3600_000, t => Array.isArray(t?.timetable?.journeys) && t.timetable.journeys.length > 0,
  async () => ({ collectedAt: new Date().toISOString(), timetable: await collectTrains() }));

// ── Dining: the same authored restaurant and specials data as Replit ───────
function restaurantsWithSpecials() {
  const restaurants = getChappaquaRestaurants().map((r: InsertRestaurant) => ({
    id: stableId(`restaurant|${r.name}`), name: r.name, cuisine: r.cuisine, description: r.description ?? null, address: r.address ?? null,
    phone: r.phone ?? null, website: r.website ?? null, priceRange: r.priceRange ?? null, hours: r.hours ?? null, imageUrl: r.imageUrl ?? null,
  }));
  const ids = new Map(restaurants.map(r => [r.name, r.id]));
  const specials = getRestaurantSpecials(ids).map((s: InsertSpecial, index) => ({
    id: stableId(`special|${s.restaurantId}|${s.title}|${index}`), restaurantId: s.restaurantId, title: s.title, description: s.description ?? null,
    type: s.type, price: s.price ?? null, validFrom: s.validFrom ?? null, validTo: s.validTo ?? null, daysAvailable: s.daysAvailable ?? null, isActive: s.isActive ?? true,
  }));
  return { restaurants, specials };
}

const NOT_ON_VERCEL = "This feature needs the site database, which is not connected on this copy yet.";

export const app = express();
app.disable("x-powered-by");
const shortCache = (res: Response, seconds: number) => res.setHeader("Cache-Control", `public, s-maxage=${seconds}, stale-while-revalidate=${seconds * 12}`);

app.get("/api/snapshot", async (_req, res) => {
  try {
    const snapshot = await snapshotCache.direct();
    if (!snapshot.events.length) { res.setHeader("Cache-Control", "no-store"); return res.status(503).json({ error: "No source could be read" }); }
    const allOk = snapshot.sources.filter(s => s.kind === "events" && !["rotary", "historical-society"].includes(s.id)).every(s => s.status === "ok");
    // A partial pull is retried sooner; the previous good copy stays on the CDN meanwhile.
    res.setHeader("Cache-Control", `public, s-maxage=${allOk ? SNAPSHOT_TTL : 900}, stale-while-revalidate=604800`);
    res.json(snapshot);
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    res.status(503).json({ error: "Collection failed", message: error instanceof Error ? error.message : "Unknown error" });
  }
});
app.get("/api/timetable", async (_req, res) => {
  try {
    const stored = await timetableCache.direct();
    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=1209600");
    res.json(stored);
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    res.status(503).json({ error: "Timetable unavailable", message: error instanceof Error ? error.message : "Unknown error" });
  }
});

app.get("/api/events", async (req, res) => {
  try {
    const weekStartParam = req.query.weekStart as string | undefined;
    const fromParam = req.query.from as string | undefined;
    const toParam = req.query.to as string | undefined;
    let weekStart: Date;
    let weekEnd: Date;
    const from = fromParam && toParam ? parseISO(fromParam) : null;
    const to = fromParam && toParam ? parseISO(toParam) : null;
    if (from && to && !isNaN(from.getTime()) && !isNaN(to.getTime())) {
      weekStart = from <= to ? from : to;
      weekEnd = from <= to ? to : from;
    } else {
      const parsed = weekStartParam && !(fromParam && toParam) ? parseISO(weekStartParam) : null;
      weekStart = parsed && !isNaN(parsed.getTime()) ? parsed : startOfWeek(new Date(), { weekStartsOn: 0 });
      weekEnd = endOfWeek(weekStart, { weekStartsOn: 0 });
    }
    const snapshot = await snapshotCache.get(req);
    const now = new Date();
    const events = snapshot.events.filter(e => {
      const date = new Date(e.date);
      return date >= weekStart && date <= weekEnd && isUpcoming(e, now);
    });
    shortCache(res, 300);
    res.json({ events, lastUpdated: snapshot.collectedAt, weekStart: weekStart.toISOString(), weekEnd: weekEnd.toISOString() });
  } catch (error) {
    console.error("Error fetching events:", error);
    res.status(500).json({ error: "Failed to fetch events", message: error instanceof Error ? error.message : "Unknown error" });
  }
});

app.get("/api/community", async (req, res) => {
  try {
    const snapshot = await snapshotCache.get(req);
    let mta: SourceStatus = { ...mtaSource, status: "unavailable", message: "Not collected yet", lastAttempt: null, lastSuccess: null, count: 0 };
    try {
      const stored = await timetableCache.get(req);
      mta = { ...mtaSource, status: "ok", message: null, lastAttempt: stored.collectedAt, lastSuccess: stored.collectedAt, count: stored.timetable.journeys.length };
    } catch (error) {
      mta.message = error instanceof Error ? error.message : "Source could not be read";
    }
    shortCache(res, 300);
    res.json({ schedule: SCHEDULE, news: snapshot.news, sources: [...snapshot.sources, mta] });
  } catch {
    res.status(503).json({ error: "Community updates are temporarily unavailable" });
  }
});

app.get("/api/trains", async (req, res) => {
  const label = "Scheduled • not real-time";
  try {
    const stored = await timetableCache.get(req);
    const departures = nextTrains(stored.timetable);
    shortCache(res, 60);
    res.json({
      label, status: departures.length ? "ok" : "unavailable",
      message: departures.length ? "MTA published timetable. Delays and cancellations are not included." : "No valid scheduled trains available for the next 48 hours. Please check MTA.",
      sourceUrl: MTA_URL, updatedAt: stored.collectedAt, departures,
    });
  } catch {
    res.status(503).json({ error: "Train schedules are temporarily unavailable" });
  }
});

app.get("/api/restaurants", (_req, res) => {
  const { restaurants, specials } = restaurantsWithSpecials();
  shortCache(res, 300);
  res.json({ restaurants: restaurants.map(r => ({ ...r, specials: specials.filter(s => s.restaurantId === r.id) })), lastUpdated: new Date().toISOString() });
});
app.get("/api/specials", (req, res) => {
  const { restaurants, specials } = restaurantsWithSpecials();
  const type = req.query.type as string | undefined;
  const names = new Map(restaurants.map(r => [r.id, r.name]));
  shortCache(res, 300);
  res.json({
    specials: specials.filter(s => type ? s.type === type : s.isActive).map(s => ({ ...s, restaurantName: names.get(s.restaurantId) || "Unknown" })),
    lastUpdated: new Date().toISOString(),
  });
});

app.get("/api/businesses", (_req, res) => {
  shortCache(res, 300);
  res.json({ businesses: retailersData as DirectoryBusiness[] });
});
app.get("/api/health", (_req, res) => res.json({ status: "ok", initialized: true, lastUpdated: null }));

// Business submissions and the admin review page are stored in the Replit
// database. They stay switched off here until a database is connected.
app.post("/api/business-submissions", (_req, res) => res.status(503).json({ error: "Failed to submit business", message: NOT_ON_VERCEL }));
app.post("/api/admin/login", (_req, res) => res.status(503).json({ error: "Admin access is not configured yet." }));
app.all("/api/admin/*", (_req, res) => res.status(503).json({ error: "Admin access is not configured yet." }));
app.post("/api/refresh", (_req, res) => res.status(503).json({ error: "Admin access is not configured yet." }));
app.all("/api/*", (_req, res) => res.status(404).json({ error: "Not found" }));

export default app;
