import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");
const assets = join(root, "assets");
const css = readFileSync(join(root, "src", "style.css"), "utf8");

// Media v2: every card slot with an approved still reads from assets/v2. The X-ray film slot has no
// v2 file, so it keeps its earlier image.
const materialManifest = {
  "silver-oxide-watch-battery-recycling-houston": "v2/material-watch-batteries",
  "scrap-silver-buyer-houston": "v2/material-scrap-silver",
  "scrap-silver-jewelry": "v2/material-scrap-jewelry",
  "sell-silver-coins-houston": "v2/material-coins",
  "sell-silver-bars-houston": "v2/material-silver-bars",
  "silver-flatware-buyer-houston": "v2/material-sterling-flatware",
  "industrial-silver-scrap": "v2/material-industrial-silver",
  "electronics-silver-recovery": "v2/material-electronics",
  "silver-flake-buyer-houston": "v2/material-silver-flake",
  "silver-solder-buyer-houston": "v2/material-silver-solder",
  "laboratory-silver-buyer-houston": "v2/material-lab-silver",
  "industrial-x-ray-silver-recycling": "v2/material-industrial-ndt",
  "medical-x-ray-recycling": "v2/material-medical-xray",
  "dental-scrap-buyer-houston": "v2/material-dental-scrap",
  "x-ray-recycling-services-houston": "material-xray-film",
  "jewelry-store-silver-recycling-houston": "v2/material-scrap-jewelry"
};

const homeMaterials = [
  ["scrap-silver-jewelry", "v2/material-scrap-jewelry"],
  ["industrial-x-ray-silver-recycling", "v2/material-industrial-ndt"],
  ["sell-silver-coins-houston", "v2/material-coins"],
  ["silver-oxide-watch-battery-recycling-houston", "v2/material-watch-batteries"],
  ["medical-x-ray-recycling", "v2/material-medical-xray"],
  ["silver-flatware-buyer-houston", "v2/material-sterling-flatware"]
];

function routeHtml(route) {
  return readFileSync(join(dist, route, "index.html"), "utf8");
}

function cardForRoute(html, route) {
  const escapedRoute = route.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const card = html.match(new RegExp(`<a class="[^\"]*(?:taxonomy-card|material-row)[^\"]*" href="/${escapedRoute}"[\\s\\S]*?</a>`))?.[0];
  assert.ok(card, `missing editorial card for /${route}`);
  return card;
}

function assertResponsiveImage(markup, basename, { lazy }) {
  assert.match(markup, new RegExp(`src="/assets/${basename}-1280\\.webp"`));
  assert.match(markup, new RegExp(`srcset="/assets/${basename}-800\\.webp 800w, /assets/${basename}-1280\\.webp 1280w"`));
  assert.match(markup, /sizes="[^\"]+"/);
  assert.match(markup, /width="1280" height="960"/);
  assert.match(markup, /style="--material-focus:[^\"]+"/);
  if (lazy) assert.match(markup, /loading="lazy"/);
  else {
    assert.doesNotMatch(markup, /loading="lazy"/);
    assert.match(markup, /fetchpriority="high"/);
  }
}

test("all 16 material destinations use the intended responsive image mapping", () => {
  assert.equal(Object.keys(materialManifest).length, 16);
  for (const [route, basename] of Object.entries(materialManifest)) {
    const hero = routeHtml(route).match(/<figure class="service-visual[^>]*>[\s\S]*?<\/figure>/)?.[0] || "";
    assertResponsiveImage(hero, basename, { lazy: false });
  }
});

test("the material taxonomy renders 16 lazy responsive cards with route-specific focal positions", () => {
  const taxonomy = routeHtml("accepted-materials");
  for (const [route, basename] of Object.entries(materialManifest)) {
    assertResponsiveImage(cardForRoute(taxonomy, route), basename, { lazy: true });
  }
});

// Light Atelier: the home page shows the metals as bright renders ("What Are You Selling?"). The six material
// pages stay one tap away as light text links, with no dark photographs on the home page.
test("homepage material links are light text cards that open each material page", () => {
  const home = readFileSync(join(dist, "index.html"), "utf8");
  const section = home.match(/<section class="section material-links-section"[\s\S]*?<\/section>/)?.[0] || "";
  assert.equal((section.match(/class="material-link"/g) || []).length, 6);
  for (const [route] of homeMaterials) assert.match(section, new RegExp(`<a class="material-link" href="/${route}">`));
  assert.doesNotMatch(section, /<img|<picture/, "no photographs in the material links");
  assert.doesNotMatch(home, /\/assets\/v2\/material-/, "the home page carries no dark material stills");
  assert.match(css, /\.material-links\s*\{[^}]*display:\s*grid/s);
});

test("every consumed material derivative is a nonempty exact 4:3 WebP", async () => {
  const basenames = [...new Set(Object.values(materialManifest))];
  for (const basename of basenames) {
    for (const [suffix, width, height] of [["1280", 1280, 960], ["800", 800, 600]]) {
      const path = join(assets, `${basename}-${suffix}.webp`);
      assert.ok(statSync(path).size > 0, `${basename}-${suffix}.webp must be nonempty`);
      const metadata = await sharp(path).metadata();
      assert.deepEqual(
        { format: metadata.format, width: metadata.width, height: metadata.height },
        { format: "webp", width, height },
        `${basename}-${suffix}.webp must be an exact 4:3 WebP`
      );
    }
  }
});

test("material routes do not consume obsolete filenames", () => {
  const materialHtml = [
    readFileSync(join(dist, "index.html"), "utf8").match(/<section class="section material-editorial">[\s\S]*?<\/section>/)?.[0] || "",
    routeHtml("accepted-materials"),
    ...Object.keys(materialManifest).map((route) => routeHtml(route).match(/<figure class="service-visual[^>]*>[\s\S]*?<\/figure>/)?.[0] || "")
  ].join("\n");
  const obsolete = [
    /material-[^\"']+-mobile\.webp/,
    /material-commercial-scrap-/,
    /material-industrial-xray-/,
    /material-laboratory-silver-/,
    /material-silver-coins-/,
    /material-silver-jewelry-/,
    /material-sterling-hollowware-/,
    /material-watch-batteries-real-/,
    /width="1280" height="819"/
  ];
  for (const pattern of obsolete) assert.doesNotMatch(materialHtml, pattern);
});
