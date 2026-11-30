---
name: Production bundle compatibility
description: ESM dependencies must be tested through the compiled CommonJS server, not only tsx
---

Test download changes through the compiled production server and its authenticated
refresh endpoint; a passing development pull is insufficient.

**Why:** Externalizing the ESM-only node-fetch dependency produced a non-callable
default import in the CommonJS production bundle, although tsx development pulls
and compilation both passed. Bundling that dependency resolves the interop issue.

**How to apply:** Preserve bundling of ESM-only dependencies that need it. After
transport or build changes, build with the deployment command and exercise the
compiled server against development data. Verify fresh saved timestamps, not
only cached counts. Never publish without approval.
