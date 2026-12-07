# SEO and AEO Implementation

What changed on branch `seo-aeo-overhaul`, why, and what has to happen at deploy time. Nothing here is live. The visual design, the hero film, the header layout, `/desk`, `/owner`, `/api`, `vercel.json` and the Cloudflare files were not touched.

## Summary Of Changes

### One Source Of Business Facts
- New `scripts/business.mjs`: name, phone, email, address, coordinates, hours, service area, languages, owner, metals and the stable entity ids, as one frozen, typed object. `scripts/build.mjs` reads every public fact from it (pages, footer, contact, JSON-LD, metadata, llms files, robots.txt, Markdown copies, Spanish pages).
- Not covered on purpose: the functions under `/api` and the private `/desk` and `/owner` apps keep their own copies.

### Entity Graph (JSON-LD)
- `Organization` at `https://www.agrefining.com/#organization` (logo, contact point, founder, location).
- `LocalBusiness` at `https://www.agrefining.com/#business` (address, geo, map link, opening hours, area served, offer catalog of services, parent organization).
- `WebSite` at `https://www.agrefining.com/#website`.
- `Person` (owner) at `https://www.agrefining.com/about#dennis-stevens`, now in every page's graph.
- `WebPage.about` points to the business; `publisher` to the organization; `Service.provider` to the business.
- No `Product`, `JewelryStore`, `Store`, `Review` or `AggregateRating` markup. No `sameAs` until profile URLs are confirmed (the `AG_SAME_AS` switch is unchanged).
- Article and page `dateModified` now come from the per-page content date (below), not from the build date.

### Titles, Descriptions And Social Tags
- New `scripts/content/metadata.mjs`: per-page title and description overrides, each title 50 to 60 characters and each description 120 to 160. Home is now "Houston Gold & Silver Buyer Near Hobby Airport | AG Refining"; gold is "Sell Gold Jewelry & Scrap Gold in Houston | AG Refining"; flatware is "Sell Sterling Silver & Flatware in Houston | AG Refining".
- The battery page title was kept: it was already in range and names Houston.
- Titles and descriptions are escaped in the head. `og:image:alt` and `twitter:image:alt` added.

### Real Last-Modified Dates
- New `scripts/content/lastmod.json`: for each page, a fingerprint of its title, description and main content, and the date that content last changed. The build updates an entry only when the fingerprint changes.
- Dates were seeded from history: ten dated snapshots of the site were rebuilt and fingerprinted. Pages untouched by this work keep their earlier dates (Dec 1 and Dec 4, 2026); pages changed here carry Dec 7, 2026.
- The sitemap, `dateModified` and the Markdown copies all read from this file.

### Language Links
- hreflang is `en-US`, `es-US` and `x-default`, reciprocal between Home and /espanol, in the head and in the sitemap. No redirects by language or location.

### Material Hierarchy
- Menu groups are now Gold, Silver, Platinum and Palladium, Commercial and Industrial, Imaging and Healthcare. Gold leads.
- Home metal tiles: Gold opens `/gold-buyer-houston`, Platinum opens `/accepted-materials#refining`.
- `/accepted-materials` opens with the same three metal tiles, then the full card list. New title and description name all three metals.
- No new platinum or palladium page: there is no verified detail to fill one, so the links go to the existing section.
- Six city pages linked to `/#refining`, which no longer exists on Home. They now link to `/accepted-materials#refining`.
- The footer was not lengthened (its contract caps it at 16 links).

### Live Price Strip
- States a timestamp for screen readers ("Prices updated at ...").
- If a refresh fails but the last good prices are under 30 minutes old, the strip says "Delayed, as of <time>".
- If no price can be loaded, the strip shows: "Market pricing is temporarily unavailable. Contact AG Refining for a current evaluation: (281) 898-2719." It never sits on "Loading".
- The strip's label says these are market reference prices, not purchase offers. `/api/spot` is unchanged.

### Images And Links
- Content images now carry literal alt text (page heroes, the map, the home hero poster, the brand mark). City card alts already said "Illustrative".
- The guide links on material pages sit inside a labelled `<nav>`, so they are no longer read as empty links.

### Agent-Readable Copies
- New `scripts/markdown.mjs`: each indexable page gets a Markdown twin (`/index.md`, `/about.md`, `/guides/<slug>.md` and so on, 55 files, 336 KB in total) with the page text, its address, summary, last-updated date and the business facts. Each page advertises it with `<link rel="alternate" type="text/markdown">`.
- Private and noindex pages (`/owner`, `/desk`, `/account`, `/sell`, `/vender`, `/reviews`, the 404 page) get no copy.
- No `.well-known` endpoints and no public MCP server were added.

### robots.txt And llms.txt
- robots.txt is generated from named groups: search engines; AI search and answer engines; AI assistants fetching for a person; AI model training crawlers. Every group has the same rule as before: allowed everywhere except `/api/`. Nothing is blocked. By the owner's decision of Dec 7, 2026, every group also carries `Content-Signal: search=yes, ai-input=yes, ai-train=yes`.
- llms.txt and llms-full.txt lead with Gold, Silver, Platinum and Palladium, then commercial materials; they state that spot prices are not offers and point to the Markdown copies.

### Content
- /about: two short paragraphs of verified facts (what is bought, who from, weighing in front of the seller, address, hours, phone).
- /espanol: the headline and intro name gold; two short blocks added (what we buy; address and hours). No new claims.
- No FAQ blocks, pop-ups, new sections on Home or new pages.

### Tests
- New `tests/seo-entity-contract.test.mjs` (7 tests, part of `npm test`): canonical per page, title and description present and unique, entity ids and business facts in every graph, banned schema types, sitemap dates from the manifest, reciprocal hreflang, Markdown copies, robots groups, llms order, price strip failure copy.
- Existing tests updated where the expected markup changed on purpose (alts, two titles, menu order).

### Follow-Up Round (Dec 7, 2026)
- **Palladium card:** Home and `/accepted-materials` show four metal cards (gold, silver, platinum, palladium) under the heading "Gold, Silver, Platinum and Palladium." Two by two on phones and tablets, one row of four from 1024px.
- **Header person icon:** opens `/owner` (the team sign-in, still behind the six-digit code) on every public page. Team Sign In stays at the bottom of the menu, and the menu's Account link is unchanged.
- **No templated marks:** the round city emblems are gone from `/service-areas` and the city pages (the sheet `assets/service-area-emblems.svg` is deleted); the Au, Ag and Pt symbols are gone from the city pages' metal cards; the small "Ag, Atomic no. 47" caption tiles are gone from service-page pictures; the check and cross marks are gone from the accepted-metals table, which now reads Yes and No in colour. The pictures on the phone What We Buy rows are pictures of the metal and were kept. The three header icons (call, directions, person) were kept as part of the approved header.
- **Map pin and Content Signals:** see above and `BUSINESS-INFORMATION-VERIFICATION.md`.

## Crawler Policy Decisions

| Group | Examples | Before | After | Note |
|---|---|---|---|---|
| Search engines | Googlebot, Bingbot, Applebot | Allowed | Allowed | No change |
| AI search and answer engines | OAI-SearchBot, PerplexityBot, Claude-SearchBot | Allowed | Allowed | No change |
| AI assistants fetching for a person | ChatGPT-User, Claude-User, Perplexity-User | Allowed | Allowed | No change |
| AI model training crawlers | GPTBot, ClaudeBot, Google-Extended, CCBot | Allowed | Allowed | Owner decision, Dec 7, 2026: keep allowed |
| Everyone | `/api/` | Disallowed | Disallowed | No change |

`/desk`, `/owner` and `/account` stay `noindex` and are not listed in robots.txt, so their addresses are not advertised.

**Content Signals:** the owner chose `Content-Signal: search=yes, ai-input=yes, ai-train=yes` on Dec 7, 2026. It is in robots.txt under every crawler group.

## Files

**New:** `scripts/business.mjs`, `scripts/markdown.mjs`, `scripts/content/metadata.mjs`, `scripts/content/lastmod.json`, `tests/seo-entity-contract.test.mjs`, `aeotester-report.md`, `SEO-AEO-BASELINE.md`, `SEO-AEO-IMPLEMENTATION.md`, `SEO-AEO-VALIDATION.md`, `BUSINESS-INFORMATION-VERIFICATION.md`.

**Modified:** `scripts/build.mjs`, `scripts/verify.mjs`, `src/site.js`, `src/style.css`, `package.json` (test list only, no new dependency), `CLAUDE.md` (build log), and five test files: `tests/materials-navigation-contract.test.mjs`, `tests/assay-production-contract.test.mjs`, `tests/cinematic-hero-markup.test.mjs`, `tests/generated-interaction-contract.test.mjs`, `tests/media-v2-contract.test.mjs`.

**Removed:** none. No route was removed or renamed.

## Deployment Requirements

1. Review and approve this branch. It builds on `porsche-revamp` (PR #35), which is also not merged.
2. The Worker must serve the new `*.md` files from `dist` with `Content-Type: text/markdown; charset=utf-8`. If it serves static assets by extension this may already work; check one file after deploy.
3. Optional, for the last 2 points per page: when a request for a page carries `Accept: text/markdown`, answer with that page's `.md` file and add `Vary: Accept`. Also worth adding on `.md` responses: `X-Robots-Tag: noindex` and a `Link: <page URL>; rel="canonical"` header, so the copies never compete with the pages in search.
4. Nothing further for robots.txt: the Content Signals line ships with the build.
5. After deploy: resubmit `sitemap.xml` in Search Console and Bing Webmaster Tools, run `npm run submit:indexnow`, and request reindexing of Home and the gold page.
6. No DNS, billing, credential or redirect change is needed.

## Rollback

- Before merge: close the pull request. Nothing else changed.
- After merge: revert the merge commit and redeploy. The change is self-contained: no data migration, no redirects, no external service. The `.md` files simply stop being published.
- Partial rollback: titles and descriptions return to their earlier values by deleting entries in `scripts/content/metadata.mjs`.

## Remediation Table

| Issue | Severity | Route / file | Solution | Verification | Status |
|---|---|---|---|---|---|
| Missing or empty image alts | High | All pages, `scripts/build.mjs` | Literal alts on content images | AEOTester Image Alt Text 275/275 | Done |
| Gold buried under silver in the menu | High | Header menu, Home tiles | Menu grouped by metal, gold first; tiles link to the gold page | `tests/materials-navigation-contract.test.mjs` | Done |
| Price strip could load forever | High | `src/site.js`, `renderSpotBar()` | Live, delayed and unavailable states with the required copy | Browser check with feeds blocked; contract test | Done |
| Titles and descriptions out of range | Medium | `scripts/content/metadata.mjs` | Overrides, 50 to 60 and 120 to 160 characters | AEOTester Meta Title and Description 275/275 | Done |
| Business facts duplicated | Medium | `scripts/business.mjs` | Single typed record | Contract test compares graph to record | Done |
| Mixed-type entity node | Medium | JSON-LD on every page | Separate Organization, LocalBusiness, WebSite, Person with stable ids | Contract test; Schema Validation 275/275 | Done |
| Identical sitemap dates | Medium | `sitemap.xml`, `scripts/content/lastmod.json` | Per-page content dates seeded from history | Contract test | Done |
| Broken `/#refining` links | Medium | Six city pages | Link to `/accepted-materials#refining` | Grep of build: zero left | Done |
| No Markdown copies | Medium | `*.md`, `scripts/markdown.mjs` | Twin per page plus alternate link | Contract test; Markdown for Agents 3/5 | Done |
| llms.txt silver-first | Medium | `llms.txt`, `llms-full.txt` | Reordered by metal, spot note added | Contract test | Done |
| Thin /about and /espanol | Medium | `/about`, `/espanol` | Verified facts only | Content Quality 5/5 and 4/5 | Done |
| hreflang without region | Low | Home, `/espanol`, sitemap | en-US, es-US, x-default, reciprocal | Contract test | Done |
| Guide links read as empty | Low | Material pages | Labelled nav wrapper | Internal Linking 220/220 | Done |
| robots.txt unexplained | Low | `robots.txt` | Named groups, same rules | Contract test | Done |
| Markdown content negotiation | Low | Worker | Answer `Accept: text/markdown` | Not possible in this branch | Needs deploy owner |
| Content Signals line | Low | `robots.txt` | Added with the owner's values | Contract test; Content Signals 165/165 | Done |
| Training crawler policy | Low | `robots.txt` | Keep allowed (owner decision) | Contract test | Done |
| Map pin accuracy | Medium | `scripts/business.mjs`, map images | Coordinates set to the Google Business Profile pin; both map images redrawn around it | Contract test; visual check at 390 and 1440 px | Done |
| `sameAs` profile links | Low | JSON-LD | Add confirmed URLs through `AG_SAME_AS` | n/a | Needs confirmed URLs |
| FAQ or HowTo on hub pages | Low | 12 hub pages | Not added: no matching visible content | n/a | Declined |
| Credentials for E-E-A-T | Low | `/about` | Not added: none verified | n/a | Needs owner facts |
