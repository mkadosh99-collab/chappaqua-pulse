import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { isPublicCommunityEvent } from "./event-visibility";
import businesses from "../shared/retailers.json";
import { retailerCategories } from "../shared/schema";
import { parseRotaryEvents } from "./rotary-source";

test("directory removes closed businesses, separates education, and avoids duplicate ROCKS", () => {
  assert.equal(businesses.some(b => /Ibiza|Bentley Jane|Green (and|&) Tonic/i.test(b.name)), false);
  assert.equal(businesses.filter(b => /ROCKS/i.test(b.name)).length, 1);
  for (const name of ["Mathnasium", "Music In Chappaqua", "Oak Lane", "Amadeus", "Make Inspires", "Making Headways"]) {
    assert.equal(businesses.find(b => b.name.includes(name))?.category, "education");
  }
  assert.ok(businesses.some(b => b.name === "Independent Living Inc"));
  for (const b of businesses) assert.ok((retailerCategories as readonly string[]).includes(b.category));
  for (const name of ["Mona's", "The Farm Cafe", "Oak Lane"]) {
    const b = businesses.find(b => b.name.includes(name));
    assert.ok(b?.address);
    assert.ok(b?.website?.startsWith("https://"));
  }
  assert.equal(businesses.find(b => b.name.includes("ROCKS"))?.address, "75 South Greeley Ave, Chappaqua, NY 10514");
  for (const name of ["Piato Greek Kitchen", "OLD BOY"]) {
    const business = businesses.find(b => b.name === name);
    assert.equal(business?.status, "Coming Soon");
    assert.equal(business?.address, name === "Piato Greek Kitchen" ? "76 King Street, Chappaqua, NY 10514" : "");
  }
});

test("Living Map is removed and town meetings are hidden without hiding community events", () => {
  assert.equal(existsSync("client/public/living-map.html"), false);
  assert.doesNotMatch(readFileSync("client/src/components/header.tsx", "utf8"), /living-map/);
  for (const title of ["BAB", "Town Board Meeting", "Sustainability Committee Meeting", "Planning Board"]) {
    assert.equal(isPublicCommunityEvent({title, source: "Town of New Castle"}), false);
  }
  for (const title of ["Rotary Meeting", "Community Day", "Concert"]) {
    assert.equal(isPublicCommunityEvent({title, source: "Rotary Club of Chappaqua"}), true);
  }
});

test("Rotary uses published dates, excludes expired events, and rejects malformed responses", () => {
  const item = { title: "Community gathering", startDate: Date.parse("2026-12-10T18:00:00-05:00"), endDate: Date.parse("2026-12-10T20:00:00-05:00"), fullUrl: "/events/gathering", location: { addressTitle: "Town Hall" } };
  const text = JSON.stringify({ upcoming: [item], past: [{ ...item, startDate: 1, endDate: 2 }] });
  const events = parseRotaryEvents(text, new Date("2026-11-12"));
  assert.equal(events.length, 1);
  assert.equal(events[0].sourceUrl, "https://rotaryofchappaqua.com/events/gathering");
  assert.equal(events[0].time, "6:00 PM");
  assert.equal(events[0].source, "Rotary Club of Chappaqua");
  assert.deepEqual(parseRotaryEvents(JSON.stringify({ upcoming: [], past: [] })), []);
  assert.throws(() => parseRotaryEvents("{}"), /readable/);
});
