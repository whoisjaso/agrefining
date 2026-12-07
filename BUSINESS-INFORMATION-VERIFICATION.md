# Business Information Verification

Every fact the public site states about the business, where it comes from, and what still needs the owner's confirmation. The values live in `scripts/business.mjs`. Three labels are used: **Verified** (matches a source already confirmed for this project), **Proposed** (written for this work, safe but not yet approved), and **Needs owner confirmation**.

## Verified Facts In Use

| Fact | Value on the site | Source |
|---|---|---|
| Name | AG Refining | Google Business Profile; project record |
| Address | 9125 Airport Blvd., Suite B-1, Houston, TX 77061 | Google Business Profile; project record |
| Phone | (281) 898-2719 | Google Business Profile; project record |
| Website | https://www.agrefining.com | Live site; apex redirects to www |
| Public email | dennis@agrefining.com | Project record |
| Hours | Monday to Friday 9:00 AM to 5:00 PM, Saturday 9:00 AM to 12:00 PM, closed Sunday | Google Business Profile |
| Owner | Dennis Stevens, Owner | Existing About page; project record |
| Founder | John Stevens | Existing About page; project record |
| Family-owned | Yes | Existing About page |
| Metals bought | Gold, silver, platinum, palladium | Owner-approved site copy (gold, silver and platinum featured since Nov 30, 2026) |
| Silver plate | Not bought | Owner instruction, Nov 28, 2026 |
| Languages | English and Spanish pages | Existing site |
| Location wording | Near William P. Hobby Airport, southeast Houston | Address |

## Proposed In This Work (No New Business Claims)

| Item | What was written | Basis |
|---|---|---|
| Page titles and descriptions | See `scripts/content/metadata.mjs` | Reworded from existing page copy; no new claim |
| /about added paragraphs | What is bought, who from, weighing in front of the seller, address, hours, phone | All from the verified table above and existing copy |
| /espanol added blocks | What we buy; address and hours | Same |
| Image alt text | Literal descriptions of each picture | The pictures themselves; city card alts say "Illustrative" |
| Spot price wording | "Market reference prices, not purchase offers" | Accurate description of the strip |

## Decided On Dec 7, 2026

| Item | Decision | Where it shows |
|---|---|---|
| AI training crawlers | Allowed. Nothing is blocked: the business wants to be found and quoted by AI answer engines. | `robots.txt` |
| Content Signals | `Content-Signal: search=yes, ai-input=yes, ai-train=yes` | `robots.txt`, every crawler group |
| Map pin | 29.6532837, -95.2542548, read from the pin on the Google Business Profile listing for AG Refining. The earlier value (29.6522061, -95.2579947) was a street-number estimate about 380 metres to the west. | `scripts/business.mjs`, JSON-LD `geo`, the `geo.position` and `ICBM` meta tags, and both static map images, which are redrawn with the pin at their centre |
| Palladium | Shown as its own card beside gold, silver and platinum. | Home and `/accepted-materials` |

## Needs Owner Confirmation

| # | Item | Why it matters | Current handling |
|---|---|---|---|
| 4 | **Profile links for `sameAs`** (Google Business Profile, BBB, Yelp, Bing Places, Apple) | Ties the entity to its listings | Omitted until each URL is confirmed |
| 5 | **Texas crafted precious metal dealer registration** | Regulatory claim | Not claimed anywhere |
| 6 | **Opening date and years in business** | Would help trust signals | Not stated |
| 7 | **Credentials, memberships, insurance, certifications** | Would help trust signals | None stated |
| 8 | **Platinum and palladium detail** (forms accepted, how they are tested) | Needed before a dedicated page is honest | Links go to the existing accepted-materials section |
| 9 | **X-ray film privacy process** (agreement, chain of custody, destruction) | Needed before that page can go live | Page stays off |
| 10 | **Payment methods and timing** | Sellers ask; answer engines quote it | Existing qualified wording kept |
| 11 | **Pickup area and minimums** | Same | Existing wording kept |
| 12 | **Legal entity name** if it differs from "AG Refining" | `legalName` in the schema | Set to "AG Refining" |

## Not Stated Anywhere, By Rule

Review counts or star ratings, customer counts, transaction volumes, price guarantees, environmental certifications, and any HIPAA compliance or certification wording.
