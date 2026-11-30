import { unzipSync, strFromU8 } from "fflate";
import { parse } from "csv-parse/sync";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { NY } from "./source-parsers";
import { fetchSource } from "./source-fetch";

export const GTFS_URL = "https://rrgtfsfeeds.s3.amazonaws.com/gtfsmnr.zip";
type Row = Record<string, string>;
type Journey = { tripId: string; serviceId: string; direction: "to-gct" | "from-gct"; departure: number; arrival: number };
export type Timetable = { journeys: Journey[]; calendar: Row[]; exceptions: Row[] };

export function seconds(value: string): number {
  if (!/^\d{1,3}:\d{2}:\d{2}$/.test(value)) throw new Error("Invalid GTFS time");
  const [h, m, s] = value.split(":").map(Number);
  if (m > 59 || s > 59) throw new Error("Invalid GTFS time");
  return h * 3600 + m * 60 + s;
}
export function parseGtfs(bytes: Uint8Array): Timetable {
  const wanted = new Set(["stops.txt", "routes.txt", "trips.txt", "stop_times.txt", "calendar.txt", "calendar_dates.txt"]);
  const files = unzipSync(bytes, { filter: entry => wanted.has(entry.name) && entry.originalSize < 100_000_000 });
  function rows(name: string, required = true, keep?: (row: Row) => boolean): Row[] {
    if (!files[name]) {
      if (required) throw new Error(`GTFS missing ${name}`);
      return [];
    }
    return parse(strFromU8(files[name]), { columns: true, bom: true, skip_empty_lines: true, trim: true,
      on_record: (row: Row) => !keep || keep(row) ? row : null });
  }
  const stops = rows("stops.txt");
  const ch = stops.find(s => s.stop_name.toLowerCase() === "chappaqua");
  const gc = stops.find(s => /^grand central(?: terminal)?$/i.test(s.stop_name));
  if (!ch || !gc) throw new Error("Chappaqua/Grand Central station not found in GTFS");
  const harlem = new Set(rows("routes.txt").filter(r => /harlem/i.test(r.route_long_name)).map(r => r.route_id));
  if (!harlem.size) throw new Error("Harlem Line missing from GTFS");
  const trips = new Map(rows("trips.txt").filter(t => harlem.has(t.route_id)).map(t => [t.trip_id, t]));
  const times = new Map<string, Row[]>();
  // Discard all unrelated station rows during parsing, not after allocating
  // hundreds of thousands of row objects in a small production container.
  for (const row of rows("stop_times.txt", true, row => trips.has(row.trip_id) && [ch.stop_id, gc.stop_id].includes(row.stop_id))) {
    if (trips.has(row.trip_id) && [ch.stop_id, gc.stop_id].includes(row.stop_id)) {
      times.set(row.trip_id, [...(times.get(row.trip_id) || []), row]);
    }
  }
  const journeys: Journey[] = [];
  for (const [tripId, stops] of Array.from(times)) {
    if (stops.length !== 2) continue;
    stops.sort((a, b) => +a.stop_sequence - +b.stop_sequence);
    if (stops[0].pickup_type === "1" || stops[1].drop_off_type === "1") continue;
    const departure = seconds(stops[0].departure_time);
    const arrival = seconds(stops[1].arrival_time);
    if (arrival < departure) continue;
    journeys.push({ tripId, serviceId: trips.get(tripId)!.service_id, direction: stops[0].stop_id === ch.stop_id ? "to-gct" : "from-gct", departure, arrival });
  }
  const serviceIds = new Set(journeys.map(j => j.serviceId));
  const calendar = rows("calendar.txt", false).filter(r => serviceIds.has(r.service_id));
  const exceptions = rows("calendar_dates.txt", false).filter(r => serviceIds.has(r.service_id));
  if (!journeys.length || (!calendar.length && !exceptions.length)) throw new Error("GTFS contains no usable Harlem schedules");
  return { journeys, calendar, exceptions };
}
export async function collectTrains(): Promise<Timetable> {
  const bytes = await fetchSource(GTFS_URL, { timeout: 120_000, maxBytes: 50_000_000 });
  return parseGtfs(bytes);
}
export function nextTrains(data: Timetable, now = new Date()) {
  const departures: { tripId: string; direction: "to-gct" | "from-gct"; departsAt: string; arrivesAt: string; origin: string; destination: string }[] = [];
  const today = formatInTimeZone(now, NY, "yyyy-MM-dd");
  for (let offset = -1; offset <= 2; offset++) {
    const nominal = new Date(`${today}T12:00:00Z`);
    nominal.setUTCDate(nominal.getUTCDate() + offset);
    const isoDate = nominal.toISOString().slice(0, 10);
    const date = isoDate.replaceAll("-", "");
    const weekday = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"][nominal.getUTCDay()];
    const active = new Set(data.calendar.filter(c => c.start_date <= date && c.end_date >= date && c[weekday] === "1").map(c => c.service_id));
    for (const ex of data.exceptions.filter(e => e.date === date)) {
      if (ex.exception_type === "1") active.add(ex.service_id);
      else if (ex.exception_type === "2") active.delete(ex.service_id);
    }
    // GTFS defines time relative to service-day noon minus 12h, including DST transitions.
    const midnight = +fromZonedTime(`${isoDate}T12:00:00`, NY) - 12 * 3600000;
    for (const j of data.journeys) {
      if (!active.has(j.serviceId)) continue;
      const dep = midnight + j.departure * 1000;
      if (dep < +now || dep > +now + 48 * 3600000) continue;
      const inbound = j.direction === "to-gct";
      departures.push({ tripId: `${j.tripId}-${date}`, direction: j.direction, departsAt: new Date(dep).toISOString(), arrivesAt: new Date(midnight + j.arrival * 1000).toISOString(), origin: inbound ? "Chappaqua" : "Grand Central", destination: inbound ? "Grand Central" : "Chappaqua" });
    }
  }
  departures.sort((a, b) => a.departsAt.localeCompare(b.departsAt));
  return ["to-gct", "from-gct"].flatMap(dir => departures.filter(d => d.direction === dir).slice(0, 4));
}
