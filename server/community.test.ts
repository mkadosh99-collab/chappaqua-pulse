import { test } from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import { dedupeEvents, parsePacEvents, parseNewsFeed, plainText } from "./source-parsers";
import { nextTrains, parseGtfs, seconds, type Timetable } from "./transit";
import { latestScheduleSlot } from "./refresh-schedule";
import { parseDateTime } from "./scraper";
import type { InsertEvent } from "@shared/schema";
import { withDatabaseRetry } from "./database-retry";
import { fetchSource } from "./source-fetch";
import { createServer } from "node:http";

test("PAC JSON-LD and CivicPlus events normalize timezone and deduplicate", () => {
  const ld = `<script type="application/ld+json">${JSON.stringify({ "@type": "MusicEvent", name: "Holiday & Jazz!", startDate: "2026-12-11T19:30:00-05:00", url: "/show", description: "&lt;p&gt;An evening of jazz&lt;/p&gt;" })}</script>`;
  const html = `<div itemtype="http://schema.org/Event"><span itemprop="name">Holiday &amp; Jazz!</span><meta itemprop="startDate" content="2026-12-11T19:30:00"><a itemprop="url" href="/show"></a></div>`;
  const a = parsePacEvents(ld, "https://chappaquapac.org");
  const b = parsePacEvents(html, "https://www.mynewcastleny.gov");
  assert.equal(a.length, 1);
  assert.equal(+a[0].date, +b[0].date);
  assert.equal(a[0].description, "An evening of jazz");
  assert.equal(dedupeEvents([...a, ...b]).length, 1);
  assert.equal(dedupeEvents([...a, {...b[0], time:"2:00 PM"}]).length, 2);
  assert.equal(dedupeEvents([...a, {...b[0], time:"7:30PM – 9:00PM"}]).length, 1);
});
test("RSS stores headlines only, filters regional articles, rejects unsafe links", () => {
  const xml = `<rss><channel><item><title>Chappaqua news</title><link>https://example.com/a</link><description>Story</description><pubDate>Wed, 11 Nov 2026 12:00:00 GMT</pubDate></item><item><title>Armonk news</title><link>https://example.com/b</link></item><item><title>Chappaqua fake</title><link>javascript:alert(1)</link></item></channel></rss>`;
  const results = parseNewsFeed(xml, "https://example.com", "inside", "local");
  assert.equal(results.length, 1);
  assert.equal(results[0].publishedAt, "2026-11-11T12:00:00.000Z");
  assert.throws(() => parseNewsFeed("<html>blocked</html>", "https://example.com", "inside", "local"));
});
test("HTML descriptions are never stored with markup", () => {
  assert.equal(plainText("&lt;p&gt;Hello&lt;/p&gt;"), "Hello");
});
test("refresh slots are Monday/Thursday 7 a.m. New York, including DST", () => {
  assert.equal(latestScheduleSlot(new Date("2026-11-12T11:59:00Z")).toISOString(), "2026-11-09T12:00:00.000Z");
  assert.equal(latestScheduleSlot(new Date("2026-11-12T12:00:00Z")).toISOString(), "2026-11-12T12:00:00.000Z");
  assert.equal(latestScheduleSlot(new Date("2026-07-06T11:01:00Z")).toISOString(), "2026-07-06T11:00:00.000Z");
  assert.equal(latestScheduleSlot(new Date("2026-11-02T12:01:00Z")).toISOString(), "2026-11-02T12:00:00.000Z");
});
test("GTFS selects Harlem trips actually serving both stations in order", () => {
  const files = {
    "stops.txt":"stop_id,stop_name\n1,Grand Central\n83,Chappaqua\n",
    "routes.txt":"route_id,route_long_name\n2,Harlem\n1,Hudson\n",
    "trips.txt":"trip_id,route_id,service_id\nin,2,weekday\nout,2,weekday\nwrong,1,weekday\n",
    "stop_times.txt":"trip_id,stop_id,stop_sequence,arrival_time,departure_time\nin,83,1,09:00:00,09:00:00\nin,1,2,10:00:00,10:00:00\nout,1,1,09:30:00,09:30:00\nout,83,2,10:20:00,10:20:00\nwrong,83,1,09:00:00,09:00:00\nwrong,1,2,10:00:00,10:00:00\n",
    "calendar_dates.txt":"service_id,date,exception_type\nweekday,20261111,1\n",
  };
  const data = parseGtfs(zipSync(Object.fromEntries(Object.entries(files).map(([key,value]) => [key,strToU8(value)]))));
  assert.equal(data.journeys.length, 2);
  const next = nextTrains(data, new Date("2026-11-11T13:00:00Z"));
  assert.equal(next.length, 2);
  assert.equal(next.find(t => t.direction === "to-gct")?.departsAt, "2026-11-11T14:00:00.000Z");
  assert.equal(next.find(t => t.direction === "from-gct")?.origin, "Grand Central");
  assert.equal(nextTrains(data, new Date("2026-11-15T13:00:00Z")).length, 0);
});
test("GTFS service exceptions, overnight 25-hour trips, and past departures", () => {
  const data: Timetable = { journeys: [{tripId:"late",serviceId:"svc",direction:"to-gct",departure:seconds("25:30:00"),arrival:seconds("26:20:00")}], calendar:[], exceptions:[{service_id:"svc",date:"20261110",exception_type:"1"}] };
  assert.equal(nextTrains(data,new Date("2026-11-11T06:00:00Z"))[0].departsAt, "2026-11-11T06:30:00.000Z");
  assert.equal(nextTrains(data,new Date("2026-11-11T07:00:00Z")).length, 0);
  data.exceptions.push({service_id:"svc",date:"20261110",exception_type:"2"});
  assert.equal(nextTrains(data,new Date("2026-11-11T06:00:00Z")).length, 0);
  assert.throws(()=>seconds("25:70:00"));
});
test("an expired or unavailable source cannot fabricate train departures", () => {
  assert.deepEqual(nextTrains({journeys:[],calendar:[],exceptions:[]}), []);
});
test("source dates keep explicit future years and use Eastern time", () => {
  assert.equal(parseDateTime("January 25, 2027")?.toISOString(), "2027-01-25T05:00:00.000Z");
  assert.equal(parseDateTime("2027-01-25T18:30:00")?.toISOString(), "2027-01-25T23:30:00.000Z");
});

test("dropped database connections retry, including wrapped Drizzle errors", async () => {
  let calls = 0;
  const result = await withDatabaseRetry(async () => {
    if (++calls < 3) throw new Error("Query failed", { cause: Object.assign(new Error("connection terminated"), { code: "57P01" }) });
    return "reconnected";
  }, 1);
  assert.equal(result, "reconnected");
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(withDatabaseRetry(async () => { calls++; throw new Error("invalid query"); }, 1));
  assert.equal(calls, 1, "non-connection errors must not be retried");
  calls = 0;
  await assert.rejects(withDatabaseRetry(async () => { calls++; throw Object.assign(new Error("down"), { code: "ECONNREFUSED" }); }, 1));
  assert.equal(calls, 3, "retries must be bounded");
});

test("source download retries HTTP errors, bounds size, and times out", async () => {
  let calls = 0;
  const server = createServer((req, res) => {
    if (req.url === "/slow") return;
    if (req.url === "/large") { res.end("x".repeat(100)); return; }
    if (++calls === 1) { res.writeHead(503); res.end("busy"); }
    else res.end("<rss>saved</rss>");
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}`;
  try {
    assert.match(Buffer.from(await fetchSource(base)).toString(), /saved/);
    assert.equal(calls, 2);
    await assert.rejects(fetchSource(`${base}/large`, { maxBytes: 20, attempts: 1 }), /size limit/);
    await assert.rejects(fetchSource(`${base}/slow`, { timeout: 30, attempts: 1 }));
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
