// Owner dashboard: sign-in API and the customer book.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import handler, { sign, verify, readCookie, COOKIE } from "../api/owner.js";
import { createBook, normalizePhone, smsHref, mailtoHref, thankYouMessage, orderFromReceipt, canThank, thankState, typePhone, splitName } from "../src/owner/book.mjs";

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

test("thank-you on the Paid screen: asked once, one tap when the yes is on file, never after STOP", () => {
  const store = new Map(), storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const book = createBook(storage);
  const order = (no) => orderFromReceipt({ no, at: "2026-11-30T16:00:00.000Z", paidBy: "Cash", total: 10, lines: [{ title: "Sterling Silver", weight: "10 g", amount: 10 }] });
  assert.equal(thankState(null, 2001), "ask", "a walk-in is asked for a phone and a yes");
  const noYes = book.save({ phone: "(713) 555-0144" }, order(2001));
  assert.equal(thankState(noYes, 2001), "ask", "a phone alone is not a yes");
  // sending from the Paid screen: one save sets the yes, attaches the sale, and the thank-you goes on record
  const c = book.save({ id: noYes.id, phone: "7135550144", ok_text: true, lang: "en" }, order(2001));
  assert.equal(book.all().length, 1); assert.equal(c.orders.length, 1); assert.ok(c.consent_at && c.consent_version);
  assert.equal(thankState(c, 2001), "ready");
  assert.match(decodeURIComponent(smsHref(c)), /^sms:\+17135550144\?&body=.*agrefining\.com\/r Reply STOP to opt out\.$/);
  assert.match(decodeURIComponent(smsHref({ ...c, lang: "es" })), /agrefining\.com\/resena Responda STOP/);
  assert.match(thankYouMessage({ first: "", phone: c.phone }), /AG Refining, friend\./, "no name on the sale still reads well");
  const sent = book.markThanked(c.id, 2001, "sms-own-phone");
  assert.equal(thankState(sent, 2001), "sent", "never twice for one receipt");
  assert.equal(thankState(sent, 2002), "ready", "their next sale is one tap");
  assert.equal(book.markThanked(c.id, 2001, "sms-own-phone").thanks.length, 1, "a second tap does not add a second record");
  book.stop(c.id);
  assert.equal(thankState(book.get(c.id), 2002), "off", "never offered after STOP");
  assert.equal(thankState(book.get(c.id), 2001), "off");
  // the same words and the same link for everyone: nothing in the message depends on the sale or the customer's history
  assert.equal(thankYouMessage({ first: "A" }).replace("A.", ""), thankYouMessage({ first: "B" }).replace("B.", ""));
});

test("phone field: sets itself as he types", () => {
  assert.equal(typePhone(""), ""); assert.equal(typePhone("7"), "(7"); assert.equal(typePhone("713"), "(713");
  assert.equal(typePhone("7135"), "(713) 5"); assert.equal(typePhone("713555"), "(713) 555"); assert.equal(typePhone("7135550"), "(713) 555-0");
  assert.equal(typePhone("7135550144"), "(713) 555-0144");
  assert.equal(typePhone("17135550144"), "(713) 555-0144", "a leading 1 is dropped");
  assert.equal(typePhone("+1 713.555.0144"), "(713) 555-0144"); assert.equal(typePhone("713555014499"), "(713) 555-0144", "ten digits at most");
  assert.equal(typePhone("(713) "), "(713", "Backspace over the bracket takes it away");
  assert.equal(normalizePhone(typePhone("7135550144")), "7135550144");
});

test("owner guide: the thank-you hint follows the same retire rule", () => {
  const guide = readFileSync(new URL("../src/owner/guide.mjs", import.meta.url), "utf8");
  assert.match(guide, /"print", "thank", "nextCustomer"\]/, "the hint sits between Print and Next Customer");
  assert.match(guide, /"Tap Text Thank You", "thank"/);
  const html = readFileSync(new URL("../src/owner/index.html", import.meta.url), "utf8"), owner = readFileSync(new URL("../src/owner/owner.mjs", import.meta.url), "utf8");
  assert.ok(html.indexOf('id="printBtn"') < html.indexOf('id="thankSlot"') && html.indexOf('id="thankSlot"') < html.indexOf('id="nextCustomer"'), "Print, then the thank-you, then Next Customer");
  assert.match(html, /Text Them A Thank You/);
  assert.match(owner, /One thank-you text with a review link\. Reply STOP to opt out\. Msg &amp; data rates may apply\./);
  assert.equal(/fetch\([^)]*(sms|twilio|message)/i.test(owner), false, "no server text: only the sms: link from his own phone");
});

test("owner files: no em dashes, no pills, no Stage, noindex", () => {
  for (const f of ["index.html", "owner.mjs", "owner.css", "sale.mjs", "sale.css", "base.css", "polish.css", "visual.css", "art.css", "flow.css", "easy.css", "calm.css", "margin.css", "home.css", "setup.css", "thanks.css", "setup.mjs", "margins.mjs", "sound.mjs", "guide.css", "guide.mjs", "icons.mjs", "art.mjs", "book.mjs", "pdf.mjs"]) {
    const s = readFileSync(new URL(`../src/owner/${f}`, import.meta.url), "utf8");
    assert.equal(/\u2014/.test(s), false, f);
    assert.equal(/class="[^"]*\b(pill|badge)\b/.test(s), false, f);
  }
  const sale = readFileSync(new URL("../src/owner/sale.mjs", import.meta.url), "utf8");
  assert.equal(/stage/i.test(sale), false, "Stage mode is gone");
  assert.match(sale, /DEFAULT_MATERIAL: "sterling"/);
  assert.match(readFileSync(new URL("../src/owner/index.html", import.meta.url), "utf8"), /<meta name="robots" content="noindex, nofollow">/);
});
