/* Web Push with the Web Crypto API only (works in Cloudflare Workers and in Node 20+).
   - VAPID (RFC 8292): an ES256 JWT signed with this server's key, sent as "Authorization: vapid t=..., k=..."
   - message encryption (RFC 8291 / RFC 8188 "aes128gcm"), one record */
const enc = new TextEncoder();
export const b64u = {
  enc(buf) { const b = new Uint8Array(buf); let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); },
  dec(s) { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); s += "===".slice((s.length + 3) % 4); const b = atob(s); return Uint8Array.from(b, (c) => c.charCodeAt(0)); },
};
const concat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

/* a new VAPID key pair: the public key as the app needs it (base64url, 65-byte uncompressed point), the private key as a JWK */
export async function generateVapid() {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return { publicKey: b64u.enc(await crypto.subtle.exportKey("raw", kp.publicKey)), privateJwk: await crypto.subtle.exportKey("jwk", kp.privateKey) };
}

const jwtCache = new Map();
async function vapidHeader(endpoint, vapid, subject) {
  const aud = new URL(endpoint).origin, now = Math.floor(Date.now() / 1000);
  const c = jwtCache.get(aud);
  if (c && c.exp - now > 3600 && c.k === vapid.publicKey) return `vapid t=${c.jwt}, k=${vapid.publicKey}`;
  const exp = now + 12 * 3600;
  const h = b64u.enc(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const p = b64u.enc(enc.encode(JSON.stringify({ aud, exp, sub: subject })));
  const key = await crypto.subtle.importKey("jwk", vapid.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(h + "." + p)); // r||s, as JWS wants
  const jwt = `${h}.${p}.${b64u.enc(sig)}`;
  jwtCache.set(aud, { jwt, exp, k: vapid.publicKey });
  return `vapid t=${jwt}, k=${vapid.publicKey}`;
}

/* encrypt `text` for one browser subscription ({endpoint, keys:{p256dh, auth}}) */
export async function encryptPayload(text, subscription) {
  const uaPub = b64u.dec(subscription.keys.p256dh), auth = b64u.dec(subscription.keys.auth);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const prkKey = await hmac(auth, shared);
  const ikm = await hmac(prkKey, concat(enc.encode("WebPush: info\0"), uaPub, asPub, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(enc.encode(text), new Uint8Array([2]))));
  return concat(salt, new Uint8Array([0, 0, 16, 0]) /* record size 4096 */, new Uint8Array([asPub.length]), asPub, ct);
}

/* send one push; returns the push service's HTTP status (0 = network error) */
export async function sendPush(subscription, payload, vapid, subject, { ttl = 86400, urgency = "high" } = {}) {
  const body = await encryptPayload(JSON.stringify(payload), subscription);
  try {
    const r = await fetch(subscription.endpoint, {
      method: "POST",
      headers: {
        Authorization: await vapidHeader(subscription.endpoint, vapid, subject),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(ttl),
        Urgency: urgency,
      },
      body,
    });
    try { await r.arrayBuffer(); } catch (_) {}
    return r.status;
  } catch (e) {
    console.warn("push network error", e && e.message);
    return 0;
  }
}
