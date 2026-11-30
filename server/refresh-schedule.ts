import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { NY } from "./source-parsers";

export const SCHEDULE = "Monday and Thursday at 7:00 a.m. America/New_York";
export function latestScheduleSlot(now = new Date()): Date {
  const date = formatInTimeZone(now, NY, "yyyy-MM-dd");
  for (let offset = 0; offset < 8; offset++) {
    const day = new Date(`${date}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() - offset);
    if (![1, 4].includes(day.getUTCDay())) continue;
    const slot = fromZonedTime(`${day.toISOString().slice(0, 10)}T07:00:00`, NY);
    if (+slot <= +now) return slot;
  }
  throw new Error("Unable to calculate refresh schedule");
}
