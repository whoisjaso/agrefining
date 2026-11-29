// Owner dashboard: sign-in API and the customer book.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import handler, { sign, verify, readCookie, COOKIE } from "../api/owner.js";
import { createBook, normalizePhone, smsHref, mailtoHref, thankYouMessage, orderFromReceipt, canThank, splitName } from "../src/owner/book.mjs";

const CODE = `test-${Math.random().toString(36).slice(2)}`;
const env = { OWNER_ACCESS_CODE: CODE, OWNER_COOKIE_SECRET: "unit-test-secret" };
function call(req, opts = {}) {
  const out = { status: 200, headers: {}, body: null };
  const res = { setHeader(k, v) { out.headers[k.toLowerCase()] = v; return res; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
  return handler({ headers: {}, socket: { remoteAddress: opts.ip || "1.1.1.1" }, ...req }, res, { env, ...opts }).then(() => out);
}

test("owner API: 503 when no code is set, 401 without a cookie", async () => {
  const none = await call({ method: "GET" }, { env: {} });
  assert.equal(none.status, 503);
  const locked = await call({ method: "GET" });
  assert.equal(locked.status, 401);
  assert.equal(locked.headers["cache-control"], "no-store");
});

test("owner API: right code sets a signed HttpOnly cookie that opens the session", async () => {
  const bad = await call({ method: "POST", body: { action: "login", code: "nope" } });
  assert.equal(bad.status, 401);
  const ok = await call({ method: "POST", body: { action: "login", code: CODE } });
  assert.equal(ok.status, 200);
  const cookie = ok.headers["set-cookie"];
  assert.match(cookie, /^ag_owner=\d+\.[\w-]+; Path=\/; Max-Age=\d+; HttpOnly; Secure; SameSite=Strict$/);
  const token = readCookie(cookie.split(";")[0]);
  const me = await call({ method: "GET", headers: { cookie: `${COOKIE}=${token}` } });
  assert.equal(me.status, 200);
  const forged = await call({ method: "GET", headers: { cookie: `${COOKIE}=${token.split(".")[0]}.forged` } });
  assert.equal(forged.status, 401);
  const out = await call({ method: "POST", body: { action: "logout" } });
  assert.match(out.headers["set-cookie"], /Max-Age=0/);
});

test("owner API: falls back to DESK_ACCESS_CODE, cookies expire, failures are throttled", async () => {
  const deskEnv = { DESK_ACCESS_CODE: CODE };
  assert.equal((await call({ method: "POST", body: { action: "login", code: CODE } }, { env: deskEnv })).status, 200);
  assert.equal(verify(sign(Date.now() - 1, env), env), false);
  assert.equal(verify(sign(Date.now() + 60000, env), { ...env, OWNER_COOKIE_SECRET: "other" }), false);
  for (let i = 0; i < 8; i++) await call({ method: "POST", body: { action: "login", code: "x" } }, { ip: "9.9.9.9" });
  assert.equal((await call({ method: "POST", body: { action: "login", code: CODE } }, { ip: "9.9.9.9" })).status, 429);
});

function memory() { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; }
const receipt = { no: 1001, at: "2026-11-28T20:00:00.000Z", customer: "Sample Customer 1", paidBy: "Cash", total: 412.5,
  lines: [{ title: "Sterling Silver", purity: "Sterling .925", weight: "500.0 Grams", amount: 412.5 }],
  private: { melt: 600, ret: 560, spread: 147.5, pct: 0.26 } };

test("book: phone normalizing, names, links", () => {
  assert.equal(normalizePhone("(713) 555-0101"), "7135550101");
  assert.equal(normalizePhone("+1 713 555 0101"), "7135550101");
  assert.equal(normalizePhone("555-0101"), "");
  assert.deepEqual(splitName("Walk-In Customer"), { first: "", last: "" });
  const c = { first: "Sample", phone: "7135550101", email: "sample@example.com", lang: "en" };
  assert.match(smsHref(c), /^sms:\+17135550101\?&body=Thank%20you%20for%20selling/);
  assert.match(thankYouMessage(c), /agrefining\.com\/r Reply STOP to opt out\.$/);
  assert.match(thankYouMessage(c, "es"), /agrefining\.com\/resena Responda STOP/);
  assert.match(mailtoHref(c), /^mailto:sample%40example\.com\?subject=Thank%20You%20From%20AG%20Refining&body=/);
});

test("book: saves by phone, one order per receipt, never the private margin", () => {
  const book = createBook(memory());
  const order = orderFromReceipt(receipt);
  assert.equal(order.total_cents, 41250);
  assert.equal(JSON.stringify(order).includes("spread"), false);
  const a = book.save({ first: "Sample", last: "Customer 1", phone: "(713) 555-0101", ok_text: true }, order);
  const b = book.save({ first: "Sample", phone: "713-555-0101" }, order);
  assert.equal(a.id, b.id);
  assert.equal(book.all().length, 1);
  assert.equal(book.get(a.id).orders.length, 1);
  assert.equal(book.byReceipt(1001).id, a.id);
  const c = book.get(a.id);
  assert.equal(c.photo_url, null); assert.equal(c.account_status, "guest"); assert.equal(c.member_id, null);
  assert.ok(c.consent_at);
  assert.ok(canThank(c));
  assert.ok(book.markThanked(a.id, "1001", "sms-own-phone").thanks.length === 1);
  book.stop(a.id);
  assert.equal(canThank(book.get(a.id)), false);
  assert.equal(book.markThanked(a.id, "1001", "sms-own-phone"), null);
  assert.match(book.exportCsv(), /"Sample Customer 1","\(713\) 555-0101"/);
});

test("owner files: no em dashes, no pills, no Stage, noindex", () => {
  for (const f of ["index.html", "owner.mjs", "owner.css", "sale.mjs", "sale.css", "base.css", "polish.css", "visual.css", "art.css", "flow.css", "easy.css", "calm.css", "margin.css", "home.css", "setup.css", "setup.mjs", "margins.mjs", "sound.mjs", "guide.css", "guide.mjs", "icons.mjs", "art.mjs", "book.mjs", "pdf.mjs"]) {
    const s = readFileSync(new URL(`../src/owner/${f}`, import.meta.url), "utf8");
    assert.equal(/\u2014/.test(s), false, f);
    assert.equal(/class="[^"]*\b(pill|badge)\b/.test(s), false, f);
  }
  const sale = readFileSync(new URL("../src/owner/sale.mjs", import.meta.url), "utf8");
  assert.equal(/stage/i.test(sale), false, "Stage mode is gone");
  assert.match(sale, /DEFAULT_MATERIAL: "sterling"/);
  assert.match(readFileSync(new URL("../src/owner/index.html", import.meta.url), "utf8"), /<meta name="robots" content="noindex, nofollow">/);
});
