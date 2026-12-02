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

  // Light Atelier: no loader, a solid ivory header from the first frame, light grounds all the way down.
  assert.equal(await page.locator("[data-home-loader]").count(), 0, "no loading screen in front of the page");
  assert.equal(await page.locator("[data-site-header]").getAttribute("data-nav-enhanced"), "true");

  const homepageColors = await page.evaluate(() => ({
    root: getComputedStyle(document.documentElement).backgroundColor,
    body: getComputedStyle(document.body).backgroundColor,
    header: getComputedStyle(document.querySelector("[data-site-header]")).backgroundColor,
    position: getComputedStyle(document.querySelector("[data-site-header]")).position
  }));
  assert.deepEqual(homepageColors, {
    root: "rgb(251, 248, 241)",
    body: "rgb(251, 248, 241)",
    header: "rgba(255, 253, 249, 0.97)",
    position: "sticky"
  });

  const sectionColors = await page.evaluate(() => Object.fromEntries([
    ["tiles", ".metal-select"],
    ["answer", ".answer-home"],
    ["refining", ".refining-section"],
    ["industries", ".industry-index"],
    ["service", ".service-area-section"],
    ["story", ".provenance-story"],
    ["faq", ".faq-section"],
    ["footer", ".footer"]
  ].map(([name, selector]) => [name, getComputedStyle(document.querySelector(selector)).backgroundColor])));
  assert.deepEqual(sectionColors, {
    tiles: "rgb(255, 253, 249)",
    answer: "rgb(251, 248, 241)",
    refining: "rgb(255, 253, 249)",
    industries: "rgb(255, 253, 249)",
    service: "rgb(237, 244, 251)",
    story: "rgb(255, 253, 249)",
    faq: "rgb(251, 248, 241)",
    footer: "rgb(243, 236, 225)"
  });

  // The first screen: prices under the header, then the headline, the gold button and the metals, no clipping.
  const fold = await page.evaluate(() => {
    const box = (selector) => { const r = document.querySelector(selector).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
    return { header: box("[data-site-header]"), spot: box(".spot-bar"), h1: box(".lux-hero h1"), button: box(".lux-hero .button-primary"), art: box(".lux-hero-art img"), prices: [...document.querySelectorAll(".spot-list li")].map((li) => { const r = li.getBoundingClientRect(); return { left: r.left, right: r.right }; }) };
  });
  assert.ok(fold.spot.top >= fold.header.bottom - 1 && fold.spot.top <= fold.header.bottom + 1, "the price bar sits right under the header");
  assert.ok(fold.h1.top > fold.spot.bottom, "the headline comes after the prices");
  assert.ok(fold.button.bottom <= 844, `the gold button is above the fold (bottom ${fold.button.bottom})`);
  assert.ok(fold.art.bottom <= 844, `the metals render is fully above the fold (bottom ${fold.art.bottom})`);
  assert.ok(fold.prices.every((p) => p.left >= 0 && p.right <= 390), "all four prices fit across a phone");

  // The logo stays in the solid bar and takes the visitor back to the top.
  assert.equal(await page.locator("[data-site-header] .brand").evaluate((brand) => getComputedStyle(brand).visibility), "visible");
  assert.equal(await page.locator("[data-site-header] .brand").getAttribute("href"), "#top");
  await page.evaluate(() => window.scrollTo({ top: 1200, behavior: "instant" }));
  await page.locator("[data-site-header] .brand").evaluate((brand) => brand.click());
  await page.waitForFunction(() => window.scrollY === 0);
  await page.evaluate(() => window.scrollTo(0, 120));
  await page.locator("[data-nav-toggle]").focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.body.classList.contains("nav-open"));
  const navState = await page.evaluate(() => {
    const panel = document.querySelector("[data-nav]");
    const scrim = document.querySelector("[data-nav-scrim]");
    const rect = panel.getBoundingClientRect();
    const scrimStyle = getComputedStyle(scrim);
    return {
      panel: { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left, width: rect.width },
      scrim: { background: scrimStyle.backgroundColor, backdropFilter: scrimStyle.backdropFilter, filter: scrimStyle.filter },
      mainInert: document.querySelector("main").inert,
      dockInert: document.querySelector(".mobile-actions").inert
    };
  });
  assert.deepEqual(
    [navState.panel.left, navState.panel.top, navState.panel.width, navState.panel.bottom],
    [0, 0, 390, 844],
    "the open menu must cover the whole screen"
  );
  assert.equal(await page.locator("[data-site-header] .brand").evaluate((brand) => getComputedStyle(brand).visibility), "hidden", "no logo inside the open menu");
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).overflow), "hidden", "the page must not scroll behind the menu");
  await page.waitForTimeout(1300);
  const menuTargets = await page.evaluate(() => [...document.querySelectorAll("[data-nav] > a, [data-nav] .materials-link, [data-nav-toggle]")].map((item) => {
    const rect = item.getBoundingClientRect();
    return { height: rect.height, opacity: Number(getComputedStyle(item.closest("[data-nav] > *") || item).opacity) };
  }));
  assert.ok(menuTargets.every((item) => item.height >= 44), "every menu item and the Close control must be at least 44px tall");
  assert.ok(menuTargets.every((item) => item.opacity === 1), "every menu item must finish its fade-in");
  assert.equal(navState.scrim.background, "rgba(0, 0, 0, 0)");
  assert.equal(navState.scrim.backdropFilter, "none");
  assert.equal(navState.scrim.filter, "none");
  assert.equal(navState.mainInert, true);
  assert.equal(navState.dockInert, true);

  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.body.classList.contains("nav-open"));
  assert.equal(await page.evaluate(() => document.activeElement === document.querySelector("[data-nav-toggle]")), true);

  // Hidden over the first screen, then it rises in once most of the hero has scrolled away.
  await page.evaluate(() => window.scrollTo({ top: 120, behavior: "instant" }));
  await page.waitForTimeout(200);
  assert.equal(await page.locator(".mobile-actions").getAttribute("data-visible"), "false");
  // The pill steps aside over links and headings, so find a stretch of the page where it is up.
  const scrollUntilDockVisible = async () => {
    for (let top = 1400; top < 9000; top += 90) {
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), top);
      await page.waitForTimeout(520);
      if (await page.locator(".mobile-actions").getAttribute("data-visible") === "true") return top;
    }
    throw new Error("the Get Paid pill never appeared while scrolling the page");
  };
  await scrollUntilDockVisible();
  await page.waitForTimeout(600);
  const coveredByPill = await page.evaluate(() => {
    const pill = document.querySelector(".get-paid-pill").getBoundingClientRect();
    return [...document.querySelectorAll("main a, main button, main h1, main h2, main h3, main h4, main summary")].filter((element) => {
      const rect = element.getBoundingClientRect();
      if (element.matches("a") && rect.height > 160) return false;
      return rect.width && rect.height && rect.left < pill.right && rect.right > pill.left && rect.top < pill.bottom && rect.bottom > pill.top;
    }).map((element) => element.textContent.trim().slice(0, 40));
  });
  assert.deepEqual(coveredByPill, [], "the visible pill must not cover a link or a heading");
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

  // Opening and closing the menu keeps the reader's place on the page (the Menu control sits in the sticky header).
  const readingAt = await page.evaluate(() => window.scrollY);
  await page.locator("[data-nav-toggle]").evaluate((button) => button.click());
  await page.waitForFunction(() => document.body.classList.contains("nav-open"));
  assert.deepEqual(await page.locator(".mobile-actions").evaluate((dock) => ({
    visible: dock.dataset.visible,
    ariaHidden: dock.getAttribute("aria-hidden"),
    inert: dock.inert
  })), { visible: "false", ariaHidden: "true", inert: true });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => window.scrollY), readingAt, "closing the menu must not move the page");
  await page.waitForFunction(() => document.querySelector(".mobile-actions")?.dataset.visible === "true");

  // A link in the pill's resting place sends it away.
  await page.evaluate(() => {
    const link = document.querySelector(".service-area-links a");
    const rect = link.getBoundingClientRect();
    window.scrollTo({ top: window.scrollY + rect.top - (window.innerHeight - 60), behavior: "instant" });
  });
  await page.waitForFunction(() => document.querySelector(".mobile-actions")?.dataset.visible === "false");

  // The action line inside a tall city card is protected too, though the card link around it is not.
  await page.goto(`${baseUrl}/service-areas/`, { waitUntil: "load" });
  await page.addStyleTag({ content: "[data-reveal]{opacity:1!important;transform:none!important}" });
  assert.equal(await page.locator(".city-artifact-action[data-card-cta]").count(), 7);
  for (const index of [0, 3, 6]) {
    await page.evaluate((cardIndex) => {
      const action = document.querySelectorAll("[data-card-cta]")[cardIndex];
      const rect = action.getBoundingClientRect();
      window.scrollTo({ top: window.scrollY + rect.top + rect.height / 2 - (window.innerHeight - 45), behavior: "instant" });
    }, index);
    await page.waitForTimeout(700);
    assert.equal(await page.locator(".mobile-actions").getAttribute("data-visible"), "false", "the pill must not sit on a card's View City Service line");
  }
  await page.goto(`${baseUrl}/`, { waitUntil: "load" });
  await page.waitForTimeout(1200);

  // Desktop gets the same pill.
  await page.setViewportSize({ width: 1440, height: 900 });
  await scrollUntilDockVisible();
  await page.setViewportSize({ width: 390, height: 844 });

  await page.locator(".footer").scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector(".mobile-actions")?.dataset.visible === "false");
  assert.equal(await page.locator(".mobile-actions").evaluate((dock) => dock.inert), true);

  await page.goto(`${baseUrl}/contact/`, { waitUntil: "load" });
  const internalCanvas = await page.evaluate(() => ({
    root: getComputedStyle(document.documentElement).backgroundColor,
    body: getComputedStyle(document.body).backgroundColor
  }));
  assert.deepEqual(internalCanvas, {
    root: "rgb(251, 248, 241)",
    body: "rgb(251, 248, 241)"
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
    const nav = document.querySelector("[data-nav]");
    return {
      loader: document.querySelectorAll("[data-home-loader]").length,
      navDisplay: getComputedStyle(nav).display,
      navHeight: nav.getBoundingClientRect().height,
      heroVisible: document.querySelector(".lux-hero h1").getBoundingClientRect().height > 0
    };
  });
  assert.equal(state.loader, 0);
  assert.notEqual(state.navDisplay, "none");
  assert.ok(state.navHeight > 200, "the no-JavaScript mobile navigation must remain exposed");
  assert.equal(state.heroVisible, true);
  await context.close();
}

async function verifyReducedMotion(browser, baseUrl) {
  const context = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 }
  });
  const page = await homepage(context, baseUrl);
  const state = await page.evaluate(() => ({
    headerOpacity: getComputedStyle(document.querySelector("[data-site-header]")).opacity,
    headerPosition: getComputedStyle(document.querySelector("[data-site-header]")).position,
    button: document.querySelector(".lux-hero .button-primary").getBoundingClientRect().bottom
  }));
  assert.equal(state.headerOpacity, "1");
  assert.equal(state.headerPosition, "sticky");
  assert.ok(state.button <= 844, "the gold button is above the fold with reduced motion too");
  await context.close();
}

// Desktop 1440x900: the header with the Houston address, the prices right under it, then the headline, the gold
// button and the metals render side by side, all inside the first screen.
async function verifyDesktopFirstScreen(browser, baseUrl) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await homepage(context, baseUrl);
  const fold = await page.evaluate(() => {
    const box = (selector) => { const r = document.querySelector(selector).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
    return { address: document.querySelector(".utility-address").textContent, header: box("[data-site-header]"), spot: box(".spot-bar"), h1: box(".lux-hero h1"), button: box(".lux-hero .button-primary"), art: box(".lux-hero-art img"), width: document.documentElement.scrollWidth };
  });
  assert.match(fold.address, /9125 Airport Blvd\., Suite B-1, Houston, TX 77061/);
  assert.ok(Math.abs(fold.spot.top - fold.header.bottom) <= 1, "the price bar sits right under the header");
  assert.ok(fold.art.left > fold.h1.right - 4, "the metals render sits beside the headline");
  for (const [name, b] of Object.entries({ h1: fold.h1, button: fold.button, art: fold.art })) assert.ok(b.top >= fold.spot.bottom && b.bottom <= 900, `${name} sits inside the first screen (${b.top}-${b.bottom})`);
  assert.equal(fold.width, 1440, "nothing runs off the side");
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
  await runScenario("desktop first screen", verifyDesktopFirstScreen);
  console.log("SITE_CHROME_BROWSER_OK");
} finally {
  await new Promise((resolveClose) => server.close(resolveClose));
}
