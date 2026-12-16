import assert from "node:assert/strict";
import { chmodSync, createReadStream, createWriteStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, relative, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createBrotliDecompress } from "node:zlib";
import chromium from "@sparticuz/chromium";
import { chromium as playwrightChromium } from "playwright-core";
import tar from "tar-fs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const chromiumRoot = "/tmp/agrefining-site-chrome-chromium-149";
const mimeTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".svg", "image/svg+xml; charset=utf-8"],
  [".webp", "image/webp"]
]);

function requestFile(requestUrl) {
  const pathname = decodeURIComponent(new URL(requestUrl, "http://127.0.0.1").pathname);
  const localPath = normalize(pathname).replace(/^[/\\]+/, "");
  let candidate = join(dist, localPath || "index.html");
  const local = relative(dist, candidate);
  if (local === ".." || local.startsWith(`..${sep}`) || local.includes(`${sep}..${sep}`)) return null;
  if (existsSync(candidate) && statSync(candidate).isDirectory()) candidate = join(candidate, "index.html");
  return existsSync(candidate) && statSync(candidate).isFile() ? candidate : null;
}

function staticServer() {
  return createServer((request, response) => {
    const file = requestFile(request.url ?? "/");
    if (!file) {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    response.writeHead(200, {
      "cache-control": "no-store",
      "content-type": mimeTypes.get(extname(file)) ?? "application/octet-stream"
    });
    createReadStream(file).pipe(response);
  });
}

async function extractTarBrotli(archive, output, marker) {
  if (existsSync(marker)) return;
  mkdirSync(output, { recursive: true });
  await pipeline(
    createReadStream(archive),
    createBrotliDecompress(),
    tar.extract(output, { chown: false })
  );
  writeFileSync(marker, "complete\n");
}

async function chromiumExecutable() {
  const binary = join(chromiumRoot, "chromium");
  const packageBin = join(root, "node_modules", "@sparticuz", "chromium", "bin");
  const fontConfigRoot = join(chromiumRoot, "fontconfig");
  const fontConfigFile = join(fontConfigRoot, "fonts.conf");
  mkdirSync(chromiumRoot, { recursive: true });
  if (!existsSync(binary) || statSync(binary).size < 10_000_000) {
    await pipeline(
      createReadStream(join(packageBin, "chromium.br")),
      createBrotliDecompress(),
      createWriteStream(binary, { mode: 0o700 })
    );
    chmodSync(binary, 0o700);
  }
  await extractTarBrotli(join(packageBin, "fonts.tar.br"), join(chromiumRoot, "fonts"), join(chromiumRoot, ".fonts-complete"));
  await extractTarBrotli(join(packageBin, "swiftshader.tar.br"), chromiumRoot, join(chromiumRoot, ".swiftshader-complete"));
  mkdirSync(fontConfigRoot, { recursive: true });
  writeFileSync(fontConfigFile, `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <dir>${join(chromiumRoot, "fonts", "fonts")}</dir>
  <cachedir>${join(chromiumRoot, "font-cache")}</cachedir>
</fontconfig>\n`);
  process.env.FONTCONFIG_PATH = fontConfigRoot;
  process.env.FONTCONFIG_FILE = fontConfigFile;
  process.env.LD_LIBRARY_PATH = [chromiumRoot, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":");
  return binary;
}

async function homepage(context, baseUrl) {
  const page = await context.newPage();
  await page.route(/\.(?:mp4|webm|webp|woff2)(?:\?.*)?$/, (route) => route.abort());
  await page.goto(`${baseUrl}/`, { waitUntil: "load" });
  return page;
}

async function verifyMobileChrome(browser, baseUrl) {
  const context = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 }
  });
  const page = await homepage(context, baseUrl);

  await page.waitForFunction(() => document.documentElement.dataset.loaderState === "ready");
  assert.equal(await page.locator("[data-home-loader]").getAttribute("aria-hidden"), "true");
  assert.equal(await page.locator("[data-site-header]").getAttribute("data-nav-enhanced"), "true");

  // State A: at the top of Home the bar is transparent with white ink and reserves no space.
  const stateA = await page.evaluate(() => {
    const bar = document.querySelector(".hdr-bar");
    const style = getComputedStyle(bar);
    const toggle = document.querySelector("[data-nav-toggle]").getBoundingClientRect();
    return {
      root: getComputedStyle(document.documentElement).backgroundColor,
      body: getComputedStyle(document.body).backgroundColor,
      position: getComputedStyle(document.querySelector("[data-site-header]")).position,
      background: style.backgroundColor,
      color: style.color,
      height: Math.round(bar.getBoundingClientRect().height - 1),
      heroTop: document.querySelector(".atelier-hero").getBoundingClientRect().top,
      toggle: [toggle.width >= 44, toggle.height >= 44],
      icons: [...document.querySelectorAll(".hdr-icon")].filter((icon) => getComputedStyle(icon).display !== "none").map((icon) => { const r = icon.getBoundingClientRect(); return [icon.getAttribute("aria-label"), r.width, r.height].join(":"); }),
      overflow: document.documentElement.scrollWidth - window.innerWidth
    };
  });
  assert.deepEqual(stateA, {
    root: "rgb(0, 0, 0)",
    body: "rgb(0, 0, 0)",
    position: "fixed",
    background: "rgba(250, 248, 242, 0)",
    color: "rgb(255, 255, 255)",
    height: 64,
    heroTop: 0,
    toggle: [true, true],
    icons: ["Call AG Refining:44:44", "Team Sign In:44:44"],
    overflow: 0
  }, "the header is transparent over the film at the top of Home");

  const sectionColors = await page.evaluate(() => Object.fromEntries([
    ["metals", ".home-metals"],
    ["steps", ".home-steps"],
    ["location", ".location-section"],
    ["faq", ".faq-section"]
  ].map(([name, selector]) => [name, getComputedStyle(document.querySelector(selector)).backgroundColor])));
  assert.deepEqual(sectionColors, {
    metals: "rgb(250, 248, 242)",
    steps: "rgb(16, 42, 67)",
    location: "rgb(241, 237, 228)",
    faq: "rgb(250, 248, 242)"
  });

  const heroHeight = await page.locator(".atelier-hero").evaluate((hero) => hero.getBoundingClientRect().height);
  assert.ok(heroHeight >= 844, `mobile hero must fill the 844px viewport, received ${heroHeight}px`);
  // The one button sits fully inside the first screen, and the film carries no arrow or pause control.
  const heroButton = await page.evaluate(() => { const r = document.querySelector(".atelier-hero .button").getBoundingClientRect(); return r.height >= 56 && r.top >= 0 && r.bottom <= window.innerHeight; });
  assert.equal(heroButton, true);
  assert.equal(await page.locator(".hero-scroll, .hero-pause").count(), 0);
  // The inline script has already pointed the first layer at the phone clip (this test blocks media, so playback is checked in the hero browser test).
  const film = await page.evaluate(() => { const v = document.querySelector('[data-video-layer="0"]'); return { mp4: v.querySelector('[data-video-format="mp4"]').getAttribute("src"), webm: v.querySelector('[data-video-format="webm"]').getAttribute("src") }; });
  assert.deepEqual(film, { mp4: "/videos/ag-refining-process-01-pile-mobile.mp4", webm: "/videos/ag-refining-process-01-pile-mobile.webm" });
  // Header icons go to real places.
  const iconLinks = await page.evaluate(() => [...document.querySelectorAll(".hdr-icon")].map((a) => a.getAttribute("href").slice(0, 34)));
  assert.equal(iconLinks[0], "tel:+12818982719");
  assert.match(iconLinks[1], /^(https:\/\/www\.google\.com\/maps\/dir\/|https:\/\/maps\.apple\.com|geo:)/);
  assert.equal(iconLinks[2], "/owner");

  // Mid-ramp: within the last 160px of the film the bar is part way to solid.
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), heroHeight - 56 - 120);
  await page.waitForFunction(() => {
    const p = Number(document.querySelector("[data-site-header]").style.getPropertyValue("--hdr-progress"));
    return p > 0.1 && p < 0.9;
  });
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("home-header-solid")), false);

  // State B: once the film has scrolled away the bar is solid paper with navy ink and a hairline.
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), heroHeight + 80);
  await page.waitForFunction(() => document.documentElement.classList.contains("home-header-solid"));
  await page.waitForTimeout(350);
  const stateB = await page.evaluate(() => {
    const bar = document.querySelector(".hdr-bar");
    const style = getComputedStyle(bar);
    return { background: style.backgroundColor, color: style.color, border: style.borderBottomColor, shadow: style.boxShadow, blur: style.backdropFilter, height: Math.round(bar.getBoundingClientRect().height - 1), brand: getComputedStyle(document.querySelector("[data-site-header] .brand")).visibility };
  });
  assert.deepEqual(stateB, { background: "rgb(250, 248, 242)", color: "rgb(16, 42, 67)", border: "rgba(16, 42, 67, 0.14)", shadow: "none", blur: "none", height: 56, brand: "visible" });
  assert.equal(await page.locator("[data-site-header] .brand").getAttribute("href"), "#top");
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForFunction(() => !document.documentElement.classList.contains("home-header-solid"));

  // The menu: full screen on a phone, focus trapped, Escape closes and focus returns to Menu.
  await page.locator("[data-nav-toggle]").focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.body.classList.contains("nav-open"));
  await page.waitForTimeout(400);
  const navState = await page.evaluate(() => {
    const panel = document.querySelector("[data-nav]");
    const rect = panel.getBoundingClientRect();
    const style = getComputedStyle(panel);
    return {
      panel: [rect.left, rect.top, rect.width, rect.bottom],
      background: style.backgroundColor,
      opacity: style.opacity,
      focusInside: panel.contains(document.activeElement),
      rows: [...panel.querySelectorAll(".menu-row")].map((row) => `${row.textContent.trim()}:${Math.round(row.getBoundingClientRect().height)}`),
      close: (() => { const r = panel.querySelector("[data-nav-close]").getBoundingClientRect(); return [r.width, r.height]; })(),
      mainInert: document.querySelector("main").inert,
      barInert: document.querySelector(".hdr-bar").inert,
      dockInert: document.querySelector(".mobile-actions").inert,
      bodyOverflow: getComputedStyle(document.body).overflow
    };
  });
  assert.deepEqual(navState, {
    panel: [0, 0, 390, 844],
    background: "rgb(255, 255, 255)",
    opacity: "1",
    focusInside: true,
    rows: ["Get Paid:64", "What We Buy:64", "How It Works:64", "Service Areas:64", "Industries:64", "Our Story:64", "Questions:64", "BLOGS:64"],
    close: [48, 48],
    mainInert: true,
    barInert: true,
    dockInert: true,
    bodyOverflow: "hidden"
  });
  // Tab never leaves the panel.
  for (let step = 0; step < 16; step += 1) {
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.querySelector("[data-nav]").contains(document.activeElement)), true, "focus stays inside the open menu");
  }
  await page.keyboard.press("Shift+Tab");
  assert.equal(await page.evaluate(() => document.querySelector("[data-nav]").contains(document.activeElement)), true);
  // What We Buy expands the materials list in place.
  await page.locator("[data-materials-disclosure-toggle]").click();
  await page.locator("[data-materials-panel]").waitFor({ state: "visible" });      // it slides open
  assert.ok(await page.locator("[data-materials-panel] a").count() >= 15);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.body.classList.contains("nav-open"));
  assert.equal(await page.evaluate(() => document.activeElement === document.querySelector("[data-nav-toggle]")), true);
  await page.waitForFunction(() => document.querySelector("[data-nav]").hidden === true);

  // Hidden over the first screen, then it rises in once most of the hero has scrolled away.
  await page.evaluate(() => window.scrollTo({ top: 120, behavior: "instant" }));
  await page.waitForTimeout(200);
  assert.equal(await page.locator(".mobile-actions").getAttribute("data-visible"), "false");
  // Past the hero the pill is up and stays up down the page. On phones it steps aside only while
  // the visit card or the metal cards pass through the strip the pill and its veil occupy.
  for (const top of [1400, 1800, 2300, 2700, 3200]) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), top);
    await page.waitForTimeout(250);
    const closeTop = await page.evaluate(() => document.querySelector("main > .conversion-band:last-child").getBoundingClientRect().top);
    if (closeTop < 900) break;
    const busy = await page.evaluate(() => window.innerWidth <= 767 && [...document.querySelectorAll(".map-band-card, .metal-trio")].some((zone) => {
      const box = zone.getBoundingClientRect();
      const start = (zone.querySelector(".metal-copy") || zone).getBoundingClientRect().top;
      return start < window.innerHeight && box.bottom > window.innerHeight - 156;
    }));
    assert.equal(await page.locator(".mobile-actions").getAttribute("data-visible"), busy ? "false" : "true", `the pill ${busy ? "steps aside" : "follows"} at ${top}px`);
  }
  await page.evaluate(() => window.scrollTo({ top: 1400, behavior: "instant" }));
  await page.waitForTimeout(1000);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("pill-up")), true);
  const visibleDock = await page.evaluate(() => {
    const dock = document.querySelector(".mobile-actions");
    const pill = dock.querySelector(".get-paid-pill").getBoundingClientRect();
    return {
      inert: dock.inert,
      linkCount: dock.querySelectorAll("a").length,
      label: dock.querySelector("a")?.textContent.trim(),
      centered: Math.abs(pill.left + pill.width / 2 - window.innerWidth / 2) <= 1
    };
  });
  assert.deepEqual(visibleDock, { inert: false, linkCount: 1, label: "Get Paid", centered: true });

  await page.locator("[data-nav-toggle]").click();
  await page.waitForFunction(() => document.body.classList.contains("nav-open"));
  assert.deepEqual(await page.locator(".mobile-actions").evaluate((dock) => ({
    visible: dock.dataset.visible,
    ariaHidden: dock.getAttribute("aria-hidden"),
    inert: dock.inert
  })), { visible: "false", ariaHidden: "true", inert: true });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelector(".mobile-actions")?.dataset.visible === "true");

  // The trip from the hero: the pill starts where the hero button is and lands at the bottom center.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForFunction(() => document.querySelector(".mobile-actions")?.dataset.visible === "false");
  const flightStart = await page.evaluate(async () => {
    const reveal = Math.max(320, Math.round(document.querySelector("main > section").offsetHeight * 0.6));
    window.scrollTo({ top: reveal + 10, behavior: "instant" });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const dock = document.querySelector(".mobile-actions");
    const hero = document.querySelector(".atelier-hero .hero-actions .button").getBoundingClientRect();
    const pill = dock.querySelector(".get-paid-pill").getBoundingClientRect();
    return { fromHero: dock.classList.contains("from-hero"), gap: Math.abs(hero.top + hero.height / 2 - (pill.top + pill.height / 2)), running: dock.querySelector(".get-paid-pill").getAnimations().length };
  });
  assert.equal(flightStart.fromHero, true, "the pill leaves from the hero button");
  assert.ok(flightStart.gap < 220, `the pill starts near the hero button (gap ${flightStart.gap})`);
  assert.ok(flightStart.running >= 1);
  await page.waitForFunction(() => !document.querySelector(".mobile-actions").classList.contains("from-hero"));
  const landed = await page.evaluate(() => { const r = document.querySelector(".get-paid-pill").getBoundingClientRect(); return { centered: Math.abs(r.left + r.width / 2 - innerWidth / 2) <= 1, low: innerHeight - r.bottom < 40 }; });
  assert.deepEqual(landed, { centered: true, low: true });
  await page.waitForTimeout(600);

  // Desktop: the same pill, a left menu panel over a dimmed page, and the compact Get Paid button in State B only.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForFunction(() => !document.documentElement.classList.contains("home-header-solid"));
  const desktopA = await page.evaluate(() => ({ height: Math.round(document.querySelector(".hdr-bar").getBoundingClientRect().height - 1), cta: getComputedStyle(document.querySelector(".hdr-cta")).visibility, directions: getComputedStyle(document.querySelector(".hdr-icon-directions")).display }));
  assert.deepEqual(desktopA, { height: 88, cta: "hidden", directions: "grid" });
  await page.evaluate(() => window.scrollTo({ top: 1500, behavior: "instant" }));
  await page.waitForFunction(() => document.documentElement.classList.contains("home-header-solid"));
  await page.waitForTimeout(350);
  // One Get Paid at a time: the pill follows on desktop too, and the header's compact button rests while it is up.
  assert.equal(await page.locator(".mobile-actions").getAttribute("data-visible"), "true");
  const desktopB = await page.evaluate(() => ({ height: Math.round(document.querySelector(".hdr-bar").getBoundingClientRect().height - 1), cta: getComputedStyle(document.querySelector(".hdr-cta")).visibility, filled: getComputedStyle(document.querySelector(".hdr-cta")).backgroundColor }));
  assert.deepEqual(desktopB, { height: 64, cta: "hidden", filled: "rgb(16, 42, 67)" });
  await page.locator("[data-nav-toggle]").click();
  await page.waitForFunction(() => document.body.classList.contains("nav-open"));
  await page.waitForTimeout(400);
  const desktopMenu = await page.evaluate(() => { const r = document.querySelector("[data-nav]").getBoundingClientRect(); return { left: r.left, width: r.width, scrim: getComputedStyle(document.querySelector("[data-nav-scrim]")).backgroundColor }; });
  assert.deepEqual(desktopMenu, { left: 0, width: 520, scrim: "rgba(8, 12, 18, 0.5)" });
  await page.locator("[data-nav-scrim]").click({ position: { x: 1200, y: 450 } });
  await page.waitForFunction(() => !document.body.classList.contains("nav-open"));
  await page.setViewportSize({ width: 390, height: 844 });

  // No sideways scroll at 375, on Home or on an inner page, and the Account page loads.
  await page.setViewportSize({ width: 375, height: 667 });
  for (const route of ["/", "/gold-buyer-houston/", "/account/"]) {
    const response = await page.goto(`${baseUrl}${route}`, { waitUntil: "load" });
    assert.equal(response.status(), 200, `${route} returns 200`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, `${route}: no horizontal overflow at 375`);
  }
  assert.equal(await page.locator("h1").textContent(), "Welcome.");
  assert.deepEqual(await page.locator(".choice-card").evaluateAll((cards) => cards.map((card) => card.getAttribute("href"))), ["/sell?intent=pickup", "tel:+12818982719"]);
  assert.equal(await page.locator(".account-team a.button").getAttribute("href"), "/owner");
  assert.equal(await page.locator("[data-spot-bar]").count(), 0, "the Account page has no price strip");
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".spot-bar, .account-section")).backgroundColor), "rgb(16, 42, 67)");
  // Inner pages are State B from the top, with their content starting below the bar.
  await page.goto(`${baseUrl}/gold-buyer-houston/`, { waitUntil: "load" });
  const inner = await page.evaluate(() => ({ background: getComputedStyle(document.querySelector(".hdr-bar")).backgroundColor, color: getComputedStyle(document.querySelector(".hdr-bar")).color, next: Math.round(document.querySelector("[data-site-header]").nextElementSibling.getBoundingClientRect().top) }));
  assert.deepEqual(inner, { background: "rgb(250, 248, 242)", color: "rgb(16, 42, 67)", next: 56 });
  // On a 375x667 phone the hero button is still fully on the first screen.
  await page.goto(`${baseUrl}/`, { waitUntil: "load" });
  await page.waitForTimeout(1200);
  const smallHero = await page.evaluate(() => { const r = document.querySelector(".atelier-hero .button").getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; });
  assert.equal(smallHero, true, "the hero button is fully visible at 375x667");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/`, { waitUntil: "load" });
  await page.waitForTimeout(1200);

  await page.locator(".footer").scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector(".mobile-actions")?.dataset.visible === "false");
  assert.equal(await page.locator(".mobile-actions").evaluate((dock) => dock.inert), true);

  await page.goto(`${baseUrl}/contact/`, { waitUntil: "load" });
  const internalCanvas = await page.evaluate(() => ({
    root: getComputedStyle(document.documentElement).backgroundColor,
    body: getComputedStyle(document.body).backgroundColor
  }));
  assert.deepEqual(internalCanvas, {
    root: "rgb(241, 237, 228)",
    body: "rgb(241, 237, 228)"
  });

  // The sell portal: no site chrome, locked to the screen, strict phone field.
  await page.evaluate(() => { try { window.localStorage.clear(); } catch { /* storage may be blocked */ } });
  await page.goto(`${baseUrl}/sell/?intent=pickup`, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.classList.contains("portal-locked"));
  const portal = await page.evaluate(() => ({
    chrome: Boolean(document.querySelector("header, footer, [data-site-header], .mobile-actions, .brand")),
    overflow: getComputedStyle(document.body).overflow,
    scrollable: document.documentElement.scrollHeight - window.innerHeight,
    height: Math.round(document.querySelector(".portal").getBoundingClientRect().height),
    visible: [...document.querySelectorAll("[data-flow-step]")].filter((step) => !step.hidden).map((step) => step.dataset.flowStep)
  }));
  assert.deepEqual(portal, { chrome: false, overflow: "hidden", scrollable: 0, height: 844, visible: ["name"] });
  await page.evaluate(() => window.scrollTo(0, 400));
  assert.equal(await page.evaluate(() => window.scrollY), 0, "the portal page must not scroll");
  await page.fill("#first_name", "Test");
  await page.press("#first_name", "Enter");
  assert.equal(await page.evaluate(() => document.activeElement.id), "last_name", "Enter moves from first to last name");
  await page.fill("#last_name", "Person");
  await page.press("#last_name", "Enter");
  await page.waitForFunction(() => !document.querySelector("[data-flow-step='phone']").hidden);
  assert.equal(await page.locator("[data-flow-next]").isDisabled(), true, "Next stays off until the phone is complete");
  await page.locator("#phone").pressSequentially("+1 (281) 55x5-01");
  assert.equal(await page.inputValue("#phone"), "(281) 555-01", "letters are blocked and +1 is stripped");
  assert.equal(await page.locator("[data-flow-next]").isDisabled(), true);
  await page.locator("#phone").pressSequentially("449999");
  assert.equal(await page.inputValue("#phone"), "(281) 555-0144", "the number stops at ten digits");
  assert.equal(await page.locator("[data-flow-next]").isDisabled(), false);

  // The answers pick the path. Lead posts are stopped here: this is a layout test.
  await page.route("**/api/leads", (route) => route.abort());
  const shown = () => page.evaluate(() => new Promise((resolve) => setTimeout(() => resolve([...document.querySelectorAll("[data-flow-step]")].filter((step) => !step.hidden).map((step) => step.dataset.flowStep).join()), 1100)));
  const pick = async (id) => { await page.locator(`label[for='${id}']`).click(); return shown(); };
  await page.locator("[data-flow-next]").click();
  assert.equal(await shown(), "material");
  // A person with a few pieces: no business question, no how-to-sell question, straight to the end.
  assert.equal(await pick("material-silver"), "quantity");
  assert.equal(await pick("quantity-1"), "email", "a few pieces come to the shop, so nothing more is asked");
  assert.equal(await page.evaluate(() => document.querySelector("input[name='location']:checked")?.value), "Bring it to the shop");
  // Back returns to the last screen that was asked, and a box or bag is asked how to sell.
  await page.locator("[data-flow-back]").click();
  assert.equal(await shown(), "quantity");
  assert.equal(await pick("quantity-2"), "location");
  await page.locator("[data-flow-back]").click();
  assert.equal(await shown(), "quantity");
  // Business volume: the business name, then how to sell.
  assert.equal(await pick("quantity-3"), "business");
  await page.fill("#business", "Sample Dental Lab");
  await page.locator("[data-flow-next]").click();
  assert.equal(await shown(), "location");
  // Dental material is a business: the amount is not asked.
  await page.locator("[data-flow-back]").click();
  await page.locator("[data-flow-back]").click();
  await page.locator("[data-flow-back]").click();
  assert.equal(await shown(), "material");
  assert.equal(await pick("material-dental"), "business", "dental material skips the amount");
  assert.equal(await page.evaluate(() => document.querySelector("input[name='quantity']:checked")?.value), "Business volume");
  assert.equal(await page.inputValue("#business"), "Sample Dental Lab");
  // The name is optional: Next goes on with it blank.
  await page.fill("#business", "");
  await page.locator("[data-flow-next]").click();
  assert.equal(await shown(), "location");
  assert.equal(await pick("location-2"), "email");
  await page.evaluate(() => { try { window.localStorage.clear(); } catch { /* storage may be blocked */ } });
  await context.close();
}

async function verifyNoJsFallback(browser, baseUrl) {
  const context = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 }
  });
  const page = await homepage(context, baseUrl);
  const state = await page.evaluate(() => {
    const loader = document.querySelector("[data-home-loader]");
    const bar = document.querySelector(".hdr-bar");
    return {
      loaderDisplay: getComputedStyle(loader).display,
      loaderState: document.documentElement.dataset.loaderState ?? null,
      barBackground: getComputedStyle(bar).backgroundColor,
      barColor: getComputedStyle(bar).color,
      footerLinks: document.querySelectorAll(".footer a").length
    };
  });
  assert.equal(state.loaderDisplay, "none");
  assert.equal(state.loaderState, null);
  // Without script the header is State B, and every destination is still in the footer.
  assert.equal(state.barBackground, "rgb(250, 248, 242)");
  assert.equal(state.barColor, "rgb(16, 42, 67)");
  assert.ok(state.footerLinks >= 12);
  await context.close();
}

async function verifyReducedMotion(browser, baseUrl) {
  const context = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 }
  });
  const page = await homepage(context, baseUrl);
  await page.waitForFunction(() => document.documentElement.dataset.loaderState === "ready");
  const state = await page.evaluate(() => ({
    loader: getComputedStyle(document.querySelector("[data-home-loader]")).display,
    headerOpacity: getComputedStyle(document.querySelector("[data-site-header]")).opacity,
    headerPosition: getComputedStyle(document.querySelector("[data-site-header]")).position,
    hero: (() => {
      const rect = document.querySelector(".atelier-hero").getBoundingClientRect();
      return { top: rect.top, height: rect.height };
    })()
  }));
  assert.equal(state.loader, "none");
  assert.equal(state.headerOpacity, "1");
  assert.equal(state.headerPosition, "fixed");
  // Reduced motion: no ramp, State B from the top.
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".hdr-bar")).backgroundColor), "rgb(250, 248, 242)");
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("hdr-live")), false);
  assert.equal(state.hero.top, 0);
  assert.ok(state.hero.height >= 844, `reduced-motion hero must fill the 844px viewport, received ${state.hero.height}px`);
  await context.close();
}

async function verifyLoaderFailOpen(browser, baseUrl) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.route(/\.(?:mp4|webm|webp|woff2)(?:\?.*)?$/, (route) => route.abort());
  let releaseLoader;
  const loaderGate = new Promise((resolveGate) => { releaseLoader = resolveGate; });
  await page.route("**/home-loader.js*", async (route) => {
    await loaderGate;
    await route.continue();
  });
  const startedAt = performance.now();
  const navigation = page.goto(`${baseUrl}/`, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.loaderState === "loading");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.loaderState), "loading");
  await page.waitForFunction(() => document.documentElement.dataset.loaderState === "ready", null, { timeout: 1600 });
  const elapsed = performance.now() - startedAt;
  assert.ok(elapsed >= 1050, `loader fail-open fired too early at ${elapsed.toFixed(0)}ms`);
  assert.ok(elapsed < 1600, `loader fail-open exceeded its recovery window at ${elapsed.toFixed(0)}ms`);
  await page.evaluate(() => {
    window.__loaderStates = [document.documentElement.dataset.loaderState ?? null];
    new MutationObserver(() => {
      window.__loaderStates.push(document.documentElement.dataset.loaderState ?? null);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-loader-state"] });
  });
  releaseLoader();
  await navigation;
  await page.evaluate(() => new Promise((resolveFrame) => requestAnimationFrame(() => requestAnimationFrame(resolveFrame))));
  const states = await page.evaluate(() => window.__loaderStates);
  assert.equal(states.slice(1).includes("loading"), false, `a delayed module reopened the loader: ${JSON.stringify(states)}`);
  await context.close();
}

async function verifyLoaderAssaySequence(browser, baseUrl) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.route(/\.(?:mp4|webm|webp|woff2)(?:\?.*)?$/, (route) => route.abort());
  await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
  const assay = page.locator("[data-loader-assay]");
  await assay.waitFor({ state: "visible" });
  assert.deepEqual(await assay.evaluate((element) => ({
    text: element.textContent.replace(/\s+/g, " ").trim(),
    symbol: element.querySelector("[data-loader-symbol]")?.textContent,
    atomicNumber: element.querySelector("[data-loader-atomic-number]")?.textContent,
    purity: element.querySelector("[data-loader-purity]")?.textContent
  })), { text: "Ag 47 99.9", symbol: "Ag", atomicNumber: "47", purity: "99.9" });
  await context.close();
}

const server = staticServer();
await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
const address = server.address();
const baseUrl = `http://127.0.0.1:${address.port}`;
const executablePath = await chromiumExecutable();

async function runScenario(name, verify) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const browser = await playwrightChromium.launch({
      args: [...chromium.args, "--autoplay-policy=no-user-gesture-required"],
      executablePath,
      headless: true
    });
    try {
      await verify(browser, baseUrl);
      return;
    } catch (error) {
      const retryable = /Target page, context or browser has been closed/.test(String(error?.message ?? error));
      if (!retryable || attempt === 3) throw error;
      console.warn(`[site-chrome] retrying ${name} after browser-process closure`);
    } finally {
      await browser.close().catch(() => {});
    }
  }
}

try {
  await runScenario("mobile chrome", verifyMobileChrome);
  await runScenario("no-JavaScript fallback", verifyNoJsFallback);
  await runScenario("reduced motion", verifyReducedMotion);
  await runScenario("loader assay sequence", verifyLoaderAssaySequence);
  await runScenario("loader fail-open", verifyLoaderFailOpen);
  console.log("SITE_CHROME_BROWSER_OK");
} finally {
  await new Promise((resolveClose) => server.close(resolveClose));
}
