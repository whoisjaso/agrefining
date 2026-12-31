import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { posts } from "./content/blogs.mjs";
import { escapeHtml, renderReviewForm } from "../src/review-form.mjs";
import { guides, guidesPublished, pendingPages, dennisConfirmed } from "./content/guides.mjs";
import { areaPages, localServiceAreas } from "./content/areas.mjs";
import { business, entityIds } from "./business.mjs";
import { htmlToMarkdown, markdownPath } from "./markdown.mjs";
import { metadata } from "./content/metadata.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const out = join(root, "dist");

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "assets"), { recursive: true });
const sourceMasters = join(root, "assets", "material-masters");
cpSync(join(root, "assets"), join(out, "assets"), {
  recursive: true,
  filter: (source) => source !== sourceMasters && !source.startsWith(`${sourceMasters}/`) && !source.endsWith(".md")
});
mkdirSync(join(out, "videos"), { recursive: true });
cpSync(join(root, "assets", "favicon.ico"), join(out, "favicon.ico"));
cpSync(join(root, "videos"), join(out, "videos"), { recursive: true });
mkdirSync(join(out, "images"), { recursive: true });
cpSync(join(root, "images"), join(out, "images"), { recursive: true });
cpSync(join(root, "src", "style.css"), join(out, "style.css"));
cpSync(join(root, "src", "site.js"), join(out, "site.js"));
cpSync(join(root, "src", "home-header-reveal.js"), join(out, "home-header-reveal.js"));
cpSync(join(root, "src", "home-loader.js"), join(out, "home-loader.js"));
cpSync(join(root, "src", "materials-disclosure.js"), join(out, "materials-disclosure.js"));
cpSync(join(root, "src", "cinematic-hero-video.js"), join(out, "cinematic-hero-video.js"));
mkdirSync(join(out, "assets", "vendor"), { recursive: true });
cpSync(join(root, "node_modules", "three", "build", "three.module.min.js"), join(out, "assets", "vendor", "three.module.min.js"));
cpSync(join(root, "node_modules", "three", "build", "three.core.min.js"), join(out, "assets", "vendor", "three.core.min.js"));
cpSync(join(root, "node_modules", "three", "LICENSE"), join(out, "assets", "vendor", "three.LICENSE.txt"));
cpSync(join(root, "src", "assay-scene.js"), join(out, "assay-scene.js"));

// Vercel serves the site on the www host and 308-redirects the apex there, so
// every canonical, sitemap entry, and schema URL must use the www host or
// search engines see a canonical that redirects.
// Business facts (name, address, phone, hours, map pin) live in scripts/business.mjs.
const siteUrl = business.url;
const siteName = business.name;
const firstPublished = business.firstPublished;

// Real last-modified dates, one per page. scripts/content/lastmod.json keeps
// a fingerprint of each page's title, description and <main> markup with the
// date that content last changed. A build that finds a different fingerprint
// stamps the page with the build date and rewrites the file, so commit it with
// the change. Header, footer and style changes do not move a page's date.
const lastmodFile = join(root, "scripts", "content", "lastmod.json");
const lastmodManifest = existsSync(lastmodFile) ? JSON.parse(readFileSync(lastmodFile, "utf8")) : {};
const buildDate = process.env.AG_CONTENT_DATE
  || new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
let lastmodDirty = false;
const pageDates = new Map();
function pageLastmod(path, html) {
  const title = /<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? "";
  const description = /<meta name="description" content="([^"]*)">/.exec(html)?.[1] ?? "";
  const main = /<main id="main">([\s\S]*)<\/main>/.exec(html)?.[1] ?? "";
  const hash = createHash("sha256").update(`${title}\n${description}\n${main}`).digest("hex").slice(0, 16);
  const key = path || "/";
  const entry = lastmodManifest[key];
  if (!entry || entry.hash !== hash) {
    lastmodManifest[key] = { date: buildDate, hash };
    lastmodDirty = true;
  }
  pageDates.set(path, lastmodManifest[key].date);
  return lastmodManifest[key].date;
}
const geoCoordinates = business.geo;
const indexNowKey = "c8325a3fa9a6acb1e94923fd669bb439";
const googleSiteVerification = process.env.GOOGLE_SITE_VERIFICATION || "";
const bingSiteVerification = process.env.BING_SITE_VERIFICATION || "";
const businessDescription = "AG Refining is a family-owned gold and silver buyer in Houston, Texas. We buy gold jewelry, gold coins, platinum, palladium, scrap silver, silver oxide watch batteries, X-ray film, dental scrap, silver coins, sterling, and industrial silver-bearing material from individuals, families, and estates, and from commercial, industrial, medical, educational, and business accounts across the Houston Metro Area, with free pickup and on-site weighing.";
const phoneDisplay = business.phone.display;
const phoneHref = business.phone.e164;
const email = business.email;
const street = business.address.street;
const cityLine = business.address.cityLine;
const postalAddress = {
  "@type": "PostalAddress",
  streetAddress: business.address.street,
  addressLocality: business.address.locality,
  addressRegion: business.address.region,
  postalCode: business.address.postalCode,
  addressCountry: business.address.country
};
// One call to action site-wide: direct, and it says what the visitor gets.
const primaryCta = "Get Paid for Gold and Silver";
const openingHours = business.hours;
const hoursLine = business.hoursLine;
// Add each official profile URL here once it is claimed and matches the NAP
// exactly (Google Maps CID link, Bing Places, Apple Maps, Yelp, Facebook, BBB).
// AG_SAME_AS (comma-separated URLs, set in Vercel) adds profiles without a code change.
// Checked Dec 31, 2026: the Google Maps listing shows AG Refining, 9125 Airport Blvd Ste B-1,
// Houston, TX 77061, (281) 898-2719; the BBB profile shows the same name, address and phone.
const verifiedProfiles = [
  "https://www.google.com/maps?cid=13242244359668008342",
  "https://www.bbb.org/us/tx/houston/profile/silver-buyers/ag-refining-0915-90080236"
];
const sameAsProfiles = [
  ...new Set([
    ...verifiedProfiles,
    ...(process.env.AG_SAME_AS || "").split(",").map((url) => url.trim()).filter((url) => /^https:\/\//.test(url))
  ])
];
// Google's "ask for reviews" link from the Business Profile. When set, the build
// publishes /review (noindex, not in the sitemap) for counter QR cards and texts.
// The public "write a review" link for AG Refining's Google listing. GOOGLE_REVIEW_URL overrides it.
const defaultGoogleReviewUrl = "https://search.google.com/local/writereview?placeid=ChIJMRKZYGKXQIYRloXurhXnxbc";
const googleReviewUrl = (process.env.GOOGLE_REVIEW_URL || defaultGoogleReviewUrl).trim();
// Pending pages describe services Dennis has not confirmed in writing yet.
const includePending = process.env.AG_INCLUDE_PENDING === "1";
const spanishPrimaryCta = "Reciba Pago Por Su Oro Y Plata";
const arrow = '<span class="icon-arrow" aria-hidden="true"></span>';
// Owner rule: Title Case means every word starts with a capital, small words included.
// Natural Title Case: short connecting words stay lowercase unless they open or close the line.
const titleCaseMinorWords = { en: new Set(["of", "a", "an", "the", "for", "and", "to", "in"]), es: new Set() };

function capitalizeTitleToken(token, locale) {
  const lower = token.toLocaleLowerCase(locale);
  const letterIndex = lower.search(/\p{L}/u);
  if (letterIndex === -1) return token;
  return `${lower.slice(0, letterIndex)}${lower[letterIndex].toLocaleUpperCase(locale)}${lower.slice(letterIndex + 1)}`;
}

function titleCaseHeading(text, locale = "en") {
  const minorWords = titleCaseMinorWords[locale] || titleCaseMinorWords.en;
  const words = text.split(/\s+/).filter(Boolean);

  return words.map((word, wordIndex) => titleCaseWord(word, wordIndex, words.length, minorWords, locale, /[?!:]$/.test(words[wordIndex - 1] || ""))).join(" ");
}

function titleCaseWord(word, wordIndex, wordCount, minorWords, locale, afterBreak = false) {
    const parts = word.split("-");
    return parts.map((part, partIndex) => {
      if (!part) return part;
      if (/^[A-Z0-9]{2,}$/u.test(part) || /^(?:[A-Z]\.){2,}$/u.test(part)) return part;

      const stripped = part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.?!]+$/gu, "");
      const lowered = stripped.toLocaleLowerCase(locale);
      const firstPart = wordIndex === 0 && partIndex === 0;
      const lastPart = wordIndex === wordCount - 1 && partIndex === parts.length - 1;

      if (parts.length === 1 && !firstPart && !lastPart && !afterBreak && minorWords.has(lowered)) {
        return part.toLocaleLowerCase(locale);
      }

      return capitalizeTitleToken(part, locale);
    }).join("-");
}

function titleCaseMarkupContent(content, locale) {
  const minorWords = titleCaseMinorWords[locale] || titleCaseMinorWords.en;
  const parts = content.split(/(<[^>]+>)/g);
  const wordCount = parts
    .filter((part) => !part.startsWith("<"))
    .flatMap((part) => part.match(/\S+/g) || [])
    .filter((word) => /[\p{L}\p{N}]/u.test(word))
    .length;
  let wordIndex = 0;
  let previous = "";

  return parts.map((part) => {
    if (part.startsWith("<")) { if (/^<(?:small|br)\b/i.test(part)) previous = ":"; return part; }
    return part.replace(/\S+/g, (word) => {
      if (!/[\p{L}\p{N}]/u.test(word)) { previous = word; return word; }
      const normalized = titleCaseWord(word, wordIndex, wordCount, minorWords, locale, /[?!:]$/.test(previous));
      previous = word;
      wordIndex += 1;
      return normalized;
    });
  }).join("");
}

function normalizeTitleCaseMarkup(markup, locale = "en") {
  const apply = (pattern, source = markup) => source.replace(pattern, (_, open, content, close) => `${open}${titleCaseMarkupContent(content, locale)}${close}`);

  let normalized = markup;
  normalized = apply(/(<p class="(?:eyebrow|answer-index|hero-kicker|hero-review-label|legacy-caption)">)([\s\S]*?)(<\/p>)/g, normalized);
  normalized = apply(/(<h1\b[^>]*>)([\s\S]*?)(<\/h1>)/g, normalized);
  normalized = apply(/(<h2\b[^>]*>)([\s\S]*?)(<\/h2>)/g, normalized);
  normalized = apply(/(<h3\b[^>]*>)([\s\S]*?)(<\/h3>)/g, normalized);
  normalized = apply(/(<a\b[^>]*>\s*<span(?:\s[^>]*)?>)([^<]+)(<\/span>\s*<h[23]\b)/g, normalized);
  // Labels count too: buttons, form labels and legends, tiles, options, table and list labels,
  // breadcrumbs, FAQ questions and arrow links.
  normalized = apply(/(<h4\b[^>]*>)([\s\S]*?)(<\/h4>)/g, normalized);
  normalized = apply(/(<a\b[^>]*class="(?:button|text-link|phone-link)\b[^"]*"[^>]*>)([\s\S]*?)(<\/a>)/g, normalized);
  normalized = apply(/(<button\b[^>]*>)([\s\S]*?)(<\/button>)/g, normalized);
  normalized = apply(/(<label\b[^>]*>)([\s\S]*?)(<\/label>)/g, normalized);
  normalized = apply(/(<legend\b[^>]*>)([\s\S]*?)(<\/legend>)/g, normalized);
  normalized = apply(/(<option\b[^>]*>)([^<]*)(<\/option>)/g, normalized);
  normalized = apply(/(<dt\b[^>]*>)([\s\S]*?)(<\/dt>)/g, normalized);
  normalized = apply(/(<th\b[^>]*>)([\s\S]*?)(<\/th>)/g, normalized);
  normalized = apply(/(<summary\b[^>]*>)([\s\S]*?)(<\/summary>)/g, normalized);
  normalized = apply(/(<nav class="breadcrumbs"[^>]*>)([\s\S]*?)(<\/nav>)/g, normalized);
  normalized = apply(/(<div class="shell trust-line-inner[^"]*">)([\s\S]*?)(<\/div>)/g, normalized);
  normalized = apply(/(<(?:a|div) class="contact-line"[^>]*><span>)([^<]*)(<\/span>)/g, normalized);
  normalized = apply(/(<strong>)([^<]+)(\s*<span class="icon-arrow")/g, normalized);
  return normalized;
}

const materialImageManifest = {
  "silver-oxide-watch-battery-recycling-houston": { basename: "material-watch-batteries", focus: "52% 48%" },
  "scrap-silver-buyer-houston": { basename: "material-scrap-silver", focus: "49% 58%" },
  "scrap-silver-jewelry": { basename: "material-scrap-jewelry", focus: "54% 48%" },
  "sell-silver-coins-houston": { basename: "material-coins", focus: "48% 58%" },
  "sell-silver-bars-houston": { basename: "material-silver-bars", focus: "50% 55%" },
  "silver-flatware-buyer-houston": { basename: "material-sterling-flatware", focus: "45% 50%" },
  "industrial-silver-scrap": { basename: "material-industrial-silver", focus: "57% 52%" },
  "electronics-silver-recovery": { basename: "material-electronics", focus: "51% 53%" },
  "silver-flake-buyer-houston": { basename: "material-silver-flake", focus: "53% 54%" },
  "silver-solder-buyer-houston": { basename: "material-silver-solder", focus: "54% 54%" },
  "laboratory-silver-buyer-houston": { basename: "material-lab-silver", focus: "48% 56%" },
  "industrial-x-ray-silver-recycling": { basename: "material-industrial-ndt", focus: "48% 52%" },
  "medical-x-ray-recycling": { basename: "material-medical-xray", focus: "50% 51%" },
  "dental-scrap-buyer-houston": { basename: "material-dental", focus: "50% 50%" },
  "x-ray-recycling-services-houston": { basename: "material-xray-film", focus: "47% 50%" },
  "jewelry-store-silver-recycling-houston": { basename: "material-scrap-jewelry", focus: "54% 48%" }
};

const responsiveFourByThreeFiles = new Set([
  ...[...new Set(Object.values(materialImageManifest).map(({ basename }) => basename))]
    .map((basename) => `${basename}-1280.webp`),
  "service-area-houston-1280.webp",
  "service-area-pearland-1280.webp",
  "service-area-pasadena-1280.webp",
  "service-area-sugar-land-1280.webp",
  "service-area-katy-1280.webp",
  "service-area-the-woodlands-1280.webp",
  "service-area-conroe-1280.webp"
]);

// Media v2 (assets/v2, see assets/v2/MAP.md): the approved stills for each card slot, keyed by the
// basename the page used before. A slot with no v2 file keeps its earlier image.
const v2CardImages = {
  "material-coins": ["material-coins", "Worn silver coins stacked on dark blue velvet"],
  "material-silver-coins": ["material-coins", "Worn silver coins stacked on dark blue velvet"],
  "material-dental": ["material-dental-scrap", "Silver-colored dental crowns in a cream ceramic dish"],
  "material-dental-scrap": ["material-dental-scrap", "Silver-colored dental crowns in a cream ceramic dish"],
  "material-electronics": ["material-electronics", "Silver-bearing relay contacts beside a circuit board on dark blue cloth"],
  "material-industrial-ndt": ["material-industrial-ndt", "A stack of industrial radiographic film sheets on a cream cloth"],
  "material-industrial-silver": ["material-industrial-silver", "Silver strip, sheet and cut silver pieces on a dark surface"],
  "material-industrial-xray": ["material-industrial-xray", "A radiograph of a pipe elbow on a light box"],
  "material-lab-silver": ["material-lab-silver", "A silver crucible, spatula and foil beside a glass beaker on a cream tray"],
  "material-laboratory-silver": ["material-lab-silver", "A silver crucible, spatula and foil beside a glass beaker on a cream tray"],
  "material-medical-xray": ["material-medical-xray", "Medical X-ray films of a hand on dark blue cloth"],
  "material-scrap-jewelry": ["material-scrap-jewelry", "A silver chain, ring, earring and locket in a cream dish"],
  "material-silver-jewelry": ["material-scrap-jewelry", "A silver chain, ring, earring and locket in a cream dish"],
  "material-scrap-silver": ["material-scrap-silver", "Silver nuggets and small silver grains on dark blue velvet"],
  "material-silver-bars": ["material-silver-bars", "Stacked silver bars on a cream cloth"],
  "material-silver-flake": ["material-silver-flake", "Silver flake pouring from a scoop onto dark blue velvet"],
  "material-silver-solder": ["material-silver-solder", "Silver solder rods and a coil of silver wire beside a cream dish"],
  "material-sterling-flatware": ["material-sterling-flatware", "Ornate sterling forks and spoons fanned on dark blue velvet"],
  "material-watch-batteries": ["material-watch-batteries", "Silver oxide button cell batteries on dark blue velvet"],
  "material-watch-batteries-real": ["material-watch-batteries", "Silver oxide button cell batteries on dark blue velvet"],
  "service-area-houston": ["service-area-houston", "Illustrative twilight skyline reflected in water for the Houston service area"],
  "service-area-pearland": ["service-area-pearland", "Illustrative lakeside path at dusk for the Pearland service area"],
  "service-area-pasadena": ["service-area-pasadena", "Illustrative industrial waterfront at dusk for the Pasadena service area"],
  "service-area-sugar-land": ["service-area-sugar-land", "Illustrative town square reflected in water at dusk for the Sugar Land service area"],
  "service-area-katy": ["service-area-katy", "Illustrative water tower over wet prairie at dusk for the Katy service area"],
  "service-area-the-woodlands": ["service-area-the-woodlands", "Illustrative pine-lined waterway at dusk for The Woodlands service area"],
  "service-area-conroe": ["service-area-conroe", "Illustrative lake pier at dusk for the Conroe service area"]
};

function withMaterialImage(page) {
  const materialImage = materialImageManifest[page.path];
  if (materialImage) {
    page.imageBase = materialImage.basename;
    page.imageFocus = materialImage.focus;
    page.image = `${materialImage.basename}-1280.webp`;
  }
  const v2 = v2CardImages[page.imageBase || String(page.image || "").replace(/-1280\.webp$/, "")];
  if (v2) {
    const [basename, alt] = v2;
    page.imageBase = `v2/${basename}`;
    page.image = `v2/${basename}-1280.webp`;
    page.imageFocus = "50% 50%";
    page.imageAlt = alt;
  }
  return page;
}

// Page art from Media v2. "hero" pages get a short dark hero behind the page intro (the only image a
// page preloads); "header" pages get one 16:9 still under the intro, lazy-loaded.
const pageArt = {
  about: { kind: "hero", base: "hero-about", alt: "Hands holding a sterling spoon under a jeweler's loupe" },
  "how-it-works": { kind: "hero", base: "hero-how-it-works", alt: "A silver bar on a scale pan beside a loupe and a small bowl" },
  contact: { kind: "hero", base: "hero-contact", alt: "A silver ring on a cream tray beside a small silver vase of dried grass" },
  espanol: { kind: "hero", base: "hero-espanol", alt: "Una balanza con monedas de plata junto a un paño doblado" },
  faq: { kind: "header", base: "faq", alt: "A silver spoon and a loupe resting on an open blank notebook" },
  "guides/sterling-vs-silver-plate": { kind: "header", base: "guide-sterling-vs-plate", alt: "Two ornate silver spoons and a jeweler's loupe on dark blue cloth" },
  "guides/how-silver-is-valued": { kind: "header", base: "guide-how-valued", alt: "A silver bowl on a digital scale beside a loupe and a notebook" },
  "guides/x-ray-film-privacy-checklist": { kind: "header", base: "guide-xray-privacy", alt: "Sealed cream envelopes stacked under a silver paperweight" },
  "guides/which-us-coins-are-silver": { kind: "header", base: "guide-which-coins", alt: "A row of worn silver coins beside a jeweler's loupe" },
  "guides/id-to-sell-silver-texas": { kind: "header", base: "guide-id-to-sell", alt: "A leather wallet, a blank card and a small silver tin on a dark surface" },
  "guides/selling-silver-bars-and-rounds-houston": { kind: "header", base: "guide-bars-rounds", alt: "Stacked silver bars beside a stack of silver rounds" },
  "guides/commercial-dental-industrial-silver-houston": { kind: "header", base: "guide-commercial", alt: "A clear bin of sorted silver scrap beside a digital scale" },
  "guides/inherited-sterling-flatware-tea-sets-houston": { kind: "header", base: "guide-inherited-flatware", alt: "A wooden chest of sterling flatware beside a folded cloth" },
  "guides/how-silver-buyers-price-scrap-houston": { kind: "header", base: "guide-price-scrap", alt: "A bowl of mixed silver scrap on a digital scale" },
  "guides/selling-silver-refiner-vs-pawn-shop-vs-online": { kind: "header", base: "guide-refiner-vs-pawn", alt: "A silver bar on a digital scale beside a touchstone and a loupe" }
};

// The dark backdrop for a page hero. The alt says plainly what the still shows.
function pageHeroBackdrop(path) {
  const { base, alt = "" } = pageArt[path];
  return `<picture class="page-hero-backdrop"><source media="(max-width: 700px)" srcset="/assets/v2/${base}-mobile-720.webp 720w, /assets/v2/${base}-mobile.webp 1080w" sizes="100vw" width="1080" height="1920"><img src="/assets/v2/${base}-1600.webp" srcset="/assets/v2/${base}-1600.webp 1600w, /assets/v2/${base}-2400.webp 2400w" sizes="100vw" alt="${alt}" width="1600" height="900" fetchpriority="high" decoding="async"></picture>`;
}

function pageHeroPreload(path) {
  const { base } = pageArt[path];
  return `<link rel="preload" as="image" href="/assets/v2/${base}-mobile.webp" imagesrcset="/assets/v2/${base}-mobile-720.webp 720w, /assets/v2/${base}-mobile.webp 1080w" imagesizes="100vw" media="(max-width: 700px)" fetchpriority="high">
    <link rel="preload" as="image" href="/assets/v2/${base}-1600.webp" imagesrcset="/assets/v2/${base}-1600.webp 1600w, /assets/v2/${base}-2400.webp 2400w" imagesizes="100vw" media="(min-width: 701px)" fetchpriority="high">`;
}

// One lazy 16:9 still under a page intro (guides, FAQ) or inside a section (the pay step).
function renderStill(base, alt, className = "page-header-art") {
  return `<figure class="${className}"><img src="/assets/v2/${base}-1600.webp" srcset="/assets/v2/${base}-800.webp 800w, /assets/v2/${base}-1600.webp 1600w" sizes="(max-width: 700px) calc(100vw - 2rem), min(72rem, calc(100vw - 4rem))" alt="${alt}" width="1600" height="900" loading="lazy" decoding="async"></figure>`;
}

function pageHeaderArt(path) {
  const art = pageArt[path];
  return art?.kind === "header" ? `<div class="shell page-header-art-shell">${renderStill(art.base, art.alt)}</div>` : "";
}

function renderMaterialPicture({
  basename,
  alt,
  focus,
  className,
  sizes,
  eager = false,
  loading = "lazy"
}) {
  const priority = eager ? ' fetchpriority="high"' : ` loading="${loading}"`;
  return `<picture class="${className}" style="--material-focus:${focus};"><img src="/assets/${basename}-1280.webp" srcset="/assets/${basename}-800.webp 800w, /assets/${basename}-1280.webp 1280w" sizes="${sizes}" alt="${alt}" width="1280" height="960"${priority}></picture>`;
}

function renderServiceVisual(page, caption, figureClass = "service-visual") {
  const media = page.imageBase
    ? renderMaterialPicture({
      basename: page.imageBase,
      alt: page.imageAlt,
      focus: page.imageFocus || "50% 50%",
      className: "service-visual-picture",
      sizes: "(max-width: 700px) calc(100vw - 2rem), (max-width: 1100px) min(42rem, 48vw), 42rem",
      eager: true
    })
    : `<img src="/assets/${page.image}" alt="${page.imageAlt}" width="1280" height="819" fetchpriority="high">`;
  return `<figure class="${figureClass}">${media}${caption}</figure>`;
}

const materialPages = [
  {
    path: "scrap-silver-jewelry",
    title: "Scrap Silver Jewelry Buyer in Houston | AG Refining",
    description: "Sell scrap silver jewelry in Houston. AG Refining offers clear weighing, honest pricing, free pickup, and fast payment.",
    eyebrow: "Scrap silver jewelry",
    heading: "Sell scrap silver jewelry with a clear process.",
    intro: "AG Refining buys silver jewelry from Houston families and businesses. Tell us what you have, and we will explain the next step.",
    image: "material-silver-jewelry-1280.webp",
    imageAlt: "Sorted silver jewelry, flatware, wire, and silver scrap",
    answerHeading: "We buy silver for its recoverable metal.",
    answerText: "Broken, worn, outdated, or mixed silver jewelry may still have value. The amount depends on the material, weight, silver content, and current market price.",
    details: [
      ["What we review", "Sterling jewelry, broken silver items, silver findings, flatware, coins, and other silver-bearing pieces."],
      ["What to share", "Tell us the weight, visible markings, condition, source, and whether the lot is sorted or mixed."],
      ["How pickup works", "Free pickup may be available in the Houston Metro Area. We confirm the material and schedule first."]
    ],
    faqs: [
      ["Do you buy broken silver jewelry?", "Yes. We buy broken or worn jewelry that contains recoverable silver."],
      ["Do markings matter?", "Yes. Marks such as sterling or 925 can help with the first review, but the material still needs to be checked."],
      ["Can you pick up from my business?", "Free pickup may be available in the Houston Metro Area."]
    ]
  },
  {
    path: "industrial-x-ray-silver-recycling",
    title: "Industrial NDT Film Silver Recycling in Houston | AG Refining",
    description: "Recycle industrial NDT film in Houston with AG Refining. Get clear guidance, free pickup, and on-site weighing.",
    eyebrow: "Industrial NDT film",
    heading: "Recover silver from industrial NDT film.",
    intro: "AG Refining works with Houston companies that have industrial NDT film and related silver-bearing imaging material.",
    image: "material-industrial-xray-1280.webp",
    imageAlt: "Industrial radiographic film prepared for silver recovery review",
    answerHeading: "Old film can hold recoverable silver.",
    answerText: "Industrial Non-Destructive Testing film can contain recoverable silver. The type, age, condition, quantity, and storage method can affect the review.",
    details: [
      ["Common sources", "Oil and gas testing, weld inspection, aerospace work, manufacturing, laboratories, and non-destructive testing programs."],
      ["Records and privacy", "Remove protected, private, or controlled records before transfer. Do not upload private images or records through the public form."],
      ["Pickup planning", "For commercial lots, AG Refining can discuss free pickup, on-site weighing, and the right handling plan."]
    ],
    faqs: [
      ["Do you take industrial radiography film?", "Industrial and NDT film can be reviewed. Contact us before moving the material."],
      ["Can you pick up a large archive?", "Free pickup may be available for commercial lots in the Houston Metro Area."],
      ["Should I send sample images online?", "No. Do not send protected, private, or controlled records through the public form."]
    ]
  },
  {
    path: "sell-silver-coins-houston",
    title: "Sell Silver Coins in Houston | Clear Evaluations | AG Refining",
    description: "Sell silver coins in Houston with clear evaluations based on coin type, silver content, weight, condition, and current market values.",
    eyebrow: "Silver coins buyer in Houston, Texas",
    heading: "Sell your silver coins in Houston.",
    intro: "AG Refining buys silver coins from collectors, investors, estates, businesses, and individuals. Whether you have one coin or a full collection, we will explain the value and make a clear offer.",
    image: "material-silver-coins-1280.webp",
    imageAlt: "Silver coins arranged for a professional evaluation",
    answerHeading: "Know what your coins are worth before you sell.",
    answerText: "We inspect the coin type, silver content, weight, condition, and current silver market. Some rare or graded coins may be worth more to a collector than for their silver, so we explain the difference before you decide.",
    details: [
      ["Honest evaluation", "We inspect your coins and explain the factors that affect the offer."],
      ["Market-based pricing", "We follow the silver market and base each offer on the coins we confirm."],
      ["Fast payment", "If you accept the offer, we complete the sale and issue prompt payment."]
    ],
    faqs: [
      ["What silver coins does AG Refining buy?", "We buy many U.S. and foreign silver coins, including American Silver Eagles, Morgan and Peace dollars, silver dimes, quarters, half dollars, proof coins, and estate collections."],
      ["Can I sell one silver coin?", "Yes. You can request an evaluation for one coin or a full collection."],
      ["Do circulated or tarnished coins have value?", "They may. Value depends on the coin, silver content, weight, condition, and current market."],
      ["Do you buy inherited silver coin collections?", "Yes. We review estate and inherited collections and explain the offer before you choose to sell."],
      ["Do you grade rare coins?", "We evaluate silver value, but rare or graded coins may need a coin specialist if their collector value may be higher."]
    ]
  },
  {
    layout: "long-material",
    path: "silver-flake-buyer-houston",
    title: "Silver Flake Buyer in Houston, TX | AG Refining",
    description: "Sell silver flake in Houston with an evaluation based on confirmed silver content, purity, weight, condition, and current market values.",
    eyebrow: "Silver flake buyer Houston",
    heading: "Sell silver flake in Houston.",
    intro: "AG Refining buys silver flake from manufacturers, electronics companies, laboratories, metal finishers, and industrial facilities. We review the material, explain the offer, and make the process easy to follow.",
    image: "material-silver-flake-1280.webp",
    imageAlt: "Silver flake and clean silver-bearing production material prepared for review",
    answerHeading: "Unused silver flake may still hold strong value.",
    answerText: "Silver flake is used in electronics, coatings, solar products, medical devices, aerospace work, and specialty manufacturing. Its value depends on silver content, purity, weight, condition, and the current market.",
    typesHeading: "Silver flake materials we review.",
    typesIntro: "We review one-time lots and repeat production streams. Share labels and records before anything moves.",
    types: [
      "Industrial and high-purity silver flake",
      "Conductive and electronics-grade silver flake",
      "Manufacturing scrap and production offcuts",
      "Surplus or obsolete silver flake inventory",
      "Silver-bearing powders and flakes",
      "Laboratory silver materials",
      "Silver coating materials",
      "Mixed silver-bearing production scrap"
    ],
    audienceHeading: "Built for Houston industry.",
    audienceText: "We serve electronics, aerospace, energy, research, medical manufacturing, chemical, and industrial facilities across the Houston Metro Area.",
    audiences: ["Manufacturers", "Electronics companies", "Research labs", "Metal finishers"],
    guardrailHeading: "Identify powders before moving them.",
    guardrailText: "Do not open, mix, disturb, or repackage unknown powders. Share the product name, composition, safety data sheet, labels, weight, container type, and condition so we can confirm the right review path.",
    reasons: [
      ["Market-based offers", "We consider confirmed silver content, purity, weight, condition, and the current silver market."],
      ["Clear material review", "We explain what information is needed and how the lot will be evaluated."],
      ["Commercial service", "Houston lots may be eligible for mobile review, pickup, and prompt payment."],
      ["Repeat-lot planning", "We can discuss a simple plan for approved, ongoing production material."]
    ],
    faqs: [
      ["What silver flake does AG Refining buy?", "We review industrial, conductive, electronics-grade, laboratory, surplus, and production silver flake."],
      ["Can you identify unknown powder?", "Start by sharing labels, the safety data sheet, source, weight, and container condition. Do not open or move unknown material before review."],
      ["Do you offer mobile service?", "Mobile service may be available after we confirm the material, quantity, location, and schedule."],
      ["How is the offer set?", "The offer depends on confirmed silver content, purity, weight, condition, and current market values."]
    ],
    materialQuery: "silver_flake",
    ctaHeading: "Request a silver flake review.",
    ctaText: "Tell us what the material is, how it is packed, and how much you have. We will confirm the next safe step."
  },
  {
    layout: "long-material",
    path: "laboratory-silver-buyer-houston",
    title: "Laboratory Silver Buyer in Houston, TX | AG Refining",
    description: "Sell laboratory silver in Houston with evaluations based on confirmed recoverable silver, material condition, and current market values.",
    eyebrow: "Laboratory silver buyer Houston",
    heading: "Sell laboratory silver in Houston.",
    intro: "AG Refining reviews silver-bearing material from laboratories, research facilities, universities, medical facilities, and industrial companies. We help approved customers recover value from unused, outdated, or excess material.",
    image: "material-laboratory-silver-1280.webp",
    imageAlt: "Laboratory silver materials arranged for a professional review",
    answerHeading: "Start with clear labels and records.",
    answerText: "Laboratory silver may come as clean metal, powder, compound, solution, coated parts, or research material. The form and condition decide how the material must be reviewed.",
    typesHeading: "Laboratory silver materials we review.",
    typesIntro: "Each lot is different. We confirm what the material is before discussing pickup or payment.",
    types: [
      "Laboratory silver scrap",
      "Silver chemicals and compounds",
      "Silver solutions",
      "Silver powders and flakes",
      "Silver-bearing samples",
      "Silver-coated laboratory components",
      "Research and surplus silver materials",
      "Precious-metal laboratory material"
    ],
    audienceHeading: "Service for Houston research and industry.",
    audienceText: "We work with research facilities, universities, medical laboratories, manufacturers, and commercial teams that have approved silver-bearing material.",
    audiences: ["Research facilities", "Universities", "Medical labs", "Industrial labs"],
    guardrailHeading: "Unknown chemicals need a separate review.",
    guardrailText: "Do not mix, drain, ship, or move unknown solutions, chemicals, powders, or regulated waste. Send the product name, safety data sheet, labels, source, quantity, and container condition. AG Refining must confirm acceptance before transfer.",
    reasons: [
      ["Professional review", "We use the material records, form, weight, and condition to plan the evaluation."],
      ["Clear communication", "We explain what can be reviewed and what must follow another handling path."],
      ["Fair pricing", "Approved lots receive an offer based on confirmed recoverable silver and current market values."],
      ["Houston service", "Commercial lots may be eligible for pickup and prompt payment."]
    ],
    faqs: [
      ["What laboratory silver do you buy?", "We review clean silver scrap, compounds, solutions, powders, flakes, coated parts, samples, and surplus inventory."],
      ["Can I send an unknown solution?", "No. Do not ship or move it. Share the label, safety data sheet, source, amount, and container condition for review first."],
      ["Do you take hazardous waste?", "AG Refining does not automatically accept hazardous or regulated waste. The material must be identified and approved before transfer."],
      ["Can you come to our laboratory?", "Pickup may be available after the material, quantity, location, handling needs, and schedule are confirmed."]
    ],
    materialQuery: "laboratory_silver",
    ctaHeading: "Request a laboratory material review.",
    ctaText: "Share the material name, form, amount, labels, and safety records, and we will give you a quote on the spot."
  },
  {
    layout: "long-material",
    path: "silver-solder-buyer-houston",
    title: "Silver Solder Buyer in Houston, TX | AG Refining",
    description: "Sell silver solder in Houston with evaluations based on alloy, silver content, weight, condition, and current market values.",
    eyebrow: "Silver solder buyer Houston",
    heading: "Sell silver solder in Houston.",
    intro: "AG Refining buys silver solder from manufacturers, machine shops, HVAC and plumbing companies, electrical contractors, jewelers, fabricators, and industrial businesses.",
    image: "material-silver-solder-1280.webp",
    imageAlt: "Silver solder rods, wire, and clean fabrication offcuts prepared for review",
    answerHeading: "Silver solder can contain more than silver.",
    answerText: "The alloy, silver percentage, weight, condition, and current market all affect value. Labels and alloy markings help us review the lot correctly.",
    typesHeading: "Silver solder materials we buy.",
    typesIntro: "New inventory, clean offcuts, and sorted production scrap are usually easier to review.",
    types: [
      "Silver solder wire and rods",
      "Silver brazing alloys and paste",
      "Manufacturing and fabrication offcuts",
      "Industrial silver solder",
      "Jewelry silver solder",
      "HVAC silver brazing rods",
      "Plumbing silver solder",
      "Surplus and obsolete silver solder"
    ],
    audienceHeading: "Made for working Houston businesses.",
    audienceText: "We serve manufacturers, machine shops, HVAC and plumbing teams, electrical contractors, jewelers, fabricators, and industrial accounts.",
    audiences: ["Manufacturers", "HVAC contractors", "Metal fabricators", "Jewelers"],
    guardrailHeading: "Check the alloy before handling.",
    guardrailText: "Some solder and brazing alloys may contain lead, cadmium, or other metals. Share the alloy number, product label, safety data sheet, weight, and condition. Do not heat, grind, or mix unknown material for the review.",
    reasons: [
      ["Accurate identification", "Alloy markings and records help us confirm the right evaluation path."],
      ["Market-based pricing", "Offers reflect confirmed silver content, lot weight, condition, and current silver values."],
      ["Fast, clear service", "We explain the offer and payment timing before you approve the sale."],
      ["Mobile options", "Commercial lots may be eligible for on-site review or pickup."]
    ],
    faqs: [
      ["What silver solder do you buy?", "We review wire, rods, brazing alloys, paste, clean offcuts, production scrap, and surplus inventory."],
      ["Why do you need the alloy number?", "Silver content and other metals can vary widely. The alloy number or safety data sheet helps identify the material."],
      ["Can you pick up from my shop?", "Pickup may be available after the material, weight, location, and schedule are confirmed."],
      ["How is the offer calculated?", "The offer depends on the confirmed alloy, silver content, weight, condition, and current market."]
    ],
    materialQuery: "silver_solder",
    ctaHeading: "Request a silver solder evaluation.",
    ctaText: "Share the alloy markings, weight, condition, and photos of the labels. We will confirm the next step."
  },
  {
    layout: "long-material",
    path: "silver-oxide-watch-battery-recycling-houston",
    title: "Silver Oxide Watch Battery Recycling Houston | AG Refining",
    description: "Recycle silver oxide watch batteries in Houston with material review, pickup, and recovery based on confirmed content and condition.",
    eyebrow: "Silver oxide watch battery recycling Houston",
    heading: "Recycle silver oxide watch batteries in Houston.",
    intro: "AG Refining reviews commercial quantities of silver oxide button cells from watch shops, jewelers, distributors, hospitals, manufacturers, and recyclers.",
    image: "material-watch-batteries-real-1280.webp",
    imageAlt: "Sorted silver oxide watch batteries arranged by code and size",
    answerHeading: "Sorting protects the value of the lot.",
    answerText: "Not every button cell contains silver. Clear battery codes, careful storage, and separation by chemistry make the lot easier to review.",
    typesHeading: "Battery lots we review.",
    typesIntro: "We focus on identified, sorted commercial quantities of silver oxide watch batteries.",
    types: [
      "Sorted silver oxide watch batteries",
      "Watch and jewelry shop collections",
      "Commercial button-cell inventory",
      "Obsolete silver oxide battery stock",
      "Manufacturing and distributor lots",
      "Pallet and container quantities"
    ],
    audienceHeading: "A commercial recovery program.",
    audienceText: "We serve watch repair shops, jewelry stores, hospitals, distributors, manufacturers, recycling companies, and other Houston businesses.",
    audiences: ["Watch repair shops", "Jewelry stores", "Distributors", "Commercial recyclers"],
    guardrailHeading: "Separate damaged and unknown cells.",
    guardrailText: "Do not mix silver oxide cells with lithium, alkaline, recalled, leaking, swollen, damaged, or unknown batteries. Tell us the codes, chemistry, total weight, source, storage method, and condition before pickup.",
    reasons: [
      ["Precious-metal focus", "We review identified silver oxide cells for recoverable silver."],
      ["Clear lot guidance", "We explain the sorting and records needed before transfer."],
      ["Market-based pricing", "Approved lots are valued from confirmed material, weight, condition, and current silver values."],
      ["Commercial support", "Houston lots may be eligible for scheduled pickup and prompt payment."]
    ],
    faqs: [
      ["Do all watch batteries contain silver?", "No. Battery chemistry and markings must be confirmed."],
      ["Do you take mixed button cells?", "Mixed, unknown, lithium, alkaline, damaged, or leaking cells need a separate review."],
      ["How should batteries be stored?", "Keep cells dry, secure, identified, and separated by chemistry. Follow the battery maker and your organization’s storage rules."],
      ["Can you pick up a commercial lot?", "Pickup may be available after the battery codes, chemistry, quantity, condition, location, and schedule are confirmed."]
    ],
    materialQuery: "silver_oxide_batteries",
    ctaHeading: "Request a battery-lot review.",
    ctaText: "Share the battery codes, chemistry, total weight, condition, and storage method, and we will give you a quote on the spot."
  },
  {
    path: "medical-x-ray-recycling",
    title: "Medical X-Ray Film Recycling in Houston | AG Refining",
    description: "Request medical X-ray film recycling in Houston. AG Refining reviews film, pickup needs, and on-site weighing.",
    eyebrow: "Medical X-ray film",
    heading: "Clear old film and recover silver.",
    intro: "Hospitals, clinics, dental offices, and imaging centers can request a review of silver-bearing X-ray film.",
    image: "material-medical-xray-1280.webp",
    imageAlt: "Medical X-ray film and storage sleeves organized for review",
    answerHeading: "Patient privacy comes before pickup.",
    answerText: "Do not send patient names, birth dates, medical record numbers, or readable patient images through this website. Contact AG Refining for the correct review path.",
    details: [
      ["What to describe", "The film type, date range, box count, estimated weight, storage method, and whether records have been cleared for disposal."],
      ["Who we serve", "Hospitals, clinics, dental offices, imaging centers, laboratories, and approved records projects."],
      ["Before pickup", "Your organization must confirm its own retention, privacy, and disposal duties before material leaves the site."]
    ],
    faqs: [
      ["Do you recycle medical X-ray film?", "Traditional silver-bearing film can be reviewed."],
      ["Can I upload patient images?", "No. Do not upload or email protected patient information through this website."],
      ["Do you provide free pickup?", "Free pickup may be available for commercial projects in the Houston Metro Area."]
    ]
  },
  {
    layout: "long-material",
    path: "scrap-silver-buyer-houston",
    title: "Scrap Silver Buyer Houston | Sell Scrap Silver | AG Refining",
    description: "Sell scrap silver in Houston with AG Refining. Free pickup, on-site weighing, and offers based on confirmed material and current market values.",
    eyebrow: "Scrap silver buyer Houston",
    heading: "Turn your scrap silver into cash.",
    intro: "AG Refining buys scrap silver from commercial, industrial, medical, and manufacturing businesses across Houston. We make the process simple, clear, and easy to follow.",
    image: "material-sterling-hollowware-1280.webp",
    imageAlt: "Industrial scrap silver wire, sheet, contacts, and clean offcuts",
    answerHeading: "Know the material and weight before you sell.",
    answerText: "We review the silver content, type, weight, condition, and current market. Pickups may include on-site weighing so you can see the weight before you accept the offer.",
    typesHeading: "Scrap silver materials we buy.",
    typesIntro: "We review clean single materials, mixed lots, one-time cleanouts, and repeat production scrap.",
    types: [
      "Silver-bearing manufacturing scrap",
      "Silver electrical contacts and bus bars",
      "Silver wire, sheet, plate, and tubing",
      "Silver solder and brazing alloys",
      "Silver powder and granules",
      "Silver jewelry scrap and sterling silver",
      "Silver coins and bars",
      "Electronic, laboratory, and production silver scrap",
      "Obsolete silver inventory and components"
    ],
    audienceHeading: "Local service for Houston business.",
    audienceText: "We work with manufacturers, medical and laboratory teams, industrial facilities, contractors, recyclers, and other Houston businesses.",
    audiences: ["Manufacturers", "Industrial facilities", "Medical and lab teams", "Commercial recyclers"],
    guardrailHeading: "Tell us what created the material.",
    guardrailText: "Mixed, dirty, chemical, powdered, liquid, or unknown material may need a separate review. Share the source, labels, weight, condition, container, and any safety records. Do not move unknown material until the path is confirmed.",
    reasons: [
      ["Professional service", "You get clear communication from the first review through final payment."],
      ["On-site weighing", "Pickups can be weighed at your location so you can see the process."],
      ["Market-based pricing", "Offers reflect confirmed material, recoverable silver, weight, condition, and current values."],
      ["Convenient pickup", "Free pickup may be available for commercial lots in the Houston Metro Area."]
    ],
    faqs: [
      ["What types of scrap silver do you buy?", "We review sterling, industrial scrap, electrical contacts, solder, wire, bars, jewelry scrap, laboratory material, and manufacturing scrap."],
      ["Do you offer free pickup?", "Yes, for commercial and industrial lots in the Houston Metro Area."],
      ["Do you weigh materials at my location?", "On-site weighing is available for pickups."],
      ["How is the price determined?", "Pricing depends on confirmed material, silver content, purity, weight, condition, and current market values."],
      ["When do I receive payment?", "Payment timing is confirmed with the offer and depends on the approved material and transaction."],
      ["Why choose AG Refining?", "AG Refining is a Houston-based, family-owned company focused on honest pricing, clear service, convenient pickup, and long-term relationships."]
    ],
    materialQuery: "scrap_silver",
    ctaHeading: "Sell your scrap silver with a clear plan.",
    ctaText: "Tell us what you have and we will give you a quote on the spot."
  },
  {
    layout: "long-material",
    path: "dental-scrap-buyer-houston",
    title: "Dental Scrap Buyer Houston | Sell Dental Scrap | AG Refining",
    description: "Sell dental scrap in Houston with material review, free pickup, on-site service, and pricing based on confirmed precious-metal content.",
    eyebrow: "Dental scrap buyer Houston",
    heading: "Sell your dental scrap with confidence.",
    intro: "AG Refining reviews precious-metal dental scrap from dental offices, dental laboratories, orthodontic practices, oral surgeons, universities, and approved healthcare facilities in Houston.",
    image: "material-dental-scrap-1280.webp",
    imageAlt: "Clean dental alloy pieces sorted for a professional material review",
    answerHeading: "Dental scrap can contain several precious metals.",
    answerText: "Crowns, bridges, inlays, sprues, buttons, and lab scrap may contain gold, silver, platinum, or palladium. The material must be clean, identified, and safe to handle.",
    typesHeading: "Dental scrap we review.",
    typesIntro: "We serve single practices and larger dental laboratories. Keep material separate from patient records and clinical waste.",
    types: [
      "Dental crowns and bridges",
      "Gold crowns and PFM crowns",
      "Inlays, onlays, copings, and casting buttons",
      "Dental sprues and production scrap",
      "Partial denture frameworks",
      "Gold-filled and silver dental alloys",
      "Platinum and palladium dental alloys",
      "Bench sweepings, polishing dust, and refining sweeps"
    ],
    audienceHeading: "Service for dental professionals.",
    audienceText: "We work with general and specialty dental practices, oral surgeons, orthodontists, dental laboratories, dental schools, universities, and approved healthcare facilities.",
    audiences: ["Dental practices", "Oral surgeons", "Dental laboratories", "Dental schools"],
    guardrailHeading: "Keep patient information and clinical waste out.",
    guardrailText: "Do not include patient records, names, extracted teeth or biological material, sharps, liquids, amalgam, or unknown clinical waste in ordinary pickup. Your practice must confirm its own privacy, retention, safety, and disposal duties before transfer.",
    reasons: [
      ["Clear evaluation", "We explain what we buy and what factors affect the offer."],
      ["Market-based pricing", "Approved material is priced from confirmed precious-metal content and current market values."],
      ["Practice-friendly service", "We plan around your schedule after the material and quantity are reviewed."],
      ["Long-term support", "We can discuss one-time cleanouts and approved recurring dental-lab material."]
    ],
    faqs: [
      ["What dental scrap do you buy?", "We review crowns, bridges, inlays, onlays, copings, sprues, casting buttons, frameworks, alloys, and approved lab scrap."],
      ["Can I include extracted teeth or sharps?", "No. Do not include biological material, extracted teeth, sharps, liquids, amalgam, or unknown clinical waste in ordinary pickup."],
      ["Can I send patient information?", "No. Never send patient names, records, or protected information through the website or with the material."],
      ["Do you offer free pickup?", "Free pickup may be available for dental practices and laboratories after the lot is reviewed."],
      ["When is payment made?", "Payment timing is confirmed with the offer and depends on the approved material and transaction."]
    ],
    materialQuery: "dental_material",
    ctaHeading: "Request a dental scrap review.",
    ctaText: "Tell us the material type, approximate weight, source, and whether it is sorted. Do not include patient information."
  },
  {
    layout: "xray-hub",
    path: "x-ray-recycling-services-houston",
    title: "X-Ray Recycling Services Houston | X-Ray Film Recycling | AG Refining",
    description: "Houston X-ray recycling services for medical and industrial film, with handling planning, silver recovery review, and professional service.",
    eyebrow: "X-ray recycling services Houston",
    heading: "Secure X-ray film recycling in Houston.",
    intro: "AG Refining reviews medical and dental X-ray film, plus industrial NDT film, for silver recovery. We help Houston organizations plan a clear, secure, and responsible recycling process.",
    image: "material-industrial-xray-1280.webp",
    imageAlt: "Medical X-ray film and industrial NDT film prepared for recycling",
    answerHeading: "Traditional X-ray film may contain recoverable silver.",
    answerText: "Digital images do not contain recoverable silver film. Tell us the film type, quantity, date range, storage method, and whether the records are cleared for destruction.",
    faqs: [
      ["What X-ray film do you recycle?", "We review traditional medical, dental, industrial radiographic, and NDT film. Digital images are not silver-bearing film."],
      ["Is the service HIPAA compliant?", "Your organization must confirm its own privacy and record-retention duties. We discuss handling, chain-of-custody needs, and available documentation before pickup, but do not make a blanket compliance guarantee."],
      ["Can I upload patient X-rays?", "No. Do not upload or email patient names, record numbers, birth dates, or readable patient images."],
      ["Do you provide destruction records?", "Ask what documentation is available for your project and confirm it in writing before pickup."],
      ["Do you offer free pickup?", "Free pickup may be available for commercial projects after the film, quantity, location, security needs, and schedule are reviewed."]
    ]
  },
  {
    path: "industrial-silver-scrap",
    title: "Industrial Silver Scrap Buyer in Houston | AG Refining",
    description: "Sell industrial silver scrap in Houston with AG Refining. Free pickup, on-site weighing, and honest pricing.",
    eyebrow: "Industrial silver",
    heading: "A repeatable way to sell industrial silver.",
    intro: "AG Refining helps Houston plants, shops, and manufacturers sell silver-bearing production material.",
    image: "material-industrial-silver-1280.webp",
    imageAlt: "Industrial silver wire, tubing, sheet, and contacts",
    answerHeading: "Recurring material needs a clear plan.",
    answerText: "Tell us what process creates the material, how often it is produced, how it is stored, and the normal lot size.",
    details: [
      ["Common material", "Wire, tubing, contacts, sheet, solder, clean offcuts, production scrap, and silver-bearing parts."],
      ["Recurring accounts", "AG Refining can review one-time cleanouts and repeat material streams."],
      ["On-site service", "Accounts can ask about free pickup, on-site weighing, and fast payment in the Houston Metro Area."]
    ],
    faqs: [
      ["Do you work with manufacturers?", "Yes. Manufacturing and industrial accounts can request a review."],
      ["Can you handle repeat pickups?", "Repeat pickup plans can be discussed after the material and normal volume are reviewed."],
      ["How is the offer set?", "The offer depends on the material, recoverable silver, weight, condition, and current market values."]
    ]
  },
  {
    layout: "long-material",
    path: "sell-silver-bars-houston",
    title: "Sell Silver Bars in Houston | AG Refining",
    description: "Sell silver bars in Houston with evaluations based on confirmed weight, fineness, and current silver market values.",
    eyebrow: "Sell silver bars Houston",
    heading: "Turn your silver bars into cash.",
    intro: "AG Refining buys silver bars from investors, businesses, estates, jewelers, and industrial companies across the Houston Metro Area. Whether you have one bar or an entire collection, we evaluate it against the current silver market and pay you quickly.",
    image: "material-silver-bars-1280.webp",
    imageAlt: "Poured and minted silver bars prepared for weighing and evaluation",
    answerHeading: "Old, tarnished, or unpackaged bars still carry value.",
    answerText: "We price silver bars from confirmed weight, fineness, and the current silver market. Bars that are scratched, tarnished, or no longer in original packaging are still bought on their silver content.",
    typesHeading: "Silver bars we buy.",
    typesIntro: "Any size and any brand. Bring the full lot so we can weigh and evaluate it together.",
    types: [
      "1 oz, 5 oz, and 10 oz silver bars",
      "20 oz, 50 oz, and 100 oz silver bars",
      "1 kilogram silver bars",
      "1,000 oz commercial silver bars",
      "Cast and minted silver bars",
      "Investment grade and vintage bars",
      "Industrial and sterling silver bars",
      "Fine silver bars (.999 and .9999)"
    ],
    audienceHeading: "Who sells silver bars to AG Refining.",
    audienceText: "We buy from individual investors, collectors, estate executors, trust companies, businesses, manufacturers, jewelry stores, and financial institutions throughout Houston.",
    audiences: ["Investors and collectors", "Estate executors", "Businesses and manufacturers", "Jewelry stores"],
    guardrailHeading: "Call before you travel with a collection.",
    guardrailText: "Tell us the bar sizes, approximate total weight, and where the lot is stored. We will confirm the right next step, and for larger holdings we can discuss an on-site evaluation instead of you moving the silver.",
    reasons: [
      ["Market-based offers", "Offers are based on the current silver market, which moves throughout the day."],
      ["Honest evaluations", "Every bar is inspected, weighed, and tested when needed. We explain how the value was reached."],
      ["Fast payment", "Once your bars are evaluated, we complete the transaction quickly and accurately."],
      ["No pressure to sell", "We answer your questions and make the offer. The decision stays yours."]
    ],
    faqs: [
      ["Do you buy a single silver bar?", "Yes. We evaluate one bar or thousands of ounces with the same process."],
      ["Are tarnished or scratched bars worth less?", "Condition matters far less than silver content. Tarnished, scratched, and unpackaged bars are still bought on weight and fineness."],
      ["Do you buy 1,000 oz commercial bars?", "Yes. For large commercial bars, call first so we can plan handling and confirm the next step."],
      ["How is my offer calculated?", "From confirmed weight, fineness, and current silver market values. We explain the math before you decide."]
    ],
    materialQuery: "silver_bars",
    ctaHeading: "Request a silver bar evaluation.",
    ctaText: "Tell us the bar sizes, how many you have, and where they are. We will confirm the next step before anything moves."
  },
  {
    layout: "long-material",
    path: "silver-flatware-buyer-houston",
    title: "Silver Flatware Buyer in Houston, TX | AG Refining",
    description: "Sell silver flatware in Houston with evaluations based on confirmed silver content, weight, condition, and current market values.",
    eyebrow: "Silver flatware buyer Houston",
    heading: "Turn unused silver flatware into cash.",
    intro: "AG Refining buys sterling flatware, antique silverware, serving pieces, and complete sets from homeowners, estates, collectors, and dealers. From a single serving spoon to a full family collection, we price it against the current silver market.",
    image: "material-sterling-hollowware-1280.webp",
    imageAlt: "Sterling silver flatware and serving pieces laid out for evaluation",
    answerHeading: "Not sure whether it is sterling?",
    answerText: "That is a normal question. Our team identifies your pieces, explains what they are, and tells you what they are worth before you decide to sell anything.",
    typesHeading: "Silver flatware we buy.",
    typesIntro: "Polished or tarnished, complete or mismatched, purchased or inherited.",
    types: [
      "Sterling silver flatware sets",
      "Antique silverware",
      "Silver serving trays",
      "Serving spoons and forks",
      "Butter knives",
      "Tea and coffee service pieces",
      "Hollowware",
      "Individual sterling utensils",
      "Estate silver collections",
      "Damaged or mismatched pieces"
    ],
    audienceHeading: "Who we serve.",
    audienceText: "We work with individuals, estate executors, antique dealers, jewelers, and businesses across Houston and the surrounding metro area.",
    audiences: ["Homeowners", "Estate executors", "Antique dealers", "Jewelers"],
    guardrailHeading: "Ask about mobile service for large collections.",
    guardrailText: "If you have a full estate collection, do not move it before calling. We can come to your location, evaluate the silver, weigh the material, and explain the offer before you decide whether to sell.",
    reasons: [
      ["Market-based offers", "Offers follow the current silver market, which changes daily."],
      ["Accurate evaluations", "Each piece is examined and weighed, and we explain what is sterling and what is not."],
      ["Clear offer terms", "We explain the offer before you choose whether to sell."],
      ["Respectful service", "Inherited silver carries history. We treat every collection and every customer with respect."]
    ],
    faqs: [
      ["How do I know if my flatware is sterling?", "Bring it in or send photos of the markings. Our team identifies your items and explains their value before you sell."],
      ["Do you buy incomplete sets?", "Yes. Mismatched, incomplete, and damaged pieces are all evaluated on silver content."],
      ["Do you buy silver-plated flatware?", "No. Plated flatware has only a thin layer of silver over another metal, so it is not something we buy. If you are not sure whether a set is sterling or plated, call and describe the marks."],
      ["Can you come to me?", "Mobile service may be available for larger collections after we confirm the material, location, and schedule."]
    ],
    materialQuery: "silver_flatware",
    ctaHeading: "Request a silver flatware evaluation.",
    ctaText: "Tell us what you have and roughly how much. We will confirm whether to visit us or send our team to you."
  },
  {
    layout: "long-material",
    path: "jewelry-store-silver-recycling-houston",
    title: "Jewelry Store Silver Recycling in Houston, TX | AG Refining",
    description: "AG Refining helps Houston jewelry stores recycle silver scrap with expert service, fair pricing, accurate evaluations, and fast payment.",
    eyebrow: "Jewelry store silver recycling Houston",
    heading: "Turn bench scrap into working capital.",
    intro: "Jewelry stores handle silver every day. Damaged pieces, customer trade-ins, bench scrap, and outdated inventory build up fast. AG Refining helps Houston jewelers evaluate that material using confirmed silver content, weight, purity, and current market conditions.",
    image: "material-silver-jewelry-1280.webp",
    imageAlt: "Sterling silver jewelry scrap, findings, and bench material collected for refining",
    answerHeading: "The silver you already own is working capital.",
    answerText: "Broken jewelry, polishing dust, casting scrap, and inventory that never sold still contain recoverable silver. We evaluate each lot on silver content, weight, purity, and current market conditions.",
    typesHeading: "Jewelry store materials we buy.",
    typesIntro: "One small lot or an ongoing refining relationship. Both work the same way.",
    types: [
      "Sterling silver jewelry scrap",
      "Silver rings, bracelets, necklaces, and earrings",
      "Repair and bench scrap",
      "Silver filings and polishing dust",
      "Silver casting scrap",
      "Silver wire and sheet",
      "Silver settings and findings",
      "Broken or damaged silver jewelry",
      "Outdated silver inventory",
      "Silver manufacturing leftovers"
    ],
    audienceHeading: "Built for the Houston jewelry trade.",
    audienceText: "Houston has a deep jewelry industry: retail stores, custom benches, repair shops, wholesalers, and manufacturers. All of them generate silver worth recovering.",
    audiences: ["Retail jewelry stores", "Custom and bench jewelers", "Repair shops", "Wholesalers and manufacturers"],
    guardrailHeading: "Set up a routine instead of a one-time cleanout.",
    guardrailText: "If your bench produces scrap every month, tell us your volume and schedule. We can agree on a recurring pickup so the material never piles up and the value never sits idle.",
    reasons: [
      ["Market-based pricing", "Offers follow current silver market values, not a flat shop rate."],
      ["Accurate content evaluations", "Experienced precious metal specialists assess silver content and explain the result."],
      ["Commercial request handling", "We use inventory and volume details to review your request and plan service. See our <a href=\"/privacy\">privacy notice</a> for how website requests are handled."],
      ["Convenient pickup", "For larger quantities we come to your store, evaluate, weigh, and make the offer on site."]
    ],
    faqs: [
      ["Do you buy polishing dust and filings?", "Yes. Sweeps, filings, and polishing waste often hold meaningful silver and are evaluated with the rest of your lot."],
      ["Is there a minimum quantity?", "Small lots are welcome. For larger volumes, ask about pickup and we will plan a visit."],
      ["Can we set up recurring service?", "Yes. Tell us your typical monthly volume and we will discuss a simple recurring schedule."],
      ["How fast is payment?", "Once the lot is evaluated and you accept the offer, we pay quickly. Timing depends on the material and agreed terms."]
    ],
    materialQuery: "jewelry_scrap",
    ctaHeading: "Request a jewelry scrap evaluation.",
    ctaText: "Tell us what your bench produces and how much is waiting. We will confirm pickup and the next step."
  }
];

const industryPages = [
  ["hospital-silver-recycling", "Hospital Silver Recycling in Houston", "Hospitals", "medical X-ray film, dental material, lab material, and other silver-bearing items", "material-medical-xray-1280.webp"],
  ["dental-lab-silver-recycling", "Dental Lab Silver Recycling in Houston", "Dental laboratories", "crowns, bridges, inlays, filings, and silver-bearing dental material", "material-dental-scrap-1280.webp"],
  ["oil-gas-silver-recovery", "Oil and Gas Silver Recovery in Houston", "Oil and gas companies", "industrial NDT film, contacts, and silver-bearing maintenance or production material", "material-industrial-xray-1280.webp"],
  ["manufacturing-silver-recovery", "Manufacturing Silver Recovery in Houston", "Manufacturers", "wire, contacts, sheet, solder, clean offcuts, parts, and recurring production scrap", "material-industrial-silver-1280.webp"],
  ["university-silver-recycling", "University Silver Recycling in Houston", "Universities", "lab material, old X-ray film, electronics, batteries, and approved silver-bearing inventory", "material-laboratory-silver-1280.webp"],
  ["electronics-silver-recovery", "Electronics Silver Recovery in Houston", "Electronics companies", "contacts, switches, components, solder, and silver-bearing production scrap", "material-silver-solder-1280.webp"]
].map(([path, heading, audience, materials, image]) => ({
  path,
  title: `${heading} | AG Refining`,
  description: `${heading} with free pickup, on-site weighing, honest pricing, and direct service from AG Refining.`,
  eyebrow: "Industry service",
  heading,
  intro: `AG Refining helps ${audience.toLowerCase()} review and sell ${materials}.`,
  image,
  imageAlt: `${audience} silver-bearing material prepared for review`,
  answerHeading: `A direct silver service for ${audience.toLowerCase()}.`,
  answerText: "We come to Houston accounts, weigh material on-site, explain the offer, and provide fast payment when available.",
  details: [
    ["Start with the material", `Tell us what you have, the normal quantity, its condition, and whether it is a one-time lot or a repeat stream.`],
    ["Plan the pickup", "Free pickup may be available in the Houston Metro Area. We confirm the lot and schedule first."],
    ["Keep the process clear", "You can see the on-site weight before payment. Final pricing depends on the confirmed material and current silver market values."]
  ],
  faqs: [
    [`Does AG Refining work with ${audience.toLowerCase()}?`, `Yes. ${audience} can request a commercial material review.`],
    ["Do you offer free pickup?", "Yes, for commercial and industrial accounts in the Houston Metro Area."],
    ["Can you weigh material on-site?", "Yes, on-site weighing is available for pickups."]
  ]
}));

Object.assign(industryPages.find((page) => page.path === "hospital-silver-recycling"), {
  materialQuery: "xray_film",
  heroGuardrail: "Do not upload patient information or readable X-ray images. Confirm your organization's record-retention and privacy duties before transfer. See the <a href=\"/medical-x-ray-recycling\">medical X-ray film guidance</a>."
});

const locationPages = [
  ["houston-silver-buyer", "Houston", "the City of Houston", "service-area-houston", "city-houston", "A downtown skyline marks Houston's commercial silver route.", "major", "50% 50%", "Houston refinery corridor and skyline prepared for commercial silver pickup service"],
  ["silver-buyer-pearland", "Pearland", "Pearland businesses", "service-area-pearland", "city-pearland", "Pearland service supports south-metro silver pickups with clear scheduling.", "minor", "50% 50%", "Pearland commercial corridor prepared for silver pickup service"],
  ["silver-buyer-pasadena", "Pasadena", "Pasadena businesses", "service-area-pasadena", "city-pasadena", "Pasadena route coverage includes refinery-adjacent industrial silver pickups.", "minor", "50% 50%", "Pasadena industrial skyline prepared for commercial silver pickup service"],
  ["silver-buyer-sugar-land", "Sugar Land", "Sugar Land businesses", "service-area-sugar-land", "city-sugar-land", "Sugar Land route planning supports commercial silver review before pickup.", "major", "50% 50%", "Sugar Land commercial district prepared for silver pickup service"],
  ["silver-buyer-katy", "Katy", "Katy businesses", "service-area-katy", "city-katy", "Katy businesses can confirm silver pickup service before anything moves.", "major", "50% 50%", "Katy commercial district prepared for silver pickup service"],
  ["silver-buyer-the-woodlands", "The Woodlands", "The Woodlands businesses", "service-area-the-woodlands", "city-the-woodlands", "The Woodlands route serves north-metro silver accounts with scheduled pickup.", "minor", "50% 50%", "The Woodlands business district prepared for commercial silver pickup service"],
  ["silver-buyer-conroe", "Conroe", "Conroe businesses", "service-area-conroe", "city-conroe", "Conroe coverage extends silver pickup service across Montgomery County accounts.", "full", "50% 50%", "Conroe commercial corridor prepared for silver pickup service"]
].map(([path, city, area, imageBase, emblem, artifactDescription, artifactScale, imageFocus, imageAlt]) => ({
  path,
  city,
  title: `Gold and Silver Buyer in ${city}, TX | AG Refining`,
  description: `Sell gold, silver, platinum, and palladium in ${city}. AG Refining offers free commercial pickup, on-site weighing, honest pricing, and fast payment.`,
  eyebrow: "Houston Metro service",
  heading: `${city} gold and silver buyer for homes and businesses.`,
  intro: `AG Refining serves ${area}. Ask about free pickup, on-site weighing, and fast payment.`,
  image: `${imageBase}-1280.webp`,
  imageBase,
  imageFocus,
  emblem,
  artifactDescription,
  artifactScale,
  imageAlt,
  answerHeading: `We come to businesses in ${city}.`,
  answerText: "You do not have to move a large lot before you know the process. Tell us what you have and we will give you a quote on the spot.",
  details: [
    ["What we buy", "Gold, silver, platinum, and palladium: jewelry, coins, bars, scrap silver, industrial silver, dental material, silver oxide batteries, X-ray film, and other silver-bearing material."],
    ["How pickup works", `We review the material, amount, condition, and location. We schedule your pickup in ${city}.`],
    ["How you get paid", "We weigh material on-site and provide an offer based on the confirmed metal content and the live market price."]
  ],
  faqs: [
    [`Do you pick up silver in ${city}?`, `Yes. Free pickup may be available in ${city}.`],
    ["Do you weigh the material at my location?", "Yes. On-site weighing is available for pickups."],
    ["Do you buy from individuals?", "Yes. We buy from individuals, families, and businesses."]
  ]
}));

const serviceCoverageLinks = [
  ["Houston", "/houston-silver-buyer"],
  ["Pearland", "/silver-buyer-pearland"],
  ["Pasadena", "/silver-buyer-pasadena"],
  ["Sugar Land", "/silver-buyer-sugar-land"],
  ["Katy", "/silver-buyer-katy"],
  ["Cypress", "/silver-buyer-katy"],
  ["Spring", "/silver-buyer-the-woodlands"],
  ["The Woodlands", "/silver-buyer-the-woodlands"],
  ["Conroe", "/silver-buyer-conroe"],
  ["Humble", "/houston-silver-buyer"],
  ["Baytown", "/silver-buyer-pasadena"],
  ["League City", "/silver-buyer-pearland"],
  ["Friendswood", "/silver-buyer-pearland"],
  ["Missouri City", "/silver-buyer-sugar-land"],
  ["Richmond", "/silver-buyer-sugar-land"],
  ["Rosenberg", "/silver-buyer-sugar-land"],
  ["Tomball", "/silver-buyer-the-woodlands"],
  ["Bellaire", "/houston-silver-buyer"],
  ["Deer Park", "/silver-buyer-pasadena"],
  ["La Porte", "/silver-buyer-pasadena"],
  ["Texas City", "/silver-buyer-pearland"],
  ["Galveston", "/silver-buyer-pearland"],
  ["Stafford", "/silver-buyer-sugar-land"]
];

for (const [path, local] of Object.entries(localServiceAreas)) Object.assign(locationPages.find((page) => page.path === path), local);

Object.assign(locationPages.find((page) => page.path === "houston-silver-buyer"), {
  layout: "houston-hub",
  title: "Houston Gold and Silver Buyer | Sell Gold and Silver in Houston | AG Refining",
  description: "Houston gold and silver buyer near Hobby Airport. Sell gold jewelry, gold coins, scrap silver, sterling, silver coins, and platinum with on-site weighing and free pickup for accounts.",
  eyebrow: "Houston gold and silver buyer",
  heading: "Sell your gold and silver with confidence.",
  intro: "AG Refining buys gold, silver, and platinum from Houston families and businesses. We offer clear evaluations at the live market price, convenient pickup, and on-site weighing.",
  answerHeading: "We come to Houston businesses.",
  answerText: "Tell us what you have, how much there is, and where it is. We will review the material and confirm the pickup, weighing, offer, and payment process before anything moves.",
  faqs: [
    ["What types of customers does AG Refining serve?", "We buy gold, silver, platinum, and palladium from individuals, families, and estates, and we work with commercial, industrial, medical, educational, manufacturing, and recycling customers across the Houston Metro Area."],
    ["Do you offer free pickup?", "Yes, for commercial and industrial accounts after the material, quantity, location, and schedule are confirmed."],
    ["Do you weigh materials on-site?", "On-site weighing is available for pickups so you can see the weight before accepting an offer."],
    ["When do I get paid?", "In most cases, right after we weigh it and you accept the offer. Lots that need a lab assay are paid when the result is back."],
    ["What areas do you serve?", "This page covers the City of Houston, served from our office near Hobby Airport. The Service Areas page lists every route we cover."]
  ]
});

const allServicePages = [...materialPages, ...industryPages, ...locationPages];
// Search-result titles and descriptions from scripts/content/metadata.mjs win over the ones
// written beside each page, so schema, llms.txt and the head all carry the same words.
for (const page of [...allServicePages, ...areaPages, ...guides, ...pendingPages]) Object.assign(page, metadata[page.path] || {});
allServicePages.forEach(withMaterialImage);
// Visible link labels (Related Pages lists and the Site Index) keep the wording that was on the
// page before its search title was retuned, so a title change for search results stays invisible.
const visibleLinkLabels = {
  "gold-buyer-houston": "Sell Gold Jewelry & Scrap Gold in Houston",
  "dental-scrap-buyer-houston": "Dental Scrap Buyer Houston",
  "houston-silver-buyer": "Sell Gold and Silver in Houston, Texas"
};
for (const page of [...allServicePages, ...pendingPages]) if (visibleLinkLabels[page.path]) page.linkLabel = visibleLinkLabels[page.path];
const allServicePagesByPath = new Map(allServicePages.map((page) => [page.path, page]));

const materialTaxonomyItems = [
  { group: "Featured", label: "Silver oxide watch batteries", path: "silver-oxide-watch-battery-recycling-houston", featured: true },
  { group: "Silver forms", label: "Scrap silver", path: "scrap-silver-buyer-houston" },
  { group: "Silver forms", label: "Scrap silver jewelry", path: "scrap-silver-jewelry" },
  { group: "Silver forms", label: "Silver coins", path: "sell-silver-coins-houston" },
  { group: "Silver forms", label: "Silver bars", path: "sell-silver-bars-houston" },
  { group: "Silver forms", label: "Sterling and flatware", path: "silver-flatware-buyer-houston" },
  { group: "Industrial and laboratory", label: "Industrial silver", path: "industrial-silver-scrap" },
  { group: "Industrial and laboratory", label: "Electronics silver recovery", path: "electronics-silver-recovery" },
  { group: "Industrial and laboratory", label: "Silver flake", path: "silver-flake-buyer-houston" },
  { group: "Industrial and laboratory", label: "Silver solder", path: "silver-solder-buyer-houston" },
  { group: "Industrial and laboratory", label: "Laboratory silver", path: "laboratory-silver-buyer-houston" },
  { group: "Imaging and healthcare", label: "Industrial NDT film", path: "industrial-x-ray-silver-recycling" },
  { group: "Imaging and healthcare", label: "Medical X-ray film", path: "medical-x-ray-recycling" },
  { group: "Imaging and healthcare", label: "Dental scrap", path: "dental-scrap-buyer-houston" },
  { group: "Guides and trade", label: "X-ray recycling services", path: "x-ray-recycling-services-houston" },
  { group: "Guides and trade", label: "Jewelry-store silver recycling", path: "jewelry-store-silver-recycling-houston" }
];

const materialTaxonomyPages = materialTaxonomyItems.map((item) => {
  const page = allServicePagesByPath.get(item.path);
  if (!page) throw new Error(`Missing material taxonomy page: ${item.path}`);
  return { ...item, page };
});

const languageNote = '<small class="language-note">en ingles</small>';

// The menu's What We Buy list, by metal: gold first, then silver, platinum and palladium, and
// the commercial material streams. The cards on /accepted-materials keep their own order.
const materialMenuGroups = [
  ["Gold", [["Gold jewelry, coins and scrap", "gold-buyer-houston"]]],
  ["Silver", [
    ["Scrap silver", "scrap-silver-buyer-houston"],
    ["Scrap silver jewelry", "scrap-silver-jewelry"],
    ["Silver coins", "sell-silver-coins-houston"],
    ["Silver bars", "sell-silver-bars-houston"],
    ["Sterling and flatware", "silver-flatware-buyer-houston"]
  ]],
  ["Platinum and palladium", [["Platinum", "platinum-buyer-houston"], ["Palladium", "palladium-buyer-houston"]]],
  ["Commercial and industrial", [
    ["Silver oxide watch batteries", "silver-oxide-watch-battery-recycling-houston"],
    ["Industrial silver", "industrial-silver-scrap"],
    ["Electronics silver recovery", "electronics-silver-recovery"],
    ["Silver flake", "silver-flake-buyer-houston"],
    ["Silver solder", "silver-solder-buyer-houston"],
    ["Laboratory silver", "laboratory-silver-buyer-houston"],
    ["Jewelry-store silver recycling", "jewelry-store-silver-recycling-houston"]
  ]],
  ["Imaging and healthcare", [
    ["Industrial NDT film", "industrial-x-ray-silver-recycling"],
    ["Medical X-ray film", "medical-x-ray-recycling"],
    ["Dental scrap", "dental-scrap-buyer-houston"],
    ["X-ray recycling services", "x-ray-recycling-services-houston"]
  ]]
];

function renderMaterialsDisclosure() {
  return `<div class="materials-disclosure" data-materials-disclosure>
          <a class="materials-link menu-row" href="/accepted-materials">What We Buy</a>
          <button class="materials-disclosure-toggle" type="button" aria-expanded="false" aria-controls="materials-panel" aria-label="Show material pages" data-materials-disclosure-toggle>${iconChevron}</button>
          <div class="materials-panel" id="materials-panel" data-materials-panel>
            <a class="materials-panel-all" href="/accepted-materials">All materials</a>
            ${materialMenuGroups.map(([group, items]) => `<section><h2>${group}</h2><ul>${items
              .map(([label, path]) => `<li><a href="/${path}">${label}</a></li>`)
              .join("")}</ul></section>`).join("")}
          </div>
        </div>`;
}

// Header icons: 24px line drawings, 1.5px stroke, drawn in the bar's current ink.
const icon = (paths) => `<svg class="hdr-glyph" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
const iconPhone = icon('<path d="M6.6 3.5h2.3l1.5 4-1.9 1.4a11.5 11.5 0 0 0 6.6 6.6l1.4-1.9 4 1.5v2.3a2.1 2.1 0 0 1-2.3 2.1A16.6 16.6 0 0 1 4.5 5.8a2.1 2.1 0 0 1 2.1-2.3z"/>');
const iconPin = icon('<path d="M12 21s6.5-5.6 6.5-11A6.5 6.5 0 0 0 5.500 10c0 5.400 6.500 11 6.500 11z"/><circle cx="12" cy="10" r="2.4"/>');
const iconPerson = icon('<circle cx="12" cy="8.200" r="3.700"/><path d="M4.800 20.500a7.200 7.200 0 0 1 14.400 0"/>');
const iconClose = icon('<path d="M6 6l12 12M18 6L6 18"/>');
const iconChevron = icon('<path d="M6 9.500l6 6 6-6"/>');
const directionsHref = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${siteName}, ${street}, ${cityLine}`)}`;

// The site header, the same on every page: Menu on the left, the logo in the middle, icons on
// the right. Over the home film it is transparent with white ink (State A); once the film has
// scrolled away, and on every other page, it is a solid paper bar with navy ink (State B).
// home-header-reveal.js drives the ramp between the two with --hdr-progress.
function renderNav(locale = "en", homepage = false) {
  const spanish = locale === "es";
  const t = spanish
    ? { menu: "Menú", open: "Menú: abrir navegación", close: "Cerrar menú", nav: "Navegación principal", call: "Llamar a AG Refining", dir: "Cómo llegar a AG Refining", account: "Cuenta", team: "Acceso del equipo", paid: "Reciba Su Pago" }
    : { menu: "Menu", open: "Menu: open navigation", close: "Close menu", nav: "Primary navigation", call: "Call AG Refining", dir: "Get directions to AG Refining", account: "Account", team: "Team Sign In", paid: "Get Paid" };
  const sell = spanish ? "/vender" : "/contact?intent=pickup";
  const en = spanish ? ' hreflang="en"' : "";
  const note = spanish ? ` ${languageNote}` : "";
  const directions = `href="${directionsHref}" target="_blank" rel="noopener" data-directions data-destination="${street}, ${cityLine}" data-place="${siteName}"`;
  const rows = spanish
    ? `
          <a class="menu-row menu-row-primary" href="/vender">Reciba Su Pago</a>
          <a class="menu-row" href="/accepted-materials"${en}>Lo Que Compramos${note}</a>
          <a class="menu-row" href="/how-it-works"${en}>Cómo Funciona${note}</a>
          <a class="menu-row" href="/service-areas"${en}>Áreas De Servicio${note}</a>
          <a class="menu-row" href="/industries"${en}>Industrias${note}</a>
          <a class="menu-row" href="/about"${en}>Nuestra Historia${note}</a>
          <a class="menu-row" href="/faq"${en}>Preguntas${note}</a>
          <a class="menu-row" href="/blogs"${en}>BLOGS${note}</a>`
    : `
          <a class="menu-row menu-row-primary" href="/contact?intent=pickup">Get Paid</a>
          ${renderMaterialsDisclosure()}
          <a class="menu-row" href="/how-it-works">How It Works</a>
          <a class="menu-row" href="/service-areas">Service Areas</a>
          <a class="menu-row" href="/industries">Industries</a>
          <a class="menu-row" href="/about">Our Story</a>
          <a class="menu-row" href="/faq">Questions</a>
          <a class="menu-row" href="/blogs">BLOGS</a>`;
  return `
  <header class="site-header" data-site-header>
    <div class="hdr-bar">
      <button class="hdr-menu" type="button" data-nav-toggle aria-expanded="false" aria-controls="site-menu" aria-label="${t.open}"><span class="hdr-burger" aria-hidden="true"><i></i><i></i></span><span class="hdr-menu-word" data-nav-toggle-label>${t.menu}</span></button>
      <a class="brand" href="${homepage ? "#top" : spanish ? "/espanol" : "/"}" aria-label="${homepage ? "AG Refining, Back to Top" : spanish ? "Inicio de AG Refining" : "AG Refining home"}">
        <img class="brand-mark brand-mark-color" src="/assets/ag-mark-path.svg" alt="AG Refining logo" width="48" height="48">
        <img class="brand-mark brand-mark-white" src="/assets/ag-mark-white.svg" alt="AG Refining logo" width="48" height="48">
        <span class="brand-word"><strong>AG</strong> Refining</span>
      </a>
      <div class="hdr-actions">
        <a class="hdr-cta" href="${sell}">${t.paid}</a>
        <a class="hdr-icon" href="tel:${phoneHref}" aria-label="${t.call}">${iconPhone}</a>
        <a class="hdr-icon hdr-icon-directions" ${directions} aria-label="${t.dir}">${iconPin}</a>
        <a class="hdr-icon" href="/owner" aria-label="${t.team}">${iconPerson}</a>
      </div>
    </div>
    <div class="menu-panel" id="site-menu" data-nav hidden>
      <button class="menu-close" type="button" data-nav-close aria-label="${t.close}">${iconClose}</button>
      <nav class="menu-rows" aria-label="${t.nav}">${rows}
      </nav>
      <div class="menu-foot">
        <a href="/account"${en}>${t.account}${note}</a>
        <a href="tel:${phoneHref}">${spanish ? "Llame al" : "Call"} ${phoneDisplay}</a>
        <a class="menu-foot-address" ${directions}>${street}<br>${cityLine}</a>
        ${spanish ? '<a href="/" hreflang="en" lang="en">English</a>' : '<a class="menu-foot-team" href="/owner">Team Sign In</a>'}
      </div>
    </div>
    <button class="nav-scrim" type="button" data-nav-scrim hidden aria-label="${t.close}" tabindex="-1"></button>
  </header>`;
}

const footerNavigationGroups = [
  {
    label: "What We Buy",
    links: [
      ["All Materials", "/accepted-materials"],
      ["Gold", "/gold-buyer-houston"],
      ["Silver Coins", "/sell-silver-coins-houston"],
      ["Sterling and Flatware", "/silver-flatware-buyer-houston"],
      ["Dental Scrap", "/dental-scrap-buyer-houston"]
    ]
  },
  {
    label: "Company",
    links: [
      ["How It Works", "/how-it-works"],
      ["Our Story", "/about"],
      ["Industries", "/industries"],
      ["Service Areas", "/service-areas"],
      ["FAQ", "/faq"]
    ]
  },
  {
    label: "Contact",
    links: [
      [primaryCta, "/contact?intent=pickup"],
      [phoneDisplay, `tel:${phoneHref}`],
      [email, `mailto:${email}`],
      ["Site Index", "/sitemap"],
      ["Privacy", "/privacy"]
    ]
  }
];

const spanishFooterNavigationGroups = [
  {
    label: "Qué Compramos",
    links: [
      [`Todos los Materiales ${languageNote}`, "/accepted-materials"],
      [`Oro ${languageNote}`, "/gold-buyer-houston"],
      [`Monedas de Plata ${languageNote}`, "/sell-silver-coins-houston"],
      [`Plata de Ley y Cubiertos ${languageNote}`, "/silver-flatware-buyer-houston"],
      [`Material Dental ${languageNote}`, "/dental-scrap-buyer-houston"]
    ]
  },
  {
    label: "Empresa",
    links: [
      [`Cómo funciona ${languageNote}`, "/how-it-works"],
      [`Nuestra historia ${languageNote}`, "/about"],
      [`Industrias ${languageNote}`, "/industries"],
      [`Áreas de Servicio ${languageNote}`, "/service-areas"],
      [`Preguntas Frecuentes ${languageNote}`, "/faq"]
    ]
  },
  {
    label: "Contacto",
    links: [
      [spanishPrimaryCta, "/vender"],
      [phoneDisplay, `tel:${phoneHref}`],
      [email, `mailto:${email}`],
      [`Índice del Sitio ${languageNote}`, "/sitemap"],
      [`Privacidad ${languageNote}`, "/privacy"]
    ]
  }
];

function renderFooterGroups(groups, spanish = false) {
  return groups.map(({ label, links }) => `<details class="footer-group">
        <summary>${label}</summary>
        <nav class="footer-links" aria-label="${spanish ? "Navegación del pie de página:" : "Footer"} ${label}">
          ${links.map(([linkLabel, href]) => `<a href="${href}"${spanish && href.startsWith("/") ? ' hreflang="en"' : ""}>${linkLabel}</a>`).join("\n          ")}
        </nav>
      </details>`).join("\n      ");
}

// The footer is short on every page: three small groups, with Service Areas as one link to the hub.
function footerGroupsFor() {
  return footerNavigationGroups;
}

function renderFooter(locale = "en", path = "") {
  const spanish = locale === "es";
  if (spanish) {
    return `
  <footer class="footer">
    <div class="shell footer-grid">
      <div class="footer-brand">
        <a class="brand" href="/espanol" aria-label="Inicio de AG Refining"><img src="/assets/ag-mark-path.svg" alt="AG Refining logo" width="48" height="48"><span class="brand-word">AG Refining</span></a>
        <p>Compra de oro y plata en Houston para personas, familias y empresas.</p>
      </div>
      <div class="footer-navigation">
        ${renderFooterGroups(spanishFooterNavigationGroups, true)}
      </div>
    </div>
    <div class="shell footer-bottom">
      <p>Copyright 2026 AG Refining. La recogida gratuita y el pago rápido dependen del material, la ubicación, el tipo de cuenta y el horario.</p>
      <address class="footer-address">${street}, ${cityLine}<br>${phoneDisplay} · <a href="/contact" hreflang="en">Contacto y horario ${languageNote}</a></address>
    </div>
  </footer>`;
  }
  return `
  <footer class="footer">
    <div class="shell footer-grid">
      <div class="footer-brand">
        <a class="brand" href="/" aria-label="AG Refining home"><img src="/assets/ag-mark-path.svg" alt="AG Refining logo" width="48" height="48"><span class="brand-word">AG Refining</span></a>
        <p>Houston gold and silver buying for individuals, families, and businesses.</p>
      </div>
      <div class="footer-navigation">
        ${renderFooterGroups(footerGroupsFor(path))}
      </div>
    </div>
    <div class="shell footer-bottom">
      <p>Copyright 2026 AG Refining. Free pickup depends on material, location, account type, and schedule.</p>
      <address class="footer-address">${street}, ${cityLine}<br>${phoneDisplay} · <a href="/contact">Contact and Hours</a></address>
    </div>
  </footer>`;
}

// The four metal cards on Home and What We Buy: a picture of the metal, the slim metal-toned bar,
// the name and one line. No icons or symbols.
const metalCardArt = {
  gold: ["Gold chains, rings, a bangle and a small gold bar on dark blue velvet"],
  silver: ["Ornate sterling forks and spoons fanned on dark blue velvet"],
  platinum: ["Platinum chains, rings, a bangle and a small bar on dark blue velvet"],
  palladium: ["Palladium bars and rounds on dark blue velvet"]
};
function renderMetalTiles(links) {
  const copy = {
    gold: ["Gold", "Jewelry, coins, bars, and dental gold."],
    silver: ["Silver", "Sterling, coins, bars, film, and scrap."],
    platinum: ["Platinum", "Any form, priced on confirmed content."],
    palladium: ["Palladium", "Any form, including dental alloys."]
  };
  return `<div class="metal-trio">
        ${Object.keys(copy).map((metal) => `<a class="metal-tile metal-${metal}" href="${links[metal]}" data-card-cta><span class="metal-photo"><img src="/assets/v2/metal-${metal}-800.webp" srcset="/assets/v2/metal-${metal}-480.webp 480w, /assets/v2/metal-${metal}-800.webp 800w" sizes="(min-width: 1024px) 22vw, 46vw" width="800" height="640" alt="${metalCardArt[metal][0]}" loading="lazy" decoding="async"></span><span class="metal-copy"><span class="metal-bar" aria-hidden="true"></span><b>${copy[metal][0]}</b><small>${copy[metal][1]}</small></span></a>`).join("\n        ")}
      </div>`;
}

// Floating "Get Paid" pill: hidden over the first screen, it rises in once the visitor scrolls on.
// It reuses the page's own pickup link, so material pages open the form with their material already chosen.
function renderMobileActions(locale = "en", content = "") {
  const spanishPage = locale === "es";
  const pageLink = content.match(/href="(\/contact\?intent=pickup(?:&(?:amp;)?material=[a-z_]+)?)"/)?.[1];
  // The pill opens the standalone portal, with the page's material already chosen.
  const href = spanishPage ? "/vender" : (pageLink || "/contact?intent=pickup").replace("/contact?", "/sell?");
  const label = spanishPage ? "Reciba Su Pago" : "Get Paid";
  return `<nav class="mobile-actions get-paid-dock" aria-label="${spanishPage ? "Acciones rápidas" : "Quick actions"}" data-visible="false" aria-hidden="true" inert><a class="get-paid-pill" href="${href}"><span class="get-paid-sheen" aria-hidden="true"></span><span class="get-paid-label">${label}</span><span class="get-paid-arrow" aria-hidden="true"><i></i><i></i><i></i><svg viewBox="0 0 20 20" width="18" height="18"><path d="M3 10h12m-4.5-4.5L15 10l-4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span></a></nav>`;
}

function renderHomeLoader() {
  return `<div class="home-loader" data-home-loader data-loader-state="loading" role="status" aria-live="polite" aria-atomic="true">
      <span class="home-loader-assay" data-loader-assay aria-hidden="true">
        <span class="home-loader-symbol" data-loader-symbol>Ag</span>
        <span class="home-loader-atomic-number" data-loader-atomic-number>47</span>
        <span class="home-loader-purity" data-loader-purity>99.9</span>
      </span>
      <span class="home-loader-line" aria-hidden="true"></span>
      <span class="visually-hidden">Loading AG Refining</span>
    </div>`;
}

function schemaTag(data) {
  return `<script type="application/ld+json">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>`;
}

function xmlEscape(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function plainText(markup) {
  return String(markup).replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

const serviceCities = [...new Set(serviceCoverageLinks.map(([city]) => city))];
const organizationId = entityIds.organization;
const businessId = entityIds.business;
const websiteId = entityIds.website;
const founderId = entityIds.owner;

// The entity graph, the same on every page, with stable @id values:
//   /#organization  the company (who publishes the site, who to contact)
//   /#business      the shop at the street address (hours, map pin, area served, what it buys)
//   /#website       the website
//   /about#dennis-stevens  the owner
// AG Refining buys precious metals; it is not a jewelry retailer, and what it
// buys is described as services, never as Product listings.
const founderSchema = {
  "@type": "Person",
  "@id": founderId,
  name: business.owner.name,
  jobTitle: business.owner.jobTitle,
  description: business.owner.description,
  worksFor: { "@id": organizationId },
  email,
  telephone: phoneHref,
  workLocation: { "@id": businessId }
};

const organizationSchema = {
  "@type": "Organization",
  "@id": organizationId,
  name: siteName,
  alternateName: business.alternateNames,
  legalName: business.legalName,
  description: businessDescription,
  url: `${siteUrl}/`,
  logo: { "@type": "ImageObject", "@id": `${siteUrl}/#logo`, url: `${siteUrl}/assets/ag-logo-720.png`, width: 720, height: 720 },
  image: `${siteUrl}/assets/v2/og-default-1200x630.jpg`,
  telephone: phoneHref,
  email,
  address: postalAddress,
  ...(sameAsProfiles.length ? { sameAs: sameAsProfiles } : {}),
  founder: { "@type": "Person", name: business.founder.name },
  employee: { "@id": founderId },
  contactPoint: [
    { "@type": "ContactPoint", contactType: "sales", telephone: phoneHref, email, areaServed: "US", availableLanguage: business.languages },
    { "@type": "ContactPoint", contactType: "customer service", telephone: phoneHref, email, areaServed: "US", availableLanguage: business.languages }
  ],
  knowsLanguage: ["en", "es"],
  location: { "@id": businessId }
};

const localBusinessSchema = {
  "@type": "LocalBusiness",
  "@id": businessId,
  name: siteName,
  description: businessDescription,
  slogan: "Houston Gold and Silver Buyer, Valued Precisely.",
  url: `${siteUrl}/`,
  parentOrganization: { "@id": organizationId },
  logo: { "@id": `${siteUrl}/#logo` },
  image: [`${siteUrl}/assets/v2/og-default-1200x630.jpg`, `${siteUrl}/assets/v2/hero-home-1600.webp`],
  telephone: phoneHref,
  email,
  address: postalAddress,
  geo: { "@type": "GeoCoordinates", ...geoCoordinates },
  hasMap: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${street}, ${cityLine}`)}`,
  openingHoursSpecification: openingHours.map(({ days, opens, closes }) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: days, opens, closes })),
  ...(sameAsProfiles.length ? { sameAs: sameAsProfiles } : {}),
  currenciesAccepted: "USD",
  areaServed: [
    { "@type": "AdministrativeArea", name: business.serviceArea },
    ...serviceCities.map((name) => ({ "@type": "City", name, containedInPlace: { "@type": "State", name: "Texas" } }))
  ],
  knowsAbout: [
    "Gold buying",
    "Gold jewelry and gold coin buying",
    "Platinum and palladium buying",
    "Gold, silver, and PGM refining",
    "Scrap silver buying",
    "Silver refining",
    "Silver oxide watch battery recycling",
    "X-ray film silver recovery",
    "Industrial NDT film recycling",
    "Dental scrap buying",
    "Silver coin and bullion buying",
    "Sterling silver and flatware buying",
    "Industrial silver scrap recovery",
    "Electronics silver recovery",
    "Laboratory silver recovery",
    "Commercial silver pickup in Houston"
  ],
  hasOfferCatalog: {
    "@type": "OfferCatalog",
    name: "Gold, silver, platinum and palladium AG Refining buys",
    itemListElement: [
      ...["Gold", "Platinum", "Palladium"].map((metal) => ({ "@type": "Offer", itemOffered: { "@type": "Service", "@id": `${siteUrl}/${metal.toLowerCase()}-buyer-houston#service`, name: `${metal} Buyer in Houston`, url: `${siteUrl}/${metal.toLowerCase()}-buyer-houston` } })),
      ...materialPages.map((page) => ({
        "@type": "Offer",
        itemOffered: { "@type": "Service", "@id": `${siteUrl}/${page.path}#service`, name: page.title.split(" | ")[0], url: `${siteUrl}/${page.path}` }
      }))
    ]
  }
};

const websiteSchema = {
  "@type": "WebSite",
  "@id": websiteId,
  url: `${siteUrl}/`,
  name: siteName,
  description: businessDescription,
  publisher: { "@id": organizationId },
  inLanguage: ["en", "es"]
};

function serviceSchema(page) {
  const name = page.title.split(" | ")[0];
  const location = Boolean(page.city);
  return {
    "@type": "Service",
    "@id": `${siteUrl}/${page.path}#service`,
    name,
    description: page.description,
    url: `${siteUrl}/${page.path}`,
    serviceType: location ? `Gold and silver buying and pickup in ${page.city}, Texas` : name,
    category: "Precious metal recycling",
    image: `${siteUrl}/assets/${page.image}`,
    provider: { "@id": businessId },
    areaServed: location
      ? { "@type": "City", name: page.city, containedInPlace: { "@type": "State", name: "Texas" } }
      : { "@type": "AdministrativeArea", name: "Greater Houston Metro Area" },
    availableChannel: {
      "@type": "ServiceChannel",
      serviceUrl: `${siteUrl}/contact?intent=pickup`,
      servicePhone: { "@type": "ContactPoint", telephone: phoneHref, contactType: "sales", availableLanguage: ["English", "Spanish"] }
    }
  };
}

// The gold, platinum and palladium landing pages: one Service each, offered by the shop.
function metalServiceSchema(page) {
  return {
    "@type": "Service",
    "@id": `${siteUrl}/${page.path}#service`,
    name: page.heading.split(",")[0],
    description: page.description,
    url: `${siteUrl}/${page.path}`,
    serviceType: `${page.eyebrow} buying`,
    category: "Precious metal recycling",
    provider: { "@id": businessId },
    areaServed: { "@type": "AdministrativeArea", name: "Greater Houston Metro Area" },
    availableChannel: {
      "@type": "ServiceChannel",
      serviceUrl: `${siteUrl}/contact?intent=pickup`,
      servicePhone: { "@type": "ContactPoint", telephone: phoneHref, contactType: "sales", availableLanguage: ["English", "Spanish"] }
    }
  };
}

function breadcrumbSchema(content, canonical) {
  const list = /<nav class="breadcrumbs"[^>]*><ol>([\s\S]*?)<\/ol><\/nav>/.exec(content);
  if (!list) return null;
  const items = [...list[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map(([, inner]) => {
    const link = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(inner);
    return link ? { name: plainText(link[2]), href: link[1] } : { name: plainText(inner), href: null };
  });
  if (items.length < 2) return null;
  return {
    "@type": "BreadcrumbList",
    "@id": `${canonical}#breadcrumb`,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.href ? `${siteUrl}${item.href === "/" ? "/" : item.href}` : canonical
    }))
  };
}

function webPageSchema({ canonical, title, description, lang, pageType, image, datePublished, dateModified, breadcrumb }) {
  const size = ogSize(image);
  return {
    "@type": pageType,
    "@id": `${canonical}#webpage`,
    url: canonical,
    name: title,
    description,
    isPartOf: { "@id": websiteId },
    about: { "@id": businessId },
    publisher: { "@id": organizationId },
    inLanguage: lang,
    datePublished,
    dateModified,
    primaryImageOfPage: { "@type": "ImageObject", url: `${siteUrl}/assets/${image}`, width: size.w, height: size.h },
    ...(breadcrumb ? { breadcrumb: { "@id": breadcrumb["@id"] } } : {})
  };
}

// og:image dimensions have to match the file actually referenced, or link
// previews crop to the wrong ratio. Sizes come from the presets in
// scripts/optimize-asset.mjs.
function ogSize(image) {
  if (image.endsWith("-1600.webp")) return { w: 1600, h: 900 };
  if (/^v2\/(?:material|service-area)-.*-1280\.webp$/.test(image)) return { w: 1280, h: 960 };
  if (responsiveFourByThreeFiles.has(image)) return { w: 1280, h: 960 };
  if (image.endsWith("-1280.webp")) return { w: 1280, h: 819 };
  if (image.startsWith("ag-silver-social")) return { w: 1200, h: 675 };
  return { w: 1200, h: 630 };
}

// The link-preview card for each section of the site (Media v2, 1200x630 JPEG).
const defaultSocialImage = "v2/og-default-1200x630.jpg";
function sectionSocialImage(path) {
  if (path === "accepted-materials" || /^(?:gold|platinum|palladium)-buyer-houston$/.test(path) || materialPages.some((page) => page.path === path)) return "v2/og-materials-1200x630.jpg";
  if (path === "industries" || industryPages.some((page) => page.path === path)) return "v2/og-industries-1200x630.jpg";
  if (path === "service-areas" || locationPages.some((page) => page.path === path) || areaPages.some((page) => page.path === path)) return "v2/og-areas-1200x630.jpg";
  if (path === "guides" || path.startsWith("guides/")) return "v2/og-guides-1200x630.jpg";
  return defaultSocialImage;
}

// Links from buying pages to the guides published on December 31, 2026.
const buyingPageGuides = {
  "silver-oxide-watch-battery-recycling-houston": [
    "guides/where-to-sell-silver-oxide-batteries-houston",
    "guides/how-silver-oxide-batteries-are-valued"
  ],
  "gold-buyer-houston": [
    "guides/where-to-sell-gold-in-houston",
    "guides/selling-gold-and-silver-jewelry-houston"
  ],
  "platinum-buyer-houston": [
    "guides/selling-platinum-and-palladium-houston"
  ],
  "palladium-buyer-houston": [
    "guides/selling-platinum-and-palladium-houston"
  ],
  "houston-silver-buyer": [
    "guides/where-to-sell-silver-in-houston",
    "guides/where-to-sell-gold-in-houston"
  ],
  "scrap-silver-buyer-houston": [
    "guides/where-to-sell-silver-in-houston"
  ],
  "sell-silver-bars-houston": [
    "guides/where-to-sell-silver-in-houston"
  ],
  "sell-silver-coins-houston": [
    "guides/selling-silver-coins-houston-questions"
  ],
  "scrap-silver-jewelry": [
    "guides/selling-gold-and-silver-jewelry-houston"
  ],
  "silver-flatware-buyer-houston": [
    "guides/selling-sterling-flatware-houston-questions"
  ],
  "sell-estate-silver-houston": [
    "guides/selling-sterling-flatware-houston-questions",
    "guides/selling-silver-coins-houston-questions"
  ],
  "dental-scrap-buyer-houston": [
    "guides/selling-dental-gold-houston"
  ],
  "dental-lab-silver-recycling": [
    "guides/selling-dental-gold-houston"
  ],
  "jewelry-store-silver-recycling-houston": [
    "guides/selling-jeweler-sweeps-houston",
    "guides/where-to-sell-silver-oxide-batteries-houston"
  ]
};
function buyingGuideCards(path) {
  const linked = buyingPageGuides[path];
  if (!linked) return "";
  const cards = linked.map((guidePath) => {
    const guide = guides.find((item) => item.path === guidePath);
    if (!guide) throw new Error("Missing guide " + guidePath);
    return '<a class="related-card" href="/' + guide.path + '"><span>' + guide.eyebrow + '</span><h3>' + guide.heading + '</h3><p>' + xmlEscape(guide.description) + '</p><b>' + arrow + '</b></a>';
  }).join("");
  return '<section class="section related"><div class="shell"><div class="section-title-row"><div><p class="eyebrow">Seller Guides</p><h2>Read Before You Sell.</h2></div></div><div class="related-grid editorial-index">' + cards + '</div></div></section>\n    ';
}

function document({
  title,
  description,
  path = "",
  content,
  lang = "en",
  bodyClass = "",
  pageSchema = [],
  image,
  social,
  robots = "index,follow,max-image-preview:large",
  materialGuide = true,
  chrome = true,
  moduleScripts = [],
  pageType = "WebPage",
  datePublished = firstPublished,
  dateModified = ""
}) {
  ({ title, description } = { title, description, ...(metadata[path || "/"] || {}) });
  if (buyingPageGuides[path] && !["gold-buyer-houston", "platinum-buyer-houston", "palladium-buyer-houston", "sell-estate-silver-houston"].includes(path)) {
    const at = content.indexOf('<section class="conversion-band');
    if (at < 0) throw new Error("No place for related guides on " + path);
    content = content.slice(0, at) + buyingGuideCards(path) + content.slice(at);
  }
  const headTitle = xmlEscape(title);
  const headDescription = xmlEscape(description);
  const locale = lang === "es" ? "es" : "en";
  const canonical = path ? `${siteUrl}/${path}` : `${siteUrl}/`;
  const art = pageArt[path];
  social ||= sectionSocialImage(path);
  image ||= art ? `v2/${art.base}-1600.webp` : social;
  const portalPage = bodyClass.split(/\s+/).includes("portal-page");
  const indexable = !robots.includes("noindex");
  const breadcrumb = indexable ? breadcrumbSchema(content, canonical) : null;
  const schema = [
    // The owner's Person node leads the graph, so a reader that takes the first named person finds the
    // person who runs the business rather than the founder named inside the Organization node.
    founderSchema,
    organizationSchema,
    localBusinessSchema,
    websiteSchema,
    ...(indexable ? [webPageSchema({ canonical, title, description, lang: locale, pageType, image, datePublished, dateModified: dateModified || "__AG_LASTMOD__", breadcrumb })] : []),
    ...(breadcrumb ? [breadcrumb] : []),
    ...pageSchema
  ];
  const bilingual = path === "" || path === "espanol";
  const alternateLinks = bilingual
    ? `<link rel="alternate" hreflang="en-US" href="${siteUrl}/">
    <link rel="alternate" hreflang="es-US" href="${siteUrl}/espanol">
    <link rel="alternate" hreflang="x-default" href="${siteUrl}/">`
    : `<link rel="alternate" hreflang="${locale === "es" ? "es-US" : "en-US"}" href="${canonical}">
    <link rel="alternate" hreflang="x-default" href="${canonical}">`;
  const extraHead = [
    bilingual ? `<meta property="og:locale:alternate" content="${locale === "es" ? "en_US" : "es_US"}">` : "",
    alternateLinks,
    googleSiteVerification ? `<meta name="google-site-verification" content="${googleSiteVerification}">` : "",
    bingSiteVerification ? `<meta name="msvalidate.01" content="${bingSiteVerification}">` : ""
  ].filter(Boolean).join("\n    ");
  const homepage = bodyClass.split(/\s+/).includes("home-page");
  const themeColor = homepage ? "#000000" : portalPage ? "#060d1c" : "#f1ede4";
  // Indexable pages get a Markdown twin for AI agents, advertised in the head.
  const markdownTwin = indexable && chrome && path !== "404";
  const dateToken = "__AG_LASTMOD__";
  const html = withFormAnchor(normalizeTitleCaseMarkup(`<!DOCTYPE html>
<html lang="${lang}"${homepage ? ' class="home-document"' : ""}>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <title>${headTitle}</title>
    <meta name="description" content="${headDescription}">
    <link rel="canonical" href="${canonical}">
    ${markdownTwin ? `<link rel="alternate" type="text/markdown" href="/${markdownPath(path)}" title="Markdown version of this page">` : ""}
    <meta name="robots" content="${robots}">
    <meta name="theme-color" content="${themeColor}">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <meta name="apple-mobile-web-app-title" content="AG Refining">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="AG Refining">
    <meta property="og:title" content="${headTitle}">
    <meta property="og:description" content="${headDescription}">
    <meta property="og:url" content="${canonical}">
    <meta property="og:image" content="${siteUrl}/assets/${social}">
    <meta property="og:image:width" content="${ogSize(social).w}">
    <meta property="og:image:height" content="${ogSize(social).h}">
    <meta property="og:image:alt" content="${siteName}: Houston gold and silver buyer near Hobby Airport">
    <meta property="og:locale" content="${locale === "es" ? "es_US" : "en_US"}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${headTitle}">
    <meta name="twitter:description" content="${headDescription}">
    <meta name="twitter:image:alt" content="${siteName}: Houston gold and silver buyer near Hobby Airport">
    <meta name="twitter:image" content="${siteUrl}/assets/${social}">
    <meta name="author" content="${siteName}">
    <meta name="geo.region" content="US-TX">
    <meta name="geo.placename" content="Houston, Texas">
    <meta name="geo.position" content="${geoCoordinates.latitude};${geoCoordinates.longitude}">
    <meta name="ICBM" content="${geoCoordinates.latitude}, ${geoCoordinates.longitude}">
    ${extraHead}
    <link rel="icon" href="/favicon.ico" sizes="48x48">
    <link rel="icon" href="/assets/ag-icon-192.png" type="image/png" sizes="192x192">
    <link rel="icon" href="/assets/ag-mark-path.svg" type="image/svg+xml">
    <link rel="apple-touch-icon" href="/desk/icon-180.png">
    <link rel="preload" href="/assets/fonts/newsreader-latin-opsz.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="preload" href="/assets/fonts/manrope-latin-wght.woff2" as="font" type="font/woff2" crossorigin>
    ${art?.kind === "hero" ? pageHeroPreload(path) : ""}
    <link rel="stylesheet" href="/style.css?v=20261204-porsche">
    ${path === "blogs" ? '<link rel="stylesheet" href="/blogs.css">' : ""}
    ${homepage ? '<script>(function(){var d=document.documentElement;function f(){try{var h=window.innerHeight||0;if(window.navigator.standalone===true&&window.screen){var a=window.screen.width,b=window.screen.height;h=Math.max(h,window.innerWidth>window.innerHeight?Math.min(a,b):Math.max(a,b))}if(h>0)d.style.setProperty("--hero-floor",h+"px")}catch(e){}}f();window.addEventListener("resize",f);window.addEventListener("orientationchange",f);window.addEventListener("pageshow",f)})();if(!(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)){document.documentElement.classList.add("hdr-live")}if(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches){document.documentElement.dataset.loaderState="ready"}else{document.documentElement.dataset.loaderState="loading";window.__agLoaderFailOpen=setTimeout(function(){document.documentElement.dataset.loaderState="ready";var loader=document.querySelector("[data-home-loader]");if(loader){loader.dataset.loaderState="ready";loader.setAttribute("aria-hidden","true");loader.setAttribute("inert","");loader.inert=true}},1200)}</script>' : ""}
    ${schemaTag({ "@context": "https://schema.org", "@graph": schema })}
  </head>
  <body data-design="silver-atelier"${homepage ? ' id="top"' : ""}${bodyClass ? ` class="${bodyClass}"` : ""}>
    ${chrome ? `<a class="skip" href="#main">${locale === "es" ? "Saltar al contenido" : "Skip to content"}</a>` : ""}
    ${homepage ? renderHomeLoader() : ""}
    ${chrome ? renderNav(locale, homepage) : ""}
    ${chrome && !homepage && path !== "account" && path !== "blogs" ? renderSpotBar(locale) : ""}
    <main id="main">${content}${path === "blogs" ? renderSpotBar(locale) : ""}</main>
    ${chrome ? renderMobileActions(locale, content) : ""}
    ${chrome ? renderFooter(locale, path) : ""}
    <script src="/site.js?v=20261204-porsche" defer></script>
    ${homepage ? '<script src="/home-header-reveal.js?v=20261204-porsche" defer></script>' : ""}
    ${homepage ? '<script type="module" src="/home-loader.js?v=20260813-loader"></script>' : ""}
    ${chrome ? '<script type="module" src="/materials-disclosure.js?v=20260810-materials"></script>' : ""}
    ${moduleScripts.map((src) => `<script type="module" src="${src}"></script>`).join("\n    ")}
  </body>
</html>`, locale), locale);
  const modified = indexable ? pageLastmod(path, html) : buildDate;
  if (markdownTwin) writeMarkdownTwin({ path, canonical, html, locale, modified });
  return html.replaceAll(dateToken, modified);
}

// The Markdown twin: the page's own words, then the business facts every answer needs.
function writeMarkdownTwin({ path, canonical, html, locale, modified }) {
  const main = /<main id="main">([\s\S]*)<\/main>/.exec(html)?.[1] ?? "";
  const description = /<meta name="description" content="([^"]*)">/.exec(html)?.[1] ?? "";
  const spanish = locale === "es";
  const body = htmlToMarkdown(main, siteUrl);
  const facts = spanish
    ? ["## AG Refining", "", `- Dirección: ${street}, ${cityLine}`, `- Teléfono: ${phoneDisplay}`, `- Correo: ${email}`, "- Horario: lunes a viernes de 9:00 AM a 5:00 PM, sábado de 9:00 AM a 12:00 PM, cerrado el domingo", `- Sitio web: ${siteUrl}/`]
    : ["## AG Refining", "", `- Address: ${street}, ${cityLine}`, `- Phone: ${phoneDisplay}`, `- Email: ${email}`, `- Hours: ${hoursLine}`, `- Website: ${siteUrl}/`];
  const text = [
    body,
    "",
    "---",
    "",
    `${spanish ? "Página" : "Page"}: ${canonical}`,
    "",
    `${spanish ? "Resumen" : "Summary"}: ${description.replace(/&amp;/g, "&")}`,
    "",
    `${spanish ? "Última actualización" : "Last updated"}: ${modified}`,
    "",
    ...facts,
    ""
  ].join("\n");
  const file = join(out, markdownPath(path));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

// Every pickup call to action opens the standalone portal: "/contact?intent=pickup..." becomes
// "/sell?intent=pickup..." (the material, if any, rides along). Spanish pages link to "/vender".
function withFormAnchor(html, locale = "en") {
  if (locale === "es") return html;
  return html
    .replace(/href="\/contact\?(intent=(?:pickup|quote)[^"#]*)"/g, 'href="/sell?$1"')
    .replace('<form class="intake-panel" action="/contact" method="get"', '<form class="intake-panel" action="/sell" method="get"');
}

// Full-bleed map band. One static, muted street map image kept in the repo (no map service, no key),
// a CSS pin, the address, and a Get Directions action. site.js points the links at the visitor's own
// maps app: Apple Maps on iPhone, iPad and Mac, a geo: link on Android, Google Maps elsewhere.
function renderMapBand({ home = false } = {}) {
  const destination = `${street}, ${cityLine}`;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${siteName}, ${destination}`)}`;
  return `<section class="location-section map-band" aria-labelledby="map-band-title">
    <a class="map-band-map" href="${directions}" target="_blank" rel="noopener" data-directions data-destination="${destination}" data-place="${siteName}" aria-label="Get directions to ${siteName}, ${destination}">
      <picture>
        <source media="(max-width: 700px)" srcset="/images/ag-refining-map-hobby-airport-mobile.webp" width="1100" height="1100">
        <img src="/images/ag-refining-map-hobby-airport.webp" alt="Street map of the area around ${siteName} on Airport Blvd. near Hobby Airport" width="2560" height="1100" loading="lazy" decoding="async">
      </picture>
      <span class="map-band-pin" aria-hidden="true"></span>
    </a>
    <div class="map-band-card">
      ${home ? "" : '<p class="eyebrow">Visit</p>'}
      <h2 id="map-band-title">${home ? "Visit Us Near Hobby Airport." : "Near Hobby Airport"}</h2>
      <address>${street}<br>${cityLine}</address>
      <p class="map-band-hours">${hoursLine}</p>
      ${home
        ? `<div class="map-band-actions"><a class="button button-primary" href="tel:${phoneHref}">Call ${phoneDisplay}</a><a class="button button-secondary" href="${directions}" target="_blank" rel="noopener" data-directions data-destination="${destination}" data-place="${siteName}">Get Directions</a></div>`
        : `<a class="button button-primary" href="${directions}" target="_blank" rel="noopener" data-directions data-destination="${destination}" data-place="${siteName}">Get Directions ${arrow}</a>
      <a class="phone-link map-band-call" href="tel:${phoneHref}">Call ${phoneDisplay}</a>`}
      <p class="location-note">Please call before visiting.</p>
    </div>
    <p class="map-band-credit">Map data <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a></p>
  </section>`;
}

// Standalone sell portal: only the questions, a Close link, and a slim map strip at the very bottom.
// No header, menu, logo bar, footer or other sections. site.js locks it to the screen on phones.
function renderPortal(locale = "en") {
  const es = locale === "es";
  return `<section class="portal" data-portal>
    <picture class="portal-backdrop"><source media="(min-aspect-ratio: 3/4)" srcset="/assets/v2/portal-4x5.webp" width="1080" height="1350"><img src="/assets/v2/portal-9x16.webp" alt="" width="1080" height="1920" decoding="async"></picture>
    <a class="portal-close" href="${es ? "/espanol" : "/"}"${es ? "" : ""} aria-label="${es ? "Cerrar y volver al sitio" : "Close and go back to the site"}">${es ? "Cerrar" : "Close"}<span aria-hidden="true"></span></a>
    <div id="${es ? "solicitud" : "get-paid"}" class="portal-body">
      <h1 class="visually-hidden">${es ? "Venda Su Oro y Plata a AG Refining" : "Sell Your Gold and Silver to AG Refining"}</h1>
      <div class="portal-card">
      ${renderReviewForm({ locale })}
      <p class="flow-call"><a class="phone-link" href="tel:${phoneHref}">${es ? `O llame al ${phoneDisplay}` : `Or call ${phoneDisplay}`}</a></p>
      </div>
    </div>
  </section>`;
}

function breadcrumbs(items) {
  return `<nav class="breadcrumbs" aria-label="Breadcrumb"><ol>${items.map(([label, href], index) => `<li>${href && index < items.length - 1 ? `<a href="${href}">${label}</a>` : label}</li>`).join("")}</ol></nav>`;
}

function faqMarkup(items) {
  return `<div class="faq-list">${items.map(([question, answer]) => `<details><summary>${question}<span aria-hidden="true"></span></summary><div><p>${answer}</p></div></details>`).join("")}</div>`;
}

function faqSchema(items) {
  return {
    "@type": "FAQPage",
    mainEntity: items.map(([name, text]) => ({
      "@type": "Question",
      name,
      acceptedAnswer: { "@type": "Answer", text }
    }))
  };
}

function assayLine(label = "Ag / 47") {
  return `<div class="assay-line" aria-hidden="true"><span>${label}</span><i></i></div>`;
}


const featuredMaterials = [
  ["Scrap Silver Jewelry", "scrap-silver-jewelry", "Jewelry, flatware, coins, and mixed silver items."],
  ["Industrial NDT Film", "industrial-x-ray-silver-recycling", "Industrial radiography film from NDT programs."],
  ["Silver Coins", "sell-silver-coins-houston", "Single coins, mixed lots, and estate collections evaluated with care."],
  ["Silver Oxide Batteries", "silver-oxide-watch-battery-recycling-houston", "Sorted commercial lots from watch and jewelry businesses."],
  ["Medical X-Ray Film", "medical-x-ray-recycling", "Film from medical, dental, and imaging facilities."],
  ["Sterling and Flatware", "silver-flatware-buyer-houston", "Sterling flatware, serving pieces, trays, and estate collections."]
];

// Three steps, per the Dec 21, 2026 review with Dennis (it was four): pickup is now part of Schedule.
// The pay line is said once on a page, never in the steps, the questions or the footer as well.
const payLine = "In most cases, we can weigh and pay in one simple transaction.";
const threeSteps = [
  ["Contact Us", "Call or send the short form. Tell us what you have: gold, silver, platinum, coins, or business material."],
  ["Schedule", "Pick a time to bring it to the shop. For larger lots, we come to your home, office, or facility in the Houston Metro Area."],
  ["Weigh & Pay", "We weigh it in front of you and price it at the live market. Accept the offer and get paid."]
];
// The home page keeps each step to one short line; How It Works carries the full copy.
const threeStepShort = [
  "Call or send the short form.",
  "Visit the shop, or we come to you for larger lots.",
  "Accept the offer. Get paid."
];
// The accepted metals matrix: a plain yes or no, right on the page.
const acceptedMatrix = [
  ["Gold jewelry, scrap gold, and charms", true],
  ["Gold coins and gold bars", true],
  ["Sterling silver, silver coins, and silver bars", true],
  ["Scrap and industrial silver", true],
  ["Platinum and palladium", true],
  ["Dental gold, dental alloys, and lab scrap", true],
  ["X-ray and NDT film", true],
  ["Silver oxide watch batteries", true],
  ["Silver-plated items", false],
  ["Costume jewelry and base metals", false],
  ["Lithium and alkaline batteries", false]
];
function renderAcceptedMatrix() {
  return `<table class="accepted-matrix"><caption class="visually-hidden">Metals and materials AG Refining accepts</caption>
    <thead><tr><th scope="col">Material</th><th scope="col">We Buy It</th></tr></thead>
    <tbody>${acceptedMatrix.map(([name, yes]) => `<tr><th scope="row">${name}</th><td class="${yes ? "is-yes" : "is-no"}">${yes ? "Yes" : "No"}</td></tr>`).join("")}</tbody></table>`;
}
// The live spot price bar: gold, silver and platinum in dollars per troy ounce, filled in by site.js.
function renderSpotBar(locale = "en") {
  const es = locale === "es";
  // Each metal is marked by one slim bar in its own brushed tone. No icons.
  const metals = [
    ["gold", es ? "Oro" : "Gold", "Au", 79],
    ["silver", es ? "Plata" : "Silver", "Ag", 47],
    ["platinum", es ? "Platino" : "Platinum", "Pt", 78],
    ["palladium", es ? "Paladio" : "Palladium", "Pd", 46]
  ];
  // The page as served holds no price, no "loading" word and no failure sentence: the script fills in the
  // state it is really in (loading, live, delayed, cached or unavailable). The reference-price note is always there.
  const t = es
    ? { aria: "Precios spot de metales preciosos, dólares por onza troy. Son precios de referencia del mercado, no ofertas de compra.", idle: "Precios del Mercado", live: "Mercado en Vivo", delayed: "Precios con Retraso", cached: "Últimos Precios Conocidos", unit: "USD por Onza Troy", asOf: "A las", updated: "Precios actualizados a las", off: "Los precios del mercado no están disponibles en este momento. Llame a AG Refining para una evaluación actual:", note: "Los precios spot son precios de referencia del mercado, no ofertas de compra. Su oferta se hace después de pesar el material y confirmar su contenido de metal.", noscript: "Los precios en vivo necesitan JavaScript. Para una evaluación actual, llame al" }
    : { aria: "Precious metal spot prices, US dollars per troy ounce. These are market reference prices, not purchase offers.", idle: "Market Prices", live: "Live Market", delayed: "Delayed Prices", cached: "Last Known Prices", unit: "USD per Troy Ounce", asOf: "As of", updated: "Prices updated at", off: "Market pricing is temporarily unavailable. Contact AG Refining for a current evaluation:", note: "Spot prices are market reference prices, not purchase offers. Your offer is made after we weigh the material and confirm its metal content.", noscript: "Live prices need JavaScript. For a current evaluation, call" };
  return `<section class="spot-bar" id="spot" data-spot-bar data-state="loading" aria-label="${t.aria}">
    <div class="shell spot-inner">
      <p class="spot-title"><span class="spot-live"><i class="spot-dot" aria-hidden="true"></i><span data-spot-label data-idle="${t.idle}" data-live="${t.live}" data-delayed="${t.delayed}" data-cached="${t.cached}">${t.idle}</span></span><span class="spot-unit" data-spot-unit data-label="${t.unit}" data-as-of="${t.asOf}">${t.unit}</span><span class="visually-hidden" data-spot-time data-updated="${t.updated}" aria-live="polite"></span></p>
      <ul class="spot-list">${metals.map(([m, name]) => `<li data-metal="${m}" data-dir="flat"><span class="spot-bar-mark" aria-hidden="true"></span><span class="spot-name">${name}</span><b class="spot-price"><span data-price></span><small>/oz</small></b><span class="spot-change" data-change></span></li>`).join("")}</ul>
      <p class="spot-off" data-spot-off data-message="${t.off}" data-phone="${phoneDisplay}" data-tel="${phoneHref}" hidden></p>
    </div>
    <p class="shell spot-note">${t.note}</p>
    <noscript><p class="shell spot-note">${t.noscript} <a href="tel:${phoneHref}">${phoneDisplay}</a>.</p></noscript>
  </section>`;
}

const homeFaqs = [
  ["Where can I sell gold and silver in Houston near Hobby Airport?", `AG Refining buys gold, silver, platinum, and palladium at ${street}, ${cityLine}, near William P. Hobby Airport. Hours are ${hoursLine}. Please call ${phoneDisplay} before visiting.`],
  ["What types of customers does AG Refining serve?", "We buy gold, silver, platinum, and palladium from individuals, families, and estates, and we work with commercial, industrial, medical, educational, manufacturing, and recycling businesses throughout the Houston Metro Area."],
  ["Do you offer free pickup?", "Yes. Free pickup may be available throughout the Houston Metro Area for larger lots."],
  ["Do you weigh materials on-site?", "Yes. We perform on-site weighing for pickups so you can see the weight before payment."],
  ["Do you buy gold, platinum, and palladium too?", "Yes. We buy gold jewelry, gold coins, gold and silver charms, and scrap gold, and we buy platinum and palladium in any form, along with silver. See the <a href=\"/gold-buyer-houston\">gold</a>, <a href=\"/platinum-buyer-houston\">platinum</a>, and <a href=\"/palladium-buyer-houston\">palladium</a> pages."],
  ["When do I get paid?", `In most cases, right after we weigh it and you accept the offer. Lots that need a lab assay are paid when the result is back.`],
  ["What areas do you serve?", "We serve Houston, Pearland, Pasadena, Sugar Land, Katy, Cypress, Spring, The Woodlands, Conroe, Humble, Baytown, League City, Friendswood, Missouri City, Richmond, Rosenberg, Tomball, Bellaire, Deer Park, La Porte, Texas City, Galveston, and nearby communities."],
  ["Why choose AG Refining?", "Customers choose AG Refining for honest pricing at the live market price, professional service, free pickup, on-site weighing, and direct Houston-based support."]
];

const home = `
  <section class="atelier-hero">
    <div class="cinematic-hero-media" aria-hidden="true" data-cinematic-hero-media>
      <picture class="cinematic-hero-poster" data-cinematic-poster>
        <source media="(max-width: 767px), (orientation: portrait)" srcset="/images/ag-refining-process-01-pile-poster-mobile.webp" width="540" height="960">
        <img src="/images/ag-refining-process-01-pile-poster.webp" alt="Tarnished silver chains, rings, coins and a spoon gathered on dark cloth" width="1920" height="1080" fetchpriority="high">
      </picture>
      <div class="cinematic-hero-video-stack" data-cinematic-video-stack>
        <video class="cinematic-hero-video" autoplay muted playsinline aria-hidden="true" tabindex="-1" preload="none" data-video-layer="0">
          <source data-video-format="webm" type='video/webm; codecs="vp9"'>
          <source data-video-format="mp4" type='video/mp4; codecs="avc1.64001F"'>
        </video>
        <video class="cinematic-hero-video" autoplay muted playsinline aria-hidden="true" tabindex="-1" preload="none" data-video-layer="1">
          <source data-video-format="webm" type='video/webm; codecs="vp9"'>
          <source data-video-format="mp4" type='video/mp4; codecs="avc1.64001F"'>
        </video>
      </div>
    </div>
    <script>(function(){try{var v=document.querySelector('[data-video-layer="0"]');if(!v)return;var p=window.matchMedia&&window.matchMedia("(max-width: 767px), (orientation: portrait)").matches;var b="/videos/ag-refining-process-01-pile"+(p?"-mobile":"");var w=v.querySelector('[data-video-format="webm"]');var m=v.querySelector('[data-video-format="mp4"]');if(w)w.setAttribute("src",b+".webm");if(m)m.setAttribute("src",b+".mp4");v.muted=true;v.defaultMuted=true;v.playsInline=true;v.preload="auto";v.setAttribute("data-early-clip",b);v.load();var q=v.play();if(q&&q.catch)q.catch(function(){})}catch(e){}})()</script>
    <div class="cinematic-hero-overlay" aria-hidden="true"></div>
    <div class="shell hero-commercial-grid">
      <div class="hero-copy">
        <h1>Houston Gold and Silver Buyer, Valued Precisely.</h1>
        <p class="hero-lede">See the weight. You decide.</p>
        <div class="hero-actions">
          <a class="button button-primary" href="/contact?intent=pickup">${primaryCta}</a>
        </div>
      </div>
    </div>
  </section>

  ${renderSpotBar("en")}

  <section class="section home-metals" aria-labelledby="metals-title">
    <div class="shell">
      <header class="home-head"><h2 id="metals-title">Gold, Silver, Platinum and Palladium.</h2><p>Weighed in front of you, priced at the live market.</p></header>
      ${renderMetalTiles({ gold: "/gold-buyer-houston", silver: "/accepted-materials", platinum: "/platinum-buyer-houston", palladium: "/palladium-buyer-houston" })}
    </div>
  </section>

  <section class="section home-steps" aria-labelledby="steps-title">
    <div class="shell home-split">
      <header class="home-head"><h2 id="steps-title">Three Simple Steps.</h2><p>${payLine}</p></header>
      <div class="process-steps step-rows">
        ${threeSteps.map(([h, p], i) => `<article><span>0${i + 1}</span><div><h3>${h}</h3><p>${threeStepShort[i]}</p></div></article>`).join("")}
      </div>
    </div>
  </section>

  ${renderMapBand({ home: true })}

  <section class="section faq-section home-faq" aria-labelledby="faq-title">
    <div class="shell home-split">
      <header class="home-head"><h2 id="faq-title">Questions.</h2><p>Short answers before you visit or call.</p></header>
      ${faqMarkup(homeFaqs)}
    </div>
  </section>

  <section class="conversion-band">
    <div class="shell" data-reveal>
      <h2>Let Us Come to You.</h2>
      <p>Tell us what you have and we will give you a quote on the spot.</p>
      <div class="hero-actions hero-actions-center">
        <a class="button button-inverse" href="/contact?intent=pickup">${primaryCta} ${arrow}</a>
      </div>
    </div>
  </section>`;

writeFileSync(join(out, "index.html"), document({
  title: "AG Refining | Houston Gold and Silver Buyer Near Hobby Airport",
  description: "Sell gold, silver, and platinum in Houston with AG Refining near Hobby Airport. Live spot prices, on-site weighing, and in most transactions we weigh and pay in one visit.",
  content: home,
  moduleScripts: ["/cinematic-hero-video.js"],
  bodyClass: "home-page",
  pageSchema: [faqSchema(homeFaqs)],
  materialGuide: false
}));

// The Account icon in the header lands here. There is no customer login, so the page is two
// plain choices and a quiet staff link. It is noindex and stays out of the sitemap.
mkdirSync(join(out, "account"), { recursive: true });
writeFileSync(join(out, "account", "index.html"), document({
  title: "Account | AG Refining",
  description: "Request a pickup or call AG Refining in Houston.",
  path: "account",
  robots: "noindex,follow",
  materialGuide: false,
  bodyClass: "account-page",
  content: `<section class="section account-section" aria-labelledby="account-title">
    <div class="shell home-narrow">
      <header class="home-head"><h1 id="account-title">Welcome.</h1><p>How can we help today?</p></header>
      <div class="choice-cards">
        <a class="choice-card" href="/contact?intent=pickup" data-card-cta><div class="choice-copy"><b>Request a Pickup</b><small>Tell us what you have.</small></div><span class="choice-go" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></a>
        <a class="choice-card" href="tel:${phoneHref}" data-card-cta><div class="choice-copy"><b>Call Us</b><small>${phoneDisplay}</small></div><span class="choice-go" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></a>
      </div>
      <p class="account-team"><a class="button account-team-button" href="/owner">Team Sign In</a></p>
    </div>
  </section>`
}));

function servicePage(page) {
  const related = allServicePages.filter((candidate) => candidate.path !== page.path).slice(0, 3);
  const materialByPath = {
    "scrap-silver-jewelry": "scrap_silver",
    "industrial-x-ray-silver-recycling": "xray_film",
    "sell-silver-coins-houston": "silver_coins",
    "silver-oxide-watch-battery-recycling-houston": "silver_oxide_batteries",
    "medical-x-ray-recycling": "xray_film",
    "scrap-silver-buyer-houston": "scrap_silver",
    "dental-scrap-buyer-houston": "dental_material",
    "industrial-silver-scrap": "industrial_silver"
  };
  const materialQueryValue = page.materialQuery || materialByPath[page.path];
  const materialQuery = materialQueryValue ? `&material=${materialQueryValue}` : "";
  const content = `
    <section class="page-hero service-hero">
      <div class="shell">
        ${breadcrumbs([["Home", "/"], [page.eyebrow, null]])}
        <div class="service-hero-grid">
          <div class="service-hero-copy" data-reveal>
            ${assayLine()}
            <p class="eyebrow">${page.eyebrow}</p>
            <h1>${page.heading}</h1>
            <p>${page.intro}</p>
            ${page.heroGuardrail ? `<p class="material-hero-note">${page.heroGuardrail}</p>` : ""}
            <a class="button button-primary" href="/contact?intent=pickup${materialQuery}">${primaryCta} ${arrow}</a>
          </div>
          ${renderServiceVisual(page, "", page.emblem ? "service-visual service-visual-location" : "service-visual")}
        </div>
      </div>
    </section>
    <section class="answer-band">
      <div class="shell answer-grid">
        <p class="answer-index">What to know</p>
        <div><h2>${page.answerHeading}</h2><p>${page.answerText}</p></div>
      </div>
    </section>
    ${page.localSections ? `<section class="section detail-section local-section">
      <div class="shell detail-grid">
        <aside class="detail-rail"><p class="eyebrow">Local directions</p><h2>Getting Here From ${page.city}.</h2><a class="text-link" href="tel:${phoneHref}">Call ${phoneDisplay} ${arrow}</a></aside>
        <div class="detail-copy">${page.localSections.map(([heading, body]) => `<article data-reveal><h3>${heading}</h3>${body}</article>`).join("")}</div>
      </div>
    </section>` : ""}
    ${page.city ? `<section class="section metals-local" aria-labelledby="metals-local-title">
      <div class="shell"><div class="section-title-row"><div><p class="eyebrow">${page.city}</p><h2 id="metals-local-title">Gold, Silver and Platinum.</h2></div><p class="section-intro-small">${payLine}</p></div>
        <div class="metal-cards metal-cards-compact">
          <a class="metal-card metal-gold" href="/gold-buyer-houston"><h3>Sell Gold</h3><p>Jewelry, coins, charms, and scrap gold.</p></a>
          <a class="metal-card metal-silver" href="/accepted-materials"><h3>Sell Silver</h3><p>Sterling, coins, bars, and scrap silver.</p></a>
          <a class="metal-card metal-platinum" href="/platinum-buyer-houston"><h3>Sell Platinum</h3><p>Platinum and palladium, by confirmed content.</p></a>
        </div></div>
    </section>` : ""}
    <section class="section detail-section">
      <div class="shell detail-grid">
        <aside class="detail-rail"><p class="eyebrow">Simple next steps</p><h2>Know what happens next.</h2><a class="text-link" href="/how-it-works">See the full process ${arrow}</a></aside>
        <div class="detail-copy">${page.details.map(([heading, text]) => `<article data-reveal><h3>${heading}</h3><p>${text}</p></article>`).join("")}</div>
      </div>
    </section>
    <section class="section faq-section">
      <div class="shell faq-grid"><div><p class="eyebrow">Common questions</p><h2>Answers before pickup.</h2></div>${faqMarkup(page.faqs)}</div>
    </section>
    <section class="section related">
      <div class="shell"><div class="section-title-row"><div><p class="eyebrow">Keep exploring</p><h2>More ways we can help.</h2></div></div>
        <div class="related-grid editorial-index">${related.map((item) => `<a class="related-card" href="/${item.path}"><span>${item.eyebrow}</span><h3>${item.heading}</h3><p>${item.intro}</p><b>${arrow}</b></a>`).join("")}</div>
      </div>
    </section>
    <section class="conversion-band"><div class="shell" data-reveal><p class="eyebrow">Start with the material</p><h2>Schedule a Houston pickup.</h2><p>Tell us what you have and we will give you a quote on the spot.</p><a class="button button-inverse" href="/contact?intent=pickup">${primaryCta} ${arrow}</a></div></section>`;
  const dir = join(out, page.path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), document({
    title: page.title,
    description: page.description,
    path: page.path,
    content,
    image: page.image,
    pageSchema: [faqSchema(page.faqs), serviceSchema(page)]
  }));
}

function coinServicePage(page) {
  const coinTypes = [
    "American Silver Eagles",
    "Canadian Silver Maple Leafs",
    "Morgan Silver Dollars",
    "Peace Silver Dollars",
    "Walking Liberty Half Dollars",
    "Franklin Half Dollars",
    "Kennedy Half Dollars (40% and 90% silver)",
    "Mercury Dimes",
    "Roosevelt Silver Dimes",
    "Washington Silver Quarters",
    "Standing Liberty Quarters",
    "Barber Coins",
    "Junk Silver Coins",
    "Proof and Commemorative Silver Coins",
    "Foreign Silver Coins",
    "Estate Silver Coin Collections"
  ];
  const reasons = [
    ["Outstanding customer service", "We answer your questions, explain each step, and never pressure you to sell."],
    ["Industry experience", "Our team understands silver content, weight, condition, and current market values."],
    ["Market-based pricing", "We monitor the silver market and make an offer based on the coins we confirm."],
    ["Honest evaluations", "We show you the factors that affect the offer before you make a decision."],
    ["Fast payment", "Once you accept the offer, we complete the transaction without unnecessary delays."]
  ];
  const process = [
    ["Contact AG Refining", "Tell us what coins you have and how large the collection is."],
    ["Professional evaluation", "We inspect the coin type, silver content, weight, and condition."],
    ["Review your offer and get paid", "We explain the offer using the current silver market and the coins we confirmed. If you choose to sell, we issue prompt payment."]
  ];
  const related = materialPages.filter((candidate) => candidate.path !== page.path).slice(0, 3);
  const content = `
    <section class="page-hero coin-hero">
      <div class="shell">
        ${breadcrumbs([["Home", "/"], ["Materials", "/accepted-materials"], ["Silver coins", null]])}
        <div class="service-hero-grid">
          <div class="service-hero-copy" data-reveal>
            ${assayLine("Ag / Coin evaluation")}
            <p class="eyebrow">${page.eyebrow}</p>
            <h1>${page.heading}</h1>
            <p>${page.intro}</p>
            <div class="coin-hero-actions">
              <a class="button button-primary" href="/contact?intent=pickup&material=silver_coins">${primaryCta} ${arrow}</a>
              <a class="phone-link" href="tel:${phoneHref}">Call ${phoneDisplay}</a>
            </div>
            <p class="coin-hero-note">No pressure to sell. We explain the offer before any transaction.</p>
          </div>
          ${renderServiceVisual(page, "", "service-visual coin-visual")}
        </div>
      </div>
    </section>

    <section class="answer-band coin-answer-band">
      <div class="shell answer-grid">
        <p class="answer-index">A clear evaluation</p>
        <div><h2>${page.answerHeading}</h2><p>${page.answerText}</p></div>
      </div>
    </section>

    <section class="section coin-types-section">
      <div class="shell coin-types-layout">
        <div class="coin-types-intro">
          <p class="eyebrow">Silver coins we buy</p>
          <h2>One coin or a full collection.</h2>
          <p>Circulated, tarnished, and inherited coins may still have strong silver value. Bring the full lot so we can review it clearly.</p>
        </div>
        <ul class="coin-types-list">
          ${coinTypes.map((type) => `<li><span aria-hidden="true"></span>${type}</li>`).join("")}
        </ul>
      </div>
    </section>

    <section class="coin-value-section">
      <div class="shell coin-value-grid">
        <div class="coin-value-mark" aria-hidden="true"><span>47</span><strong>Ag</strong><small>107.868</small></div>
        <div>
          <p class="eyebrow">How we determine value</p>
          <h2>Every offer starts with the facts.</h2>
          <p>We look at the coin type, silver content, total weight, condition, and current silver market. We then explain how those facts affect your offer.</p>
          <p class="coin-caution"><strong>Collector-value note:</strong> Some rare, key-date, certified, or graded coins may be worth more as collectibles than for their silver. A coin specialist may be the better path for those pieces.</p>
        </div>
      </div>
    </section>

    <section class="section coin-reasons-section">
      <div class="shell coin-reasons-layout">
        <div class="coin-reasons-intro">
          <p class="eyebrow">Why choose AG Refining</p>
          <h2>Trusted local service without the pressure.</h2>
          <p>We want you to understand the offer and feel comfortable with your decision.</p>
        </div>
        <div class="coin-reasons-list">
          ${reasons.map(([heading, text]) => `<article><h3>${heading}</h3><p>${text}</p></article>`).join("")}
        </div>
      </div>
    </section>

    <section class="section coin-process-section">
      <div class="shell">
        <div class="section-title-row">
          <div><p class="eyebrow">Our simple selling process</p><h2>Three steps from coins to cash.</h2></div>
          <p class="section-intro-small">You stay in control. The sale happens only after you review and accept the offer.</p>
        </div>
        <ol class="coin-process">
          ${process.map(([heading, text], index) => `<li><span>${String(index + 1).padStart(2, "0")}</span><div><h3>${heading}</h3><p>${text}</p></div></li>`).join("")}
        </ol>
      </div>
    </section>

    <section class="section coin-trust-section">
      <div class="shell coin-trust-grid">
        <div><p class="eyebrow">Houston's trusted silver coin buyer</p><h2>Bring us the collection. Leave with clear answers.</h2></div>
        <div><p>AG Refining serves Houston and nearby communities. We buy from collectors, investors, estates, businesses, and individuals. Our goal is to make each transaction simple, secure, and easy to understand.</p><a class="text-link" href="/about">Read our family story ${arrow}</a></div>
      </div>
    </section>

    <section class="section faq-section">
      <div class="shell faq-grid"><div><p class="eyebrow">Common questions</p><h2>Answers before your evaluation.</h2></div>${faqMarkup(page.faqs)}</div>
    </section>

    <section class="section related">
      <div class="shell"><div class="section-title-row"><div><p class="eyebrow">Other silver materials</p><h2>More ways we can help.</h2></div></div>
        <div class="related-grid editorial-index">${related.map((item) => `<a class="related-card" href="/${item.path}"><span>${item.eyebrow}</span><h3>${item.heading}</h3><p>${item.intro}</p><b>${arrow}</b></a>`).join("")}</div>
      </div>
    </section>

    <section class="conversion-band coin-cta">
      <div class="shell" data-reveal>
        <p class="eyebrow">Ready to sell silver coins?</p>
        <h2>Request your coin evaluation.</h2>
        <p>Tell us what coins you have. We will confirm the right next step before you travel or move the collection.</p>
        <div class="hero-actions hero-actions-center">
          <a class="button button-inverse" href="/contact?intent=pickup&material=silver_coins">${primaryCta} ${arrow}</a>
        </div>
      </div>
    </section>`;
  const dir = join(out, page.path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), document({
    title: page.title,
    description: page.description,
    path: page.path,
    content,
    image: page.image,
    pageSchema: [faqSchema(page.faqs), serviceSchema(page)]
  }));
}

function longMaterialPage(page) {
  const process = [
    ["Share the material", "Tell us what it is, how much you have, its condition, and where it is stored."],
    ["Plan the service", "We confirm the records and handling needs. If approved, we set the evaluation, pickup, weighing, and timing."],
    ["Review the offer", "You decide after we explain the confirmed material, market-based offer, and payment terms."]
  ];
  const related = materialPages
    .filter((candidate) => candidate.path !== page.path)
    .sort((a, b) => Number(Boolean(b.layout)) - Number(Boolean(a.layout)))
    .slice(0, 3);
  const content = `
    <section class="page-hero material-hero">
      <div class="shell">
        ${breadcrumbs([["Home", "/"], ["Materials", "/accepted-materials"], [page.eyebrow, null]])}
        <div class="service-hero-grid">
          <div class="service-hero-copy" data-reveal>
            ${assayLine("Ag / Material review")}
            <p class="eyebrow">${page.eyebrow}</p>
            <h1>${page.heading}</h1>
            <p>${page.intro}</p>
            <div class="material-hero-actions">
              <a class="button button-primary" href="/contact?intent=pickup&material=${page.materialQuery}">${primaryCta} ${arrow}</a>
              <a class="phone-link" href="tel:${phoneHref}">Call ${phoneDisplay}</a>
            </div>
            <p class="material-hero-note">Nothing moves until the material and next step are confirmed.</p>
          </div>
          ${renderServiceVisual(page, "")}
        </div>
      </div>
    </section>

    <section class="answer-band material-answer-band">
      <div class="shell answer-grid">
        <p class="answer-index">What to know</p>
        <div><h2>${page.answerHeading}</h2><p>${page.answerText}</p></div>
      </div>
    </section>

    <section class="section material-types-section">
      <div class="shell material-types-layout">
        <div class="material-types-intro">
          <p class="eyebrow">What we review</p>
          <h2>${page.typesHeading}</h2>
          <p>${page.typesIntro}</p>
        </div>
        <ul class="material-types-list">
          ${page.types.map((type) => `<li><span aria-hidden="true"></span>${type}</li>`).join("")}
        </ul>
      </div>
    </section>

    <section class="handling-inset material-guardrail-section">
      <div class="shell material-guardrail-grid">
        <div class="material-guardrail-mark" aria-hidden="true"><span>47</span><strong>Ag</strong><small>Review first</small></div>
        <div>
          <p class="eyebrow">Before anything moves</p>
          <h2>${page.guardrailHeading}</h2>
          <p>${page.guardrailText}</p>
          <a class="text-link" href="/contact?intent=quote&material=${page.materialQuery}">Ask about your material ${arrow}</a>
        </div>
      </div>
    </section>

    <section class="section material-audience-section">
      <div class="shell material-audience-grid">
        <div>
          <p class="eyebrow">Who we serve</p>
          <h2>${page.audienceHeading}</h2>
          <p>${page.audienceText}</p>
        </div>
        <ul>${page.audiences.map((audience) => `<li>${audience}</li>`).join("")}</ul>
      </div>
    </section>

    <section class="section material-reasons-section">
      <div class="shell material-reasons-layout">
        <div class="material-reasons-intro">
          <p class="eyebrow">Why AG Refining</p>
          <h2>A clear process from review to payment.</h2>
          <p>Every lot is different. We confirm the facts before promising pickup, price, or timing.</p>
        </div>
        <div class="material-reasons-list">
          ${page.reasons.map(([heading, text]) => `<article data-reveal><h3>${heading}</h3><p>${text}</p></article>`).join("")}
        </div>
      </div>
    </section>

    <section class="section material-process-section">
      <div class="shell">
        <div class="section-title-row">
          <div><p class="eyebrow">How it works</p><h2>Three steps. No guesswork.</h2></div>
          <p class="section-intro-small">Pickup, on-site weighing, and prompt payment are available for most materials, locations, and schedules.</p>
        </div>
        <ol class="material-process">
          ${process.map(([heading, text], index) => `<li><span>${String(index + 1).padStart(2, "0")}</span><div><h3>${heading}</h3><p>${text}</p></div></li>`).join("")}
        </ol>
      </div>
    </section>

    <section class="section faq-section">
      <div class="shell faq-grid"><div><p class="eyebrow">Common questions</p><h2>Answers before the material moves.</h2></div>${faqMarkup(page.faqs)}</div>
    </section>

    <section class="section related">
      <div class="shell"><div class="section-title-row"><div><p class="eyebrow">Other silver materials</p><h2>Find the right review path.</h2></div></div>
        <div class="related-grid editorial-index">${related.map((item) => `<a class="related-card" href="/${item.path}"><span>${item.eyebrow}</span><h3>${item.heading}</h3><p>${item.intro}</p><b>${arrow}</b></a>`).join("")}</div>
      </div>
    </section>

    <section class="conversion-band material-cta">
      <div class="shell" data-reveal>
        <p class="eyebrow">Start with the facts</p>
        <h2>${page.ctaHeading}</h2>
        <p>${page.ctaText}</p>
        <div class="hero-actions hero-actions-center">
          <a class="button button-inverse" href="/contact?intent=pickup&material=${page.materialQuery}">${primaryCta} ${arrow}</a>
        </div>
      </div>
    </section>`;
  const dir = join(out, page.path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), document({
    title: page.title,
    description: page.description,
    path: page.path,
    content,
    image: page.image,
    pageSchema: [faqSchema(page.faqs), serviceSchema(page)]
  }));
}

function xrayHubPage(page) {
  const filmPaths = [
    {
      label: "Medical and dental film",
      title: "Medical X-ray Film Recycling",
      text: "For hospitals, clinics, imaging centers, dental practices, and approved record projects.",
      href: "/medical-x-ray-recycling"
    },
    {
      label: "Industrial and NDT film",
      title: "Industrial NDT Film Silver Recycling",
      text: "For oil and gas, aerospace, weld inspection, manufacturing, and NDT programs.",
      href: "/industrial-x-ray-silver-recycling"
    }
  ];
  const industries = [
    "Hospitals and medical centers",
    "Imaging and orthopedic centers",
    "Dental offices and laboratories",
    "Universities and research labs",
    "Oil and gas companies",
    "Aerospace and manufacturing",
    "NDT inspection companies",
    "Government and approved facilities"
  ];
  const benefits = [
    ["Recover silver", "Traditional film emulsion may contain silver that can be recovered after the film is approved."],
    ["Clear storage", "Approved recycling can free archive space and reduce the cost of keeping obsolete film."],
    ["Plan secure handling", "We discuss access, packaging, transport, chain of custody, and available documentation before pickup."],
    ["Schedule local service", "Houston projects may be eligible for pickup and a market-based offer."]
  ];
  const content = `
    <section class="page-hero xray-hub-hero">
      <div class="shell">
        ${breadcrumbs([["Home", "/"], ["Materials", "/accepted-materials"], ["X-ray recycling", null]])}
        <div class="service-hero-grid">
          <div class="service-hero-copy" data-reveal>
            <p class="eyebrow">${page.eyebrow}</p>
            <h1>${page.heading}</h1>
            <p>${page.intro}</p>
            <div class="material-hero-actions">
              <a class="button button-primary" href="/contact?intent=pickup&material=xray_film">${primaryCta} ${arrow}</a>
              <a class="phone-link" href="tel:${phoneHref}">Call ${phoneDisplay}</a>
            </div>
            <p class="material-hero-note">Do not upload patient information, private records, or readable X-ray images.</p>
          </div>
          ${renderServiceVisual(page, "")}
        </div>
      </div>
    </section>

    <section class="answer-band">
      <div class="shell answer-grid">
        <p class="answer-index">Film or digital?</p>
        <div><h2>${page.answerHeading}</h2><p>${page.answerText}</p></div>
      </div>
    </section>

    <section class="section xray-path-section">
      <div class="shell">
        <div class="section-title-row">
          <div><p class="eyebrow">Choose the film type</p><h2>Two paths. One clear first step.</h2></div>
          <p class="section-intro-small">Choose the page that best matches your organization and material.</p>
        </div>
        <div class="pathway-list xray-path-grid">
          ${filmPaths.map((item) => `<a href="${item.href}" data-reveal><span>${item.label}</span><h3>${item.title}</h3><p>${item.text}</p><b>View service ${arrow}</b></a>`).join("")}
        </div>
      </div>
    </section>

    <section class="handling-inset xray-security-section">
      <div class="shell xray-security-grid">
        <div class="xray-security-mark" aria-hidden="true"><span>Chain</span><strong>of</strong><small>custody</small></div>
        <div>
          <p class="eyebrow">Privacy and records</p>
          <h2>Confirm your duties before film leaves the site.</h2>
          <p>Your organization is responsible for its own privacy, record-retention, destruction, and industry rules. Before pickup, we can discuss the film type, approved access, packaging, transport, chain-of-custody needs, and available project records.</p>
          <p><strong>Documentation:</strong> Ask what can be included and confirm it in writing before pickup. AG Refining does not make a blanket HIPAA or legal-compliance guarantee.</p>
        </div>
      </div>
    </section>

    <section class="section xray-benefits-section">
      <div class="shell material-reasons-layout">
        <div class="material-reasons-intro">
          <p class="eyebrow">Why recycle X-ray film</p>
          <h2>Recover value and clear old storage.</h2>
          <p>Traditional film may be worth more as a reviewed recycling project than as a disposal cost.</p>
        </div>
        <div class="material-reasons-list">
          ${benefits.map(([heading, text]) => `<article data-reveal><h3>${heading}</h3><p>${text}</p></article>`).join("")}
        </div>
      </div>
    </section>

    <section class="section xray-industries-section">
      <div class="shell material-types-layout">
        <div class="material-types-intro">
          <p class="eyebrow">Industries we serve</p>
          <h2>Medical, industrial, and public-sector projects.</h2>
          <p>Every archive has different privacy, access, and logistics needs. We review those needs before scheduling.</p>
        </div>
        <ul class="material-types-list">${industries.map((item) => `<li><span aria-hidden="true"></span>${item}</li>`).join("")}</ul>
      </div>
    </section>

    <section class="section faq-section">
      <div class="shell faq-grid"><div><p class="eyebrow">Common questions</p><h2>Answers before pickup.</h2></div>${faqMarkup(page.faqs)}</div>
    </section>

    <section class="conversion-band">
      <div class="shell" data-reveal>
        <p class="eyebrow">Houston X-ray recycling</p>
        <h2>Start with a film and records review.</h2>
        <p>Tell us the film type, box count or weight, date range, storage method, location, and security needs. Do not send private records.</p>
        <div class="hero-actions hero-actions-center">
          <a class="button button-inverse" href="/contact?intent=pickup&material=xray_film">${primaryCta} ${arrow}</a>
        </div>
      </div>
    </section>`;
  const dir = join(out, page.path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), document({
    title: page.title,
    description: page.description,
    path: page.path,
    content,
    image: page.image,
    pageSchema: [faqSchema(page.faqs), serviceSchema(page)]
  }));
}

function houstonHubPage(page) {
  const advantages = [
    "Family-owned and Houston-based",
    "Free pickup for larger lots",
    "We come to you",
    "On-site weighing when available",
    "Prompt payment for approved sales",
    "Honest, market-based pricing",
    "Commercial and industrial accounts",
    "Clear communication",
    "Fast scheduling when available",
    "One-time and repeat material reviews"
  ];
  const services = [
    ["Scrap Silver", "Wire, contacts, solder, sterling, bars, production scrap, and more.", "/scrap-silver-buyer-houston"],
    ["Medical and NDT Film", "Medical and dental X-ray film, plus industrial NDT film review and silver recovery.", "/x-ray-recycling-services-houston"],
    ["Silver Oxide Batteries", "Sorted commercial watch-battery lots with confirmed chemistry.", "/silver-oxide-watch-battery-recycling-houston"],
    ["Laboratory Silver", "Identified lab silver, compounds, solutions, powders, and approved material.", "/laboratory-silver-buyer-houston"]
  ];
  const cities = [
    "Houston", "Pearland", "Pasadena", "Sugar Land", "Katy", "Cypress", "Spring", "The Woodlands",
    "Conroe", "Humble", "Baytown", "League City", "Friendswood", "Missouri City", "Richmond", "Rosenberg",
    "Tomball", "Bellaire", "Deer Park", "La Porte", "Texas City", "Galveston"
  ];
  const process = [
    ["Contact AG Refining", "Tell us the material, amount, condition, and location."],
    ["Confirm the material", "We review the details and any records needed for safe handling."],
    ["Schedule service", "We plan the pickup or evaluation."],
    ["Review the weight and offer", "Lots can be weighed on-site before you accept."],
    ["Get paid", "Payment timing is confirmed with the approved offer and transaction."]
  ];
  const content = `
    <section class="page-hero houston-hub-hero">
      <div class="shell">
        ${breadcrumbs([["Home", "/"], ["Service areas", "/service-areas"], ["Houston", null]])}
        <div class="service-hero-grid">
          <div class="service-hero-copy" data-reveal>
            ${assayLine("Ag / Houston")}
            <p class="eyebrow">${page.eyebrow}</p>
            <h1>${page.heading}</h1>
            <p>${page.intro}</p>
            <div class="material-hero-actions">
              <a class="button button-primary" href="/contact?intent=pickup">${primaryCta} ${arrow}</a>
              <a class="phone-link" href="tel:${phoneHref}">Call ${phoneDisplay}</a>
            </div>
            <p class="material-hero-note">Pickup, on-site weighing, and prompt payment depend on the material, account, location, and schedule.</p>
          </div>
          ${renderServiceVisual(page, "", "service-visual material-visual service-visual-location")}
        </div>
      </div>
    </section>

    <section class="answer-band">
      <div class="shell answer-grid">
        <p class="answer-index">Local silver service</p>
        <div><h2>${page.answerHeading}</h2><p>${page.answerText}</p></div>
      </div>
    </section>

    <section class="section houston-advantages-section">
      <div class="shell material-types-layout">
        <div class="material-types-intro">
          <p class="eyebrow">Why customers choose AG Refining</p>
          <h2>Houston service built around you.</h2>
          <p>We focus on clear facts, professional handling, and a process anyone can understand.</p>
        </div>
        <ul class="material-types-list">${advantages.map((item) => `<li><span aria-hidden="true"></span>${item}</li>`).join("")}</ul>
      </div>
    </section>

    <section class="section houston-services-section">
      <div class="shell">
        <div class="section-title-row">
          <div><p class="eyebrow">Materials and services</p><h2>Choose the closest material.</h2></div>
          <a class="text-link" href="/accepted-materials">View all materials ${arrow}</a>
        </div>
        <div class="houston-services-grid">
          ${services.map(([title, text, href]) => `<a href="${href}" data-reveal><h3>${title}</h3><p>${text}</p><b>View page ${arrow}</b></a>`).join("")}
        </div>
      </div>
    </section>

    <section class="section houston-process-section">
      <div class="shell">
        <div class="section-title-row">
          <div><p class="eyebrow">Sell your silver the easy way</p><h2>From first call to final payment.</h2></div>
          <p class="section-intro-small">You approve the offer before a sale is completed.</p>
        </div>
        <ol class="houston-process">
          ${process.map(([heading, text], index) => `<li><span>${String(index + 1).padStart(2, "0")}</span><div><h3>${heading}</h3><p>${text}</p></div></li>`).join("")}
        </ol>
      </div>
    </section>


    <section class="section faq-section">
      <div class="shell faq-grid"><div><p class="eyebrow">Frequently asked questions</p><h2>Clear answers before pickup.</h2></div>${faqMarkup(page.faqs)}</div>
    </section>

    <section class="conversion-band">
      <div class="shell" data-reveal>
        <p class="eyebrow">Ready to sell your silver?</p>
        <h2>Schedule your Houston material review.</h2>
        <p>Tell us what you have and where it is. We will confirm the right next step.</p>
        <div class="hero-actions hero-actions-center">
          <a class="button button-inverse" href="/contact?intent=pickup">${primaryCta} ${arrow}</a>
        </div>
      </div>
    </section>`;
  const dir = join(out, page.path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), document({
    title: page.title,
    description: page.description,
    path: page.path,
    content,
    image: page.image,
    pageSchema: [faqSchema(page.faqs), serviceSchema(page)]
  }));
}

allServicePages.forEach((page) => {
  if (page.path === "sell-silver-coins-houston") {
    coinServicePage(page);
    return;
  }
  if (page.layout === "long-material") {
    longMaterialPage(page);
    return;
  }
  if (page.layout === "xray-hub") {
    xrayHubPage(page);
    return;
  }
  if (page.layout === "houston-hub") {
    houstonHubPage(page);
    return;
  }
  servicePage(page);
});

function taxonomyPage({ path, title, description, eyebrow, heading, intro, items, extra = "", lead = "" }) {
  const firstRegularIndex = items.findIndex((item) => !item.featured);
  const cards = items.map((item, index) => {
    const page = item.page || item;
    const featured = Boolean(item.featured);
    const rowStart = !featured && (index - firstRegularIndex) % 2 === 0;
    const classes = ["taxonomy-card", featured && "taxonomy-card-featured", rowStart && "taxonomy-card-row-start"].filter(Boolean).join(" ");
    return `<a class="${classes}" href="/${page.path}" data-reveal>
    ${page.imageBase
      ? renderMaterialPicture({
        basename: page.imageBase,
        alt: page.imageAlt,
        focus: page.imageFocus || "50% 50%",
        className: "taxonomy-image",
        sizes: featured
          ? "(max-width: 700px) calc(100vw - 2rem), (max-width: 1100px) min(44rem, 52vw), 42rem"
          : "(max-width: 700px) calc(100vw - 2rem), (max-width: 1100px) 44vw, 28rem"
      })
      : `<figure class="taxonomy-image"><img src="/assets/${page.image}" alt="${page.imageAlt}" width="1280" height="819" loading="lazy"></figure>`}
    <div><p class="eyebrow">${item.label || page.eyebrow}</p><h2>${page.heading}</h2><p>${page.intro}<b>View page ${arrow}</b></p></div>
  </a>`;
  }).join("");
  const content = `
    <section class="page-hero page-intro"><div class="shell">${breadcrumbs([["Home", "/"], [eyebrow, null]])}<div class="page-intro-grid"><div><p class="eyebrow">${eyebrow}</p><h1>${heading}</h1></div><p>${intro}</p></div></div></section>
    ${lead}
    <section class="section decision-section" id="materials"><div class="shell"><div class="editorial-index taxonomy-grid">${cards}</div></div></section>
    ${extra}
    <section class="conversion-band"><div class="shell"><p class="eyebrow">Not sure?</p><h2>Tell us what you have.</h2><p>We will help you find the right material page and pickup path.</p><a class="button button-inverse" href="/contact?intent=pickup">${primaryCta} ${arrow}</a></div></section>`;
  const dir = join(out, path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), document({ title, description, path, content, pageType: "CollectionPage" }));
}

function serviceAreasPage() {
  const cityArtifacts = locationPages.map((page) => `<a class="city-artifact city-artifact-card city-artifact-${page.artifactScale}" href="/${page.path}" data-reveal>
    <span class="city-artifact-media">
      ${renderMaterialPicture({
        basename: page.imageBase,
        alt: page.imageAlt,
        focus: page.imageFocus || "50% 50%",
        className: "city-artifact-picture",
        sizes: "(max-width: 700px) calc(100vw - 2rem), (max-width: 1100px) calc(50vw - 2.5rem), 30rem",
        loading: "lazy"
      })}
    </span>
    <div class="city-artifact-copy"><h2>${page.city}</h2><p class="city-artifact-description">${page.artifactDescription}</p><span class="city-artifact-action" data-card-cta>View city service ${arrow}</span></div>
  </a>`).join("");
  const content = `
    <section class="page-hero page-intro service-area-intro"><div class="shell">${breadcrumbs([["Home", "/"], ["Service areas", null]])}<div class="page-intro-grid"><div><p class="eyebrow">Service areas</p><h1>Gold and silver buying across the Houston Metro Area.</h1></div><p>Free pickup may be available for commercial and industrial accounts. Our southeast Houston office is near Hobby Airport (77061), close to South Houston and Pasadena.</p></div></div></section>
    <section class="section service-artifacts-section" aria-labelledby="featured-service-areas"><div class="shell">
      <div class="service-artifacts-heading"><h2 id="featured-service-areas">Choose your <span class="service-area-heading-emphasis">service area</span>.</h2><p>Coming from inside Loop 610, along 288 or up I-45 from Galveston, Dickinson or League City? Call ahead to plan your visit.</p></div>
      <div class="city-artifact-field" data-featured-service-areas>${cityArtifacts}</div>
    </div></section>
    <section class="section service-coverage" aria-labelledby="service-coverage-title"><div class="shell service-coverage-grid">
      <div><h2 id="service-coverage-title">Houston Metro coverage</h2><p>Free pickup may be available. We confirm the material, location, and schedule first.</p></div>
      <ul data-service-coverage>${serviceCoverageLinks.map(([city, href]) => `<li><a href="${href}">${city}</a></li>`).join("")}</ul>
    </div></section>
    <section class="section service-coverage" aria-labelledby="southeast-areas-title"><div class="shell service-coverage-grid">
      <div><h2 id="southeast-areas-title">Near our Hobby Airport office</h2><p>Directions, landmarks, and local answers for the areas closest to 9125 Airport Blvd.</p></div>
      <ul>${areaPages.map((page) => `<li><a href="/${page.path}">${page.heading}</a></li>`).join("")}</ul>
    </div></section>
    <section class="conversion-band"><div class="shell"><h2>Tell us where the material is.</h2><p>Tell us what you have and we will give you a quote on the spot.</p><a class="button button-inverse" href="/contact?intent=pickup">${primaryCta} ${arrow}</a></div></section>`;
  const path = "service-areas";
  mkdirSync(join(out, path), { recursive: true });
  writeFileSync(join(out, path, "index.html"), document({
    title: "Houston Service Areas | Gold & Silver Buyer | AG Refining",
    description: "See where AG Refining buys gold, silver, platinum, and palladium and offers pickup: Houston, Pearland, Pasadena, Sugar Land, Katy, and nearby cities.",
    path,
    content,
    pageType: "CollectionPage"
  }));
}

taxonomyPage({
  path: "accepted-materials",
  title: "Gold, Silver and Platinum We Buy in Houston | AG Refining",
  description: "See what AG Refining buys in Houston: gold, silver, platinum and palladium, plus dental scrap, X-ray film, watch batteries, and industrial silver.",
  eyebrow: "Materials",
  heading: "We purchase.",
  intro: "AG Refining buys gold, silver, platinum, and palladium. Choose the closest material. Each page explains what to share, what we buy, and how pickup works.",
  items: materialTaxonomyPages,
  lead: `<section class="section home-metals metals-index" aria-labelledby="by-metal-title">
    <div class="shell">
      <header class="home-head"><h2 id="by-metal-title">Gold, Silver, Platinum and Palladium.</h2><p>Start with the metal. Every lot is weighed in front of you.</p></header>
      ${renderMetalTiles({ gold: "/gold-buyer-houston", silver: "#materials", platinum: "/platinum-buyer-houston", palladium: "/palladium-buyer-houston" })}
    </div>
  </section>`,
  extra: `<section class="section refining-section" id="refining" aria-labelledby="refining-title">
      <div class="shell">
        <div class="section-title-row"><div><h2 id="refining-title">Accepted Metals.</h2></div><p class="section-intro-small">A plain yes or no for the things people ask about most.</p></div>
        <div class="refining-grid">
          <div class="karat-strip" aria-labelledby="karat-title">
            <h3 id="karat-title">Gold Content By Karat</h3>
            <ol class="karat-list">
              <li><b>24K</b><span>99.9% Gold</span></li>
              <li><b>22K</b><span>91.7% Gold</span></li>
              <li><b>18K</b><span>75.0% Gold</span></li>
              <li><b>14K</b><span>58.5% Gold</span></li>
              <li><b>10K</b><span>41.7% Gold</span></li>
            </ol>
            <p>Look for the stamp inside a ring band or near a clasp. No stamp? We test it before any offer.</p>
          </div>
          <div class="refining-matrix"><h3>What We Buy</h3>${renderAcceptedMatrix()}</div>
        </div>
      </div>
    </section>`
});

taxonomyPage({
  path: "industries",
  title: "Industries We Serve | Houston Precious Metals | AG Refining",
  description: "AG Refining serves hospitals, dental labs, oil and gas companies, manufacturers, universities, and electronics companies in Houston.",
  eyebrow: "Industries",
  heading: "Precious metal recovery built for business.",
  intro: "Different industries create different material, from silver-bearing film and scrap to dental alloys that hold gold, platinum, and palladium. Start with the page that best matches your operation.",
  items: industryPages
});

serviceAreasPage();

const howItWorks = `
  <section class="page-hero page-hero-art page-intro">${pageHeroBackdrop("how-it-works")}<div class="shell">${breadcrumbs([["Home", "/"], ["How it works", null]])}<div class="page-intro-grid"><div><p class="eyebrow">How it works</p><h1>Three simple steps.</h1></div><p>${payLine}</p></div></div></section>
  <section class="section process-page"><div class="shell"><ol class="assay-process process-rail">
    ${threeSteps.map(([h, p], i) => `<li><span>0${i + 1}</span><div><h2>${h}</h2><p>${p}</p></div></li>`).join("\n    ")}
  </ol>
  <div class="process-notes"><h2>Good to Know</h2><ul class="plain-checks"><li>Gold, silver, and platinum are priced at the live market price per troy ounce.</li><li>You see the weight before any payment.</li><li>Items that need a lab assay are written on an intake ticket and paid when the result is back.</li><li>Bring a government-issued photo ID.</li></ul></div>
  ${renderStill("process-pay", "A sealed cream envelope on a dark blue surface", "process-still")}</div></section>
  <section class="conversion-band"><div class="shell"><p class="eyebrow">Start now</p><h2>Get paid for what you have.</h2><p>Tell us what you have and where it is.</p><a class="button button-inverse" href="/contact?intent=pickup">${primaryCta} ${arrow}</a></div></section>`;
mkdirSync(join(out, "how-it-works"), { recursive: true });
writeFileSync(join(out, "how-it-works", "index.html"), document({
  title: "How to Sell Gold and Silver in Houston | AG Refining",
  description: "Three simple steps: contact us, schedule a visit or a pickup, then weigh and pay. In most cases, AG Refining weighs and pays in one simple transaction.",
  path: "how-it-works",
  content: howItWorks
}));

const about = `
  <section class="page-hero page-hero-art page-intro">${pageHeroBackdrop("about")}<div class="shell">${breadcrumbs([["Home", "/"], ["Our story", null]])}<div class="page-intro-grid"><div><p class="eyebrow">The Stevens family</p><h1>Built on fairness and hard work.</h1></div><p>AG Refining is a Houston-based family business with a direct promise: treat people fairly and make selling gold, silver, platinum, and palladium clear.</p></div></div></section>
  <section class="section provenance-story about-story"><div class="shell legacy-editorial"><div><p class="legacy-number">Ag</p><p class="legacy-caption">Silver, atomic number 47</p></div><div><p class="eyebrow">The family story</p><blockquote>“My father taught us the importance of honesty, hard work, and respect.”</blockquote><cite>Dennis Stevens</cite><p>John Stevens built his reputation by working hard and treating customers fairly. Years later, Dennis returned to silver refining after his youngest son asked him to melt a small amount of old silver. The work felt familiar. It also showed him what the family could build next.</p><p>Today, AG Refining helps Houston families and businesses turn gold, silver, platinum, palladium, and silver-bearing material into cash through clear pickup, weighing, pricing, and payment.</p><p>The shop buys gold, silver, platinum, and palladium from individuals, families, and estates, and from dental offices, imaging centers, jewelers, and industrial accounts across the Houston area. Every lot is weighed in front of the seller before an offer is made.</p><p>Visit us at ${street}, ${cityLine}, near Hobby Airport. We are open ${hoursLine}. Call <a href="tel:${phoneHref}">${phoneDisplay}</a> before you come in, and see <a href="/accepted-materials">what we buy</a> or <a href="/how-it-works">how a sale works</a>.</p></div></div></section>
  <section class="conversion-band"><div class="shell"><p class="eyebrow">Work with AG Refining</p><h2>Let us earn your business.</h2><p>Start with a clear review of your material.</p><a class="button button-inverse" href="/contact?intent=pickup">${primaryCta} ${arrow}</a></div></section>`;
mkdirSync(join(out, "about"), { recursive: true });
writeFileSync(join(out, "about", "index.html"), document({
  title: "About AG Refining | Houston Family-Owned Silver Buyer",
  description: "Meet the Stevens family and learn how AG Refining brings fairness, hard work, and clear service to Houston silver buying.",
  path: "about",
  content: about,
  pageType: "AboutPage",
  pageSchema: []
}));

const contact = `
  <section class="page-hero page-hero-art page-intro page-intro-contact">${pageHeroBackdrop("contact")}<div class="shell">${breadcrumbs([["Home", "/"], ["Contact", null]])}<div class="page-intro-grid"><div><p class="eyebrow">Contact</p><h1>Talk to AG Refining.</h1></div><p>Call, write, or answer a few quick questions and Dennis will call you back.</p></div></div></section>
  <section class="section contact-section"><div class="shell contact-grid contact-grid-solo">
    <div class="contact-card">
      <a class="contact-line" href="tel:${phoneHref}"><span>Phone</span><strong>${phoneDisplay}</strong></a>
      <a class="contact-line" href="mailto:${email}"><span>Email</span><strong>${email}</strong></a>
      <div class="contact-line"><span>Address</span><strong>${street}<br>${cityLine}</strong></div>
      <div class="contact-line"><span>Hours</span><strong>${openingHours.map((row) => `${row.label} ${row.display}`).join("<br>")}<br>Sunday closed</strong></div>
      <a class="button button-primary" href="/contact?intent=pickup">${primaryCta} ${arrow}</a>
    </div>
  </div></section>
  ${renderMapBand()}`;
for (const [slug, lang, title, description] of [
  ["sell", "en", "Sell Your Gold and Silver | AG Refining", "Answer a few quick questions and Dennis at AG Refining in Houston will call you back about your gold, silver, platinum, or palladium."],
  ["vender", "es", "Venda Su Oro y Plata | AG Refining", "Responda unas preguntas rápidas y Dennis de AG Refining en Houston le devuelve la llamada sobre su oro, plata, platino o paladio."]
]) {
  mkdirSync(join(out, slug), { recursive: true });
  writeFileSync(join(out, slug, "index.html"), document({
    title,
    description,
    path: slug,
    lang,
    content: renderPortal(lang),
    bodyClass: "portal-page",
    chrome: false,
    // A utility page for visitors already on the site; search engines should land on real pages.
    robots: "noindex,follow"
  }));
}

// The Reviews page: a short thank-you and one button to Google's review form. It asks every
// customer the same way. No star counts, no quotes, no reward, and no "how was it?" question first.
// GOOGLE_REVIEW_URL (the link /review uses) opens the review form directly; without it the button
// opens the Google Maps listing, where the same form is one tap away.
const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${siteName}, ${street}, ${cityLine}`)}`;
const reviewDestination = /^https:\/\//.test(googleReviewUrl) ? googleReviewUrl : mapsUrl;
// Five stars are a friendly warm-up, nothing more: every rating shows the same line of thanks and
// the same Google button, the choice is never stored or sent anywhere, and nobody is steered away
// from Google (that would be review gating). Without JavaScript the stars stay hidden and the page
// is the thank-you and the button.
const reviewStarLines = {
  en: [
    "Ouch, we hear you. Tell Google what happened so we can fix it.",
    "Ouch, we hear you. Tell Google what happened so we can fix it.",
    "Fair enough. Tell us how we can do better.",
    "Four stars? We'll take it, and we'll keep earning that fifth.",
    "Ooh, a five! You just made Dennis's day."
  ],
  es: [
    "Ay, le escuchamos. Cuéntele a Google qué pasó para que podamos arreglarlo.",
    "Ay, le escuchamos. Cuéntele a Google qué pasó para que podamos arreglarlo.",
    "Es justo. Díganos cómo podemos mejorar.",
    "¿Cuatro estrellas? Las aceptamos, y seguiremos ganándonos la quinta.",
    "¡Uy, cinco! Le alegró el día a Dennis."
  ]
};
function renderReviews(locale = "en") {
  const es = locale === "es";
  const star = '<svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true" focusable="false"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>';
  const stars = reviewStarLines[locale].map((line, index) => {
    const count = index + 1;
    const name = es ? `${count} ${count === 1 ? "Estrella" : "Estrellas"}` : `${count} ${count === 1 ? "Star" : "Stars"}`;
    return `<label class="thanks-star"><input class="visually-hidden" type="radio" name="stars" value="${count}" data-line="${xmlEscape(line)}">${star}<span class="visually-hidden">${name}</span></label>`;
  }).join("");
  return `<section class="thanks">
    <picture class="portal-backdrop"><source media="(min-aspect-ratio: 3/4)" srcset="/assets/v2/portal-4x5.webp" width="1080" height="1350"><img src="/assets/v2/portal-9x16.webp" alt="" width="1080" height="1920" decoding="async"></picture>
    <a class="portal-close" href="${es ? "/espanol" : "/"}" aria-label="${es ? "Cerrar y volver al sitio" : "Close and go back to the site"}">${es ? "Cerrar" : "Close"}<span aria-hidden="true"></span></a>
    <div class="thanks-body">
      <img class="thanks-mark" src="/assets/ag-mark-path.svg" alt="" width="56" height="56">
      <p class="thanks-name">AG Refining</p>
      <h1>${es ? "Gracias Por Vender Con Nosotros." : "Thank You for Selling With Us."}</h1>
      <p class="thanks-lede">${es ? "Si tiene un minuto, una reseña honesta en Google ayuda a otras familias de Houston a encontrarnos." : "If you have a minute, an honest Google review helps other Houston families find us."}</p>
      <fieldset class="thanks-stars" data-review-stars hidden>
        <legend class="visually-hidden">${es ? "¿Cuántas Estrellas?" : "How Many Stars?"}</legend>
        <span class="thanks-stars-pill" data-review-pill aria-hidden="true"></span>
        ${stars}
      </fieldset>
      <p class="thanks-bubble" data-review-bubble role="status" aria-live="polite"></p>
      <a class="button thanks-button" href="${xmlEscape(reviewDestination)}" rel="noopener" data-review-link>${es ? "Deje Una Reseña En Google" : "Leave a Google Review"} ${arrow}</a>
      <p class="thanks-contact">${es ? "¿Preguntas?" : "Questions?"} <a href="tel:${phoneHref}">${es ? `Llame al ${phoneDisplay}` : `Call ${phoneDisplay}`}</a> <a href="sms:${phoneHref}">${es ? "Envíe Un Mensaje" : "Text Us"}</a></p>
      <a class="thanks-language" href="${es ? "/reviews" : "/resenas"}" hreflang="${es ? "en" : "es"}" lang="${es ? "en" : "es"}">${es ? "English" : "Español"}</a>
    </div>
  </section>`;
}
for (const [slug, lang, title, description] of [
  ["reviews", "en", "Leave a Google Review | AG Refining", "Sold gold or silver to AG Refining in Houston? Thank you. Leave an honest Google review in one tap."],
  ["resenas", "es", "Deje Una Reseña En Google | AG Refining", "¿Vendió oro o plata a AG Refining en Houston? Gracias. Deje una reseña honesta en Google con un toque."]
]) {
  mkdirSync(join(out, slug), { recursive: true });
  writeFileSync(join(out, slug, "index.html"), document({
    title,
    description,
    path: slug,
    lang,
    content: renderReviews(lang),
    bodyClass: "portal-page",
    chrome: false,
    // For customers who already sold to us (counter card, receipt, text). Not a search landing page.
    robots: "noindex,follow"
  }));
}

mkdirSync(join(out, "contact"), { recursive: true });
writeFileSync(join(out, "contact", "index.html"), document({
  title: "Contact AG Refining | Gold and Silver Buyer in Houston",
  description: "Schedule a pickup or request a quote from AG Refining in Houston. Share your material, amount, and location.",
  path: "contact",
  content: contact,
  pageType: "ContactPage"
}));

const spanish = `
  <section class="page-hero page-hero-art page-intro">${pageHeroBackdrop("espanol")}<div class="shell"><nav class="breadcrumbs" aria-label="Migas de pan"><ol><li><a href="/" hreflang="en">Inicio ${languageNote}</a></li><li>Español</li></ol></nav><div class="page-intro-grid"><div><p class="eyebrow">Servicio en español</p><h1>Venda su oro y plata en Houston.</h1></div><p>AG Refining compra oro, plata, platino y paladio. Ofrecemos recogida gratis, pesaje en su local y precios claros.</p></div></div></section>
  <section class="section"><div class="shell spanish-materials">
    <article><h2>Qué compramos</h2><p>Oro, plata, platino y paladio: joyería, monedas, lingotes, plata de ley, material dental, película de rayos X y chatarra de plata. Vea la lista completa en <a href="/accepted-materials" hreflang="en">Materiales ${languageNote}</a>.</p></article>
    <article><h2>Visítenos</h2><p>${street}, ${cityLine}, cerca del Aeropuerto Hobby. Lunes a viernes de 9:00 a. m. a 5:00 p. m., sábado de 9:00 a. m. a 12:00 p. m. Cerrado el domingo.</p></article>
    <article><h2>Recogida</h2><p>Cuéntenos qué material tiene, cuánto pesa y dónde está. Le daremos una cotización en el momento.</p></article>
    <article><h2>Pesaje</h2><p>Pesamos el material en su presencia para que pueda ver el peso antes del pago.</p></article>
    <article><h2>Condiciones de pago</h2><p>El plazo de pago se confirma con la oferta y depende del material aprobado y de la transacción.</p></article>
    <article><h2>Llame primero</h2><p>No envíe material ni visite sin confirmar el siguiente paso. Llame al ${phoneDisplay}.</p></article>
  </div></section>
  <section class="conversion-band"><div class="shell"><p class="eyebrow">Comience hoy</p><h2>Solicite una recogida.</h2><p>Unas preguntas rápidas y Dennis le devuelve la llamada.</p><a class="button button-inverse" href="/vender">${spanishPrimaryCta} ${arrow}</a></div></section>`;
mkdirSync(join(out, "espanol"), { recursive: true });
writeFileSync(join(out, "espanol", "index.html"), document({
  title: "Comprador de Plata en Houston | AG Refining",
  description: "Venda plata en Houston con AG Refining. Recogida gratis, pesaje en su local y precios claros.",
  path: "espanol",
  lang: "es",
  content: spanish
}));

const privacy = `
  <section class="page-hero page-intro"><div class="shell">${breadcrumbs([["Home", "/"], ["Privacy", null]])}<div class="page-intro-grid"><div><p class="eyebrow">Privacy</p><h1>How we handle website requests.</h1></div><p>This page explains the information collected through the AG Refining website.</p></div></div></section>
  <section class="section"><div class="shell legal-grid"><nav aria-label="Privacy sections"><a href="#collect">What we collect</a><a href="#use">How we use it</a><a href="#avoid">What not to send</a><a href="#contact-privacy">Contact</a></nav><div>
    <section id="collect"><h2>What we collect</h2><p>The pickup form asks for your first and last name, phone, what you are bringing, about how much, how you would like to sell, and an optional email. Your answers are kept in your own browser so you can pick up where you left off. Once you enter a phone number, your answers so far are sent to AG Refining as you go, even if you do not finish, so we can call you back. The site also attaches the form page, first landing page, referring page, and supported campaign or ad identifiers to your form details. These website attribution fields are sent with your request to help AG Refining understand how you found the site.</p></section>
    <section id="use"><h2>How we use it</h2><p>AG Refining uses the information to review your request, contact you, plan a possible pickup, and improve the website. When you finish the form and gave an email, we send you one confirmation that your request was received. We do not promise a quote or pickup from a form submission alone.</p></section>
    <section id="avoid"><h2>What not to send</h2><p>Do not send patient records, passwords, financial account data, identity documents, controlled records, or other sensitive information through the public form.</p></section>
    <section id="contact-privacy"><h2>Contact</h2><p>Questions can be sent to <a href="mailto:${email}">${email}</a> or discussed by phone at <a href="tel:${phoneHref}">${phoneDisplay}</a>.</p></section>
  </div></div></section>`;
mkdirSync(join(out, "privacy"), { recursive: true });
writeFileSync(join(out, "privacy", "index.html"), document({
  title: "Privacy | AG Refining",
  description: "Learn what information the AG Refining website collects and how pickup and quote requests are handled.",
  path: "privacy",
  content: privacy
}));

// Answer-engine hub: every question the site answers, in one crawlable place.
const faqGroups = [];
const seenQuestions = new Set();
function collectFaqs(label, intro, sources) {
  const items = [];
  for (const source of sources) {
    for (const [question, answer] of source.faqs || source) {
      const key = plainText(question).toLowerCase();
      if (seenQuestions.has(key)) continue;
      seenQuestions.add(key);
      items.push([question, answer]);
    }
  }
  if (items.length) faqGroups.push({ label, intro, items });
}
collectFaqs("General questions", "How AG Refining works with Houston accounts.", [homeFaqs, allServicePagesByPath.get("houston-silver-buyer").faqs]);
collectFaqs("Gold, platinum, and palladium questions", "How we buy, test, and price each metal.", pendingPages.filter((page) => !page.pending && ["gold-buyer-houston", "platinum-buyer-houston", "palladium-buyer-houston"].includes(page.path)));
collectFaqs("Material questions", "What we buy, what to share, and how we review it.", materialPages);
collectFaqs("Industry questions", "How hospitals, dental labs, manufacturers, universities, and energy companies work with us.", industryPages);
collectFaqs("Service area questions", "Pickup coverage across the Houston Metro Area.", locationPages.filter((page) => page.path !== "houston-silver-buyer"));
const allFaqItems = faqGroups.flatMap((group) => group.items);

const quickFacts = [
  ["What AG Refining is", businessDescription],
  ["Where AG Refining is located", `${street}, ${cityLine}. Call first before shipping or visiting so we can confirm the material, pickup option, and next step.`],
  ["How to reach AG Refining", `Phone ${phoneDisplay} or email ${email}. Service is available in English and Spanish.`],
  ["Who runs AG Refining", "AG Refining is run by the Stevens family. Owner Dennis Stevens returned to silver refining after years of family experience in the trade."],
  ["Where AG Refining picks up", `Free pickup may be available in ${serviceCities.slice(0, -1).join(", ")}, and ${serviceCities.at(-1)}.`],
  ["How pricing works", "Offers depend on confirmed metal content, weight, condition, and the live market price per troy ounce. Spot prices shown on this site are market reference prices, not purchase offers. Payment timing is confirmed with the offer."]
];

const faqContent = `
  <section class="page-hero page-intro"><div class="shell">${breadcrumbs([["Home", "/"], ["FAQ", null]])}<div class="page-intro-grid"><div><p class="eyebrow">Frequently asked questions</p><h1>Answers about selling gold, silver, platinum and palladium.</h1></div><p>Every question AG Refining answers across the site, gathered in one place. If your question is not here, call ${phoneDisplay}.</p></div></div></section>
  ${pageHeaderArt("faq")}
  <section class="section detail-section"><div class="shell detail-grid">
    <aside class="detail-rail"><p class="eyebrow">Quick facts</p><h2>AG Refining at a glance.</h2><a class="text-link" href="/about">Meet the family ${arrow}</a></aside>
    <div class="detail-copy">${quickFacts.map(([heading, text]) => `<article><h3>${heading}</h3><p>${text}</p></article>`).join("")}</div>
  </div></section>
  ${faqGroups.map((group) => `<section class="section faq-section"><div class="shell faq-grid"><div><p class="eyebrow">${group.label}</p><h2>${group.intro}</h2></div>${faqMarkup(group.items)}</div></section>`).join("")}
  <section class="conversion-band"><div class="shell"><p class="eyebrow">Still have a question?</p><h2>Tell us what metal you have.</h2><p>Tell us what you have and we will give you a quote on the spot.</p><a class="button button-inverse" href="/contact?intent=pickup">${primaryCta} ${arrow}</a></div></section>`;
mkdirSync(join(out, "faq"), { recursive: true });
writeFileSync(join(out, "faq", "index.html"), document({
  title: "Silver Selling FAQ | Houston Silver Buyer Questions | AG Refining",
  description: "Answers about selling scrap silver, X-ray film, silver oxide batteries, dental scrap, coins, and industrial silver to AG Refining in Houston, including pickup, weighing, and payment.",
  path: "faq",
  content: faqContent,
  pageSchema: [faqSchema(allFaqItems)]
}));

// Guides (blog) and pending pages. Content lives in scripts/content/guides.mjs.
function articleSchema(page, canonical) {
  return {
    "@type": "Article",
    "@id": `${canonical}#article`,
    headline: page.heading,
    description: page.description,
    datePublished: page.published || guidesPublished,
    dateModified: "__AG_LASTMOD__",
    inLanguage: "en-US",
    author: { "@id": organizationId },
    publisher: { "@id": organizationId },
    mainEntityOfPage: canonical,
    citation: page.sources.map(([name, url]) => ({ "@type": "CreativeWork", name, url }))
  };
}
function relatedLinks(paths) {
  return paths.map((path) => {
    const service = allServicePagesByPath.get(path);
    const guide = guides.find((g) => g.path === path);
    const area = areaPages.find((g) => g.path === path);
    const pending = pendingPages.find((g) => g.path === path);
    const label = service ? (service.linkLabel || service.title.split(" | ")[0]) : guide ? guide.heading : area ? area.heading : pending ? pending.heading : path === "how-it-works" ? "How It Works" : path === "contact" ? "Contact" : path === "accepted-materials" ? "Everything We Buy" : path;
    return `<li><a href="/${path}">${label}</a></li>`;
  }).join("");
}
function renderLongform(page, crumbs) {
  const confirmed = (page.confirmable || []).filter(([flag]) => dennisConfirmed[flag]).map(([, text]) => text);
  return `
  <section class="page-hero page-intro"><div class="shell">${breadcrumbs(crumbs)}<div class="page-intro-grid"><div><p class="eyebrow">${page.eyebrow}</p><h1>${page.heading}</h1></div><p class="answer-box">${page.answer}</p></div></div></section>
  ${pageHeaderArt(page.path)}
  <section class="section"><div class="shell legal-grid"><nav aria-label="On this page">${page.sections.map(([h], i) => `<a href="#s${i + 1}">${h}</a>`).join("")}<a href="#questions">Common Questions</a><a href="#sources">Sources</a></nav><div>
    ${confirmed.length ? `<section id="confirmed"><h2>How We Handle It</h2><ul>${confirmed.map((t) => `<li>${t}</li>`).join("")}</ul></section>` : ""}
    ${page.sections.map(([h, body], i) => `<section id="s${i + 1}"><h2>${h}</h2>${body}</section>`).join("")}
    <section id="questions"><h2>Common Questions</h2>${faqMarkup(page.faqs)}</section>
    <section id="sources"><h2>Sources</h2><ul>${page.sources.map(([name, url]) => `<li><a href="${url}" rel="noopener">${name}</a></li>`).join("")}</ul><p>Last reviewed <time datetime="${page.reviewed || guidesPublished}">${page.reviewed || guidesPublished}</time>. ${siteName}, ${street}, ${cityLine}. ${phoneDisplay}.</p></section>
    <section><h2>Related Pages</h2><ul>${relatedLinks([...new Set([...(buyingPageGuides[page.path] || []), ...page.related])])}</ul></section>
  </div></div></section>
  <section class="conversion-band"><div class="shell"><p class="eyebrow">Questions about what you have?</p><h2>Call before you visit.</h2><p>${hoursLine}.</p><a class="button button-inverse" href="tel:${phoneHref}">Call ${phoneDisplay} ${arrow}</a></div></section>`;
}
for (const page of guides) {
  const canonical = `${siteUrl}/${page.path}`;
  mkdirSync(join(out, page.path), { recursive: true });
  writeFileSync(join(out, page.path, "index.html"), document({
    title: page.title,
    description: page.description,
    path: page.path,
    content: renderLongform(page, [["Home", "/"], ["Guides", "/guides"], [page.heading, null]]),
    pageSchema: [articleSchema(page, canonical), faqSchema(page.faqs)],
    datePublished: page.published || guidesPublished
  }));
}
for (const file of ["blogs.css", "blogs.js", "rounds.js"]) cpSync(join(root, "src", file), join(out, file));
const blogsHub = `
<div class="refinery shell">
  <header class="journal">
    <div><p class="eyebrow">Dennis Stevens · Southeast Houston</p><h1>From the Refinery</h1></div>
    <a href="#ask">Ask Dennis <span aria-hidden="true">↓</span></a>
  </header>
  <section id="bench" aria-label="Metal Quiz" hidden>
    <div class="scoreline"><b id="round"></b><span id="score"></span></div>
    <div class="play">
      <div class="dial"><img id="piece" width="288" height="288" alt=""><span id="mark"></span></div>
      <div class="challenge">
        <h2 id="prompt" tabindex="-1"></h2>
        <div id="choices"></div>
        <div id="reveal" tabindex="-1" hidden>
          <strong id="verdict"></strong><p id="why"></p><p id="badge"></p>
          <button type="button" id="next">Next Question <span aria-hidden="true">→</span></button>
        </div>
      </div>
    </div>
    <div class="track" aria-hidden="true"></div>
  </section>
  <div class="after" hidden><span>Got the real thing?</span><a href="/sell?intent=pickup">Get Paid <span aria-hidden="true">→</span></a></div>
  <section id="ask">
    <div><p class="eyebrow">Your Turn</p><h2>Ask Dennis</h2><p>Wondering about a family ring or a batch of shop scrap? Dennis Stevens answers selected questions here.</p></div>
    <form id="askForm">
      <label for="question">Your Question</label>
      <textarea id="question" name="question" rows="3" required minlength="5" maxlength="300" placeholder="What does 925 mean on my bracelet?" aria-describedby="privacy"></textarea>
      <input type="text" name="company_url" hidden tabindex="-1" autocomplete="off" aria-label="Leave Blank">
      <p id="privacy">Questions may appear publicly. Leave out names and contact details.</p>
      <button type="submit" disabled>Send Question</button>
      <p id="askStatus" role="status"></p>
      <noscript>Enable JavaScript to send a question.</noscript>
    </form>
  </section>
  <section id="answers" hidden><h2>Dennis Answers</h2><div></div></section>
  <section class="notes"><p class="eyebrow">Field Notes</p><h2>At the Bench</h2>
    ${posts.map(({title,paragraphs},i) => `<details><summary><span>0${i+1}</span>${escapeHtml(title)}</summary>
      ${paragraphs.map(p => `<p>${escapeHtml(p)}</p>`).join("")}</details>`).join("")}
    <nav aria-label="More About Selling"><a href="/guides">Seller Guides</a><a href="/faq">Frequently Asked Questions</a></nav>
  </section>
</div>`;
mkdirSync(join(out, "blogs"), { recursive: true });
writeFileSync(join(out, "blogs", "index.html"), document({
  title: "Gold and Silver Quiz | Ask Dennis Stevens | AG Refining",
  description: "Test your gold and silver knowledge, learn about platinum and palladium, and ask Dennis Stevens at AG Refining in Southeast Houston about jewelry or business scrap.",
  path: "blogs",
  content: blogsHub,
  moduleScripts: ["/blogs.js"],
  pageType: "CollectionPage"
}));

const guidesHub = `
  <section class="page-hero page-intro"><div class="shell">${breadcrumbs([["Home", "/"], ["Guides", null]])}<div class="page-intro-grid"><div><p class="eyebrow">Guides</p><h1>Plain Answers About Selling Gold, Silver and Platinum.</h1></div><p>Short, sourced guides for families, collectors, and Houston businesses.</p></div></div></section>
  <section class="section service-coverage"><div class="shell service-coverage-grid"><div><h2>All Guides</h2><p>Each guide lists its sources.</p></div><ul>${guides.map((g) => `<li><a href="/${g.path}">${g.heading}</a></li>`).join("")}</ul></div></section>`;
mkdirSync(join(out, "guides"), { recursive: true });
writeFileSync(join(out, "guides", "index.html"), document({
  title: "Silver Selling Guides | AG Refining Houston",
  description: "Sourced, plain-language guides on gold karats, platinum and palladium marks, sterling, spot prices, and X-ray film privacy from AG Refining in Houston.",
  path: "guides",
  content: guidesHub,
  pageType: "CollectionPage"
}));
const builtPendingPages = pendingPages.filter((page) => !page.pending || includePending);
// The three metal landing pages. They are material pages, not guides.
const metalPagePaths = ["gold-buyer-houston", "platinum-buyer-houston", "palladium-buyer-houston"];
for (const page of builtPendingPages) {
  mkdirSync(join(out, page.path), { recursive: true });
  writeFileSync(join(out, page.path, "index.html"), document({
    title: page.title,
    description: page.description,
    path: page.path,
    content: renderLongform(page, metalPagePaths.includes(page.path) ? [["Home", "/"], ["What We Buy", "/accepted-materials"], [page.eyebrow, null]] : [["Home", "/"], [page.heading, null]]),
    pageSchema: [...(metalPagePaths.includes(page.path) ? [metalServiceSchema(page)] : []), faqSchema(page.faqs)]
  }));
}
for (const page of areaPages) {
  const canonical = `${siteUrl}/${page.path}`;
  mkdirSync(join(out, page.path), { recursive: true });
  writeFileSync(join(out, page.path, "index.html"), document({
    title: page.title,
    description: page.description,
    path: page.path,
    content: renderLongform(page, [["Home", "/"], ["Service areas", "/service-areas"], [page.city, null]]),
    pageSchema: [{
      "@type": "Service",
      "@id": `${canonical}#service`,
      name: `Gold and silver buying for ${page.city}`,
      serviceType: "Gold, silver, platinum, and palladium buying",
      provider: { "@id": organizationId },
      areaServed: page.areaServed.map((name) => ({ "@type": "Place", name: `${name}, TX` }))
    }, faqSchema(page.faqs)]
  }));
}
const areaPaths = areaPages.map((p) => p.path);
const guidePaths = ["blogs", "guides", ...guides.map((g) => g.path), ...builtPendingPages.map((p) => p.path)];

// Human-readable site index: one page that links every public route so
// crawlers, answer engines, and people can reach any page in one hop.
const siteIndexGroups = [
  ["Core pages", "Start here.", [["Home", "/"], ["Materials We Buy", "/accepted-materials"], ["Industries We Serve", "/industries"], ["Service Areas", "/service-areas"], ["How It Works", "/how-it-works"], ["Our Story", "/about"], ["FAQ", "/faq"], ["Contact and Pickup", "/contact"], ["Español", "/espanol"], ["Privacy", "/privacy"]]],
  ["Material pages", "Each page explains what we buy and how pickup works.", [...builtPendingPages.filter((p) => metalPagePaths.includes(p.path)).map((p) => [p.linkLabel || p.title.split(" | ")[0], `/${p.path}`]), ...materialPages.map((page) => [page.linkLabel || page.title.split(" | ")[0], `/${page.path}`])]],
  ["Industry pages", "Service by the kind of business you run.", industryPages.map((page) => [page.heading, `/${page.path}`])],
  ["Service area pages", "Pickup routes across the Houston Metro Area.", [...locationPages.map((page) => [`${page.city} gold and silver buyer`, `/${page.path}`]), ...areaPages.map((page) => [`${page.city} gold and silver buyer`, `/${page.path}`])]],
  ["Guides", "Sourced answers for sellers and businesses.", [["BLOGS", "/blogs"], ["All Guides", "/guides"], ...guides.map((g) => [g.heading, `/${g.path}`]), ...builtPendingPages.filter((p) => !metalPagePaths.includes(p.path)).map((p) => [p.heading, `/${p.path}`])]],
  ["Machine-readable resources", "For search engines and AI assistants.", [["XML sitemap", "/sitemap.xml"], ["robots.txt", "/robots.txt"], ["llms.txt", "/llms.txt"], ["llms-full.txt", "/llms-full.txt"]]]
];
const siteIndexContent = `
  <section class="page-hero page-intro"><div class="shell">${breadcrumbs([["Home", "/"], ["Site index", null]])}<div class="page-intro-grid"><div><p class="eyebrow">Site index</p><h1>Every AG Refining page in one place.</h1></div><p>A complete index of the site. The XML sitemap for search engines is at <a href="/sitemap.xml">/sitemap.xml</a>.</p></div></div></section>
  ${siteIndexGroups.map(([label, intro, links]) => `<section class="section service-coverage"><div class="shell service-coverage-grid"><div><h2>${label}</h2><p>${intro}</p></div><ul>${links.map(([text, href]) => `<li><a href="${href}">${text}</a></li>`).join("")}</ul></div></section>`).join("")}
  <section class="conversion-band"><div class="shell"><p class="eyebrow">Ready to sell?</p><h2>Schedule a Houston pickup.</h2><p>Tell us what you have and where it is.</p><a class="button button-inverse" href="/contact?intent=pickup">${primaryCta} ${arrow}</a></div></section>`;
mkdirSync(join(out, "sitemap"), { recursive: true });
writeFileSync(join(out, "sitemap", "index.html"), document({
  title: "Site Index | Every AG Refining Page | Houston Metals Buyer",
  description: "A complete index of AG Refining pages: the gold, silver, platinum and palladium we buy, industries, Houston service areas, guides, FAQ, and contact.",
  path: "sitemap",
  content: siteIndexContent,
  pageType: "CollectionPage"
}));

// robots.txt: open to search engines and to the crawlers behind AI answer
// engines (ChatGPT, Claude, Perplexity, Gemini, Copilot, Apple, Meta). The
// crawlers are grouped by what they do, so a future policy change touches one
// group. Every group has the same rule: nothing is blocked. The owner's decision
// (Dec 7, 2026) is to be found and quoted everywhere, training crawlers included,
// so each group carries the same Content-Signal line (https://contentsignals.org).
const contentSignal = "Content-Signal: search=yes, ai-input=yes, ai-train=yes";
const crawlerGroups = [
  ["Search engines", ["Googlebot", "Bingbot", "Applebot"]],
  ["AI search and answer engines (they index pages so answers can cite and link to them)", ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot", "DuckAssistBot", "YouBot", "Amazonbot"]],
  ["AI assistants fetching a page because a person asked for it", ["ChatGPT-User", "Claude-User", "Perplexity-User"]],
  ["AI model training crawlers (allowed by the owner's decision)", ["GPTBot", "ClaudeBot", "anthropic-ai", "Google-Extended", "Applebot-Extended", "CCBot", "cohere-ai", "meta-externalagent"]]
];
writeFileSync(join(out, "robots.txt"), [
  `# ${siteName} (${siteUrl}/)`,
  "# Every public page is open to search engines, AI answer engines and AI training crawlers.",
  "# /api/ holds the form and price endpoints, not content. The private staff tools",
  "# carry a noindex tag on the pages themselves.",
  "",
  "User-agent: *",
  contentSignal,
  "Allow: /",
  "Disallow: /api/",
  ...crawlerGroups.flatMap(([label, agents]) => [
    "",
    `# ${label}`,
    ...agents.map((agent) => `User-agent: ${agent}`),
    contentSignal,
    "Allow: /",
    "Disallow: /api/"
  ]),
  "",
  `Sitemap: ${siteUrl}/sitemap.xml`,
  ""
].join("\n"));

// llms.txt (https://llmstxt.org): a plain-markdown briefing that language
// models can read directly, plus a long form with every answer on the site.
const llmsHeader = [
  `# ${siteName}`,
  "",
  `> ${businessDescription}`,
  "",
  "## Key facts",
  "",
  `- Business: ${siteName}, family-owned, run by owner Dennis Stevens`,
  `- Address: ${street}, ${cityLine}, United States (call before shipping or visiting)`,
  `- Phone: ${phoneDisplay} (${phoneHref})`,
  `- Hours: ${hoursLine}; please call before visiting`,
  "- Nearby landmark: on Airport Blvd. near William P. Hobby Airport in southeast Houston",
  `- Email: ${email}`,
  `- Website: ${siteUrl}/`,
  "- Languages: English and Spanish",
  `- Service area: ${serviceCities.join(", ")}, and nearby Houston Metro communities`,
  "- Customers: commercial, industrial, medical, dental, educational, manufacturing, recycling, and other businesses, plus individuals and families",
  "- Metals: gold (jewelry, coins, bars, charms, dental and scrap gold), silver, platinum, and palladium; silver-plated items are not bought",
  "- Process: three steps: contact us, schedule a visit or a pickup for larger lots, then weigh and pay; in most cases, we can weigh and pay in one simple transaction",
  "- Pricing: offers depend on confirmed metal content, weight, condition, and the live market price per troy ounce",
  "- Spot prices shown on the site are market reference prices, not purchase offers; an offer is made after the material is weighed and its metal content is confirmed",
  "- Free pickup depends on material, location, account type, and schedule",
  `- Markdown: every page has a plain Markdown copy at the same address ending in .md (the home page is ${siteUrl}/index.md)`,
  ""
];
const llmsLink = (page) => `- [${page.title.split(" | ")[0]}](${siteUrl}/${page.path}): ${page.description}`;
const llmsSilverPaths = ["scrap-silver-buyer-houston", "scrap-silver-jewelry", "sell-silver-coins-houston", "sell-silver-bars-houston", "silver-flatware-buyer-houston"];
const goldPage = builtPendingPages.find((page) => page.path === "gold-buyer-houston");
const metalLandingPages = builtPendingPages.filter((page) => ["platinum-buyer-houston", "palladium-buyer-houston"].includes(page.path));
const llmsIndex = [
  ...llmsHeader,
  "## Gold",
  "",
  ...(goldPage ? [`- [${goldPage.heading}](${siteUrl}/${goldPage.path}): ${goldPage.answer}`] : []),
  "",
  "## Silver",
  "",
  ...llmsSilverPaths.map((path) => llmsLink(allServicePagesByPath.get(path))),
  "",
  "## Platinum and palladium",
  "",
  ...metalLandingPages.map((page) => `- [${page.heading}](${siteUrl}/${page.path}): ${page.answer}`),
  "",
  "## Commercial and industrial materials",
  "",
  ...materialPages.filter((page) => !llmsSilverPaths.includes(page.path)).map(llmsLink),
  "",
  "## Industries we serve",
  "",
  ...industryPages.map((page) => `- [${page.heading}](${siteUrl}/${page.path}): ${plainText(page.intro)}`),
  "",
  "## Service areas",
  "",
  ...locationPages.map((page) => `- [${page.city} gold and silver buyer](${siteUrl}/${page.path}): ${plainText(page.intro)}`),
  "",
  "## Guides",
  "",
  ...guides.map((g) => `- [${g.heading}](${siteUrl}/${g.path}): ${g.answer}`),
  ...builtPendingPages.filter((p) => p !== goldPage && !metalLandingPages.includes(p)).map((p) => `- [${p.heading}](${siteUrl}/${p.path}): ${p.answer}`),
  "",
  "## Southeast Houston areas",
  "",
  ...areaPages.map((p) => `- [${p.heading}](${siteUrl}/${p.path}): ${p.answer}`),
  "",
  "## Company pages",
  "",
  `- [How it works](${siteUrl}/how-it-works): the steps from first call to payment`,
  `- [What we buy](${siteUrl}/accepted-materials): every material page, with a yes or no table of accepted metals`,
  `- [About the Stevens family](${siteUrl}/about): who runs AG Refining and why`,
  `- [FAQ](${siteUrl}/faq): every question the site answers, in one place`,
  `- [Contact and pickup request](${siteUrl}/contact): schedule a pickup or ask for a quote`,
  `- [Español](${siteUrl}/espanol): Spanish-language service page`,
  `- [Site index](${siteUrl}/sitemap): every page on the site`,
  "",
  "## Optional",
  "",
  `- [Full text for language models](${siteUrl}/llms-full.txt)`,
  `- [XML sitemap](${siteUrl}/sitemap.xml)`,
  ""
];
writeFileSync(join(out, "llms.txt"), llmsIndex.join("\n"));

// A longform page in full: its answer, each section, and its questions.
function llmsLongform(page) {
  return [
    `### ${page.heading}`,
    "",
    `URL: ${siteUrl}/${page.path}`,
    "",
    page.answer,
    "",
    ...page.sections.map(([heading, body]) => `- ${heading}: ${plainText(body.replace(/<\/t[dh]>(?=<t[dh])/g, ", ").replace(/<\/(?:li|tr)>/g, "; ").replace(/<\/(?:p|thead)>/g, " "))}`),
    "",
    ...page.faqs.flatMap(([question, answer]) => [`Q: ${plainText(question)}`, `A: ${plainText(answer)}`, ""])
  ];
}
const llmsFull = [
  ...llmsHeader,
  "## Frequently asked questions",
  "",
  ...allFaqItems.flatMap(([question, answer]) => [`### ${plainText(question)}`, "", plainText(answer), ""]),
  "## Gold",
  "",
  ...(goldPage ? llmsLongform(goldPage) : []),
  "## Platinum and palladium",
  "",
  ...metalLandingPages.flatMap(llmsLongform),
  "## Silver and commercial materials we buy",
  "",
  ...materialPages.flatMap((page) => [
    `### ${page.title.split(" | ")[0]}`,
    "",
    `URL: ${siteUrl}/${page.path}`,
    "",
    plainText(page.intro),
    "",
    `${plainText(page.answerHeading)} ${plainText(page.answerText)}`,
    "",
    ...(page.details || []).map(([heading, text]) => `- ${plainText(heading)}: ${plainText(text)}`),
    ""
  ]),
  "## Industries we serve",
  "",
  ...industryPages.flatMap((page) => [`### ${page.heading}`, "", `URL: ${siteUrl}/${page.path}`, "", plainText(page.intro), "", plainText(page.answerText), ""]),
  "## Service areas",
  "",
  ...locationPages.flatMap((page) => [`### ${page.city}`, "", `URL: ${siteUrl}/${page.path}`, "", plainText(page.intro), "", ...(page.details || []).map(([heading, text]) => `- ${plainText(heading)}: ${plainText(text)}`), ""]),
  "## Guides",
  "",
  ...guides.flatMap((g) => [`### ${g.heading}`, "", `URL: ${siteUrl}/${g.path}`, "", g.answer, ""]),
  "## How it works",
  "",
  ...threeSteps.map(([name, text], index) => `${index + 1}. ${name.replace("&", "and")}: ${plainText(text)}`),
  "",
  "## Handling notes",
  "",
  "- Call first before shipping material or visiting the facility.",
  "- Do not send patient records, readable X-ray images, passwords, financial account data, or identity documents through the website form.",
  "- AG Refining does not strengthen claims about insurance, assay method, fees, exact payment timing, compliance, licenses, minimums, or shipping beyond what is written on the site.",
  ""
];
writeFileSync(join(out, "llms-full.txt"), llmsFull.join("\n"));

// IndexNow key file so Bing, Yandex, and partners accept instant URL pings
// from scripts/indexnow.mjs after each deploy.
writeFileSync(join(out, `${indexNowKey}.txt`), indexNowKey);

const staticPaths = ["", "accepted-materials", "industries", "service-areas", "how-it-works", "about", "contact", "espanol", "privacy", "faq", "sitemap"];
const sitemapPaths = [...staticPaths, ...allServicePages.map((page) => page.path), ...areaPaths, ...guidePaths];
function sitemapEntry(path) {
  const loc = path ? `${siteUrl}/${path}` : `${siteUrl}/`;
  const page = allServicePagesByPath.get(path);
  const priority = path === "" ? "1.0" : page ? "0.8" : ["privacy", "sitemap"].includes(path) ? "0.3" : "0.7";
  const changefreq = path === "" ? "weekly" : page ? "monthly" : "monthly";
  const alternates = path === "" || path === "espanol"
    ? `<xhtml:link rel="alternate" hreflang="en-US" href="${siteUrl}/"/><xhtml:link rel="alternate" hreflang="es-US" href="${siteUrl}/espanol"/><xhtml:link rel="alternate" hreflang="x-default" href="${siteUrl}/"/>`
    : "";
  const image = page
    ? `<image:image><image:loc>${siteUrl}/assets/${page.image}</image:loc><image:title>${xmlEscape(page.imageAlt)}</image:title></image:image>`
    : "";
  return `<url><loc>${loc}</loc><lastmod>${pageDates.get(path) || buildDate}</lastmod><changefreq>${changefreq}</changefreq><priority>${priority}</priority>${alternates}${image}</url>`;
}
writeFileSync(join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${sitemapPaths.map(sitemapEntry).join("")}</urlset>`);

// /review is the address on the printed counter card. It goes straight to Google's review form
// when GOOGLE_REVIEW_URL is set, and to the Reviews page (/reviews) when it is not, so the card
// always lands somewhere useful.
{
  const direct = /^https:\/\//.test(googleReviewUrl);
  const target = direct ? googleReviewUrl : "/reviews";
  const safeTarget = xmlEscape(target);
  writeFileSync(join(out, "review.html"), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Review AG Refining on Google</title><meta http-equiv="refresh" content="0;url=${safeTarget}"><link rel="canonical" href="${siteUrl}/reviews"></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.5"><h1>Thank You for Selling With Us</h1><p>If you have a minute, an honest review on Google helps other Houston families find us.</p><p><a href="${safeTarget}">Leave a Google Review</a></p><p><a href="/reviews">More ways to reach us</a></p><script>location.replace(${JSON.stringify(target)});</script></body></html>`);
}

writeFileSync(join(out, "404.html"), document({
  title: "Page Not Found | AG Refining",
  description: "The requested AG Refining page could not be found.",
  path: "404",
  robots: "noindex,follow",
  content: `<section class="page-hero page-intro"><div class="shell"><p class="eyebrow">404</p><h1>That page is not here.</h1><p>View the materials we buy or schedule a pickup.</p><p><a class="button button-primary" href="/accepted-materials">View materials ${arrow}</a></p></div></section>`
}));

if (lastmodDirty) {
  const sorted = Object.fromEntries(Object.keys(lastmodManifest).sort().map((key) => [key, lastmodManifest[key]]));
  writeFileSync(lastmodFile, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log("Updated scripts/content/lastmod.json (page content changed). Commit it with this change.");
}
console.log(`Built ${sitemapPaths.length} public pages in dist`);

// The private Buy Desk app ships with every build so no build path can drop it.
await import("./build-desk.mjs");
await import("./build-owner.mjs");
