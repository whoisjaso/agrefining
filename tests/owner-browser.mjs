// End-to-end run of the owner dashboard (/owner) on a phone and an iPad: sign in, the one-screen sale, the PDFs, save the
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
// Every visible control inside a scope is at least 56px tall (the printed receipt and hidden things aside).
async function tapOk(page, what, scope = "body") {
  const small = await page.evaluate((sel) => [...document.querySelector(sel).querySelectorAll("button, a, input, select")].filter((el) => {
    if (el.closest(".rc, #printHost, [hidden]") || el.disabled) return false;
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === "hidden" || cs.display === "none") return false;
    const top = document.elementFromPoint(r.left + r.width / 2, Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1));
    if (r.top < innerHeight && r.bottom > 0 && top && !el.contains(top) && !top.contains(el) && top.closest(".sheet, .o-modal") && !el.closest(".sheet, .o-modal")) return false;   // under an open sheet
    return r.height < 55.5;
  }).map((el) => `${el.id || el.className || el.tagName} ${Math.round(el.getBoundingClientRect().height)}px`), scope);
  assert.deepEqual(small, [], `${what}: every tap target is at least 56px tall`);
}
// No sentences: nothing visible in the scope ends in a full stop or runs past four words (the receipt aside).
const words = (page, scope) => page.evaluate((sel) => {
  const w = document.createTreeWalker(document.querySelector(sel), NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const el = n.parentElement, t = n.textContent.trim();
    if (!t || el.closest(".rc, [hidden], .visually-hidden") || !el.getClientRects().length) continue;
    if (/[a-z]\.$/.test(t) || t.split(/\s+/).length > 4) return t;
  }
  return true;
}, scope);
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
  assert.equal(await page.isVisible("[data-screen-panel=sale]"), false, "sale hidden before sign-in");
  assert.equal(await page.evaluate(() => typeof window.__ag), "undefined", "calculator not loaded before sign-in");
  await page.fill("#lockCode", "wrong-code"); await page.click("#lockBtn");
  await page.waitForSelector("#lockError:not([hidden])");
  assert.match(await page.innerText("#lockError"), /Wrong Code/);
  if (label === "phone") await shot(page, tag("00-sign-in"));
  await page.fill("#lockCode", CODE); await page.click("#lockBtn");
  // straight onto the one sale screen: no home tiles first
  await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "sale");
  assert.equal(await page.locator(".o-tile, .steps, #marketBtn, [data-go]").count(), 0, "no tiles, stepper or market panel");
  const c = (await context.cookies()).find((x) => x.name === "ag_owner");
  assert.ok(c && c.httpOnly && c.sameSite === "Strict", "signed HttpOnly cookie set");
  await page.waitForFunction(() => document.querySelector("#silverText").textContent.includes("$31.50"));
  assert.match((await page.innerText("#silverText")).trim(), /^Silver \$31\.50 \/ oz(, Market Closed)?$/);
  assert.match(await page.innerText("#ownerBand"), /Owner View\s+Only You See This/);
  assert.equal(await page.textContent("#whatName"), "Sterling Silver", "sterling is the default");
  assert.equal(await page.innerText("#amtUnit"), "Grams", "grams is the default");
  // pictures, not sentences: five picture tiles with one or two words each, and the picked one is marked
  assert.deepEqual((await page.locator("#quick .v-tile > span").allInnerTexts()).map((t) => t.trim()), ["Sterling", "Coins", "Bars", "Scrap", "More"]);
  assert.equal(await page.locator("#quick .v-tile svg.art").count(), 5, "every item tile has a picture");
  // the picked item shows as a picture with its name, and three wordless dots show the steps
  assert.equal(await page.locator("#heroArt svg.art").count(), 1);
  if (viewport.height > 700) { assert.equal((await page.innerText("#heroName")).trim(), "Sterling Silver"); assert.equal(await page.evaluate(() => { const n = document.querySelector("#heroName"); return n.scrollWidth <= n.clientWidth + 0.5 ? "" : `${n.scrollWidth} in ${n.clientWidth}, unit ${document.querySelector("#changeHow").offsetWidth}, art ${document.querySelector("#heroArt").offsetWidth}, box ${document.querySelector("#amount").clientWidth}`; }), "", "the picked item's name shows in full"); }
  const dots = () => page.evaluate(() => [...document.querySelectorAll("#dots li")].map((li) => li.dataset.done).join(","));
  assert.equal(await dots(), "true,false,false");
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("#dots li")].every((li) => li.querySelector("svg") && [...li.querySelectorAll("span")].every((x) => x.classList.contains("visually-hidden") && x.getBoundingClientRect().width <= 2))), true, "the step dots are pictures with no visible words");
  const tileArt = await page.evaluate(() => document.querySelector("#quick .v-tile svg.art").getBoundingClientRect().height);
  assert.ok(tileArt >= (label === "ipad" ? 90 : 54), `the tile pictures are big (${tileArt}px)`);
  assert.equal(await page.getAttribute('#quick [data-mat="sterling"]', "aria-pressed"), "true");
  assert.equal(await words(page, "#entry"), true, "no sentences on the sale screen");
  if (label === "phone") {
    const lab = await page.evaluate(() => [...document.querySelectorAll("#quick .v-tile span")].map((x) => ({ px: parseFloat(getComputedStyle(x).fontSize), fits: x.scrollWidth <= x.parentElement.clientWidth + 0.5, lines: Math.round(x.getBoundingClientRect().height / parseFloat(getComputedStyle(x).lineHeight)) })));
    assert.ok(lab.every((x) => x.px >= 15 && x.fits && x.lines === 1), `phone tile labels are 15px or more on one line: ${JSON.stringify(lab)}`);
  }
  await tapOk(page, "sale screen");
  const off = await page.evaluate(() => [...document.querySelectorAll("#ownerBand button, .o-header button, .s-topline > *, #quick .v-tile, #amount, #changeHow, #pad button, .s-pay")].filter((el) => el.getClientRects().length && (el.getBoundingClientRect().right > innerWidth + 0.5 || el.getBoundingClientRect().left < -0.5)).map((el) => `${el.id || el.className} ${Math.round(el.getBoundingClientRect().right)}/${innerWidth}`));
  assert.deepEqual(off, [], `${label}: nothing runs off the side of the sale screen`);
  assert.equal(await page.isDisabled("#payBtn"), true, "nothing to pay yet");
  await shot(page, tag("01-sale"));

  // 2. The usual sale: type the weight, that is all
  await typePad(page, "500");
  assert.equal(await page.innerText("#amtVal"), "500");
  assert.notEqual((await page.innerText("#payBig")).trim(), "$0.00");
  const bigPay = (await page.innerText("#payBig")).trim();
  assert.match(bigPay, /^\$\d/);
  assert.equal((await page.innerText("#payBtn")).trim(), "Pay Them");
  assert.match(await page.innerText("#marginLine"), /^You Make \$\d+$/, "one short margin line");
  await tapOk(page, "sale screen with a weight");
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("#dots li")].map((li) => li.dataset.done).join(",")), "true,true,false");
  assert.equal(await page.locator(".s-pay svg.s-pay-art").count(), 1, "the pay card carries a cash picture");
  assert.equal(await page.isVisible("#ownerBand"), true, "Owner View band shows");
  if (label === "ipad") {
    await page.waitForTimeout(700);
    const fit = await page.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); return { y: Math.round(scrollY), head: r(".o-header").top, q1: r(".s-step").top, card: r(".s-pay").bottom, vh: innerHeight }; });
    assert.equal(fit.y, 0, "iPad: typing a weight does not move the page");
    assert.ok(fit.head >= 0 && fit.q1 > 0, "iPad: header, Help, Menu and question 1 stay on screen");
    assert.ok(fit.card <= fit.vh, `iPad: the whole sale fits on one screen (pay card ends at ${fit.card} of ${fit.vh})`);
  }
  await shot(page, tag("02-weight-typed-owner-view"), "#payBig");
  if (label === "ipad") { await page.setViewportSize({ width: 1180, height: 820 }); await shot(page, tag("02b-landscape-owner-view"), "#entry"); await page.setViewportSize(viewport); }
  await page.click("#toCustomer");
  assert.equal(await page.evaluate(() => document.body.dataset.view), "customer");
  assert.equal(await page.isVisible("#ownerBand"), false);
  assert.equal(await page.isVisible("#marginLine"), false, "margin hidden in Customer View");
  assert.equal(await page.isVisible("#moreBtn"), false, "More hidden in Customer View");
  assert.equal(await page.isVisible("#payBig"), true, "the payout stays");
  assert.equal((await page.innerText("#viewBtn")).trim(), "Back To Owner View");
  await shot(page, tag("03-customer-view"), "#payBig");
  await page.evaluate(() => { location.hash = "#/customers"; });
  await settle(page, 300);
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "sale", "Customer View cannot leave the sale");
  await page.click("#viewBtn");
  assert.equal(await page.evaluate(() => document.body.dataset.view), "owner");
  assert.ok(await page.evaluate(() => window.__ag.state.lock && window.__ag.state.lock.price === 31.5), "price locked at the first number");

  // 3. Change what they are selling (coins), then add one more item
  await page.click("#changeWhat");
  await page.waitForSelector("#whatSheet", { state: "visible" });
  assert.equal(await page.locator("#whatTiles .v-tile svg.art").count(), 10, "every item behind More has a picture");
  await tapOk(page, "item sheet", "#whatSheet");
  await shot(page, tag("04-change-what"));
  await page.click("#whatSheet .x");
  await page.click('#quick [data-mat="coins"]');                    // the Coins picture asks which coin right away
  await page.waitForSelector("#coins", { state: "visible" });
  assert.equal(await page.isVisible("#whatTiles"), false, "the coin picker shows only coins");
  await page.click('#coins [data-coin="quarter90"]');
  await shot(page, tag("05-change-coins"));
  await page.click("#whatSheet [data-close].button");
  assert.equal(await page.textContent("#whatName"), "Silver Coins");
  assert.equal(await page.innerText("#amtUnit"), "Quarters");
  await page.click('#quick [data-mat="sterling"]');
  assert.equal(await page.isVisible("#whatSheet"), false, "picking Sterling needs no second step");
  assert.equal(await page.textContent("#whatName"), "Sterling Silver");
  assert.equal(await page.innerText("#amtVal"), "0", "a new kind of item starts with a clean weight");
  await typePad(page, "500");
  await page.click("#addAnother");
  assert.equal(await page.locator("#items li").count(), 1);
  await page.click('#quick [data-mat="coins"]'); await page.click('#coins [data-coin="quarter90"]'); await page.click("#whatSheet [data-close].button");
  await typePad(page, "20");
  assert.equal(await page.locator("#items li").count(), 1);
  await shot(page, tag("06-two-items"), "#itemsBox");

  // 4. Pay them: one confirm, then the paid screen with one big Print Receipt
  await page.click("#payBtn");
  await page.waitForSelector("#confirmSheet", { state: "visible" });
  await page.fill("#payName", `${who.first} ${who.last}`);
  await page.click('#paidBy [data-p="Cash"]');
  await tapOk(page, "pay sheet", "#confirmSheet");
  await shot(page, tag("07-confirm"));
  await page.click("#confirmYes");
  await page.waitForSelector("#paid:not([hidden])");
  const no = await page.evaluate(() => window.__ag.state.paid.no);
  assert.equal(no, 1001, "first receipt is No. 1001");
  assert.match(await page.innerText("#receiptHost .rc-no"), /1001/);
  assert.match(await page.innerText("#receiptHost"), new RegExp(`${who.first} ${who.last}`));
  assert.equal(await page.isVisible("#printBtn"), true);
  assert.equal((await page.innerText("#printBtn")).trim(), "Print");
  assert.deepEqual((await page.locator(".s-paid-row .p-tile:visible span").allInnerTexts()).map((t) => t.trim()), ["Save", "PDF", "Next"], "one-word picture buttons");
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("#dots li")].map((li) => li.dataset.done).join(",")), "true,true,true");
  assert.equal(await words(page, ".s-paid"), true, "no sentences on the paid screen");
  await tapOk(page, "paid screen", ".s-paid");
  const mark = await page.evaluate(() => document.querySelector(".s-paid .done-mark svg").getBoundingClientRect().height);
  assert.ok(mark >= 100, `the paid check mark is big (${mark}px)`);
  if (viewport.height >= 844) {
    const nb = await page.evaluate(() => ({ bottom: document.querySelector("#nextCustomer").getBoundingClientRect().bottom, vh: innerHeight, y: scrollY }));
    assert.ok(nb.y === 0 && nb.bottom <= nb.vh, `${label}: Next Customer is fully on the first paid screen (ends at ${nb.bottom} of ${nb.vh})`);
  }
  await shot(page, tag("08-paid"), "#paid");
  await shot(page, tag("09-receipt"), "#receiptHost");

  // 5. PDFs, Letter and 80 mm, plus the real PDF button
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
  assert.equal(await page.evaluate(() => { let n = 0; window.print = () => { n++; }; document.querySelector("#printBtn").click(); return n; }), 1, "Print Receipt opens the print dialog");

  // 6. Save the customer from the paid screen
  await page.click("#saveCustomer");
  await page.waitForSelector("#flow:not([hidden])");
  assert.equal(await page.inputValue('#flowSheet [data-f="first"]'), who.first, "name carried over from the sale");
  await page.fill('#flowSheet [data-f="phone"]', who.phone);
  await page.fill('#flowSheet [data-f="email"]', who.email);
  await page.click("#flowSheet [data-next]");
  const fine = await page.evaluate(() => { const el = document.querySelector('#flowSheet [data-c="ok_text"]').closest("label").querySelector("small"); const cs = getComputedStyle(el); return { text: el.innerText, px: parseFloat(cs.fontSize), color: cs.color, opacity: cs.opacity }; });
  assert.match(fine.text, /One thank-you text with a review link\. Reply STOP to opt out\. Msg & data rates may apply\./);
  assert.ok(fine.px >= 14 && fine.opacity === "1", `consent small print is legible (${fine.px}px, ${fine.color})`);
  await page.check('#flowSheet [data-c="ok_text"]');
  await page.check('#flowSheet [data-c="ok_email"]');
  await page.click("#flowSheet [data-next]");
  await page.waitForSelector('#flowSheet a[data-send="sms-own-phone"]');
  const href = await page.getAttribute('#flowSheet a[data-send="sms-own-phone"]', "href");
  assert.ok(href.startsWith(`sms:+1${who.phone.replace(/\D/g, "")}?&body=`), "text goes from his own phone");
  assert.match(decodeURIComponent(href), /agrefining\.com\/r Reply STOP to opt out\./);
  await shot(page, tag("10-thank-you"));
  await page.click('#flowSheet a[data-send="sms-own-phone"]');
  await page.waitForFunction(() => /Thank You Sent/.test(document.querySelector("#flowSheet").textContent));
  await page.click("#flowSheet [data-open-customer]");
  await page.waitForSelector("[data-screen-panel=customer]", { state: "visible" });
  assert.match(await page.innerText("#customerDetail"), /Thanked Today/);
  assert.match(await page.innerText("#customerDetail"), /No\. 1001/);
  await shot(page, tag("13-customer-page"));
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("agowner:customers")));
  assert.equal(stored.length, 1);
  assert.equal(JSON.stringify(stored).includes("spread"), false, "no private margin in the book");
  assert.equal(stored[0].photo_url, null); assert.equal(stored[0].account_status, "guest"); assert.equal(stored[0].member_id, null);

  // 7. Everything else lives behind More and Help
  await page.click("[data-screen-panel=customer] .o-back");
  await page.waitForSelector("[data-screen-panel=customers]", { state: "visible" });
  assert.match(await page.innerText("#customerList"), new RegExp(`${who.first} ${who.last}`));
  await shot(page, tag("12-customers"));
  await page.click("[data-screen-panel=customers] .o-back");
  await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  await page.click("#nextCustomer");
  assert.equal(await page.isVisible("#entry"), true, "Next Customer starts a clean sale");
  assert.equal(await page.innerText("#amtVal"), "0");
  await page.click("#helpBtn");
  await page.waitForSelector("#helpSheet", { state: "visible" });
  assert.equal(await page.locator("#helpSheet .s-help li svg.art").count(), 4, "help is four numbered pictures");
  assert.equal(await page.locator("#helpSheet .s-help-more li svg.art").count(), 6, "the rest of help is pictures with captions");
  assert.equal(await words(page, "#helpSheet"), true, "no sentences in help");
  await shot(page, tag("11-help"));
  await page.click("#helpSheet [data-close].button");
  await page.click("#moreBtn");
  await page.waitForSelector("#moreSheet", { state: "visible" });
  assert.deepEqual((await page.locator("#moreSheet .s-menu > *").allInnerTexts()).map((t) => t.trim()), ["Customers", "Receipts", "Silver Price", "Paper: Regular", "Sign Out"]);
  await tapOk(page, "menu", "#moreSheet");
  await shot(page, tag("14-more-menu"));
  await page.click('#moreSheet a[href="#/receipts"]');
  await page.waitForSelector("[data-screen-panel=receipts]", { state: "visible" });
  assert.match(await page.innerText("#historyBody"), /No\. 1001/);
  await shot(page, tag("15-receipts"));
  await page.click("[data-screen-panel=receipts] .o-back");
  await page.click("#silverLine");
  await page.waitForSelector("#silverSheet", { state: "visible" });
  await shot(page, tag("16-silver-price"));
  await page.click("#silverSheet [data-close]");

  // 8. Second sale: weight, a different amount (owner only), a second receipt
  await typePad(page, "100");
  await page.click("#otherAmount");
  await page.fill("#otherInput", "50");
  await page.click("#useOther");
  assert.equal((await page.innerText("#payBig")).trim(), "$50.00", "pays the amount he chose");
  await page.click("#payBtn"); await page.click("#confirmYes");
  await page.waitForSelector("#paid:not([hidden])");
  assert.equal(await page.evaluate(() => window.__ag.state.paid.no), 1002);
  await page.click("#saveCustomer");
  await page.fill('#flowSheet [data-f="phone"]', who.phone);
  await page.waitForSelector("#flowSheet .o-returning");
  await page.click("#flowSheet [data-next]"); await page.click("#flowSheet [data-next]");
  await page.click("#flowSheet [data-skip]");
  await page.click("#flowSheet button[data-close-flow]");
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("agowner:customers")));
  assert.equal(after.length, 1); assert.equal(after[0].orders.length, 2);

  // 8b. Units, and a price that moves in the middle of a sale
  await page.click("#nextCustomer");
  await page.click("#changeHow"); await page.click('#units [data-unit="dwt"]'); await page.click("#howSheet [data-close].button");
  assert.equal(await page.innerText("#amtUnit"), "Pennyweight");
  await typePad(page, "10");
  const dwtPay = (await page.innerText("#payBig")).trim();
  await page.click("#changeHow"); await page.click('#units [data-unit="g"]'); await page.click("#howSheet [data-close].button");
  await page.click('#pad [data-k="back"]'); await page.click('#pad [data-k="back"]'); await typePad(page, "15.552");
  assert.equal((await page.innerText("#payBig")).trim(), dwtPay, "10 pennyweight is 15.552 grams");
  assert.equal(await page.isVisible("#movedLine"), false);
  await page.evaluate(() => { window.__ag.market.silver = { ...window.__ag.market.silver, price: 33 }; window.__ag.render(); });
  assert.equal(await page.isVisible("#movedLine"), true, "owner is told the price moved");
  await page.click("#useNew");
  assert.equal(await page.evaluate(() => window.__ag.state.lock.price), 33);
  assert.notEqual((await page.innerText("#payBig")).trim(), dwtPay, "new price changes the payout");

  // 9. Sign out locks it again
  await page.click("#moreBtn"); await page.click("#signOut");
  await page.waitForSelector("#lock", { state: "visible" });

  assert.deepEqual(errors, [], `${label} console errors`);
  await context.close();
  console.log(`${label}: ok`);
}

// A small phone: the whole pad on the first screen, Pay Them fully in view after typing, Next Customer in view after paying.
async function runSmall(label, viewport) {
  const { context, page, errors } = await open(viewport, true);
  await page.goto(`${base}/owner`);
  await page.waitForSelector("#lock", { state: "visible" });
  assert.equal((await page.innerText('label[for="lockCode"]')).trim(), "Type Your Code");
  await page.fill("#lockCode", CODE); await page.click("#lockBtn");
  await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  await page.waitForFunction(() => document.querySelector("#silverText").textContent.includes("$31.50"));
  const see = () => page.evaluate(() => {
    const band = document.querySelector("#ownerBand").getBoundingClientRect().bottom, vh = innerHeight;
    const inView = (el) => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= band - 1 && r.bottom <= vh + 0.5 && !!hit && (el === hit || el.contains(hit)); };
    const card = document.querySelector(".s-pay"), cr = card.getBoundingClientRect();
    return { y: Math.round(scrollY), amount: inView(document.querySelector("#amount")), cut: getComputedStyle(card).visibility !== "hidden" && cr.top < vh && cr.bottom > vh + 0.5,
      pad: [...document.querySelectorAll("#pad button")].every(inView), pay: inView(document.querySelector("#payBtn")), big: inView(document.querySelector("#payBig")),
      labels: [...document.querySelectorAll("#quick .v-tile span")].every((s) => s.scrollWidth <= s.parentElement.clientWidth + 0.5) };
  });
  const empty = await see();
  assert.equal(empty.y, 0); assert.equal(empty.pad, true, `${label}: the whole pad, 0 and backspace row included, is on the first screen`);
  assert.equal(empty.labels, true, `${label}: tile labels fit on one line`);
  assert.equal(empty.cut, false, `${label}: the empty pay bar is not cut off by the bottom of the screen`);
  const wide = await page.evaluate(() => [...document.querySelectorAll("#ownerBand button, .o-header button, #silverLine, #quick .v-tile, #changeHow")].filter((el) => el.getClientRects().length && (el.getBoundingClientRect().right > innerWidth + 0.5 || el.getBoundingClientRect().left < -0.5)).map((el) => el.id || el.className));
  assert.deepEqual(wide, [], `${label}: nothing runs off the side of the screen`);
  await tapOk(page, `${label} sale`);
  await shot(page, "small-01-sale");
  // three fast finger taps at the keys' places on the glass, with no pause between them: the page must not over-scroll
  for (const ch of "500") { const r = await page.locator(`#pad [data-k="${ch}"]`).boundingBox(); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); }
  await settle(page, 1200);
  const typed = await see();
  assert.equal(typed.pad, true, `${label}: the whole pad stays in view after typing`);
  assert.equal(typed.amount, true, `${label}: the weight stays in view after typing (scrolled ${typed.y})`);
  assert.equal(typed.pay && typed.big, true, `${label}: the pay amount and Pay Them are fully in view after typing`);
  if (shots) await page.screenshot({ path: join(shots, "small-02-typed.png") });
  assert.equal(await page.innerText("#amtVal"), "500");
  await page.click("#payBtn"); await page.click("#confirmYes");
  await page.waitForSelector("#paid:not([hidden])");
  await settle(page, 900);
  const nb = await page.evaluate(() => ({ bottom: document.querySelector("#nextCustomer").getBoundingClientRect().bottom, vh: innerHeight, y: scrollY }));
  assert.ok(nb.y === 0 && nb.bottom <= nb.vh, `${label}: Next Customer is on the first paid screen (ends at ${nb.bottom} of ${nb.vh})`);
  await tapOk(page, `${label} paid`, ".s-paid");
  if (shots) await page.screenshot({ path: join(shots, "small-03-paid.png") });
  assert.deepEqual(errors, [], `${label} console errors`);
  await context.close();
  console.log(`${label}: ok`);
}

// The number pad must never sit under the pay card. On short phones the card rides the bottom edge,
// so every key (the 0 row above all) is hit-tested at every scroll position, before and after typing.
async function runPad(label, viewport) {
  const { context, page, errors } = await open(viewport, true);
  await page.goto(`${base}/owner`);
  await page.waitForSelector("#lock", { state: "visible" });
  await page.fill("#lockCode", CODE); await page.click("#lockBtn");
  await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  await page.waitForFunction(() => document.querySelector("#silverText").textContent.includes("$31.50"));
  const covered = () => page.evaluate(async () => {
    const out = []; const max = document.documentElement.scrollHeight - innerHeight;
    for (let y = 0; y <= max + 40; y += 40) {
      scrollTo(0, Math.min(y, max));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      for (const key of document.querySelectorAll("#pad button")) {
        const r = key.getBoundingClientRect();
        for (const [x, yy] of [[r.left + r.width / 2, r.top + 4], [r.left + r.width / 2, r.bottom - 4]]) {
          if (yy < 0 || yy > innerHeight) continue;                    // off screen is fine; under the pay card is not
          const hit = document.elementFromPoint(x, yy);
          if (hit && hit.closest(".s-pay")) out.push(`${key.dataset.k}@${Math.round(scrollY)}`);
        }
      }
    }
    scrollTo(0, 0);
    return [...new Set(out)];
  });
  assert.deepEqual(await covered(), [], `${label}: no key under the pay card before typing`);
  await typePad(page, "500");
  await settle(page, 900);
  // after typing, the 0 key, the weight and the pay amount are all on screen together and nothing covers the 0
  const seen = await page.evaluate(() => {
    const zero = document.querySelector('#pad [data-k="0"]').getBoundingClientRect();
    const pay = document.querySelector("#payBig").getBoundingClientRect();
    const band = document.querySelector("#ownerBand").getBoundingClientRect();
    const hit = document.elementFromPoint(zero.left + zero.width / 2, zero.top + zero.height / 2);
    return { zeroOnScreen: zero.top >= band.bottom && zero.bottom <= innerHeight, zeroHit: !!hit && hit.dataset.k === "0", payOnScreen: pay.top >= band.bottom && pay.bottom <= innerHeight, zeroHeight: Math.round(zero.height) };
  });
  assert.equal(seen.zeroOnScreen && seen.zeroHit, true, `${label}: the 0 key is on screen and clear after typing`);
  assert.ok(seen.zeroHeight >= 56, `${label}: pad keys are at least 56px tall (${seen.zeroHeight})`);
  if (viewport.height >= 640) assert.equal(seen.payOnScreen, true, `${label}: the pay amount is on screen with the pad`);
  assert.deepEqual(await covered(), [], `${label}: no key under the pay card after typing`);
  await page.click("#addAnother"); await typePad(page, "20");
  await settle(page, 900);
  assert.deepEqual(await covered(), [], `${label}: no key under the pay card with an item on the sale`);
  assert.deepEqual(errors, [], `${label} console errors`);
  await context.close();
  console.log(`${label}: ok`);
}

try {
  await runPad("pad 390x844", { width: 390, height: 844 });
  await runPad("pad 390x664", { width: 390, height: 664 });
  await runPad("pad 375x548", { width: 375, height: 548 });
  await runPad("pad 320x568", { width: 320, height: 568 });
  await runSmall("small 320x568", { width: 320, height: 568 });
  await run("phone", { width: 390, height: 844 }, true, { first: "Sample", last: "Customer 1", phone: "(713) 555-0101", email: "sample1@example.com" });
  await run("ipad", { width: 820, height: 1180 }, false, { first: "Sample", last: "Customer 2", phone: "(281) 555-0102", email: "sample2@example.com" });
  console.log("OWNER_BROWSER_OK");
} finally {
  await browser.close(); server.close();
}
