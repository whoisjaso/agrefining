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
  assert.doesNotMatch(css, /(?:\.atelier-hero|\.hero-commercial-grid)\s*\{[^}]*calc\(100svh\s*-\s*var\(--header-height\)\)/s);
});

test("the menu is a white panel: full screen on a phone, a left panel over a dimmed page on a desktop", () => {
  const panel = cssRule(".menu-panel");
  assert.match(panel, /background:\s*#fff/);
  assert.match(panel, /position:\s*fixed/);
  assert.match(panel, /inset:\s*0 auto 0 0/);
  assert.match(panel, /width:\s*min\(100vw, 520px\)/);
  assert.match(panel, /overscroll-behavior:\s*contain/);
  assert.match(panel, /transition:\s*transform 300ms var\(--ease\)/);
  assert.match(css, /@media \(max-width: 767px\) \{\s*\.menu-panel \{[^}]*opacity:\s*0;[^}]*width:\s*100vw;/, "full screen on a phone");
  assert.match(css, /body\.nav-open \{\s*overflow:\s*hidden;/, "the page must not scroll behind the menu");
  assert.match(cssRule(".nav-scrim"), /background:\s*rgba\(8, 12, 18, 0\.5\)/, "the page behind the desktop panel is dimmed");
  assert.doesNotMatch(cssRule(".nav-scrim") + panel, /(?:backdrop-)?filter\s*:/, "no glass");
  assert.match(cssRule(".menu-close"), /border-radius:\s*50%;[\s\S]*height:\s*48px;/, "a round close button");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.hdr-bar,\s*\.menu-panel,\s*\.nav-scrim,\s*\.hdr-cta \{\s*transition:\s*none;/);
  assert.match(site, /event\.key === "Escape"/);
  assert.match(site, /setNavBackgroundInert\(true\)/, "the page behind the menu is inert");
  assert.match(home, /class="menu-foot">[\s\S]*?<a href="tel:\+12818982719">Call \(281\) 898-2719<\/a>/);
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

test("homepage keeps a cream-dominant editorial rhythm with blue carried through key bands", () => {
  assert.match(home, /<meta name="theme-color" content="#000000">/);
  assert.match(home, /<html lang="en" class="home-document">/);
  assert.doesNotMatch(contact, /class="home-document"/);
  // Black, never navy: iPhone Safari tints the status bar area from the page background.
  assert.match(css, /\.home-document,\s*\.home-page\s*\{[^}]*background:\s*#000/s);
  assert.match(css, /\.home-loader\s*\{[^}]*background:\s*#000/s);
  // Tone steps, not rules: the sections below the film alternate cream and paper.
  for (const [selector, tone] of [[".home-metals", "paper"], [".home-steps", "canvas"], [".home-faq", "paper"]]) {
    assert.match(cssRule(selector), new RegExp(`background:\\s*var\\(--${tone}\\)`), `${selector} is ${tone}`);
  }
  for (const selector of [
    ".home-page main",
    ".home-page .location-section",
    ".home-page .faq-section"
  ]) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(css, new RegExp(`${escaped}\\s*\\{[^}]*background:\\s*var\\(--(?:canvas|paper)\\)`, "s"), `${selector} must restore the cream editorial field`);
  }
});

test("the header never returns to layout flow and reserves its height on inner pages only", () => {
  assert.match(cssRule(".site-header"), /position:\s*fixed/);
  assert.doesNotMatch(css, /\.site-header[^{]*\{[^}]*position:\s*sticky/);
  assert.match(css, /\.site-header \+ \.spot-bar,\s*\.site-header \+ main \{\s*margin-top:\s*calc\(var\(--header-height\) \+ var\(--safe-top\)\);/);
  assert.match(css, /\.home-page \.site-header \+ main \{\s*margin-top:\s*0;/, "on Home the film runs under the bar");
});

test("the cinematic layers remain unfiltered behind a materially lighter overlay", () => {
  const cinematicRules = [...css.matchAll(/(?:\.cinematic-hero-(?:media|poster|video|overlay)[^{]*)\{([^}]*)\}/g)].map((match) => match[1]).join("\n");
  assert.doesNotMatch(cinematicRules, /(?:backdrop-)?filter\s*:/);
  assert.match(css, /\.cinematic-hero-overlay\s*\{[\s\S]*?rgba\(0, 0, 0, 0\.62\) 0%[\s\S]*?rgba\(0, 0, 0, 0\.5\) 26%[\s\S]*?rgba\(0, 0, 0, 0\.32\) 44%/);
  assert.doesNotMatch(css, /rgba\(3, 22, 36/);
});

test("the home header starts transparent with script and solid without it", () => {
  assert.doesNotMatch(home, /home-header-pending/, "the header is never hidden any more");
  assert.match(home, /prefers-reduced-motion: reduce\)"\)\.matches\)\)\{document\.documentElement\.classList\.add\("hdr-live"\)\}/, "State A is switched on in the head, before first paint, unless motion is reduced");
  assert.match(home, /<script src="\/home-header-reveal\.js/);
  assert.doesNotMatch(contact, /hdr-live|home-header-reveal/, "inner pages are State B from the top");
  assert.match(css, /html\.hdr-live:not\(\.home-header-ink\) \.hdr-bar \{\s*color:\s*#fff;/);
  assert.match(css, /html\.hdr-live:not\(\.home-header-solid\) \.hdr-cta \{\s*opacity:\s*0;\s*visibility:\s*hidden;/, "the compact Get Paid button belongs to State B, from 1024px up");
});

test("the Get Paid pill follows the page and steps aside for the menu, forms, the closing band and, on phones, the visit card and metal cards", () => {
  const script = readFileSync(join(dist, "site.js"), "utf8");
  assert.match(script, /const darkCloseTop = Math\.min\(footerTop, closingBand \? /, "the closing band counts as the dark close of the page");
  assert.match(script, /const visible = offset > revealOffset\(\) && !navOpen && !typing && !formOnScreen && darkCloseTop > viewportHeight \+ 24 && !pillZoneBusy\(viewportHeight\);/);
  assert.match(script, /function pillZoneBusy\(viewportHeight\) \{\s*if \(!phoneWidth\.matches\) return false;/, "the extra step-aside is for phones only");
  assert.doesNotMatch(script, /dockCoversContent|overLedger/, "the pill no longer hides over page content");
  assert.match(script, /function flyDockFromHero\(\)/, "on Home the pill travels from the hero button");
  assert.match(script, /calmMotion\.matches/, "no travel under reduced motion");
  assert.match(css, /html\.pill-up \.hdr-cta \{\s*opacity:\s*0;\s*visibility:\s*hidden;/, "one Get Paid at a time");
  assert.match(css, /#8fc1f0[^;]*#f3d892/, "the orbit is blue and gold");
  assert.doesNotMatch(css.match(/\.atelier-hero \.hero-actions \.button \{[^}]*\}/)[0], /text-transform/, "the hero button is Title Case like every other button");
});

test("the homepage hero is the film, the headline, one short line and one button", () => {
  const hero = home.match(/<section class="atelier-hero">[\s\S]*?<\/section>/)?.[0] || "";
  assert.match(hero, /<h1>Houston Gold and Silver Buyer, Valued Precisely\.<\/h1>/);
  assert.match(hero, /<p class="hero-lede">See the weight\. You decide\.<\/p>/);
  assert.equal((hero.match(/<a\b[^>]*class="button/g) || []).length, 1);
  assert.match(hero, />Get Paid for Gold and Silver<\/a>/);
  assert.doesNotMatch(hero, /hero-scroll|hero-pause/);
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
