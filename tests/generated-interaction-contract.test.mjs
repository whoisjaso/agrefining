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
    ...contentsOf(html, /<details class="material-guide">[\s\S]*?<summary>[\s\S]*?<span>([\s\S]*?)<\/span><\/summary>/g),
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
  assert.equal(htmlDocuments.length, 61);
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
  assert.match(acceptedMaterials, />Start With the Material\.<\/h2>/);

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

test("the Get Paid pill is available at every width while the desktop material guide remains available", () => {
  const touchProfile = { pointer: "coarse", hover: "none", motion: "no-preference" };
  for (const width of [320, 390, 768, 900]) {
    assert.equal(generatedDisplayAtWidth(".get-paid-dock", width, touchProfile, "block"), "flex", `${width}px: the pill must be available`);
    assert.equal(
      generatedDisplayAtWidth(".material-guide", width, touchProfile, "block"),
      "none",
      `${width}px: material guide must not occupy or cover the reading workspace`
    );
  }

  const desktopProfile = { pointer: "fine", hover: "hover", motion: "no-preference" };
  assert.equal(generatedDisplayAtWidth(".get-paid-dock", 1440, desktopProfile, "block"), "flex", "the pill follows desktop visitors too");
  assert.equal(
    generatedDisplayAtWidth(".material-guide", 1440, desktopProfile, "block"),
    "block",
    "desktop material guide must remain available"
  );
});

test("static forms keep native validation before enhancement", () => {
  const contactForm = readFileSync(join(dist, "sell", "index.html"), "utf8").match(/<form[^>]*data-review-form[^>]*>[\s\S]*?<\/form>/)?.[0] || "";
  assert.match(contactForm, /action="\/api\/leads"/);
  assert.match(contactForm, /method="post"/);
  assert.doesNotMatch(contactForm, /\bnovalidate\b/i);
  assert.match(contactForm, /name="locale" value="en"/);
});

test("every page carries the same header: Menu, the logo, three icons and one menu panel", () => {
  for (const [name, html] of htmlDocuments) {
    // The standalone sell portal has no header by design.
    if (/class="portal-page"/.test(html)) continue;
    const header = html.match(/<header class="site-header"[\s\S]*?<\/header>/)?.[0] || "";
    assert.ok(header, `${name}: missing header`);
    assert.doesNotMatch(header, /utility-bar|class="nav-links"/, `${name}: the old utility bar and inline link row are gone`);
    assert.match(header, /<button class="hdr-menu" type="button" data-nav-toggle aria-expanded="false" aria-controls="site-menu"/, `${name}: Menu button`);
    assert.match(header, /<div class="menu-panel" id="site-menu" data-nav hidden>/, `${name}: the menu panel starts closed`);
    assert.match(header, /data-nav-scrim[^>]*\bhidden\b/, `${name}: the scrim starts hidden`);
    assert.match(header, /<a class="hdr-icon" href="tel:\+12818982719" aria-label="(?:Call AG Refining|Llamar a AG Refining)">/, `${name}: Call icon`);
    assert.match(header, /<a class="hdr-icon hdr-icon-directions"[^>]*data-directions[^>]*aria-label="[^"]+">/, `${name}: Directions icon`);
    assert.match(header, /<a class="hdr-icon" href="\/owner" aria-label="(?:Team Sign In|Acceso del equipo)">/, `${name}: the person icon opens the team sign-in`);
    assert.doesNotMatch(header, /href="\/desk"/, `${name}: the public header never links the Buy Desk`);
    assert.doesNotMatch(header.split('class="menu-rows"')[1].split('class="menu-foot"')[0], /href="\/owner"/, `${name}: the menu rows never link the owner dashboard`);
    assert.doesNotMatch(header, /href="\/desk"/, `${name}: the header never links the Buy Desk`);
    assert.equal((header.match(/<svg class="hdr-glyph"[^>]*stroke-width="1\.5"/g) || []).length >= 4, true, `${name}: icons are 1.5px line drawings`);
    if (/<html lang="en">/.test(html)) {
      const rows = [...header.matchAll(/class="(?:materials-link )?menu-row(?: menu-row-primary)?" href="([^"]+)">([^<]+)</g)].map((m) => `${m[2]}|${m[1]}`);
      assert.deepEqual(rows, ["Get Paid|/sell?intent=pickup", "What We Buy|/accepted-materials", "How It Works|/how-it-works", "Service Areas|/service-areas", "Industries|/industries", "Our Story|/about", "Questions|/faq"], `${name}: the seven menu rows`);
      assert.match(header, /<button\b[^>]*aria-controls="materials-panel"[^>]*>/, `${name}: What We Buy expands the materials list`);
      assert.match(header, /class="menu-foot">[\s\S]*?href="\/account"[\s\S]*?Call \(281\) 898-2719[\s\S]*?9125 Airport Blvd\., Suite B-1, Houston, TX 77061[\s\S]*?<a class="menu-foot-team" href="\/owner">Team Sign In<\/a>/, `${name}: the menu ends with Account, Call, the address and Team Sign In`);
      assert.doesNotMatch(header, /Español|href="\/espanol"/, `${name}: no language switch in the English menu`);
    }
  }
});

test("the header is fixed, transparent over the home film and a solid paper bar everywhere else", () => {
  assert.match(css, /\.site-header\s*\{[^}]*--p:\s*1;[^}]*position:\s*fixed;/s, "State B is the default");
  assert.match(css, /html\.hdr-live \.site-header\s*\{\s*--p:\s*var\(--hdr-progress, 0\);/);
  assert.match(css, /\.site-header::before\s*\{[^}]*linear-gradient\(rgba\(8, 12, 18, 0\.55\), transparent\);[^}]*height:\s*140px;/s, "the 140px top scrim");
  assert.match(css, /\.hdr-bar\s*\{[^}]*background:\s*rgba\(250, 248, 242,[^}]*border-bottom:\s*1px solid rgba\(16, 42, 67, calc\(0\.14 \* var\(--p\)\)\);/s);
  assert.doesNotMatch(css.match(/\.hdr-bar\s*\{[^}]*\}/s)?.[0] || "", /box-shadow|backdrop-filter/, "no shadow and no blur on the bar");
  assert.match(css, /\.hdr-icon\s*\{[^}]*height:\s*44px;[^}]*width:\s*44px;/s, "44px tap targets");
  assert.match(css, /\.menu-row\s*\{[^}]*font:\s*300 clamp\(1\.75rem, 3\.2vw, 2rem\)[^}]*min-height:\s*64px;/s, "menu rows are 64px tall, 28 to 32px Manrope 300");
  const reveal = readFileSync(join(dist, "home-header-reveal.js"), "utf8");
  assert.match(reveal, /const RAMP = 160;/);
  assert.match(reveal, /setProperty\("--hdr-progress"/);
  assert.match(reveal, /reducedMotion\?\.matches\)\s*\{\s*root\.classList\.remove\("hdr-live"\);\s*root\.classList\.add\("home-header-solid"\);/, "reduced motion is State B");
  assert.match(reveal, /addEventListener\("scroll", requestUpdate, \{ passive: true \}\)/);
});

test("Spanish stays Spanish through the lead form", () => {
  assert.match(spanish, /<html lang="es">/);
  assert.match(spanish, />Saltar al contenido<\/a>/);
  const vender = readFileSync(join(dist, "vender", "index.html"), "utf8");
  assert.match(spanish, /href="\/vender"/, "the Spanish page sends visitors to the Spanish portal");
  assert.match(vender, /<html lang="es">/);
  assert.match(vender, /id="solicitud"/);
  assert.match(vender, /<form[^>]*data-review-form[^>]*>/);
  assert.match(vender, /name="locale" value="es"/);
  assert.match(vender, /¿Cuál Es Su Nombre Completo\?/);
  assert.doesNotMatch(spanish, /href="\/contact\?intent=pickup"/);
});

test("Spanish shared chrome does not masquerade English labels as Spanish", () => {
  const chrome = [
    spanish.match(/<header class="site-header"[\s\S]*?<\/header>/)?.[0] || "",
    spanish.match(/<nav class="mobile-actions"[\s\S]*?<\/nav>/)?.[0] || "",
    spanish.match(/<footer class="footer"[\s\S]*?<\/footer>/)?.[0] || "",
    spanish.match(/<details class="material-guide"[\s\S]*?<\/details>/)?.[0] || ""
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
  assert.match(css, /@keyframes flow-step-in \{[\s\S]*?filter:\s*blur\(8px\);[\s\S]*?transform:\s*translateX\(3rem\)/);
  assert.match(css, /\.flow-step\.is-entering \{\s*animation:\s*flow-step-in 500ms cubic-bezier\(0\.22, 1, 0\.36, 1\)/);
  assert.match(css, /\.flow-step\.is-leaving \{\s*animation:\s*flow-step-out 500ms cubic-bezier\(0\.22, 1, 0\.36, 1\)/);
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
