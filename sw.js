/* Poke Pan service worker
   1) オフライン起動：アプリ本体と Firebase SDK をキャッシュし、機内モードでも開けるようにする
   2) プッシュ通知：/api/push サーバーから届く通知を表示し、タップで該当画面を開く
   既存の sw.js（english-circle-pwa）と同じ形式の通知（JSONの title / body / url / tag）を受け取れます。 */
const VERSION = "pokepan-v3";   // bump when cached files (icons etc.) change
const SHELL = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];
const FB = "https://www.gstatic.com/firebasejs/";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("pokepan-") && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // never cache the push API or Firestore / Auth traffic
  if (url.pathname.startsWith("/api/") || /googleapis\.com|firebaseio\.com|identitytoolkit|securetoken/.test(url.host)) return;
  // Firebase SDK files are versioned: cache-first
  if (req.url.startsWith(FB)) {
    e.respondWith(caches.open(VERSION).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  // app shell: network first (always the newest version online), cache when offline
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && (req.mode === "navigate" || SHELL.some((p) => url.pathname.endsWith(p.replace("./", "/"))))) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req.mode === "navigate" ? "./index.html" : req, copy));
        }
        return res;
      })
      .catch(async () => (await caches.match(req)) || (req.mode === "navigate" ? caches.match("./index.html") : Response.error()))
  );
});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: "Poke Pan", body: e.data ? e.data.text() : "" }; }
  const n = d.notification || d;
  const title = n.title || "Poke Pan";
  const url = n.url || (n.data && n.data.url) || d.url || "./";
  e.waitUntil(self.registration.showNotification(title, {
    body: n.body || "",
    tag: n.tag || n.category || undefined,   // one notification per kind instead of a pile
    renotify: n.category === "chat",          // a new message in the same chat still makes a sound
    icon: n.icon || "icon-192.png",
    badge: "icon-192.png",
    data: { url },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if (c.url.startsWith(self.registration.scope)) {
        await c.focus();
        c.postMessage({ type: "open", url });
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
