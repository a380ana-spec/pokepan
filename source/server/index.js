/*
 * Poke Pan push notification server (Web Push).
 *
 * The endpoints the app calls (PUSH_BASE + "/api/push/..."):
 *   GET  /api/push/key          -> { publicKey }
 *   POST /api/push/subscribe    { subscription, memberId, prefs, remindTime }
 *   POST /api/push/unsubscribe  { endpoint }
 *   POST /api/push/prefs        { endpoint, prefs, remindTime }
 *   POST /api/push/schedule     { endpoint, at, tag, title, body, url?, category? }  (timer end, RSVP reminders, exam day, ...)
 *   POST /api/push/cancel       { endpoint, tag }
 *   POST /api/push/test         { endpoint }                                       ("テスト通知" in the settings)
 *   POST /api/push/send         { category, title, body, to?, url, excludeEndpoint } -- Authorization: Bearer <ADMIN_TOKEN>
 *   POST /api/push/admin-check  {}                                                  -- Authorization: Bearer <ADMIN_TOKEN>
 *   GET  /                      -> ok (health check for hosting services)
 *
 * Run:
 *   cd server && npm install
 *   ADMIN_TOKEN=<the 管理者キー entered in the app> node index.js
 * Env: PORT (8787), ADMIN_TOKEN, VAPID_PUBLIC + VAPID_PRIVATE (set them on hosts whose disk is wiped on restart,
 *      otherwise the keys are generated once and kept in data.json), VAPID_SUBJECT (mailto:...), DATA_FILE.
 * data.json holds the private key and everyone's subscriptions: never publish it.
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const webpush = require("web-push");

const PORT = process.env.PORT || 8787;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "";
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "data.json");
const JST = 9 * 3600e3;

let store = { vapid: null, subs: {}, scheduled: [], reminded: {} };
try { store = { ...store, ...JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) }; } catch (_) {}
function save() { fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2)); }

if (process.env.VAPID_PUBLIC && process.env.VAPID_PRIVATE) {
  store.vapid = { publicKey: process.env.VAPID_PUBLIC, privateKey: process.env.VAPID_PRIVATE };
} else if (!store.vapid) {
  store.vapid = webpush.generateVAPIDKeys();
  console.log("Generated VAPID keys and saved them to data.json. Keep that file private.");
  save();
}
webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", store.vapid.publicKey, store.vapid.privateKey);

/* The app has one on/off switch per kind of notification (通知設定) and sends that key as `category`.
   Older categories are mapped to the switch that used to cover them. */
const LEGACY = { reminder: "reminder" };
function allowed(sub, category) {
  const key = LEGACY[category] || category || "notice";
  const p = sub.prefs || {};
  if (key === "reminder") return p.reminder === true;
  return p[key] !== false;
}

async function deliver(sub, payload) {
  try {
    await webpush.sendNotification(sub.subscription, JSON.stringify(payload));
    return true;
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) {
      delete store.subs[sub.subscription.endpoint]; // the browser dropped this subscription
      save();
    } else {
      console.warn("push failed", e.statusCode || e.message);
    }
    return false;
  }
}

function readBody(req) {
  return new Promise((resolve) => {
    let b = "";
    req.on("data", (c) => { b += c; if (b.length > 1e6) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(b || "{}")); } catch (_) { resolve({}); } });
  });
}
function json(res, code, obj) {
  res.writeHead(code, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  });
  res.end(code === 204 ? "" : JSON.stringify(obj));
}
function isAdmin(req) {
  if (!ADMIN_TOKEN) return false;
  const a = Buffer.from(String(req.headers.authorization || "")), b = Buffer.from("Bearer " + ADMIN_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const server = http.createServer(async (req, res) => {
  const p = new URL(req.url, "http://localhost").pathname.replace(/\/+$/, "") || "/";
  if (req.method === "OPTIONS") return json(res, 204, {});
  if (p === "/" && req.method === "GET") return json(res, 200, { ok: true, service: "poke-pan-push" });
  if (!p.startsWith("/api/push")) return json(res, 404, { error: "not_found" });
  if (req.method === "GET" && p === "/api/push/key") return json(res, 200, { publicKey: store.vapid.publicKey });
  if (req.method !== "POST") return json(res, 405, { error: "method_not_allowed" });
  const body = await readBody(req);

  if (p === "/api/push/subscribe") {
    if (!body.subscription || !body.subscription.endpoint) return json(res, 400, { error: "bad_subscription" });
    store.subs[body.subscription.endpoint] = { subscription: body.subscription, memberId: body.memberId || null, prefs: body.prefs || {}, remindTime: body.remindTime || null };
    save();
    return json(res, 200, { ok: true });
  }
  if (p === "/api/push/unsubscribe") {
    delete store.subs[body.endpoint];
    store.scheduled = store.scheduled.filter((j) => j.endpoint !== body.endpoint);
    save();
    return json(res, 200, { ok: true });
  }
  if (p === "/api/push/prefs") {
    const s = store.subs[body.endpoint];
    if (!s) return json(res, 404, { error: "not_subscribed" });
    s.prefs = body.prefs || s.prefs;
    s.remindTime = body.remindTime || null;
    save();
    return json(res, 200, { ok: true });
  }
  if (p === "/api/push/schedule") {
    if (!store.subs[body.endpoint]) return json(res, 404, { error: "not_subscribed" });
    if (!(Number(body.at) > 0)) return json(res, 400, { error: "bad_time" });
    store.scheduled = store.scheduled.filter((j) => !(j.endpoint === body.endpoint && j.tag === body.tag));
    store.scheduled.push({ endpoint: body.endpoint, at: Number(body.at), tag: body.tag || "", title: body.title, body: body.body, url: body.url || "./", category: body.category || (body.tag === "timer" ? "timer" : "notice") });
    save();
    return json(res, 200, { ok: true });
  }
  if (p === "/api/push/cancel") {
    store.scheduled = store.scheduled.filter((j) => !(j.endpoint === body.endpoint && j.tag === body.tag));
    save();
    return json(res, 200, { ok: true });
  }
  if (p === "/api/push/test") {
    const s = store.subs[body.endpoint];
    if (!s) return json(res, 404, { error: "not_subscribed" });
    const ok = await deliver(s, { title: "テスト通知", body: "Poke Pan のプッシュ通知はこのように届きます", url: "./#home", tag: "test" });
    return json(res, ok ? 200 : 502, ok ? { ok: true } : { error: "delivery_failed" });
  }
  if (p === "/api/push/admin-check") {
    return isAdmin(req) ? json(res, 200, { ok: true }) : json(res, 401, { error: "unauthorized" });
  }
  if (p === "/api/push/send") {
    if (!isAdmin(req)) return json(res, 401, { error: "forbidden" });
    const targets = Object.values(store.subs).filter((s) => {
      if (!allowed(s, body.category)) return false;
      if (body.excludeEndpoint && s.subscription.endpoint === body.excludeEndpoint) return false;
      if (Array.isArray(body.to) && !body.to.includes(s.memberId)) return false;
      return true;
    });
    let sent = 0;
    for (const s of targets) if (await deliver(s, { title: body.title, body: body.body, url: body.url || "./", category: body.category, tag: body.tag })) sent++;
    return json(res, 200, { ok: true, sent });
  }
  return json(res, 404, { error: "not_found" });
});

/* every 20 s: scheduled pushes, and the daily study reminder at each person's time (Japan time) */
async function tick() {
  const now = Date.now();
  const due = store.scheduled.filter((j) => j.at <= now);
  if (due.length) {
    store.scheduled = store.scheduled.filter((j) => j.at > now);
    save();
    for (const j of due) {
      const s = store.subs[j.endpoint];
      if (s && allowed(s, j.category)) await deliver(s, { title: j.title || "Poke Pan", body: j.body || "", tag: j.tag, url: j.url || "./", category: j.category });
    }
  }
  const t = new Date(now + JST), hhmm = t.toISOString().slice(11, 16), day = t.toISOString().slice(0, 10);
  for (const s of Object.values(store.subs)) {
    if (s.remindTime === hhmm && allowed(s, "reminder") && store.reminded[s.subscription.endpoint] !== day) {
      store.reminded[s.subscription.endpoint] = day;
      save();
      await deliver(s, { title: "Poke Pan", body: "今日の英語、少しだけ触れておきましょう。", url: "./#record", category: "reminder", tag: "reminder" });
    }
  }
}
setInterval(() => tick().catch((e) => console.warn("tick", e.message)), 20000);

if (require.main === module) server.listen(PORT, () => console.log("Poke Pan push server listening on :" + PORT));
module.exports = { server, tick, store };
