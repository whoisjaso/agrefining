// Contract for the search and AI-agent layer: one business record, one entity
// graph, honest dates, reciprocal language links and a Markdown copy per page.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { business, entityIds } from "../scripts/business.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const read = (path) => readFileSync(join(dist, path), "utf8");
const sitemap = read("sitemap.xml");
const entries = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, body]) => ({
  loc: /<loc>([^<]+)<\/loc>/.exec(body)[1],
  lastmod: /<lastmod>([^<]+)<\/lastmod>/.exec(body)?.[1],
  body
}));
const pages = entries.map((entry) => {
  const path = entry.loc.replace(business.url, "").replace(/^\//, "");
  return { ...entry, path, html: read(join(path, "index.html")) };
});
const graphOf = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  .flatMap(([, json]) => { const data = JSON.parse(json); return data["@graph"] || [data]; });
const decode = (text) => text.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

test("every indexed page has one canonical, a sized title and description, and the shop phone", () => {
  const titles = new Set();
  for (const { path, loc, html } of pages) {
    const canonicals = html.match(/<link rel="canonical" href="[^"]+">/g) || [];
    assert.equal(canonicals.length, 1, `${path}: one canonical`);
    assert.ok(canonicals[0].includes(`href="${loc}"`), `${path}: canonical matches the sitemap`);
    const title = decode(/<title>([\s\S]*?)<\/title>/.exec(html)[1]);
    const description = decode(/<meta name="description" content="([^"]*)">/.exec(html)[1]);
    assert.ok(title.length <= 70, `${path}: title is ${title.length} characters`);
    assert.ok(description.length >= 70 && description.length <= 200, `${path}: description is ${description.length} characters`);
    assert.ok(!titles.has(title), `${path}: duplicate title`);
    titles.add(title);
    assert.ok(html.includes(business.phone.display), `${path}: phone from the business record`);
    assert.ok(!/noindex/.test(/<meta name="robots" content="([^"]*)">/.exec(html)?.[1] || ""), `${path}: indexable`);
  }
});

test("the entity graph uses the same stable identifiers on every page", () => {
  for (const { path, html } of pages) {
    const graph = graphOf(html);
    const byId = (id) => graph.filter((node) => node["@id"] === id);
    const [organization] = byId(entityIds.organization);
    const [shop] = byId(entityIds.business);
    const [site] = byId(entityIds.website);
    assert.ok(organization && shop && site, `${path}: organization, business and website nodes`);
    assert.equal(byId(entityIds.business).length, 1, `${path}: one business node`);
    assert.equal(organization["@type"], "Organization");
    assert.equal(shop["@type"], "LocalBusiness");
    assert.equal(shop.name, business.name);
    assert.equal(shop.telephone, business.phone.e164);
    assert.equal(shop.address.streetAddress, business.address.street);
    assert.equal(shop.address.postalCode, business.address.postalCode);
    assert.equal(shop.geo.latitude, business.geo.latitude);
    assert.equal(shop.geo.longitude, business.geo.longitude);
    assert.equal(shop.parentOrganization["@id"], entityIds.organization);
    const types = graph.flatMap((node) => [].concat(node["@type"]));
    for (const banned of ["Product", "JewelryStore", "Store", "AggregateRating", "Review"]) {
      assert.ok(!types.includes(banned), `${path}: no ${banned} markup`);
    }
    assert.ok(!JSON.stringify(graph).includes("aggregateRating"), `${path}: no rating markup`);
  }
});

test("the sitemap carries real per-page dates and reciprocal language links", () => {
  const manifest = JSON.parse(readFileSync(join(root, "scripts/content/lastmod.json"), "utf8"));
  for (const { path, lastmod } of pages) {
    assert.match(lastmod, /^\d{4}-\d\d-\d\d$/, `${path}: lastmod`);
    assert.equal(lastmod, manifest[path || "/"]?.date, `${path}: lastmod comes from the content manifest`);
  }
  const home = pages.find(({ path }) => path === "");
  const spanish = pages.find(({ path }) => path === "espanol");
  for (const page of [home, spanish]) {
    for (const [lang, href] of [["en-US", `${business.url}/`], ["es-US", `${business.url}/espanol`], ["x-default", `${business.url}/`]]) {
      assert.ok(page.html.includes(`<link rel="alternate" hreflang="${lang}" href="${href}">`), `${page.path || "home"}: hreflang ${lang}`);
      assert.ok(page.body.includes(`hreflang="${lang}" href="${href}"`), `${page.path || "home"}: sitemap hreflang ${lang}`);
    }
  }
});

test("every indexed page has a Markdown copy and points to it", () => {
  for (const { path, html } of pages) {
    const file = path ? `${path}.md` : "index.md";
    assert.ok(html.includes(`<link rel="alternate" type="text/markdown" href="/${file}"`), `${path}: Markdown link`);
    assert.ok(existsSync(join(dist, file)), `${path}: ${file} exists`);
    const markdown = read(file);
    assert.match(markdown, /^# .+/, `${path}: starts with a heading`);
    assert.ok(markdown.includes(business.phone.display) && markdown.includes(business.address.street), `${path}: business facts`);
    assert.doesNotMatch(markdown, /<[a-z][^>]*>/i, `${path}: no HTML left in the Markdown`);
    assert.ok(markdown.length > 300, `${path}: has body text`);
  }
  for (const hidden of ["owner.md", "desk.md", "account.md", "sell.md", "404.md"]) {
    assert.ok(!existsSync(join(dist, hidden)), `${hidden} is not published`);
  }
});

test("robots.txt welcomes search, AI answer and AI training crawlers, keeps the API closed, and states the content signals", () => {
  const robots = read("robots.txt");
  for (const agent of ["Googlebot", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "ClaudeBot", "GPTBot"]) {
    assert.match(robots, new RegExp(`User-agent: ${agent}\\b`), agent);
  }
  assert.match(robots, /Disallow: \/api\//);
  assert.match(robots, /Sitemap: https:\/\/www\.agrefining\.com\/sitemap\.xml/);
  const signals = robots.match(/^Content-Signal: .+$/gm) || [];
  assert.ok(signals.length >= 1, "robots.txt carries a Content-Signal line");
  for (const line of signals) assert.equal(line, "Content-Signal: search=yes, ai-input=yes, ai-train=yes");
  assert.equal(signals.length, (robots.match(/^Allow: \/$/gm) || []).length, "every crawler group carries the same signal");
  assert.doesNotMatch(robots, /^Disallow: \/$/m, "no crawler is shut out of the whole site");
});

test("the llms files lead with gold, silver and platinum and say spot prices are not offers", () => {
  const llms = read("llms.txt");
  const order = ["## Gold", "## Silver", "## Platinum and palladium", "## Commercial and industrial"].map((heading) => llms.indexOf(heading));
  assert.ok(order.every((index) => index > 0), "all four material sections");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "gold, silver, platinum, commercial in that order");
  assert.match(llms, /not (?:purchase )?offers/i);
  assert.ok(llms.includes(business.phone.display) && llms.includes(business.address.street));
});

test("the live price strip names a failure state and never passes spot off as an offer", () => {
  const home = read("index.html");
  const strip = home.slice(home.indexOf('data-spot-bar'), home.indexOf("</section>", home.indexOf('data-spot-bar')));
  assert.match(strip, /data-state="loading"/);
  assert.match(strip, /data-spot-off data-message="Market pricing is temporarily unavailable\. Contact AG Refining for a current evaluation:"[^>]* hidden><\/p>/, "the failure sentence is not page text until the strip is really unavailable");
  assert.doesNotMatch(strip.replace(/<[^>]+>/g, " "), /Loading|Cargando|temporarily unavailable|Live Market/, "served text never says loading, live or unavailable");
  assert.match(strip, /<p class="shell spot-note">Spot prices are market reference prices, not purchase offers\./);
  assert.match(strip, /<noscript>/);
  const script = readFileSync(join(root, "src/site.js"), "utf8");
  for (const state of ["live", "delayed", "cached", "off", "loading"]) assert.match(script, new RegExp(`return (?:settled \\? )?"${state}"|"${state}"`), state);
  assert.match(script, /WATCHDOG_MS = 8000/, "loading is bounded");
  assert.match(script, /stale=ok/);
});
