import type { InsertEvent } from "@shared/schema";
import { fetchText, plainText, safeUrl, NY } from "./source-parsers";

export const ROTARY_URL = "https://rotaryofchappaqua.com/events";

export function parseRotaryEvents(text: string, now = new Date()): InsertEvent[] {
  const data = JSON.parse(text);
  if (!Array.isArray(data.upcoming) || !Array.isArray(data.past)) {
    throw new Error("Rotary did not return a readable event calendar");
  }
  return [...data.upcoming, ...data.past].flatMap((item): InsertEvent[] => {
    if (typeof item.startDate !== "number") return [];
    const date = new Date(item.startDate);
    const endDate = typeof item.endDate === "number" ? new Date(item.endDate) : date;
    const sourceUrl = safeUrl(item.fullUrl || "", ROTARY_URL);
    if (!Number.isFinite(+date) || +endDate < +now || !item.title || !sourceUrl) return [];
    return [{
      title: plainText(item.title), date, endDate,
      time: new Intl.DateTimeFormat("en-US", { timeZone: NY, hour: "numeric", minute: "2-digit" }).format(date),
      category: "community",
      source: "Rotary Club of Chappaqua",
      sourceUrl,
      location: [item.location?.addressTitle, item.location?.addressLine1, item.location?.addressLine2].filter(Boolean).join(", ") || null,
      description: plainText(item.body || "").slice(0, 500) || null,
    }];
  });
}

export async function collectRotaryEvents() {
  const items = parseRotaryEvents(await fetchText(`${ROTARY_URL}?format=json`));
  if (!items.length) throw new Error("No upcoming dated Rotary events are currently published. Visit the Rotary calendar or email rotaryofchappaqua@gmail.com.");
  return items;
}
