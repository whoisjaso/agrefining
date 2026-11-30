// End-to-end run of the owner dashboard (/owner) on a phone and an iPad: sign in, the four-screen sale (pick, weigh, pay, paid), the PDFs, save the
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
// After signing in (or coming back), Home shows first: tap Start A Sale to reach the sale.
async function toSale(page) {
  await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
  await page.click("#homeSale");
  await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
}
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
    const box = el.matches("input[type=checkbox]") && el.closest("label") ? el.closest("label") : el;
    const r = box.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === "hidden" || cs.display === "none") return false;
    const top = document.elementFromPoint(r.left + r.width / 2, Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1));
    if (r.top < innerHeight && r.bottom > 0 && top && !el.contains(top) && !top.contains(el) && top.closest(".sheet, .o-modal") && !el.closest(".sheet, .o-modal")) return false;   // under an open sheet
    return r.height < 63.5;
  }).map((el) => `${el.id || el.className || el.tagName} ${Math.round(el.getBoundingClientRect().height)}px`), scope);
  assert.deepEqual(small, [], `${what}: every tap target is at least 64px tall`);
}
// No sentences: nothing visible in the scope ends in a full stop or runs past four words (the receipt aside).
const words = (page, scope) => page.evaluate((sel) => {
  const w = document.createTreeWalker(document.querySelector(sel), NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const el = n.parentElement, t = n.textContent.trim();
    if (!t || el.closest(".rc, [hidden], .visually-hidden") || !el.getClientRects().length) continue;
    if (/[a-z]\.$/.test(t) || t.split(/\s+/).filter((x) => /\w/.test(x)).length > 4) return t;   // a lone dot between two numbers is not a word
  }
  return true;
}, scope);
// No text under 18px: every visible piece of text in the scope (the printed receipt aside).
async function textOk(page, what, scope = "body") {
  const small = await page.evaluate((sel) => { const out = new Set(); const w = document.createTreeWalker(document.querySelector(sel), NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const el = n.parentElement, t = n.textContent.trim();
      if (!t || el.closest(".rc, #printHost, [hidden], .visually-hidden, svg") || !el.getClientRects().length) continue;
      const cs = getComputedStyle(el); if (cs.visibility === "hidden") continue;
      const hit = el.getBoundingClientRect(); const top = document.elementFromPoint(Math.min(Math.max(hit.left + hit.width / 2, 1), innerWidth - 1), Math.min(Math.max(hit.top + hit.height / 2, 1), innerHeight - 1));
      if (top && top.closest(".sheet, .o-modal") && !el.closest(".sheet, .o-modal")) continue;   // under an open sheet
      if (parseFloat(cs.fontSize) < 17.9) out.add(`${t.slice(0, 24)} ${parseFloat(cs.fontSize)}px`); }
    return [...out]; }, scope);
  assert.deepEqual(small, [], `${what}: no text under 18px`);
}
// The first-use guide: its words, whether its ring sits on the given target, and that a tap goes through it.
const guide = (page, targetSel) => page.evaluate(async (sel) => {
  await new Promise((r) => setTimeout(r, 1700));                        // it follows the screen for a moment, then rests
  const ring = document.querySelector(".g-ring"), hint = document.querySelector(".g-hint");
  const on = ring.classList.contains("is-on") && getComputedStyle(ring).display !== "none";
  if (!on) return { on: false, words: "" };
  const r = ring.getBoundingClientRect(), h = hint.getBoundingClientRect(), t = sel ? document.querySelector(sel).getBoundingClientRect() : null;
  const through = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), throughHint = document.elementFromPoint(h.left + h.width / 2, h.top + h.height / 2);
  // the ring hugs its target: up to 6px outside it, pulled in where the edge of the screen is close
  const hug = (ringEdge, targetEdge, dir, limit) => { const outer = targetEdge + dir * 6, inner = dir < 0 ? Math.max(targetEdge, 8) : Math.min(targetEdge, limit - 8); return ringEdge >= Math.min(outer, inner) - 1 && ringEdge <= Math.max(outer, inner) + 1; };
  const shown = hint.classList.contains("is-on");
  return { on: true, words: ring.dataset.words, shown, onTarget: !!t && hug(r.left, t.left, -1, innerWidth) && hug(r.top, t.top, -1, innerHeight) && hug(r.right, t.right, 1, innerWidth) && hug(r.bottom, t.bottom, 1, innerHeight),
    tapsPass: getComputedStyle(ring).pointerEvents === "none" && getComputedStyle(hint).pointerEvents === "none" && through !== ring && through !== hint && throughHint !== hint && throughHint !== ring,
    hintOnScreen: !shown || (h.left >= 0 && h.right <= innerWidth && h.top >= 0 && h.bottom <= innerHeight), px: parseFloat(getComputedStyle(hint).fontSize), count: hint.textContent.trim().split(/\s+/).length };
}, targetSel);
const guideIs = async (page, label, sel, words) => { const g = await guide(page, sel); assert.equal(g.on, true, `${label}: the guide is showing`); assert.equal(g.words, words); assert.equal(g.onTarget, true, `${label}: the ring is on "${words}"`); assert.equal(g.tapsPass, true, `${label}: the guide never takes a tap`); assert.equal(g.hintOnScreen, true, `${label}: the hint is on the screen`); assert.ok(g.px >= 18 && g.count <= 4, `${label}: the hint is 1 to 4 words at 18px or more`); };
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
  // Start A Sale goes straight into the step-by-step sale, with a way back Home
  // Home first: a greeting and exactly three choices
  await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "home");
  assert.equal((await page.innerText("#homeTitle")).trim(), "Hi Dennis");
  assert.deepEqual((await page.locator(".h-cards > * > span").allInnerTexts()).map((t) => t.trim()), ["Start A Sale", "Customers", "My Money"], "exactly three choices");
  assert.equal(await page.isVisible("#homeMade"), false, "no Today line before the first sale of the week");
  assert.equal(await page.locator("[data-screen-panel=home] img, .o-header .brand").count(), 0, "no logo");
  await tapOk(page, "home", "[data-screen-panel=home]"); await textOk(page, "home", "[data-screen-panel=home]");
  await settle(page, 500);                                             // the screen slides in; measure it at rest
  const homeOver = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  assert.ok(homeOver <= 1, `Home fits the screen (${homeOver}px over)`);
  await guideIs(page, "home", "#homeSale", "Tap Start A Sale");
  await shot(page, tag("00b-home"));
  await page.click("#homeSale");
  await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "sale");
  assert.equal((await page.innerText("#homeBtn")).trim(), "Home", "the Pick screen has a way back Home");
  await page.click("#homeBtn"); await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
  await page.click("#homeSale"); await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  assert.equal(await page.locator(".o-tile, .steps, #marketBtn, [data-go]").count(), 0, "no tiles, stepper or market panel");
  const c = (await context.cookies()).find((x) => x.name === "ag_owner");
  assert.ok(c && c.httpOnly && c.sameSite === "Strict", "signed HttpOnly cookie set");
  await page.waitForFunction(() => document.querySelector("#silverText").textContent.includes("$31.50"));
  const step = () => page.evaluate(() => document.body.dataset.step);
  const dots = () => page.evaluate(() => [...document.querySelectorAll("#dots li")].map((li) => (li.dataset.done === "true" ? "done" : li.dataset.now === "true" ? "now" : "todo")).join(","));
  const fits = async (what) => { const f = await page.evaluate(() => ({ doc: document.documentElement.scrollHeight, vh: innerHeight, sw: document.documentElement.scrollWidth, vw: innerWidth })); assert.ok(f.doc <= f.vh + 1, `${label} ${what}: no scrolling needed (${f.doc} of ${f.vh})`); assert.ok(f.sw <= f.vw + 1, `${label} ${what}: nothing runs off the side`); };
  const onlyPanel = async (name) => assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("[data-step-panel]")].filter((el) => el.getClientRects().length).map((el) => el.dataset.stepPanel)), [name], `only the ${name} screen shows`);

  // 1. Pick: only the picture tiles, with the silver price and the quiet dots
  assert.equal(await step(), "pick"); await onlyPanel("pick");
  assert.equal((await page.innerText("#silverText")).trim(), "$31.50 / oz", "the price is just the number");
  assert.equal(await page.isVisible("#silverLine"), true, "the market block shows on the pick screen");
  // the market block: closed is a gold block with a moon and two words; open is a calm green mark
  const mk = (status) => page.evaluate((st) => { window.__ag.market.status = st; window.__ag.paintMarket(); const b = document.querySelector("#silverLine"), cs = getComputedStyle(b), r = b.getBoundingClientRect();
    return { word: document.querySelector("#marketWord").innerText.trim(), price: document.querySelector("#silverText").innerText.trim(), bg: cs.backgroundImage, h: Math.round(r.height), w: Math.round(r.width), right: r.right, vw: innerWidth, icon: document.querySelector("#marketIc svg").getBoundingClientRect().height, px: parseFloat(getComputedStyle(document.querySelector("#marketWord")).fontSize), weight: +getComputedStyle(document.querySelector("#marketWord")).fontWeight, text: b.innerText.replace(/\s+/g, " ").trim() }; }, status);
  const closedMk = await mk("closed");
  assert.equal(closedMk.word, "Market Closed"); assert.equal(closedMk.text, "Market Closed $31.50 / oz", "two words and the price, nothing else");
  assert.equal(closedMk.bg, "none", "market status is one calm line, not a filled block");
  assert.ok(closedMk.h >= 64 && closedMk.icon <= 34 && closedMk.px >= 18 && closedMk.weight >= 700, `the market line is easy to tap and easy to read (${JSON.stringify(closedMk)})`);
  assert.equal(await page.evaluate(() => { const w = document.querySelector("#marketWord").getBoundingClientRect(), n = document.querySelector("#silverText").getBoundingClientRect(); return Math.abs(w.bottom - n.bottom) < 8 && n.left > w.right; }), true, "the words and the price share one line");
  assert.equal(await page.locator(".o-header .brand, .o-lock-card img").count(), 0, "no logo on the owner screens");
  assert.ok(closedMk.right <= closedMk.vw, "the market block stays on the screen");
  await tapOk(page, "pick screen, market closed"); await fits("pick, market closed");
  await shot(page, tag("01a-pick-market-closed"));
  const openMk = await mk("live");
  assert.equal(openMk.word, "Market Open"); assert.equal(openMk.text, "Market Open $31.50 / oz");
  assert.equal(openMk.bg, "none", "open is calm, not a gold block");
  assert.match(await page.innerText("#ownerBand"), /Owner View\s+Only You See This/);
  assert.deepEqual((await page.locator("#quick .v-tile > span").allInnerTexts()).map((t) => t.trim()), ["Sterling", "Coins", "Bars", "Scrap", "More"]);
  assert.equal(await page.locator("#quick .v-tile svg.art").count(), 5, "every item tile has a picture");
  assert.equal(await page.isVisible("#pad"), false, "no number pad on the pick screen");
  assert.equal(await page.isVisible("#payBig"), false, "no pay card on the pick screen");
  assert.equal(await page.isVisible("#backBtn"), false, "nothing to go back to yet");
  assert.equal(await page.isVisible("#dots"), false, "no progress dots on the first screen: there is nothing behind him yet");
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("#dots li")].every((li) => li.querySelector("svg") && [...li.querySelectorAll("span")].every((x) => x.classList.contains("visually-hidden")))), true, "the step dots are pictures with no visible words");
  const tileArt = await page.evaluate(() => document.querySelector("#quick .v-tile svg.art").getBoundingClientRect().height);
  assert.ok(tileArt >= (label === "ipad" ? 120 : 80), `the tile pictures are big (${tileArt}px)`);
  assert.equal(await words(page, "#entry"), true, "no sentences on the pick screen");
  await tapOk(page, "pick screen"); await textOk(page, "pick screen"); await fits("pick");
  await guideIs(page, "pick", "#quick", "Tap Your Item");
  await shot(page, tag("01-pick"));

  // 2. Weigh: tapping a picture moves on by itself; the picked item, the number, the pad and Next
  await page.click('#quick [data-mat="sterling"]');
  assert.equal(await step(), "weigh"); await onlyPanel("weigh");
  assert.equal(await page.textContent("#whatName"), "Sterling Silver");
  assert.equal((await page.innerText("#heroName")).trim(), "Sterling Silver");
  assert.equal(await page.locator("#heroArt svg.art").count(), 1);
  assert.equal(await page.innerText("#amtUnit"), "Grams", "grams is the default");
  assert.equal(await page.isVisible("#quick"), false, "the tiles are gone");
  assert.equal(await page.isVisible("#silverLine"), false, "no silver price on the weigh screen");
  assert.equal(await page.isVisible("#backBtn"), true, "a big Back button");
  assert.equal(await page.isDisabled("#toPay"), true, "Next waits for a weight");
  assert.equal(await dots(), "done,now,todo");
  assert.equal(await page.isVisible("#dots"), true, "the dots sit in the header beside Back");
  assert.equal(await page.isVisible("#helpBtn"), false, "Help and Menu step aside while he weighs");
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("[data-step-panel=weigh] button")].filter((b) => b.getClientRects().length && !b.closest("#pad")).map((b) => b.id).join(",")), "heroBtn,changeHow,toPay", "the weigh screen has the pad and three other controls, nothing else");
  await tapOk(page, "weigh screen"); await textOk(page, "weigh screen"); await fits("weigh");
  await guideIs(page, "weigh, nothing typed", "#pad", "Type The Weight");
  await shot(page, tag("02-weigh"));
  await typePad(page, "500");
  assert.equal(await page.innerText("#amtVal"), "500");
  assert.equal(await page.evaluate(() => scrollY), 0, "typing does not move the page");
  assert.ok(await page.evaluate(() => window.__ag.state.lock && window.__ag.state.lock.price === 31.5), "price locked at the first number");
  await fits("weigh with a weight");
  await guideIs(page, "weigh, weight typed", "#toPay", "Tap Next");
  await shot(page, tag("02b-weigh-typed"));
  await page.click("#backBtn");
  assert.equal(await step(), "pick");
  assert.equal(await page.getAttribute('#quick [data-mat="sterling"]', "aria-pressed"), "true", "the weighed item is marked on the way back");
  await page.click('#quick [data-mat="sterling"]');
  assert.equal(await page.innerText("#amtVal"), "500", "Back and forward keep the weight");

  // 3. Pay: the amount on the bills card, Pay Them, and two quiet buttons
  await page.click("#toPay");
  assert.equal(await step(), "pay"); await onlyPanel("pay");
  const bigPay = (await page.innerText("#payBig")).trim();
  assert.match(bigPay, /^\$\d/); assert.notEqual(bigPay, "$0.00");
  assert.equal((await page.innerText("#payBtn")).trim(), "Pay Them");
  assert.match((await page.innerText("#marginLine")).replace(/\s+/g, " ").trim(), /^You Make \$\d+ · \d+%$/, "one short margin line: the dollars and the share");
  assert.equal(await page.locator(".s-pay svg.s-pay-art").count(), 1, "the pay card carries a cash picture");
  assert.equal(await page.isVisible("#pad"), false, "no number pad on the pay screen");
  assert.equal(await page.isVisible("#ownerBand"), true, "Owner View band shows");
  assert.equal(await dots(), "done,done,now");
  assert.equal(await words(page, "#entry"), true, "no sentences on the pay screen");
  assert.equal(await page.isVisible("#payClosed"), false, "no closed note while the market is open");
  await page.evaluate(() => { window.__ag.market.status = "closed"; window.__ag.paintMarket(); });
  assert.equal((await page.innerText("#payClosed")).trim(), "Market Closed", "the owner sees Market Closed on the pay card");
  await tapOk(page, "pay screen"); await textOk(page, "pay screen"); await fits("pay");
  await guideIs(page, "pay", "#payBtn", "Tap Pay Them");
  await shot(page, tag("03-pay-owner-view"));
  await page.click("#toCustomer");
  assert.equal(await page.evaluate(() => document.body.dataset.view), "customer");
  assert.equal(await page.isVisible("#ownerBand"), false);
  assert.equal(await page.isVisible("#marginLine"), false, "margin hidden in Customer View");
  assert.equal(await page.isVisible("#floorLine"), false);
  assert.equal(await page.isVisible("#payClosed"), false, "the Market Closed note is owner only");
  assert.equal(await page.isVisible("#otherAmount"), false, "Change Price hidden in Customer View");
  assert.equal(await page.isVisible("#moreBtn"), false, "Menu hidden in Customer View");
  assert.equal(await page.isVisible("#payBig"), true, "the payout stays");
  assert.equal((await guide(page)).on, false, "the guide is for the owner: it hides in Customer View");
  assert.equal((await page.innerText("#viewBtn")).trim(), "Back To Owner View");
  await fits("pay in customer view");
  await shot(page, tag("03b-pay-customer-view"));
  await page.evaluate(() => { location.hash = "#/customers"; });
  await settle(page, 300);
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "sale", "Customer View cannot leave the sale");
  await page.click("#viewBtn");
  assert.equal(await page.evaluate(() => document.body.dataset.view), "owner");

  // 3b. Add Item: the weighed item is kept, and the next one starts at Pick. Coins ask which coin.
  await page.click("#addAnother");
  assert.equal(await step(), "pick");
  assert.equal(await page.isVisible("#backBtn"), true, "Back returns to the amount");
  await page.click("#changeWhat");
  await page.waitForSelector("#whatSheet", { state: "visible" });
  assert.equal(await page.locator("#whatTiles .v-tile svg.art").count(), 10, "every item behind More has a picture");
  await tapOk(page, "item sheet", "#whatSheet");
  await shot(page, tag("04-more-items"));
  await page.click("#whatSheet .x");
  await page.click('#quick [data-mat="coins"]');
  await page.waitForSelector("#coins", { state: "visible" });
  await guideIs(page, "coin picker", "#coins", "Tap The Coin");
  assert.equal(await page.isVisible("#whatTiles"), false, "the coin picker shows only coins");
  await shot(page, tag("05-coins"));
  await page.click('#coins [data-coin="quarter90"]');
  assert.equal(await step(), "weigh", "picking a coin moves on by itself");
  assert.equal(await page.isVisible("#whatSheet"), false);
  assert.equal(await page.textContent("#whatName"), "Silver Coins");
  assert.equal(await page.innerText("#amtUnit"), "Quarters");
  assert.equal(await page.innerText("#amtVal"), "0", "a new item starts with a clean number");
  await typePad(page, "20");
  await page.click("#toPay");
  assert.equal(await page.locator("#items li").count(), 2, "both items are listed on the pay screen");
  assert.equal(await page.locator("#items [data-rm]").count(), 2);
  // the fullest this screen gets: two items, with Market Closed showing on the pay card. Checked with the market open too.
  for (const st of ["live", "closed"]) { await page.evaluate((v) => { window.__ag.market.status = v; window.__ag.paintMarket(); }, st); if (viewport.height >= 844) await fits(`pay with two items, market ${st}`); }
  await shot(page, tag("06-two-items"));

  // 4. Pay them: one confirm, then the paid screen with one big Print Receipt
  await page.click("#payBtn");
  await page.waitForSelector("#confirmSheet", { state: "visible" });
  assert.deepEqual((await page.locator("#paidBy .v-tile > span").allInnerTexts()).map((t) => t.trim()), ["Paid Cash", "Paid Check", "Paid Other"]);
  assert.equal(await page.isVisible("#payName"), false, "the name field is out of the way until he asks for it");
  assert.equal(await page.locator("#confirmSheet button:visible").count(), 5, "three ways to pay, Add Name and Close");
  await tapOk(page, "pay sheet", "#confirmSheet"); await textOk(page, "pay sheet", "#confirmSheet");
  await guideIs(page, "pay sheet", "#paidBy", "Tap How You Paid");
  await shot(page, tag("07-confirm"));
  await page.click("#addName");
  await page.fill("#payName", `${who.first} ${who.last}`);
  await page.click('#paidBy [data-p="Cash"]');                       // one tap: how he paid, and that he paid
  await page.waitForSelector("#paid:not([hidden])");
  const no = await page.evaluate(() => window.__ag.state.paid.no);
  assert.equal(no, 1001, "first receipt is No. 1001");
  assert.match(await page.innerText("#receiptHost .rc-no"), /1001/);
  assert.match(await page.innerText("#receiptHost"), new RegExp(`${who.first} ${who.last}`));
  assert.equal(await page.isVisible("#printBtn"), true);
  assert.equal((await page.innerText("#printBtn")).trim(), "Print");
  assert.equal((await page.innerText("#nextCustomer")).trim(), "Next Customer");
  assert.equal((await page.innerText("#saveCustomer")).trim(), "Save Customer");
  assert.equal((await page.innerText("#pdfBtn")).trim(), "PDF");
  assert.equal(await page.evaluate(() => document.querySelector("#printBtn").classList.contains("button-primary")), true, "Print is the main button");
  assert.equal(await step(), "paid");
  await guideIs(page, "paid", "#printBtn", "Tap Print");
  assert.equal(await page.evaluate(() => window.__sound.played.includes("key") && window.__sound.played[window.__sound.played.length - 1] === "done"), true, "the pad ticks and paying ends on the chime");
  assert.equal(await words(page, ".s-paid"), true, "no sentences on the paid screen");
  await tapOk(page, "paid screen", ".s-paid"); await textOk(page, "paid screen", ".s-paid");
  assert.match(await page.innerText("#receiptHost"), /Cash/, "the receipt says how he paid");
  const mark = await page.evaluate(() => document.querySelector(".s-paid .done-mark svg").getBoundingClientRect().height);
  assert.ok(mark >= 100, `the paid check mark is big (${mark}px)`);
  const nb = await page.evaluate(() => ({ bottom: Math.max(...["#printBtn", "#thankBtn", "#nextCustomer", "#saveCustomer", "#pdfBtn"].map((q) => document.querySelector(q).getBoundingClientRect().bottom)), vh: innerHeight, y: scrollY }));
  assert.ok(nb.y === 0 && nb.bottom <= nb.vh, `${label}: every paid button is on the first screen (ends at ${nb.bottom} of ${nb.vh})`);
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
  await guideIs(page, "paid, printed", "#thankBtn", "Tap Text Thank You");

  // 6. Save the customer from the paid screen
  await page.click("#saveCustomer");
  await page.waitForSelector("#flow:not([hidden])");
  assert.equal((await guide(page)).on, false, "no guide over the save-customer steps");
  assert.equal(await page.inputValue('#flowSheet [data-f="first"]'), who.first, "name carried over from the sale");
  assert.equal(await page.locator('#flowSheet [data-f="email"]').count(), 0, "no email field when saving a customer");
  assert.equal(await page.locator("#flowSheet input").count(), 3, "phone, first name, last name");
  await page.fill('#flowSheet [data-f="phone"]', who.phone);
  await page.click("#flowSheet [data-next]");
  await textOk(page, "consent step", "#flowSheet"); await tapOk(page, "consent step", "#flowSheet");
  assert.equal(await page.locator("#flowSheet input[type=checkbox]").count(), 1, "one thing to say yes to");
  const fine = await page.evaluate(() => { const el = document.querySelector('#flowSheet [data-c="ok_text"]').closest("label").querySelector("small"); const cs = getComputedStyle(el); return { text: el.innerText, px: parseFloat(cs.fontSize), color: cs.color, opacity: cs.opacity }; });
  assert.match(fine.text, /One thank-you text with a review link\. Reply STOP to opt out\. Msg & data rates may apply\./);
  assert.ok(fine.px >= 18 && fine.opacity === "1", `consent small print is legible (${fine.px}px, ${fine.color})`);
  await page.check('#flowSheet [data-c="ok_text"]');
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
  // One customer: the whole story. Three big numbers, then every sale with its items, weights, payout, how it was paid and its receipt.
  const det = await page.evaluate(() => { const d = document.querySelector("#customerDetail"); return { text: d.innerText.replace(/\s+/g, " "), sums: [...d.querySelectorAll(".c-sum > div")].map((x) => x.innerText.replace(/\s+/g, " ").trim()), sales: d.querySelectorAll(".c-sale").length,
    items: [...d.querySelectorAll(".c-sale li")].map((li) => ({ name: li.querySelector("span").firstChild.textContent.trim(), weight: li.querySelector("small").textContent.trim(), amount: li.querySelector(".num").textContent.trim() })), logo: d.querySelectorAll(".o-mono, img").length }; });
  assert.equal(det.sums.length, 3); assert.match(det.sums[0], /^1 Visit$/); assert.match(det.sums[1], /^\$[\d,]+ Paid Out$/); assert.match(det.sums[2], /Last Visit$/);
  assert.equal(det.sales, 1, "one card for each sale"); assert.ok(det.items.length >= 1 && det.items.every((i) => i.name && i.weight && /^\$/.test(i.amount)), `each item shows its name, weight and payout (${JSON.stringify(det.items)})`);
  assert.match(det.text, /Every Sale/); assert.match(det.text, /Paid (Cash|Check|Other)/); assert.match(det.text, /Receipt 1001/); assert.match(det.text, /Notes/);
  assert.equal(det.logo, 0, "no logo or initials circle on the customer page");
  await page.click('#customerDetail [data-receipt="1001"]');
  await page.waitForSelector("#reprintSheet", { state: "visible" });
  assert.match(await page.innerText("#reprintTitle"), /Receipt 1001/, "the receipt opens from the sale");
  await page.click("#reprintSheet [data-close]");
  await page.fill("#custNote", "Brings Flatware Most Months"); await page.locator("#custNote").blur();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("agowner:customers"))[0].note), "Brings Flatware Most Months", "the note is kept");
  await tapOk(page, "customer page", "[data-screen-panel=customer]"); await textOk(page, "customer page", "[data-screen-panel=customer]");
  await shot(page, tag("13-customer-page"));
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("agowner:customers")));
  assert.equal(stored.length, 1);
  assert.equal(JSON.stringify(stored).includes("spread"), false, "no private margin in the book");
  assert.equal(stored[0].photo_url, null); assert.equal(stored[0].account_status, "guest"); assert.equal(stored[0].member_id, null);

  // 7. Everything else lives behind More and Help
  await page.click("[data-screen-panel=customer] .o-back");
  await page.waitForSelector("[data-screen-panel=customers]", { state: "visible" });
  assert.match(await page.innerText("#customerList"), new RegExp(`${who.first} ${who.last}`));
  // The front of the book: three big numbers, then name, last visit and total. Nothing else.
  const front = await page.evaluate(() => ({ sums: [...document.querySelectorAll("#bookSum > div")].map((x) => x.innerText.replace(/\s+/g, " ").trim()), row: [...document.querySelectorAll("#customerList .c-row > *")].map((x) => x.innerText.replace(/\s+/g, " ").trim()), sumPx: parseFloat(getComputedStyle(document.querySelector("#bookSum b")).fontSize) }));
  assert.deepEqual(front.sums.map((t) => t.replace(/^\S+ /, "")), ["Customer", "Sale", "Paid Out"]); assert.ok(front.sumPx >= 21, "the summary numbers are big");
  assert.equal(front.row.length, 3, "a row is name, last visit and total"); assert.equal(front.row[0], `${who.first} ${who.last}`); assert.equal(front.row[1], "Last Visit Today"); assert.match(front.row[2], /^\$[\d,.]+$/);
  await tapOk(page, "customer list", "[data-screen-panel=customers]"); await textOk(page, "customer list", "[data-screen-panel=customers]");
  await shot(page, tag("12-customers"));
  await page.click("[data-screen-panel=customers] .o-back");
  await toSale(page);
  await page.click("#nextCustomer");
  assert.equal(await page.isVisible("#entry"), true, "Next Customer starts a clean sale");
  assert.equal(await step(), "pick");
  await page.click("#helpBtn");
  await page.waitForSelector("#helpSheet", { state: "visible" });
  assert.equal(await page.locator("#helpSheet .s-help li svg.art").count(), 4, "help is four numbered pictures");
  await textOk(page, "help", "#helpSheet"); await tapOk(page, "help", "#helpSheet");
  assert.equal(await page.locator("#helpSheet .s-help-more li svg.art").count(), 6, "the rest of help is pictures with captions");
  assert.equal(await words(page, "#helpSheet"), true, "no sentences in help");
  await shot(page, tag("11-help"));
  await page.click("#helpSheet [data-close].button");
  await page.click("#moreBtn");
  await page.waitForSelector("#moreSheet", { state: "visible" });
  assert.deepEqual((await page.locator("#moreSheet .s-menu > *").allInnerTexts()).map((t) => t.trim()), ["Home", "Receipts", "Silver Price", "Paper: Regular", "Sound: On", "Show Me How", "Sign Out"]);
  assert.equal((await guide(page)).on, false, "no guide over the menu");
  // Tap sounds: three short files loaded ahead of time, a tick on the pad, a click on buttons, a chime on Pay and Print, and a switch in the menu.
  const snd = await page.evaluate(() => ({ ready: window.__sound.ready.slice().sort(), played: [...new Set(window.__sound.played)].sort(), on: window.__sound.on }));
  assert.deepEqual(snd.ready, ["done", "key", "tap"], "the three sounds are loaded"); assert.equal(snd.on, true);
  assert.ok(snd.played.includes("tap"), "buttons click");
  await page.click("#soundLink");
  assert.equal((await page.innerText("#soundText")).trim(), "Sound: Off"); assert.equal(await page.evaluate(() => localStorage.getItem("agowner:sound")), "off");
  await page.click("#soundLink");
  assert.equal((await page.innerText("#soundText")).trim(), "Sound: On"); assert.equal(await page.evaluate(() => window.__sound.on), true);
  await tapOk(page, "menu", "#moreSheet"); await textOk(page, "menu", "#moreSheet");
  await shot(page, tag("14-more-menu"));
  await page.click('#moreSheet a[href="#/receipts"]');
  await page.waitForSelector("[data-screen-panel=receipts]", { state: "visible" });
  assert.match(await page.innerText("#historyBody"), /No\. 1001/);
  await shot(page, tag("15-receipts"));
  await page.click("[data-screen-panel=receipts] .o-back");
  await toSale(page);
  await page.click("#silverLine");
  await page.waitForSelector("#silverSheet", { state: "visible" });
  await shot(page, tag("16-silver-price"));
  await page.click("#silverSheet [data-close]");

  // 8. Second sale: weight, a different amount (owner only), a second receipt
  await page.click('#quick [data-mat="sterling"]');
  await typePad(page, "100"); await page.click("#toPay");
  await page.click("#otherAmount");
  await page.fill("#otherInput", "50");
  await page.click("#useOther");
  assert.equal((await page.innerText("#payBig")).trim(), "$50.00", "pays the amount he chose");
  await page.click("#payBtn"); await page.click('#paidBy [data-p="Cash"]');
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
  await page.click('#quick [data-mat="sterling"]');
  await page.click("#changeHow"); await page.click('#units [data-unit="dwt"]'); await page.click("#howSheet [data-close].button");
  assert.equal(await page.innerText("#amtUnit"), "Pennyweight");
  await typePad(page, "10"); await page.click("#toPay");
  const dwtPay = (await page.innerText("#payBig")).trim();
  await page.click("#backBtn");
  assert.equal(await step(), "weigh", "Back from Pay returns to the weight");
  await page.click("#changeHow"); await page.click('#units [data-unit="g"]'); await page.click("#howSheet [data-close].button");
  await page.click('#pad [data-k="back"]'); await page.click('#pad [data-k="back"]'); await typePad(page, "15.552"); await page.click("#toPay");
  assert.equal((await page.innerText("#payBig")).trim(), dwtPay, "10 pennyweight is 15.552 grams");
  assert.equal(await page.isVisible("#movedLine"), false);
  await page.evaluate(() => { window.__ag.market.silver = { ...window.__ag.market.silver, price: 33 }; window.__ag.render(); });
  assert.equal(await page.isVisible("#movedLine"), true, "owner is told the price moved");
  await page.click("#useNew");
  assert.equal(await page.evaluate(() => window.__ag.state.lock.price), 33);
  assert.notEqual((await page.innerText("#payBig")).trim(), dwtPay, "new price changes the payout");

  // 8c. The guide: each hint shows only until he first uses what it points at, then never again on this device.
  await page.click("#backBtn"); await page.click("#backBtn");
  assert.equal(await step(), "pick");
  const mem = await page.evaluate(() => JSON.parse(localStorage.getItem("agowner:guide")));
  for (const k of ["home", "pick", "coin", "weigh", "next", "pay", "paid", "print", "nextCustomer"]) assert.equal(mem.used[k], true, `the "${k}" hint was retired when he used it`);
  assert.equal((await guide(page)).on, false, "he has tapped an item before: the Pick screen no longer points at the tiles");
  assert.equal(await page.evaluate(() => window.__ag.guide.on("pick")), false); assert.equal(await page.evaluate(() => window.__ag.guide.on("items")), true, "a hint he has not used yet is still waiting");
  await page.reload(); await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  assert.equal((await guide(page)).on, false, "it stays retired after a reload: the sale stays quiet");
  await page.click("#homeBtn"); await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
  assert.equal((await guide(page)).on, false, "and Home no longer points at Start A Sale");
  await page.click("#homeSale"); await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  // a hint he never acts on also retires, after three showings
  await page.evaluate(() => { const g = JSON.parse(localStorage.getItem("agowner:guide")); g.seen.items = 3; localStorage.setItem("agowner:guide", JSON.stringify(g)); });
  await page.click("#changeWhat"); await page.waitForSelector("#whatTiles", { state: "visible" });
  assert.equal((await guide(page)).on, false, "shown three times and never used: it stops asking");
  await page.click("#whatSheet [data-close]");
  // the pulse is finite: three slow pulses, then still
  assert.equal(await page.evaluate(() => { const rule = [...document.styleSheets].flatMap((sh) => { try { return [...sh.cssRules]; } catch { return []; } }).find((r) => r.selectorText === ".g-ring.is-on"); return rule.style.animationIterationCount; }), "3", "the ring never loops forever");
  // a device from before this change (it only counted finished sales) is treated as having used every sale step
  await page.evaluate(() => { localStorage.setItem("agowner:guide", JSON.stringify({ sales: 2 })); window.__ag.guide.update(); });
  assert.equal(await page.evaluate(() => ["pick", "weigh", "pay", "print"].every((k) => !window.__ag.guide.on(k)) && window.__ag.guide.on("home")), true, "an older device keeps quiet on the sale, and shows the new Home hint once");
  await page.evaluate(() => { const g = { used: {}, seen: {} }; for (const k of ["home", "pick", "items", "coin", "weigh", "next", "pay", "paid", "print", "thank", "nextCustomer"]) g.used[k] = true; localStorage.setItem("agowner:guide", JSON.stringify(g)); window.__ag.guide.update(); });
  assert.equal(await page.evaluate(() => window.__ag.guide.on()), false, "with everything used, nothing is left to show");
  // Show Me How brings the whole lesson back for one sale
  await page.click("#moreBtn"); await page.click("#showGuide");
  assert.equal(await page.isVisible("#moreSheet"), false);
  await guideIs(page, "Show Me How", "#homeSale", "Tap Start A Sale");
  await page.click("#homeSale");
  await guideIs(page, "Show Me How, on the sale", "#quick", "Tap Your Item");
  await page.click('#quick [data-mat="sterling"]');
  await guideIs(page, "Show Me How, next step", "#pad", "Type The Weight");
  await page.click('#pad [data-k="5"]');
  await guideIs(page, "Show Me How, after typing", "#toPay", "Tap Next");
  await page.click("#toPay");

  // 9. Sign out locks it again
  assert.equal(await page.isVisible("#moreBtn"), false, "Menu is out of the way on the pay screen");
  await page.click("#backBtn"); await page.click("#backBtn");        // Back twice returns to Pick, where Help and Menu live
  assert.equal(await step(), "pick");
  await page.click("#moreBtn"); await page.click("#signOut");
  await page.waitForSelector("#lock", { state: "visible" });

  assert.deepEqual(errors, [], `${label} console errors`);
  await context.close();
  console.log(`${label}: ok`);
}

// Every phone size: the number pad is never covered by anything, the keys are 56px or more, three fast taps land,
// and each of the four screens fits (or, on the smallest phones, comes close).
async function runPad(label, viewport) {
  const { context, page, errors } = await open(viewport, true);
  const slack = viewport.height >= 560 ? 1 : 40;                    // 320x568 and up: no clipping at all; 375x548 comes close
  await page.goto(`${base}/owner`);
  await page.waitForSelector("#lock", { state: "visible" });
  assert.equal((await page.innerText('label[for="lockCode"]')).trim(), "Type Your Code");
  await page.fill("#lockCode", CODE); await page.click("#lockBtn");
  await toSale(page);
  await page.waitForFunction(() => document.querySelector("#silverText").textContent.includes("$31.50"));
  const over = (what) => page.evaluate(() => ({ extra: document.documentElement.scrollHeight - innerHeight, side: document.documentElement.scrollWidth - innerWidth })).then((f) => { assert.ok(f.extra <= slack, `${label} ${what}: fits the screen (${f.extra}px over, ${slack} allowed)`); assert.ok(f.side <= 1, `${label} ${what}: nothing runs off the side (${f.side}px)`); });
  const inView = (sel) => page.evaluate((q) => { const el = document.querySelector(q), r = el.getBoundingClientRect(), band = document.querySelector("#ownerBand").getBoundingClientRect().bottom; const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= band - 1 && r.bottom <= innerHeight + 0.5 && !!hit && (el === hit || el.contains(hit)); }, sel);
  // Pick, with the market closed (the biggest state of the market block)
  await page.evaluate(() => { window.__ag.market.status = "closed"; window.__ag.paintMarket(); });
  assert.equal(await page.evaluate(() => { const b = document.querySelector("#silverLine").getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.height >= 64 && document.querySelector("#marketWord").scrollWidth <= document.querySelector("#marketWord").clientWidth + 0.5; }), true, `${label}: the market block is whole and on the screen`);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("#quick .v-tile > span")].every((x) => x.scrollWidth <= x.parentElement.clientWidth + 0.5)), true, `${label}: tile labels fit`);
  await tapOk(page, `${label} pick`); await textOk(page, `${label} pick`); await over("pick");
  if (shots && viewport.height < 700) await page.screenshot({ path: join(shots, `small-${viewport.width}x${viewport.height}-1-pick.png`) });
  await page.click('#quick [data-mat="sterling"]');
  // Weigh: every key is clear at every scroll position
  const covered = () => page.evaluate(async () => {
    const out = []; const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    for (let y = 0; y <= max + 40; y += 40) {
      scrollTo(0, Math.min(y, max));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      for (const key of document.querySelectorAll("#pad button")) {
        const r = key.getBoundingClientRect();
        for (const [x, yy] of [[r.left + r.width / 2, r.top + 4], [r.left + r.width / 2, r.bottom - 4]]) {
          if (yy < 0 || yy > innerHeight) continue;                    // off screen is fine; under something else is not
          const hit = document.elementFromPoint(x, yy);
          if (!hit || !(hit === key || key.contains(hit))) out.push(`${key.dataset.k}@${Math.round(scrollY)}`);
        }
      }
    }
    scrollTo(0, 0);
    return [...new Set(out)];
  });
  await settle(page, 400);
  assert.deepEqual(await covered(), [], `${label}: nothing covers a pad key`);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("#pad button")].every((k) => k.getBoundingClientRect().height >= 63.5)), true, `${label}: pad keys are at least 64px tall`);
  assert.equal(await page.evaluate(() => { const r = document.querySelector('#pad [data-k="0"]').getBoundingClientRect(); return r.bottom <= innerHeight && r.top > 0; }), true, `${label}: the whole pad, 0 and backspace row included, is on the first screen`);
  assert.equal(await page.evaluate(() => { const b = document.querySelector('#pad [data-k="back"] svg path'); return getComputedStyle(b).strokeWidth; }), "2.6px", "the backspace stays heavy");
  await tapOk(page, `${label} weigh`); await textOk(page, `${label} weigh`); await over("weigh");
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#ownerBand button, .o-header button")].filter((el) => el.getClientRects().length && (el.getBoundingClientRect().right > innerWidth + 0.5 || el.getBoundingClientRect().left < -0.5)).map((el) => el.id)), [], `${label}: Back, Help and Menu all stay on the screen`);
  // three fast finger taps with no pause: the keys hold still, so all three land and the page does not move
  for (const ch of "500") { const r = await page.locator(`#pad [data-k="${ch}"]`).boundingBox(); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); }
  await settle(page, 300);
  assert.equal(await page.innerText("#amtVal"), "500", `${label}: three fast taps all land`);
  const whole = () => page.evaluate(() => { const b = document.querySelector("#amtVal"); return b.scrollWidth <= b.clientWidth + 0.5 && b.getBoundingClientRect().right <= document.querySelector("#changeHow").getBoundingClientRect().left + 0.5; });
  assert.equal(await whole(), true, `${label}: the typed number is not cut off`);
  await page.evaluate(() => { for (const k of ["back", "back", "back", "1", "2", "5", "0", ".", "5"]) window.__ag.key(k); });
  assert.equal(await page.innerText("#amtVal"), "1250.5"); assert.equal(await whole(), true, `${label}: a long number is not cut off either`);
  await page.evaluate(() => { for (const k of ["back", "back", "back", "back", "back", "back", "5", "0", "0"]) window.__ag.key(k); });
  assert.equal(await page.innerText("#amtVal"), "500");
  assert.equal(await page.evaluate(() => scrollY), 0, `${label}: typing does not move the page`);
  assert.equal(await inView("#amount"), true, `${label}: the weight stays in view`);
  if (viewport.height >= 560) assert.equal(await inView("#toPay"), true, `${label}: Next is fully in view with the pad`);
  if (shots && viewport.height < 700) await page.screenshot({ path: join(shots, `small-${viewport.width}x${viewport.height}-2-weigh.png`) });
  assert.deepEqual(await covered(), [], `${label}: nothing covers a pad key after typing`);
  await page.click("#toPay");
  // Pay
  await settle(page, 400);
  assert.equal(await inView("#payBig"), true, `${label}: the pay amount is in view`);
  assert.equal(await inView("#payBtn"), true, `${label}: Pay Them is fully in view`);
  await tapOk(page, `${label} pay`); await textOk(page, `${label} pay`); await over("pay");
  if (viewport.height >= 560) { assert.equal(await inView("#addAnother"), true, `${label}: Add Item is fully in view`); assert.equal(await inView("#otherAmount"), true, `${label}: Change Price is fully in view`); }
  if (shots && viewport.height < 700) await page.screenshot({ path: join(shots, `small-${viewport.width}x${viewport.height}-3-pay.png`) });
  await page.click("#payBtn"); await page.click('#paidBy [data-p="Cash"]');
  await page.waitForSelector("#paid:not([hidden])");
  await settle(page, 900);
  // Paid
  assert.equal(await inView("#printBtn"), true, `${label}: Print is in view`);
  assert.equal(await inView("#nextCustomer"), true, `${label}: Next Customer is on the first paid screen`);
  await tapOk(page, `${label} paid`, ".s-paid");
  if (shots && viewport.height < 700) await page.screenshot({ path: join(shots, `small-${viewport.width}x${viewport.height}-4-paid.png`) });
  assert.deepEqual(errors, [], `${label} console errors`);
  await context.close();
  console.log(`${label}: ok`);
}

// My Margins: his own numbers, what he makes on a small lot and a large one, the minimum, Larger Lots, and Today / This Week.
async function runMargin(label, viewport, isMobile) {
  const { context, page, errors } = await open(viewport, isMobile);
  const tag = (n) => `margin-${label}-${n}`;
  await page.goto(`${base}/owner`);
  await page.fill("#lockCode", CODE); await page.click("#lockBtn");
  await toSale(page);
  await page.waitForFunction(() => document.querySelector("#silverText").textContent.includes("$31.50"));
  const narrow = viewport.width < 360;                                 // a narrow phone sets Today over This Week, with no dot between
  const text = async (sel) => { const t = (await page.innerText(sel)).replace(/\s+/g, " ").trim(); return narrow && /Line|Made$/.test(sel) && sel !== "#marginLine" && sel !== "#floorLine" ? t.replace(/(\$[\d,]+) This Week/, "$1 · This Week") : t; };
  const fits = (what) => page.evaluate(() => ({ extra: document.documentElement.scrollHeight - innerHeight, side: document.documentElement.scrollWidth - innerWidth })).then((f) => { assert.ok(f.extra <= 1, `${label} ${what}: fits the screen (${f.extra}px over)`); assert.ok(f.side <= 1, `${label} ${what}: nothing runs off the side`); });
  const weigh = async (grams) => { await page.evaluate((g) => { const ag = window.__ag; ag.state.draft.amount = String(g); ag.state.draft.override = ""; ag.render(); }, grams); };
  const go = async (hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(250); };
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("agcalc:margins")));
  const dollars = (t) => +t.replace(/[^0-9.]/g, "");

  // 1. Nothing sold yet: no Today line. A small lot and a large lot make very different money, at the same share.
  await page.click('#quick [data-mat="sterling"]');
  for (const k of ["5", "0", "0"]) await page.click(`#pad [data-k="${k}"]`);
  await page.click("#toPay");
  assert.equal(await text("#payBig"), "$374.72"); assert.equal(await text("#marginLine"), "You Make $70 · 15%");
  assert.equal(await page.isVisible("#floorLine"), false, "no minimum set, no warning");
  await tapOk(page, `${label} pay`); await textOk(page, `${label} pay`); await fits("pay, 500 g");
  await shot(page, tag("1-pay-500-grams"));
  await weigh(5000);
  assert.equal(await text("#payBig"), "$3,747.17"); assert.equal(await text("#marginLine"), "You Make $703 · 15%", "ten times the silver, ten times the money");
  await fits("pay, 5,000 g"); await shot(page, tag("2-pay-5000-grams"));
  await page.click("#toCustomer");
  for (const sel of ["#marginLine", "#floorLine", "#homeBtn", "#moreBtn"]) assert.equal(await page.isVisible(sel), false, `${sel} is hidden in Customer View`);
  assert.equal((await text(".s-pay")).includes("%"), false, "no share in Customer View");
  await page.click("#viewBtn");

  // 2. Paid: Home and My Money now say what he made today and this week. The sale steps stay clean.
  await page.click("#payBtn"); await page.click('#paidBy [data-p="Cash"]');
  await page.waitForSelector("#printBtn", { state: "visible" });
  await page.click("#nextCustomer");
  assert.equal(await page.locator("#madeLine").count(), 0, "no Today line on the Pick screen");
  assert.equal((await text("[data-step-panel=pick]")).includes("You Made"), false);
  await page.click("#toCustomer");
  await go("#/margins");
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "sale", "My Margins does not open in Customer View");
  await go("#/money");
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "sale", "My Money does not open in Customer View");
  await go("#/setup");
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "sale", "the walkthrough does not open in Customer View");
  await page.click("#viewBtn");
  await page.click("#homeBtn");
  await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
  assert.equal(await text("#homeMade"), "Today You Made $703 · This Week $703");
  await tapOk(page, `${label} home`, "[data-screen-panel=home]"); await textOk(page, `${label} home`, "[data-screen-panel=home]");
  assert.ok((await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)) <= 1, `${label}: Home fits the screen with the Today line`);
  assert.equal((await guide(page)).on, false, `${label}: he has used Start A Sale, so Home no longer points at it`);
  await shot(page, tag("3-home-today-this-week"));
  await page.click("#homeMoney");
  await page.waitForSelector("[data-screen-panel=money]", { state: "visible" });
  assert.equal(await text("#moneyBody"), "Today You Made $703 This Week $703");
  assert.deepEqual((await page.locator(".y-links > *").allInnerTexts()).map((t) => t.trim()), ["Receipts"]);
  await tapOk(page, `${label} money`, "[data-screen-panel=money]"); await textOk(page, `${label} money`, "[data-screen-panel=money]");
  await shot(page, tag("3b-my-money"));

  // 3. My Money shows his numbers as pictures and big figures. Until he answers, they are labeled as starting numbers.
  const card = (name) => text(`#moneySummary .n-card:has-text("${name}")`);
  assert.equal(await text("#moneySummary .m-note"), "Tap Set My Numbers To Start");
  assert.equal(await page.locator("#moneySummary .n-card").count(), 10, "one card for each item he buys");
  assert.equal(await page.locator("#moneySummary .n-card svg").count(), 10, "each with its picture");
  assert.equal(await card("Sterling Silver"), "Sterling Silver 500 Grams: You Make $70 You Pay 80%");
  assert.equal(await text("#changeAnswers"), "Set My Numbers");
  const buttonUp = () => page.evaluate(() => { scrollTo(0, 0); const b = document.querySelector("#changeAnswers").getBoundingClientRect(), c = document.querySelector("#moneySummary .n-card").getBoundingClientRect(), f = document.querySelector("#moneyBody").getBoundingClientRect(); return b.top >= f.bottom && b.bottom <= c.top && b.bottom <= innerHeight; });
  assert.equal(await buttonUp(), true, `${label}: Set My Numbers sits right under the two figures, in view without scrolling`);
  assert.equal(/recovery|melt|spread|margin|basis/i.test(await text("[data-screen-panel=money]")), false, "no jargon on My Money");
  await tapOk(page, `${label} money, numbers`, "[data-screen-panel=money]"); await textOk(page, `${label} money, numbers`, "[data-screen-panel=money]");
  assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, `${label}: My Money does not run off the side`);

  // 4. The walkthrough: one question to a page, a picture, a few words, big taps
  const q = () => text("#setupBody .w-q"), choices = async () => (await page.locator("#setupBody .w-choice").allInnerTexts()).map((t) => t.trim());
  const pick = (label2) => page.locator("#setupBody .w-choice, #setupBody .button, #setupBody .w-tile", { hasText: new RegExp(`^\\s*${label2.replace(/[$.?]/g, "\\$&")}\\s*$`) }).first().click();
  const onePage = async (what) => {                                     // every page: one question, a picture, nothing clipped, big taps, big words
    const shape = await page.evaluate(() => { const b = document.querySelector("#setupBody"); return { qs: b.querySelectorAll("h1").length, pics: b.querySelectorAll(".w-pic svg, .w-tile svg").length, words: b.querySelector("h1").textContent.trim().split(/\s+/).length, over: document.documentElement.scrollHeight - innerHeight, side: document.documentElement.scrollWidth - innerWidth, header: getComputedStyle(document.querySelector(".o-header")).display }; });
    assert.equal(shape.qs, 1, `${label} ${what}: one question to a page`); assert.ok(shape.pics >= 1, `${label} ${what}: a picture`); assert.ok(shape.words <= 8, `${label} ${what}: a few words`);
    assert.ok(shape.over <= 1 && shape.side <= 1, `${label} ${what}: fits the screen (${shape.over}px over)`); assert.equal(shape.header, "none", "nothing else on the screen");
    assert.equal(/recovery|melt|spread|margin|basis/i.test(await text("[data-screen-panel=setup]")), false, `${label} ${what}: no jargon`);
    await tapOk(page, `${label} ${what}`, "[data-screen-panel=setup]"); await textOk(page, `${label} ${what}`, "[data-screen-panel=setup]");
  };
  await page.click("#changeAnswers");
  await page.waitForSelector("[data-screen-panel=setup]", { state: "visible" });
  await settle(page, 450);
  assert.equal(await q(), "Your Numbers"); await onePage("intro"); await shot(page, tag("4-setup-start"));
  assert.equal(await page.locator("#setupBody [data-reset]").count(), 0, "nothing to go back to yet");
  await pick("Start");
  assert.equal(await q(), "When You Buy This, You Pay About…"); assert.deepEqual(await choices(), ["70%", "75%", "80%", "85%", "Other"]);
  assert.equal(await text('#setupBody .w-choice[aria-pressed="true"]'), "80%", "his current number is marked"); assert.equal(await text("#setupBody .w-item"), "Sterling Silver");
  await settle(page, 450); await onePage("you pay"); await shot(page, tag("5-setup-you-pay"));
  await pick("75%");
  assert.equal(await q(), "The Refiner Pays You About…"); assert.deepEqual(await choices(), ["90%", "93%", "95%", "98%", "Other"]);
  await settle(page, 450); await onePage("refiner pays");
  await pick("95%");
  assert.equal(await q(), "On 500 Grams"); assert.equal(await text("#setupBody .w-two"), "You Pay $351.30 You Make $94", "the dollars, worked out for him");
  await settle(page, 450); await onePage("check"); await shot(page, tag("6-setup-check"));
  assert.equal(await page.evaluate(() => localStorage.getItem("agcalc:margins")), null, "nothing is saved until the end");
  await pick("Looks Right");
  assert.equal(await q(), "Set Other Items Too?"); await settle(page, 450); await onePage("other items");
  await pick("Yes");
  assert.equal(await q(), "Which One?"); assert.equal(await page.locator("#setupBody .w-tile").count(), 9); assert.equal(await page.locator('#setupBody [data-item="plated"]').count(), 0);
  await settle(page, 450); await tapOk(page, `${label} which one`, "[data-screen-panel=setup]"); await textOk(page, `${label} which one`, "[data-screen-panel=setup]"); await shot(page, tag("7-setup-which-one"));
  // coins, with an in-between number through Other
  await page.click('#setupBody [data-item="coins"]');
  assert.deepEqual(await choices(), ["80%", "85%", "90%", "95%", "Other"]); assert.equal(await text("#setupBody .w-item"), "Silver Coins");
  await pick("Other");
  assert.equal(await text("#setupBody .w-step b"), "90%"); await settle(page, 450); await onePage("other number");
  await page.click('#setupBody [data-d="-1"]'); await page.click('#setupBody [data-d="-1"]');
  assert.equal(await text("#setupBody .w-step b"), "88%");
  await pick("Next"); await pick("98%");
  assert.equal(await q(), "On 40 Coins"); await pick("Looks Right");
  assert.equal(await page.getAttribute('#setupBody [data-item="coins"]', "data-done"), "true", "the item he set is ticked");
  // bars: an answer that would lose money is stopped on the spot
  await page.click('#setupBody [data-item="bullion"]');
  await pick("97%"); await pick("94%");
  assert.equal(await q(), "This Loses Money"); assert.equal(await page.locator("#setupBody [data-yes]").count(), 0, "a losing answer cannot be accepted");
  await settle(page, 450); await onePage("loses money"); await shot(page, tag("8-setup-loses-money"));
  await pick("Pick Again");
  assert.equal(await q(), "When You Buy This, You Pay About…"); await pick("92%"); await pick("99%"); await pick("Looks Right");
  await pick("Done");
  assert.equal(await q(), "Warn You On Small Sales?"); await settle(page, 450); await onePage("small sales");
  await pick("Yes");
  assert.equal(await q(), "Warn When You Make Under…"); assert.deepEqual(await choices(), ["$10", "$20", "$50", "Other"]);
  await pick("$50");
  assert.equal(await q(), "Pay More On Big Lots?"); await settle(page, 450); await onePage("big lots");
  await pick("Yes");
  assert.equal(await q(), "A Big Lot Is Over…"); assert.deepEqual(await choices(), ["500 Grams", "1,000 Grams", "2,000 Grams", "Other"]);
  await pick("500 Grams");
  assert.equal(await q(), "On Big Lots, You Pay About…"); assert.deepEqual(await choices(), ["77%", "80%", "83%", "Other"], "more than he pays now, less than the refiner pays him");
  await pick("Other");
  for (let i = 0; i < 5; i++) await page.click('#setupBody [data-d="1"]');
  assert.equal(await text("#setupBody .w-step b"), "85%"); await pick("Next");
  assert.equal(await q(), "On 1,000 Grams"); assert.equal(await text("#setupBody .w-two"), "You Pay $796.27 You Make $94");
  assert.equal(await page.evaluate(() => localStorage.getItem("agcalc:margins")), null, "still nothing saved");
  await pick("Looks Right");
  assert.equal(await q(), "All Set"); await settle(page, 450); await onePage("all set");
  const saved = await stored();
  assert.deepEqual([saved.rates.sterling, saved.rates.coins, saved.rates.bullion, saved.rates.scrap], [{ pay: 0.75, back: 0.95 }, { pay: 0.88, back: 0.98 }, { pay: 0.92, back: 0.99 }, { pay: 0.75, back: 0.93 }], "his answers, and the starting numbers where he did not answer");
  assert.deepEqual([saved.floor, saved.tiers.on, saved.tiers.bands.sterling, saved.setup.done], [{ on: true, amount: 50 }, true, { cut: 500, over: { pay: 0.85, back: 0.95 } }, true]);
  assert.equal(await page.evaluate(() => localStorage.getItem("agdesk:settings")), null, "the Buy Desk's settings are never written");
  await pick("See My Money");
  await page.waitForSelector("[data-screen-panel=money]", { state: "visible" });
  assert.equal(await page.locator("#moneySummary .m-note").count(), 0, "the note goes once he has finished the walkthrough");
  assert.equal(await text("#changeAnswers"), "Change My Answers"); assert.equal(await buttonUp(), true, `${label}: Change My Answers is in view without scrolling`);
  assert.equal(await card("Sterling Silver"), "Sterling Silver 500 Grams: You Make $94 You Pay 75%");
  assert.equal(await card("Small Sale Warning"), "Small Sale Warning Under $50"); assert.equal(await card("Big Lots"), "Big Lots Over 500 Grams You Pay 85%");
  await tapOk(page, `${label} money, his numbers`, "[data-screen-panel=money]"); await textOk(page, `${label} money, his numbers`, "[data-screen-panel=money]");
  await shot(page, tag("9-my-money-his-numbers"));

  // 5. The sale just shows the right numbers: his share, the small-sale warning, and the big-lot numbers
  await go("#/sale");
  await page.click('#quick [data-mat="sterling"]');
  for (const k of ["1", "0", "0"]) await page.click(`#pad [data-k="${k}"]`);
  await page.click("#toPay");
  assert.equal(await text("#payBig"), "$70.26"); assert.equal(await text("#marginLine"), "You Make $19 · 20%", "the sale uses his answer");
  await page.evaluate(() => { window.__ag.market.status = "closed"; window.__ag.paintMarket(); });   // the fullest the pay card gets
  assert.equal(await text("#floorLine"), "This Sale Makes Less Than Your Minimum");
  assert.equal(await page.isEnabled("#payBtn"), true, "a warning only: he can still pay, and the amount is unchanged");
  assert.equal(await page.evaluate(() => { const c = getComputedStyle(document.querySelector("#floorLine")).color.match(/\d+/g).map(Number); return c[0] > 200 && c[1] > 170 && c[2] < 180; }), true, "the warning is amber");
  await tapOk(page, `${label} pay, warning`); await textOk(page, `${label} pay, warning`); await fits("pay, with the warning");
  await shot(page, tag("6b-pay-below-minimum"));
  await page.click("#toCustomer");
  assert.equal(await page.isVisible("#floorLine"), false, "the warning is hidden in Customer View");
  await page.click("#viewBtn");
  await weigh(5000);
  assert.equal(await text("#payBig"), "$3,981.37"); assert.equal(await text("#marginLine"), "You Make $468 · 10%", "over 500 grams uses the big-lot number");
  assert.equal(await page.isVisible("#floorLine"), false, "a big lot clears the minimum");
  await weigh(500);
  assert.equal(await text("#payBig"), "$351.30", "exactly 500 grams is not a big lot"); assert.equal(await text("#marginLine"), "You Make $94 · 20%");
  const receipt = await page.evaluate(() => window.__ag.history()[0]);
  assert.equal(receipt.total, 3747.17, "the receipt already paid keeps the numbers it was saved with"); assert.equal(Math.round(receipt.private.spread), 703);

  // 6. Leaving partway changes nothing
  await go("#/setup"); await page.waitForSelector("[data-screen-panel=setup]", { state: "visible" });
  await pick("Start"); await pick("70%");
  assert.equal(await page.isVisible("#setupBack"), true); await page.click("#setupBack");
  assert.equal(await q(), "When You Buy This, You Pay About…", "Back goes one page back");
  await pick("70%"); await page.click("#setupClose");
  await page.waitForSelector("[data-screen-panel=money]", { state: "visible" });
  assert.equal((await stored()).rates.sterling.pay, 0.75, "closing partway keeps what he had");

  // 7. He can go back to the starting numbers
  await page.click("#changeAnswers"); await page.waitForSelector("[data-screen-panel=setup]", { state: "visible" });
  await pick("Use Starting Numbers");
  await page.waitForSelector("[data-screen-panel=money]", { state: "visible" });
  const fresh = await stored();
  assert.deepEqual([fresh.rates.sterling, fresh.rates.coins, fresh.tiers.on, fresh.tiers.bands.sterling.over, fresh.floor, fresh.setup.done], [{ pay: 0.8, back: 0.95 }, { pay: 0.9, back: 0.98 }, false, null, { on: false, amount: 0 }, false]);
  assert.equal(await text("#changeAnswers"), "Set My Numbers");
  await go("#/sale"); assert.equal(await text("#payBig"), "$374.72", "the sale in hand goes back too"); assert.equal(await text("#marginLine"), "You Make $70 · 15%");

  // 8. The book and the receipts say what he made; the customer record never does
  await page.evaluate(() => { const r = window.__ag.history()[0];        // the book keeps the customer's side of the sale only
    window.__owner.book.save({ first: "Sample", last: "Customer 3", phone: "7135550103" }, { receipt_no: String(r.no), sold_at: r.at, payment: r.paidBy, total_cents: Math.round(r.total * 100),
      items: r.lines.map((l) => ({ label: l.title, purity: l.purity, weight: l.weight, amount_cents: Math.round(l.amount * 100) })) }); });
  await go("#/customers");
  await page.waitForSelector("[data-screen-panel=customers]", { state: "visible" });
  assert.equal(await page.locator("#bookMade").count(), 0); assert.equal((await text("[data-screen-panel=customers]")).includes("You Made"), false, "Today and This Week are on Home and My Money only, not on Customers");
  assert.equal(await page.locator("#bookSum > div").count(), 3, "Customers, Sales and Paid Out stay as they are");
  await textOk(page, `${label} book`, "[data-screen-panel=customers]");
  await shot(page, tag("8-book-front"));
  assert.equal(await page.evaluate(() => /spread|private|melt/.test(localStorage.getItem("agowner:customers"))), false, "no margin on a customer");
  await go("#/receipts");
  assert.equal(await page.locator("#histMade").count(), 0); assert.match(await text("#historyBody"), /Made \$703/);
  assert.deepEqual(errors, [], `${label} console errors`);
  await context.close();
  console.log(`${label}: ok`);
}

// Wide screens (1024 and 1440): layouts made for the space. Home as three cards in a row, the sale in two columns with
// the sale so far on the right, Customers as list and detail side by side, and My Margins as a grid.
async function runDesk(label, viewport) {
  const { context, page, errors } = await open(viewport, false);
  const tag = (n) => `desk-${label}-${n}`;
  const text = async (sel) => (await page.innerText(sel)).replace(/\s+/g, " ").trim();
  const box = (sel) => page.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; }, sel);
  const noSideScroll = async (what) => assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, `${label} ${what}: nothing runs off the side`);
  const layout = [];                                                  // layout findings, reported together at the end
  const fits = async (what) => { const over = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight); if (over > 1) layout.push(`${label} ${what}: ${over}px taller than the screen`); };
  const cols = (sel) => page.evaluate((q) => new Set([...document.querySelectorAll(q)].map((el) => Math.round(el.getBoundingClientRect().left))).size, sel);
  await page.goto(`${base}/owner`);
  await page.fill("#lockCode", CODE); await page.click("#lockBtn");

  // Home: three large cards side by side, using the width
  await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
  await page.mouse.move(2, 2); await settle(page, 600);                // let the screen settle, with the pointer off the cards
  const cards = await page.evaluate(() => [...document.querySelectorAll(".h-card")].map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: Math.round(r.top), w: r.width, h: r.height }; }));
  assert.equal(cards.length, 3); assert.ok(Math.abs(cards[0].top - cards[1].top) <= 1 && Math.abs(cards[1].top - cards[2].top) <= 1 && cards[0].right < cards[1].left && cards[1].right < cards[2].left, `${label}: the three choices sit side by side`);
  assert.ok(cards.every((c) => c.w >= 260 && c.h >= 300), `${label}: the cards are large (${JSON.stringify(cards.map((c) => [Math.round(c.w), Math.round(c.h)]))})`);
  assert.ok(cards[2].right - cards[0].left >= viewport.width * 0.78 && cards[0].left >= 40 && viewport.width - cards[2].right >= 40, `${label}: Home uses the width, with margins`);
  // the three cards stay level, whichever one the pointer is over
  for (const id of ["#homeSale", "#homeCustomers", "#homeMoney"]) { await page.hover(id); await settle(page, 250);
    const tops = await page.evaluate(() => [...document.querySelectorAll(".h-card")].map((el) => el.getBoundingClientRect().top));
    assert.ok(Math.max(...tops) - Math.min(...tops) < 0.5, `${label}: the Home cards sit level with the pointer on ${id} (${tops.map((t) => t.toFixed(1))})`); }
  await page.mouse.move(2, 2);
  await tapOk(page, `${label} home`, "[data-screen-panel=home]"); await textOk(page, `${label} home`, "[data-screen-panel=home]"); await noSideScroll("home"); await fits("home");
  await guideIs(page, `${label} home`, "#homeSale", "Tap Start A Sale");
  await shot(page, tag("1-home"));
  await page.click("#homeSale");
  await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  await page.waitForFunction(() => document.querySelector("#silverText").textContent.includes("$31.50"));

  // The sale: the step on the left, the sale so far on the right
  const twoCols = async (leftSel, what) => { const l = await box(leftSel), r = await box("#deskSum"); if (!(r.width >= 300 && l.right + 24 <= r.left && l.width >= viewport.width * 0.4)) layout.push(`${label} ${what}: two columns (${Math.round(l.width)} and ${Math.round(r.width)} wide)`); };
  assert.equal(await page.isVisible("#deskSum"), true, "the sale-so-far panel shows on a wide screen");
  await twoCols("#quick", "pick"); assert.match(await text("#deskSum"), /^This Sale Nothing Yet Silver \$31\.50 \/ oz$/);
  await tapOk(page, `${label} pick`); await textOk(page, `${label} pick`); await noSideScroll("pick"); await fits("pick");
  await guideIs(page, `${label} pick`, "#quick", "Tap Your Item");
  await shot(page, tag("2-sale-pick"));
  await page.click('#quick [data-mat="sterling"]');
  await twoCols("#pad", "weigh");
  for (const k of ["5", "0", "0"]) await page.click(`#pad [data-k="${k}"]`);
  assert.equal(await text("#deskSum"), "This Sale Sterling Silver 500 Grams Pay $374.72 You Make $70 15% Silver $31.50 / oz", "the summary follows the weight as he types: weight, pay and You Make");
  await page.click('#pad [data-k="0"]');
  assert.match(await text("#deskSum"), /5,000 Grams Pay \$3,747\.17 You Make \$703 15%/, "and it keeps up");
  await tapOk(page, `${label} weigh`); await textOk(page, `${label} weigh`); await noSideScroll("weigh"); await fits("weigh");
  await shot(page, tag("3-sale-weigh"));
  await page.click("#toPay");
  await twoCols(".s-pay", "pay");
  assert.equal(await text("#payBig"), "$3,747.17"); assert.equal(await text("#marginLine"), "You Make $703 · 15%");
  assert.equal(await text("#deskSum"), "This Sale Sterling Silver 5,000 Grams Silver $31.50 / oz", "on the pay step the amount is said once, on the card");
  await tapOk(page, `${label} pay`); await textOk(page, `${label} pay`); await noSideScroll("pay"); await fits("pay");
  await shot(page, tag("4-sale-pay"));
  await page.click("#toCustomer");
  assert.equal((await text("#deskSum")).includes("You Make"), false, "Customer View never shows what he makes, in either column");
  await page.click("#viewBtn");
  await page.click("#payBtn"); await page.click('#paidBy [data-p="Cash"]');
  await page.waitForSelector("#printBtn", { state: "visible" });
  assert.equal(await page.isVisible("#deskSum"), false, "the paid screen stands alone");
  await noSideScroll("paid"); await shot(page, tag("5-sale-paid"));

  // Customers: the list on the left, the customer on the right, on one screen
  await page.evaluate(() => { const r = window.__ag.history()[0];
    const order = { receipt_no: String(r.no), sold_at: r.at, payment: r.paidBy, total_cents: Math.round(r.total * 100), items: r.lines.map((l) => ({ label: l.title, purity: l.purity, weight: l.weight, amount_cents: Math.round(l.amount * 100) })) };
    window.__owner.book.save({ first: "Sample", last: "Customer 4", phone: "7135550104" }, order); window.__owner.book.save({ first: "Sample", last: "Customer 5", phone: "7135550105" }); });
  await page.click("#nextCustomer"); await page.click("#homeBtn");
  await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
  await page.click("#homeCustomers");
  await page.waitForSelector("[data-screen-panel=customers]", { state: "visible" });
  assert.equal(await text("#customerPane"), "Tap A Customer");
  await page.click('#customerList .c-row:has-text("Sample Customer 4")');
  await page.waitForFunction(() => /Sample Customer 4/.test(document.querySelector("#customerPane").textContent));
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "customers", "the customer opens beside the list, on the same screen");
  const list = await box("#customerList"), pane = await box("#customerPane");
  assert.ok(list.right + 24 <= pane.left && pane.width >= viewport.width * 0.4 && list.width >= 320, `${label}: list and detail side by side (${Math.round(list.width)} and ${Math.round(pane.width)} wide)`);
  assert.match(await text("#customerPane"), /Every Sale.*Sterling Silver.*Paid Cash.*Receipt 1001.*Notes/);
  assert.equal(await page.getAttribute('#customerList .c-row:has-text("Sample Customer 4")', "aria-current"), "true", "the open customer is marked in the list");
  await page.fill("#custNote", "Calls Ahead"); await page.locator("#custNote").blur();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("agowner:customers")).find((c) => c.last === "Customer 4").note), "Calls Ahead");
  await page.click('#customerPane [data-receipt="1001"]'); await page.waitForSelector("#reprintSheet", { state: "visible" }); await page.click("#reprintSheet [data-close]");
  await tapOk(page, `${label} customers`, "[data-screen-panel=customers]"); await textOk(page, `${label} customers`, "[data-screen-panel=customers]"); await noSideScroll("customers");
  await shot(page, tag("6-customers"));
  await page.click('#customerList .c-row:has-text("Sample Customer 5")');
  await page.waitForFunction(() => /Sample Customer 5/.test(document.querySelector("#customerPane").textContent));
  assert.equal(await page.locator("#custNote").count(), 1, "one customer open at a time");

  // My Money: the two figures, then his numbers as a grid of pictures
  await page.click("[data-screen-panel=customers] .o-back");
  await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
  assert.equal(await text("#homeMade"), "Today You Made $703 · This Week $703");
  await page.click("#homeMoney");
  await page.waitForSelector("[data-screen-panel=money]", { state: "visible" });
  assert.equal(await text("#moneyBody"), "Today You Made $703 This Week $703");
  assert.equal(await cols("#moneySummary .n-card"), 5, `${label}: his numbers are a compact grid of pictures, five across`);
  assert.equal(await page.locator("#moneySummary .n-card svg").count(), 10);
  assert.equal(await page.evaluate(() => { scrollTo(0, 0); const b = document.querySelector("#changeAnswers").getBoundingClientRect(), c = document.querySelector("#moneySummary .n-card").getBoundingClientRect(); return b.bottom <= innerHeight && b.bottom <= c.top; }), true, `${label}: the button is above the cards and in view without scrolling`);
  await tapOk(page, `${label} money`, "[data-screen-panel=money]"); await textOk(page, `${label} money`, "[data-screen-panel=money]"); await noSideScroll("money");
  await shot(page, tag("7-my-money"));

  // The walkthrough: the picture on the left, the question and its answers on the right
  const pick = (label2) => page.locator("#setupBody .w-choice, #setupBody .button", { hasText: new RegExp(`^\\s*${label2}\\s*$`) }).first().click();
  const wide = async (what) => { const pic = await box("#setupBody .w-pic"), ask = await box("#setupBody .w-ask"); if (!(pic.right + 24 <= ask.left && pic.width >= 180 && ask.width >= viewport.width * 0.35)) layout.push(`${label} ${what}: picture and question side by side (${Math.round(pic.width)}, ${Math.round(ask.width)})`);
    await settle(page, 450); await fits(what); await noSideScroll(what); await tapOk(page, `${label} ${what}`, "[data-screen-panel=setup]"); await textOk(page, `${label} ${what}`, "[data-screen-panel=setup]"); };
  await page.click("#changeAnswers");
  await page.waitForSelector("[data-screen-panel=setup]", { state: "visible" });
  await wide("setup start"); await pick("Start");
  await wide("setup you pay"); await shot(page, tag("8-setup-you-pay"));
  await pick("80%"); await wide("setup refiner pays"); await pick("95%");
  assert.equal(await text("#setupBody .w-two"), "You Pay $374.72 You Make $70");
  await wide("setup check"); await shot(page, tag("9-setup-check"));
  await pick("Looks Right"); await wide("setup other items"); await pick("Not Now");
  await wide("setup small sales"); await pick("No");
  await wide("setup big lots"); await pick("No");
  assert.equal(await text("#setupBody .w-q"), "All Set"); await wide("setup all set");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("agcalc:margins")).setup.done), true);
  await pick("See My Money");
  await page.waitForSelector("[data-screen-panel=money]", { state: "visible" });
  assert.equal(await text("#changeAnswers"), "Change My Answers");
  assert.deepEqual(layout, [], `${label} layout`);
  assert.deepEqual(errors, [], `${label} console errors`);
  await context.close();
  console.log(`${label}: ok`);
}

// The sale header: the Owner View band and the buttons under it never crowd each other, on any size.
async function runHeader(label, viewport, isMobile) {
  const { context, page, errors } = await open(viewport, isMobile);
  await page.goto(`${base}/owner`);
  await page.fill("#lockCode", CODE); await page.click("#lockBtn");
  await toSale(page);
  await settle(page, 500);
  const air = (sels) => page.evaluate((list) => { const ink = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };   // the words themselves, not the box they sit in
    const band = document.querySelector("#ownerBand").getBoundingClientRect(), label = ink(document.querySelector("#ownerBand strong")), sub = ink(document.querySelector("#ownerBand p span")), hide = document.querySelector("#toCustomer").getBoundingClientRect();
    const rule = band.bottom + 5;                                       // the band ends in a 5px gold rule
    const tops = list.map((q) => document.querySelector(q)).filter((el) => el && el.getClientRects().length).map((el) => el.getBoundingClientRect());
    return { n: tops.length, gap: Math.round(Math.min(...tops.map((r) => r.top)) - rule), fromWords: Math.round(Math.min(...tops.map((r) => r.top)) - Math.max(label.bottom, sub.bottom)), toHide: Math.round(hide.left - Math.max(label.right, sub.right)),
      side: document.documentElement.scrollWidth - innerWidth, over: document.documentElement.scrollHeight - innerHeight, title: document.querySelector("#ownerBand strong").textContent, logo: document.querySelectorAll(".o-header img, .o-header .brand").length, labelPx: parseFloat(getComputedStyle(document.querySelector("#ownerBand strong")).fontSize) }; }, sels);
  const check = (what, a, n) => { assert.equal(a.n, n, `${label} ${what}: all the header buttons are showing`);
    assert.ok(a.gap >= 10, `${label} ${what}: the buttons stand clear of the band (${a.gap}px under its gold rule)`);
    assert.ok(a.fromWords >= 24, `${label} ${what}: the buttons are well below the Owner View words (${a.fromWords}px)`);
    assert.ok(a.toHide >= 10, `${label} ${what}: Owner View does not crowd Hide Numbers (${a.toHide}px)`);
    assert.ok(a.side <= 1, `${label} ${what}: nothing runs off the side`); if (viewport.height >= 560) assert.ok(a.over <= 1, `${label} ${what}: still fits the screen (${a.over}px over)`);
    assert.equal(a.title, "Owner View"); assert.equal(a.logo, 0, "no logo"); assert.ok(a.labelPx >= 18); };
  check("pick", await air(["#homeBtn", "#helpBtn", "#moreBtn"]), 3);
  await tapOk(page, `${label} pick`); await textOk(page, `${label} pick`);
  await shot(page, `header-${label}-pick`);
  await page.click('#quick [data-mat="sterling"]'); await settle(page, 450);
  check("weigh", await air(["#backBtn", "#dots"]), 2);
  for (const k of ["5", "0", "0"]) await page.click(`#pad [data-k="${k}"]`);
  await page.click("#toPay"); await settle(page, 450);
  check("pay", await air(["#backBtn", "#dots"]), 2);
  await shot(page, `header-${label}-pay`);
  assert.deepEqual(errors, [], `${label} console errors`);
  await context.close();
  console.log(`${label}: ok`);
}

// The thank-you text on the Paid screen: one step between Print and Next Customer. Texts only ever leave from his own
// phone through an sms: link; the test stops the link from leaving the page and reads where it would have gone.
async function runThank(label, viewport, isMobile) {
  const { context, page, errors } = await open(viewport, isMobile);
  const tag = (n) => `thank-${label}-${n}`;
  const CONSENT = "One thank-you text with a review link. Reply STOP to opt out. Msg & data rates may apply.";
  await page.goto(`${base}/owner`);
  await page.fill("#lockCode", CODE); await page.click("#lockBtn");
  await toSale(page);
  await page.waitForFunction(() => document.querySelector("#silverText").textContent.includes("$31.50"));
  const sale = async () => { await page.click('#quick [data-mat="sterling"]'); for (const k of ["2", "5", "0"]) await page.click(`#pad [data-k="${k}"]`); await page.click("#toPay"); await page.click("#payBtn"); await page.click('#paidBy [data-p="Cash"]'); await page.waitForSelector("#printBtn", { state: "visible" }); await settle(page, 900); };
  const print = () => page.evaluate(() => { window.print = () => {}; document.querySelector("#printBtn").click(); });
  const has = (sel, cls) => page.evaluate(([s, c]) => document.querySelector(s).classList.contains(c), [sel, cls]);
  const filled = () => page.evaluate(() => ["#printBtn", "#thankBtn", "#nextCustomer"].filter((s) => { const el = document.querySelector(s); return el && el.getClientRects().length && (el.classList.contains("button-primary") || el.classList.contains("button-pay")); }));
  const customers = () => page.evaluate(() => JSON.parse(localStorage.getItem("agowner:customers") || "[]"));
  const firstScreen = async (what) => { const f = await page.evaluate(() => ({ y: scrollY, vh: innerHeight, side: document.documentElement.scrollWidth - innerWidth, bottom: Math.max(...["#printBtn", "#thankBtn", "#thankSent", "#nextCustomer", "#saveBox", "#pdfBtn"].map((q) => document.querySelector(q)).filter((el) => el && el.getClientRects().length).map((el) => el.getBoundingClientRect().bottom)) }));
    assert.ok(f.y === 0 && f.bottom <= f.vh + 0.5, `${label} ${what}: every paid button is on the first screen (ends at ${f.bottom} of ${f.vh})`); assert.ok(f.side <= 1, `${label} ${what}: nothing runs off the side`); };
  const PHONE = "(713) 555-0144", E164 = "+17135550144";

  // 1. A walk-in: the step is offered, in order after Print, and skipping it costs nothing.
  await sale();
  assert.equal((await page.innerText("#thankBtn")).trim(), "Text Thank You");
  assert.equal(await page.getAttribute("#thankBtn", "data-state"), "ask");
  assert.deepEqual(await page.evaluate(() => ["printBtn", "thankBtn", "nextCustomer"].map((id) => document.getElementById(id).getBoundingClientRect().top)).then((t) => t[0] < t[1] && t[1] < t[2]), true, "Print, then Text Thank You, then Next Customer");
  assert.deepEqual(await filled(), ["#printBtn"], "before printing, only Print is filled");
  await tapOk(page, `${label} paid`, ".s-paid"); await textOk(page, `${label} paid`, ".s-paid"); await firstScreen("paid");
  assert.equal(await words(page, ".s-paid"), true, "no sentences on the paid screen");
  await page.click("#nextCustomer");
  assert.equal(await page.isVisible("#entry"), true, "Next Customer is still one tap, with no thank-you sent");
  assert.deepEqual(await customers(), [], "skipping saves nothing and sends nothing");

  // 2. The usual path: print, tap Text Thank You, type the phone, tick the yes, Send Text.
  await sale(); await print();
  assert.deepEqual(await filled(), ["#thankBtn"], "after printing, Text Thank You is the one filled button");
  await guideIs(page, "paid, printed", "#thankBtn", "Tap Text Thank You");
  await firstScreen("paid, printed");
  await shot(page, tag("1-paid-before"));
  await page.click("#thankBtn");
  await page.waitForSelector("#thankSheet", { state: "visible" });
  assert.equal((await guide(page)).on, false, "no guide over the sheet");
  assert.equal((await page.innerText("#thankSheet h2")).trim(), "Text Them A Thank You");
  assert.equal(await page.locator("#thankSheet input:not([type=checkbox])").count(), 1, "one field: their phone");
  assert.equal(await page.locator("#thankSheet input[type=checkbox]").count(), 1, "one yes");
  const fine = await page.evaluate(() => { const el = document.querySelector("#thankOk").closest("label").querySelector("small"); return { text: el.innerText, px: parseFloat(getComputedStyle(el).fontSize) }; });
  assert.equal(fine.text, CONSENT, "the consent line, word for word"); assert.ok(fine.px >= 18, `consent small print is legible (${fine.px}px)`);
  assert.equal(await page.isChecked("#thankOk"), false, "the yes is never ticked for a new customer");
  assert.equal(await page.isDisabled("#thankSend"), true, "nothing to send yet");
  // he types only digits: the number sets itself, drops a leading 1, stops at ten, and Backspace still works
  await page.evaluate(() => { window.__sound.played.length = 0; });
  await page.locator("#thankPhone").pressSequentially("17135550");
  assert.equal(await page.inputValue("#thankPhone"), "(171) 355-50", "partway through, it is already taking shape");
  await page.locator("#thankPhone").pressSequentially("144");
  assert.equal(await page.inputValue("#thankPhone"), PHONE, "eleven digits starting with 1 become a clean ten-digit number");
  await page.locator("#thankPhone").pressSequentially("99");
  assert.equal(await page.inputValue("#thankPhone"), PHONE, "extra digits are ignored");
  for (let i = 0; i < 5; i++) await page.keyboard.press("Backspace");
  assert.equal(await page.inputValue("#thankPhone"), "(713) 55", "Backspace removes a digit every time");
  await page.locator("#thankPhone").pressSequentially("50144");
  assert.equal(await page.inputValue("#thankPhone"), PHONE);
  assert.ok(await page.evaluate(() => window.__sound.played.filter((s) => s === "key").length) >= 10, "a soft tick for each digit");
  assert.equal(await page.locator("#thankSheet .sheet-card").evaluate((c) => c.querySelectorAll("input, button:not([data-close]), a").length), 3, "the sheet is the phone, the yes and Send Text, nothing else");
  assert.equal(await page.isDisabled("#thankSend"), true, "a phone alone is not a yes");
  await page.check("#thankOk");
  const href = await page.getAttribute("a#thankSend", "href");
  assert.ok(href.startsWith(`sms:${E164}?&body=`), "the text goes from his own phone");
  assert.match(decodeURIComponent(href), /agrefining\.com\/r Reply STOP to opt out\.$/, "English gets the /r review link");
  await tapOk(page, `${label} thank sheet`, "#thankSheet"); await textOk(page, `${label} thank sheet`, "#thankSheet");
  const card = await page.evaluate(() => { const c = document.querySelector("#thankSheet .sheet-card"); return { over: c.scrollHeight - c.clientHeight, side: document.documentElement.scrollWidth - innerWidth }; });
  assert.ok(card.side <= 1, `${label}: the sheet stays inside the screen`);
  await shot(page, tag("2-sheet"));
  await page.click("a#thankSend");
  assert.equal(await page.evaluate(() => window.__lastHref), href, "one tap opens Messages with the thank-you ready");
  assert.equal(await page.evaluate(() => window.__sound.played[window.__sound.played.length - 1]), "done", "sending ends on the gentle chime");
  await page.waitForSelector("#thankSheet", { state: "hidden" });
  assert.equal((await page.innerText("#thankSent")).trim(), "Thank You Sent");
  assert.equal(await page.locator("#thankBtn").count(), 0, "it is not offered twice for the same receipt");
  assert.deepEqual(await filled(), ["#nextCustomer"], "then Next Customer is the one filled button");
  assert.equal(await page.isVisible("#savedLine"), true, "the customer is saved without a Save Customer trip"); assert.equal(await page.isVisible("#saveCustomer"), false);
  let book = await customers(); const no1 = await page.evaluate(() => String(window.__ag.state.paid.no));
  assert.equal(book.length, 1); assert.equal(book[0].phone, "7135550144"); assert.equal(book[0].ok_text, true); assert.ok(book[0].consent_at && book[0].consent_version, "the yes is dated");
  assert.equal(book[0].orders.length, 1); assert.equal(book[0].orders[0].receipt_no, no1);
  assert.deepEqual(book[0].thanks.map((t) => [t.receipt_no, t.channel]), [[no1, "sms-own-phone"]], "the thank-you is on record");
  assert.equal(await page.evaluate((id) => window.__ag.history()[0].customerId === id, book[0].id), true, "the receipt is tied to the customer");
  assert.equal(JSON.stringify(book).includes("spread"), false, "no private margin in the book");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("agowner:guide")).used.thank), true, "the hint retired when he used it");
  await settle(page, 600); await firstScreen("paid, thanked");
  await tapOk(page, `${label} paid, thanked`, ".s-paid"); await textOk(page, `${label} paid, thanked`, ".s-paid");
  await shot(page, tag("3-paid-after"));
  await page.reload(); await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });

  // 3. They come back: the phone alone brings the yes along. One more tap sends it.
  await sale(); await print();
  assert.equal(await page.evaluate(() => { const g = document.querySelector(".g-ring"); return g.classList.contains("is-on") ? g.dataset.words : ""; }).then((w) => w !== "Tap Text Thank You"), true, "the retired hint does not come back");
  await page.click("#thankBtn"); await page.locator("#thankPhone").pressSequentially("7135550144");
  await page.waitForSelector("#thankSheet .o-returning");
  assert.equal(await page.isChecked("#thankOk"), true, "the yes on file is already ticked");
  await page.click("a#thankSend"); await page.waitForSelector("#thankSent");
  book = await customers(); assert.equal(book.length, 1, "no second copy of the same customer"); assert.equal(book[0].orders.length, 2); assert.equal(book[0].thanks.length, 2);
  await page.click("#nextCustomer");

  // 4. A receipt already tied to a customer with a yes and a phone: the button itself is the text. One tap.
  await sale();
  await page.evaluate((id) => { const r = window.__ag.history()[0]; window.__ag.linkReceipt(r.no, id); window.__ag.render(); }, book[0].id);
  assert.equal(await page.getAttribute("#thankBtn", "data-state"), "ready");
  const ready = await page.getAttribute("a#thankBtn", "href"); assert.ok(ready.startsWith(`sms:${E164}?&body=`));
  await page.click("a#thankBtn"); await page.waitForSelector("#thankSent");
  assert.equal(await page.evaluate(() => window.__sound.played[window.__sound.played.length - 1]), "done", "the one tap chimes too");
  assert.equal(await page.isVisible("#thankSheet"), false, "no sheet, no typing");
  // a Spanish speaker's saved language still picks the Spanish link, with nothing to choose on the sheet
  assert.match(decodeURIComponent(await page.evaluate((c) => { const b = window.__owner.book; return import("/owner/book.js").then((m) => m.smsHref({ ...b.get(c), lang: "es" })); }, book[0].id)), /agrefining\.com\/resena Responda STOP/);
  book = await customers(); assert.equal(book[0].orders.length, 3, "the sale joined their page"); assert.equal(book[0].thanks.length, 3);
  await page.click("#nextCustomer");

  // 5. Someone who replied STOP is never offered a text, by phone or by receipt.
  await page.evaluate((id) => window.__owner.book.stop(id), book[0].id);
  await sale(); await print();
  await page.click("#thankBtn"); await page.fill("#thankPhone", PHONE);
  await page.waitForSelector("#thankOff");
  assert.equal(await page.locator("#thankSend").count(), 0, "no Send Text for someone who opted out"); assert.equal(await page.locator("#thankOk").count(), 0);
  await page.click("#thankSheet [data-close]");
  await page.evaluate((id) => { const r = window.__ag.history()[0]; window.__ag.linkReceipt(r.no, id); window.__ag.render(); }, book[0].id);
  assert.equal(await page.isVisible("#thankSlot"), false, "and nothing is offered on the Paid screen");
  assert.deepEqual(await filled(), ["#nextCustomer"], "Next Customer is the filled button");
  assert.equal((await customers())[0].thanks.length, 3, "nothing more was recorded");
  await page.click("#nextCustomer");

  // 6. Customer View never shows it.
  await sale();
  await page.click("#toCustomer");
  assert.equal(await page.isVisible("#thankSlot"), false, "hidden in Customer View");
  await page.click("#viewBtn");
  assert.deepEqual(errors, [], `${label} console errors`);
  await context.close();
  console.log(`${label}: ok`);
}

const marginOnly = process.argv.includes("--margin-only");
const headerOnly = process.argv.includes("--header-only");         // only the header runs, for a quick look
const thankOnly = process.argv.includes("--thank-only");          // only the thank-you runs, for a quick look
if (thankOnly) { try { for (const [w, h, m] of [[320, 568, true], [390, 844, true], [820, 1180, false], [1440, 900, false]]) await runThank(`${w}x${h}`, { width: w, height: h }, m); console.log("OWNER_THANK_OK"); } finally { await browser.close(); server.close(); } process.exit(0); }
const deskOnly = process.argv.includes("--desk-only");            // only the wide-screen runs, for a quick look       // only the My Margins runs, for a quick look
try {
  if (!marginOnly && !deskOnly && !headerOnly) {                                                    // reduced motion: the guide still shows, but it holds still
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.route("**/api/spot", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ price: SPOT, source: "test", updatedAt: new Date().toISOString(), fetchedAt: new Date().toISOString() }) }));
    await page.goto(`${base}/owner`); await page.fill("#lockCode", CODE); await page.click("#lockBtn");
    await toSale(page);
    await guideIs(page, "reduced motion", "#quick", "Tap Your Item");
    const still = await page.evaluate(() => { const r = getComputedStyle(document.querySelector(".g-ring")), h = getComputedStyle(document.querySelector(".g-hint")); return r.animationName === "none" && parseFloat(r.transitionDuration) < 0.01 && parseFloat(h.transitionDuration) < 0.01; });
    assert.equal(still, true, "with reduced motion the guide does not pulse or slide");
    const glow = await page.evaluate(() => getComputedStyle(document.querySelector(".g-ring")).boxShadow.replace(/rgba?\([^)]*\)/g, "").split(",").map((x) => x.trim().split(/\s+/).map(parseFloat)));
    assert.equal(glow.length, 1, "with reduced motion there is no glow, only the line"); assert.deepEqual(glow[0].slice(-4), [0, 0, 0, 3], "a plain 3px gold line");
    await context.close();
    console.log("guide, reduced motion: ok");
  }
  if (!marginOnly && !deskOnly && !headerOnly) await runPad("pad 390x844", { width: 390, height: 844 });
  if (!marginOnly && !deskOnly && !headerOnly) await runPad("pad 390x664", { width: 390, height: 664 });
  if (!marginOnly && !deskOnly && !headerOnly) await runPad("pad 375x548", { width: 375, height: 548 });
  if (!marginOnly && !deskOnly && !headerOnly) await runPad("pad 320x568", { width: 320, height: 568 });
  if (!marginOnly && !deskOnly) for (const [w, h, m] of [[320, 568, true], [375, 667, true], [390, 844, true], [430, 932, true], [820, 1180, false], [1440, 900, false]]) await runHeader(`header ${w}x${h}`, { width: w, height: h }, m);
  if (!marginOnly && !headerOnly) { await runDesk("1024x768", { width: 1024, height: 768 }); await runDesk("1440x900", { width: 1440, height: 900 }); }
  if (!deskOnly && !headerOnly) await runMargin("margin 320x568", { width: 320, height: 568 }, true);
  if (!deskOnly && !headerOnly) await runMargin("margin 390x844", { width: 390, height: 844 }, true);
  if (!deskOnly && !headerOnly) await runMargin("margin 820x1180", { width: 820, height: 1180 }, false);
  if (!marginOnly && !deskOnly && !headerOnly) await run("phone", { width: 390, height: 844 }, true, { first: "Sample", last: "Customer 1", phone: "(713) 555-0101", email: "sample1@example.com" });
  if (!marginOnly && !deskOnly && !headerOnly) await run("ipad", { width: 820, height: 1180 }, false, { first: "Sample", last: "Customer 2", phone: "(281) 555-0102", email: "sample2@example.com" });
  if (!marginOnly && !deskOnly && !headerOnly) for (const [w, h, m] of [[320, 568, true], [390, 844, true], [820, 1180, false], [1440, 900, false]]) await runThank(`${w}x${h}`, { width: w, height: h }, m);
  console.log("OWNER_BROWSER_OK");
} finally {
  await browser.close(); server.close();
}
