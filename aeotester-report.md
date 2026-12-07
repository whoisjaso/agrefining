# AEOTester Report

How the audit was run, what it scored, and what is left. Every number here came from a real run. Nothing is estimated.

## How It Was Run

- Tool: the official AEOTester browser extension ("AI Visibility Tool", version 1.3.1), loaded unmodified into Chromium and driven with Playwright. The extension's own content script produced every score.
- Rubric: this version reports 26 automated checks worth 138 points. The brief described 26 checks and 133 points, so the point total differs from the brief; the check count matches. One check, Agent Protocol Discovery (6 points), reports "not applicable" for this site, so each page is scored out of 132.
- Three runs:
  1. **Live baseline.** 18 pages on https://www.agrefining.com before any change.
  2. **Local baseline.** All 55 sitemap pages of the build before this work, served on localhost.
  3. **After.** All 55 sitemap pages of the new build, served locally over HTTPS under the production hostname, so canonical and HTTPS checks behave as they will in production.
- The local baseline ran on plain http://localhost, which costs every page 8 points (Indexability, canonical does not match the address) and 2 points (SSL). Those 550 points are test artifacts, not site defects. Both the raw and the adjusted figures are shown.

## Scores

| Run | Pages | Points | Percent of applicable |
|---|---:|---:|---:|
| Live site, before | 18 | 2,077 / 2,376 | 87.4% |
| Local build, before (raw, with localhost artifacts) | 55 | 5,917 / 7,260 | 81.5% |
| Local build, before (artifacts added back) | 55 | 6,467 / 7,260 | 89.1% |
| Local build, after the first round | 55 | 6,966 / 7,260 | 96.0% |
| Local build, final (Content Signals added) | 55 | 7,076 / 7,260 | **97.5%** |

Target was 95% of applicable points. The final build reaches 97.5%. The tables below show the first-round run; the final run differs only in Content Signals, which is now 165 / 165, so 45 pages score 130 / 132.

### Selected Pages

| Page | Live before | After |
|---|---:|---:|
| Home | 118 / 132 | 128 / 132 |
| /gold-buyer-houston | 118 / 132 | 128 / 132 |
| /faq | 118 / 132 | 128 / 132 |
| /accepted-materials | 114 / 132 | 121 / 132 |
| /about | 110 / 132 | 121 / 132 |
| /contact | 110 / 132 | 121 / 132 |
| /guides | 109 / 132 | 120 / 132 |
| /espanol | 106 / 132 | 119 / 132 |

43 of 55 pages now score 128 / 132 (97%). The other 12 are hub and company pages at 119 to 122.

### By Check (Sum Over All Pages In Each Run)

| Check | Live before (18 pages) | Local before (55 pages) | After (55 pages) |
|---|---:|---:|---:|
| AI Bot Crawlability | 216/216 | 660/660 | 660/660 |
| Indexability | 144/144 | 0/440 (localhost artifact) | 440/440 |
| Meta Title | 81/90 | 249/275 | 275/275 |
| Meta Description | 84/90 | 257/275 | 275/275 |
| Structured Data | 215/270 | 756/825 | 765/825 |
| Schema Validation | 90/90 | 275/275 | 275/275 |
| Semantic Headings | 144/144 | 440/440 | 440/440 |
| Content Quality | 82/90 | 266/275 | 269/275 |
| Content Freshness | 90/90 | 275/275 | 275/275 |
| Image Alt Text | 20/90 | 51/275 | 275/275 |
| Author and E-E-A-T | 82/90 | 267/275 | 267/275 |
| Internal Linking | 55/72 | 166/220 | 220/220 |
| llms.txt Detection | 108/108 | 330/330 | 330/330 |
| Sitemap Detection | 90/90 | 275/275 | 275/275 |
| Open Graph | 54/54 | 165/165 | 165/165 |
| Twitter Cards | 54/54 | 165/165 | 165/165 |
| Language Tags | 54/54 | 165/165 | 165/165 |
| Viewport Config | 54/54 | 165/165 | 165/165 |
| SSL / HTTPS | 36/36 | 0/110 (localhost artifact) | 110/110 |
| Semantic Structure | 72/72 | 220/220 | 220/220 |
| Server-Rendered Content | 108/108 | 330/330 | 330/330 |
| HTTP Behavior | 54/54 | 165/165 | 165/165 |
| Markdown for Agents | 0/90 | 0/275 | 165/275 |
| Content Signals | 18/54 | 55/165 | 55/165 |
| Agent-Usable Controls | 72/72 | 220/220 | 220/220 |
| Agent Protocol Discovery | not applicable | not applicable | not applicable |

## What Is Still Short, And Why

| Check | Points left | Reason | Who can close it |
|---|---:|---|---|
| Markdown for Agents | 2 per page (110) | Full marks need the server to answer `Accept: text/markdown` with the Markdown copy. The copies and the `<link rel="alternate">` exist; the header negotiation lives in the Worker, which this work does not touch. | Whoever deploys the Worker (see SEO-AEO-IMPLEMENTATION.md, Deployment Requirements) |
| Structured Data | 6 on 12 hub pages | The tool wants FAQ or HowTo markup on every page. Hub and company pages have no visible FAQ, and adding markup for content that is not on the page would be dishonest. | Not planned |
| Author and E-E-A-T | 1 to 2 on 8 pages | The tool looks for credentials such as certifications or years of experience. None are verified, so none are claimed. | Owner, if real credentials exist |
| Content Quality | 1 to 2 on 6 pages | Short hub pages (Guides index, Industries, How It Works, Privacy, Spanish). They were not padded. | Not planned |

If the Worker answers `Accept: text/markdown`, the expected score is about 7,186 / 7,260 (99%). That figure is a projection, not a measured result.

## Raw Results

The per-page JSON from each run is kept outside the repository (session scratch space) and is not committed. The commands and the runner are described in SEO-AEO-VALIDATION.md so the run can be repeated.
