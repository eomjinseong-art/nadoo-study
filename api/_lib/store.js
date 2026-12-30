// Shared helpers for the study checklist API. Files under api/_lib are not routes.
// Every Redis key starts with "nadoo-study:" so a shared database is left alone.
const crypto = require("crypto");
const curriculum = require("../../data/curriculum.json");

const PREFIX = "nadoo-study:";
const PROGRESS_KEY = PREFIX + "progress";
const HISTORY_KEY = PREFIX + "progress:history";
const HISTORY_MAX = 50;
const LOGIN_FAIL_PREFIX = PREFIX + "loginfail:";
const SESSION_SECRET_KEY = PREFIX + "session-secret";
const COOKIE_NAME = "ns_session";
const SESSION_MAX_AGE = 400 * 24 * 60 * 60;
const MAX_FAILS = 10;
const WINDOW_SEC = 15 * 60;

const TOPIC_IDS = new Set();
for (const track of curriculum.tracks) {
  for (const level of track.levels) {
    for (const topic of level.topics) TOPIC_IDS.add(topic.id);
  }
}

const CAS_SCRIPT = [
  "local cur = redis.call('GET', KEYS[1])",
  "if (cur == false and ARGV[1] == '') or cur == ARGV[1] then",
  "  if cur then",
  "    redis.call('LPUSH', KEYS[2], cur)",
  "    redis.call('LTRIM', KEYS[2], 0, tonumber(ARGV[3]) - 1)",
  "  end",
  "  redis.call('SET', KEYS[1], ARGV[2])",
  "  return 1",
  "end",
  "return 0",
].join("\n");

function redisConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

function studyPin() {
  const pin = String(process.env.STUDY_PIN || "").trim();
  return /^\d{4,12}$/.test(pin) ? pin : null;
}

function writesConfigured() {
  return Boolean(redisConfig() && studyPin());
}

async function redis(cfg, command) {
  const r = await fetch(cfg.url, {
    method: "POST",
    headers: { Authorization: "Bearer " + cfg.token, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.error) throw new Error("redis error");
  return data.result;
}

function sanitizeItems(input) {
  const out = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  for (const key of Object.keys(input)) {
    if (!TOPIC_IDS.has(key)) continue;
    const item = input[key];
    if (!item || typeof item !== "object") continue;
    const t = Number(item.t);
    if (!Number.isFinite(t) || t < 0) continue;
    out[key] = { done: Boolean(item.done), t: Math.floor(t) };
  }
  return out;
}

async function readProgress(cfg) {
  const raw = await redis(cfg, ["GET", PROGRESS_KEY]);
  if (!raw) return { raw: "", items: {}, updatedAt: 0 };
  let doc;
  try {
    doc = JSON.parse(raw);
  } catch (e) {
    doc = { items: {}, updatedAt: 0 };
  }
  return { raw, items: sanitizeItems(doc.items), updatedAt: Number(doc.updatedAt) || 0 };
}

async function updateProgress(cfg, update) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const cur = await readProgress(cfg);
    const next = update(cur.items);
    if (JSON.stringify(next) === JSON.stringify(cur.items) && cur.raw) {
      return { items: cur.items, updatedAt: cur.updatedAt };
    }
    const updatedAt = Date.now();
    const value = JSON.stringify({ items: next, updatedAt });
    const ok = await redis(cfg, ["EVAL", CAS_SCRIPT, "2", PROGRESS_KEY, HISTORY_KEY, cur.raw, value, String(HISTORY_MAX)]);
    if (Number(ok) === 1) return { items: next, updatedAt };
  }
  throw new Error("busy");
}

function b64url(buf) {
  return Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function fromB64url(s) {
  return Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

async function sessionSecret(cfg) {
  const existing = await redis(cfg, ["GET", SESSION_SECRET_KEY]);
  if (existing && String(existing).length >= 32) return String(existing);
  const fresh = crypto.randomBytes(32).toString("hex");
  await redis(cfg, ["SET", SESSION_SECRET_KEY, fresh, "NX"]);
  const stored = await redis(cfg, ["GET", SESSION_SECRET_KEY]);
  return stored && String(stored).length >= 32 ? String(stored) : null;
}

function signSession(secret) {
  const now = Math.floor(Date.now() / 1000);
  const payload = b64url(JSON.stringify({ v: 1, iat: now, exp: now + SESSION_MAX_AGE }));
  const sig = b64url(crypto.createHmac("sha256", secret).update(payload).digest());
  return payload + "." + sig;
}

function readCookie(req, name) {
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

async function isAuthed(req, cfg) {
  const token = readCookie(req, COOKIE_NAME);
  if (!token || !cfg) return false;
  const secret = await sessionSecret(cfg);
  if (!secret) return false;
  const dot = token.indexOf(".");
  if (dot < 1) return false;
  const payload = token.slice(0, dot);
  const sig = fromB64url(token.slice(dot + 1));
  const want = crypto.createHmac("sha256", secret).update(payload).digest();
  if (sig.length !== want.length || !crypto.timingSafeEqual(sig, want)) return false;
  try {
    const data = JSON.parse(fromB64url(payload).toString("utf8"));
    return data.v === 1 && Number(data.exp) > Date.now() / 1000;
  } catch (e) {
    return false;
  }
}

function cookieSecure(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "");
  return proto === "https" || Boolean(process.env.VERCEL);
}

function sessionCookie(req, token) {
  const parts = [
    COOKIE_NAME + "=" + token,
    "Path=/",
    "Max-Age=" + SESSION_MAX_AGE,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (cookieSecure(req)) parts.push("Secure");
  return parts.join("; ");
}

function clearCookie(req) {
  const parts = [COOKIE_NAME + "=", "Path=/", "Max-Age=0", "HttpOnly", "SameSite=Lax"];
  if (cookieSecure(req)) parts.push("Secure");
  return parts.join("; ");
}

function clientIp(req) {
  const h = req.headers;
  const raw = h["x-vercel-forwarded-for"] || h["x-real-ip"] || h["x-forwarded-for"] || "";
  const ip = String(raw).split(",")[0].trim() || "unknown";
  return ip.replace(/[^0-9a-fA-F:.]/g, "").slice(0, 64) || "unknown";
}

function sameOriginWrite(req) {
  const site = req.headers["sec-fetch-site"];
  if (site) return site === "same-origin" || site === "none";
  const origin = req.headers.origin;
  return Boolean(origin) && origin !== "null";
}

function pinMatches(given, expected) {
  const left = crypto.createHash("sha256").update(String(given)).digest();
  const right = crypto.createHash("sha256").update(String(expected)).digest();
  return crypto.timingSafeEqual(left, right);
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") return JSON.parse(req.body || "{}");
    if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString("utf8") || "{}");
    return req.body;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new Error("too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function send(res, status, obj, headers) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  for (const [key, value] of Object.entries(headers || {})) res.setHeader(key, value);
  res.end(JSON.stringify(obj));
}

module.exports = {
  PREFIX,
  LOGIN_FAIL_PREFIX,
  MAX_FAILS,
  WINDOW_SEC,
  TOPIC_IDS,
  redisConfig,
  studyPin,
  writesConfigured,
  redis,
  readProgress,
  updateProgress,
  sessionSecret,
  signSession,
  isAuthed,
  sessionCookie,
  clearCookie,
  clientIp,
  sameOriginWrite,
  pinMatches,
  readBody,
  send,
};
