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
  const hero = outerSection(home, "atelier-hero");
  assert.ok(hero, "the generated homepage must contain the complete outer atelier hero");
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

  assert.match(hero, /<h1>Houston Gold and Silver Buyer, Valued Precisely\.<\/h1>/);
});

test("the deployable homepage hero presents its single approved action", () => {
  const { hero } = homepageHero();
  const anchors = heroAnchors(hero);
  const primary = anchors.find((anchor) => anchor.href === "/sell?intent=pickup");

  assert.ok(primary, "the primary pickup CTA must be an anchor that lands on the pickup form");
  assert.ok(primary.classes.includes("button"), "the primary pickup CTA must use the shared button class");
  assert.ok(primary.classes.includes("button-primary"), "the primary pickup CTA must use the primary button class");
  assert.equal(primary.text, "Get Paid for Gold and Silver");
  const actions = anchors.filter((anchor) => anchor.classes.includes("button"));
  assert.equal(actions.length, 1, "the minimal hero carries exactly one action");
  assert.equal(anchors.length, 1, "the button is the only link in the hero");
});

test("the deployable homepage hero uses a permanent cinematic poster and two deferred video layers", () => {
  const { hero } = homepageHero();
  const posters = hero.match(/<picture class="cinematic-hero-poster"[\s\S]*?<\/picture>/g) || [];
  const stacks = hero.match(/<div class="cinematic-hero-video-stack"[\s\S]*?<\/div>/g) || [];

  assert.equal(posters.length, 1, "the hero must contain exactly one cinematic poster");
  assert.match(posters[0], /<source media="\(max-width: 767px\), \(orientation: portrait\)" srcset="\/images\/ag-refining-process-01-pile-poster-mobile\.webp" width="540" height="960">/, "phones and portrait viewports must get the 540x960 portrait poster, not the desktop asset");
  assert.match(posters[0], /<img src="\/images\/ag-refining-process-01-pile-poster\.webp" alt="Tarnished silver chains, rings, coins and a spoon gathered on dark cloth" width="1920" height="1080" fetchpriority="high">/);
  assert.equal(stacks.length, 1, "the hero must contain one cinematic video stack");
  const videos = stacks[0].match(/<video class="cinematic-hero-video"[\s\S]*?<\/video>/g) || [];
  assert.equal(videos.length, 2, "the hero must contain exactly two video layers");
  for (const video of videos) {
    // Exact codecs let a browser that cannot decode VP9 (older iPhones) skip straight to the H.264 MP4.
    assert.match(video, /<source data-video-format="webm" type='video\/webm; codecs="vp9"'>/);
    assert.match(video, /<source data-video-format="mp4" type='video\/mp4; codecs="avc1\.64001F"'>/);
    assert.doesNotMatch(video, /<source[^>]*\bsrc=/);
  }
  assert.doesNotMatch(hero, /\/assets\/ag-refining-hero-v2-[^"']+\.webp/);
});

test("the deployable homepage follows the hero with the live price strip and asks no question", () => {
  const { home, hero, heroEnd } = homepageHero();

  assert.doesNotMatch(hero, /hero-proof-rail/, "the hero stays minimal");
  assert.doesNotMatch(home, /class="trust-ledger"|class="intake-panel"/, "the proof band and the inline form are off the home page");
  const spot = home.indexOf('id="spot"');
  assert.ok(spot > heroEnd && home.indexOf('id="metals-title"') > spot, "the price strip, then the metals, follow the hero");
  assert.doesNotMatch(home, /home-who|Who Are You Selling For/, "Home asks no question; the questions live in the sell portal");
});

test("the generated homepage removes all assay-stage enhancement markup", () => {
  const home = readFileSync(deployed("index.html"), "utf8");

  assert.doesNotMatch(home, /data-assay-stage/);
  assert.doesNotMatch(home, /assay-canvas-host/);
  assert.doesNotMatch(home, /assay-fallback/);
});

test("no page carries the floating material guide", () => {
  const home = readFileSync(deployed("index.html"), "utf8");
  const materials = readFileSync(deployed("accepted-materials/index.html"), "utf8");

  assert.doesNotMatch(home, /<details class="material-guide">/);
  assert.doesNotMatch(materials, /<details class="material-guide">/);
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

test("build output keeps authoring state private and includes the blog among 62 indexable pages", () => {
  const files = walk(dist);
  const html = files.filter((path) => path.endsWith(".html") && !isPrivateApp(path));
  const noindex = path => /<meta name="robots" content="noindex/i.test(readFileSync(path, "utf8"));
  const indexable = html.filter(path => !noindex(path));
  assert.equal(indexable.length, 62);
  assert.ok(indexable.includes(join(dist, "blogs", "index.html")));
  assert.deepEqual(html.filter(noindex).map(path => relative(dist, path).replaceAll("\\", "/")).sort(),
    ["404.html", "account/index.html", "resenas/index.html", "reviews/index.html", "sell/index.html", "vender/index.html"]);
  assert.ok(noindex(join(dist, "owner", "index.html")));
  assert.ok(existsSync(join(root, "assets", "material-masters")), "committed source masters must remain available to authors");
  assert.equal(existsSync(join(dist, "assets", "material-masters")), false, "source masters must not be published");

  const deployableText = files
    .filter((path) => /\.(?:html|css|js)$/.test(path))
    .map((path) => `${relative(dist, path)}\n${readFileSync(path, "utf8")}`)
    .join("\n");
  assert.doesNotMatch(deployableText, /\.img2threejs/);
});
