import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");
const home = readFileSync(join(dist, "index.html"), "utf8");
const contact = readFileSync(join(dist, "contact", "index.html"), "utf8");
const spanish = readFileSync(join(dist, "espanol", "index.html"), "utf8");
const css = readFileSync(join(dist, "style.css"), "utf8");
const site = readFileSync(join(dist, "site.js"), "utf8");

function cssRule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return css.match(new RegExp(`^${escaped}\\s*\\{([^}]*)\\}`, "m"))?.[1] || "";
}

function mobileDock(html) {
  return html.match(/<nav class="mobile-actions get-paid-dock"[\s\S]*?<\/nav>/)?.[0] || "";
}

test("the Get Paid pill is one localized link that routes to the right form", () => {
  const englishDock = mobileDock(home);
  const spanishDock = mobileDock(spanish);
  assert.equal((englishDock.match(/<a\b/g) || []).length, 1);
  assert.match(englishDock, /<a class="get-paid-pill" href="\/sell\?intent=pickup">[\s\S]*Get Paid/, "the pill opens the sell portal");
  assert.doesNotMatch(englishDock, /tel:|>Call</);
  assert.equal((spanishDock.match(/<a\b/g) || []).length, 1);
  assert.match(spanishDock, /<a class="get-paid-pill" href="\/vender">[\s\S]*Reciba Su Pago/);
  const coins = readFileSync(join(dist, "sell-silver-coins-houston", "index.html"), "utf8");
  assert.match(mobileDock(coins), /href="\/sell\?intent=pickup&material=silver_coins"/, "material pages open the portal with their material chosen");
  assert.match(readFileSync(join(dist, "sell", "index.html"), "utf8"), /<div id="get-paid" class="portal-body">/, "the portal carries the form");
});

test("the pill is centered, hidden on the first screen, safe-area aware, and suppressed by navigation, forms and the footer", () => {
  const dockRule = cssRule(".get-paid-dock");
  assert.match(dockRule, /left:\s*50%/);
  assert.match(dockRule, /transform:\s*translate\(-50%, 140%\)/);
  assert.match(dockRule, /bottom:\s*calc\(1\.1rem \+ var\(--safe-bottom\)\)/);
  assert.match(css, /\.get-paid-dock\[data-visible="true"\]\s*\{[^}]*opacity:\s*1;[^}]*transform:\s*translate\(-50%, 0\)/s);
  assert.match(css, /\.nav-open \.get-paid-dock\s*\{[^}]*opacity:\s*0;/s);
  assert.match(css, /\.get-paid-pill::before\s*\{[^}]*animation:\s*get-paid-orbit 2\.6s linear infinite/s);
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.get-paid-dock[\s\S]*?animation:\s*none !important/);
  assert.match(site, /document\.body\.classList\.contains\("nav-open"\)/);
  assert.match(site, /footer\.getBoundingClientRect\(\)\.top/);
  assert.match(site, /offset > revealOffset\(\)/);
  assert.match(site, /actionDock\.inert\s*=\s*!visible/);
});

test("the hero fills the initial viewport without reserving header height", () => {
  for (const selector of [".atelier-hero", ".hero-commercial-grid"]) {
    const rule = cssRule(selector);
    assert.match(rule, /min-height:\s*max\(44rem,\s*100svh\)/, `${selector} must cover the full small viewport`);
    assert.doesNotMatch(rule, /100svh\s*-\s*var\(--header-height\)/);
  }
  // Calm phone layout (Dec 3): on phones the header is a solid bar in the page, so the hero fills what is
  // left under it. That one rule lives in the phone block; no other hero rule subtracts the header.
  const heroHeaderMath = [...css.matchAll(/(?:\.atelier-hero|\.hero-commercial-grid)\s*\{[^}]*calc\(100svh\s*-\s*var\(--header-height\)\)/gs)];
  assert.equal(heroHeaderMath.length, 1, "only the phone hero subtracts the header height");
  assert.match(css, /@media \(max-width: 767px\) \{[\s\S]*?\.atelier-hero \{[^}]*min-height:\s*calc\(100svh - var\(--header-height\)\);/);
});

test("enhanced mobile navigation is a full-screen overlay that fades in with staggered items", () => {
  const rules = [...css.matchAll(/^\s*\.site-header\[data-nav-enhanced="true"\]\s+\.nav-links\s*\{([^}]*)\}/gm)].map((match) => match[1]);
  const panel = rules.find((rule) => /position:\s*fixed/.test(rule)) || "";
  assert.match(panel, /top:\s*0/);
  assert.match(panel, /left:\s*0/);
  assert.match(panel, /width:\s*100vw/);
  assert.match(panel, /height:\s*100dvh/);
  assert.match(panel, /opacity:\s*0/);
  assert.match(panel, /transition:\s*opacity 300ms ease-out/);
  assert.match(panel, /overscroll-behavior:\s*contain/);
  assert.match(css, /\.nav-open \.site-header\[data-nav-enhanced="true"\] \.nav-links > \* \{[^}]*transition-delay:\s*calc\(140ms \+ \(var\(--nav-step, 0\) \* 60ms\)\)/);
  assert.match(css, /\.nav-open \.site-header \.brand \{\s*visibility:\s*hidden;/, "no logo inside the open menu");
  assert.match(css, /body\.nav-open \{\s*overflow:\s*hidden;/, "the page must not scroll behind the menu");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.site-header\[data-nav-enhanced="true"\] \.nav-links,[^}]*transition:\s*none;/);
  assert.match(home, /<a class="nav-call" href="tel:\+12818982719">Call \(281\) 898-2719<\/a>/);
});

test("the mobile navigation scrim stays transparent and unfiltered", () => {
  const scrimRules = [...css.matchAll(/\.site-header\[data-nav-enhanced="true"\]\s+\.nav-scrim\s*\{([^}]*)\}/g)].map((match) => match[1]).join("\n");
  assert.match(scrimRules, /background:\s*transparent/);
  assert.doesNotMatch(scrimRules, /(?:backdrop-)?filter\s*:/);
});

test("the homepage loader is semantic, homepage-only, and fails open after 1.2 seconds", () => {
  assert.match(home, /<div class="home-loader" data-home-loader data-loader-state="loading" role="status" aria-live="polite" aria-atomic="true"/);
  assert.match(home, /<span class="home-loader-assay" data-loader-assay aria-hidden="true">\s*<span class="home-loader-symbol" data-loader-symbol>Ag<\/span>\s*<span class="home-loader-atomic-number" data-loader-atomic-number>47<\/span>\s*<span class="home-loader-purity" data-loader-purity>99\.9<\/span>\s*<\/span>/);
  assert.match(home, /<span class="visually-hidden">Loading AG Refining<\/span>/);
  assert.match(home, /document\.documentElement\.dataset\.loaderState\s*=\s*"loading"/);
  assert.match(home, /__agLoaderFailOpen\s*=\s*setTimeout\([^]*?,\s*1200\)/);
  assert.match(home, /<script type="module" src="\/home-loader\.js\?v=20260813-loader"><\/script>/);
  assert.doesNotMatch(spanish, /data-home-loader|home-loader\.js|data-loader-state/);

  const loader = readFileSync(join(dist, "home-loader.js"), "utf8");
  assert.match(loader, /data-loader-state/);
  assert.match(loader, /prefers-reduced-motion:\s*reduce/);
  assert.match(loader, /clearTimeout\(window\.__agLoaderFailOpen\)/);

  const baseLoaderRule = cssRule(".home-loader");
  assert.match(baseLoaderRule, /display:\s*none/, "without JavaScript the loader must not cover the homepage");
  assert.match(css, /html\[data-loader-state="loading"\]\s+\.home-loader\s*\{[^}]*display:\s*grid/s);
  assert.match(css, /html\[data-loader-state="ready"\]\s+\.home-loader\s*\{[^}]*opacity:\s*0;[^}]*pointer-events:\s*none/s);
  assert.match(css, /\.home-loader-symbol\s*\{[^}]*animation:/s);
  assert.match(css, /\.home-loader-atomic-number\s*\{[^}]*animation:/s);
  assert.match(css, /\.home-loader-purity\s*\{[^}]*animation:/s);
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)[^]*?\.home-loader\s*\{[^}]*display:\s*none/s);
});

test("homepage keeps a cream-dominant editorial rhythm with light tone-step bands", () => {
  assert.match(home, /<meta name="theme-color" content="#F7F3EA">/);
  assert.match(home, /<html lang="en" class="home-document">/);
  assert.doesNotMatch(contact, /class="home-document"/);
  // The document field follows the light chrome; only the film section stays dark.
  assert.match(css, /\.home-document,\s*\.home-page\s*\{[^}]*background:\s*var\(--canvas\)/s);
  assert.match(css, /\.home-loader\s*\{[^}]*background:\s*var\(--ink\)/s);
  assert.doesNotMatch(css, /\.home-document,\s*\.home-page\s*\{[^}]*background:\s*#000/s);
  assert.match(css, /\.home-page\s+\.site-header,\s*\.home-page\s+\.site-header\[data-stuck="true"\]\s*\{[^}]*background:\s*#faf8f2/s);
  // The former navy bands are now light tone steps; no #102a43 field anywhere.
  assert.doesNotMatch(css, /background:\s*#102a43/);
  for (const [selector, token] of [
    [".home-page .assay-process", "champagne"],
    [".home-page .service-area-section", "blue-mist"]
  ]) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(css, new RegExp(`${escaped}\\s*\\{[^}]*background:\\s*var\\(--${token}\\)`, "s"), `${selector} must carry a light tone step`);
  }
  for (const selector of [
    ".home-page main",
    ".home-page .hero-intake-section",
    ".home-page .answer-home",
    ".home-page .material-editorial",
    ".home-page .industry-index",
    ".home-page .provenance-story",
    ".home-page .location-section",
    ".home-page .faq-section"
  ]) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(css, new RegExp(`${escaped}\\s*\\{[^}]*background:\\s*var\\(--(?:canvas|paper)\\)`, "s"), `${selector} must keep the cream editorial field`);
  }
});

test("the homepage header is a normal sticky bar, not a hidden reveal-on-scroll floater", () => {
  // The film-first floating header is gone; the homepage renders the same chrome as inner pages.
  assert.doesNotMatch(home, /home-header-pending/);
  assert.doesNotMatch(home, /home-header-reveal\.js/);
  assert.doesNotMatch(css, /\.home-header-pending/);
  assert.doesNotMatch(css, /home-header-solid/);
  const headerRule = cssRule(".site-header");
  assert.match(headerRule, /position:\s*sticky/);
  assert.match(headerRule, /top:\s*0/);
});

test("the cinematic layers are lifted so the metal reads, unblurred, behind a lighter overlay", () => {
  const cinematicRules = [...css.matchAll(/(?:\.cinematic-hero-(?:media|poster|video|overlay)[^{]*)\{([^}]*)\}/g)].map((match) => match[1]).join("\n");
  assert.doesNotMatch(cinematicRules, /backdrop-filter\s*:/);
  assert.doesNotMatch(cinematicRules, /blur\(/);
  // The poster and video are brightened so the silver and gold read as bright metal.
  assert.match(css, /\.cinematic-hero-poster img,\s*\.cinematic-hero-video\s*\{[^}]*filter:\s*brightness\(1\.3\)/s);
  // The broad horizontal scrim was cut further so the metal reads.
  assert.match(css, /\.cinematic-hero-overlay\s*\{[\s\S]*?rgba\(0, 0, 0, 0\.28\) 0%[\s\S]*?rgba\(0, 0, 0, 0\.2\) 26%[\s\S]*?rgba\(0, 0, 0, 0\.1\) 44%/);
  assert.doesNotMatch(css, /rgba\(3, 22, 36/);
  const baseOverlay = css.match(/\.cinematic-hero-overlay\s*\{([^}]*)\}/)?.[1] || "";
  assert.doesNotMatch(baseOverlay, /rgba\(0, 0, 0, 0\.62\) 0%/, "the heavy near-black top scrim must be gone");
});

test("the homepage exposes the light utility bar, header and spot ledger from the first viewport", () => {
  assert.match(home, /<div class="utility-bar">/);
  assert.match(home, /<header class="site-header" data-site-header>/);
  assert.match(home, /<section class="spot-bar" data-spot-bar/);
  // The live spot ledger sits above the film hero, so the chrome reads from the first screen.
  assert.ok(
    home.indexOf('class="spot-bar"') < home.indexOf('class="atelier-hero"'),
    "the spot ledger must render above the film hero"
  );
});

test("on phones the cream header steps aside when the dark footer comes into view", () => {
  const script = readFileSync(join(dist, "site.js"), "utf8");
  assert.match(script, /const darkCloseTop = Math\.min\(footerTop, closingBand \? /, "the closing band counts as the dark close of the page");
  assert.match(script, /classList\.toggle\("at-footer", darkCloseTop < /);
  assert.match(script, /\(barDock \|\| !overLedger\)/, "the floating pill steps aside over the trust ledger; the phone bar has its own ground");
  assert.doesNotMatch(css.match(/\.atelier-hero \.hero-actions \.button \{[^}]*\}/)[0], /text-transform/, "the hero button is Title Case like every other button");
  assert.match(css, /html\.at-footer body:not\(\.nav-open\) \.site-header \{[^}]*transform:\s*translateY\(-101%\);/);
});

test("the homepage hero is the film, the headline, one short line and one button", () => {
  const hero = home.match(/<section class="atelier-hero">[\s\S]*?<\/section>/)?.[0] || "";
  assert.match(hero, /<h1>Houston Gold and Silver Buyer, Valued Precisely\.<\/h1>/);
  assert.match(hero, /<p class="hero-lede">See the Weight\. You Decide\.<\/p>/);
  assert.equal((hero.match(/<a\b/g) || []).length, 1);
  assert.match(hero, />Get Paid for Gold and Silver<\/a>/);
});

test("every closing band carries exactly one white button and no second action", () => {
  for (const page of [home, contact, spanish]) {
    for (const band of page.match(/<section class="conversion-band[^"]*">[\s\S]*?<\/section>/g) || []) {
      assert.equal((band.match(/<a\b/g) || []).length, 1);
      assert.match(band, /class="button button-inverse"/);
      assert.doesNotMatch(band, /href="tel:/);
    }
  }
});
