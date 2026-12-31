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
  assert.match(book.exportCsv(), /"Sample Customer 1","","\(713\) 555-0101"/);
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

test("metals: market value is $/oz x troy ounces of pure metal, payout is that times the percentage", async () => {
  const { marketValue, priceTicket, toGrams, fineOf, describeItem, clampPct, GRAMS_PER_OZT, COINS, PURITIES } = await import("../src/owner/metals.mjs");
  const spot = { gold: 3600, silver: 40, platinum: 1200, palladium: 900 };
  assert.equal(marketValue({ metal: "gold", purity: "au14", amount: "10", unit: "g" }, spot), Math.round(10 / GRAMS_PER_OZT * 0.585 * 3600 * 100) / 100);
  assert.equal(marketValue({ metal: "silver", purity: "ag999", amount: "1", unit: "ozt" }, spot), 39.96);
  assert.equal(toGrams(1, "dwt"), 1.55517384); assert.equal(toGrams(1, "lb"), 453.59237);
  // a coin preset carries its own purity; the weight is what is paid on
  assert.deepEqual(fineOf({ coin: "quarter90", amount: "25", unit: "g" }), { metal: "silver", fine: 0.9, label: "Coin Silver .900" });
  assert.equal(COINS.find((c) => c.id === "dime90").grams, 2.5);
  // To Be Determined has no value until the lab says
  assert.equal(marketValue({ metal: "gold", tbd: true, amount: "50", unit: "g" }, spot), 0);
  assert.equal(describeItem({ metal: "gold", tbd: true, amount: "42.5", unit: "g", description: "Dental Scrap" }).purity, "Gold, To Be Determined");
  const t = priceTicket([{ metal: "gold", purity: "au18", amount: "20", unit: "g" }, { metal: "silver", purity: "ag925", amount: "100", unit: "g" }], spot, 75);
  assert.equal(t.pay, Math.round(t.lines.reduce((a, l) => a + Math.round(l.value * 75) / 100, 0) * 100) / 100);
  assert.equal(t.margin, Math.round((t.value - t.pay) * 100) / 100); assert.equal(t.ready, true);
  assert.equal(priceTicket([{ metal: "gold", tbd: true, amount: "5", unit: "g" }], spot, 70).ready, false, "a ticket with a To Be Determined item cannot be paid");
  assert.equal(clampPct(0), 1); assert.equal(clampPct(150), 100); assert.equal(clampPct(82.55), 82.6);
  assert.deepEqual([...new Set(PURITIES.map((p) => p.metal))], ["gold", "silver", "platinum", "palladium"]);
});

test("spot API: ?metals=all gives gold, silver, platinum and palladium with the day's direction; the plain call is unchanged", async () => {
  const { fetchAllMetals } = await import("../api/spot.js");
  const fake = async (url) => ({ ok: true, json: async () => url.includes("gold-api")
    ? { price: { XAU: 3600, XAG: 40, XPT: 1200, XPD: 900 }[url.split("/").pop()], updatedAt: "2026-11-30T20:00:00Z" }
    : { chart: { result: [{ meta: { regularMarketChangePercent: { "GC%3DF": 0.84, "SI%3DF": -0.5, "PL%3DF": 0, "PA%3DF": null }[url.match(/chart\/([^?]+)/)[1]], regularMarketPrice: 901, previousClose: 890 } }] } } });
  const all = await fetchAllMetals(fake);
  assert.deepEqual(Object.keys(all.metals), ["gold", "silver", "platinum", "palladium"]);
  assert.equal(all.metals.gold.price, 3600); assert.equal(all.metals.gold.direction, "up");
  assert.equal(all.metals.silver.direction, "down"); assert.equal(all.metals.platinum.direction, "flat");
  assert.equal(all.metals.palladium.changePct, 1.24, "falls back to the previous close when the percent is missing");
  assert.equal(all.unit, "USD per troy ounce");
});

test("receipt email: the signed-in owner can send /owner receipts and tickets; the desk still needs its code", async () => {
  const receiptHandler = (await import("../api/receipt.js")).default;
  const saved = { ...process.env };
  Object.assign(process.env, { RESEND_API_KEY: "test", OWNER_ACCESS_CODE: CODE, OWNER_COOKIE_SECRET: env.OWNER_COOKIE_SECRET }); delete process.env.DESK_ACCESS_CODE;
  try {
    const pdf = Buffer.from("%PDF-1.4 test").toString("base64"), sent = [];
    const send = (headers, body) => { const out = { status: 200, body: null }; const res = { setHeader() { return res; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
      return receiptHandler({ method: "POST", headers, socket: {}, body }, res, { fetchImpl: async (u, o) => { sent.push(JSON.parse(o.body)); return { ok: true }; } }).then(() => out); };
    const cookie = `${COOKIE}=${sign(Date.now() + 60000, env)}`;
    const ok = await send({ cookie }, { to: "seller@example.com", name: "Sample Seller", receiptNo: "AG-1001", total: "$629.51", pdfBase64: pdf });
    assert.equal(ok.status, 200); assert.match(sent[0].subject, /receipt AG-1001/); assert.equal(sent[0].attachments[0].filename, "AG-Refining-Receipt-AG-1001.pdf");
    const tk = await send({ cookie }, { to: "seller@example.com", name: "Sample Seller", receiptNo: "AG-1002", kind: "ticket", pdfBase64: pdf });
    assert.equal(tk.status, 200); assert.match(sent[1].subject, /assay ticket AG-1002/);
    const anon = await send({}, { to: "seller@example.com", receiptNo: "AG-1001", pdfBase64: pdf });
    assert.equal(anon.status, 503, "without the owner cookie or the desk code, nothing is sent");
  } finally { for (const k of ["RESEND_API_KEY", "OWNER_ACCESS_CODE", "OWNER_COOKIE_SECRET"]) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

test("owner: Home is Start a Sale, Customers, Leads and Questions, thank-you texts are off until turned on, and the consent line is kept", () => {
  const html = readFileSync(new URL("../src/owner/index.html", import.meta.url), "utf8"), data = readFileSync(new URL("../src/owner/data.mjs", import.meta.url), "utf8");
  const home = html.slice(html.indexOf('data-screen-panel="home"'), html.indexOf("</main>", html.indexOf('data-screen-panel="home"')));
  assert.deepEqual([...home.matchAll(/<span class="o-home-title"[^>]*>([^<]+)<\/span>/g)].map((m) => m[1]), ["Start a Sale", "Customers", "Leads", "Questions"]);
  assert.equal(/id="priceBar"|class="o-prices"/.test(html), false, "no four-metal price bar on /owner");
  assert.match(html, /id="progress" role="progressbar"/, "the sale has a progress bar");
  const sale = readFileSync(new URL("../src/owner/sale.mjs", import.meta.url), "utf8");
  assert.match(sale, /navigator\.vibrate/, "finished steps buzz where the device can");
  assert.match(sale, /First Name[\s\S]*Last Name/, "the new customer page asks First Name, then Last Name");
  assert.equal(/My Money|Espa/.test(html), false, "no money tab, no language toggle");
  assert.match(data, /thanks: false/);
  assert.match(html, /One thank-you text with a review link\. Reply STOP to opt out\. Msg &amp; data rates may apply\./);
  for (const f of ["owner.mjs", "sale.mjs", "actions.mjs"]) assert.equal(/fetch\([^)]*(sms|twilio)/i.test(readFileSync(new URL(`../src/owner/${f}`, import.meta.url), "utf8")), false, "texts only from his own phone");
});

test("owner files: no em dashes, no pills, no Stage, noindex", () => {
  for (const f of ["index.html", "app.css", "owner.mjs", "sale.mjs", "actions.mjs", "data.mjs", "metals.mjs", "prices.mjs", "receipt.mjs", "pdf.mjs", "book.mjs", "sound.mjs"]) {
    const s = readFileSync(new URL(`../src/owner/${f}`, import.meta.url), "utf8");
    assert.equal(s.includes(String.fromCharCode(0x2014)), false, f);
    assert.equal(/class="[^"]*\b(pill|badge)\b/.test(s), false, f);
    assert.equal(/stage mode/i.test(s), false, f);
  }
  assert.match(readFileSync(new URL("../src/owner/index.html", import.meta.url), "utf8"), /<meta name="robots" content="noindex, nofollow">/);
});

test("Other silver fineness survives a saved ticket and drives payout and receipt", async () => {
  const { silverPurity, priceTicket, describeItem } = await import("../src/owner/metals.mjs");
  for (const bad of ["", "0", "-.1", ".00001", "1.01", "875", "1e-1", "abc"]) assert.equal(silverPurity(bad), null);
  assert.equal(silverPurity("0,875"), silverPurity(".875"));
  const item = JSON.parse(JSON.stringify({ metal: "silver", purity: silverPurity(".875"), amount: "1", unit: "ozt" }));
  const ticket = priceTicket([item], { silver: 40 }, 80);
  assert.equal(ticket.ready, true);
  assert.equal(ticket.pay, 28);
  assert.equal(describeItem(item).purity, "Silver .875");
  assert.equal(priceTicket([{ ...item, metal: "gold" }], { gold: 1000 }, 80).ready, false);
});

test("owner receipt: ink bounds ignore canvas padding and preserve separate strokes", async () => {
  const { signatureInk } = await import("../src/owner/receipt.mjs");
  const strokes = [[110, 50, 120, 70], [100, 80, 210, 60]];
  const ink = signatureInk({ w: 900, h: 300, strokes: [...strokes, [0, 0]] });
  assert.deepEqual(ink, { strokes, left: 100, top: 50, bottom: 80, width: 110, height: 30 });
  assert.equal(signatureInk({ strokes: [] }), null);
});

test("owner receipt: eight items, long dates and metal names on one Letter page", async () => {
  const { buildReceiptPdf } = await import("../src/owner/pdf.mjs");
  const { receiptHTML } = await import("../src/owner/receipt.mjs");
  const ring = { title: "Ring", purity: "14K Gold", weight: "8 Grams", amount: 100 };
  const sale = { no: 1048, at: "2026-12-16T20:42:00Z", customer: "Sample Seller", phone: "7135550144",
    lines: [...Array(6).fill(ring), { ...ring, title: "Gold Ring" }, { ...ring, title: "Chain", purity: "Sterling .925" }],
    paid: true, total: 800, prices: { gold: 3600, silver: 40 } };
  const pdf = await buildReceiptPdf(sale).text();
  assert.equal(pdf.match(/\/MediaBox \[0 0 612 792\]/g)?.length, 1);
  for (const output of [pdf, receiptHTML(sale)]) {
    assert.equal(output.match(/December 16, 2026/g)?.length, 2);
    assert.equal(output.match(/Gold Ring/g)?.length, 7);
    assert.doesNotMatch(output, /Gold Gold/);
    assert.match(output, /Silver Chain/);
    assert.match(output, /dennis@agrefining\.com/);
  }
});

test("receipt and assay emails share the banner and keep payment language separate", async () => {
  const { receiptEmail } = await import("../api/receipt.js");
  for (const ticket of [false, true]) {
    const receiptNo = "AG-261217-ABCD";
    const email = receiptEmail({ name: "Ruth Ames", receiptNo, total: "$142.75", ticket });
    assert.equal((email.html.match(/<img /g) || []).length, 1);
    assert.match(email.html, /<td bgcolor="#102a43"[^>]*><img src="https:\/\/www\.agrefining\.com\/assets\/v2\/email-header-1200x400\.jpg"[^>]*alt="AG Refining"/);
    assert.match(email.html, /href="tel:\+12818982719"/);
    assert.doesNotMatch(email.html, /<style|class="/);
    for (const body of [email.html, email.text]) {
      assert.ok(body.includes(receiptNo) && body.includes("Hello Ruth,") && body.includes("Dennis Stevens"));
      assert.match(body, ticket ? /Your Assay Ticket/ : /Your Receipt/);
      assert.match(body, ticket ? /assay intake ticket PDF is attached/ : /receipt PDF is attached/);
      if (ticket) {
        assert.match(body, /We will call with the lab result and the payout before any payment is made\./);
        assert.doesNotMatch(body, /Amount Paid|\$142\.75/);
      } else {
        assert.match(body, /Amount Paid[\s\S]*\$142\.75/);
        assert.doesNotMatch(body, /more silver|lab result/);
      }
    }
  }
});

test("silver oxide batteries: bought by the pound at the silver price, less what he keeps", async () => {
  const { purityById, PURITIES, BATTERY_KEEP, batteryPrice, marketValue, priceTicket, describeItem } = await import("../src/owner/metals.mjs");
  assert.equal(BATTERY_KEEP, 10);
  assert.deepEqual(PURITIES.filter((p) => p.byPound).map((p) => p.id), ["agbattery"], "no other metal is priced by the pound");
  assert.equal(purityById("agbattery").names, "Silver Oxide Battery");
  const lot = (amount, unit) => JSON.parse(JSON.stringify({ metal: "silver", purity: "agbattery", description: "Silver Oxide Battery", amount, unit }));
  const pay = (item, silver, keep) => { const t = priceTicket([item], { silver }, 70, keep); assert.equal(t.margin, Math.round((t.value - t.pay) * 100) / 100); return t; };
  // the worked example at $40/oz: a pound is $40, he keeps $10, they get $30
  let t = pay(lot("1", "lb"), 40); assert.deepEqual([t.value, t.pay, t.margin, t.ready], [40, 30, 10, true]);
  t = pay(lot("250", "g"), 40); assert.deepEqual([t.value, t.pay, t.margin], [22.05, 16.53, 5.52]);
  assert.equal(pay(lot("453.59237", "g"), 40).pay, 30, "grams and pounds agree"); assert.equal(marketValue(lot("2", "lb"), { silver: 40 }), 80);
  // the $10 is flat, whatever silver does, and a low price never pays less than nothing
  for (const [silver, pays] of [[75.5, 65.5], [40.37, 30.37], [20, 10], [10.01, 0.01], [10, 0], [8.4, 0], [0.5, 0], [0, 0]]) { const r = pay(lot("1", "lb"), silver); assert.equal(r.pay, pays, `silver ${silver}`); assert.ok(r.pay >= 0 && r.margin >= 0); }
  assert.equal(pay(lot("1", "lb"), undefined).pay, 0, "no silver price, no payout");
  // his own amount for one sale, held between nothing and the whole price
  assert.equal(pay(lot("1", "lb"), 40, 15).pay, 25); assert.equal(pay(lot("1", "lb"), 40, 0).pay, 40);
  assert.deepEqual(batteryPrice(40, 99), { price: 40, keep: 40, pays: 0 }); assert.deepEqual(batteryPrice(40, -5), { price: 40, keep: 0, pays: 40 });
  // the percent he keeps on metal never touches a battery, and a battery never touches metal
  const sterling = { metal: "silver", purity: "ag925", amount: "10", unit: "ozt" };
  assert.equal(priceTicket([lot("1", "lb")], { silver: 40 }, 25).pay, 30);
  const mixed = priceTicket([sterling, lot("2", "lb")], { silver: 40 }, 70);
  assert.deepEqual(mixed.lines.map((l) => l.pay), [259, 60]); assert.equal(mixed.pay, 319); assert.equal(priceTicket([sterling], { silver: 40 }, 70).pay, 259);
  assert.deepEqual(describeItem(lot("2", "lb"), 30), { title: "Silver Oxide Battery", purity: "Silver Oxide", weight: "2 Pounds at $30.00/lb" });
  assert.equal(describeItem(lot("2", "lb")).weight, "2 Pounds");
});

test("customer list PDF: every customer on it, more pages when the book is long, no margins", async () => {
  const { buildCustomerListPdf } = await import("../src/owner/pdf.mjs");
  const rows = Array.from({ length: 60 }, (_, i) => ({ name: `Sample Customer ${i + 1}`, business: i % 3 ? "" : "Sample Dental Laboratory And Restoration Studio Of Southeast Houston", phone: "(713) 555-0101", email: i % 2 ? "" : `averyveryverylongsampleaddress${i}@sampledentallaboratory.example.com`, visits: i, last: i ? "Dec 21, 2026" : "", paid: "$1,250.00" }));
  const blob = buildCustomerListPdf(rows, "December 21, 2026"), pdf = Buffer.from(await blob.arrayBuffer()).toString("latin1");
  assert.equal(blob.type, "application/pdf"); assert.match(pdf, /^%PDF-1\.4/); assert.match(pdf, /%%EOF$/);
  for (const row of rows) assert.ok(pdf.includes(`(${row.name}) Tj`), row.name);
  const pages = Number(pdf.match(/\/Count (\d+)/)[1]);
  assert.ok(pages >= 3); assert.ok(pdf.includes(`(Page ${pages} of ${pages}) Tj`)); assert.ok(pdf.includes("(No Sales Yet) Tj"));
  assert.match(pdf, /AG Refining Customer List/);
  const one = Buffer.from(await buildCustomerListPdf(rows.slice(0, 1), "December 21, 2026").arrayBuffer()).toString("latin1");
  assert.match(one, /\/Count 1 /); assert.ok(one.includes("(1 Customer) Tj"));
});

test("Jeweler Sweeps wait on the lab, then every metal in the assay is priced", async () => {
  const { priceTicket, describeItem, partsOf, cleanAssay } = await import("../src/owner/metals.mjs");
  const { itemTitle } = await import("../src/owner/receipt.mjs");
  const spot = { gold: 3000, silver: 40, platinum: 1000, palladium: 900 };
  const waiting = { metal: "sweeps", tbd: true, description: "Jeweler Sweeps", amount: "10", unit: "ozt" };
  assert.equal(priceTicket([waiting], spot, 70).ready, false);
  assert.equal(describeItem(waiting).purity, "To Be Determined");
  const back = { ...waiting, tbd: false, assay: cleanAssay({ gold: "4.5", silver: "20", platinum: "", palladium: "0" }) };
  assert.deepEqual(partsOf(back).map((p) => p.metal), ["gold", "silver"]);
  const t = priceTicket([back], spot, 70);
  assert.equal(t.value, 1430); assert.equal(t.pay, 1001); assert.equal(t.ready, true);
  assert.equal(itemTitle({ ...describeItem(back), metal: "sweeps" }), "Jeweler Sweeps");
  assert.equal(describeItem(back).purity, "Gold 4.5%, Silver 20%");
  for (const bad of [null, {}, { gold: "0" }, { gold: "60", silver: "41" }, { gold: "-1" }, { gold: "4.2x" }]) assert.equal(cleanAssay(bad), null);
});

test("blank emails stay separate and a phone match preserves an existing address", () => {
  const book = createBook(memory());
  const a = book.save({ first: "Sample", phone: "7135550101", email: "" });
  const b = book.save({ first: "Sample", phone: "7135550102", email: "" });
  assert.notEqual(a.id, b.id);
  assert.equal(book.search("5550102")[0].id, b.id);
  assert.equal(mailtoHref(b), "");
  book.save({ id: a.id, email: "sample@example.com" });
  assert.equal(book.save({ phone: a.phone, email: undefined }).email, "sample@example.com");
  assert.equal(book.save({ id: a.id, email: "" }).email, "");
  assert.equal(book.all().length, 2);
});
