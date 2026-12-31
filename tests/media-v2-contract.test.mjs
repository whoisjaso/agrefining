import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");
const page = (route) => readFileSync(join(dist, route, "index.html"), "utf8");

test("every Media v2 file a page references exists in the build", () => {
  const routes = ["", "about", "how-it-works", "contact", "espanol", "faq", "sell", "vender", "service-areas", "accepted-materials", "guides/how-silver-is-valued"];
  for (const route of routes) {
    for (const [, file] of page(route).matchAll(/\/assets\/(v2\/[a-z0-9-]+\.(?:webp|jpg))/g)) {
      assert.ok(existsSync(join(dist, "assets", file)), `${route || "home"}: missing ${file}`);
    }
  }
  assert.ok(!existsSync(join(dist, "assets", "v2", "MAP.md")), "the mapping note is not published");
});

test("inner pages carry one short dark hero and preload only that image", () => {
  for (const [route, base] of [["about", "hero-about"], ["how-it-works", "hero-how-it-works"], ["contact", "hero-contact"], ["espanol", "hero-espanol"]]) {
    const html = page(route);
    assert.match(html, /<section class="page-hero page-hero-art page-intro[^"]*">/);
    assert.match(html, new RegExp(`<picture class="page-hero-backdrop"><source media="\\(max-width: 700px\\)" srcset="/assets/v2/${base}-mobile-720\\.webp 720w, /assets/v2/${base}-mobile\\.webp 1080w" sizes="100vw" width="1080" height="1920"><img src="/assets/v2/${base}-1600\\.webp" srcset="/assets/v2/${base}-1600\\.webp 1600w, /assets/v2/${base}-2400\\.webp 2400w" sizes="100vw" alt="[^"]+" width="1600" height="900" fetchpriority="high"`));
    const preloads = html.match(/<link rel="preload" as="image"[^>]*>/g) || [];
    assert.equal(preloads.length, 2, `${route}: one preload per breakpoint, for the hero only`);
    assert.ok(preloads.every((tag) => tag.includes(`/assets/v2/${base}-`)));
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
  }
  const css = readFileSync(join(dist, "style.css"), "utf8");
  assert.match(css, /\.page-hero-art::before \{[^}]*linear-gradient/, "a scrim keeps the words readable over the still");
});

test("guide, FAQ and pay-step stills are lazy with explicit sizes and a srcset", () => {
  // The four metal guides added in Phase II carry no still: there is no approved picture for them yet.
  const withoutStill = ["guides/where-to-sell-silver-oxide-batteries-houston", "guides/how-silver-oxide-batteries-are-valued", "guides/where-to-sell-gold-in-houston", "guides/where-to-sell-silver-in-houston", "guides/selling-dental-gold-houston", "guides/selling-silver-coins-houston-questions", "guides/selling-gold-and-silver-jewelry-houston", "guides/selling-sterling-flatware-houston-questions", "guides/selling-platinum-and-palladium-houston", "guides/selling-jeweler-sweeps-houston", "guides/gold-karats-and-purity-marks", "guides/gold-spot-price-vs-purchase-offer", "guides/selling-inherited-gold-jewelry-houston", "guides/platinum-vs-palladium"];
  assert.equal(readdirGuides().length, 24);
  for (const route of withoutStill) assert.doesNotMatch(page(route), /page-header-art/, `${route}: no borrowed still`);
  const guides = readdirGuides().filter((route) => !withoutStill.includes(route));
  assert.equal(guides.length, 10);
  for (const route of [...guides, "faq"]) {
    const html = page(route);
    const figure = html.match(/<figure class="page-header-art">[\s\S]*?<\/figure>/)?.[0] || "";
    assert.match(figure, /<img src="\/assets\/v2\/[a-z-]+-1600\.webp" srcset="\/assets\/v2\/[a-z-]+-800\.webp 800w, \/assets\/v2\/[a-z-]+-1600\.webp 1600w" sizes="[^"]+" alt="[^"]+" width="1600" height="900" loading="lazy"/, `${route}: header still`);
    assert.doesNotMatch(html, /<link rel="preload" as="image"/, `${route}: nothing but the hero is ever preloaded`);
  }
  assert.match(page("how-it-works"), /<figure class="process-still"><img src="\/assets\/v2\/process-pay-1600\.webp"[^>]*width="1600" height="900" loading="lazy"/);
});

function readdirGuides() {
  const sitemap = readFileSync(join(dist, "sitemap.xml"), "utf8");
  return [...sitemap.matchAll(/<loc>https:\/\/www\.agrefining\.com\/(guides\/[^<]+)<\/loc>/g)].map(([, route]) => route);
}

test("link previews use the 1200x630 section cards", () => {
  const cases = [["", "og-default"], ["about", "og-default"], ["accepted-materials", "og-materials"], ["sell-silver-coins-houston", "og-materials"], ["industries", "og-industries"], ["hospital-silver-recycling", "og-industries"], ["service-areas", "og-areas"], ["silver-buyer-katy", "og-areas"], ["guides", "og-guides"], ["guides/how-silver-is-valued", "og-guides"]];
  for (const [route, card] of cases) {
    const html = page(route);
    const url = `https://www.agrefining.com/assets/v2/${card}-1200x630.jpg`;
    assert.ok(html.includes(`<meta property="og:image" content="${url}">`), `${route || "home"}: og:image`);
    assert.ok(html.includes(`<meta name="twitter:image" content="${url}">`), `${route || "home"}: twitter:image`);
    assert.ok(html.includes('<meta property="og:image:width" content="1200">') && html.includes('<meta property="og:image:height" content="630">'), `${route || "home"}: 1200x630`);
  }
});

test("the home film stays and its facility still is the v2 hero still", () => {
  const home = page("");
  assert.match(home, /cinematic-hero/, "the process film is still the hero");
  assert.doesNotMatch(home, /loop-flatware/);
  // The "We Come to Your Facility" band left the home page with the Dec 4 rebuild; the still remains the schema image.
  assert.doesNotMatch(home, /industrial-feature-picture/);
  assert.match(home, /"image":"https:\/\/www\.agrefining\.com\/assets\/v2\/hero-home-1600\.webp"|hero-home-1600\.webp/);
});

test("the Reviews page shows the same Google button for every star rating", () => {
  const reviewUrl = "https://search.google.com/local/writereview?placeid=ChIJMRKZYGKXQIYRloXurhXnxbc";
  for (const [route, heading, button, other, five, low] of [
    ["reviews", "Thank You for Selling With Us.", "Leave a Google Review", "/resenas", "Ooh, a five! You just made Dennis's day.", "Ouch, we hear you. Tell Google what happened so we can fix it."],
    ["resenas", "Gracias Por Vender Con Nosotros.", "Deje Una Reseña En Google", "/reviews", "¡Uy, cinco! Le alegró el día a Dennis.", "Ay, le escuchamos. Cuéntele a Google qué pasó para que podamos arreglarlo."]
  ]) {
    const html = page(route);
    const section = html.match(/<section class="thanks">[\s\S]*?<\/section>/)?.[0] || "";
    assert.ok(section, `${route}: missing the thank-you section`);
    assert.match(html, /<meta name="robots" content="noindex,follow">/);
    assert.doesNotMatch(html, /class="site-header"|class="footer"|mobile-actions|data-nav-toggle/, `${route}: no site chrome`);
    assert.match(section, new RegExp(`<h1>${heading.replace(/\./g, "\\.")}</h1>`));

    // Five stars, each a labelled radio with its own line. One and two stars share a line.
    const stars = [...section.matchAll(/<label class="thanks-star"><input class="visually-hidden" type="radio" name="stars" value="(\d)" data-line="([^"]+)">/g)];
    assert.deepEqual(stars.map(([, value]) => value), ["1", "2", "3", "4", "5"]);
    assert.equal(stars[4][2], five);
    assert.equal(stars[0][2], low);
    assert.equal(stars[1][2], low);
    assert.match(section, /<fieldset class="thanks-stars" data-review-stars hidden>\s*<legend class="visually-hidden">/);
    assert.match(section, /<p class="thanks-bubble" data-review-bubble role="status" aria-live="polite"><\/p>/);

    // No gating: one button, always in the page, never hidden, the same Google link for every rating.
    const buttons = section.match(/<a class="button[^>]*>/g) || [];
    assert.equal(buttons.length, 1, `${route}: exactly one review button`);
    assert.ok(section.includes(`<a class="button thanks-button" href="${reviewUrl}" rel="noopener" data-review-link>${button} <span`), `${route}: the button goes to Google`);
    assert.doesNotMatch(buttons[0], /hidden|data-rating|data-min/, `${route}: the button is never hidden or tied to a rating`);
    assert.doesNotMatch(section, /<form\b|action=|mailto:|feedback|privad|private/i, `${route}: low ratings are not sent anywhere private`);

    assert.doesNotMatch(section, /data-review-copy|thanks-chip|data-starter|Starter Line|Para Empezar/, `${route}: no starter-line chip`);
    assert.match(section, /href="tel:\+12818982719"/);
    assert.match(section, /href="sms:\+12818982719"/);
    assert.ok(section.includes(`href="${other}"`), `${route}: links to the other language`);
    assert.doesNotMatch(section, /\b5\.0\b|discount|gift|reward|descuento|regalo|gold|\boro\b|plated|\$\d/i, `${route}: no ratings shown, incentives, prices, plating or gold`);
  }
  const script = readFileSync(join(dist, "site.js"), "utf8");
  const stars = script.match(/function initializeReviewStars\(\) \{[\s\S]*?\n\}\n/)?.[0] || "";
  assert.ok(stars, "the stars are wired in site.js");
  assert.doesNotMatch(script, /data-review-copy|clipboard/, "nothing on the site writes to the clipboard");
  assert.doesNotMatch(stars, /fetch\(|sendBeacon|localStorage|data-review-link|\.href|location/, "the rating is never stored, sent, or used to change the Google button");
  const css = readFileSync(join(dist, "style.css"), "utf8");
  assert.match(css, /\.thanks-star\[data-on\] svg \{[^}]*fill:\s*#faf8f2;/, "stars fill warm white, not gold");
  const reduced = css.match(/@media \(prefers-reduced-motion: reduce\) \{\s*\.thanks-star svg \{[\s\S]*?\n\}\n/)?.[0] || "";
  assert.match(reduced, /\.thanks-stars-pill,\s*\.thanks-bubble\.is-shown::before \{\s*transition: none;/, "the pill and the tail do not animate under reduced motion");
  assert.match(reduced, /\.thanks-bubble\.is-popping \{\s*animation: none;/);
  // No box around a star: one pale pill wraps the chosen stars, and the bubble's tail follows the pick.
  assert.match(page("reviews"), /<span class="thanks-stars-pill" data-review-pill aria-hidden="true"><\/span>/);
  assert.match(css, /\.thanks-star:focus-within \{\s*outline: 0;/);
  assert.match(css, /\.thanks-star input:focus-visible \+ svg \{[^}]*outline: 1px solid/, "keyboard focus stays visible on the star itself");
  assert.match(css, /\.thanks-stars-pill \{[^}]*border-radius: 999px;[^}]*transition: width/);
  assert.match(css, /\.thanks-bubble\.is-shown::before \{[^}]*left: var\(--tail-x, 50%\);/);
  assert.match(stars, /setProperty\("--tail-x"/);
  const sitemap = readFileSync(join(dist, "sitemap.xml"), "utf8");
  assert.doesNotMatch(sitemap, /\/reviews<|\/resenas<|\/review</, "review pages stay out of the sitemap");
  const home = page("");
  assert.doesNotMatch(home.match(/<header[\s\S]*?<\/header>/)?.[0] || "", /\/reviews|\/resenas/, "not in the main nav");
  const stub = readFileSync(join(dist, "review.html"), "utf8");
  assert.match(stub, /<meta name="robots" content="noindex,nofollow">/);
  assert.match(stub, /http-equiv="refresh" content="0;url=(?:\/reviews|https:\/\/[^"]+)"/, "/review always lands somewhere useful");
});

test("silver-plated material is gone and its old address redirects", () => {
  assert.ok(!existsSync(join(dist, "silver-plated-materials-buyer-houston")), "the plated page is not built");
  const vercel = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"));
  assert.deepEqual(vercel.redirects.find(({ source }) => source === "/silver-plated-materials-buyer-houston"), { source: "/silver-plated-materials-buyer-houston", destination: "/accepted-materials", permanent: true });
  assert.deepEqual(vercel.redirects.find(({ source }) => source === "/r"), { source: "/r", destination: "/reviews", permanent: false });
  for (const file of ["sitemap.xml", "llms.txt", "llms-full.txt"]) {
    assert.doesNotMatch(readFileSync(join(dist, file), "utf8"), /silver-plated-materials-buyer-houston/, `${file} must not list the plated page`);
  }
  assert.doesNotMatch(page("sell"), /silver_plated|plateado|Silver-Plated/i, "no plated option in the form");
  assert.equal((page("accepted-materials").match(/plated/gi) || []).length, 1, "plate appears once, as a No row in the accepted metals table");
  assert.match(page("silver-flatware-buyer-houston"), /Plated flatware has only a thin layer of silver over another metal, so it is not something we buy\./);
  assert.match(page("guides/sterling-vs-silver-plate"), /AG Refining does not buy silver-plated items\./);
});

test("each city page names only its own city and links to no other city page", () => {
  const cityPages = { "houston-silver-buyer": "Houston", "silver-buyer-pearland": "Pearland", "silver-buyer-pasadena": "Pasadena", "silver-buyer-sugar-land": "Sugar Land", "silver-buyer-katy": "Katy", "silver-buyer-the-woodlands": "The Woodlands", "silver-buyer-conroe": "Conroe", "silver-buyer-hobby-airport": "Hobby", "silver-buyer-south-houston": "South Houston", "silver-buyer-clear-lake": "Clear Lake" };
  const others = ["Pearland", "Pasadena", "Sugar Land", "Katy", "Cypress", "Spring", "The Woodlands", "Conroe", "Humble", "Baytown", "League City", "Friendswood", "Missouri City", "Richmond", "Rosenberg", "Tomball", "Bellaire", "Deer Park", "La Porte", "Texas City", "Galveston", "Stafford", "Webster", "Nassau Bay", "Seabrook", "South Houston", "Clear Lake"];
  for (const [route, own] of Object.entries(cityPages)) {
    const html = page(route);
    const body = (html.match(/<body[\s\S]*<\/body>/)?.[0] || "").replace(/<script[\s\S]*?<\/script>/g, " ");
    const links = [...body.matchAll(/href="\/([a-z-]+)"/g)].map(([, href]) => href).filter((href) => href in cityPages && href !== route);
    assert.deepEqual(links, [], `${route}: links to another city page`);
    const text = body.replace(/<[^>]+>/g, " ");
    for (const city of others) {
      if (city === own) continue;
      assert.doesNotMatch(text, new RegExp(`\\b${city}\\b`), `${route}: names ${city}`);
    }
    assert.match(body, /href="\/accepted-materials"/, `${route}: keeps the materials link`);
    assert.match(body, /href="\/(?:sell|contact)[?"]/, `${route}: keeps a contact or sell link`);
  }
  const hub = page("service-areas");
  for (const route of Object.keys(cityPages).slice(0, 7)) assert.ok(hub.includes(`href="/${route}"`), `the hub still lists /${route}`);
});
