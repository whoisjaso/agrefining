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

test("the light hero sits in the page flow: words beside the metals, one column on phones", () => {
  const grid = cssRule(".lux-hero-grid");
  assert.match(grid, /display:\s*grid/);
  assert.match(grid, /grid-template-columns:\s*minmax\(0, 0\.92fr\) minmax\(0, 1\.08fr\)/);
  assert.match(css, /@media \(max-width: 900px\)[\s\S]*?\.lux-hero-grid \{\s*grid-template-columns:\s*1fr;/);
  assert.doesNotMatch(cssRule(".lux-hero"), /min-height:\s*(?:max\()?.*100svh/, "the hero is as tall as its content, never a full black screen");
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

test("the home page opens straight to the light hero: no loader, no hidden header", () => {
  assert.doesNotMatch(home, /data-home-loader|home-loader\.js|data-loader-state/, "no loading screen in front of the page");
  assert.doesNotMatch(home, /home-header-pending|home-header-reveal\.js/, "the header is solid and in place from the first frame");
  assert.match(home, /<html lang="en">/);
  assert.doesNotMatch(home, /class="home-document"/);
});

test("Light Atelier: blue-dominant but much lighter, light beige as the warm second color, gold only for actions", () => {
  for (const page of [home, contact, spanish]) assert.match(page, /<meta name="theme-color" content="#f2f7fd">/);
  const tokens = [...css.matchAll(/:root\s*\{([^}]*)\}/g)].map((m) => m[1]).pop();
  for (const [name, value] of [["--canvas", "#f2f7fd"], ["--sky", "#e4eff9"], ["--navy", "#1f4a78"], ["--sand", "#f6f0e6"], ["--gold", "#c9a24c"]]) {
    assert.match(tokens, new RegExp(`${name}:\\s*${value}`), `${name} is ${value}`);
  }
  assert.doesNotMatch(css, /\.home-page\s*\{[^}]*background:\s*#000/, "no black home page");
  for (const [selector, ground] of [[".assay-process", "var\\(--sky\\)"], [".service-area-section", "var\\(--sky\\)"], [".trust-ledger", "var\\(--sky\\)"], [".footer", "var\\(--sky\\)"], [".metal-tile", "var\\(--sand\\)"]]) {
    const rules = [...css.matchAll(new RegExp(`^${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`, "gm"))].map((m) => m[1]);
    assert.match(rules[rules.length - 1] || "", new RegExp(`background:[^;]*${ground}`), `${selector} is light`);
  }
  const conversion = [...css.matchAll(/^\.conversion-band\s*\{([^}]*)\}/gm)].map((m) => m[1]).pop();
  assert.match(conversion, /background:\s*linear-gradient\(135deg, #e6f0fa/, "the closing band is light blue");
  assert.doesNotMatch(tokens, /--navy:\s*#102a43/, "never the old heavy navy");
  const primary = [...css.matchAll(/^\.button-primary,\s*\.button-inverse\s*\{([^}]*)\}/gm)].map((m) => m[1]).pop();
  assert.match(primary, /linear-gradient\(180deg, #e3c06c/, "the one action color is gold");
});

test("the cinematic layers remain unfiltered behind a materially lighter overlay", () => {
  const cinematicRules = [...css.matchAll(/(?:\.cinematic-hero-(?:media|poster|video|overlay)[^{]*)\{([^}]*)\}/g)].map((match) => match[1]).join("\n");
  assert.doesNotMatch(cinematicRules, /(?:backdrop-)?filter\s*:/);
  assert.match(css, /\.cinematic-hero-overlay\s*\{[\s\S]*?rgba\(0, 0, 0, 0\.62\) 0%[\s\S]*?rgba\(0, 0, 0, 0\.5\) 26%[\s\S]*?rgba\(0, 0, 0, 0\.32\) 44%/);
  assert.doesNotMatch(css, /rgba\(3, 22, 36/);
});

test("live prices sit right under the header on every page, home and Spanish included", () => {
  for (const page of [home, contact, spanish]) {
    const header = page.indexOf('<header class="site-header"');
    const spot = page.indexOf('<section class="spot-bar"');
    const main = page.indexOf('<main id="main">');
    assert.ok(header > 0 && spot > header && spot < main, "header, then the price bar, then the page");
  }
  assert.match(css, /@media \(max-width: 900px\)[\s\S]*?\.spot-list \{\s*grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\);/, "on a phone the four prices are one calm row of four");
});

test("the Get Paid pill still steps aside over the trust ledger and the closing band", () => {
  const script = readFileSync(join(dist, "site.js"), "utf8");
  assert.match(script, /const darkCloseTop = Math\.min\(footerTop, closingBand \? /, "the closing band still counts as the close of the page");
  assert.match(script, /&& !overLedger &&/, "the Get Paid pill steps aside over the trust ledger");
  assert.doesNotMatch(css, /html\.at-footer body:not\(\.nav-open\) \.site-header \{[^}]*translateY\(-101%\)/, "the close is light now, so the header stays put");
});

test("the homepage hero is the headline, one short line and one gold button", () => {
  const hero = home.match(/<section class="lux-hero"[\s\S]*?<\/section>/)?.[0] || "";
  assert.match(hero, /<h1 id="hero-title">Houston Gold and Silver Buyer, Valued Precisely\.<\/h1>/);
  assert.match(hero, /<p class="hero-lede">See the Weight\. You Decide\.<\/p>/);
  assert.equal((hero.match(/class="button/g) || []).length, 1);
  assert.match(hero, />Get Paid for Gold and Silver<\/a>/);
});

test("every closing band carries exactly one gold button and no second action", () => {
  for (const page of [home, contact, spanish]) {
    for (const band of page.match(/<section class="conversion-band[^"]*">[\s\S]*?<\/section>/g) || []) {
      assert.equal((band.match(/<a\b/g) || []).length, 1);
      assert.match(band, /class="button button-inverse"/);
      assert.doesNotMatch(band, /href="tel:/);
    }
  }
});
