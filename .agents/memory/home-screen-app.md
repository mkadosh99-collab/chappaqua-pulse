---
name: Home-screen app policy
description: Installation identity and deliberate limits on offline caching
---

The installed app is named “Chappaqua Daily.” Adding installation support does not authorize renaming or rewriting other site content.

**Why:** The user requested a home-screen app with that name while explicitly keeping other content unchanged.

Keep events, news, train schedules and admin/API responses network-only. Offline navigation should explain that a connection is needed, not present cached community information as current.

**Why:** Timely source data matters more than a misleading offline event or train listing; installation does not require offline access to all content.

**How to apply:** Preserve standalone display, Android/Chrome native prompting when eligible, and iPhone Share → Add to Home Screen instructions. Do not treat simulated browser checks as physical-device installation verification.
