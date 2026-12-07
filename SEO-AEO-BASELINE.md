# SEO and AEO Baseline

State of the site before this work, measured on the live site and on the build at commit `01f198d`.

## AEOTester

- Live site, 18 pages: 2,077 / 2,376 (87.4%). Home 118 / 132.
- Local build, 55 pages: 5,917 / 7,260 raw (81.5%); 6,467 / 7,260 (89.1%) once the two localhost-only deductions are added back.
- Full method and per-check table: `aeotester-report.md`.

## Findings

| # | Finding | Evidence | Severity |
|---|---|---|---|
| 1 | Business facts were repeated as literals across the generator (phone, address, hours, coordinates). | `scripts/build.mjs` held each value as its own constant, some repeated in templates. | Medium |
| 2 | One JSON-LD node carried both `Organization` and `LocalBusiness` types under a single id, and the owner `Person` node appeared only on /about. | Built HTML, every page. | Medium |
| 3 | Most images had `alt=""` or generic alts, including content images. | Image Alt Text 20 / 90 on live. | High |
| 4 | Titles outside 50 to 60 characters and descriptions outside 120 to 160 on 20 or more pages; several still silver-only although gold is bought. | Meta Title 81 / 90, Meta Description 84 / 90 on live. | Medium |
| 5 | Home title led with the brand name and ran past 60 characters; the description ran past 160. | "AG Refining \| Houston Gold and Silver Buyer Near Hobby Airport". | Medium |
| 6 | Sitemap `lastmod` was one build date for every URL. | `sitemap.xml`. | Medium |
| 7 | hreflang used `en` and `es` without region and the sitemap did not repeat x-default. | Home and /espanol heads. | Low |
| 8 | No Markdown copies for agents; no `text/markdown` alternate link. | Markdown for Agents 0 / 90. | Medium |
| 9 | robots.txt listed crawlers in one flat block without saying what each is for. | `robots.txt`. | Low |
| 10 | llms.txt led with silver and listed gold under Guides. | `llms.txt`. | Medium |
| 11 | The materials menu was silver-first; gold sat inside a longer list; platinum had no entry. | Header menu. | High |
| 12 | Home metal tiles all linked to the same hub, not to the gold page. | Home. | Medium |
| 13 | Live price strip showed "Loading" with no end if every feed failed; no timestamp; nothing said spot is not an offer. | `src/site.js`. | High |
| 14 | Three guide links inside closed disclosures were counted as empty links. | Internal Linking 3 / 4 on material pages. | Low |
| 15 | City pages linked to `/#refining`, an anchor that no longer exists on Home. | Six city pages. | Medium |
| 16 | /about (128 words) and /espanol (102 words) were thin, and /espanol spoke only of silver. | Content Quality. | Medium |
| 17 | No Content Signals line in robots.txt. | Content Signals 1 / 3. | Owner decision |
| 18 | No test guarded any of the above. | `tests/`. | Medium |

## Already In Good Shape

AI crawler access, canonical tags, heading structure, schema validity, Open Graph and Twitter cards, viewport, server-rendered content, HTTP behavior, llms.txt presence, sitemap presence and form controls all scored full marks before the work and were left alone.

## Not Measured

- Field Core Web Vitals (Search Console, CrUX): no access.
- Search Console and Bing Webmaster coverage reports: no access.
- Live response headers after this change: nothing has been deployed.
