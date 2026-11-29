// Owner dashboard sign-in (/owner). Checks the owner code on the server and keeps the owner signed in
// with a signed, HttpOnly cookie. The code lives only in the OWNER_ACCESS_CODE environment variable
// (DESK_ACCESS_CODE is used when OWNER_ACCESS_CODE is not set). Never put the code in the repo.
//   GET  /api/owner                      200 { ok: true } when signed in, 401 when not, 503 when no code is set
//   POST /api/owner { action: "login", code }   sets the cookie
//   POST /api/owner { action: "logout" }        clears it
import { createHmac, timingSafeEqual } from "node:crypto";

export const COOKIE = "ag_owner";
const MAX_AGE_S = 90 * 24 * 60 * 60;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 8;
const failures = new Map();

const accessCode = (env) => String(env.OWNER_ACCESS_CODE || env.DESK_ACCESS_CODE || "");
// The cookie is signed with OWNER_COOKIE_SECRET. Without it, the code itself is the key, so changing the code
// signs everyone out.
const secret = (env) => String(env.OWNER_COOKIE_SECRET || "") || `owner:${accessCode(env)}`;

function equal(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
export const codeMatches = (given, expected) => Boolean(expected) && equal(given || "", expected);

export function sign(expiresAt, env) {
  return `${expiresAt}.${createHmac("sha256", secret(env)).update(`owner|${expiresAt}`).digest("base64url")}`;
}
export function verify(token, env, now = Date.now()) {
  const [exp, mac] = String(token || "").split(".");
  if (!exp || !mac || !/^\d+$/.test(exp) || Number(exp) < now || !accessCode(env)) return false;
  return equal(sign(exp, env), `${exp}.${mac}`);
}
export function readCookie(header, name = COOKIE) {
  for (const part of String(header || "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return "";
}
function clientKey(req) {
  return String(req.headers?.["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
}
export function throttled(key, now = Date.now()) {
  const e = failures.get(key);
  return Boolean(e && now - e.first <= FAILURE_WINDOW_MS && e.count >= MAX_FAILURES);
}
export function recordFailure(key, now = Date.now()) {
  const e = failures.get(key);
  if (!e || now - e.first > FAILURE_WINDOW_MS) failures.set(key, { first: now, count: 1 }); else e.count += 1;
  if (failures.size > 5000) failures.clear();
}
function readBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  const raw = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : req.body;
  try { return typeof raw === "string" && raw ? JSON.parse(raw) : {}; } catch { return {}; }
}
const cookieLine = (value, maxAge) => `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;

export default async function handler(req, res, { env = process.env, now = Date.now() } = {}) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  const configured = Boolean(accessCode(env));

  if (req.method === "GET") {
    if (!configured) return res.status(503).json({ ok: false, configured: false });
    return verify(readCookie(req.headers?.cookie), env, now) ? res.status(200).json({ ok: true }) : res.status(401).json({ ok: false });
  }
  if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).json({ ok: false }); }

  const body = readBody(req);
  if (body.action === "logout") { res.setHeader("Set-Cookie", cookieLine("", 0)); return res.status(200).json({ ok: true }); }
  if (body.action !== "login") return res.status(400).json({ ok: false });
  if (!configured) return res.status(503).json({ ok: false, configured: false });
  const key = clientKey(req);
  if (throttled(key, now)) return res.status(429).json({ ok: false, message: "Too many tries. Wait 15 minutes." });
  if (!codeMatches(String(body.code || "").trim(), accessCode(env))) { recordFailure(key, now); return res.status(401).json({ ok: false }); }
  failures.delete(key);
  res.setHeader("Set-Cookie", cookieLine(sign(now + MAX_AGE_S * 1000, env), MAX_AGE_S));
  return res.status(200).json({ ok: true });
}
