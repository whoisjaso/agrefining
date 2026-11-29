// End-to-end run of the owner dashboard (/owner) on a phone and an iPad: sign in, a sale, the PDFs, save the
// customer, the customer book and the thank-you text. Market feeds are mocked; /api/owner runs for real with
// a one-time code made up for this run (never stored).
// Run after `npm run build`:  node tests/owner-browser.mjs [--shots <dir>]
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import ownerApi from "../api/owner.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const shotsArg = process.argv.indexOf("--shots");
const shots = shotsArg > 0 ? resolve(process.argv[shotsArg + 1]) : null;
if (shots) mkdirSync(shots, { recursive: true });
const CODE = randomBytes(9).toString("base64url");
const env = { OWNER_ACCESS_CODE: CODE, OWNER_COOKIE_SECRET: randomBytes(24).toString("hex") };

const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/owner") {
    let raw = ""; for await (const chunk of req) raw += chunk;
    const out = { status: 200, headers: {}, body: null };
    const r = { setHeader(k, v) { out.headers[k] = v; return r; }, status(c) { out.status = c; return r; }, json(b) { out.body = JSON.stringify(b); out.headers["Content-Type"] = "application/json"; return r; } };
    await ownerApi({ method: req.method, headers: req.headers, socket: req.socket, body: raw }, r, { env });
    res.writeHead(out.status, out.headers); return res.end(out.body);
  }
  let path = join(dist, normalize(decodeURIComponent(url.pathname)));
  if (existsSync(path) && statSync(path).isDirectory()) path = join(path, "index.html");
  else if (!existsSync(path) && existsSync(path + ".html")) path += ".html";
  if (!path.startsWith(dist) || !existsSync(path)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream" });
  createReadStream(path).pipe(res);
});
await new Promise((r) => server.listen(0, "localhost", r));
const base = `http://localhost:${server.address().port}`;

const executablePath = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome"].filter(Boolean).find((p) => existsSync(p));
assert.ok(executablePath, "Set CHROME_PATH to a Chromium binary");
const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
const SPOT = 31.5;

async function open(viewport, isMobile) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true, isMobile, acceptDownloads: true, timezoneId: "America/Chicago" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/401|Unauthorized/.test(m.text())) errors.push(m.text()); });
  await page.route("**/api/spot", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ price: SPOT, source: "test", updatedAt: new Date().toISOString(), fetchedAt: new Date().toISOString() }) }));
  await page.route("https://api.gold-api.com/**", (route) => route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ price: 2650, updatedAt: new Date().toISOString() }) }));
  // Keep the sms:/mailto: links from leaving the page in a headless browser; the dashboard's own click handler still runs.
  await page.addInitScript(() => document.addEventListener("click", (e) => { if (e.target.closest('a[href^="sms:"],a[href^="mailto:"]')) { window.__lastHref = e.target.closest("a").href; e.preventDefault(); } }, true));
  return { context, page, errors };
}
const settle = (page, ms = 700) => page.waitForTimeout(ms);
async function shot(page, name, focus = null) {
  if (!shots) return;
  if (focus) await page.evaluate((sel) => { const el = document.querySelector(sel); const band = document.querySelector("#ownerBand"); const top = band && band.offsetHeight ? band.offsetHeight : 0; window.scrollTo(0, el.getBoundingClientRect().top + scrollY - top - 12); }, focus);
  await page.addStyleTag({ content: ".toast{visibility:hidden!important}" });
  await settle(page, 750);
  await page.screenshot({ path: join(shots, `${name}.png`) });
  await page.evaluate(() => document.querySelectorAll("style").forEach((s) => { if (s.textContent === ".toast{visibility:hidden!important}") s.remove(); }));
}
const typePad = async (page, s) => { for (const ch of s) await page.click(`#pad [data-k="${ch}"]`); };
async function pdfBytes(page, kind) {
  const b64 = await page.evaluate(async (k) => {
    const r = window.__ag.history()[0]; const blob = window.__ag.buildReceiptPdf(r, k);
    const a = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s);
  }, kind);
  return Buffer.from(b64, "base64");
}

async function run(label, viewport, isMobile, who) {
  const { context, page, errors } = await open(viewport, isMobile);
  const tag = (n) => `${label}-${n}`;

  // 1. Locked until the server says yes
  await page.goto(`${base}/owner`);
  await page.waitForSelector("#lock", { state: "visible" });
  assert.equal(await page.isVisible("[data-screen-panel=home]"), false, "home hidden before sign-in");
  assert.equal(await page.evaluate(() => typeof window.__ag), "undefined", "calculator not loaded before sign-in");
  await page.fill("#lockCode", "wrong-code"); await page.click("#lockBtn");
  await page.waitForSelector("#lockError:not([hidden])");
  assert.match(await page.innerText("#lockError"), /did not match/);
  if (label === "phone") await shot(page, tag("00-sign-in"));
  await page.fill("#lockCode", CODE); await page.click("#lockBtn");
  await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
  const cookies = await context.cookies();
  const c = cookies.find((x) => x.name === "ag_owner");
  assert.ok(c && c.httpOnly && c.sameSite === "Strict", "signed HttpOnly cookie set");
  await page.waitForFunction(() => document.querySelector("#homePriceVal").textContent.includes("$31.50"));
  await shot(page, tag("01-home"));

  // 2. A sale
  await page.click(".o-tile-main");
  await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  await page.fill("#customer", `${who.first} ${who.last}`);
  await page.click('[data-step-panel="1"] [data-go="2"]');
  await page.click('[data-mat="sterling"]');
  await typePad(page, "500");
  assert.equal(await page.evaluate(() => document.querySelector('[data-mode="stage"]').hidden), true, "Stage stays off");
  await page.waitForFunction(() => document.querySelector("#rPay").textContent !== "$0.00");
  await shot(page, tag("02-sale-owner-view"), ".readout");
  assert.equal(await page.isVisible("#ownerBand"), true, "Owner View band shows");
  await page.click("#toCustomer");
  assert.equal(await page.evaluate(() => document.body.dataset.view), "customer");
  assert.equal(await page.isVisible("#ownerBand"), false);
  assert.equal(await page.isVisible("#rPrivate"), false, "margins hidden in Customer View");
  await shot(page, tag("03-sale-customer-view"), ".readout");
  await page.evaluate(() => { location.hash = "#/customers"; });
  await settle(page, 300);
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "sale", "Customer View cannot leave the sale");
  await page.click("#viewBtn");
  assert.equal(await page.evaluate(() => document.body.dataset.view), "owner");
  await page.click("#addItem");
  await page.click('[data-mat="coins"]'); await page.click('[data-coin="quarter90"]'); await typePad(page, "20"); await page.click("#addItem");
  assert.ok(await page.evaluate(() => window.__ag.state.lock && window.__ag.state.lock.price === 31.5), "price locked at first item");
  await page.click("#soFarNext");
  await page.click("#toPay");
  await page.click('#paidBy [data-p="Cash"]');
  await page.click("#payBtn"); await page.click("#confirmYes");
  await page.waitForSelector("#done:not([hidden])");
  const no = await page.evaluate(() => window.__ag.state.paid.no);
  assert.equal(no, 1001, "first receipt is No. 1001");
  assert.match(await page.innerText("#receiptHost .rc-no"), /1001/);
  await shot(page, tag("04-paid"), "#done");
  await shot(page, tag("04b-receipt"), "#receiptHost");

  // 3. PDFs, Letter and 80 mm, plus the real Download PDF button
  const letter = await pdfBytes(page, "letter"), thermal = await pdfBytes(page, "thermal");
  for (const [b, k] of [[letter, "letter"], [thermal, "80mm"]]) {
    assert.equal(b.subarray(0, 5).toString(), "%PDF-", `${k} is a PDF`);
    assert.match(b.toString("latin1"), /AG Refining Receipt 1001/);
    if (shots && label === "phone") writeFileSync(join(shots, `receipt-1001-${k}.pdf`), b);
  }
  assert.match(letter.toString("latin1"), /MediaBox \[0 0 612 792\]/);
  assert.match(thermal.toString("latin1"), /MediaBox \[0 0 226\.77 /);
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#pdfBtn")]);
  assert.equal(download.suggestedFilename(), "Receipt-AG-1001.pdf");

  // 4. Save the customer from the sale, with a returning-customer check
  await page.click("#saveCustomer");
  await page.waitForSelector("#flow:not([hidden])");
  assert.equal(await page.inputValue('#flowSheet [data-f="first"]'), who.first, "name carried over from the sale");
  await page.fill('#flowSheet [data-f="phone"]', who.phone);
  await page.fill('#flowSheet [data-f="email"]', who.email);
  await page.click("#flowSheet [data-next]");
  await page.check('#flowSheet [data-c="ok_text"]');
  await page.check('#flowSheet [data-c="ok_email"]');
  await page.click("#flowSheet [data-next]");
  await page.waitForSelector('#flowSheet a[data-send="sms-own-phone"]');
  const href = await page.getAttribute('#flowSheet a[data-send="sms-own-phone"]', "href");
  assert.ok(href.startsWith(`sms:+1${who.phone.replace(/\D/g, "")}?&body=`), "text goes from his own phone");
  assert.match(decodeURIComponent(href), /agrefining\.com\/r Reply STOP to opt out\./);
  await shot(page, tag("05-thank-you"));
  await page.click('#flowSheet a[data-send="sms-own-phone"]');
  await page.waitForFunction(() => /Thank You Sent/.test(document.querySelector("#flowSheet").textContent));
  await page.click("#flowSheet [data-open-customer]");
  await page.waitForSelector("[data-screen-panel=customer]", { state: "visible" });
  assert.match(await page.innerText("#customerDetail"), /Thank you sent today/);
  assert.match(await page.innerText("#customerDetail"), /No\. 1001/);
  await shot(page, tag("07-customer-page"));

  // 5. The book, and the receipts list knows the customer
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("agowner:customers")));
  assert.equal(stored.length, 1);
  assert.equal(JSON.stringify(stored).includes("spread"), false, "no private margin in the book");
  assert.equal(stored[0].photo_url, null); assert.equal(stored[0].account_status, "guest"); assert.equal(stored[0].member_id, null);
  await page.click("[data-screen-panel=customer] .o-back");
  await page.waitForSelector("[data-screen-panel=customers]", { state: "visible" });
  assert.match(await page.innerText("#customerList"), new RegExp(`${who.first} ${who.last}`));
  await shot(page, tag("06-customers"));
  await page.goto(`${base}/owner#/receipts`);
  await page.waitForSelector("[data-screen-panel=receipts]", { state: "visible" });
  assert.match(await page.innerText("#historyBody"), /No\. 1001/);
  await shot(page, tag("08-receipts"));

  // 6. Second sale, same phone: returning customer, receipt No. 1002 joins the same page
  await page.click("[data-screen-panel=receipts] .o-back");
  await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
  await page.click(".o-tile-main");
  await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  await page.click("#walkIn"); await page.click('[data-mat="sterling"]'); await typePad(page, "100"); await page.click("#addItem");
  await page.click("#soFarNext"); await page.click("#toPay"); await page.click("#payBtn"); await page.click("#confirmYes");
  await page.waitForSelector("#done:not([hidden])");
  assert.equal(await page.evaluate(() => window.__ag.state.paid.no), 1002);
  await page.click("#saveCustomer");
  await page.fill('#flowSheet [data-f="phone"]', who.phone);
  await page.waitForSelector("#flowSheet .o-returning");
  await page.click("#flowSheet [data-next]"); await page.click("#flowSheet [data-next]");
  await page.click("#flowSheet [data-skip]");
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("agowner:customers")));
  assert.equal(after.length, 1); assert.equal(after[0].orders.length, 2);

  // 7. Sign out locks it again
  await page.goto(`${base}/owner#/`);
  await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
  await page.click("#signOut");
  await page.waitForSelector("#lock", { state: "visible" });

  assert.deepEqual(errors, [], `${label} console errors`);
  await context.close();
  console.log(`${label}: ok`);
}

try {
  await run("phone", { width: 390, height: 844 }, true, { first: "Sample", last: "Customer 1", phone: "(713) 555-0101", email: "sample1@example.com" });
  await run("ipad", { width: 820, height: 1180 }, false, { first: "Sample", last: "Customer 2", phone: "(281) 555-0102", email: "sample2@example.com" });
  console.log("OWNER_BROWSER_OK");
} finally {
  await browser.close(); server.close();
}
