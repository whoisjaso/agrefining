import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");

// The Buy Desk at /desk and the owner dashboard at /owner are private apps with their own tests, not public pages.
// The Buy Desk is a private app, and review.html is a bare redirect stub for the counter card.
const isPrivateApp = (path) => /[\\/]dist[\\/](?:desk[\\/]|owner[\\/]|review\.html$)/.test(path);

function walk(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const htmlDocuments = walk(dist)
  .filter((path) => path.endsWith(".html") && !isPrivateApp(path))
  .sort()
  .map((path) => [relative(dist, path), readFileSync(path, "utf8")]);
const contact = readFileSync(join(dist, "contact", "index.html"), "utf8");
const spanish = readFileSync(join(dist, "espanol", "index.html"), "utf8");
const home = readFileSync(join(dist, "index.html"), "utf8");
const css = readFileSync(join(dist, "style.css"), "utf8");

function textContent(html) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function contentsOf(html, pattern) {
  return [...html.matchAll(pattern)].map((match) => textContent(match[1]));
}

function titleCaseLocale(html) {
  return /<html lang="es">/.test(html) ? "es" : "en";
}

// Natural Title Case: of, a, an, the, for, and, to and in stay lowercase in English unless they open or close the line.
function titleCaseWords(locale) {
  return locale === "es" ? new Set() : new Set(["of", "a", "an", "the", "for", "and", "to", "in"]);
}

function capitalizeToken(token, locale) {
  const lower = token.toLocaleLowerCase(locale);
  const letterIndex = lower.search(/\p{L}/u);
  if (letterIndex === -1) return token;
  return `${lower.slice(0, letterIndex)}${lower[letterIndex].toLocaleUpperCase(locale)}${lower.slice(letterIndex + 1)}`;
}

function titleCaseText(value, locale) {
  const minorWords = titleCaseWords(locale);
  const words = value.split(/\s+/).filter(Boolean);

  return words.map((word, index) => {
    const parts = word.split("-");
    const casedParts = parts.map((part, partIndex) => {
      if (!part) return part;
      if (/^[A-Z0-9]{2,}$/u.test(part) || /^(?:[A-Z]\.){2,}$/u.test(part)) return part;

      const stripped = part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.?!]+$/gu, "");
      const lower = stripped.toLocaleLowerCase(locale);
      const globalIndex = index === 0 && partIndex === 0
        ? 0
        : index === words.length - 1 && partIndex === parts.length - 1
          ? words.length - 1
          : index;
      const afterBreak = index > 0 && /[?!:]$/.test(words[index - 1]);
      const shouldLower = parts.length === 1 && globalIndex !== 0 && globalIndex !== words.length - 1 && !afterBreak && minorWords.has(lower);
      const cased = shouldLower ? part.toLocaleLowerCase(locale) : capitalizeToken(part, locale);
      return cased;
    });

    return casedParts.join("-");
  }).join(" ");
}

function titleCaseTargets(html) {
  return [
    ...contentsOf(html, /<p class="(?:eyebrow|answer-index|hero-kicker|hero-review-label|legacy-caption)">([\s\S]*?)<\/p>/g),
    ...contentsOf(html, /<h2\b[^>]*>([\s\S]*?)<\/h2>/g),
    ...contentsOf(html, /<h3\b[^>]*>([\s\S]*?)<\/h3>/g),
    ...contentsOf(html, /<a\b[^>]*>\s*<span(?:\s[^>]*)?>([\s\S]*?)<\/span>\s*<h[23]\b/g)
  ];
}

function skipCssComment(source, start) {
  const end = source.indexOf("*/", start + 2);
  assert.notEqual(end, -1, "generated CSS contains an unterminated comment");
  return end + 2;
}

function skipCssString(source, start) {
  const quote = source[start];
  let cursor = start + 1;

  while (cursor < source.length) {
    if (source[cursor] === "\\") {
      cursor += 2;
    } else if (source[cursor] === quote) {
      return cursor + 1;
    } else {
      cursor += 1;
    }
  }

  assert.fail("generated CSS contains an unterminated string");
}

function findClosingBrace(source, openBrace) {
  let depth = 1;
  let cursor = openBrace + 1;

  while (cursor < source.length) {
    if (source.startsWith("/*", cursor)) {
      cursor = skipCssComment(source, cursor);
    } else if (source[cursor] === '"' || source[cursor] === "'") {
      cursor = skipCssString(source, cursor);
    } else if (source[cursor] === "{") {
      depth += 1;
      cursor += 1;
    } else if (source[cursor] === "}") {
      depth -= 1;
      if (depth === 0) return cursor;
      cursor += 1;
    } else {
      cursor += 1;
    }
  }

  assert.fail("generated CSS contains an unbalanced declaration block");
}

function readCssRuleBlocks(source) {
  const blocks = [];
  let preludeStart = 0;
  let cursor = 0;

  while (cursor < source.length) {
    if (source.startsWith("/*", cursor)) {
      cursor = skipCssComment(source, cursor);
    } else if (source[cursor] === '"' || source[cursor] === "'") {
      cursor = skipCssString(source, cursor);
    } else if (source[cursor] === ";") {
      preludeStart = cursor + 1;
      cursor += 1;
    } else if (source[cursor] === "{") {
      const closeBrace = findClosingBrace(source, cursor);
      blocks.push({
        prelude: source.slice(preludeStart, cursor).trim(),
        body: source.slice(cursor + 1, closeBrace)
      });
      cursor = closeBrace + 1;
      preludeStart = cursor;
    } else {
      cursor += 1;
    }
  }

  return blocks;
}

function readCssDeclarations(source) {
  return new Map(
    source
      .split(";")
      .map((declaration) => declaration.trim())
      .filter(Boolean)
      .map((declaration) => {
        const colon = declaration.indexOf(":");
        assert.notEqual(colon, -1, `invalid CSS declaration: ${declaration}`);
        return [
          declaration.slice(0, colon).trim().toLowerCase(),
          declaration.slice(colon + 1).trim()
        ];
      })
  );
}

function readPixelMinimum(declarations, property) {
  const value = declarations.get(property);
  assert.ok(value, `.preferred-contact label must declare ${property}`);
  const pixels = value.match(/^([0-9]+(?:\.[0-9]+)?)px(?:\s*!important)?$/i);
  assert.ok(pixels, `${property} must use an explicit pixel minimum, received ${value}`);
  return Number(pixels[1]);
}

function mediaMatchesScreenWidth(prelude, width, inputProfile) {
  if (!/^@media\b/i.test(prelude) || /\bprint\b/i.test(prelude)) return false;

  const conditions = Array.from(prelude.matchAll(/\(\s*([\w-]+)\s*:\s*([^)]+?)\s*\)/gi));
  return conditions.every(([, feature, rawValue]) => {
    const value = rawValue.trim().toLowerCase();

    if (feature.toLowerCase() === "max-width") return width <= Number.parseFloat(value);
    if (feature.toLowerCase() === "min-width") return width >= Number.parseFloat(value);
    if (feature.toLowerCase() === "pointer") return inputProfile.pointer === value;
    if (feature.toLowerCase() === "hover") return inputProfile.hover === value;
    if (feature.toLowerCase() === "prefers-reduced-motion") return inputProfile.motion === value;
    return false;
  });
}

function selectorListIncludes(prelude, selector) {
  return prelude
    .split(",")
    .map((candidate) => candidate.trim().replace(/\s+/g, " "))
    .includes(selector);
}

function generatedDisplayAtWidth(selector, width, inputProfile, defaultDisplay) {
  let display = { value: defaultDisplay, important: false };

  const applyRules = (source) => {
    for (const rule of readCssRuleBlocks(source)) {
      if (!selectorListIncludes(rule.prelude, selector)) continue;
      const declared = readCssDeclarations(rule.body).get("display");
      if (!declared) continue;

      const important = /\s*!important\s*$/i.test(declared);
      if (display.important && !important) continue;
      display = {
        value: declared.replace(/\s*!important\s*$/i, "").trim().toLowerCase(),
        important
      };
    }
  };

  for (const rule of readCssRuleBlocks(css)) {
    if (/^@media\b/i.test(rule.prelude)) {
      if (mediaMatchesScreenWidth(rule.prelude, width, inputProfile)) applyRules(rule.body);
    } else if (selectorListIncludes(rule.prelude, selector)) {
      const declared = readCssDeclarations(rule.body).get("display");
      if (!declared) continue;
      const important = /\s*!important\s*$/i.test(declared);
      if (display.important && !important) continue;
      display = {
        value: declared.replace(/\s*!important\s*$/i, "").trim().toLowerCase(),
        important
      };
    }
  }

  return display.value;
}

test("the generated contract covers every published HTML document", () => {
  assert.equal(htmlDocuments.length, 68);
});

test("every generated route authors eyebrow, small-label, H2, and H3 copy in Title Case", () => {
  const mismatches = [];

  for (const [name, html] of htmlDocuments) {
    const locale = titleCaseLocale(html);
    for (const text of titleCaseTargets(html)) {
      const expected = titleCaseText(text, locale);
      if (text !== expected) mismatches.push(`${name}: "${text}" -> "${expected}"`);
    }
  }

  assert.deepEqual(mismatches, []);
});

test("interior routes keep the approved Title Case exemplars outside the homepage", () => {
  const acceptedMaterials = readFileSync(join(dist, "accepted-materials", "index.html"), "utf8");
  assert.match(acceptedMaterials, />Silver Solder<\/p>/);
  assert.match(acceptedMaterials, />Sell Silver Solder in Houston\.<\/h2>/);
  // The only mention of plate is the plain "No" row in the accepted metals table.
  assert.match(acceptedMaterials, /<th scope="row">Silver-Plated Items<\/th><td class="is-no">/i);
  assert.equal((acceptedMaterials.match(/plated/gi) || []).length, 1, "silver-plated items are not something AG Refining buys");
  assert.match(acceptedMaterials, />Tell Us What You Have\.<\/h2>/);

  const hospital = readFileSync(join(dist, "hospital-silver-recycling", "index.html"), "utf8");
  assert.match(hospital, />Simple Next Steps<\/p>/);
  assert.match(hospital, />Know What Happens Next\.<\/h2>/);
  assert.match(hospital, />Start With the Material<\/h3>/);
  assert.match(hospital, />Scrap Silver Jewelry<\/span>/);

  assert.match(spanish, />Servicio En Español<\/p>/);
  assert.match(spanish, />Comience Hoy<\/p>/);
  assert.match(spanish, />Solicite Una Recogida\.<\/h2>/);
});

test("Title Case normalization preserves nested inline heading markup", () => {
  const serviceAreas = readFileSync(join(dist, "service-areas", "index.html"), "utf8");
  assert.match(
    serviceAreas,
    /<h2 id="featured-service-areas">Choose Your <span class="service-area-heading-emphasis">Service Area<\/span>\.<\/h2>/
  );
});

test("the Get Paid pill is available at every width and no floating material chip exists", () => {
  const touchProfile = { pointer: "coarse", hover: "none", motion: "no-preference" };
  for (const width of [320, 390, 768, 900]) {
    assert.equal(generatedDisplayAtWidth(".get-paid-dock", width, touchProfile, "block"), "flex", `${width}px: the pill must be available`);
  }
  const desktopProfile = { pointer: "fine", hover: "hover", motion: "no-preference" };
  assert.equal(generatedDisplayAtWidth(".get-paid-dock", 1440, desktopProfile, "block"), "flex", "the pill follows desktop visitors too");
  for (const page of [home, contact, spanish]) assert.doesNotMatch(page, /class="material-guide"|guide-mark/, "the floating chip is gone");
});

test("phones get a veil behind the pill, metal cards carry photos, header icons stay outlines", () => {
  const siteJs = readFileSync(join(dist, "site.js"), "utf8");
  assert.match(css, /@media \(max-width: 767px\) \{[\s\S]*?\.get-paid-dock::before \{[\s\S]*?var\(--veil/, "the veil is a phone-only layer behind the pill");
  assert.match(siteJs, /setProperty\("--veil"/, "the veil takes the colour of the section under the pill");
  assert.match(siteJs, /querySelectorAll\("\.map-band-card, \.metal-trio"\)/, "the pill steps aside for the visit card and the metal cards on phones");
  assert.match(home, /alt="Gold chains, rings, a bangle and a small gold bar on dark blue velvet"/);
  for (const page of [home, readFileSync(join(dist, "accepted-materials", "index.html"), "utf8")]) {
    const tiles = page.match(/<a class="metal-tile [\s\S]*?<\/a>/g) || [];
    assert.equal(tiles.length, 4);
    for (const tile of tiles) {
      assert.match(tile, /<img src="\/assets\/v2\/metal-(gold|silver|platinum|palladium)-800\.webp"[^>]* width="800" height="640" alt="[^"]{12,}" loading="lazy"/);
      assert.match(tile, /class="metal-bar"/);
      assert.doesNotMatch(tile, /<svg|metal-symbol/);
    }
  }
  assert.match(css, /\.hdr-icon,\s*\.hdr-icon:hover,\s*\.hdr-icon:active \{\s*background: none;/, "no header icon sits in a filled circle");
});

test("Spanish shared chrome does not masquerade English labels as Spanish", () => {
  const chrome = [
    spanish.match(/<header class="site-header"[\s\S]*?<\/header>/)?.[0] || "",
    spanish.match(/<nav class="mobile-actions"[\s\S]*?<\/nav>/)?.[0] || "",
    spanish.match(/<footer class="footer"[\s\S]*?<\/footer>/)?.[0] || ""
  ].join("\n");
  const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const englishLabel of ["Materials", "Industries", "Service areas", "How it works", "Our story", "Get Paid for Gold and Silver", "Quick actions", "Identify your material", "Request a review"]) {
    assert.doesNotMatch(chrome, new RegExp(`>${escapeRegex(englishLabel)}<`), `unexpected English control: ${englishLabel}`);
  }
  assert.match(chrome, /hreflang="en"/);
  assert.match(chrome, /en ingles/);
});

test("every pickup call to action opens the standalone sell portal", () => {
  for (const [name, html] of htmlDocuments) {
    const stray = html.match(/href="\/contact\?intent=(?:pickup|quote)[^"]*"/);
    assert.equal(stray, null, `${name}: ${stray?.[0]} must point at the portal`);
  }
  const homePage = readFileSync(join(dist, "index.html"), "utf8");
  assert.match(homePage, /href="\/sell\?intent=pickup">Get Paid for Gold and Silver<\/a>/);
  assert.equal((homePage.match(/<a class="choice-card"/g) || []).length, 0, "Home asks no question; Get Paid is the way in");
  const coins = readFileSync(join(dist, "sell-silver-coins-houston", "index.html"), "utf8");
  assert.match(coins, /href="\/sell\?intent=pickup&(?:amp;)?material=silver_coins"/, "material pages carry their material into the portal");
});

test("the sell portal is a standalone page with no site chrome", () => {
  for (const [slug, lang, anchor] of [["sell", "en", "get-paid"], ["vender", "es", "solicitud"]]) {
    const page = readFileSync(join(dist, slug, "index.html"), "utf8");
    assert.match(page, new RegExp(`<html lang="${lang}">`));
    assert.match(page, /<body[^>]*class="portal-page"/);
    assert.doesNotMatch(page, /<header|<footer|site-header|class="brand"|mobile-actions|material-guide|data-nav-toggle/, `${slug}: no header, menu, logo, footer or pill`);
    assert.equal((page.match(/<section\b/g) || []).length, 1, `${slug}: the portal is the only section`);
    assert.equal((page.match(/<h1\b/g) || []).length, 1);
    assert.match(page, new RegExp(`<div id="${anchor}" class="portal-body">`));
    assert.match(page, /<form id="review-form"[^>]*data-review-form/);
    assert.match(page, /<a class="portal-close" href="\/(?:espanol)?"/, `${slug}: one way back to the site`);
    assert.doesNotMatch(page, /portal-map|data-directions|map-band|OpenStreetMap/, `${slug}: no map, address chip or directions link`);
    assert.match(page, /<p class="flow-call"><a class="phone-link" href="tel:/, `${slug}: the call link stays`);
    assert.match(page, /<picture class="portal-backdrop"><source media="\(min-aspect-ratio: 3\/4\)" srcset="\/assets\/v2\/portal-4x5\.webp" width="1080" height="1350"><img src="\/assets\/v2\/portal-9x16\.webp" alt="" width="1080" height="1920"/, `${slug}: a decorative dark backdrop with explicit sizes`);
    assert.match(page, /<div class="portal-card">\s*<form id="review-form"/, `${slug}: the questions sit on a cream card over the backdrop`);
    assert.match(page, /<meta name="theme-color" content="#060d1c">/);
    assert.match(page, /<meta name="robots" content="noindex,follow">/);
  }
  const sitemap = readFileSync(join(dist, "sitemap.xml"), "utf8");
  assert.doesNotMatch(sitemap, /\/sell<|\/vender</, "the portal is a utility page, not a search landing page");
  const css = readFileSync(join(dist, "style.css"), "utf8");
  assert.match(css, /html\.portal-locked,\s*html\.portal-locked body \{[^}]*overflow:\s*hidden;/, "the locked portal never scrolls the page");
  assert.match(css, /html\.portal-locked \.portal \{[^}]*height:\s*var\(--portal-height, 100svh\);[^}]*position:\s*fixed;/);
  assert.doesNotMatch(css, /\.portal-map/, "the portal has no map strip");
  assert.match(css, /\.portal\.is-typing \.flow-call \{[^}]*display:\s*none;/, "the call link steps aside when the keyboard is up");
  // The keyboard must not make the portal work frame by frame.
  assert.match(css, /html\.portal-locked \.portal-backdrop \{[^}]*height:\s*max\(100%, 100vh\);[^}]*position:\s*fixed;/, "the backdrop keeps the full screen when the portal shrinks");
  assert.match(css, /\.portal\.is-typing \.portal-body \{[^}]*align-content:\s*start;/, "a field in use sits at the top, clear of the keyboard");
  const portalJs = readFileSync(join(dist, "site.js"), "utf8");
  const lock = portalJs.slice(portalJs.indexOf("function lockPortal"), portalJs.indexOf("function initializeFormFlow"));
  assert.match(lock, /addEventListener\("focusin"[^\n]*setTyping\(true\)/, "typing comes from focus, not from the viewport");
  assert.doesNotMatch(lock, /addEventListener\("(?:resize|scroll)", fit/, "the viewport never calls the fit directly");
  assert.match(lock, /settle = window\.setTimeout\(fit, \d+\)/, "the portal is fitted once the viewport has stopped moving");
  assert.match(lock, /if \(nextHeight !== height\)/, "the height is written only when it changed");
  assert.doesNotMatch(css, /\.portal[^{}]*\{[^}]*backdrop-filter/, "no blurred layers in the portal");
  // Contact and Spanish pages keep their own content and hand off to the portal.
  const contactPage = readFileSync(join(dist, "contact", "index.html"), "utf8");
  assert.doesNotMatch(contactPage, /data-review-form/);
  assert.match(contactPage, /href="\/sell\?intent=pickup"/);
  assert.match(contactPage, /href="tel:\+12818982719"/);
});

test("the pickup form is one question per screen and still works as a plain form", () => {
  const sellPage = readFileSync(join(dist, "sell", "index.html"), "utf8");
  const form = sellPage.match(/<form id="review-form"[\s\S]*?<\/form>/)?.[0] || "";
  const steps = [...form.matchAll(/<fieldset class="flow-step field-wide" data-flow-step="([a-z_]+)">\s*<legend tabindex="-1">(?:<label for="[a-z_]+">)?([^<]+)</g)].map((match) => [match[1], match[2]]);
  assert.deepEqual(steps, [
    ["name", "What Is Your Full Name?"],
    ["phone", "Where Should Dennis Call You?"],
    ["material", "What Are You Bringing?"],
    ["quantity", "About How Much?"],
    ["business", "What Is Your Business Called?"],
    ["location", "How Would You Like to Sell?"],
    ["email", "Want a Confirmation By Email?"]
  ], "phone comes right after the name so a drop-off still leaves a number");
  const tiles = (name) => [...form.matchAll(new RegExp(`<input id="[^"]+" type="radio" name="${name}" value="([^"]+)"`, "g"))].map((match) => match[1]);
  assert.deepEqual(tiles("material"), ["gold", "scrap_silver", "platinum", "silver_coins", "dental_material", "industrial_silver", "unknown"], "tiles post the endpoint's own material values");
  assert.deepEqual(tiles("quantity"), ["A few pieces", "A box or bag", "Business volume"]);
  // The seller chooses how to complete the sale; the shop is the buyer.
  assert.deepEqual(tiles("location"), ["Bring it to the shop", "Dennis comes to me"]);
  assert.match(form, />Bring It to the Shop<small>9125 Airport Blvd\.<\/small>/);
  assert.match(form, />Dennis Comes to Me<small>For Larger Lots<\/small>/);
  assert.doesNotMatch(form, /Pickup Or Drop-Off|Drop-off/i);
  assert.match(form, />Gold</, "Gold is featured, approved by Dennis on Nov 30, 2026");
  assert.match(form, />Platinum \/ Palladium</);
  const nameStep = form.match(/data-flow-step="name">[\s\S]*?<\/fieldset>/)?.[0] || "";
  assert.match(nameStep, /<input id="first_name" name="first_name"[^>]*autocomplete="given-name"[^>]*required/);
  assert.match(nameStep, /<input id="last_name" name="last_name"[^>]*autocomplete="family-name"[^>]*required/);
  const phone = form.match(/<input id="phone"[^>]*>/)?.[0] || "";
  assert.match(phone, /type="tel"/);
  assert.match(phone, /inputmode="tel"/);
  assert.match(phone, /autocomplete="tel"/);
  assert.match(phone, /maxlength="14"/, "(281) 898-2719 is fourteen characters");
  assert.match(phone, /pattern="[^"]+"/, "the plain form also insists on a full US number");
  assert.match(phone, /required/);
  assert.doesNotMatch(form.match(/<input id="email"[^>]*>/)[0], /required/);
  assert.doesNotMatch(form, /<textarea|name="pickup_date"|name="frequency"/);
  assert.doesNotMatch(form.match(/<input id="business"[^>]*>/)[0], /required/, "the business name is never forced");
  const flow = readFileSync(join(dist, "site.js"), "utf8");
  assert.match(flow, /function asked\(index\)/, "the answers pick which screens are asked");
  assert.match(flow, /if \(name === "business"\) return isBusiness\(\);/);
  assert.match(flow, /if \(name === "location"\) return pickedTile\("quantity"\) !== "amount-1";/);
  assert.doesNotMatch(form, />Required</, "nothing is labelled Required");
  assert.match(form, /No obligation\. Dennis calls you back\. Your number is saved as you go\./, "the visitor is told the number is saved before finishing");
  assert.doesNotMatch(form, /same day/i, "no response-time promise");
  assert.match(form, /data-submit-button>Get My Offer Call/);
  // Progress and step controls stay hidden until the script takes over, so the plain form is complete.
  assert.match(form, /data-flow-progress[^>]*aria-valuenow="14"[^>]*hidden/);
  assert.match(form, /data-flow-nav hidden/);
  assert.match(form, /action="\/api\/leads" method="post"/);
  assert.match(form, /<div class="flow-stage field-wide" data-flow-stage>/);
  assert.match(form, /privacy notice<\/a>/, "the privacy notice stays on the form");

  const privacyPage = readFileSync(join(dist, "privacy", "index.html"), "utf8");
  assert.match(privacyPage, /sent to AG Refining as you go, even if you do not finish/, "the privacy page discloses unfinished leads");

  const css = readFileSync(join(dist, "style.css"), "utf8");
  // The old screen slides out while the new one slides in, about half a second, with a soft ease.
  // Screens slide a short way and fade: transform and opacity only, no blur.
  assert.match(css, /@keyframes flow-step-in \{\s*from \{ opacity: 0; transform: translateX\(1\.5rem\); \}/);
  assert.doesNotMatch(css.slice(css.indexOf("@keyframes flow-step-in")), /@keyframes flow-step-(in|out)[^}]*\{[^@]*?filter:\s*blur/);
  assert.match(css, /\.flow-step\.is-entering \{\s*animation:\s*flow-step-in 400ms var\(--ease\) both/);
  assert.match(css, /\.flow-step\.is-leaving \{\s*animation:\s*flow-step-out 280ms ease-out both/);
  // Progress eases with a transform, the question area eases its height, success stays still.
  assert.match(css, /\.flow-progress span \{\s*transform: scaleX\(var\(--flow-fill, 0\.14\)\);/);
  assert.match(css, /\.flow-stage\.is-sizing \{\s*clip-path: inset\(0 -100vw\);\s*transition: height 400ms var\(--ease\);/);
  assert.match(css, /\.flow-done-check::before\s*\{[^}]*rotate\(-45deg\)/);
  assert.doesNotMatch(css, /flow-rule-draw|\.flow-done[^{]*\{[^}]*animation:/);
  assert.match(css, /data-flow-done="true"[^}]*\.flow-progress[^}]*display: none/);
  assert.match(css, /\.portal-card \{\s*animation: flow-rise 450ms var\(--ease\) both;/);
  assert.match(form, /<span data-flow-bar style="--flow-fill:0\.14"><\/span>/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.review-form\[data-flow="ready"\] \.flow-step\.is-entering,[\s\S]*?\.flow-step\.is-leaving-back \{\s*animation:\s*none;/);

  const script = readFileSync(join(dist, "site.js"), "utf8");
  assert.match(script, /function validPhone\(value\) \{\s*return \/\^\[2-9\]\\d\{2\}\[2-9\]\\d\{6\}\$\/\.test\(phoneDigits\(value\)\);/, "ten digits with a real area code and exchange");
  assert.match(script, /next\.disabled = blocked;/, "Next stays off until the phone number is complete");
  assert.match(script, /prefers-reduced-motion: reduce[\s\S]{0,400}AudioContext/, "sounds stay silent under reduced motion");
});

test("the map band is one static image with a directions link and no map service", () => {
  const homePage = readFileSync(join(dist, "index.html"), "utf8");
  const band = homePage.match(/<section class="location-section map-band"[\s\S]*?<\/section>/)?.[0] || "";
  assert.match(band, /<img src="\/images\/ag-refining-map-hobby-airport\.webp" alt="Street map of the area around AG Refining on Airport Blvd\. near Hobby Airport" width="2560" height="1100" loading="lazy"/);
  assert.match(band, /href="https:\/\/www\.google\.com\/maps\/dir\/\?api=1&(?:amp;)?destination=[^"]+" target="_blank" rel="noopener" data-directions/);
  assert.match(band, /data-destination="9125 Airport Blvd\., Suite B-1, Houston, TX 77061"/);
  assert.match(band, />Get Directions/);
  assert.doesNotMatch(band, /<iframe|<script|maps\.googleapis|api_key|key=/);
  assert.match(band, /OpenStreetMap contributors/);
});

test("the step bells always play once a gesture opens the sound, and the home film fills the first screen", () => {
  const homeHtml = readFileSync(join(dist, "index.html"), "utf8");
  const script = readFileSync(join(dist, "site.js"), "utf8");
  const styles = readFileSync(join(dist, "style.css"), "utf8");
  // No sound option anywhere: no toggle, no remembered choice, and the old key is cleared.
  assert.doesNotMatch(homeHtml, /steps-sound|Sound On|Sound Off/);
  assert.doesNotMatch(styles, /steps-sound/);
  assert.doesNotMatch(script, /data-steps-sound|soundOn|localStorage\.setItem\("ag-step-sound"/);
  assert.match(script, /localStorage\.removeItem\("ag-step-sound"\)/);
  // The first gesture anywhere on the page opens the sound inside the handler.
  assert.match(script, /const soundGestures = \["pointerdown", "touchend", "click", "keydown"\];/);
  assert.match(script, /soundGestures\.forEach\(\(type\) => document\.addEventListener\(type, openSoundOnGesture, \{ capture: true, passive: true \}\)\)/);
  assert.match(script, /document\.removeEventListener\(type, openSoundOnGesture, true\)/);
  assert.match(script, /context\.resume\(\)/);
  assert.match(script, /source\.buffer = audio\.createBuffer\(1, 1, 22050\)/);
  assert.match(script, /navigator\.audioSession\.type = "playback"/);
  // Every play rings; before a gesture ding() stays silent. One bell at a time.
  assert.match(script, /step\.classList\.add\("is-in"\);[\s\S]{0,260}\n\s+flowSound\.ding\(i\);/);
  // The steps are typed out one at a time, with a soft key tick, and the words never leave the page.
  assert.match(script, /const STEP_TIMING = \{ number: 280, typing: 1000, between: 100, rest: 180 \};/, "each step takes about a second and a half");
  assert.match(script, /key\(\) \{\s*try \{\s*if \(!soundAllowed\) return;/, "the key tick waits for the first gesture, like the bells");
  assert.match(script, /\/\\S\/\.test\([^\n]*\) && now - lastKey > 45\) \{ lastKey = now; flowSound\.key\(\); \}/, "no tick on a space, and never two too close");
  assert.match(script, /if \(quiet\.matches\) whole\(line\);/, "reduced motion shows the text at once");
  assert.match(styles, /\.process-steps \.step-untyped \{\s*opacity: 0;\s*\}/, "the words to come hold their space");
  assert.match(styles, /\.process-steps \.is-typing > \.step-typed \{\s*box-shadow: 2px 0 0 var\(--gold\);\s*\}/, "the caret takes no room");
  assert.match(script, /if \(!soundAllowed\) return;/);
  assert.match(script, /this\.hush\(\);/);
  assert.match(script, /flowSound\.unlock\(\);\n    flowSound\.ding\(index\);/);
  // First screen: viewport-fit=cover, black behind the film, hero covers the large viewport plus both insets.
  assert.match(homeHtml, /<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">/);
  assert.match(homeHtml, /<meta name="theme-color" content="#000000">/);
  assert.match(homeHtml, /<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">/);
  assert.match(homeHtml, /setProperty\("--hero-floor",h\+"px"\)/);
  assert.match(styles, /\.spot-bar\.is-held \{\s*background: #000;\s*visibility: visible;/);
  assert.match(styles, /min-height: max\(calc\(100lvh \+ env\(safe-area-inset-top, 0px\) \+ env\(safe-area-inset-bottom, 0px\)\), var\(--hero-floor, 0px\)\)/);
  assert.match(styles, /\.home-document,\s*\.home-page \{\s*background: #000;/);
});

test("BLOGS follows Questions and leads to the guides", () => {
  const html = readFileSync(join(dist, "blogs", "index.html"), "utf8");
  assert.match(html, /href="\/faq">Questions<\/a>\s*<a class="menu-row" href="\/blogs">BLOGS<\/a>/);
  assert.match(html, /href="\/guides"/);
});
