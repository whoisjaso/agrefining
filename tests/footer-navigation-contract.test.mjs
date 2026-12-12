import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");
const css = readFileSync(join(dist, "style.css"), "utf8");

const footerGroups = [
  ["What We Buy", [
    ["All Materials", "/accepted-materials"],
    ["Gold", "/gold-buyer-houston"],
    ["Silver Coins", "/sell-silver-coins-houston"],
    ["Sterling and Flatware", "/silver-flatware-buyer-houston"],
    ["Dental Scrap", "/dental-scrap-buyer-houston"]
  ]],
  ["Company", [
    ["How It Works", "/how-it-works"],
    ["Our Story", "/about"],
    ["Industries", "/industries"],
    ["Service Areas", "/service-areas"],
    ["FAQ", "/faq"]
  ]],
  ["Contact", [
    ["Get Paid for Gold and Silver", "/sell?intent=pickup"],
    ["(281) 898-2719", "tel:+12818982719"],
    ["dennis@agrefining.com", "mailto:dennis@agrefining.com"],
    ["Site Index", "/sitemap"],
    ["Privacy", "/privacy"]
  ]]
];

// The Buy Desk at /desk and the owner dashboard at /owner are private apps with their own tests, not public pages.
// The Buy Desk is a private app, and review.html is a bare redirect stub for the counter card.
const isPrivateApp = (path) => /[\\/]dist[\\/](?:desk[\\/]|owner[\\/]|review\.html$)/.test(path);

function walk(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

function textContent(html) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function footerOf(html) {
  return html.match(/<footer class="footer"[\s\S]*?<\/footer>/)?.[0] || "";
}

function anchorsOf(html) {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, attributes, contents]) => ({
    href: attributes.match(/\bhref="([^"]+)"/)?.[1] || "",
    text: textContent(contents)
  }));
}

const documents = walk(dist)
  .filter((path) => path.endsWith(".html") && !isPrivateApp(path))
  .sort()
  .map((path) => [relative(dist, path), readFileSync(path, "utf8")]);
// The standalone sell portal has no header or footer by design.
const englishDocuments = documents.filter(([, html]) => /<html lang="en">/.test(html) && !/class="portal-page"/.test(html));
// The last link sits in the footer address line (street, city, phone as text, then Contact and Hours).
const expectedLinks = [["AG Refining", "/"], ...footerGroups.flatMap(([, links]) => links), ["Contact and Hours", "/contact"]];

test("every English footer is the same short set of links, with Service Areas as one link", () => {
  for (const [name, html] of englishDocuments) {
    const footer = footerOf(html);
    assert.ok(footer, `${name}: missing footer`);
    assert.deepEqual(anchorsOf(footer).map(({ href }) => href), expectedLinks.map(([, href]) => href), `${name}: footer routes changed`);
    assert.deepEqual(anchorsOf(footer).map(({ text }) => text), expectedLinks.map(([label]) => label), `${name}: footer labels changed`);
    assert.ok(anchorsOf(footer).length <= 17, `${name}: the footer stays short`);
  }
});

test("footer columns are collapsed native disclosures with accessible navigation labels", () => {
  const home = readFileSync(join(dist, "index.html"), "utf8");
  const footer = footerOf(home);
  const groups = [...footer.matchAll(/<details class="footer-group">([\s\S]*?)<\/details>/g)].map((match) => match[1]);
  assert.equal(groups.length, footerGroups.length);
  assert.doesNotMatch(footer, /<details class="footer-group"\s+open>/);

  for (const [index, [label, expected]] of footerGroups.entries()) {
    const group = groups[index];
    assert.match(group, new RegExp(`<summary>${label.replace(" and ", " (?:And|and|&amp;) ")}<\\/summary>`));
    assert.match(group, new RegExp(`<nav\\b[^>]*aria-label="Footer ${label}"[^>]*>`));
    assert.deepEqual(anchorsOf(group).map(({ href }) => href), expected.map(([, href]) => href));
  }
});

test("responsive footer styles keep desktop columns and mobile disclosure targets", () => {
  assert.match(css, /\.footer-navigation\s*\{[^}]*display:\s*grid[^}]*grid-template-columns:\s*repeat\(3,/s);
  assert.match(css, /\.footer-group\s*>\s*\.footer-links\s*\{[^}]*display:\s*grid/s);
  assert.match(css, /@media\s*\(max-width:\s*700px\)[\s\S]*?\.footer-navigation\s*\{[^}]*grid-template-columns:\s*1fr/s);
  assert.match(css, /@media\s*\(max-width:\s*700px\)[\s\S]*?\.footer-group:not\(\[open\]\)\s*>\s*\.footer-links\s*\{[^}]*display:\s*none/s);
  assert.match(css, /@media\s*\(max-width:\s*700px\)[\s\S]*?\.footer-group\s*>\s*summary\s*\{[^}]*min-height:\s*44px/s);
});

test("Spanish footer preserves localized contact actions and identifies English route links", () => {
  const spanish = readFileSync(join(dist, "espanol", "index.html"), "utf8");
  const footer = footerOf(spanish);
  assert.deepEqual(anchorsOf(footer).map(({ text }) => text), [
    "AG Refining",
    "Todos los Materiales en ingles",
    "Oro en ingles",
    "Monedas de Plata en ingles",
    "Plata de Ley y Cubiertos en ingles",
    "Material Dental en ingles",
    "Cómo funciona en ingles",
    "Nuestra historia en ingles",
    "Industrias en ingles",
    "Áreas de Servicio en ingles",
    "Preguntas Frecuentes en ingles",
    "Reciba Pago Por Su Oro Y Plata",
    "(281) 898-2719",
    "dennis@agrefining.com",
    "Índice del Sitio en ingles",
    "Privacidad en ingles",
    "Contacto y horario en ingles"
  ]);
  assert.deepEqual(
    [...footer.matchAll(/<nav\b[^>]*aria-label="([^"]+)"/g)].map((match) => match[1]),
    [
      "Navegación del pie de página: Qué Compramos",
      "Navegación del pie de página: Empresa",
      "Navegación del pie de página: Contacto"
    ]
  );
  assert.match(footer, />Reciba Pago Por Su Oro Y Plata<\/a>/);
  assert.match(footer, /href="\/vender"/);
  assert.doesNotMatch(footer, /href="\/contact\?intent=pickup"/);
  for (const anchor of footer.matchAll(/<a\b([^>]*)>/g)) {
    const attributes = anchor[1];
    const href = attributes.match(/\bhref="([^"]+)"/)?.[1] || "";
    if (href.startsWith("/") && href !== "/espanol") {
      assert.match(attributes, /\bhreflang="en"/, `${href} must identify its English destination`);
    }
  }
});
