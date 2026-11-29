// Text centering on the owner dashboard (/owner): the typed weight, the unit, every number-pad digit, Next, and the
// pay amount must sit in the true middle of their boxes, measured from the ink of the glyphs (not the line box),
// at 320x568, 390x844 and iPad 820x1180. Also checks the public sell portal (/sell) buttons and tiles.
// Run after `npm run build`:  node tests/owner-center.mjs [--print]
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import ownerApi from "../api/owner.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const print = process.argv.includes("--print");
const CODE = randomBytes(9).toString("base64url");
const env = { OWNER_ACCESS_CODE: CODE, OWNER_COOKIE_SECRET: randomBytes(24).toString("hex") };
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/owner") {
    let raw = ""; for await (const c of req) raw += c;
    const out = { status: 200, headers: {}, body: null };
    const r = { setHeader(k, v) { out.headers[k] = v; return r; }, status(c) { out.status = c; return r; }, json(b) { out.body = JSON.stringify(b); out.headers["Content-Type"] = "application/json"; return r; } };
    await ownerApi({ method: req.method, headers: req.headers, socket: req.socket, body: raw }, r, { env });
    res.writeHead(out.status, out.headers); return res.end(out.body);
  }
  let path = join(dist, normalize(decodeURIComponent(url.pathname)));
  if (existsSync(path) && statSync(path).isDirectory()) path = join(path, "index.html");
  if (!existsSync(path) && existsSync(path + ".html")) path += ".html";
  if (!existsSync(path)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream" });
  createReadStream(path).pipe(res);
});
await new Promise((r) => server.listen(0, "localhost", r));
const base = `http://localhost:${server.address().port}`;
const executablePath = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/opt/pw-browsers/chromium"].filter(Boolean).find((p) => existsSync(p));
assert.ok(executablePath, "Set CHROME_PATH to a Chromium binary");
const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });

// Where the ink of an element's own text sits inside a box: offsets of the ink centre from the box centre, in px.
// Horizontal uses the laid-out text run; vertical uses the glyph ink (canvas metrics on the element's own font).
const MEASURE = `(sel, boxSel) => {
  const el = typeof sel === "string" ? document.querySelector(sel) : sel;
  const box = (boxSel ? (typeof boxSel === "string" ? document.querySelector(boxSel) : boxSel) : el).getBoundingClientRect();
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let node = null, text = "";
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.textContent.trim() && n.parentElement.getClientRects().length && !n.parentElement.closest(".visually-hidden")) { node = n; text = n.textContent.trim(); break; } }
  if (!node) return null;
  const range = document.createRange(); range.selectNodeContents(node); const rects = [...range.getClientRects()].filter((r) => r.width > 0);
  const run = range.getBoundingClientRect(), host = node.parentElement, cs = getComputedStyle(host);
  const ctx = document.createElement("canvas").getContext("2d"); ctx.font = cs.fontStyle + " " + cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
  if ("letterSpacing" in ctx) ctx.letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
  const m = ctx.measureText(/^[\d.,$]+$/.test(text) ? text.replace(/[.,]/g, "0") : "H");
  // the text run's box is the font's own ascent plus descent, whatever the line-height, so the baseline sits one font-ascent below its top
  const baseline = run.top + m.fontBoundingBoxAscent * (run.height / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent));
  const inkTop = baseline - m.actualBoundingBoxAscent, inkBottom = baseline + m.actualBoundingBoxDescent;
  // a negative letter-spacing leaves the last glyph hanging out of the run by that amount: count it back in
  const ls = cs.letterSpacing === "normal" ? 0 : parseFloat(cs.letterSpacing);
  const left = run.left, right = run.right - ls;
  return { text, lines: rects.length, size: parseFloat(cs.fontSize), dx: +(((left + right) / 2) - (box.left + box.width / 2)).toFixed(2), dy: +(((inkTop + inkBottom) / 2) - (box.top + box.height / 2)).toFixed(2),
    boxW: Math.round(box.width), boxH: Math.round(box.height), overflow: host.scrollWidth > host.clientWidth + 0.5 || run.right - ls > box.right + 0.5 || left < box.left - 0.5 };
}`;

const SIZES = [["320x568", 320, 568, true], ["390x844", 390, 844, true], ["820x1180", 820, 1180, false]];
const failures = [];
const check = (label, what, m, tolX = 1, vertical = true) => {
  if (!m) { failures.push(`${label} ${what}: no text found`); return; }
  if (print) console.log(label.padEnd(9), what.padEnd(16), JSON.stringify(m), (m.dy / m.size).toFixed(3) + "em");
  if (Math.abs(m.dx) > tolX) failures.push(`${label} ${what} "${m.text}": ${m.dx}px off centre left to right (allowed ${tolX})`);
  // Optical centring: Jason found mathematically centred digits look high, so the ink sits at the middle or a touch below it.
  const lo = -0.5, hi = Math.max(3, m.size * 0.09);
  if (vertical && (m.dy < lo || m.dy > hi)) failures.push(`${label} ${what} "${m.text}": ink is ${m.dy}px from the middle top to bottom (wanted 0 to ${hi.toFixed(1)} below, never above)`);
  if (m.lines !== 1) failures.push(`${label} ${what} "${m.text}": wraps onto ${m.lines} lines`);
  if (m.overflow) failures.push(`${label} ${what} "${m.text}": overflows its box`);
};

for (const [label, width, height, isMobile] of SIZES) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile });
  const page = await context.newPage();
  await page.route("**/api/spot", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ price: 31.5, source: "test", updatedAt: new Date().toISOString(), fetchedAt: new Date().toISOString() }) }));
  const measure = (sel, boxSel) => page.evaluate(`(${MEASURE})(${JSON.stringify(sel)}, ${JSON.stringify(boxSel || null)})`);
  await page.goto(`${base}/owner`);
  await page.fill("#lockCode", CODE); await page.click("#lockBtn");
  await page.waitForSelector("[data-screen-panel=sale]", { state: "visible" });
  await page.waitForFunction(() => document.querySelector("#silverText").textContent.includes("$31.50"));
  await page.evaluate(() => document.fonts.ready);
  await page.click('#quick [data-mat="sterling"]');
  await page.waitForTimeout(500);

  // Weigh: each key's digit, in the middle of its key
  for (const k of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]) check(label, `key ${k}`, await measure(`#pad [data-k="${k}"]`));
  const back = await page.evaluate(() => { const b = document.querySelector('#pad [data-k="back"]').getBoundingClientRect(), s = document.querySelector('#pad [data-k="back"] svg').getBoundingClientRect(); return { dx: +((s.left + s.width / 2) - (b.left + b.width / 2)).toFixed(2), dy: +((s.top + s.height / 2) - (b.top + b.height / 2)).toFixed(2) }; });
  if (Math.abs(back.dx) > 1 || back.dy < -0.5 || back.dy > 4.5) failures.push(`${label} backspace picture: ${JSON.stringify(back)} off centre`);
  // the typed weight, short and long, in the middle of its own area (the box, less the unit button)
  for (const typed of ["0", "500", "1250.5", "88888.888"]) {
    await page.evaluate((t) => { const ag = window.__ag; ag.state.draft.amount = t === "0" ? "" : t; ag.render(); }, typed);
    const m = await page.evaluate(`(() => { const b = document.querySelector("#amtVal"); const area = b.getBoundingClientRect(); const box = document.querySelector("#amount").getBoundingClientRect();
      const r = (${MEASURE})("#amtVal"); if (!r) return null; r.dy = +(((area.top + area.height / 2) + r.dy) - (box.top + box.height / 2)).toFixed(2); r.boxH = Math.round(box.height); r.fit = b.scrollWidth <= b.clientWidth + 0.5 && area.right <= document.querySelector("#changeHow").getBoundingClientRect().left + 0.5; return r; })()`);
    check(label, `weight ${typed}`, m);
    if (m && !m.fit) failures.push(`${label} weight ${typed}: cut off or under the unit button`);
  }
  await page.evaluate(() => { window.__ag.state.draft.amount = "500"; window.__ag.render(); });
  // the unit: word and arrow together, in the middle of the unit button
  const unit = await page.evaluate(() => { const b = document.querySelector("#changeHow").getBoundingClientRect(), t = document.querySelector("#amtUnit").getBoundingClientRect(), i = document.querySelector("#changeHow svg").getBoundingClientRect(); const l = Math.min(t.left, i.left), r = Math.max(t.right, i.right); return { dx: +(((l + r) / 2) - (b.left + b.width / 2)).toFixed(2) }; });
  if (Math.abs(unit.dx) > 1) failures.push(`${label} unit: word and arrow ${unit.dx}px off centre`);
  check(label, "unit word", Object.assign(await measure("#amtUnit", "#changeHow"), { dx: 0 }));
  // the picked item: picture and name together, in the middle of the screen
  const hero = await page.evaluate(() => { const h = document.querySelector("#heroBtn"); if (!h.getClientRects().length) return null; const a = document.querySelector("#heroArt").getBoundingClientRect(), n = document.createRange(); n.selectNodeContents(document.querySelector("#heroName")); const t = n.getBoundingClientRect(), w = document.querySelector("[data-step-panel=weigh]").getBoundingClientRect(); return { dx: +(((a.left + t.right) / 2) - (w.left + w.width / 2)).toFixed(2) }; });
  if (hero && Math.abs(hero.dx) > 1) failures.push(`${label} picked item: picture and name ${hero.dx}px off centre`);
  // Next: word and arrow together, and the word in the middle top to bottom
  const next = await page.evaluate(() => { const b = document.querySelector("#toPay").getBoundingClientRect(), n = document.createRange(); n.selectNodeContents(document.querySelector("#toPay").firstChild); const t = n.getBoundingClientRect(), i = document.querySelector("#toPay svg").getBoundingClientRect(); return { dx: +(((t.left + i.right) / 2) - (b.left + b.width / 2)).toFixed(2) }; });
  if (Math.abs(next.dx) > 1) failures.push(`${label} Next: word and arrow ${next.dx}px off centre`);
  check(label, "Next word", Object.assign(await measure("#toPay"), { dx: 0 }));

  // Pay: the amount and the You Make line, in the middle of the card
  await page.click("#toPay"); await page.waitForTimeout(500);
  check(label, "pay amount", await measure("#payBig", ".s-pay"), 1, false);
  const row = await page.evaluate(() => { const c = document.querySelector(".s-pay").getBoundingClientRect(); const kids = [...document.querySelectorAll(".s-owner-row > *")].filter((k) => k.getClientRects().length); const l = Math.min(...kids.map((k) => k.getBoundingClientRect().left)), r = Math.max(...kids.map((k) => k.getBoundingClientRect().right)); return { dx: +(((l + r) / 2) - (c.left + c.width / 2)).toFixed(2), wrap: new Set(kids.map((k) => Math.round(k.getBoundingClientRect().top / 8))).size }; });
  if (Math.abs(row.dx) > 1) failures.push(`${label} You Make row: ${row.dx}px off centre`);
  check(label, "Pay Them", await measure("#payBtn"));
  for (const big of ["99999", "123456.78"]) {                           // a very large sale still fits on one line
    await page.evaluate((t) => { const ag = window.__ag; ag.state.draft.override = t; ag.render(); }, big);
    check(label, `pay ${big}`, await measure("#payBig", ".s-pay"), 1, false);
  }
  await context.close();

  // The public sell portal: the button and tile labels (checked, and only fixed if visibly off)
  const sell = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile })).newPage();
  await sell.goto(`${base}/sell`); await sell.waitForTimeout(900); await sell.evaluate(() => document.fonts.ready);
  const sellButtons = await sell.evaluate(() => [...document.querySelectorAll("button, a.button, .button")].filter((b) => b.getClientRects().length && b.textContent.trim() && b.getBoundingClientRect().height >= 40).slice(0, 12).map((b) => {
    const r = document.createRange(); r.selectNodeContents(b); const c = r.getBoundingClientRect(), box = b.getBoundingClientRect();
    return { text: b.textContent.trim().slice(0, 20), dx: +((c.left + c.width / 2) - (box.left + box.width / 2)).toFixed(2), dy: +((c.top + c.height / 2) - (box.top + box.height / 2)).toFixed(2), boxH: Math.round(box.height) }; }));
  for (const m of sellButtons) { if (print) console.log(label.padEnd(9), "sell".padEnd(16), JSON.stringify(m)); if (Math.abs(m.dx) > 2 || Math.abs(m.dy) > Math.max(2.5, m.boxH * 0.05)) failures.push(`${label} /sell "${m.text}": dx ${m.dx}, dy ${m.dy} off centre`); }
  await sell.context().close();
}
await browser.close(); server.close();
if (failures.length) { console.error(failures.join("\n")); console.error(`OWNER_CENTER_FAILED (${failures.length})`); process.exit(1); }
console.log("OWNER_CENTER_OK");
