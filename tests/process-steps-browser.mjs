// "Four Simple Steps" on the home page: the steps come in one by one only while the section is on
// screen, reset when it leaves, never move the layout, and stand still under reduced motion.
// Run after `npm run build`:  node tests/process-steps-browser.mjs [--shots <dir>]
import assert from "node:assert/strict";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const dist = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "dist");
const shotsAt = process.argv.indexOf("--shots"), shots = shotsAt > -1 ? process.argv[shotsAt + 1] : null;
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json", ".mp4": "video/mp4", ".webm": "video/webm" };
const server = createServer((req, res) => {
  let path = join(dist, normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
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

const read = (page) => page.evaluate(() => { const box = document.querySelector(".process-steps"), y = scrollY;
  return { armed: box.classList.contains("is-armed"), shown: [...box.querySelectorAll("article")].map((a) => +getComputedStyle(a).opacity > 0.99 && a.classList.contains("is-in")), opacity: [...box.querySelectorAll("article")].map((a) => +(+getComputedStyle(a).opacity).toFixed(2)),
    nums: [...box.querySelectorAll("article > span")].map((s) => s.textContent), titles: [...box.querySelectorAll("article h3")].map((h) => h.textContent.trim()), lines: [...box.querySelectorAll("article p")].map((p) => p.textContent.trim()),
    untyped: [...box.querySelectorAll(".step-untyped")].reduce((n, e) => n + e.textContent.length, 0), typedSpans: box.querySelectorAll(".step-typed").length, carets: box.querySelectorAll(".is-typing").length,
    boxes: [...box.querySelectorAll("article")].map((a) => [a.offsetLeft, a.offsetTop, a.offsetWidth, a.offsetHeight].join(",")).join(" ") + " @" + Math.round(box.getBoundingClientRect().top + y), height: document.documentElement.scrollHeight }; });
const NUMS = ["01", "02", "03", "04"];
const TITLES = ["Contact Us", "Schedule", "Weigh & Pay", "We Come to You"];
const LINES = ["Call or send the short form.", "Pick a time that suits you.", "See the weight. Get paid.", "We pick up larger lots."];
const toSteps = (page) => page.evaluate(() => { const r = document.querySelector(".process-steps").getBoundingClientRect(); window.scrollTo(0, scrollY + r.top - innerHeight * 0.3); });

for (const [label, width, height, isMobile] of [["390x844", 390, 844, true], ["820x1180", 820, 1180, false], ["1440x900", 1440, 900, false]]) {
  // 1. motion allowed
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: isMobile, isMobile });
  const page = await context.newPage();
  await page.goto(`${base}/`, { waitUntil: "load" }); await page.waitForTimeout(600);
  const before = await read(page);
  assert.equal(before.armed, true, `${label}: the steps wait off screen`);
  assert.deepEqual(before.opacity, [0, 0, 0, 0], `${label}: nothing shows before the section is on screen`);
  assert.deepEqual(before.nums, NUMS); assert.deepEqual(before.titles, TITLES, `${label}: the copy is unchanged`);
  assert.deepEqual(before.lines, LINES, `${label}: the whole text is in the page before it is typed`);
  assert.ok(before.untyped > 0 && before.typedSpans === 8, `${label}: the words wait in place, see-through`);
  const started = Date.now();
  await toSteps(page);
  // one after another: partway through, the early steps are in and the late ones are not, and the numbers only ever count up
  await page.waitForFunction(() => document.querySelectorAll(".process-steps article.is-in").length >= 2, null, { timeout: 4000 });
  const mid = await read(page);
  const firstOut = mid.shown.indexOf(false);
  assert.ok(firstOut === -1 || mid.shown.slice(firstOut).every((v) => !v), `${label}: the steps come in order (${mid.shown})`);
  assert.ok(Date.now() - started > 1200, `${label}: the second step waits for the first to finish`);
  assert.equal(mid.shown[3], false, `${label}: the last step has not started when the second begins`);
  assert.ok(mid.untyped > 0, `${label}: later steps are still to be typed`);
  assert.deepEqual(mid.titles, TITLES, `${label}: the text is whole for readers while it is typed`); assert.deepEqual(mid.lines, LINES);
  assert.equal(mid.boxes, before.boxes, `${label}: nothing moves while typing`);
  if (shots) await page.screenshot({ path: join(shots, `steps-${label}-mid.png`) });
  await page.waitForFunction(() => document.querySelectorAll(".process-steps .is-typing").length > 0, null, { timeout: 2000 });
  await page.waitForTimeout(5200);
  const done = await read(page);
  assert.deepEqual(done.shown, [true, true, true, true], `${label}: all four are showing`);
  assert.deepEqual(done.nums, NUMS, `${label}: the numbers end on 01 to 04`);
  assert.equal(done.untyped, 0, `${label}: every word is typed`); assert.equal(done.carets, 0, `${label}: the caret is gone when the steps are done`);
  assert.deepEqual(done.titles, TITLES); assert.deepEqual(done.lines, LINES);
  assert.ok(Date.now() - started > 4500, `${label}: the four steps take their time`);
  assert.equal(done.boxes, before.boxes, `${label}: no step moved (no layout shift)`); assert.equal(done.height, before.height, `${label}: the page is the same height`);
  if (shots) await page.screenshot({ path: join(shots, `steps-${label}-done.png`) });
  // leave the screen: it resets. Come back: it plays again.
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500);
  const away = await read(page);
  assert.deepEqual(away.opacity, [0, 0, 0, 0], `${label}: it resets when it leaves the screen`); assert.deepEqual(away.nums, NUMS);
  assert.ok(away.untyped > 0, `${label}: the words wait again`);
  await toSteps(page); await page.waitForTimeout(6600);
  const again = await read(page);
  assert.deepEqual(again.shown, [true, true, true, true], `${label}: it plays again next time`); assert.equal(again.untyped, 0);
  await context.close();

  // 2. reduced motion: all four, standing still, from the start
  const calm = await browser.newContext({ viewport: { width, height }, hasTouch: isMobile, isMobile, reducedMotion: "reduce" });
  const still = await calm.newPage();
  await still.goto(`${base}/`, { waitUntil: "load" }); await still.waitForTimeout(600);
  const r1 = await read(still);
  assert.equal(r1.armed, false, `${label}: reduced motion never arms the reveal`); assert.deepEqual(r1.opacity, [1, 1, 1, 1]); assert.deepEqual(r1.nums, NUMS);
  assert.equal(r1.typedSpans, 0, `${label}: reduced motion shows the text at once, with no typing`); assert.deepEqual(r1.titles, TITLES); assert.deepEqual(r1.lines, LINES);
  assert.equal(r1.boxes, before.boxes, `${label}: same layout with and without motion`);
  await calm.close();

  // 3. no script: all four show as plain content
  const plain = await browser.newContext({ viewport: { width, height }, javaScriptEnabled: false });
  const off = await plain.newPage();
  await off.goto(`${base}/`, { waitUntil: "load" });
  assert.deepEqual(await off.locator(".process-steps article > span").allTextContents(), NUMS, `${label}: the steps are in the page without script`);
  await plain.close();
  console.log(`${label}: ok`);
}
await browser.close(); server.close();
console.log("PROCESS_STEPS_OK");
