/*
 * Poke Pan push notification server on Cloudflare Workers (free plan).
 * The same endpoints as source/server/index.js, so the app only needs PUSH_BASE (site.json "pushBase"):
 *   GET  /api/push/key          -> { publicKey, auth:"firebase" }
 *   POST /api/push/subscribe    { subscription, memberId, prefs, remindTime }
 *   POST /api/push/unsubscribe  { endpoint }
 *   POST /api/push/prefs        { endpoint, prefs, remindTime }
 *   POST /api/push/schedule     { endpoint, at, tag, title, body, url?, category? }
 *   POST /api/push/cancel       { endpoint, tag }
 *   POST /api/push/test         { endpoint }
 *   POST /api/push/send         { category, title, body, to?, url, excludeEndpoint }   organizers only
 *   POST /api/push/admin-check  {}                                                    organizers only
 *   POST /api/push/chat         { room, message }   a member who just posted: pushes that message to the chat's other members
 *        (the worker reads the message and the chat with the caller's token, so only a real member's own new message goes out)
 *
 * Who is calling: "Authorization: Bearer <Firebase ID token>" (the app sends the signed-in member's token).
 *   The token is checked by asking Firestore with it (so the database rules decide):
 *   - reading data/users/{uid}/… is allowed only to that member  -> the token is valid and belongs to uid
 *   - reading emails/<a document nobody owns> is allowed only to organizers (rule admin()) -> organizer
 *   An optional ADMIN_TOKEN secret (the app's 管理者キー) also counts as organizer.
 *
 * Everything lives in one Durable Object (SQLite storage, free plan):
 *   vapid (generated on first use and never leaves the worker), sub:<endpoint>, job:<endpoint>\n<tag>, out:<time>:<n>
 * Its alarm fires exactly when the next scheduled push / daily reminder is due, so pushes are on time.
 * A free Worker may make 50 outgoing requests per call, so pushes go through an outbox sent 40 at a time.
 */
import { DurableObject } from "cloudflare:workers";
import { generateVapid, sendPush, b64u } from "./webpush.js";

const JST = 9 * 3600e3;
const BATCH = 40;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const json = (code, obj) => new Response(code === 204 ? null : JSON.stringify(obj), { status: code, headers: { "Content-Type": "application/json", ...CORS } });
const clip = (s, n) => String(s ?? "").slice(0, n);

/* one on/off switch per kind of notification (通知設定); the daily reminder is opt-in */
function allowed(sub, category) {
  const key = category || "notice", p = sub.prefs || {};
  if (key === "reminder") return p.reminder === true;
  return p[key] !== false;
}
/* the next time (ms) of an "HH:MM" Japan-time reminder at or after `from` */
function nextRemind(hhmm, from) {
  const m = /^(\d\d):(\d\d)$/.exec(hhmm || ""); if (!m) return null;
  const d = new Date(from + JST); const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - JST;
  let t = day + (+m[1] * 60 + +m[2]) * 60e3; if (t < from) t += 86400e3; return t;
}
const jstDay = (t) => new Date(t + JST).toISOString().slice(0, 10);
/* Firestore REST values -> plain values */
const fromV = (v) => !v ? null : "stringValue" in v ? v.stringValue : "integerValue" in v ? Number(v.integerValue) : "doubleValue" in v ? v.doubleValue
  : "booleanValue" in v ? v.booleanValue : "timestampValue" in v ? Date.parse(v.timestampValue) : "arrayValue" in v ? (v.arrayValue.values || []).map(fromV)
  : "mapValue" in v ? fromFs(v.mapValue.fields || {}) : null;
const fromFs = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromV(v)]));
const bearer = (req) => { const h = req.headers.get("Authorization") || ""; return h.startsWith("Bearer ") ? h.slice(7).trim() : ""; };
function same(a, b) { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }

export class PushHub extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.authCache = new Map(); this.n = 0; this.chatBusy = new Set(); }

  async vapid() {
    if (this._vapid) return this._vapid;
    let v = await this.ctx.storage.get("vapid");
    if (!v) { v = await generateVapid(); await this.ctx.storage.put("vapid", v); }
    return (this._vapid = v);
  }
  subject() { return this.env.VAPID_SUBJECT || this.env.SITE_URL || "https://example.org/"; }
  async list(prefix) { return this.ctx.storage.list({ prefix }); }

  fsUrl(path) {
    const base = (this.env.FIRESTORE_BASE || "https://firestore.googleapis.com").replace(/\/+$/, "");
    return `${base}/v1/projects/${this.env.FIREBASE_PROJECT}/databases/(default)/documents/${path}`;
  }
  /* read one document as the caller (the database rules decide); null when not allowed or missing */
  async fsGet(path, token) {
    try {
      const r = await fetch(this.fsUrl(path), { headers: { Authorization: "Bearer " + token } });
      if (r.status !== 200) { try { await r.arrayBuffer(); } catch (_) {} return null; }
      const j = await r.json(); return fromFs(j.fields);
    } catch (_) { return null; }
  }

  /* ---- who is calling ---- */
  async who(req) {
    const h = req.headers.get("Authorization") || "", t = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
    if (!t) return null;
    if (this.env.ADMIN_TOKEN && same(t, this.env.ADMIN_TOKEN)) return { uid: null, admin: true };
    const c = this.authCache.get(t); if (c && c.until > Date.now()) return c;
    let p; try { p = JSON.parse(new TextDecoder().decode(b64u.dec(t.split(".")[1]))); } catch (_) { return null; }
    if (!p || p.aud !== this.env.FIREBASE_PROJECT || !p.user_id || !(p.exp * 1000 > Date.now())) return null;
    const base = (this.env.FIRESTORE_BASE || "https://firestore.googleapis.com").replace(/\/+$/, "");
    const doc = (path) => `${base}/v1/projects/${this.env.FIREBASE_PROJECT}/databases/(default)/documents/${path}`;
    const ask = async (path) => { try { const r = await fetch(doc(path), { headers: { Authorization: "Bearer " + t } }); try { await r.arrayBuffer(); } catch (_) {} return r.status; } catch (_) { return 0; } };
    // documents that do not exist, so nothing is read back: only whether the rules would allow it
    const mine = await ask(`data/users/${encodeURIComponent(p.user_id)}/push-check`);   // allowed only to that member
    if (mine !== 200 && mine !== 404) return null;                       // 401 = bad token, 403 = not this member
    const adm = await ask("emails/push-admin-check");               // nobody owns it: only organizers may read it
    const v = { uid: p.user_id, admin: adm === 404 || adm === 200, until: Math.min(p.exp * 1000, Date.now() + 20 * 60e3) };
    if (this.authCache.size > 300) this.authCache.clear();
    this.authCache.set(t, v);
    return v;
  }

  /* ---- delivery ---- */
  async queue(items) {                                 // items: [{endpoint, payload, ttl}]
    if (!items.length) return;
    const now = Date.now(), batch = {};
    items.forEach((it, i) => { batch[`out:${String(now).padStart(15, "0")}:${String(this.n++ % 1e6).padStart(6, "0")}:${i}`] = it; });
    const keys = Object.keys(batch);
    for (let i = 0; i < keys.length; i += 100) await this.ctx.storage.put(Object.fromEntries(keys.slice(i, i + 100).map((k) => [k, batch[k]])));
  }
  async deliver(sub, payload, ttl) {
    const st = await sendPush(sub.subscription, payload, await this.vapid(), this.subject(), { ttl: ttl || 86400 });
    if (st === 404 || st === 410) { await this.dropSub(sub.subscription.endpoint); return false; }   // the browser dropped it
    if (st < 200 || st >= 300) { console.warn("push failed", st); return false; }
    return true;
  }
  async dropSub(ep) {
    const jobs = [...(await this.list("job:" + ep + "\n")).keys()];
    await this.ctx.storage.delete(["sub:" + ep, ...jobs].slice(0, 128));
  }
  async flush(budget = BATCH) {
    const out = await this.ctx.storage.list({ prefix: "out:", limit: budget });
    let sent = 0;
    for (const [k, it] of out) {
      await this.ctx.storage.delete(k);
      const s = await this.ctx.storage.get("sub:" + it.endpoint);
      if (s && await this.deliver(s, it.payload, it.ttl)) sent++;
    }
    return sent;
  }

  /* ---- the alarm: due scheduled pushes, daily reminders, the outbox ---- */
  async collectDue(now) {
    const due = [];
    for (const [k, j] of await this.list("job:")) {
      if (j.at > now) continue;
      await this.ctx.storage.delete(k);
      const s = await this.ctx.storage.get("sub:" + j.endpoint);
      if (s && allowed(s, j.category)) due.push({ endpoint: j.endpoint, payload: { title: j.title || "Poke Pan", body: j.body || "", tag: j.tag, url: j.url || "./", category: j.category }, ttl: 6 * 3600 });
    }
    const today = jstDay(now);
    for (const [k, s] of await this.list("sub:")) {
      if (!s.remindTime || !allowed(s, "reminder") || s.reminded === today) continue;
      const t = nextRemind(s.remindTime, now - 15 * 60e3);               // due if its time was within the last 15 minutes
      if (t !== null && t <= now && jstDay(t) === today) {
        s.reminded = today; await this.ctx.storage.put(k, s);
        due.push({ endpoint: s.subscription.endpoint, payload: { title: "Poke Pan", body: "今日の英語、少しだけ触れておきましょう。", url: "./#record", category: "reminder", tag: "reminder" }, ttl: 3 * 3600 });
      }
    }
    return due;
  }
  async plan() {
    const now = Date.now();
    if ((await this.ctx.storage.list({ prefix: "out:", limit: 1 })).size) { await this.ctx.storage.setAlarm(now); return; }
    let next = Infinity;
    for (const j of (await this.list("job:")).values()) next = Math.min(next, j.at);
    for (const s of (await this.list("sub:")).values()) {
      if (!s.remindTime || !allowed(s, "reminder")) continue;
      const t0 = nextRemind(s.remindTime, now - 15 * 60e3);             // today's time just passed and not sent yet -> now
      if (t0 !== null && t0 <= now && jstDay(t0) === jstDay(now) && s.reminded !== jstDay(now)) { next = now; continue; }
      let t = nextRemind(s.remindTime, now); if (t !== null && s.reminded === jstDay(t)) t = nextRemind(s.remindTime, t + 60e3);
      if (t !== null) next = Math.min(next, t);
    }
    if (next === Infinity) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.max(next, now));
  }
  async alarm() {
    const now = Date.now();
    await this.queue(await this.collectDue(now));
    await this.flush();
    await this.plan();
  }

  /* ---- HTTP ---- */
  async fetch(req) {
    const url = new URL(req.url), p = url.pathname.replace(/\/+$/, "") || "/";
    if (req.method === "GET" && p === "/api/push/key") return json(200, { publicKey: (await this.vapid()).publicKey, auth: "firebase" });
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
    let body = {}; try { body = await req.json(); } catch (_) {}
    const me = await this.who(req);
    if (!me) return json(401, { error: "unauthorized" });

    if (p === "/api/push/admin-check") return me.admin ? json(200, { ok: true }) : json(403, { error: "forbidden" });
    if (p === "/api/push/send") {
      if (!me.admin) return json(403, { error: "forbidden" });
      const to = Array.isArray(body.to) ? new Set(body.to) : null, items = [];
      for (const s of (await this.list("sub:")).values()) {
        if (!allowed(s, body.category)) continue;
        if (body.excludeEndpoint && s.subscription.endpoint === body.excludeEndpoint) continue;
        if (to && !to.has(s.memberId)) continue;
        items.push({ endpoint: s.subscription.endpoint, payload: { title: clip(body.title, 200), body: clip(body.body, 1500), url: clip(body.url || "./", 300), category: body.category, tag: body.tag }, ttl: 86400 });
      }
      await this.queue(items);
      const sent = await this.flush();                // most go out right now; any rest a moment later from the alarm
      await this.plan();
      return json(200, { ok: true, sent: items.length, now: sent });
    }

    if (p === "/api/push/chat") {
      if (!me.uid) return json(403, { error: "forbidden" });
      const room = String(body.room || ""), mid = String(body.message || "");
      if (!/^[\w-]{1,120}$/.test(room) || !/^[\w-]{1,120}$/.test(mid)) return json(400, { error: "bad_request" });
      const key = room + "/" + mid;
      if (this.chatBusy.has(key)) return json(200, { ok: true, sent: 0, duplicate: true });
      this.chatBusy.add(key);
      try {
        const tok = bearer(req);
        const [m, r] = await Promise.all([this.fsGet(`chats/${room}/messages/${mid}`, tok), this.fsGet(`chats/${room}`, tok)]);
        if (!m || !r) return json(403, { error: "forbidden" });              // not a member of this chat, or the message is gone
        if (m.by !== me.uid) return json(403, { error: "not_your_message" });
        if (!(Date.now() - Number(m.at || 0) < 10 * 60e3)) return json(200, { ok: true, sent: 0, old: true });
        const sent = (await this.ctx.storage.get("chatsent")) || {};
        if (sent[key]) return json(200, { ok: true, sent: 0, duplicate: true });
        const prof = await this.fsGet(`profiles/${encodeURIComponent(me.uid)}`, tok);
        const name = clip((prof && prof.name) || "メンバー", 40);
        const title = r.type === "dm" ? name : `${name}（${clip(r.name || (room === "room_all" ? "全体チャット" : "グループ"), 40)}）`;
        const members = new Set(Array.isArray(r.members) ? r.members : []), items = [];
        for (const s of (await this.list("sub:")).values()) {
          if (!s.memberId || s.memberId === me.uid || !members.has(s.memberId) || !allowed(s, "chat")) continue;
          items.push({ endpoint: s.subscription.endpoint, payload: { title, body: m.audio ? `🎤 音声メッセージ（${Math.floor((+m.dur || 0) / 60)}:${String(Math.round(+m.dur || 0) % 60).padStart(2, "0")}）` : clip(m.text, 300), url: "./#room=" + room, category: "chat", tag: "chat-" + room }, ttl: 6 * 3600 });
        }
        sent[key] = Date.now();                        // never push the same message twice (keep the last 300)
        const keys = Object.keys(sent); if (keys.length > 300) keys.sort((a, b) => sent[a] - sent[b]).slice(0, keys.length - 300).forEach((k) => delete sent[k]);
        await this.ctx.storage.put("chatsent", sent);
        await this.queue(items);
        const now = await this.flush();
        await this.plan();
        return json(200, { ok: true, sent: items.length, now });
      } finally { this.chatBusy.delete(key); }
    }

    if (p === "/api/push/subscribe") {
      const sub = body.subscription;
      if (!sub || typeof sub.endpoint !== "string" || !/^https:\/\//.test(sub.endpoint) && !this.env.ALLOW_HTTP_ENDPOINTS || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return json(400, { error: "bad_subscription" });
      const prev = await this.ctx.storage.get("sub:" + sub.endpoint);
      await this.ctx.storage.put("sub:" + sub.endpoint, { subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, memberId: me.uid || body.memberId || null, prefs: body.prefs || {}, remindTime: body.remindTime || null, reminded: prev && prev.reminded || null });
      await this.plan();
      return json(200, { ok: true });
    }
    // everything below acts on one device's subscription: only its own member (or an organizer) may touch it
    const s = body.endpoint ? await this.ctx.storage.get("sub:" + body.endpoint) : null;
    const mineOk = s && (me.admin || !me.uid || s.memberId === me.uid);
    if (p === "/api/push/unsubscribe") {
      if (s && mineOk) await this.dropSub(body.endpoint);
      await this.plan();
      return json(200, { ok: true });
    }
    if (!s) return json(404, { error: "not_subscribed" });
    if (!mineOk) return json(403, { error: "forbidden" });
    if (p === "/api/push/prefs") {
      s.prefs = body.prefs || s.prefs; s.remindTime = body.remindTime || null;
      await this.ctx.storage.put("sub:" + body.endpoint, s); await this.plan();
      return json(200, { ok: true });
    }
    if (p === "/api/push/schedule") {
      const at = Number(body.at); if (!(at > 0)) return json(400, { error: "bad_time" });
      const tag = clip(body.tag || "", 120);
      const mine = await this.list("job:" + body.endpoint + "\n");
      if (!mine.has("job:" + body.endpoint + "\n" + tag) && mine.size >= 200) return json(429, { error: "too_many" });
      await this.ctx.storage.put("job:" + body.endpoint + "\n" + tag, { endpoint: body.endpoint, at, tag, title: clip(body.title, 200), body: clip(body.body, 1500), url: clip(body.url || "./", 300), category: body.category || (tag === "timer" ? "timer" : "notice") });
      await this.plan();
      return json(200, { ok: true });
    }
    if (p === "/api/push/cancel") {
      await this.ctx.storage.delete("job:" + body.endpoint + "\n" + clip(body.tag || "", 120));
      await this.plan();
      return json(200, { ok: true });
    }
    if (p === "/api/push/test") {
      const ok = await this.deliver(s, { title: "テスト通知", body: "Poke Pan のプッシュ通知はこのように届きます", url: "./#home", tag: "test" }, 600);
      return ok ? json(200, { ok: true }) : json(502, { error: "delivery_failed" });
    }
    return json(404, { error: "not_found" });
  }
}

export default {
  async fetch(req, env) {
    const p = new URL(req.url).pathname;
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (p === "/" || p === "") return json(200, { ok: true, service: "poke-pan-push" });
    if (!p.startsWith("/api/push/")) return json(404, { error: "not_found" });
    const hub = env.HUB.get(env.HUB.idFromName("main"));
    return hub.fetch(req);
  },
};
