# Community data operations

## Review status

These changes are development-only. No publication, GitHub push, production
schema migration, or live scheduler activation was performed.

The web app remains Autoscale. Do not change its deployment target to Scheduled.

## Content

The collector reads Library and Town calendars, Recreation monthly calendars,
Town PAC monthly calendars, PAC structured event markup, Town news RSS, Inside
Press Happenings RSS, and the official Metro-North GTFS archive.

- Town RSS: https://www.mynewcastleny.gov/RSSFeed.aspx?ModID=1&CID=All-newsflash.xml
- PAC Town: https://www.mynewcastleny.gov/calendar.aspx?CID=24
- PAC: https://chappaquapac.org/upcoming-events/
- Inside Press: https://www.theinsidepress.com/category/happenings/feed/
- Official MTA static feed: https://rrgtfsfeeds.s3.amazonaws.com/gtfsmnr.zip
- Town newsletter access: https://www.mynewcastleny.gov/CivicAlerts.aspx?AID=16

News stores headlines, links, publisher, and publication dates only, not full
articles. Inside Press items must mention Chappaqua, Millwood, or New Castle.
The newsletter archive is linked, not separately scraped or subscribed.

Both PAC sources use their real event dates. Title/date/start-time deduplication
handles identical cross-source listings while keeping matinee/evening performances.
Missing structured dates are not guessed.

Source snapshots preserve the last successful data when a download fails. The
status changes to unavailable and the UI links to the original source and shows
the last successful download time. A zero-item response is conservatively treated
as unavailable rather than deleting previously saved data.

## Persistence and refresh

Pulled events live in the existing events table. News and the compact MTA
timetable live in source_snapshots, with per-source success/failure metadata.
No content fetch is needed to serve the saved records after an idle restart.
All readers see the same persisted event set.

Previously manually authored events are imported once and labelled manually
listed. They are no longer regenerated into fresh weekly occurrences.
Restaurants and specials are manually maintained and not new automatic sources.

The target schedule is Monday and Thursday, 7:00 a.m. America/New_York, with DST
handled explicitly. A database advisory lock and recorded schedule slot prevent
duplicate collection across Autoscale instances. A process checks whether a slot
is due once per minute while awake; API requests also trigger catch-up when the
app wakes. This is not a guarantee of on-time collection while Autoscale sleeps.

An external wake-up workflow is supplied in
.github/workflows/community-refresh.yml. It is deliberately opt-in and inactive
until after review. It does not publish or deploy the website.

### Enable guaranteed wake-up attempts after review

1. Review the feature and publish normally. Replit's Publish flow applies the
   development schema to production; do not run startup or build-time DDL.
2. Push the reviewed GitHub workflow to the repository's default branch.
3. In GitHub Actions repository secrets, set
   COMMUNITY_REFRESH_ADMIN_PASSWORD to the production admin password through
   the secure settings UI. Do not commit it or put it in chat.
4. Set the repository Actions variable COMMUNITY_REFRESH_ENABLED to true.
5. Run the workflow manually once and inspect its result and the source-status UI.

GitHub checks both 11:00 and 12:00 UTC on Monday/Thursday; a New York timezone
gate chooses 7 a.m. for the current DST offset. GitHub may delay scheduled jobs;
this is not an exact-time SLA. The server's persisted slot check prevents double
collection. Catch-up on a later visit remains a safety net.

For a Replit Scheduled deployment instead, configure a separate scheduled worker
with the same production database, command npm run refresh:community and cron
0 7 * * 1,4 in America/New_York. Do not replace the website deployment.
Only configure one external scheduler.

Manual local collection:

    npm run refresh:community
    npm run refresh:community -- --force

The force option is for deliberate administrator retries, not normal visits.
POST /api/refresh requires the existing admin password header; unauthenticated
requests cannot force external collection.

## Train interpretation

Times are MTA static GTFS schedules, NOT real-time arrival predictions.
Only Harlem Line trips serving both Chappaqua and Grand Central are included.
The parser uses stop order, pickup/drop-off restrictions, service calendars,
calendar-date exceptions and GTFS times over 24:00. Service-day timezone is New
York, including DST. Trains without valid service for the date are not displayed.

To Grand Central: departs Chappaqua, arrives Grand Central.
From Grand Central: departs Grand Central, arrives Chappaqua.
The next 48 hours are considered; four upcoming trips per direction are returned.
The browser reads the saved timetable every minute, not the MTA feed.
Delays, cancellations, tracks and real-time train positions are not provided.
If no valid departures remain, the app shows an official schedule link.

## Checks

### Connection and download resilience

All source requests (including individual calendar months) run sequentially,
with a 60-second per-attempt deadline and one retry. MTA uses 120 seconds.
Downloads use bounded response sizes and IPv4 HTTPS, with host, duration and
failure-code logging. The network difference between preview and production
has not been conclusively identified; production must be checked after review
and republishing.

Database pool and checked-out connection errors are handled. The collector
keeps its advisory-lock session alive and abandons it if the connection is
lost; connection failures retry the collection with a fresh lock, at most
twice. Cleanup cannot throw an unhandled error. Event, news and train reads
also retry transient connection failures. Non-connection errors are not hidden.
An empty or failed collection leaves the last successful payload in place.
No schema change is required for these resilience fixes.

Failed sources can receive up to two recovery passes per schedule slot, at
least 15 minutes apart while the app is awake. These passes skip successful
sources. This lets previously failed production sources recover after a
republish rather than waiting until the next scheduled day.

The compact MTA station timetable is downloaded only during collection.
Unrelated stop-time rows are discarded during parsing to reduce memory use.
When no usable times are saved, the page shows only an official MTA link.

    npm run test:community
    npm run check
    npm run build

Unit tests cover cross-source PAC duplicates, news parsing and locality filtering,
unsafe links, timezone/DST refresh slots, GTFS station/direction selection,
exceptions, over-midnight service, and expired timetables.
