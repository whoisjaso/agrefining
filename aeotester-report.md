# AEOTester Report: Phase II Remediation

Date: December 12, 2026. Branch: `claude/phase2-aeo-remediation` (from `main` `122acaa`). Not merged, not deployed.

## How The Audit Was Run

- Tool: the official AEOTester site audit, repository `shapito27/aeotester-site-audit`, commit `5990e69`, rubric v1.2.0 (26 checks, 133 points).
- The `/plugin` commands are not available in this cloud session, so the repository was cloned to `/tmp/aeotester-site-audit` (outside this repo, never committed) and its own script was run unmodified:
  - Live: `node skills/audit/scripts/audit.mjs https://www.agrefining.com --all`
  - Local: `node skills/audit/scripts/audit.mjs dist --base-url https://www.agrefining.com`
- Every number below is from one of those runs. Nothing is estimated.

## Scores

| Run | Pages scored | Score | Not applicable |
|---|---:|---:|---:|
| Live production, before (Dec 12) | 55 | **124 / 127** (98%) | 6 points |
| Local build of `main`, before | 55 | **125 / 127** (98%) | 6 points |
| Local build of this branch, after | 61 | **127 / 127** (100%) | 6 points |

Read this honestly:

- The rubric totals 133 points. Six belong to Agent Protocol Discovery (check 26), which the tool marks Not Applicable for this site, so 127 is the most the tool will score here. The brief's target of 127 out of 133 is met only in the sense that every applicable point is earned on the local build.
- The live site has **not** been re-audited after these changes, because nothing is deployed. The production "after" score does not exist yet.
- Expected production result after deploy: 126 / 127, unless the HTTP to HTTPS redirect is also fixed at Cloudflare (see Remaining Items). The local run cannot see redirects, so it awards SSL / HTTPS 2 of 2 from the declared URLs alone.

## All 26 Checks

| # | Check | Live before | Local before | Local after |
|---:|---|---:|---:|---:|
| 1 | AI Bot Crawlability | 12 / 12 | 12 / 12 | 12 / 12 |
| 2 | llms.txt Detection | 6 / 6 | 6 / 6 | 6 / 6 |
| 3 | Content Signals | pass, not scored | pass, not scored | pass, not scored |
| 4 | Indexability | 8 / 8 | 8 / 8 | 8 / 8 |
| 5 | Sitemap Detection | 5 / 5 | 5 / 5 | 5 / 5 |
| 6 | SSL / HTTPS | 1 / 2 | 2 / 2 | 2 / 2 |
| 7 | HTTP Behavior | 3 / 3 | 3 / 3 | 3 / 3 |
| 8 | Structured Data | 14.8 / 15 | 14.8 / 15 | 14.8 / 15 |
| 9 | Schema Validation | 5 / 5 | 5 / 5 | 5 / 5 |
| 10 | Meta Title | 5 / 5 | 5 / 5 | 5 / 5 |
| 11 | Meta Description | 5 / 5 | 5 / 5 | 5 / 5 |
| 12 | Open Graph | 3 / 3 | 3 / 3 | 3 / 3 |
| 13 | Twitter Cards | 3 / 3 | 3 / 3 | 3 / 3 |
| 14 | Language Tags | 3 / 3 | 3 / 3 | 3 / 3 |
| 15 | Mobile Friendly | 3 / 3 | 3 / 3 | 3 / 3 |
| 16 | Semantic Headings | 8 / 8 | 8 / 8 | 8 / 8 |
| 17 | Content Quality | 4.9 / 5 | 4.9 / 5 | 4.9 / 5 |
| 18 | Content Freshness | 5 / 5 | 5 / 5 | 5 / 5 |
| 19 | Author Signals | 3.3 / 5 | 3.3 / 5 | 5 / 5 |
| 20 | Image Alt Text | 5 / 5 | 5 / 5 | 5 / 5 |
| 21 | Internal Linking | 4 / 4 | 4 / 4 | 4 / 4 |
| 22 | Accessibility | 4 / 4 | 4 / 4 | 4 / 4 |
| 23 | Server-Rendered Content | 6 / 6 | 6 / 6 | 6 / 6 |
| 24 | Markdown for Agents | 3 / 3 | 3 / 3 | 3 / 3 |
| 25 | Agent-Usable Controls | 4 / 4 | 4 / 4 | 4 / 4 |
| 26 | Agent Protocol Discovery | N/A | N/A | N/A |

The tool rounds the total to a whole number; the two fractional losses (0.2 and 0.1) do not change it.

- **Failed checks:** none in any run.
- **Partial checks, before:** SSL / HTTPS (live only), Structured Data, Content Quality, Author Signals.
- **Partial checks, after (local):** Structured Data 14.8 (some page types carry fewer schema types than the tool's full mark wants), Content Quality 4.9 (`/espanol`, `/guides` and `/how-it-works` are under 200 words; `/privacy` is under 300). These were left alone: padding short pages with filler would be thin content.
- **Advisory, no points:** Content Signals (present in robots.txt), and "also answer `Accept: text/markdown`" under Markdown for Agents.
- **Excluded pages:** 8 noindex pages (`/sell`, `/vender`, `/reviews`, `/resenas`, `/account`, `/review`, `/desk`, `/owner`).
- **Not applicable:** Agent Protocol Discovery, 6 points. No MCP or agent card was added: the site has no public agent API, and exposing private tools to satisfy a check is off the table.
- **Inconclusive:** none.

### What Moved Author Signals From 3.3 To 5

Three true things, no invented byline:

1. Every footer now has an `<address>` line (street, city, phone) and a Contact and Hours link. The tool counts these as trust signals.
2. The owner's Person node now leads the JSON-LD graph, so the tool reads Dennis Stevens as the named person, not the founder nested in the Organization node.
3. Dennis's Person description reads "Owner of AG Refining in Houston. He runs the family business built by his father, founder John Stevens." `Organization.founder` now correctly names John Stevens (it previously pointed at Dennis).

Plain disclosure: the tool's "expertise" point is a keyword match, and it matches the word "founder" in that sentence. The sentence is true and does not call Dennis the founder. If you would rather not earn the point that way, remove the description and the score becomes 126.

## What Changed

### New Routes (6)

| Route | What it is |
|---|---|
| `/platinum-buyer-houston` | Platinum page: what we buy, marks and purity table, evaluation, price factors, payment, what to bring, location, 5 FAQs, sources |
| `/palladium-buyer-houston` | Palladium page, same structure |
| `/guides/gold-karats-and-purity-marks` | Gold guide |
| `/guides/gold-spot-price-vs-purchase-offer` | Gold guide |
| `/guides/selling-inherited-gold-jewelry-houston` | Gold guide |
| `/guides/platinum-vs-palladium` | Platinum and palladium guide |

Sitemap goes from 55 to 61 URLs. Each new page has its own title, description, canonical, Markdown copy, breadcrumb, FAQ or Article schema, and a real review date of 2026-12-12. Sources cited are ones that were fetched and read: FTC Jewelry Guides 16 CFR 23.3 and 23.6, 31 U.S.C. 5112, Texas Occupations Code 1956.051 and 1956.063, and the LBMA price pages. None of the new pages states a rate, a percentage, a turnaround time or a payment method.

### Silver-Only Positioning Removed From Company-Level Pages

Home FAQs, `/faq` (H1 is now "Answers About Selling Gold, Silver, Platinum and Palladium."), `/sitemap`, `/about`, `/contact`, `/industries`, `/service-areas`, every city page (titles, headings, descriptions), `/guides`, `/sell`, `/vender`, `/reviews`, `/resenas`, the Spanish footer, `llms.txt`, `llms-full.txt`, and the Organization, LocalBusiness and Service JSON-LD. Silver wording stays on the silver-dedicated pages and guides. City page URLs still contain `silver-buyer-` so no address changes and no redirect is needed.

### Navigation And Linking

The menu's platinum and palladium group, the Home and What We Buy metal cards, and the city-page platinum card now open the new pages. The gold page links to both and to the two gold guides.

### Live Pricing Strip

Before: the served HTML printed "Loading" in every cell and also contained the hidden "temporarily unavailable" sentence, so crawlers read both at once. The API itself was healthy.

Now there is one state at a time, derived from the age of the prices on screen:

| State | When | What shows |
|---|---|---|
| Loading | First request in flight, at most 8 seconds | "Market Prices", quiet rules in place of figures |
| Live | Fetched in the last 3 minutes | "Live Market", pulsing dot |
| Delayed | 3 to 30 minutes old, refresh failing | "Delayed Prices, As of 2:57 PM" |
| Cached | Up to 12 hours old (an earlier visit, or the server's last good set) | "Last Known Prices, As of ...", no day-change pills |
| Unavailable | No usable price | The message and the phone number, figures hidden |

A failed refresh retries after 15 seconds, 30 seconds, then every 60 seconds, and any success returns the strip to Live. The served HTML contains no price, no "Loading" and no failure sentence. It always contains: "Spot prices are market reference prices, not purchase offers. Your offer is made after we weigh the material and confirm its metal content." plus a no-script line with the phone number.

`/api/spot?metals=all` gained an opt-in `stale=ok`: when every feed fails, it may return that instance's last good set, marked `stale: true` with its age, never older than 12 hours, never edge-cached. Without `stale=ok` the endpoint behaves exactly as before, so the owner dashboard is unaffected. The plain `/api/spot` call used by `/desk` was not touched. The price feeds are keyless public APIs; no credential is involved.

Executed in Chromium against the local build (phone and desktop), with the feed stubbed:

- Feed healthy: `live`, "Live Market".
- Server returns its stale set (2 hours old): `cached`, "Last Known Prices", "As of" time shown.
- Every feed fails: `loading`, then `off` with the message and phone number.
- Feed never answers: `off` at the 8 second limit. Loading does not hang.
- Live, then feeds fail: after 4 minutes `delayed`, after 44 minutes `cached`, after 12 hours 44 minutes `off`, and back to `live` on the first good answer.

### Files Modified

- `api/spot.js`
- `scripts/build.mjs`
- `scripts/business.mjs`
- `scripts/content/areas.mjs`
- `scripts/content/guides.mjs`
- `scripts/content/lastmod.json`
- `scripts/content/metadata.mjs`
- `scripts/content/metals.mjs` (new)
- `scripts/verify.mjs`
- `src/site.js`
- `src/style.css`
- `tests/desk-api.test.mjs`
- `tests/footer-navigation-contract.test.mjs`
- `tests/generated-interaction-contract.test.mjs`
- `tests/materials-navigation-contract.test.mjs`
- `tests/media-v2-contract.test.mjs`
- `tests/seo-entity-contract.test.mjs`
- `aeotester-report.md`, `CLAUDE.md`

Also corrected: the gold page cited 16 CFR 23.4 for gold content. 23.4 is vermeil; gold content is 23.3.

Not touched: `/desk`, `/owner`, `api/leads.js`, `api/receipt.js`, `vercel.json`, `cloudflare/`, `wrangler.toml`, DNS, secrets, robots.txt rules and the Content-Signal line (model-training permissions unchanged).

## Production Endpoint Validation (Live, Dec 12)

| Request | Result |
|---|---|
| `https://www.agrefining.com/robots.txt` | 200, `text/plain; charset=utf-8`. Nothing blocked but `/api/`; search, AI answer and AI training crawlers all allowed; sitemap referenced |
| `https://www.agrefining.com/sitemap.xml` | 200, `application/xml; charset=utf-8`, 55 URLs |
| `https://www.agrefining.com/llms.txt` | 200, `text/plain; charset=utf-8` |
| `https://www.agrefining.com/llms-full.txt` | 200, `text/plain; charset=utf-8` |
| `https://www.agrefining.com/index.md` | 200, `text/markdown; charset=utf-8` |
| `https://www.agrefining.com/api/spot?metals=all` | 200, JSON with all four metals |
| Every URL in the live sitemap and llms.txt (59 unique) | all 200 |
| `https://agrefining.com/` | 308 to `https://www.agrefining.com/` |
| `http://agrefining.com/` | 308 to `http://www.agrefining.com/` (stays on http) |
| `http://www.agrefining.com/` | **200 over plain http, no redirect** |
| Unknown path | 404 with the site's 404 page |
| `Strict-Transport-Security` header | not sent |

## Technical Validation Of This Branch (All Executed)

| Check | Result |
|---|---|
| `npm run build` | 61 public pages built |
| `npm test` | 149 pass, 0 fail (includes the lead-store, lead response and email suites, all synthetic) |
| `npm run check` (em dash and emoji lint) | OK |
| `node scripts/verify.mjs` | OK, 67 HTML files, 61 indexed pages |
| `npm run test:a11y` (axe, WCAG 2 A/AA) | OK, 66 pages at 2 widths |
| `test:site-chrome`, `test:steps`, `test:owner`, `test:desk` | all OK |
| `test:media`, `test:hero-markup`, `test:hero-runtime`, `test:service-areas`, `test:materials-runtime` | all pass |
| Internal links and assets in `dist` | 4,309 checked, 0 broken |
| JSON-LD | 67 blocks, 0 parse errors; Person, Organization, LocalBusiness, WebSite on every page; 60 BreadcrumbList, 51 FAQPage, 34 Service, 14 Article |
| Titles and descriptions | all 61 unique; titles 45 to 62 characters, descriptions 115 to 162 |
| Sideways scroll on the new pages and `/faq`, 390px and 1440px | 0px |
| Layout shift on Home, both metal pages, `/faq`, new guide (390x844) | CLS 0 on all five |

Not run: Lighthouse. It is not installed in this repo and adding a dependency is against the standing rules, so there is no new Lighthouse score to report. The CLS figures above are from Chromium's own layout-shift entries on a local, unthrottled server; local load times are not meaningful and are not quoted. `npm run verify` as one command was not used because it stops at a known timing-sensitive assay test that predates this work; its parts were run one by one as listed. `npm run test:browser` was not run (known to rewrite tracked capture files).

No lead was submitted to production and no production notification was triggered. Lead capture was validated only by the local synthetic suites.

## Spanish

`/espanol` (indexed, hreflang `en-US` / `es-US` / `x-default`, self canonical) and the Spanish footer, `/vender` and `/resenas` now say oro y plata. The price strip has Spanish text for every state. `/vender` and `/resenas` are noindex and carry a self-referencing hreflang only; they are not paired with `/sell` and `/reviews`. That is harmless for noindex pages and was left as is. No Spanish platinum or palladium page exists, and none is linked.

## Remaining Items

1. **HTTP to HTTPS on www (the one lost live point).** `http://www.agrefining.com/` answers 200. This is a Cloudflare setting, not repo code: turn on Always Use HTTPS for the zone (and consider HSTS once that is confirmed working).
2. **`Accept: text/markdown` (advice only, no points).** Optional: have the Worker answer that header with the page's `.md` copy.
3. **Short pages** (`/espanol`, `/guides`, `/how-it-works`, `/privacy`): 0.1 point. Worth real copy from Dennis, not filler.

## Needs Dennis's Confirmation

The new pages only repeat what the site already said ("Platinum: any form, priced on confirmed content"; "Palladium: any form, including dental alloys"). These are not confirmed and are not claimed:

1. The example item forms named on the platinum and palladium pages (jewelry, coins, bars, dental alloy) as things he actually takes in practice.
2. Whether he buys gold-filled or plated items, and catalytic converters. Neither is mentioned.
3. Payment methods and any timing. Pages say only what the site already says: most transactions are weighed and paid in one visit; lab-assay lots are paid when the result is back.
4. Texas OCCC crafted precious metal dealer registration. Still not claimed anywhere.
5. The Google listing category reads "Gold dealer". Confirm that is what he wants.
6. `sameAs` profile links (GBP, BBB, Yelp, Bing). Still omitted until verified URLs exist.
7. That Dennis reads and is comfortable with the new pages and guides. They carry no "reviewed by" claim.

## Deployment

Nothing here is deployed. When Jason approves:

1. Merge the PR to `main`.
2. Build with `GOOGLE_REVIEW_URL` set, as before.
3. Deploy the Worker. It must serve the six new routes and their `.md` copies as `text/markdown`, and run the updated `/api/spot` (the handler now takes an optional third argument; calling it as before still works).
4. Check live: the six new routes return 200, `/sitemap.xml` lists 61 URLs, `/api/spot?metals=all&stale=ok` returns prices, the strip reads Live Market.
5. Turn on Always Use HTTPS at Cloudflare.
6. Run `npm run build && npm run submit:indexnow`, resubmit the sitemap in Search Console and Bing Webmaster Tools.
7. Re-run the official live audit (`--all`) and record the real production score here.

## Rollback

Revert the merge commit on `main` (`git revert -m 1 <merge sha>`) and redeploy the Worker. No data migration, no DNS change, no secret and no stored record is involved, so a revert is complete. The six new URLs would then return 404; if they have been indexed by then, add temporary redirects to `/accepted-materials` rather than leaving them dead.

## Screenshots

Desktop (1440x900) and phone (390x844) captures of `/platinum-buyer-houston`, `/palladium-buyer-houston`, `/faq` and the price strip in each state were taken from the local build. They are kept out of the repo (standing rule: no new QA PNGs in the repo) and were sent to Jason with the PR notice.
