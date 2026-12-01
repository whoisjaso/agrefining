// End-to-end run of the owner dashboard (/owner) after the Nov 30 review: sign in, Home with two choices, the live
// price bar ($/oz, green up, red down), the customer-first sale (Name, Business Name, Phone, Email), items by weight
// (Purity Type, Description, To Be Determined, Weight), the percentage screen, Owner View, Pay Now with Cash, Check,
// Wire or Other, the receipt with a customer signature (print, PDF, email), and the assay ticket that is saved without
// paying and paid later. Feeds are mocked; /api/owner runs for real with a one-time code made up for this run.
// Run after `npm run build`:  node tests/owner-browser.mjs [--shots <dir>] [--only phone|ipad|ipad-wide|desktop]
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
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const shots = arg("--shots") ? resolve(arg("--shots")) : null;
if (shots) mkdirSync(shots, { recursive: true });
const only = arg("--only");
const CODE = randomBytes(9).toString("base64url");
const env = { OWNER_ACCESS_CODE: CODE, OWNER_COOKIE_SECRET: randomBytes(24).toString("hex") };

const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".wav": "audio/wav" };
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

const executablePath = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome"].filter(Boolean).find((p) => existsSync(p));
assert.ok(executablePath, "Set CHROME_PATH to a Chromium binary");
const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });

const PRICES = { gold: { price: 3600, changePct: 0.84, direction: "up" }, silver: { price: 40, changePct: -0.5, direction: "down" }, platinum: { price: 1200, changePct: 0, direction: "flat" }, palladium: { price: 900, changePct: 1.2, direction: "up" } };
const G = 31.1034768;
const cents = (v) => Math.round(v * 100) / 100;
const usd = (v) => v.toLocaleString("en-US", { style: "currency", currency: "USD" });

async function open(viewport, isMobile) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: true, isMobile, acceptDownloads: true, timezoneId: "America/Chicago" });
  const page = await context.newPage();
  const errors = [], emails = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/401|Unauthorized|404/.test(m.text())) errors.push(m.text()); });
  await page.route("**/api/spot**", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ metals: PRICES, unit: "USD per troy ounce", fetchedAt: new Date().toISOString() }) }));
  await page.route("https://api.gold-api.com/**", (route) => route.fulfill({ status: 500, body: "" }));
  await page.route("**/api/receipt", async (route) => { emails.push(JSON.parse(route.request().postData() || "{}")); await route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true }) }); });
  await page.addInitScript(() => { window.__printed = 0; window.print = () => { window.__printed++; };
    document.addEventListener("click", (e) => { const a = e.target.closest('a[href^="sms:"],a[href^="mailto:"]'); if (a) { window.__lastHref = a.href; e.preventDefault(); } }, true); });
  return { context, page, errors, emails };
}
const settle = (page, ms = 450) => page.waitForTimeout(ms);
async function shot(page, name) { if (!shots) return; await page.evaluate(() => { document.querySelector("#toast").hidden = true; }); await settle(page, 500); await page.screenshot({ path: join(shots, `${name}.png`) }); }
async function signIn(page) {
  await page.goto(`${base}/owner`);
  await page.fill("#lockCode", CODE); await page.click("#lockBtn");
  await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
}
// Dennis's floor: every control 64px or taller, every word 18px or larger (the receipt itself aside).
async function easy(page, what, scope = "body") {
  const bad = await page.evaluate((sel) => {
    const out = [], root = document.querySelector(sel);
    const shown = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return r.width && r.height && cs.visibility !== "hidden" && !el.closest("[hidden], .rc, #printHost"); };
    for (const el of root.querySelectorAll("button, a, input:not([type=checkbox]), textarea")) { if (!shown(el) || el.disabled) continue; const h = el.getBoundingClientRect().height; if (h < 63.5) out.push(`tap ${el.id || el.textContent.trim().slice(0, 20)} ${Math.round(h)}px`); }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const el = n.parentElement, t = n.textContent.trim(); if (!t || !shown(el)) continue; const px = parseFloat(getComputedStyle(el).fontSize); if (px < 17.9) out.push(`text "${t.slice(0, 20)}" ${px}px`); }
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`runs off the side by ${document.documentElement.scrollWidth - innerWidth}px`);
    return [...new Set(out)];
  }, scope);
  assert.deepEqual(bad, [], `${what}: big enough for Dennis`);
}
const text = (page, sel) => page.innerText(sel).then((t) => t.replace(/\s+/g, " ").trim());
const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
async function addItem(page, { tab, purity, coin, count, description, tbd, weight, unit }) {
  await page.click(page.isVisible ? "[data-act=add-item]" : "#addItem");
  await page.waitForSelector("#itemForm");
  await page.click(`[data-tab="${tab}"]`);
  if (purity) await page.click(`[data-purity="${purity}"]`);
  if (coin) { await page.click(`[data-coin="${coin}"]`); await page.fill("#coinCount", String(count)); }
  if (description != null) await page.fill("#itemDesc", description);
  if (tbd) await page.check("#itemTbd");
  if (weight != null) await page.fill("#itemWeight", String(weight));
  if (unit) await page.click(`[data-unit="${unit}"]`);
  await page.click("#saveItem");
  await page.waitForSelector(".s-items").catch(async (e) => { if (shots) await page.screenshot({ path: join(shots, "fail.png") }); console.log(await page.evaluate(() => [document.body.dataset.screen, document.body.dataset.step, location.hash, document.querySelector("#saleHost").innerText.slice(0, 300)])); throw e; });
}

async function run(label, viewport, isMobile) {
  const { context, page, errors, emails } = await open(viewport, isMobile);
  const tag = (n) => `${label}-${n}`;
  await signIn(page);

  // 1. Home: two choices only, and the live price bar in dollars per troy ounce.
  assert.deepEqual(await page.$$eval(".o-home a", (a) => a.map((x) => x.textContent.trim())), ["Start A Sale", "Customers"], "Home has only Start A Sale and Customers");
  assert.equal(await page.locator("text=My Money").count(), 0, "no money tab");
  await page.waitForFunction(() => /3,600\.00\/oz/.test(document.querySelector("#priceBar").textContent));
  const bar = await page.$$eval(".o-price", (els) => els.map((e) => ({ metal: e.dataset.metal, dir: e.dataset.dir, text: e.textContent.replace(/\s+/g, " ").trim(), color: getComputedStyle(e.querySelector("small")).color })));
  assert.deepEqual(bar.map((b) => b.metal), ["gold", "silver", "platinum", "palladium"]);
  assert.ok(bar.every((b) => /\$[\d,]+\.\d\d\/oz/.test(b.text) && !/gram/i.test(b.text)), `every price is per ounce: ${bar.map((b) => b.text).join(" | ")}`);
  assert.equal(bar[0].dir, "up"); assert.equal(bar[1].dir, "down"); assert.match(bar[0].text, /\+0\.84%/); assert.match(bar[1].text, /-0\.50%/);
  const [r0, g0] = bar[0].color.match(/\d+/g).map(Number), [r1, g1] = bar[1].color.match(/\d+/g).map(Number);
  assert.ok(g0 > r0, "up is green"); assert.ok(r1 > g1, "down is red");
  await easy(page, `${label} home`);
  await shot(page, tag("01-home"));

  // 2. Start A Sale opens on the customer: a new one, Name, Business Name, Phone, Email. English only, phone formats itself.
  await page.click("#homeSale");
  await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  assert.equal(await text(page, "#saleHost h1"), "Who Is Selling?");
  await page.click("#newCustomer");
  assert.deepEqual(await page.$$eval("#custForm .o-label", (l) => l.map((x) => x.childNodes[0].textContent.trim())), ["Name", "Business Name", "Phone", "Email"]);
  assert.equal(await page.locator("#saleHost >> text=/Espa/").count(), 0, "no Espanol on the new customer form");
  assert.equal(await page.isDisabled("#custNext"), true, "a name comes first");
  await page.fill("#cName", "Sample Seller");
  await page.fill("#cBiz", "Sample Dental Lab");
  await page.locator("#cPhone").pressSequentially("17135550144");
  assert.equal(await page.inputValue("#cPhone"), "(713) 555-0144", "the phone sets itself as (XXX) XXX-XXXX");
  await page.fill("#cEmail", "seller@example.com");
  await easy(page, `${label} new customer`, "#saleHost");
  await shot(page, tag("02-customer"));
  await page.click("#custNext");
  await page.waitForSelector("#addItem");
  assert.match(await text(page, ".s-who"), /Sample Seller.*Sample Dental Lab/);

  // 3. Items, by weight. The form runs Purity Type, Description, To Be Determined, Weight.
  await page.click("#addItem"); await page.waitForSelector("#itemForm");
  const order = await page.evaluate(() => [...document.querySelectorAll("#itemForm legend, #itemForm > .o-label, #itemForm > .s-tbd b")].map((e) => e.textContent.trim()));
  assert.deepEqual(order, ["Purity Type", "Description", "To Be Determined", "Weight"]);
  assert.deepEqual(await page.$$eval("[data-tab]", (b) => b.map((x) => x.textContent.trim())), ["Gold", "Silver", "Platinum", "Palladium", "Coins"]);
  await page.click('[data-tab="gold"]'); await page.click('[data-purity="au14"]');
  await page.fill("#itemDesc", "Broken Chains"); await page.fill("#itemWeight", "10");
  await page.waitForFunction(() => /Market Value \$/.test(document.querySelector("#itemPreview").textContent));
  await easy(page, `${label} item form`, "#saleHost");
  await shot(page, tag("03-item"));
  await page.click("#saveItem"); await page.waitForSelector(".s-items");
  // a coin preset fills in the weight from the count, and the weight stays editable
  await page.click("#addAnother"); await page.click('[data-tab="coins"]'); await page.click('[data-coin="quarter90"]'); await page.fill("#coinCount", "4");
  assert.equal(await page.inputValue("#itemWeight"), "25", "4 quarters weigh 25 grams");
  await page.click("#saveItem"); await page.waitForSelector(".s-items");
  await page.click("#addAnother"); await page.click('[data-tab="platinum"]'); await page.click('[data-purity="pt950"]'); await page.fill("#itemWeight", "1"); await page.click('[data-unit="dwt"]'); await page.click("#saveItem");
  await page.waitForSelector(".s-items");
  assert.equal(await page.locator(".s-item").count(), 3);
  assert.equal(await page.locator("#toPay").count(), 1, "one clear Next");
  await easy(page, `${label} items`, "#saleHost");
  await shot(page, tag("04-items"));

  // 4. The percentage, on the last screen before paying. Market value = $/oz x weight x purity.
  await page.click("#toPay"); await page.waitForSelector("#payNow");
  const value = cents(10 / G * 0.585 * 3600) + cents(25 / G * 0.9 * 40) + cents(1.55517384 / G * 0.95 * 1200);
  assert.equal(await text(page, "#mvOut"), usd(cents(value)), "market value from live $/oz, weight and purity");
  assert.equal(await text(page, "#pctOut"), "70%", "starts at 70%");
  const pays = (p) => usd(cents([cents(10 / G * 0.585 * 3600), cents(25 / G * 0.9 * 40), cents(1.55517384 / G * 0.95 * 1200)].reduce((a, v) => a + cents(v * p / 100), 0)));
  assert.equal(await text(page, "#payOut"), pays(70));
  await page.click('[data-pct="50"]'); assert.equal(await text(page, "#payOut"), pays(50));
  await page.click('[data-pct-step="1"]'); assert.equal(await text(page, "#pctOut"), "51%");
  await page.fill("#pctOther", "45"); assert.equal(await text(page, "#payOut"), pays(45), "any percentage he types");
  await page.fill("#pctOther", "82.5"); assert.equal(await text(page, "#pctOut"), "82.5%"); assert.equal(await text(page, "#payOut"), pays(82.5));
  assert.match(await text(page, "#pricesUsed"), /Gold \$3,600\.00\/oz · Silver \$40\.00\/oz · Platinum \$1,200\.00\/oz/);
  await easy(page, `${label} pay, owner`, "#saleHost");
  await shot(page, tag("05-pay-owner"));
  // Owner View: Hide Numbers hides market value, percentage and margin before he turns the iPad around.
  await page.click("#toCustomer");
  for (const sel of ["#mvOut", "#pctOut", "#marginOut", "#homeBtn", "#menuBtn", "#ownerBand"]) assert.equal(await page.isVisible(sel), false, `${sel} hidden in Customer View`);
  assert.equal(await page.isVisible("#payOut"), true); assert.equal(await text(page, "#saleHost h1:visible"), "Your Payout");
  await shot(page, tag("06-pay-customer"));
  await page.click("#toOwner");
  assert.equal(await page.isVisible("#pctOut"), true);

  // 5. Pay Now: Cash, Check, Wire or Other. One tap pays.
  await page.click("#payNow");
  assert.deepEqual(await page.$$eval("#payBy [data-p]", (b) => b.map((x) => x.textContent.trim())), ["Cash", "Check", "Wire", "Other"]);
  await shot(page, tag("07-pay-how"));
  await page.click('#payBy [data-p="Wire"]');
  await page.waitForSelector("#paidAmt");
  assert.equal(await text(page, "#paidAmt"), pays(82.5));
  assert.match(await text(page, ".s-done-sub"), /Receipt 1001 · Wire/);
  assert.equal(await page.locator("#thankBtn").count(), 0, "thank-you texts are off");
  assert.ok(await page.evaluate(() => document.querySelector("#printBtn").classList.contains("o-btn-primary")), "Print Receipt is the main button");
  // the customer signs on the screen
  const pad = await page.locator("#sigPad").boundingBox();
  await page.mouse.move(pad.x + 30, pad.y + 60); await page.mouse.down(); await page.mouse.move(pad.x + 90, pad.y + 30, { steps: 6 }); await page.mouse.move(pad.x + 160, pad.y + 80, { steps: 6 }); await page.mouse.up();
  let rec = (await store(page, "agcalc:history"))[0];
  assert.equal(rec.no, 1001); assert.equal(rec.paidBy, "Wire"); assert.equal(rec.business, "Sample Dental Lab"); assert.equal(rec.phone, "7135550144");
  assert.ok(rec.signature?.strokes?.[0]?.length >= 8, "the signature is kept with the receipt");
  assert.deepEqual(Object.keys(rec.prices).sort(), ["gold", "platinum", "silver"]);
  await easy(page, `${label} paid`, "#saleHost");
  await shot(page, tag("08-paid"));
  // Print: the receipt has the seller's business and formatted phone, the $/oz prices, and the signature and date.
  await page.click("#printBtn");
  await page.waitForFunction(() => window.__printed === 1);
  const printed = await text(page, "#printHost");
  for (const s of ["Purchase Receipt", "Sample Seller", "Sample Dental Lab", "(713) 555-0144", "seller@example.com", "Wire", "Customer Signature", "Date", "Gold $3,600.00/oz", "Paid In Full"]) assert.ok(printed.includes(s), `printed receipt has "${s}"`);
  assert.equal(/market value|margin|82\.5%/i.test(printed), false, "nothing private on the receipt");
  assert.equal(await page.locator("#printHost .rc-sigmark polyline").count() >= 1, true, "the signature prints");
  assert.ok(await page.evaluate(() => document.querySelector("#nextCustomer").classList.contains("o-btn-pay")), "after printing, Next Customer is the main button");
  // PDF: same contents, signature line and date
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#pdfBtn")]);
  assert.equal(download.suggestedFilename(), "Receipt-AG-1001.pdf");
  const pdf = (await import("node:fs")).readFileSync(await download.path()).toString("latin1");
  assert.ok(pdf.startsWith("%PDF-"));
  for (const s of ["(Customer Signature)", "(Date)", "(Sample Dental Lab)", "(\\(713\\) 555-0144)", "(Purchase Receipt)"]) assert.ok(pdf.includes(s), `PDF has ${s}`);
  if (shots && label === "ipad") writeFileSync(join(shots, "receipt-1001.pdf"), Buffer.from(pdf, "latin1"));
  // Email: the PDF goes to /api/receipt as the signed-in owner
  await page.click("#emailBtn"); await page.waitForSelector("#emailSheet", { state: "visible" });
  assert.equal(await page.inputValue("#emailTo"), "seller@example.com");
  await page.click("#emailSend"); await page.waitForSelector("#emailSheet", { state: "hidden" });
  assert.equal(emails.length, 1); assert.equal(emails[0].receiptNo, "AG-1001"); assert.equal(emails[0].to, "seller@example.com");
  assert.ok(Buffer.from(emails[0].pdfBase64.slice(0, 12), "base64").toString("latin1").startsWith("%PDF"), "a real PDF is attached");
  // the book has the customer, the business and the sale
  const book = await store(page, "agowner:customers");
  assert.equal(book.length, 1); assert.equal(book[0].business, "Sample Dental Lab"); assert.equal(book[0].orders.length, 1); assert.equal(JSON.stringify(book).includes("margin"), false);
  await page.click("#nextCustomer");
  assert.equal(await text(page, "#saleHost h1"), "Who Is Selling?", "Next Customer starts the next sale at the customer");

  // 6. Pay later: an item marked To Be Determined makes an assay ticket, saved without paying.
  await page.fill("#custSearch", "dental");
  await page.click('#custList [data-pick]');
  await page.click("#addItem"); await page.click('[data-tab="gold"]'); await page.fill("#itemDesc", "Dental Scrap"); await page.check("#itemTbd"); await page.fill("#itemWeight", "42.5");
  assert.equal(await page.isDisabled("#saveItem"), false, "no purity needed when it waits on the lab");
  await page.click("#saveItem"); await page.waitForSelector(".s-items");
  assert.match(await text(page, ".s-item"), /Gold, To Be Determined/);
  assert.equal(await page.locator("#toPay").count(), 0, "nothing to pay yet");
  assert.equal(await text(page, "#saveTicket"), "Save For Lab Assay");
  await shot(page, tag("09-assay-items"));
  await page.click("#saveTicket"); await page.waitForSelector("text=Ticket Saved");
  assert.match(await text(page, ".s-done-sub"), /Ticket 1002 · Waiting On Lab Assay/);
  await page.click("#printBtn"); await page.waitForFunction(() => window.__printed === 2);
  const intake = await text(page, "#printHost");
  for (const s of ["Assay Intake Ticket", "Dental Scrap", "Gold, To Be Determined", "42.5 Grams", "Customer Signature", "Not paid yet"]) assert.ok(intake.includes(s), `intake ticket has "${s}"`);
  assert.equal(intake.includes("Total Paid"), false);
  await shot(page, tag("10-ticket-saved"));
  await page.click("#doneBtn"); await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
  assert.equal(await text(page, "#homeWaiting"), "1 Ticket Waiting On Assay");
  // the result is back: reopen from Customers, set the purity, pay
  await page.click("#homeCustomers"); await page.waitForSelector("#waitingList [data-ticket]");
  assert.match(await text(page, "#customerList"), /Sample Seller.*Sample Dental Lab · \(713\) 555-0144/);
  await easy(page, `${label} customers`, "[data-screen-panel=customers]");
  await shot(page, tag("11-customers"));
  await page.click("#waitingList [data-ticket]");
  await page.waitForSelector(".s-items", { timeout: 4000 }).catch(async (e) => { console.log(await page.evaluate(() => [document.body.dataset.screen, document.body.dataset.auth, document.body.dataset.step, location.hash, document.querySelector("#saleHost").innerText.slice(0, 200)])); throw e; }); assert.equal(await text(page, "#saleHost h1"), "Ticket 1002");
  await page.click(".s-item [data-edit]"); await page.click('[data-purity="au18"]'); await page.click("#saveItem");
  await page.click("#toPay"); await page.click('[data-pct="80"]');
  const v2 = cents(42.5 / G * 0.75 * 3600); assert.equal(await text(page, "#payOut"), usd(cents(v2 * 0.8)));
  await page.click("#payNow"); await page.click('#payBy [data-p="Check"]'); await page.waitForSelector("#paidAmt");
  assert.match(await text(page, ".s-done-sub"), /Receipt 1002 · Check/, "the ticket keeps its number when it is paid");
  assert.deepEqual(await store(page, "agowner:tickets"), [], "the ticket is done");
  await page.click("#nextCustomer");

  // 7. Customer page: business, formatted phone, every sale, and Start A Sale For Them.
  await page.click("#homeBtn"); await page.click("#homeCustomers"); await page.click("#customerList a"); await page.waitForSelector("#customerDetail h1");
  const det = await text(page, "#customerDetail");
  for (const s of ["Sample Seller", "Sample Dental Lab", "(713) 555-0144", "seller@example.com", "2 Visits", "Every Sale", "Receipt 1001", "Receipt 1002"]) assert.ok(det.includes(s), `customer page has "${s}"`);
  await easy(page, `${label} customer page`, "[data-screen-panel=customer]");
  await shot(page, tag("12-customer"));

  // 8. Menu: no money, thank-you texts off by default with the consent line kept, and his own prices.
  await page.click("#menuBtn");
  const menu = await text(page, "#menuSheet");
  assert.ok(menu.includes("Thank-You Texts: Off")); assert.ok(menu.includes("One thank-you text with a review link. Reply STOP to opt out. Msg & data rates may apply."));
  assert.equal(/money/i.test(menu), false);
  await page.click("#menuPrices"); await page.fill("#price-silver", "50"); await page.click("#savePrices");
  await page.waitForFunction(() => /\$50\.00\/oz/.test(document.querySelector('.o-price[data-metal="silver"]').textContent));
  assert.match(await text(page, '.o-price[data-metal="silver"]'), /Your Price/);
  await page.click("#homeBtn"); await page.click("#homeSale"); await page.click('#custList [data-pick]');
  await addItem(page, { tab: "silver", purity: "ag999", weight: "1", unit: "ozt" });
  await page.click("#toPay"); await page.click('[data-pct="100"]').catch(() => {}); await page.fill("#pctOther", "100");
  assert.equal(await text(page, "#payOut"), "$49.95", "his own silver price: 1 ozt x .999 x $50");
  assert.match(await text(page, "#pricesUsed"), /Silver \$50\.00\/oz \(Your Price\)/);
  await page.click("[data-act=relock]");
  await page.click("#menuBtn"); await page.click("#menuPrices"); await page.click("#useLive");
  await page.waitForFunction(() => /\$40\.00\/oz/.test(document.querySelector('.o-price[data-metal="silver"]').textContent));
  // thank-you texts can be turned back on later, from his own phone only
  await page.click("#menuBtn"); await page.click("#thanksBtn"); assert.equal(await text(page, "#thanksText"), "Thank-You Texts: On");
  await page.click("#menuSheet [data-close]");
  await page.click("[data-act=relock]"); await page.click("#payNow"); await page.click('#payBy [data-p="Cash"]'); await page.waitForSelector("#thankBtn");
  await page.click("#thankBtn"); assert.equal(await page.inputValue("#thankPhone"), "(713) 555-0144");
  assert.equal(await page.isChecked("#thankOk"), false, "the yes is never ticked for them");
  await page.click("#thankSheet [data-close]");

  assert.deepEqual(errors, [], `${label} console errors`);
  await context.close();
  console.log(`${label}: ok`);
}

const RUNS = [["phone", { width: 390, height: 844 }, true], ["ipad", { width: 834, height: 1194 }, false], ["ipad-wide", { width: 1194, height: 834 }, false], ["desktop", { width: 1440, height: 900 }, false]];
try {
  for (const [label, vp, m] of RUNS) if (!only || only === label) await run(label, vp, m);
  console.log("OWNER_BROWSER_OK");
} finally { await browser.close(); server.close(); }
