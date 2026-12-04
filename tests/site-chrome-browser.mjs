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

  const homepageColors = await page.evaluate(() => ({
    root: getComputedStyle(document.documentElement).backgroundColor,
    body: getComputedStyle(document.body).backgroundColor,
    header: getComputedStyle(document.querySelector("[data-site-header]")).backgroundColor
  }));
  assert.deepEqual(homepageColors, {
    root: "rgb(247, 243, 234)",
    body: "rgb(247, 243, 234)",
    header: "rgba(0, 0, 0, 0)"
  });
  // Dec 4: on phones the film takes the whole first screen. The header rides over it, clear, and turns
  // solid as soon as the page scrolls.
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.waitForFunction(() => getComputedStyle(document.querySelector("[data-site-header]")).backgroundColor === "rgb(255, 253, 249)");
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForFunction(() => window.scrollY === 0 && document.querySelector("[data-site-header]").dataset.stuck === "false");

  const sectionColors = await page.evaluate(() => Object.fromEntries([
    ["intake", ".hero-intake-section"],
    ["answer", ".answer-home"],
    ["materials", ".material-editorial"],
    ["process", ".assay-process"],
    ["industries", ".industry-index"],
    ["service", ".service-area-section"],
    ["story", ".provenance-story"],
    ["location", ".location-section"],
    ["faq", ".faq-section"]
  ].map(([name, selector]) => [name, getComputedStyle(document.querySelector(selector)).backgroundColor])));
  assert.deepEqual(sectionColors, {
    intake: "rgb(247, 243, 234)",
    answer: "rgb(247, 243, 234)",
    materials: "rgb(251, 248, 241)",
    process: "rgb(244, 235, 214)",
    industries: "rgb(251, 248, 241)",
    service: "rgb(242, 246, 249)",
    story: "rgb(251, 248, 241)",
    location: "rgb(247, 243, 234)",
    faq: "rgb(251, 248, 241)"
  });

  // Phone polish (Dec 2): the hero fills the rest of the first screen under the header and prices, and the
  // whole headline and the gold button sit inside it, above the fold.
  const heroFold = await page.evaluate(() => {
    const box = (s) => document.querySelector(s).getBoundingClientRect();
    return { hero: box(".atelier-hero"), h1: box(".atelier-hero h1"), button: box(".atelier-hero .button-primary"), spot: box(".spot-bar") };
  });
  const heroHeight = heroFold.hero.height;
  assert.ok(Math.abs(heroFold.hero.bottom - 844) <= 4, `mobile hero must end at the bottom of the first screen, ends at ${heroFold.hero.bottom}px`);
  assert.ok(heroFold.h1.top >= heroFold.hero.top && heroFold.button.bottom <= 844, "the whole headline and the gold button fit the first screen");

  // The light chrome shows from the first viewport: a warm-white header with the logo and MENU,
  // the live spot ledger beneath it, and the film hero sitting below both (not under a hidden floater).
  const firstScreenChrome = await page.evaluate(() => {
    const header = document.querySelector("[data-site-header]");
    const spot = document.querySelector(".spot-bar");
    const brand = document.querySelector("[data-site-header] .brand");
    const hero = document.querySelector(".atelier-hero");
    return {
      headerBottom: header.getBoundingClientRect().bottom,
      brandVisible: getComputedStyle(brand).visibility,
      spotTop: Math.round(spot.getBoundingClientRect().top),
      heroTop: Math.round(hero.getBoundingClientRect().top)
    };
  });
  assert.ok(firstScreenChrome.headerBottom > 0 && firstScreenChrome.headerBottom < 844, "the header sits at the top of the first screen");
  assert.equal(firstScreenChrome.brandVisible, "visible", "the logo shows from the first viewport, not hidden over the film");
  // Calm phone layout (Dec 3): the first screen is the header and the hero. The prices are a list in the
  // page right after the hero, and the only thing fixed to the bottom edge is the Get Paid bar.
  const phonePrices = await page.evaluate(() => {
    const visible = (el) => getComputedStyle(el).display !== "none";
    const inline = document.querySelector(".spot-inline");
    const rows = [...inline.querySelectorAll("li")].map((li) => li.getBoundingClientRect());
    return {
      headerBar: visible(document.querySelector(".spot-bar")),
      inline: visible(inline),
      inlinePosition: getComputedStyle(inline).position,
      inlineTop: inline.getBoundingClientRect().top,
      rows: rows.length,
      rowHeights: rows.map((r) => r.height),
      fits: rows.every((r) => r.left >= 0 && r.right <= 390),
      afterHero: document.querySelector(".atelier-hero").nextElementSibling === inline
    };
  });
  assert.equal(phonePrices.headerBar, false, "no price bar under the header on phones");
  assert.equal(phonePrices.inline, true);
  assert.equal(phonePrices.inlinePosition, "static", "the phone prices sit in the page, never fixed to an edge");
  assert.ok(phonePrices.afterHero && phonePrices.inlineTop >= 843, "the prices follow the hero, below the first screen");
  assert.ok(phonePrices.rows === 4 && phonePrices.fits && phonePrices.rowHeights.every((h) => h >= 48), "four roomy price rows that fit the phone");
  await page.evaluate(() => window.scrollTo(0, 1600));
  await page.waitForFunction(() => document.querySelector(".get-paid-dock").dataset.visible === "true");
  await page.waitForTimeout(600);
  const bottomEdge = await page.evaluate(() => {
    const dock = document.querySelector(".get-paid-dock").getBoundingClientRect();
    const pill = document.querySelector(".get-paid-pill").getBoundingClientRect();
    const fixedAtBottom = [...document.querySelectorAll("body *")].filter((el) => {
      const style = getComputedStyle(el);
      if (style.position !== "fixed" || style.visibility === "hidden" || style.display === "none") return false;
      const rect = el.getBoundingClientRect();
      return rect.height > 0 && rect.width > 0 && rect.bottom > innerHeight - 4 && rect.top > innerHeight / 2;
    }).map((el) => el.className);
    return { dock: { top: dock.top, bottom: dock.bottom, left: dock.left, right: dock.right }, pillHeight: pill.height, pillWidth: pill.width, ground: getComputedStyle(document.querySelector(".get-paid-dock")).backgroundColor, fixedAtBottom };
  });
  assert.deepEqual(bottomEdge.fixedAtBottom, ["mobile-actions get-paid-dock"], "exactly one bar is fixed to the bottom edge");
  assert.ok(bottomEdge.dock.left === 0 && bottomEdge.dock.right === 390 && Math.abs(bottomEdge.dock.bottom - 844) <= 1, "the Get Paid bar spans the bottom edge");
  assert.match(bottomEdge.ground, /^rgba\(247, 243, 234, 0\.9/, "the bar has its own solid ground, so the pill never sits on words");
  assert.ok(bottomEdge.pillHeight >= 56 && bottomEdge.pillWidth >= 300, `the pill is a 56px full-width target (${bottomEdge.pillWidth}x${bottomEdge.pillHeight})`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForFunction(() => document.querySelector(".get-paid-dock").dataset.visible === "false");
  assert.ok(Math.abs(firstScreenChrome.heroTop) <= 1, `the film starts at the very top of the phone screen (top ${firstScreenChrome.heroTop})`);

  await page.locator("[data-nav-toggle]").waitFor({ state: "visible" });
  const menuTap = await page.locator("[data-nav-toggle]").evaluate((toggle) => {
    const rect = toggle.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  });
  assert.ok(menuTap.width >= 44 && menuTap.height >= 44, "the MENU tap target must stay at least 44px");

  // The homepage brand links back to the top of the page; clicking it carries the reader upward.
  // (The actual glide is the browser's native #top anchor scroll, which can stall under heavy load,
  // so the assertion checks the contract and that the click moves the page up, not exact timing.)
  await page.evaluate((y) => window.scrollTo(0, y), heroHeight + 80);
  assert.equal(await page.locator("[data-site-header] .brand").getAttribute("href"), "#top");
  await page.locator("[data-site-header] .brand").click();
  await page.waitForFunction((start) => window.scrollY < start, heroHeight + 80, { timeout: 12000 }).catch(() => {});
  assert.ok(await page.evaluate(() => window.scrollY) < heroHeight + 80, "the homepage brand carries the reader back toward the top");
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
  const dockTop = await scrollUntilDockVisible();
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

  await page.locator("[data-nav-toggle]").click();
  await page.waitForFunction(() => document.body.classList.contains("nav-open"));
  assert.deepEqual(await page.locator(".mobile-actions").evaluate((dock) => ({
    visible: dock.dataset.visible,
    ariaHidden: dock.getAttribute("aria-hidden"),
    inert: dock.inert
  })), { visible: "false", ariaHidden: "true", inert: true });
  await page.keyboard.press("Escape");
  // Opening the native menu on a deep-scrolled mobile page nudges the scroll position (a platform
  // quirk that also happens on inner pages), so re-settle at the dock-visible spot before asserting
  // the pill returns once the menu is closed.
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), dockTop);
  await page.waitForFunction(() => document.querySelector(".mobile-actions")?.dataset.visible === "true");

  // Calm phone layout (Dec 3): on phones the pill sits in a solid bar, so a link scrolling under it is
  // simply hidden by the bar, and the bar stays put.
  await page.evaluate(() => {
    const link = document.querySelector(".service-area-links a");
    const rect = link.getBoundingClientRect();
    window.scrollTo({ top: window.scrollY + rect.top - (window.innerHeight - 40), behavior: "instant" });
  });
  await page.waitForTimeout(700);
  assert.equal(await page.locator(".mobile-actions").getAttribute("data-visible"), "true", "the phone bar keeps its place over a link");

  // Wider screens keep the floating pill, and there a link in its resting place sends it away.
  await page.setViewportSize({ width: 800, height: 900 });
  await page.evaluate(() => window.scrollTo({ top: 2400, behavior: "instant" }));
  await page.waitForTimeout(900);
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
  await page.setViewportSize({ width: 390, height: 844 });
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
    root: "rgb(247, 243, 234)",
    body: "rgb(247, 243, 234)"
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
    const loader = document.querySelector("[data-home-loader]");
    const nav = document.querySelector("[data-nav]");
    return {
      loaderDisplay: getComputedStyle(loader).display,
      loaderState: document.documentElement.dataset.loaderState ?? null,
      navDisplay: getComputedStyle(nav).display,
      navHeight: nav.getBoundingClientRect().height
    };
  });
  assert.equal(state.loaderDisplay, "none");
  assert.equal(state.loaderState, null);
  assert.notEqual(state.navDisplay, "none");
  assert.ok(state.navHeight > 200, "the no-JavaScript mobile navigation must remain exposed");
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
  assert.equal(state.headerPosition, "sticky");
  assert.ok(Math.abs(state.hero.top) <= 1, `the film starts at the very top under reduced motion too (top ${state.hero.top})`);
  assert.ok(Math.abs(state.hero.top + state.hero.height - 844) <= 4, `reduced-motion hero must end at the bottom of the first screen, received ${state.hero.top + state.hero.height}px`);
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
