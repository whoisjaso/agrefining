# SEO and AEO Validation

What was run on branch `seo-aeo-overhaul`, with the results. If a check is not listed as run, it was not run.

## Results

| Check | Command or method | Result |
|---|---|---|
| Full project suite | `npm run verify` (build, unit and contract tests, lint, `scripts/verify.mjs`, header and menu browser test, steps browser test, Buy Desk browser test, accessibility) | See "Final Run" below |
| Unit and contract tests | `npm test` | Pass |
| New SEO contract | `node --test tests/seo-entity-contract.test.mjs` | 7 of 7 pass |
| Repo lint (no banned characters) | `npm run check` | Pass |
| Page rules | `node scripts/verify.mjs` | Pass: 61 HTML files, 55 indexed pages |
| Accessibility | `npm run test:a11y` (axe-core, WCAG 2 A and AA, phone and desktop) | Pass: 60 pages x 2 viewports |
| AEOTester, all 55 pages | Official extension 1.3.1 in Chromium against the final build | 7,076 / 7,260 (97.5%) |
| Four metal cards | Browser, 390, 820 and 1440 px | Two by two, then one row of four; no sideways scroll |
| Map pin | Browser, 390 and 1440 px | Pin sits on the building north of Airport Blvd., west of Mosley Rd. |
| Price strip, feeds up | Browser, 390 px | Prices shown, "Prices updated at ..." announced, failure message hidden |
| Price strip, feeds blocked | Browser, 390 px, `/api/` and outside hosts aborted | Failure message shown, no endless loading, no sideways scroll |
| Layout shift | PerformanceObserver, 5 pages x 2 widths, with scrolling | CLS 0.000 on Home; 0.006 to 0.011 on inner pages |
| Sideways scroll | Same run | None at 390 px or 1440 px |
| Title and description lengths | Script over `scripts/content/metadata.mjs` | All titles 50 to 60, all descriptions 120 to 160 |
| Broken in-page anchor | Grep of the build for `/#refining` | None left |

## Final Run

First round: `npm run verify` ran to completion with exit code 0, ending with `A11Y_BROWSER_OK (60 pages x 2 viewports)`.

Follow-up round (palladium card, header icon, icon sweep, Content Signals, map pin): every step of `npm run verify` passed when run in order (build, `npm test`, lint, `scripts/verify.mjs`, header and menu browser test, steps browser test, Buy Desk browser test, accessibility on 60 pages x 2 viewports), with one exception. `tests/assay-scene-runtime.test.mjs` has a speed check that requires a texture to generate in under 50 ms; on the machine used for this round it took 63 to 79 ms, with these changes and without them. It is a hardware timing limit on code this work does not touch, so the chained `npm run verify` command stops there with exit code 1 on that machine. The other 18 tests in that step pass.

## Before And After

| Measure | Before | After |
|---|---|---|
| AEOTester, 55 pages | 81.5% raw, 89.1% adjusted | 97.5% |
| AEOTester, Home | 118 / 132 (live) | 130 / 132 |
| Image Alt Text | 51 / 275 | 275 / 275 |
| Meta Title | 249 / 275 | 275 / 275 |
| Meta Description | 257 / 275 | 275 / 275 |
| Internal Linking | 166 / 220 | 220 / 220 |
| Markdown for Agents | 0 / 275 | 165 / 275 |
| Distinct sitemap dates | 1 | 3 |
| Markdown copies | 0 | 55 |
| Home HTML size | n/a | 38.7 KB |

## Performance Notes

- No script, font, image or third-party request was added to any page. The Markdown copies are separate files that browsers do not load.
- Local LCP figures are not reported as real-world numbers: a local server has no network delay. Field Core Web Vitals need Search Console or a Lighthouse run against the deployed site.
- Lighthouse was not run in this session.

## Not Run

- No form was submitted and no lead, email or notification was triggered.
- Nothing was deployed, so live headers, live redirects and the Worker's handling of `.md` files are untested.
- Google Rich Results Test and Schema.org validator were not run (external services). The JSON-LD is parsed and checked by the contract test and scored valid by AEOTester.
- Search Console, Bing Webmaster Tools and IndexNow were not touched.

## How To Repeat The AEOTester Run

1. `npm run build`.
2. Serve `dist` over HTTPS with clean URLs and map `www.agrefining.com` to that server in the browser (`--host-resolver-rules`), so canonical and HTTPS checks match production.
3. Load the unpacked AEOTester extension in Chromium, open each sitemap URL, and send the extension's `runAnalysis` message to the page.
4. Sum `score.total` and `score.availablePoints` across pages.
