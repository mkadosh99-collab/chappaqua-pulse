import { eq } from "drizzle-orm";
import { db, pool } from "./db";
import { events, sourceSnapshots, type InsertEvent, type EventCategory } from "@shared/schema";
import { getRealCurrentEvents, scrapeLibraryEvents, scrapeRecreationEvents, scrapeTownCalendar } from "./scraper";
import { dedupeEvents, fetchText, parseNewsFeed, parsePacEvents, stableId, type NewsItem } from "./source-parsers";
import { collectTrains, GTFS_URL, nextTrains, type Timetable } from "./transit";
import { latestScheduleSlot, SCHEDULE } from "./refresh-schedule";
import { isConnectionError, withDatabaseRetry } from "./database-retry";
import { isPublicCommunityEvent } from "./event-visibility";
import { collectRotaryEvents, ROTARY_URL } from "./rotary-source";

type Source = { id: string; name: string; url: string; kind: "events" | "town" | "local" | "transit"; collect: () => Promise<unknown> };
const townRss = "https://www.mynewcastleny.gov/RSSFeed.aspx?ModID=1&CID=All-newsflash.xml";
const insideRss = "https://www.theinsidepress.com/category/happenings/feed/";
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
      const url = `https://www.mynewcastleny.gov/calendar.aspx?CID=24&month=${month.getMonth()+1}&year=${month.getFullYear()}&view=month`;
      pages.push(parsePacEvents(await fetchText(url), url));
    }
    return dedupeEvents(pages.flat());
  }},
  { id: "pac", name: "Chappaqua Performing Arts Center", url: "https://chappaquapac.org/upcoming-events/", kind: "events", collect: async () => parsePacEvents(await fetchText("https://chappaquapac.org/upcoming-events/"), "https://chappaquapac.org/upcoming-events/") },
  { id: "town-news", name: "Town of New Castle news", url: "https://www.mynewcastleny.gov/CivicAlerts.aspx", kind: "town", collect: async () => parseNewsFeed(await fetchText(townRss), townRss, "town-news", "town") },
  { id: "inside-press", name: "Inside Press — Chappaqua happenings", url: "https://www.theinsidepress.com/category/happenings/", kind: "local", collect: async () => parseNewsFeed(await fetchText(insideRss), insideRss, "inside-press", "local") },
  { id: "mta", name: "MTA Metro-North schedules", url: "https://www.mta.info/schedules/metro-north-railroad", kind: "transit", collect: collectTrains },
];

export async function refreshCommunity(force = false) {
  return withDatabaseRetry(() => collectCommunity(force));
}

async function collectCommunity(force: boolean) {
  // A database-wide lock prevents duplicate collectors across Autoscale instances.
  const client = await pool.connect();
  let locked = false;
  let lostConnection = false;
  const onLost = () => { lostConnection = true; };
  client.on("error", onLost);
  const assertLock = () => {
    if (lostConnection) throw Object.assign(new Error("Collection lock connection terminated"), { code: "08006" });
  };
  // Keep the lock session alive during slow upstream downloads.
  let heartbeat = Promise.resolve();
  const timer = setInterval(() => {
    heartbeat = heartbeat.then(async () => {
      if (!lostConnection) await client.query("SELECT 1");
    }).catch(() => { lostConnection = true; });
  }, 20_000);
  timer.unref();
  try {
    const result = await client.query("SELECT pg_try_advisory_lock(87341021) AS locked");
    locked = result.rows[0].locked;
    if (!locked) return { skipped: true, reason: "Collection already running" };
    const [control] = await db.select().from(sourceSnapshots).where(eq(sourceSnapshots.id, "_refresh"));
    const slot = latestScheduleSlot();
    let toCollect = sources;
    let recoveryAttempts = 0;
    if (!force && control && +control.lastAttempt >= +slot) {
      const rows = await db.select().from(sourceSnapshots);
      const previousAttempts = (control.payload as { recoveryAttempts?: number }).recoveryAttempts || 0;
      // A failed pull must not mark a source complete until the next scheduled
      // day. Allow two bounded recovery passes, 15 minutes apart, for failures
      // only; successful sources still follow Monday/Thursday.
      const failed = new Set(rows.filter(row => row.status === "unavailable").map(row => row.id));
      toCollect = sources.filter(source => failed.has(source.id));
      if (!toCollect.length || previousAttempts >= 2 || Date.now() - +control.lastAttempt < 15 * 60_000) {
        return { skipped: true, reason: "Current schedule slot already collected; no recovery due" };
      }
      recoveryAttempts = previousAttempts + 1;
    }
    const now = new Date();
    const seed = await db.select().from(sourceSnapshots).where(eq(sourceSnapshots.id, "_curated"));
    if (!seed.length) {
      // Preserve existing authored content once, not as freshly verified weekly occurrences.
      const payload = getRealCurrentEvents().filter(e => e.source !== "Chappaqua Performing Arts Center");
      await db.insert(sourceSnapshots).values({ id: "_curated", name: "Manually authored listings", url: "/", kind: "curated", status: "ok", lastAttempt: now, lastSuccess: now, payload }).onConflictDoNothing();
    }
    // Serial downloads avoid simultaneous calendar crawls / GTFS parsing on
    // Autoscale's smaller CPU and memory allocation.
    for (const source of toCollect) {
      assertLock();
      try {
        const payload = await source.collect();
        if (Array.isArray(payload) && !payload.length) throw new Error("No readable matching items returned; please check the source directly");
        assertLock();
        await db.insert(sourceSnapshots).values({ ...metadata(source), status: "ok", message: null, lastAttempt: now, lastSuccess: now, payload })
          .onConflictDoUpdate({ target: sourceSnapshots.id, set: { status: "ok", message: null, lastAttempt: now, lastSuccess: now, payload } });
      } catch (error) {
        // Database failures are retried with a fresh connection / lock, not
        // mislabeled as bad upstream data. Last-good payloads stay untouched.
        if (isConnectionError(error)) throw error;
        assertLock();
        const message = error instanceof Error ? error.message : "Source could not be read";
        console.warn(`${source.id}: ${message}`);
        await db.insert(sourceSnapshots).values({ ...metadata(source), status: "unavailable", message, lastAttempt: now, payload: [] })
          .onConflictDoUpdate({ target: sourceSnapshots.id, set: { status: "unavailable", message, lastAttempt: now } });
      }
    }
    assertLock();
    const snapshots = await db.select().from(sourceSnapshots);
    // Live source data wins; curated listings remain visibly marked as unverified.
    const eventData = snapshots.filter(s => s.kind === "events").flatMap(s => s.payload as InsertEvent[]);
    const curated = (snapshots.find(s => s.id === "_curated")?.payload || []) as InsertEvent[];
    const merged = dedupeEvents([...eventData, ...curated.map(e => ({...e, source: `${e.source} (manually listed)`, description: `${e.description || ""} Manually listed; confirm details with the organizer.`}))])
      .filter(isPublicCommunityEvent)
      .filter(e => {
        // Drop past-day listings, but retain today's untimed and multi-day events.
        const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
        return day.format(new Date(e.endDate || e.date)) >= day.format(now);
      })
      .map(e => ({ ...e, category: e.category as EventCategory, date: new Date(e.date), endDate: e.endDate ? new Date(e.endDate) : null, id: stableId(`${e.title}|${new Date(e.date).toISOString()}|${e.time || ""}`) }));
    await db.transaction(async tx => {
      assertLock();
      await tx.delete(events);
      if (merged.length) await tx.insert(events).values(merged);
      const payload = { schedule: SCHEDULE, recoveryAttempts };
      await tx.insert(sourceSnapshots).values({ id: "_refresh", name: "Refresh schedule", url: "/", kind: "control", status: "ok", lastAttempt: now, lastSuccess: now, payload })
        .onConflictDoUpdate({ target: sourceSnapshots.id, set: { lastAttempt: now, lastSuccess: now, payload } });
      assertLock();
    });
    return { skipped: false, events: merged.length, sources: snapshots.filter(s => !s.id.startsWith("_")).map(s => ({ id: s.id, status: s.status, count: Array.isArray(s.payload) ? s.payload.length : (s.payload as Timetable).journeys?.length || 0, message: s.message })) };
  } finally {
    clearInterval(timer);
    await heartbeat;
    try {
      if (locked && !lostConnection) await client.query("SELECT pg_advisory_unlock(87341021)");
    } catch (error) {
      lostConnection = true;
      console.warn("Collection lock connection closed during cleanup");
    } finally {
      client.removeListener("error", onLost);
      client.release(lostConnection);
    }
  }
}
function metadata(source: Source) { return {id: source.id, name: source.name, url: source.url, kind: source.kind}; }

export async function communityResponse() {
  const rows = await withDatabaseRetry(async () => db.select().from(sourceSnapshots));
  return {
    schedule: SCHEDULE,
    news: rows.filter(s => ["town", "local"].includes(s.kind)).flatMap(s => s.payload as NewsItem[]).sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || "")),
    sources: sources.map(source => {
      const row = rows.find(r => r.id === source.id);
      return { ...metadata(source), status: row?.status || "unavailable", message: row?.message || (!row ? "Not collected yet" : null), lastAttempt: row?.lastAttempt || null, lastSuccess: row?.lastSuccess || null, count: row ? Array.isArray(row.payload) ? row.payload.length : (row.payload as Timetable).journeys?.length || 0 : 0 };
    }),
  };
}
export async function trainsResponse() {
  const [row] = await withDatabaseRetry(async () => db.select().from(sourceSnapshots).where(eq(sourceSnapshots.id, "mta")));
  const payload = row?.payload as Timetable | undefined;
  const departures = payload?.journeys ? nextTrains(payload) : [];
  return { label: "Scheduled • not real-time", status: departures.length ? "ok" : "unavailable", message: departures.length ? (row.status === "ok" ? "MTA published timetable. Delays and cancellations are not included." : "Using the last downloaded MTA timetable; latest refresh failed. Confirm with MTA.") : "No valid scheduled trains available for the next 48 hours. Please check MTA.", sourceUrl: "https://www.mta.info/schedules/metro-north-railroad", updatedAt: row?.lastSuccess || null, departures };
}

let checking = false;
let nextCheck = 0;
export function checkScheduledRefresh() {
  if (checking || Date.now() < nextCheck) return;
  checking = true;
  nextCheck = Date.now() + 60000;
  void refreshCommunity().catch(e => console.error("Scheduled collection failed", e)).finally(() => { checking = false; });
}
