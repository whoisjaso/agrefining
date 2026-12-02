import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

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

function deployed(name) {
  return join(dist, name);
}

function outerSection(source, className) {
  const opening = new RegExp(`<section\\b[^>]*\\bclass=(?:"[^"]*\\b${className}\\b[^"]*"|'[^']*\\b${className}\\b[^']*')[^>]*>`, "i").exec(source);
  if (!opening || opening.index === undefined) return null;

  const sections = /<\/?section\b[^>]*>/gi;
  sections.lastIndex = opening.index;
  let depth = 0;
  let tag;
  while ((tag = sections.exec(source))) {
    if (tag[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) {
        return {
          html: source.slice(opening.index, sections.lastIndex),
          start: opening.index,
          end: sections.lastIndex
        };
      }
    } else {
      depth += 1;
    }
  }
  return null;
}

function heroAnchors(hero) {
  return [...hero.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, attributes, content]) => ({
    classes: (attributes.match(/\bclass=(["'])(.*?)\1/)?.[2] || "").split(/\s+/),
    href: attributes.match(/\bhref=(["'])(.*?)\1/)?.[2],
    text: content.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim()
  }));
}

function homepageHero() {
  const home = readFileSync(deployed("index.html"), "utf8");
  const hero = outerSection(home, "lux-hero");
  assert.ok(hero, "the generated homepage must contain the complete light hero");
  return { home, hero: hero.html, heroEnd: hero.end };
}

test("the hero boundary includes nested sections before locating the following intake form", () => {
  const fixture = '<section class="atelier-hero"><section><form class="intake-panel"></form></section><p>Hero proof</p></section><form class="intake-panel"></form>';
  const hero = outerSection(fixture, "atelier-hero");

  assert.ok(hero);
  assert.equal(fixture.indexOf('<form class="intake-panel">', hero.end), hero.end);
});

test("the deployable homepage hero states the approved V2 value proposition", () => {
  const { hero } = homepageHero();

  assert.match(hero, /<h1 id="hero-title">Houston Gold and Silver Buyer, Valued Precisely\.<\/h1>/);
});

test("the deployable homepage hero presents its single approved action", () => {
  const { hero } = homepageHero();
  const anchors = heroAnchors(hero);
  const primary = anchors.find((anchor) => anchor.href === "/sell?intent=pickup");

  assert.ok(primary, "the primary pickup CTA must be an anchor that lands on the pickup form");
  assert.ok(primary.classes.includes("button"), "the primary pickup CTA must use the shared button class");
  assert.ok(primary.classes.includes("button-primary"), "the primary pickup CTA must use the primary button class");
  assert.equal(primary.text, "Get Paid for Gold and Silver");
  assert.equal(anchors.filter((anchor) => anchor.classes.includes("button")).length, 1, "the minimal hero carries exactly one button");
});

// Jason, Dec 2, 2026: the original process film is back in the first screen, framed light, with an eager poster.
test("the deployable homepage hero frames the film with an eager poster and two deferred video layers", () => {
  const { hero } = homepageHero();
  assert.match(hero, /<div class="lux-film" data-lux-film>/);
  assert.match(hero, /<img src="\/images\/ag-refining-process-01-pile-poster\.webp" alt="" width="1920" height="1080" fetchpriority="high">/);
  assert.equal((hero.match(/<video class="cinematic-hero-video"[^>]*preload="none"/g) || []).length, 2);
  assert.doesNotMatch(hero, /loading="lazy"/);
});

test("the deployable homepage keeps its supported proof points in the band below the hero", () => {
  const { hero } = homepageHero();
  const requiredProof = ["Houston-Based", "Free Pickup", "On-Site Weighing", "Weigh and Pay in One Visit"];
  const ledger = readFileSync(join(dist, "index.html"), "utf8").match(/<div class="trust-ledger">[\s\S]*?<\/div>\s*<\/div>/)?.[0] || "";

  assert.doesNotMatch(hero, /hero-proof-rail/, "the hero stays minimal");
  for (const proof of requiredProof) {
    assert.match(ledger, new RegExp(`>\\s*${proof}\\s*<`));
  }
});

test("the What Are You Selling? picture answers begin after the closing homepage hero", () => {
  const { home, heroEnd } = homepageHero();
  const tilesStart = home.indexOf('<section class="section metal-select"');
  assert.ok(tilesStart > heroEnd, "the picture answers follow the closing hero section");
});

test("the generated homepage removes all assay-stage enhancement markup", () => {
  const home = readFileSync(deployed("index.html"), "utf8");

  assert.doesNotMatch(home, /data-assay-stage/);
  assert.doesNotMatch(home, /assay-canvas-host/);
  assert.doesNotMatch(home, /assay-fallback/);
});

test("the homepage omits the redundant material guide while internal pages retain it", () => {
  const home = readFileSync(deployed("index.html"), "utf8");
  const materials = readFileSync(deployed("accepted-materials/index.html"), "utf8");

  assert.doesNotMatch(home, /<details class="material-guide">/);
  assert.match(materials, /<details class="material-guide">/);
});

test("the shared site script does not boot the retired assay scene", () => {
  const site = readFileSync(join(root, "src", "site.js"), "utf8");

  assert.doesNotMatch(site, /import\(\s*["']\/assay-scene\.js(?:[?"'])/);
  assert.doesNotMatch(site, /querySelector\(\s*["']\[data-assay-stage\]["']\s*\)/);
});

test("the permanent hero poster decodes at its first-paint dimensions within budget", async () => {
  const name = "ag-refining-process-01-pile-poster.webp";
  const path = join(root, "images", name);
  assert.ok(existsSync(path), `${name} is missing`);
  const metadata = await sharp(path).metadata();
  assert.equal(metadata.width, 1920, `${name} width`);
  assert.equal(metadata.height, 1080, `${name} height`);
  assert.ok(statSync(path).size <= 300 * 1024, `${name} exceeds the 300 KiB first-paint budget`);
});

test("the first-paint hero render decodes at its dimensions within budget", async () => {
  for (const [name, width, height, budget] of [["hero-home-1600.webp", 1600, 1000, 300], ["hero-home-mobile-800.webp", 800, 600, 120]]) {
    const path = join(root, "assets", "v3", name);
    assert.ok(existsSync(path), `${name} is missing`);
    const metadata = await sharp(path).metadata();
    assert.equal(metadata.width, width, `${name} width`);
    assert.equal(metadata.height, height, `${name} height`);
    assert.ok(statSync(path).size <= budget * 1024, `${name} exceeds the ${budget} KiB first-paint budget`);
  }
});

test("build output keeps authoring state private and retains the 60-document route contract", () => {
  const files = walk(dist);
  const html = files.filter((path) => path.endsWith(".html") && !isPrivateApp(path));
  assert.equal(html.length, 60);
  assert.ok(existsSync(join(root, "assets", "material-masters")), "committed source masters must remain available to authors");
  assert.equal(existsSync(join(dist, "assets", "material-masters")), false, "source masters must not be published");

  const deployableText = files
    .filter((path) => /\.(?:html|css|js)$/.test(path))
    .map((path) => `${relative(dist, path)}\n${readFileSync(path, "utf8")}`)
    .join("\n");
  assert.doesNotMatch(deployableText, /\.img2threejs/);
});
