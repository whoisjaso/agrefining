// "Six Steps From Silver To Cash" on the home page: the steps come in one by one only while the section is on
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

const read = (page) => page.evaluate(() => { const box = document.querySelector(".process-six"), y = scrollY;
  return { armed: box.classList.contains("is-armed"), shown: [...box.querySelectorAll("article")].map((a) => +getComputedStyle(a).opacity > 0.99 && a.classList.contains("is-in")), opacity: [...box.querySelectorAll("article")].map((a) => +(+getComputedStyle(a).opacity).toFixed(2)),
    nums: [...box.querySelectorAll("article > span")].map((s) => s.textContent), titles: [...box.querySelectorAll("article h3")].map((h) => h.textContent.trim()),
    boxes: [...box.querySelectorAll("article")].map((a) => [a.offsetLeft, a.offsetTop, a.offsetWidth, a.offsetHeight].join(",")).join(" ") + " @" + Math.round(box.getBoundingClientRect().top + y), height: document.documentElement.scrollHeight }; });
const NUMS = ["01", "02", "03", "04", "05", "06"];
const TITLES = ["Contact Us", "Schedule", "We Arrive", "We Weigh", "Get An Offer", "Get Paid"];
const toSteps = (page) => page.evaluate(() => { const r = document.querySelector(".process-six").getBoundingClientRect(); window.scrollTo(0, scrollY + r.top - innerHeight * 0.3); });

for (const [label, width, height, isMobile] of [["390x844", 390, 844, true], ["820x1180", 820, 1180, false], ["1440x900", 1440, 900, false]]) {
  // 1. motion allowed
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: isMobile, isMobile });
  const page = await context.newPage();
  await page.goto(`${base}/`, { waitUntil: "load" }); await page.waitForTimeout(600);
  const before = await read(page);
  assert.equal(before.armed, true, `${label}: the steps wait off screen`);
  assert.deepEqual(before.opacity, [0, 0, 0, 0, 0, 0], `${label}: nothing shows before the section is on screen`);
  assert.deepEqual(before.nums, NUMS); assert.deepEqual(before.titles, TITLES, `${label}: the copy is unchanged`);
  await toSteps(page);
  // one after another: partway through, the early steps are in and the late ones are not, and the numbers only ever count up
  await page.waitForFunction(() => document.querySelectorAll(".process-six article.is-in").length >= 2, null, { timeout: 4000 });
  const mid = await read(page);
  const firstOut = mid.shown.indexOf(false);
  assert.ok(firstOut === -1 || mid.shown.slice(firstOut).every((v) => !v), `${label}: the steps come in order (${mid.shown})`);
  if (shots) await page.screenshot({ path: join(shots, `steps-${label}-mid.png`) });
  await page.waitForTimeout(2600);
  const done = await read(page);
  assert.deepEqual(done.shown, [true, true, true, true, true, true], `${label}: all six are showing`);
  assert.deepEqual(done.nums, NUMS, `${label}: the numbers end on 01 to 06`);
  assert.equal(done.boxes, before.boxes, `${label}: no step moved (no layout shift)`); assert.equal(done.height, before.height, `${label}: the page is the same height`);
  if (shots) await page.screenshot({ path: join(shots, `steps-${label}-done.png`) });
  // leave the screen: it resets. Come back: it plays again.
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500);
  const away = await read(page);
  assert.deepEqual(away.opacity, [0, 0, 0, 0, 0, 0], `${label}: it resets when it leaves the screen`); assert.deepEqual(away.nums, NUMS);
  await toSteps(page); await page.waitForTimeout(3000);
  assert.deepEqual((await read(page)).shown, [true, true, true, true, true, true], `${label}: it plays again next time`);
  await context.close();

  // 2. reduced motion: all six, standing still, from the start
  const calm = await browser.newContext({ viewport: { width, height }, hasTouch: isMobile, isMobile, reducedMotion: "reduce" });
  const still = await calm.newPage();
  await still.goto(`${base}/`, { waitUntil: "load" }); await still.waitForTimeout(600);
  const r1 = await read(still);
  assert.equal(r1.armed, false, `${label}: reduced motion never arms the reveal`); assert.deepEqual(r1.opacity, [1, 1, 1, 1, 1, 1]); assert.deepEqual(r1.nums, NUMS);
  assert.equal(r1.boxes, before.boxes, `${label}: same layout with and without motion`);
  await calm.close();

  // 3. no script: all six show as plain content
  const plain = await browser.newContext({ viewport: { width, height }, javaScriptEnabled: false });
  const off = await plain.newPage();
  await off.goto(`${base}/`, { waitUntil: "load" });
  assert.deepEqual(await off.locator(".process-six article > span").allTextContents(), NUMS, `${label}: the steps are in the page without script`);
  await plain.close();
  console.log(`${label}: ok`);
}
await browser.close(); server.close();
console.log("PROCESS_STEPS_OK");
