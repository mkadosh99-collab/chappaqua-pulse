---
name: Community collection policy
description: Source truth, durable storage, schedule and review constraints for automatic community data
---

Use source-provided dates for automatic listings; never create new recurring
occurrences from old hand-authored content. Manual listings must be visibly
distinguished from collected events.

**Why:** The board audit found hand-authored entries appearing as fresh calendar
events because their dates were reset weekly.

Keep last-good source data on collection failure, with an unavailable warning,
last-success timestamp and source link. Store pulled items in the existing
PostgreSQL database, not just per-process memory.

**Why:** The user wants reliable content across Autoscale idle/restarts and
explicit fallback links for sources that cannot be read.

The requested refresh cadence is Monday and Thursday mornings, using New York
time. Static MTA schedules must never be labelled LIVE.

**Why:** The user explicitly asked for twice-weekly refreshes and real MTA
scheduled times rather than simulated or misleading live departures.

**How to apply:** Keep the website on Autoscale; an independent scheduler is
needed to wake it on time. See docs/community-sources.md for scheduler activation
steps. Do not silently equate an in-process timer with an always-running job.

Verify source availability from the published deployment after publishing;
preview success alone is not evidence of production collection success.

**Why:** All sources succeeded in development, while the published container
timed out on most sources and dropped database connections. Their precise
upstream network cause was not established by the available logs.

**How to apply:** Report development results separately until production APIs
and saved source statuses are checked. Do not publish without user approval.
