// Keep events, news, schedules, admin pages, and API responses network-only.
// An offline explanation is safer than presenting outdated information as current.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chappaqua Daily — Offline</title><body style="font-family:system-ui;background:#eaeaee;color:#111;padding:32px"><h1>Chappaqua Daily</h1><p>You’re offline. Connect to the internet to see current events and community updates.</p><a href="/" style="color:#111">Try again</a></body></html>',
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  )));
});
