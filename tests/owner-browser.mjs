// End-to-end run of the owner dashboard (/owner): sign in, Home (the time-of-day greeting, one quiet price card, two
// large cards, no price ticker), and the sale as one question to a page where the answers pick the path: Who Is Selling,
// Name, Details, What Metal (Coins go to Which Coin and skip the description), its purity (or To Be
// Determined), What Is It, Weight on a calculator pad, Another Item? (Yes goes round, No goes on), You Keep (his percent), then one
// big We Pay number and Pay Now with Cash, Check, Wire or Other; the receipt with a customer signature (print, PDF,
// email); the assay ticket that No saves straight away when anything is To Be Determined; and a returning customer with
// a waiting ticket offered that ticket first. Feeds are mocked; /api/owner runs for real with a one-time code made up for this run.
// Run after `npm run build`:  node tests/owner-browser.mjs [--shots <dir>] [--only phone|small-phone|ipad|ipad-wide|desktop] [--battery|--dental-only]
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import leadsApi from "../api/leads.js";
import ownerApi from "../api/owner.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const shots = arg("--shots") ? resolve(arg("--shots")) : null;
if (shots) mkdirSync(shots, { recursive: true });
const only = arg("--only");
const CODE = String(100000 + (randomBytes(4).readUInt32BE(0) % 900000));          // six digits, made up for this run
const env = { OWNER_ACCESS_CODE: CODE, OWNER_COOKIE_SECRET: randomBytes(24).toString("hex") };

const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".wav": "audio/wav" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/owner" || url.pathname === "/api/leads") {
    let raw = ""; for await (const chunk of req) raw += chunk;
    const out = { status: 200, headers: {}, body: null };
    const r = { setHeader(k, v) { out.headers[k] = v; return r; }, status(c) { out.status = c; return r; }, json(b) { out.body = JSON.stringify(b); out.headers["Content-Type"] = "application/json"; return r; } };
    const api = url.pathname === "/api/owner" ? ownerApi : leadsApi;
    await api({ url:req.url, method: req.method, headers: req.headers, socket: req.socket, body: raw }, r, { env });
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
    window.__buzz = []; try { Object.defineProperty(navigator, "vibrate", { configurable: true, value: (p) => { window.__buzz.push(p); return true; } }); } catch {}
    document.addEventListener("click", (e) => { const a = e.target.closest('a[href^="sms:"],a[href^="mailto:"]'); if (a) { window.__lastHref = a.href; e.preventDefault(); } }, true); });
  return { context, page, errors, emails };
}
const settle = (page, ms = 450) => page.waitForTimeout(ms);
async function shot(page, name) { if (!shots) return; await page.evaluate(() => { document.querySelector("#toast").hidden = true; }); await settle(page, 500); await page.screenshot({ path: join(shots, `${name}.png`) }); }
async function signIn(page) {
  await page.goto(`${base}/owner`);
  // Six dots and a number pad: a wrong code shakes and clears, the sixth right digit opens it.
  await page.waitForSelector("#lockPad [data-lk]");
  const wrong = CODE === "111111" ? "222222" : "111111";
  for (const d of wrong) await page.click(`#lockPad [data-lk="${d}"]`);
  await page.waitForSelector("#lockError:not([hidden])");
  await easy(page, "sign in", "#lock"); await shot(page, `sign-in-${page.viewportSize().width}`);
  for (const d of CODE) await page.click(`#lockPad [data-lk="${d}"]`);
  await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
}
// Keep 64px controls except for the compact phone keypad, and 18px type outside receipts.
async function easy(page, what, scope = "body") {
  const bad = await page.evaluate((sel) => {
    const out = [], root = document.querySelector(sel);
    const shown = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return r.width && r.height && cs.visibility !== "hidden" && !el.closest("[hidden], .rc, #printHost, .o-sr"); };
    for (const el of root.querySelectorAll("button, a, input:not([type=checkbox]), textarea")) {
      if (!shown(el) || el.disabled) continue;
      const h = el.getBoundingClientRect().height;
      const minimum = el.matches("#pad [data-k]") && innerWidth < 700 ? (innerHeight >= 844 ? 56 : 48) : 64;
      if (h < minimum - .5) out.push(`tap ${el.id || el.textContent.trim().slice(0, 20)} ${Math.round(h)}px`);
    }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const el = n.parentElement, t = n.textContent.trim(); if (!t || !shown(el)) continue; const px = parseFloat(getComputedStyle(el).fontSize); if (px < 17.9) out.push(`text "${t.slice(0, 20)}" ${px}px`); }
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`runs off the side by ${document.documentElement.scrollWidth - innerWidth}px`);
    return [...new Set(out)];
  }, scope);
  assert.deepEqual(bad, [], `${what}: big enough for Dennis`);
}
const text = (page, sel) => page.innerText(sel).then((t) => t.replace(/\s+/g, " ").trim());
const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
// Test the actual screen coordinates. Locator.click would scroll an obscured
// key into view, hiding a regression under the fixed bottom actions.
async function checkPhonePad(page) {
  if (page.viewportSize().width >= 700) return;
  await page.locator(".s-page").evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  const result = await page.evaluate(() => {
    const top = document.querySelector("#progress").getBoundingClientRect().bottom;
    const bottom = document.querySelector(".s-bar").getBoundingClientRect().top;
    const issues = [], points = {};
    if (scrollY || document.documentElement.scrollHeight > innerHeight) issues.push("requires scrolling");
    const units = [...document.querySelectorAll("[data-unit]")];
    if (units.length !== 4 || new Set(units.map(el => el.offsetTop)).size !== 1) issues.push("units split");
    for (const el of document.querySelectorAll("#pad button, [data-unit], [data-val]")) {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const key = el.dataset.k;
      const name = key || el.dataset.unit || el.parentElement.id;
      if (r.top < top || r.bottom > bottom || r.left < 0 || r.right > innerWidth ||
          el.scrollWidth > el.clientWidth + 1) issues.push(name + " clipped");
      if (key) {
        if (el.disabled || !el.contains(document.elementFromPoint(x, y))) issues.push(name + " covered");
        if (r.height < (innerHeight >= 844 ? 56 : 48)) issues.push(name + " too short");
        points[key] = [x, y];
      }
    }
    return { issues, points };
  });
  assert.deepEqual(result.issues, [], "the readout and entire phone keypad fit together");
  assert.equal(Object.keys(result.points).length, 12);
  return result.points;
}

async function longNameKeypads(label, viewport) {
  const { page, context, errors } = await open(viewport, true);
  await signIn(page);
  await page.evaluate(async () => {
    const { book } = await import("/owner/data.js");
    book.save({ first: "Alexandria Josephine", last: "Montgomery-Wellington", phone: "7135550198",
      business: "Sample Dental Laboratory and Restoration Studio of Southeast Houston" });
  });
  await page.click("#homeSale");
  await page.click("#custList [data-pick]");
  for (const coin of [false, true]) {
    if (coin) {
      await page.click('[data-metal="coins"]');
      await page.click('[data-coin="goldmaple1"]');
    } else {
      await page.click('[data-metal="gold"]');
      await page.click('[data-purity="au14"]');
      await page.click("#detailsNext");
    }
    assert.match(await text(page, ".s-who"), /Montgomery-Wellington.*Southeast Houston/);
    const points = await checkPhonePad(page);
    const field = coin ? "#coinCount [data-val]" : "#itemWeight [data-val]";
    const sequence = ["1","2","3","4","5","6","7","8","9","back",".","0"];
    await page.$eval("#pad", pad => {
      pad.taps = [];
      pad.addEventListener("click", event => pad.taps.push(event.target.closest("button")?.dataset.k));
    });
    for (const key of sequence) await page.touchscreen.tap(...points[key]);
    assert.deepEqual(await page.$eval("#pad", pad => pad.taps), sequence);
    assert.equal(await shown(page, field), coin ? "123456780" : "12345678.0");
    await checkPhonePad(page);
    if (!coin) {
      await page.click('[data-go="details"]');
      await page.click('[data-go="purity"]');
      await page.click('[data-go="metal"]');
    }
  }
  assert.deepEqual(errors, []);
  await context.close();
  console.log(label + " long-name keypads: ok");
}

async function phoneRows(page, selector) {
  if (page.viewportSize().width >= 700) return;
  // Measure after the page entrance and tray expansion have settled.
  await page.locator(".s-page").evaluate(el => Promise.all(
    el.getAnimations({ subtree: true }).filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))
  ));
  const problems = await page.$$eval(selector, rows => {
    let previous;
    const issues = [];
    for (const row of rows) {
      const r = row.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(row.querySelector("span") || row);
      const style = getComputedStyle(row);
      if (r.left < 20 || r.right > innerWidth - 20 || r.height < 64 ||
          parseFloat(style.fontSize) < 18 || (previous && r.top - previous.bottom < 12) ||
          range.getBoundingClientRect().height > (parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.4) + 6) {
        issues.push(row.textContent.trim());
      }
      previous = r;
    }
    return issues;
  });
  assert.deepEqual(problems, [], "phone choices have space and single-line labels");
}
// The bottom action remains reachable while the choices scroll.
async function barInView(page, what) {
  const r = await page.evaluate(() => { const b = document.querySelector(".s-bar"); if (!b) return null; const btns = [...b.querySelectorAll(".o-btn")].map((x) => x.getBoundingClientRect());
    return { bottom: Math.max(...btns.map((x) => x.bottom)), top: Math.min(...btns.map((x) => x.top)), vh: innerHeight }; });
  assert.ok(r && r.top >= 0 && r.bottom <= r.vh + 0.5, `${what}: the main button is on screen (${JSON.stringify(r)})`);
}
const progress = (page) => page.evaluate(() => ({ now: +document.querySelector("#progress").getAttribute("aria-valuenow"), stage: document.querySelector("#progress li[data-now=true]")?.textContent }));
const keys = async (page, s) => { for (const ch of s) await page.click(`#pad [data-k="${ch === "<" ? "back" : ch}"]`); };
const shown = (page, sel) => page.locator(sel).first().textContent().then((t) => t.trim());
// One item, answer by answer. Tiles move on by themselves; Done on the pad lands on Another Item?
async function item(page, { metal, purity, coin, count, description, tbd, weight, unit }) {
  await page.waitForSelector("[data-metal]");
  await page.click(`[data-metal="${metal}"]`);
  if (coin) { await page.click(`[data-coin="${coin}"]`); }
  else {
    await page.click(`[data-purity="${tbd ? "tbd" : purity}"]`);
    await page.waitForSelector("[data-preset]");
    if (description != null) { await page.click('[data-preset="Other"]'); await page.fill("#itemDesc", description); }
    await page.click("#detailsNext");
  }
  await page.waitForSelector("#pad");
  if (count != null) await keys(page, String(count));
  if (weight != null) { await page.click("#itemWeight"); await keys(page, String(weight)); }
  if (unit) await page.click(`[data-unit="${unit}"]`);
  await page.click("#saveItem");
  await page.waitForSelector("#moreYes");
}

async function run(label, viewport, isMobile) {
  const { context, page, errors, emails } = await open(viewport, isMobile);
  const tag = (n) => `${label}-${n}`;
  await signIn(page);

  // 1. Home: a time-of-day greeting, one quiet price card in $/oz, and two large cards. No price ticker anywhere.
  assert.match(await text(page, "#homeTitle"), /^Good (Morning|Afternoon|Evening), Dennis$/);
  assert.deepEqual(await page.$$eval(".o-home-cards .o-home-title", (a) => a.map((x) => x.textContent.trim())), ["Start a Sale", "Customers", "Leads", "Questions"], "Home includes Questions and Leads");
  assert.equal(await page.locator("#homeSale img").count(), 0, "no old chain on Start a Sale");
  if (isMobile) assert.ok(await page.$eval(".o-wordmark", el => {
    const r = el.getBoundingClientRect();
    return Math.abs((r.left + r.right - innerWidth) / 2) < 1;
  }), "centered wordmark");
  assert.equal(await page.locator("text=My Money").count(), 0, "no money tab");
  await page.waitForFunction(() => /\$40\.00\/oz/.test(document.querySelector("#spotSilver").textContent));
  assert.equal(await text(page, "#spotGold"), "$3,600.00/oz");
  assert.equal(await page.locator("#priceBar, .o-prices, .o-price").count(), 0, "no gold, silver, platinum and palladium bar on /owner");
  const cards = await page.$$eval(".o-home-card", (c) => c.map((x) => x.getBoundingClientRect().height));
  assert.ok(cards[0] >= 120 && cards.every(h => h >= 96), `large home choices (${cards})`);
  if (viewport.height >= 760) assert.ok(await page.$eval(".o-home-cards", el => el.getBoundingClientRect().bottom <= innerHeight), "all four choices fit");
  else assert.ok(await page.$eval("#homeSale", el => el.getBoundingClientRect().bottom <= innerHeight), "Start a Sale fits above the fold");
  await easy(page, `${label} home`);
  await shot(page, tag("01-home"));

  // 2. Who Is Selling?: First Name and Last Name on one page, then Business, Phone and Email. English only.
  await page.click("#homeSale");
  await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  assert.equal(await text(page, "#saleHost h1"), "Who Is Selling?");
  assert.equal(await page.locator("#priceBar, .o-prices").count(), 0);
  let p0 = await progress(page); assert.equal(p0.stage, "Customer"); assert.equal(p0.now, 0);
  await shot(page, tag("02-who"));
  await page.click("#newCustomer");
  assert.deepEqual(await page.$$eval("#nameForm .o-label", (l) => l.map((x) => x.textContent.trim())), ["First Name", "Last Name"]);
  assert.equal(await page.isDisabled("#nameNext"), true, "nothing typed: Next stays off");
  assert.equal(await text(page, "#nameNudge"), "Add Their First Name");
  await page.fill("#cFirst", "Sample");
  assert.equal(await page.isDisabled("#nameNext"), true, "a last name is required too");
  assert.equal(await text(page, "#nameNudge"), "Add Their Last Name");
  await page.press("#cFirst", "Enter"); assert.equal(await text(page, "#saleHost h1"), "Name", "Enter cannot skip a missing last name");
  await page.fill("#cLast", "Seller");
  assert.equal(await page.isDisabled("#nameNext"), false);
  await barInView(page, `${label} name`); await easy(page, `${label} name`, "[data-screen-panel=sale]");
  await shot(page, tag("03-name"));
  await page.click("#nameNext");
  // Is this a business? Yes goes to Business Name; No (checked below) goes straight to Phone and Email.
  assert.equal(await text(page, "#saleHost h1"), "Is This A Business?");
  const yesNo = await page.$$eval("[data-biz]", (b) => b.map((x) => x.getBoundingClientRect().height));
  assert.ok(yesNo.every((h) => h >= 150), `Yes and No are very big (${yesNo})`);
  await easy(page, `${label} business`, "[data-screen-panel=sale]");
  await shot(page, tag("03b-business"));
  await page.click("#bizNo"); assert.equal(await text(page, "#saleHost h1"), "Phone and Email", "No skips the business name");
  await page.click(".s-bar [data-go=cbiz]");
  await page.click("#bizYes"); assert.equal(await text(page, "#saleHost h1"), "Business Name");
  assert.equal(await page.isDisabled("#bizNext"), true, "the business name is required");
  await page.fill("#cBiz", "Sample Dental Lab"); await page.click("#bizNext");
  assert.equal(await text(page, "#saleHost h1"), "Phone and Email");
  assert.deepEqual(await page.$$eval("#contactForm .o-label", (l) => l.map((x) => x.textContent.trim())), ["Phone", "Email (Optional)"]);
  assert.equal(await page.locator("#saleHost >> text=/Espa/").count(), 0, "no Espanol");
  assert.equal(await page.isDisabled("#custNext"), true, "phone is required");
  await page.locator("#cPhone").pressSequentially("17135550144");
  assert.equal(await page.inputValue("#cPhone"), "(713) 555-0144", "the phone sets itself as (XXX) XXX-XXXX");
  assert.equal(await text(page, "#contactNudge"), ""); assert.equal(await page.isDisabled("#custNext"), false);
  await page.fill("#cEmail", "seller@example"); assert.equal(await page.isDisabled("#custNext"), true, "a real email address");
  await page.fill("#cEmail", "seller@example.com"); assert.equal(await page.isDisabled("#custNext"), false);
  await barInView(page, `${label} contact`); await easy(page, `${label} contact`, "[data-screen-panel=sale]");
  await page.click("#custNext");
  // saving the customer: a buzz and the gold check
  await page.waitForFunction(() => document.querySelector("#doneMark").textContent.includes("Customer Saved"));
  assert.ok((await page.evaluate(() => window.__buzz)).length >= 1, "the device buzzes on a finished step");
  assert.match(await text(page, ".s-who"), /Sample Seller.*Sample Dental Lab/);

  // 3. Each item, one question to a page. What Metal is a set of big tiles that move on by themselves.
  await page.waitForSelector("[data-metal]");
  assert.equal(await text(page, "#saleHost h1"), "What Metal?"); assert.equal((await progress(page)).stage, "Item");
  assert.deepEqual(await page.$$eval("[data-metal]", (b) => b.map((x) => x.textContent.trim())), ["Gold", "Silver", "Platinum", "Palladium", "Coins", "Silver Oxide Battery", "Jeweler Sweeps"]);
  assert.equal(await page.locator(".s-bar .o-btn-primary").count(), 0, "no Next button: the tap is the answer");
  await barInView(page, `${label} metal`); await easy(page, `${label} metal`, "[data-screen-panel=sale]");
  await page.waitForFunction(() => [...document.querySelectorAll("[data-metal] img, #dentalToggle img")].every(img => img.naturalWidth));
  assert.deepEqual(await page.$$eval("[data-metal] img, #dentalToggle img", imgs => imgs.map(img => img.getAttribute("src"))),
    ["gold","silver","platinum","palladium","dental","coins","batteries","sweeps"].map(id => "/owner/materials/" + id + ".webp"));
  await phoneRows(page, "[data-metal]");
  await shot(page, tag("04-metal"));
  if (label === "ipad-wide") {
    const pieces = {
      gold: ["ring", "chain", "earrings", "scrap", "grain"],
      silver: ["flatware", "ring", "bar", "spool", "scrap", "grain"],
      platinum: ["ring", "bar", "spool", "scrap", "grain"],
      palladium: ["ring", "bar", "spool", "scrap", "grain"]
    };
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const [metal, forms] of Object.entries(pieces)) {
      await page.click('[data-metal="' + metal + '"]');
      await page.locator("#purityTiles [data-purity]").first().click();
      const presets = page.locator("[data-preset]");
      assert.equal(await presets.count(), forms.length);
      for (const [index, form] of forms.entries()) {
        const option = presets.nth(index);
        await option.click();
        const piece = page.locator(".m3d");
        assert.equal(await piece.getAttribute("data-form"), form);
        const item = await option.textContent();
        const title = metal[0].toUpperCase() + metal.slice(1) + " " + item;
        assert.equal(await piece.getAttribute("aria-label"), title + ". Drag to turn.");
        const stem = metal + "-" + form;
        await piece.locator("img").evaluate(img => img.decode());
        assert.ok((await piece.locator("img").getAttribute("src")).endsWith(stem + "-still.webp"));
        await shot(page, tag(stem));
        await piece.press("ArrowRight");
        const sheet = piece.locator(".m3d-sheet");
        assert.ok((await sheet.getAttribute("src")).endsWith(stem + ".webp"));
        assert.deepEqual(await sheet.evaluate(img => [img.naturalWidth, img.naturalHeight]), [2304, 1728]);
        assert.match(await sheet.evaluate(img => img.style.transform), /-25%/);
      }
      await page.click('[data-go="purity"]');
      await page.click('[data-go="metal"]');
    }
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }
  await page.click('[data-metal="coins"]');
  await phoneRows(page, "[data-coin]");
  await page.click('[data-go="metal"]');
  await page.click('[data-metal="gold"]');
  assert.equal(await text(page, "#saleHost h1"), "Gold Purity");
  assert.deepEqual(await page.$$eval("#purityTiles [data-purity]", (b) => b.map((x) => x.textContent.trim())), ["24K Gold", "22K Gold", "18K Gold", "14K Gold", "10K Gold", "To Be Determined"]);
  await easy(page, `${label} purity`, "[data-screen-panel=sale]");
  await phoneRows(page, "[data-purity]");
  await shot(page, tag("05-purity"));
  await page.click('[data-purity="au14"]');
  assert.equal(await text(page, "#saleHost h1"), "What Is It?");
  assert.equal(await page.isChecked("#itemTbd"), false, "a purity picked: not To Be Determined");
  assert.deepEqual(await page.$$eval("[data-preset]", (b) => b.map((x) => x.textContent.trim())), ["Ring", "Chain / Bracelet", "Earrings / Pendant", "Scrap Lot", "Other"]);
  assert.equal(await page.isVisible("#itemDesc"), false, "no blank box first");
  await phoneRows(page, "[data-preset]");
  await page.click('[data-preset="Chain / Bracelet"]');
  assert.equal(await page.getAttribute(".m3d", "data-form"), "chain");
  // the metal piece turns under a drag
  await page.waitForSelector(".m3d-sheet");
  await page.locator(".m3d").scrollIntoViewIfNeeded();
  const m3 = await page.locator(".m3d").boundingBox();
  await page.waitForTimeout(200);
  const before3d = await page.$eval(".m3d-sheet", (o) => o.style.transform);
  await page.mouse.move(m3.x + m3.width / 2, m3.y + m3.height / 2); await page.mouse.down();
  await page.mouse.move(m3.x + m3.width / 2 + 120, m3.y + m3.height / 2 - 30, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(250);
  assert.notEqual(await page.$eval(".m3d-sheet", (o) => o.style.transform), before3d, "dragging turns the piece");
  await page.click('[data-preset="Scrap Lot"]'); assert.equal(await page.getAttribute(".m3d", "data-form"), "scrap");
  await shot(page, tag("06b-scrap"));
  await page.click('[data-preset="Chain / Bracelet"]');
  await barInView(page, `${label} details`); await easy(page, `${label} details`, "[data-screen-panel=sale]");
  await shot(page, tag("06-details"));
  await page.click("#detailsNext");
  assert.equal(await text(page, "#saleHost h1"), "Weight");
  await checkPhonePad(page);
  await keys(page, "105<");
  assert.equal(await shown(page, "#itemWeight [data-val]"), "10", "the calculator pad types and deletes");
  await page.waitForFunction(() => /^Market \$/.test(document.querySelector("#itemPreview").textContent));
  await barInView(page, `${label} weight`); await easy(page, `${label} weight`, "[data-screen-panel=sale]");
  await shot(page, tag("07-weight"));
  const before = (await progress(page)).now;
  await page.click("#saveItem"); await page.waitForSelector("#moreYes");
  assert.equal(await text(page, "#saleHost h1"), "Another Item?");
  assert.ok((await progress(page)).now > before, "the progress bar moves forward");
  assert.ok((await page.evaluate(() => document.querySelector("#doneMark").textContent)).includes("Item Added"));
  await barInView(page, `${label} more`); await easy(page, `${label} more`, "[data-screen-panel=sale]");
  await shot(page, tag("08-more"));
  // Coins: Which Coin, then straight to How Many? (a coin names itself, so no description page)
  await page.click("#moreYes");
  await page.click('[data-metal="coins"]');
  assert.equal(await text(page, "#saleHost h1"), "Which Coin?");
  await page.click('[data-coin="quarter90"]');
  assert.equal(await text(page, "#saleHost h1"), "How Many?");
  await checkPhonePad(page);
  await keys(page, "4");
  assert.equal(await shown(page, "#itemWeight [data-val]"), "25", "4 quarters weigh 25 grams");
  await page.click("#saveItem"); await page.waitForSelector("#moreYes");
  await page.click("#moreYes");
  await item(page, { metal: "platinum", purity: "pt950", weight: "1", unit: "dwt" });
  assert.equal(await text(page, "#seeItems"), "See 3 Items");
  await page.click("#seeItems"); assert.equal(await page.locator(".s-item").count(), 3);
  assert.equal(await text(page, "#saleHost h1"), "3 Items");
  await easy(page, `${label} items`, "[data-screen-panel=sale]");
  await page.click(".s-bar [data-go=more]");

  // 4. No More Items goes to his percent, alone on its page. Market value = $/oz x weight x purity.
  await page.click("#moreNo"); await page.waitForSelector("#pctOut");
  assert.equal((await progress(page)).stage, "Percent");
  assert.equal(await text(page, "#saleHost h1"), "You Keep");
  const value = cents(10 / G * 0.585 * 3600) + cents(25 / G * 0.9 * 40) + cents(1.55517384 / G * 0.95 * 1200);
  assert.equal(await text(page, "#pctOut"), "30%");
  const pays = (p) => usd(cents([cents(10 / G * 0.585 * 3600), cents(25 / G * 0.9 * 40), cents(1.55517384 / G * 0.95 * 1200)].reduce((a, v) => a + cents(v * p / 100), 0)));
  await page.click('[data-pct="40"]'); assert.equal(await text(page, "#pctOut"), "40%");
  await page.click('[data-pct-step="1"]'); assert.equal(await text(page, "#pctOut"), "41%");
  await page.fill("#pctOther", "17.5"); assert.equal(await text(page, "#pctOut"), "17.5%");
  assert.equal(await text(page, "#theyOut"), pays(82.5), "They Get Paid is the customer's payout");
  assert.equal(await text(page, "#marginOut"), usd(cents(cents(value) - Number(pays(82.5).replace(/[$,]/g, "")))), "You Keep is the rest");
  assert.deepEqual(await page.$$eval(".s-pct-sums span", (l) => l.map((x) => x.textContent.trim())), ["They Get Paid", "You Keep"]);
  assert.equal(await page.$eval("#marginOut", (e) => getComputedStyle(e).color), "rgb(31, 93, 58)", "You Keep is green");
  assert.equal(await page.locator("#payOut").count(), 0, "the price waits for its own page");
  await barInView(page, `${label} percent`); await easy(page, `${label} percent`, "[data-screen-panel=sale]");
  await shot(page, tag("09-percent"));
  await page.click("#toCustomer");
  for (const sel of ["#theyOut", "#pctOut", "#marginOut", "#pctOther", "[data-pct]", "#toPrice", ".s-bar", "#homeBtn", "#menuBtn", "#ownerBand", "#progress"]) assert.equal(await page.isVisible(sel), false, `${sel} hidden in Customer View`);
  assert.equal(await text(page, "#pctPayOut"), pays(82.5), "Customer View shows only the payout");
  await shot(page, tag("09b-percent-customer"));
  await page.click("#toOwner");
  assert.equal(await page.isVisible("#pctPayOut"), false); assert.equal(await page.isVisible("#marginOut"), true);

  // 5. The price: one big number and Pay Now. The items fold away under a single line.
  await page.click("#toPrice"); await page.waitForSelector("#payNow");
  assert.equal((await progress(page)).stage, "Pay");
  assert.equal(await text(page, "#payOut"), pays(82.5));
  assert.equal(await text(page, ".s-price-items summary"), "3 Items");
  assert.equal(await page.isVisible(".s-lines"), false, "the item lines stay folded");
  const words = await page.evaluate(() => document.querySelector(".s-price").innerText.split(/\s+/).filter((w) => /[A-Za-z]/.test(w)).length);
  assert.ok(words <= 8, `the price page is a few words (${words})`);
  await page.click(".s-price-items summary");
  assert.match(await text(page, "#pricesUsed"), /Gold \$3,600\.00\/oz · Silver \$40\.00\/oz · Platinum \$1,200\.00\/oz/);
  await page.click(".s-price-items summary");
  await barInView(page, `${label} pay`); await easy(page, `${label} pay`, "[data-screen-panel=sale]");
  await shot(page, tag("10-pay"));
  await page.click("#toCustomer");
  assert.equal(await page.isVisible("#payOut"), true); assert.equal(await page.isVisible("#pricesUsed"), false);
  await shot(page, tag("11-pay-customer"));
  await page.click("#toOwner");

  // 6. Pay Now: Cash, Check, Wire or Other. One tap pays.
  await page.click("#payNow");
  assert.deepEqual(await page.$$eval("#payBy [data-p]", (b) => b.map((x) => x.textContent.trim())), ["Cash", "Check", "Wire", "Other"]);
  await page.click('#payBy [data-p="Wire"]');
  await page.waitForSelector("#paidAmt");
  assert.equal(await text(page, "#paidAmt"), pays(82.5));
  assert.match(await text(page, ".s-done-sub"), /Receipt 1001 · Wire/);
  await page.waitForFunction(() => document.querySelector("#doneMark").textContent.includes("Sale Complete"));
  assert.equal(await page.locator("#thankBtn").count(), 0, "thank-you texts are off");
  await page.locator("#sigPad").scrollIntoViewIfNeeded();
  const pad = await page.locator("#sigPad").boundingBox();
  await page.mouse.move(pad.x + 30, pad.y + 60); await page.mouse.down(); await page.mouse.move(pad.x + 90, pad.y + 30, { steps: 6 }); await page.mouse.move(pad.x + 160, pad.y + 80, { steps: 6 }); await page.mouse.up();
  const rec = (await store(page, "agcalc:history"))[0];
  assert.equal(rec.business, "Sample Dental Lab"); assert.equal(rec.phone, "7135550144"); assert.ok(rec.signature?.strokes?.[0]?.length >= 8);
  await barInView(page, `${label} paid`); await easy(page, `${label} paid`, "[data-screen-panel=sale]");
  await shot(page, tag("12-paid"));
  await page.click("#printBtn"); await page.waitForFunction(() => window.__printed === 1);
  const printed = await text(page, "#printHost");
  for (const s of ["Purchase Receipt", "Sample Seller", "Sample Dental Lab", "(713) 555-0144", "seller@example.com", "Wire", "Customer Signature", "Date", "Gold $3,600.00/oz", "Paid in Full"]) assert.ok(printed.includes(s), `printed receipt has "${s}"`);
  assert.equal(/market value|margin|82\.5%/i.test(printed), false, "nothing private on the receipt");
  assert.ok(await page.evaluate(() => document.querySelector("#nextCustomer").classList.contains("o-btn-pay")), "after printing, Next Customer is the main button");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#pdfBtn")]);
  assert.equal(download.suggestedFilename(), "Receipt-AG-1001.pdf");
  const pdf = (await import("node:fs")).readFileSync(await download.path()).toString("latin1");
  for (const s of ["(Customer Signature)", "(Date)", "(Sample Dental Lab)", "(\\(713\\) 555-0144)"]) assert.ok(pdf.includes(s), `PDF has ${s}`);
  await page.click("#emailBtn"); await page.waitForSelector("#emailSheet", { state: "visible" });
  await page.click("#emailSend"); await page.waitForSelector("#emailSheet", { state: "hidden" });
  assert.equal(emails.length, 1); assert.equal(emails[0].receiptNo, "AG-1001");
  const bookNow = await store(page, "agowner:customers");
  assert.equal(bookNow[0].first, "Sample"); assert.equal(bookNow[0].last, "Seller"); assert.equal(bookNow[0].business, "Sample Dental Lab");
  await page.click("#nextCustomer");
  assert.equal(await text(page, "#saleHost h1"), "Who Is Selling?");

  // 7. To Be Determined: the item waits on the assay, and No More Items saves the lab ticket instead of paying.
  await page.fill("#custSearch", "dental"); await page.click("#custList [data-pick]");
  await page.click('[data-metal="gold"]'); await page.click('[data-purity="tbd"]');
  assert.equal(await page.isChecked("#itemTbd"), true, "the To Be Determined tile ticks the box");
  await page.uncheck("#itemTbd"); assert.equal(await page.isDisabled("#detailsNext"), true, "no purity and no To Be Determined: it waits");
  await page.check("#itemTbd"); await page.click('[data-preset="Other"]'); await page.fill("#itemDesc", "Dental Scrap"); await page.click("#detailsNext");
  await page.click("#itemWeight"); await keys(page, "42.5"); await page.click("#saveItem"); await page.waitForSelector("#moreNo");
  await page.click("#moreNo"); await page.waitForSelector("text=Saved For Lab");
  assert.equal(await page.locator("#pctOut").count(), 0, "nothing to price yet");
  assert.match(await text(page, ".s-done-sub"), /Ticket 1002/);
  await page.click("#printBtn"); await page.waitForFunction(() => window.__printed === 2);
  const intake = await text(page, "#printHost");
  for (const s of ["Assay Intake Ticket", "Dental Scrap", "Gold, To Be Determined", "42.5 Grams", "Customer Signature", "Not paid yet"]) assert.ok(intake.includes(s), `intake ticket has "${s}"`);
  await easy(page, `${label} ticket`, "[data-screen-panel=sale]");
  await shot(page, tag("13-ticket"));
  await page.click("#doneBtn"); await page.waitForSelector("[data-screen-panel=home]", { state: "visible" });
  assert.equal(await text(page, "#homeWaiting"), "1 Ticket Waiting On Assay");

  // 8. The same customer again: their waiting ticket is offered first.
  await page.click("#homeSale"); await page.fill("#custSearch", "dental"); await page.click("#custList [data-pick]");
  assert.equal(await text(page, "#saleHost h1"), "Lab Ticket Waiting");
  await easy(page, `${label} waiting`, "[data-screen-panel=sale]");
  await shot(page, tag("14-waiting"));
  await page.click(".s-choices [data-ticket]"); await page.waitForSelector(".s-items");
  assert.equal(await text(page, "#saleHost h1"), "Ticket 1002");
  await page.click(".s-item [data-edit]"); await page.click('[data-purity="au18"]');
  assert.equal(await page.isChecked("#itemTbd"), false); await page.click("#detailsNext");
  assert.equal(await shown(page, "#itemWeight [data-val]"), "42.5"); await page.click("#saveItem");
  await page.click("#toPay"); await page.fill("#pctOther", "20"); await page.click("#toPrice");
  assert.equal(await text(page, "#payOut"), usd(cents(cents(42.5 / G * 0.75 * 3600) * 0.8)));
  await page.click("#payNow"); await page.click('#payBy [data-p="Check"]'); await page.waitForSelector("#paidAmt");
  assert.match(await text(page, ".s-done-sub"), /Receipt 1002 · Check/);
  assert.deepEqual(await store(page, "agowner:tickets"), []);
  await page.click("#nextCustomer");
  await page.click("#homeBtn"); await page.click("#homeCustomers"); await page.waitForSelector("#customerList a");
  assert.match(await text(page, "#customerList"), /Sample Seller.*Sample Dental Lab \(713\) 555-0144/);
  await easy(page, `${label} customers`, "[data-screen-panel=customers]");
  // The list opens as a PDF in its own tab, and says so before the tap.
  assert.equal(await text(page, "#listPdf"), "Open Customer List (PDF)"); assert.equal(await text(page, "#listPdfNote"), "Opens a PDF you can save or print.");
  const opened = await page.evaluate(async () => { const real = window.open; let url = ""; window.open = (u) => { url = u; return window; }; document.querySelector("#listPdf").click(); window.open = real;
    const blob = await (await fetch(url)).blob(); return { type: blob.type, body: await blob.text() }; });
  assert.equal(opened.type, "application/pdf"); assert.match(opened.body, /\(Sample Seller\) Tj/); assert.match(opened.body, /\(\\\(713\\\) 555-0144\) Tj/);
  // When a second tab cannot open, the same PDF is saved instead.
  const [file] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => { const real = window.open; window.open = () => null; document.querySelector("#listPdf").click(); window.open = real; })]);
  assert.match(file.suggestedFilename(), /^AG-Refining-Customers-\d{4}-\d\d-\d\d\.pdf$/);

  // 8b. Jeweler Sweeps: straight to Weight, a lab ticket, then the lab's percents price it.
  await page.click("#homeBtn"); await page.click("#homeSale"); await page.click("#custList [data-pick]");
  assert.deepEqual(await page.$$eval(".s-big-tiles [data-metal]", (b) => b.map((x) => x.textContent.trim())), ["Gold", "Silver", "Platinum", "Palladium", "Coins", "Silver Oxide Battery", "Jeweler Sweeps"]);
  await easy(page, `${label} what metal`, "[data-screen-panel=sale]");
  await shot(page, tag("17-what-metal"));
  await page.click('[data-metal="sweeps"]');
  assert.equal(await text(page, "#saleHost h1"), "Weight", "sweeps skip purity and description");
  await page.click(".s-back"); assert.equal(await text(page, "#saleHost h1"), "What Metal?");
  await page.click('[data-metal="sweeps"]'); await keys(page, "500"); await page.click("#saveItem");
  await page.click("#moreNo"); await page.waitForSelector("text=Saved For Lab");
  const swept = (await store(page, "agowner:tickets"))[0];
  assert.equal(swept.items[0].metal, "sweeps"); assert.equal(swept.items[0].tbd, true);
  await page.click("#doneBtn"); await page.click("#homeSale"); await page.click("#custList [data-pick]");
  await page.click(".s-choices [data-ticket]"); await page.waitForSelector(".s-items");
  assert.match(await text(page, ".s-item"), /Jeweler Sweeps To Be Determined 500 Grams Lab Result/);
  await page.click(".s-item [data-edit]"); assert.equal(await text(page, "#saleHost h1"), "Lab Result");
  assert.equal(await page.isDisabled("#assayNext"), true);
  await page.fill("#assay-gold", "101"); assert.equal(await page.isDisabled("#assayNext"), true, "over 100 percent waits");
  await page.fill("#assay-gold", "4.2"); await page.fill("#assay-silver", "10");
  await easy(page, `${label} lab result`, "[data-screen-panel=sale]"); await barInView(page, `${label} lab result`);
  await shot(page, tag("18-lab-result"));
  await page.click("#assayNext"); assert.equal(await shown(page, "#itemWeight [data-val]"), "500"); await page.click("#saveItem");
  assert.match(await text(page, ".s-item"), /Gold 4\.2%, Silver 10%/);
  await page.click("#toPay"); await page.fill("#pctOther", "20"); await page.click("#toPrice");
  const lock = await page.evaluate(() => window.__ag.S.lock.prices);
  assert.equal(await text(page, "#payOut"), usd(cents(cents(500 / G * (0.042 * lock.gold + 0.1 * lock.silver)) * 0.8)));
  await page.click("#payNow"); await page.click('#payBy [data-p="Check"]'); await page.waitForSelector("#paidAmt");
  const sweptReceipt = await page.evaluate(() => window.__ag.S.paid);
  assert.equal(sweptReceipt.lines[0].title, "Jeweler Sweeps"); assert.deepEqual(Object.keys(sweptReceipt.prices).sort(), ["gold", "silver"]);
  assert.deepEqual(await store(page, "agowner:tickets"), []);
  await page.click("#nextCustomer"); await page.click("#homeBtn"); await page.click("#homeCustomers"); await page.waitForSelector("#customerList a");

  // 9. Customer page, and the edit sheet with First Name and Last Name.
  await page.click("#customerList a"); await page.waitForSelector("#customerDetail h1");
  const det = await text(page, "#customerDetail");
  for (const s of ["Sample Seller", "Sample Dental Lab", "(713) 555-0144", "3 Visits", "Receipt 1001", "Receipt 1002", "Receipt 1003"]) assert.ok(det.includes(s), `customer page has "${s}"`);
  await page.click("[data-edit-customer]");
  assert.equal(await page.inputValue("#eFirst"), "Sample"); assert.equal(await page.inputValue("#eLast"), "Seller");
  await page.click("#editSheet [data-close]");
  await easy(page, `${label} customer page`, "[data-screen-panel=customer]");
  await shot(page, tag("15-customer"));

  // 10. Menu: thank-you texts off with the consent line kept, and his own prices on the Home card.
  await page.click("#menuBtn");
  const menu = await text(page, "#menuSheet");
  assert.ok(menu.includes("Thank-You Texts: Off")); assert.ok(menu.includes("One thank-you text with a review link. Reply STOP to opt out. Msg & data rates may apply."));
  await page.click("#menuPrices"); await page.fill("#price-silver", "50"); await page.click("#savePrices");
  await page.click("#homeBtn");
  await page.waitForFunction(() => /\$50\.00\/oz/.test(document.querySelector("#spotSilver").textContent));
  assert.match(await text(page, "#spotTime"), /Your Price/);
  await page.click("#homeSale"); await page.click("#custList [data-pick]");
  await item(page, { metal: "silver", purity: "ag999", weight: "1", unit: "ozt" });
  await page.click("#moreNo"); await page.fill("#pctOther", "0"); await page.click("#toPrice");
  assert.equal(await text(page, "#payOut"), "$49.95", "his own silver price: 1 ozt x .999 x $50");

  // 11. Delete a customer: a blurred screen and Hold to Delete. Letting go early keeps them.
  await page.click("#homeBtn"); await page.click("#homeCustomers"); await page.waitForSelector("#customerList [data-delete]");
  const people = (await store(page, "agowner:customers")).length;
  await page.click("#customerList [data-delete]");
  await page.waitForSelector("#delSheet", { state: "visible" }); await settle(page, 450);
  assert.match(await page.$eval("#delSheet", (e) => getComputedStyle(e).backdropFilter || getComputedStyle(e).webkitBackdropFilter || ""), /blur/);
  await easy(page, `${label} delete`, "#delSheet");
  await shot(page, tag("16-delete"));
  const hb = await page.locator("#delHold").boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down(); await page.waitForTimeout(500); await page.mouse.up();
  assert.equal((await store(page, "agowner:customers")).length, people, "letting go early keeps the customer");
  await page.mouse.down(); await page.waitForTimeout(1800); await page.mouse.up();
  await page.waitForSelector("#delSheet", { state: "hidden" });
  assert.equal((await store(page, "agowner:customers")).length, people - 1, "holding deletes the customer");
  assert.ok((await store(page, "agcalc:history")).length >= 2, "their receipts stay");

  assert.deepEqual(errors, [], `${label} console errors`);
  await context.close();
  console.log(`${label}: ok`);
}

// --blogs runs the public game and owner publishing path against the real
// handlers with isolated KV data. No external writes or production credentials.
async function blogRun(label, viewport, mobile) {
  const { page, context, errors } = await open(viewport, mobile);
  const records = new Map();
  env.LEADS = {
    get: async key => records.get(key)?.raw ?? null,
    put: async (key,raw,{metadata}) => records.set(key,{raw,metadata}),
    list: async ({prefix}) => ({list_complete:true,keys:[...records].filter(([key]) => key.startsWith(prefix)).map(([name,v]) => ({name,metadata:v.metadata}))})
  };
  const snap = async name => {
    if (name !== "questions") await page.locator("#piece").evaluate(img => img.decode());
    await page.waitForTimeout(450);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (shots) await page.screenshot({path:join(shots,label+"-"+name+".jpg"),quality:88});
  };
  await page.emulateMedia({ reducedMotion:"reduce" });
  await page.goto(base+"/blogs");
  await page.waitForSelector("#choices button");
  await page.evaluate(() => document.fonts.ready);
  await snap("blogs");
  await page.getByRole("button",{name:"18K",exact:true}).press("Enter");
  await page.click("#next");
  await page.locator("#bench").evaluate(el => el.scrollIntoView({block:"center"}));
  await page.mouse.move(0,0);
  await snap("play");
  await page.getByRole("button",{name:"Gold plated",exact:true}).press("Enter");
  await page.locator("#bench").evaluate(el => el.scrollIntoView({block:"center"}));
  await snap("reveal");
  await page.reload();
  await page.waitForSelector("#choices button");
  assert.match(await page.textContent("#score"),/2 Streak/);
  await page.getByRole("button",{name:"Silver",exact:true}).click();
  assert.equal(await page.textContent("#badge"), "Sharp Eye · Three in a Row");
  await page.click("#next");
  assert.match(await page.textContent("#prompt"),/3,600/);
  await page.click('.journal a');
  const question = "How can I tell if my silverware is plated?";
  await page.fill("#question","Call me at 713-555-0142, Maria");
  const rejected = page.waitForResponse(r => r.url().includes("view=questions") && r.request().method() === "POST");
  await page.click("#askForm button");
  assert.equal((await rejected).status(),400);
  await page.waitForSelector('#askStatus:text("Please add your question without personal details.")');
  assert.deepEqual(errors.filter(message => !message.includes("status of 400")), []);
  errors.length = 0;
  await page.fill("#question","My name is John Smith. " + question + " Call me at 281-898-2719, Maria");
  await page.locator("#ask").evaluate(el => el.scrollIntoView({block:"center"}));
  await page.locator("#question").blur();
  await snap("ask");
  await page.click("#askForm button");
  await page.waitForSelector('#askStatus:text("Sent to Dennis")');
  await signIn(page);
  await page.click('a[href="#/questions"]');
  const answer = "Check the back of the handle. EPNS points to silver plate. A 925 mark suggests sterling. Testing helps confirm it.";
  await page.waitForSelector("#qList [data-warning]");
  assert.equal(await page.inputValue("#qList [name=question]"), question);
  await page.fill('#qList [name=answer]',answer + " Email me at maria@example.com");
  await page.click('#qList [value=publish]');
  await page.waitForFunction(() => document.querySelector("#qList [name=answer]")?.value.endsWith("confirm it."));
  assert.equal(await page.inputValue("#qList [name=answer]"), answer);
  await page.locator("#qList textarea").first().evaluate(el => el.blur());
  await page.evaluate(() => {document.activeElement.blur();window.scrollTo(0,0);});
  await snap("questions");
  await page.click('#qList [value=publish]');
  await page.waitForSelector('#qStatus:text("Published")');
  // Simulate a record saved by the previous placeholder-based filter.
  const saved = [...records.values()].find(entry => entry.metadata?.status === "published");
  saved.raw = JSON.stringify({...JSON.parse(saved.raw),
    question:"My name is [name removed]. " + question, answer:"Soy [nombre omitido]. " + answer});
  await page.goto(base+"/blogs");
  await page.waitForSelector("#answers article");
  assert.equal(await page.textContent("#answers h3"),question);
  assert.equal(await page.textContent("#answers p"),answer);
  const faq = await page.$$eval('script[type="application/ld+json"]', scripts =>
    scripts.map(s => JSON.parse(s.textContent)).find(s => s["@type"] === "FAQPage"));
  assert.deepEqual(faq.mainEntity, [{"@type":"Question",name:question,acceptedAnswer:{"@type":"Answer",text:answer}}]);
  await page.goto(base + "/owner#/questions");
  await page.click('#qTabs [value=published]');
  await page.fill('#qList [name=answer]', "Look for EPNS.");
  await page.click('#qList [value=edit]');
  await page.waitForSelector('#qList p:text("Changes Saved")');
  page.once("dialog", dialog => dialog.accept());
  await page.click('#qList [value=unpublish]');
  await page.waitForSelector('#qStatus:text("Moved to Pending")');
  await page.click('#qTabs [value=pending]');
  await page.waitForSelector('#qList [name=answer]');
  assert.equal(await page.inputValue('#qList [name=answer]'), "Look for EPNS.");
  const response = await page.request.get(base + "/api/leads?view=questions");
  assert.deepEqual((await response.json()).questions, []);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log(label+" blog: ok");
}

// Starting from the customer book skips openItem(-1) and leaves the edit marker null.
async function firstSaleItem() {
  const { context, page } = await open({ width: 1024, height: 768 }, false);
  await signIn(page);
  await page.evaluate(async () => {
    const { book } = await import("/owner/data.js");
    const customer = book.save({ first: "Alex", last: "Morgan" });
    location.hash = "#/customer/" + customer.id;
  });
  await page.click("[data-start-sale]");
  await item(page, { metal: "gold", purity: "au14", description: "Ring", weight: "8" });
  await page.click("#seeItems");
  assert.equal(await page.locator(".s-item").count(), 1, "first save adds one item");
  assert.match(await text(page, ".s-item"), /14K Gold/);
  if (shots) {
    await settle(page, 250);
    await page.screenshot({ path: join(shots, "AG-First-Item.png") });
  }

  await page.click('[data-edit="0"]');
  await page.click('[data-purity="au18"]');
  await page.click("#detailsNext");
  await page.click("#saveItem");
  await page.waitForSelector(".s-item");
  assert.equal(await page.locator(".s-item").count(), 1, "editing item zero replaces it");
  assert.match(await text(page, ".s-item"), /18K Gold/);
  await context.close();
}

async function savedCustomerAndDentalLab() {
  const { page, context, errors, emails } = await open({ width: 390, height: 844 }, true);
  await signIn(page);
  const address = "josé@example.com";
  await page.evaluate(async email => {
    const { book } = await import("/owner/data.js");
    book.save({ first: "Sample", last: "Seller", phone: "7135550181", email });
  }, address);
  await page.click("#homeSale");
  await page.click("#newCustomer");
  await page.fill("#cFirst", "Sample");
  await page.fill("#cLast", "Seller");
  await page.click("#nameNext");
  await page.click("#bizNo");
  await page.fill("#cPhone", "7135550181");
  await page.click("#custNext");
  assert.ok(await page.isVisible("#dentalToggle"), "an existing email skips the hold");
  assert.equal((await store(page, "agowner:customers"))[0].email, address);
  for (const [metal, purity] of [["silver", "ag925"], ["platinum", "pt950"]]) {
    await page.click("#dentalToggle");
    await page.click(`[data-dental="${metal}"]`);
    assert.ok(await page.isVisible("[data-purity=tbd]"));
    assert.equal(await page.locator("[data-purity=agbattery]").count(), 0, "Dental never uses battery pricing");
    await page.click(`[data-purity="${purity}"]`);
    await keys(page, "10");
    await page.click("#saveItem");
    await page.click("#moreYes");
  }
  await page.click("#dentalToggle");
  await page.click("[data-dental=mixed]");
  await page.click("[data-go=metal]");
  await page.click("#dentalToggle");
  await page.click("[data-dental=mixed]");
  await keys(page, "10");
  assert.equal(await text(page, "#itemPreview"), "");
  await page.click("#saveItem");
  await page.click("#moreNo");
  const ticket = (await store(page, "agowner:tickets"))[0];
  assert.deepEqual(ticket.items.map(i => [i.description, i.metal, i.purity, i.tbd]), [
    ["Dental Silver", "silver", "ag925", false], ["Dental Platinum", "platinum", "pt950", false],
    ["Dental Mixed", "sweeps", null, true]
  ]);
  await page.click("#doneBtn");
  await page.click("#homeSale");
  await page.click("#custList [data-pick]");
  await page.click(".s-choices [data-ticket]");
  await page.click('[data-edit="2"]');
  assert.ok(await page.isDisabled("#assayNext"));
  await page.fill("#assay-gold", "5");
  await page.fill("#assay-palladium", "10");
  await page.click("#assayNext");
  await page.click("#saveItem");
  await page.click("#toPay");
  await page.click("#toPrice");
  const price = v => cents(cents(10 / G * v) * .7);
  assert.equal(await text(page, "#payOut"), usd(cents(price(40 * .925) + price(1200 * .95) + price(3600 * .05 + 900 * .10))));
  await page.click("#payNow");
  await page.click("[data-p=Cash]");
  assert.deepEqual(await page.evaluate(() => window.__ag.S.paid.lines.map(l => l.title)), ["Dental Silver", "Dental Platinum", "Dental Mixed"]);
  await page.click("#nextCustomer");
  await page.click("#homeBtn");
  await page.click("#homeCustomers");
  await page.click("#customerList a");
  await page.click("[data-edit-customer]");
  await page.fill("#eLast", "Updated");
  await page.click("#editSave");
  const people = await store(page, "agowner:customers");
  assert.equal(people.length, 1);
  assert.equal(people[0].email, address);
  assert.equal(people[0].last, "Updated");
  // Tickets written before the dropdown used "Dental" for palladium.
  await page.click("[data-start-sale]");
  await page.waitForSelector("#dentalToggle");
  await page.evaluate(() => {
    const { S, render } = window.__ag;
    S.items = ["Dental", "Dental Gold"].map((description, index) => ({
      metal: index ? "gold" : "palladium", description, amount: "3", unit: "g", tbd: true
    }));
    S.step = "items";
    render();
  });
  for (const [index, purity, title] of [[0, "pd950", "Dental Palladium"], [1, "au14", "Dental Gold"]]) {
    await page.click(`[data-edit="${index}"]`);
    assert.equal(await text(page, "#saleHost h1"), title + " Purity");
    await page.click(`[data-purity="${purity}"]`);
    assert.equal(await text(page, "#saleHost h1"), title);
    assert.equal(await shown(page, "#itemWeight [data-val]"), "3");
    await page.click("#saveItem");
  }
  assert.equal(emails.length, 0);
  assert.deepEqual(errors, []);
  await context.close();
}

async function dentalSale(label, viewport, mobile) {
  const { context, page, emails, errors } = await open(viewport, mobile);
  const proof = arg("--dental-shots");
  const capture = async (name, delay = 500) => {
    if (!proof || label === "desktop") return;
    await page.waitForTimeout(delay);
    await page.screenshot({ path: join(proof, `${label}-${name}.png`) });
  };
  await signIn(page);
  await page.click("#homeSale");
  await page.click("#newCustomer");
  await page.fill("#cFirst", "John");
  await page.fill("#cLast", label === "desktop" ? "<strong>Smith</strong>".repeat(5) : "Smith");
  await page.click("#nameNext");
  await page.click("#bizNo");
  await page.fill("#cPhone", "7135550168");
  await capture("contact", 1800);
  await page.click("#custNext");
  assert.equal(await page.locator("#noEmailTitle strong").count(), 0);
  assert.ok(await page.$eval("#noEmail", el => el.scrollWidth <= el.clientWidth));
  if (label !== "desktop") assert.equal(await text(page, "#noEmailTitle"), "No Email For John Smith");
  await capture("confirmation");
  await page.click("#holdConfirm", { delay: 180 });
  await page.waitForTimeout(1050);
  assert.equal(await page.isVisible("#noEmail"), true);
  assert.equal(await page.locator(".holding").count(), 0);
  await page.click("#addEmail");
  assert.equal(await page.evaluate(() => document.activeElement.id), "cEmail");
  assert.equal(await page.inputValue("#cPhone"), "(713) 555-0168");
  if (label !== "desktop") {
    // Simulate the portion left above the software keyboard, including a short landscape viewport.
    const height = mobile ? 495 : viewport.width === 834 ? 716 : 455;
    await page.setViewportSize({ width: viewport.width, height });
    await page.focus("#cEmail");
    await page.waitForFunction(() => {
      const field = document.querySelector("#cEmail").getBoundingClientRect();
      const bar = document.querySelector(".s-bar").getBoundingClientRect();
      return field.bottom <= bar.top && field.top >= document.querySelector("#header").getBoundingClientRect().bottom && bar.bottom <= innerHeight;
    });
    await page.setViewportSize(viewport);
  }
  await page.fill("#cEmail", "john@bad..domain");
  assert.ok(await page.isDisabled("#custNext"));
  await page.fill("#cEmail", "");
  await page.click("#custNext");
  const box = await page.locator("#holdConfirm").boundingBox();
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const touch = await context.newCDPSession(page);
  if (mobile) await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  else if (label === "ipad") {
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
  } else {
    if (label === "desktop") await page.emulateMedia({ reducedMotion: "reduce" });
    await page.keyboard.down(label === "desktop" ? "Enter" : "Space");
  }
  await capture("mid-hold", 460);
  await page.waitForSelector("#dentalToggle", { timeout: 3500 });
  if (mobile) await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  else if (label === "ipad") await page.mouse.up();
  else await page.keyboard.up(label === "desktop" ? "Enter" : "Space");
  const saved = await store(page, "agowner:customers");
  assert.equal(saved.length, 1);
  assert.equal(saved[0].email, "");
  assert.ok(await page.isVisible("#dentalToggle"), "releasing the hold must not pick the metal underneath");
  assert.equal(await page.getAttribute("#dentalToggle", "aria-expanded"), "false");
  await capture("dental-closed", 1800);
  await page.click("#dentalToggle");
  assert.equal(await page.getAttribute("#dentalToggle", "aria-expanded"), "true");
  await capture("dental-open");
  assert.deepEqual(await page.locator("[data-dental]").allTextContents(), ["Gold", "Silver", "Platinum", "Palladium", "Mixed"]);
  await page.waitForFunction(() => {
    const mixed = document.querySelector("[data-dental=mixed]").getBoundingClientRect();
    const toggle = document.querySelector("#dentalToggle").getBoundingClientRect();
    return mixed.bottom <= document.querySelector(".s-bar").getBoundingClientRect().top && mixed.height >= 64 &&
      toggle.top >= document.querySelector("#header").getBoundingClientRect().bottom;
  });
  if (mobile) await page.waitForFunction(() => {
    const start = document.querySelector("#progress").getBoundingClientRect().bottom;
    const row = document.querySelector("#dentalToggle").getBoundingClientRect();
    return row.top >= start && row.top <= start + 14 &&
      document.querySelector("[data-metal=palladium]").getBoundingClientRect().bottom <= start;
  });
  await phoneRows(page, "[data-dental]");
  await page.click("#dentalToggle");
  assert.ok(await page.$eval("#dentalChoices", el => el.inert));
  await page.click("#dentalToggle");
  await page.click("[data-dental=palladium]");
  assert.equal(await text(page, "#saleHost h1"), "Dental Palladium Purity");
  assert.deepEqual(await page.$$eval("[data-purity]", els => els.map(e => e.dataset.purity)), ["pd950", "pd999", "tbd"]);
  await page.click("[data-purity=pd950]");
  await page.click("[data-go=purity]");
  await page.click("[data-go=metal]");
  await page.click("#dentalToggle");
  await page.click("[data-dental=gold]");
  assert.equal(await text(page, "#saleHost h1"), "Dental Gold Purity");
  await capture("dental-picked", 1800);
  await page.click("[data-purity=au14]");
  await keys(page, "10");
  await page.click("#saveItem");
  await page.click("#moreNo");
  assert.equal(await text(page, "#theyOut"), usd(cents(cents(10 / G * .585 * 3600) * .7)));
  await page.click("#toPrice");
  await page.click("#payNow");
  await page.click("[data-p=Cash]");
  await page.click("#emailBtn");
  assert.equal(await page.inputValue("#emailTo"), "");
  await page.click("#emailSend");
  assert.equal(emails.length, 0);
  await page.fill("#emailTo", "john@example.com");
  await page.click("#emailSend");
  await page.waitForSelector("#emailSheet", { state: "hidden" });
  assert.equal(emails.length, 1);
  assert.equal((await store(page, "agowner:customers"))[0].email, "john@example.com");
  assert.deepEqual(errors, []);
  await context.close();
}
// A silver oxide battery names itself: Silver Purity goes straight to Weight, and the payout, receipt, PDF and book all follow.
async function batterySale(label, viewport, isMobile) {
  const { context, page, errors, emails } = await open(viewport, isMobile);
  const tag = (n) => `battery-${label}-${n}`, h1 = () => text(page, "#saleHost h1");
  await signIn(page);
  await page.evaluate(async () => { const { book } = await import("/owner/data.js"); const c = book.save({ first: "Sample", last: "Jeweler", business: "Sample Watch Repair", phone: "7135550144", email: "seller@example.com" }); location.hash = "#/customer/" + c.id; });
  await page.click("[data-start-sale]");
  await page.click('[data-metal="silver"]');
  assert.equal(await h1(), "Silver Purity");
  assert.deepEqual((await page.$$eval("#purityTiles [data-purity]", (b) => b.map((x) => x.textContent.trim()))).slice(0, 6), ["Fine Silver .999", "Sterling .925", "Coin Silver .900", "Silver .800", "Silver Oxide Battery", "Other"]);
  await settle(page);                                              // the screen slides in; measure it at rest
  await barInView(page, `${label} battery purity`); await easy(page, `${label} battery purity`, "[data-screen-panel=sale]"); await shot(page, tag("1-purity"));
  await page.click('[data-purity="agbattery"]');
  assert.equal(await h1(), "Weight", "a battery skips What Is It?");
  await page.click(".s-back"); assert.equal(await h1(), "Silver Purity", "Back returns to the purities");
  // changing his mind leaves no battery name behind
  await page.click('[data-purity="ag925"]'); assert.equal(await h1(), "What Is It?"); assert.equal(await page.evaluate(() => window.__ag.S.draft.description), "");
  await page.click(".s-back"); await page.click('[data-purity="agbattery"]');
  assert.equal(await text(page, "#weightUnit"), "Pounds", "batteries start in pounds");
  await page.click('[data-unit="g"]'); await keys(page, "500");
  const LB = 453.59237, pay500 = cents(500 / LB * 30), pays = usd(pay500);
  assert.equal(await text(page, "#itemPreview"), `$30.00 a Pound, Pays ${pays}`);
  await checkPhonePad(page);
  await barInView(page, `${label} battery weight`); await shot(page, tag("2-weight"));
  await page.click("#saveItem"); await page.click("#seeItems");
  assert.match(await text(page, ".s-item"), /Silver Oxide Battery Silver Oxide 500 Grams/); await shot(page, tag("3-items"));
  // edit keeps the weight and stays one item
  await page.click('[data-edit="0"]'); await page.click('[data-purity="agbattery"]'); assert.equal(await shown(page, "#itemWeight [data-val]"), "500");
  await page.click("#saveItem"); assert.equal(await page.locator(".s-item").count(), 1);
  // You Keep, in dollars a pound: it opens at $10.00, moves by a dollar, a chip or any amount, and never past the whole price
  await page.click("#toPay"); assert.equal(await h1(), "You Keep"); assert.equal(await text(page, "#lbOut"), "$10.00"); assert.equal(await text(page, "#lbSum"), "$40.00 a Pound, They Get $30.00");
  await settle(page); await barInView(page, `${label} battery price`); await easy(page, `${label} battery price`, "[data-screen-panel=sale]"); await shot(page, tag("4-price"));
  assert.ok(await page.evaluate(() => document.querySelector(".s-pct").getBoundingClientRect().bottom <= document.querySelector(".s-bar .o-btn-primary").getBoundingClientRect().top), "the whole price card is in view");
  assert.equal(await text(page, "#theyOut"), pays); assert.equal(await text(page, "#marginOut"), usd(cents(cents(500 / LB * 40) - pay500)));
  await page.click('[data-lb-step="1"]'); assert.equal(await text(page, "#lbOut"), "$11.00"); assert.equal(await text(page, "#theyOut"), usd(cents(500 / LB * 29)));
  await page.click('[data-lb="15"]'); assert.equal(await text(page, "#lbSum"), "$40.00 a Pound, They Get $25.00");
  await page.fill("#lbOther", "12.50"); assert.equal(await text(page, "#lbOut"), "$12.50"); await page.fill("#lbOther", "400"); assert.equal(await text(page, "#theyOut"), "$0.00");
  await page.click("#toPrice"); assert.equal(await page.isDisabled("#payNow"), true, "nothing to pay, nothing to press"); await page.click(".s-bar .s-back"); assert.equal(await text(page, "#lbOut"), "$40.00");
  await page.click('[data-lb="10"]'); assert.equal(await text(page, "#theyOut"), pays); await page.click("#toPrice");
  assert.equal(await text(page, "#payOut"), pays); await shot(page, tag("5-we-pay"));
  await page.click("#payNow"); await page.click('#payBy [data-p="Check"]'); await page.waitForSelector("#paidAmt");
  assert.equal(await text(page, "#paidAmt"), pays);
  await page.click("#printBtn"); await page.waitForFunction(() => window.__printed === 1);
  const printed = await text(page, "#printHost");
  assert.equal(/You Keep|\$10\.00/.test(printed), false, "what he keeps is never printed");
  for (const s of ["Silver Oxide Battery", "500 Grams at $30.00/lb", pays, "Silver $40.00/oz", "Paid in Full"]) assert.ok(printed.includes(s), `battery receipt has "${s}"`);
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#pdfBtn")]);
  const bytes = (await import("node:fs")).readFileSync(await download.path()), pdf = bytes.toString("latin1");
  for (const s of ["(Silver Oxide Battery)", "(Silver Oxide)", "$30.00/lb)", `(${pays})`]) assert.ok(pdf.includes(s), `battery PDF has ${s}`);
  if (shots) writeFileSync(join(shots, `battery-${label}-receipt.pdf`), bytes);
  await page.click("#emailBtn"); await page.click("#emailSend"); await page.waitForSelector("#emailSheet", { state: "hidden" }); assert.equal(emails.length, 1);
  const rec = (await store(page, "agcalc:history"))[0], order = (await store(page, "agowner:customers"))[0].orders[0];
  assert.deepEqual({ ...rec.lines[0] }, { title: "Silver Oxide Battery", purity: "Silver Oxide", weight: "500 Grams at $30.00/lb", metal: "silver", amount: pay500 });
  assert.deepEqual(rec.private, { value: cents(500 / LB * 40), margin: cents(cents(500 / LB * 40) - pay500), keepLb: 10 });
  assert.match(JSON.stringify(order), /Silver Oxide Battery/); assert.equal(order.total_cents, Math.round(pay500 * 100));
  await page.click("#nextCustomer");
  await batteryShortcut(page, label);
  assert.deepEqual(errors, []);
  await context.close();
  console.log(`${label} battery sale: ok`);
}

// The everyday path: from Home, a customer he knows, the battery tile on What Metal?, the weight, and paid. Counts every tap but the digits.
async function batteryShortcut(page, label) {
  const tag = (n) => `path-${label}-${n}`, h1 = () => text(page, "#saleHost h1");
  let taps = 0; const tap = async (sel) => { taps++; await page.click(sel); };
  await page.click("#homeBtn"); await page.waitForSelector("[data-screen-panel=home]", { state: "visible" }); await shot(page, tag("1-home"));
  await tap("#homeSale"); await shot(page, tag("2-who"));
  await tap("#custList [data-pick]"); await settle(page); await barInView(page, `${label} metal`); await easy(page, `${label} metal`, "[data-screen-panel=sale]");
  // every tile is clear of the Back bar without scrolling on an iPad
  if (label.startsWith("ipad")) assert.ok(await page.evaluate(() => [...document.querySelectorAll("[data-metal]")].at(-1).getBoundingClientRect().bottom <= document.querySelector(".s-bar .o-btn").getBoundingClientRect().top), "all tiles fit");
  await shot(page, tag("3-metal"));
  // a slip is harmless: Back returns to What Metal?, and another metal carries nothing over
  await page.click('[data-metal="battery"]'); assert.equal(await h1(), "Weight"); await page.click(".s-back"); assert.equal(await h1(), "What Metal?");
  await page.click('[data-metal="silver"]'); await page.click('[data-purity="ag925"]'); assert.equal(await h1(), "What Is It?"); assert.equal(await page.evaluate(() => window.__ag.S.draft.description), "");
  await page.click(".s-back"); await page.click(".s-back");
  await page.click('[data-metal="gold"]'); await page.click(".s-back");
  await tap('[data-metal="battery"]'); assert.equal(await h1(), "Weight"); assert.equal(await text(page, "#itemWeight span"), "Silver Oxide Battery");
  assert.equal(await text(page, "#weightUnit"), "Pounds");
  await checkPhonePad(page);
  await keys(page, "2.5");
  assert.equal(await text(page, "#itemPreview"), "$30.00 a Pound, Pays $75.00");
  await checkPhonePad(page);
  await easy(page, `${label} battery weight`, "[data-screen-panel=sale]"); await shot(page, tag("4-weight"));
  await tap("#saveItem"); await shot(page, tag("5-another"));
  await tap("#moreNo"); await shot(page, tag("6-you-keep"));
  await tap("#toPrice"); await shot(page, tag("7-we-pay"));
  await tap("#payNow"); await settle(page); await shot(page, tag("8-how"));
  await tap('#payBy [data-p="Cash"]'); await page.waitForSelector("#paidAmt"); await settle(page, 1800); await shot(page, tag("9-paid"));
  assert.equal(taps, 8, "Home to paid in eight taps");
  const [now, before] = await store(page, "agcalc:history");
  assert.equal(now.lines[0].purity, before.lines[0].purity); assert.equal(now.lines[0].title, before.lines[0].title);
  assert.equal(now.total, 75, "2.5 pounds at $30, and the last sale's changes did not carry over");
  // editing: the battery tile is the one marked, and gold clears it
  await page.click("#nextCustomer"); await page.click("#custList [data-pick]"); await page.click('[data-metal="battery"]'); await keys(page, "5"); await page.click("#saveItem"); await page.click("#seeItems");
  await page.click('[data-edit="0"]'); await page.click(".s-back"); assert.equal(await page.locator('[data-metal][aria-pressed="true"]').getAttribute("data-metal"), "battery");
  await page.click('[data-metal="gold"]'); await page.click('[data-purity="au14"]'); assert.equal(await page.evaluate(() => window.__ag.S.draft.description), "");
  // a slip onto the battery tile leaves gold in grams
  await page.evaluate(() => window.__ag.start()); await page.click("#custList [data-pick]"); await page.click('[data-metal="battery"]'); await page.click(".s-back"); await page.click('[data-metal="gold"]'); await page.click('[data-purity="au14"]'); await page.click("#detailsNext"); assert.equal(await text(page, "#weightUnit"), "Grams");
  // a mixed ticket: the percent for the metal, then the dollars for the batteries, each page adding up its own items
  await keys(page, "10"); await page.click("#saveItem"); await page.click("#moreYes"); await page.click('[data-metal="battery"]'); await keys(page, "2"); await page.click("#saveItem"); await page.click("#moreNo");
  const gold = cents(10 / G * 0.585 * 3600), goldPay = cents(gold * 0.7);
  await page.click('[data-pct="30"]'); assert.equal(await text(page, "#theyOut"), usd(goldPay)); await page.click("#toPrice");
  assert.equal(await text(page, "#lbOut"), "$10.00"); assert.equal(await text(page, "#theyOut"), "$60.00"); await page.click("#toPrice");
  assert.equal(await text(page, "#payOut"), usd(cents(goldPay + 60)));
  await page.click(".s-bar .s-back"); assert.equal(await text(page, "#lbOut"), "$10.00"); await page.click(".s-bar .s-back"); assert.match(await text(page, "#pctOut"), /30%/);
}

const RUNS = [["phone", { width: 390, height: 844 }, true], ["small-phone", { width: 375, height: 667 }, true], ["ipad", { width: 834, height: 1194 }, false], ["ipad-wide", { width: 1194, height: 834 }, false], ["desktop", { width: 1440, height: 900 }, false]];
try {
  if (process.argv.includes("--blogs")) {
    for (const [label, vp, m] of RUNS) if (!only || only === label) {
      if (["phone","ipad"].includes(label)) await blogRun(label,vp,m);
    }
  } else {
    const batteryOnly = process.argv.includes("--battery");
    const dentalOnly = process.argv.includes("--dental-only");
    const runs = RUNS.filter(([label]) => !only || only === label);
    if (!batteryOnly) {
      if (!only || only === "phone") await savedCustomerAndDentalLab();
      for (const args of runs) await dentalSale(...args);
    }
    if (!dentalOnly) {
      for (const args of runs) await batterySale(...args);
      if (!batteryOnly) {
        await firstSaleItem();
        for (const [label, vp, mobile] of runs) if (mobile) await longNameKeypads(label, vp);
        for (const args of runs) await run(...args);
      }
    }
  }
  console.log("OWNER_BROWSER_OK");
} finally { await browser.close(); server.close(); }
