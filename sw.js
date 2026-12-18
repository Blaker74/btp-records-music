/* Quiet proxy for BTP Records RPCs.
   A missing function is a 404 from PostgREST. Chrome prints that as a console
   error even when the page handles it. This worker turns that expected 404
   into a normal JSON response so the page can show “Syncing live counter”
   without an error, and passes every real response through unchanged. */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== "https://bncqcdlzmawlmfworalq.supabase.co") return;
  if (!url.pathname.startsWith("/rest/v1/rpc/btp_records_")) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(event.request);
      if (response.status === 404) {
        return new Response(JSON.stringify({ ok: false, pending: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
      return response;
    } catch (_) {
      return new Response(JSON.stringify({ ok: false, pending: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
  })());
});
