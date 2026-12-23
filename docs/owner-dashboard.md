# Owner Dashboard (/owner)

Private dashboard for Dennis on phone and iPad. After sign-in it opens straight on ONE sale screen with three numbered steps ("1. What are they selling?", "2. How much does it weigh?", "3. Pay them"). Sterling silver in grams is the default; Change opens the other materials, purities and units. My Customers, Receipts, Silver Price and Sign Out sit behind one Menu button, and Help shows a three-line how-to. The live silver price is one small line. `noindex, nofollow`, not in the sitemap, the nav or `llms.txt`.

## Plain-Words Pass (Nov 29, 2026)
Dennis said the first version was confusing. This pass keeps the same screens and the same pricing, receipt and PDF code, and makes each screen say one thing:
- **Owner View band:** taller, "Owner View" in large type with "Only You See This" under it, and one button, Hide My Numbers. In the customer's view the header button reads Back To Owner View.
- **Sale:** the two buttons that both said Change now differ: Change (what they are selling) and Not Grams? (the unit). Add Another Item is a full-width button that appears only once a weight is typed.
- **Number pad:** on phones the pay card rides the bottom of the screen, but it lets go and drops under the pad whenever it would cover any key, so the 0 row is never hidden. After a key press the page glides to show the weight, the pad and the pay amount together. `tests/owner-browser.mjs` checks every key at every scroll position on four phone sizes.
- **After paying:** one main button at a time. Print Receipt is the only filled button, under the line "Now print their receipt." Once it is tapped, Next Customer becomes the filled green button. Save A PDF Copy is a text link.
- **Words:** Menu (was More), Close (was an X in a circle), Print Again and See Customer on receipts, "How Did You Pay?", "Open" on sign-in, and a plainer line under Sterling Silver. Small grey text is larger and darker.

## Design Pass (Nov 29, 2026)
Jason asked for it to look better without adding anything for Dennis to learn. Wording, flow, tap sizes and the layout rules above are unchanged; the look lives in one new file, `src/owner/polish.css`, loaded last.
- **Type:** Newsreader for headings, the item name and every big number; Manrope for everything he taps. Lining, tabular numerals.
- **Surfaces:** cards, menu rows and list rows share one hairline border, one soft shadow and a 14px corner. Spacing sits on an 8pt grid. One restrained silver accent (`--silver`).
- **Pay card:** deep navy with a silver hairline, the amount in light Newsreader, and a deeper green Pay button.
- **Number pad:** keys have a soft raised edge and press down when tapped. The stuck hover tint on touch screens is gone.
- **Owner View band:** deep blue with a silver rule under it and a small eye mark beside "Owner View".
- **After paying:** a silver ring around the check, the paid amount fades up once, and a thin silver rule sits above "Now print their receipt."
- **Icons:** the delete key, menu arrows, back arrows and the eye are drawn SVG. No emoji and no text glyphs.
- **Motion:** short press and fade transitions only; all of it is off under reduced motion (the rule in `base.css`).

## What is where
- `src/owner/index.html`, `owner.mjs`, `owner.css`: sign-in, receipts, My Customers, customer page, save-customer and thank-you flow (no home screen; the sale is the front page).
- `src/owner/sale.mjs`, `sale.css`, `base.css`, `pdf.mjs`, `pdf-fonts.mjs`, `biz.mjs`: the one-screen sale, on the same pricing engine as before. Pricing is `src/desk/pricing.mjs`, imported as a module and copied unchanged into `dist/owner/pricing.js` by `scripts/build-owner.mjs`. No Stage, no Undo, no stepper, no market panel. Owner View band and toggle, price lock at the first number typed (with a Use New Price line in Owner View), owner-only line "You make about $X", Pay A Different Amount, receipts numbered from No. 1001, Letter and 80 mm PDF unchanged.
- Market price: `/api/spot` every 10 minutes (and when the tab comes back), then `api.gold-api.com` straight from the browser if `/api/spot` fails, then the last known price or a price typed by hand.
- `src/owner/book.mjs`: the customer book. `api/owner.js`: sign-in.

## Sign-in
`/api/owner` checks the code on the server against `OWNER_ACCESS_CODE` (or `DESK_ACCESS_CODE` when that is not set), with a timing-safe compare and 8 tries per 15 minutes per IP. On success it sets `ag_owner`, an HMAC-SHA256 signed cookie (`HttpOnly; Secure; SameSite=Strict; Path=/`, 90 days). The dashboard does not load the calculator or show any screen until `GET /api/owner` returns 200. Sign Out clears the cookie. The code is never in the repo.

## Storage (this build)
Everything Dennis saves is in the browser's localStorage on the device he uses:
- `agowner:customers`: customers with their sales (receipt number, date, payment, items, total), consent to text or email and when, thank-you sends, STOP. Reserved for member sign-ups: `photo_url`, `account_status` ("guest"), `member_id`. Never stored: ID numbers, signatures, addresses, margins.
- `agcalc:history`, `agcalc:next`, `agcalc:opts`, `agcalc:view`, `agcalc:silver`, `agcalc:gold`: the calculator's receipts (with the private margin, shown only in Owner View), next receipt number and settings.
Clearing the browser or switching devices loses them. My Customers has Download A Copy (CSV). The plan is to move both to Cloudflare D1 behind `/api/owner` (schema in `/workspace/agrefining-crm/PLAN.md`).

## Thank-you messages
Texts go from Dennis's own phone: the button is an `sms:` link with the message filled in. Email opens his own mail app (`mailto:`). Nothing is sent by a server. The review link is `agrefining.com/r` (or `/resena` in Spanish), which already redirects to the Reviews page.

## Tests
`npm test` (includes `tests/owner.test.mjs`) and, after `npm run build`, `npm run test:owner` (headless phone and iPad run; `--shots <dir>` saves screenshots).

## Going live (only after Jason says go)
1. Set the secrets (Vercel project `agrefining`, Production): `OWNER_ACCESS_CODE` (the code Dennis types) and `OWNER_COOKIE_SECRET` (a long random string). Dennis or Jason types the code into the dashboard; it is never sent in chat.
2. Merge the branch to `main`. Vercel builds it and runs `/api/owner`.
3. The live site is the Cloudflare Worker, which only proxies the API paths it knows. In `/workspace/ag-cf/cloudflare/worker.mjs` add `"/api/owner": owner` (import `../api/owner.js`) to `API`, so it is proxied to Vercel like `/api/spot`. Optionally add `path.startsWith("/owner")` to the `noindex` / `no-store` header rule.
4. Rebuild and upload the Worker the usual way: `npm run build`, copy `dist` into `/workspace/ag-cf/dist`, `node cloudflare/build.mjs`, run `.cf-deploy/kv*.js` then `.cf-deploy/deploy.js` with the Cloudflare MCP `execute` tool.
5. Check `https://www.agrefining.com/owner` shows Owner Sign In, a wrong code is refused, `GET /api/owner` is 401 signed out, and `/`, `/sell`, `/desk`, `/api/spot` still return 200. Then Dennis adds it to his iPad home screen (Share, Add To Home Screen).

## Counter Sheet
`docs/owner-how-to/how-to-use.html` is the one-page "Buying Silver In 60 Seconds" sheet for Dennis. Fonts and the logo sit beside it (copy `manrope-latin-wght.woff2`, `newsreader-latin-opsz.woff2` from `dist/assets/fonts` and `ag-mark-path.svg` from `dist/assets`), and `render.mjs` prints it to a Letter PDF with Chrome. It never prints the owner code.

## Review Fixes After The Design Pass

Five fixes from the review of `4a2b750`. Wording, flow, pricing, the receipt and the PDF are unchanged.

1. **iPad portrait (820x1180):** the page no longer moves when a weight is typed. The glide that brings the pay card into view now runs only below 700px wide. The iPad paddings in `polish.css` were trimmed and the pad keys are 4.6rem tall there, so the band, header, Help, Menu, question 1, the weight, the number pad and the pay card all fit on one screen.
2. **Bolder type:** "Sterling Silver" and the other item names are 640, the weight is 580, the big pay amount is 600, "Paid $..." is 620, questions are 520, pad digits are 680 and the Owner View title is 600.
3. **Backspace key:** thicker strokes (2.6) in full navy.
4. **Owner View band:** a 5px gold rule under the band replaces the silver hairline.
5. **Phone paid screen (390x844):** a smaller check mark, tighter gaps and a slightly shorter Print Receipt button put Next Customer fully on the first screen.

`tests/owner-browser.mjs` now also checks that the iPad page stays at the top with the pay card on screen after typing, and that Next Customer ends inside the first screen on the phone and iPad runs.

## Visual Pass

Jason asked for pictures and big shapes in place of sentences. Sale math, storage, `/api/owner`, the Worker, the receipt, the PDF and `/desk` are unchanged. Every fix from the review round is kept.

**New files:** `src/owner/icons.mjs` (the line drawings) and `src/owner/visual.css` (loaded last).

**Sale screen**
- The numbered sentences are gone. Five picture tiles sit across the top: Sterling, Coins, Bars, Scrap and More. The picked tile turns navy with a gold bar under it.
- Tapping Coins opens the coin picker straight away. Each coin is a picture with its face value on it (10 cents, 25 cents, and so on) and the years under it.
- More opens every item as picture tiles. Tapping a picked item again opens its purity.
- The weight box is a scale picture, the big number and the unit. The unit is the button ("Grams" with a small arrow); "Not Grams?" is gone.
- The pay card says "Pay", the big green amount, "You Make $70" and one button, Pay Them. The amount is no longer repeated on the button.
- "Add Another Item" is "Add Item" with a plus. "Pay A Different Amount" is "Change Price".
- The silver line is a colored dot and "Silver $31.50". What the dot means (Live, Market Closed, Your Price) is in the Silver Price sheet.

**Paid screen**
- A large solid green check with a gold ring, "Paid $...", "Receipt 1001", then Print Receipt, a row with Save Customer and Save PDF, and Next Customer.
- The "Now print their receipt." line and the paper line are gone. Paper choice moved to Menu ("Paper: Regular" or "Paper: Receipt Roll").

**Sheets and other screens**
- Pay sheet: Cash, Check and Other are picture tiles; the name field is "Name" with "Optional" inside; the buttons are I Paid and Back.
- Menu rows have pictures: Customers, Receipts, Silver Price, Paper, Sign Out.
- Help is three picture rows (Pick The Item, Type The Weight, Pay, Then Print). The explanations that were removed from other screens are listed under them.
- Owner View band: "Owner View" and one button, Hide Numbers. The 5px gold rule stays.
- Sign In, Receipts, Customers, the customer page and the save and thank-you steps each have one short heading; helper sentences were removed. Error messages are short ("Wrong Code. Try Again.").
- Every control is at least 56px tall, pad keys included.

**Tests:** `tests/owner-browser.mjs` now checks the five picture tiles, that no sentence shows on the sale or paid screens, that every tap target is at least 56px on the sale, item sheet, pay sheet, paid screen and menu, and that the paid check mark is at least 100px. The iPad fit, Next Customer and pad hit-tests are unchanged, with the pad key floor raised from 44px to 56px.

**Not done:** the printed counter sheet PDF was not re-rendered; only its wording in `docs/owner-how-to/how-to-use.html` was updated.

## Fixes After The Visual Pass

- **Consent small print:** back under Yes, Text on the thank-you consent step: "One thank-you text with a review link. Reply STOP to opt out. Msg & data rates may apply." It is about 15px in ink, not grey.
- **Small phones (320x568):** the empty sale shows the whole pad on the first screen. After typing, the page glides once so the weight, the whole pad, the pay amount and Pay Them are all in view. On the paid screen Next Customer is on the first screen. Screens 600px tall and under get tighter spacing, and the silver line is hidden on the paid screen there.
- **Labels:** the Customer View button reads Back To Owner View. The band says Only You See This under Owner View. The sign-in field label is Type Your Code. The silver line reads "Silver $31.50 / oz", with ", Market Closed" when it applies.
- **Tile labels:** 15px on a 390px phone, each on one line (12px on a 320px phone).
- **Narrow phones:** Hide Numbers no longer runs off the right edge at 320px wide.

`tests/owner-browser.mjs` has a new 320x568 run that uses real finger taps, and checks for the consent text, the 15px tile labels and the Back To Owner View label.

## Second Visual Pass

Jason asked for a bolder, more visual `/owner` with even fewer words. Sale math, storage, `/api/owner`, the receipt, the PDF and `/desk` are unchanged.

**New files:** `src/owner/art.mjs` (filled illustrations with silver, gold, navy and green shading) and `src/owner/art.css` (loaded last). The shading gradients are defined once at the top of `index.html`.

- **Item tiles:** filled, shaded pictures in place of line icons, and bigger (about 58px on a phone, 96px on iPad). Scrap is a snapped spoon, a ring and loose chain links. Industrial is a gear behind a heap of silver shot. Solder is a spool of wire with a loose end. Each keeps a one- or two-word label.
- **Picked item:** the weight box now starts with a large picture of the picked item on a navy tile, with its name ("Sterling Silver") above the number. On phones 700px tall and under the name is hidden to save room; the picture stays.
- **Steps:** three small picture dots (item, weight, pay) beside the silver line fill gold as he goes. No words.
- **Pay card:** a navy card with a gold edge, a green bills picture beside "Pay", and the big green amount.
- **Paid screen:** a large green check with a gold ring and a gold burst, "Paid" and the amount, then picture buttons with one word each: Print, then Save, PDF and Next.
- **Help:** four numbered pictures (Pick, Weigh, Pay, Print) and six small picture cards with short captions. No bullet list.
- **Other:** Cash, Check and Other are filled pictures. Coin tiles are silver coins with a gold ring and the face value. Receipts and Customers headings carry a picture; Add and Download carry icons.

**Fixes**
- **Over-scroll on small phones:** typing fast could stack several glides and push the weight off the top. The page now waits for a half-second pause in typing, then glides once to a fixed place, so the keys hold still while he types and the weight, the pad and Pay Them end up in view.
- **Empty pay bar:** on a 320x568 phone the empty "$0.00" bar was cut off by the bottom of the screen. It now stays out of sight there until there is something to pay.
- A 3px sideways overflow on the 390px sale screen is gone.

**Tests:** `tests/owner-browser.mjs` checks the filled tile pictures and their size, the picked-item picture and name, the step dots at each stage, the cash picture on the pay card, the one-word paid buttons, the picture Help, that nothing runs off the side of the sale screen, and, on 320x568 with three fast taps, that the weight, the whole pad and Pay Them are in view and the empty pay bar is not cut off.

## One Job Per Screen

Jason's note on `9483dd4` was that one screen held too much. The sale is now four screens, each with one job and room around it. Sale math, storage, `/api/owner`, the receipt, the PDF and `/desk` are unchanged. New file: `src/owner/flow.css` (loaded last).

1. **Pick:** a short heading and five big picture tiles (Sterling, Coins, Bars, Scrap in a two-by-two grid, More as a wide tile under them). Tapping a tile moves on by itself. Coins ask which coin first; More shows every item. The silver price shows on this screen only.
2. **Weigh:** the picked item's picture and name, the big number with the unit button, the number pad, and one Next button. Tapping the picture opens purity or the coin picker.
3. **Pay:** what is on the sale, the bills card with the big amount, "You Make $..." (owner only) and Pay Them. Add Item and Change Price are two quiet buttons underneath. Add Item keeps what is weighed and goes back to Pick for the next thing.
4. **Paid:** the check and amount, then Print (the main button), Next Customer, and a row with Save Customer and PDF.

**Moving around:** on Weigh and Pay a big Back button takes the logo's place in the header. The three dots are a small centered row: gold once a step is behind him, a navy ring on the one he is on. Screens fade and slide in over about a third of a second (off under reduced motion).

**What went away:** the pay card no longer rides the bottom of the weigh screen, so the pay amount does not update while he types; he sees it on the Pay screen. With nothing sticky over the pad, the glide after typing and the code that moved the pay card out of the way were removed. The page does not move while he types.

**Customer View:** unchanged in what it hides (the band, "You Make", Change Price, Help and Menu). The step Back button shows as an arrow only there, beside Back To Owner View.

**Fit:** on 390x844 and iPad 820x1180 no sale screen needs scrolling. On 390x664, 375x548 and 320x568 the Pick and Weigh screens fit; the Pay screen runs a little past the bottom (the two quiet buttons), and Pay Them stays in view.

**Tests:** `tests/owner-browser.mjs` was rewritten for the four screens. It checks that only one screen shows at a time, what is and is not on each, Back and forward, Add Item, the dots, Customer View, that no screen scrolls on the phone and iPad runs, and on four phone sizes that nothing covers a pad key, three fast taps land, the page does not move, and Pay Them, Print and Next Customer are in view.

## Market Status Block

Jason's note: "market closed needs to be a lot more obvious, the text is too much." Branch `owner-market`.

- The small text line on the Pick screen ("Silver $43.23 / oz, Market Closed") is replaced by a market block beside the step dots: a picture, one or two bold words, and the price as just "$43.23 / oz".
- **Closed:** a filled gold block with a navy moon and "Market Closed". **Open:** a calm cream block with a green check mark and "Market Open".
- The other states use the same block: "Last Price" (the feed could not be reached, also gold), "Your Price" (he typed one), "Set Price" and "Checking".
- Tapping the block still opens the Silver Price sheet. It is at least 64px tall.
- **Pay screen:** when the market is closed, the owner sees a gold moon and "Market Closed" on the same row as "You Make". It is owner only, so Customer View does not show it, and it adds no height.
- Sale math, storage, the `/api` routes, the Worker and `/desk` are unchanged.

`tests/owner-browser.mjs` forces the market closed and open, so the checks do not depend on the day of the week. It checks the words, the price text, the gold fill, the block's size and weight, that the block and the dots sit side by side on four phone sizes, the owner-only note on Pay, and that every screen still fits.

## Easy Pass

Branch `owner-easy`, from `owner-market`. The aim: Dennis, one hand, phone or iPad, understands each screen in a second. Sale math, storage, the owner code and auth, the `/api` routes, the Worker and `/desk` are unchanged. New file: `src/owner/easy.css` (loaded last).

- **Paying is one tap.** The pay sheet used to ask how he paid, offer a name field, and then need "I Paid". Now it is three big rows: Paid Cash (green, on top), Paid Check and Paid Other. Tapping one records how he paid and finishes the sale. The name field is behind a quiet Add Name button.
- **Weigh and Pay have a clear header.** Back and the three progress dots share the header there; Help and Menu show on Pick and Paid only. This removed a whole row, which is what lets the small phone fit.
- **Pick shows only what matters.** The market block has the row to itself and is bigger; the dots do not show on the first screen.
- **Saving a customer asks for less.** Phone, first name and last name only. The email field is gone from this step (it is still in Edit), so the consent step has one thing to say yes to. The language switch shows once, not twice. The consent line is unchanged: "One thank-you text with a review link. Reply STOP to opt out. Msg & data rates may apply."
- **Bigger targets and type.** Every control is at least 64px tall (was 56px), pad keys included. No text is under 18px. The typed weight is larger, and a long number steps down a size so it is never cut off.
- **Fit.** No sale screen clips or scrolls at 320x568, 390x664, 390x844 or iPad 820x1180. On 320x568 the Weigh screen shows the whole pad and Next, and the Pay screen shows Add Item and Change Price in full. On phones 700px tall and under, the Pick heading and the large item picture on Weigh are hidden to make room (a small picture sits beside the number, except on 320px-wide phones).
- **Market block:** unchanged in look and wording, a little larger.

`tests/owner-browser.mjs` now checks 64px targets and an 18px text floor on every sale screen, the pay sheet, Help, Menu and the consent step; the one-tap pay; the three-field save form; that the typed number is never cut off; and that nothing clips at the sizes above (375x548 is allowed 40px).

## Centering And The First-Use Guide

Branch `owner-guide`, from `owner-easy`. Sale math, storage, the owner code and auth, the `/api` routes, the Worker and `/desk` are unchanged. New files: `src/owner/guide.css`, `src/owner/guide.mjs` and `tests/owner-center.mjs`.

### Centering

Measured from the ink of the glyphs (not the CSS line box) at 320x568, 390x844 and iPad 820x1180.

- **Weight number:** was left-aligned and sat about 0.13em above the middle of its box, because Newsreader's figures sit high in their line. It is now centered in its area, left to right and top to bottom.
- **Pad digits:** were mathematically centered but looked high, as Jason said: Manrope's figures are cap-height tall with nothing under the baseline, and each key has a 2px lip under it. They now sit 2 to 3px below the true middle, which reads as centered.
- **Unit, Next, Pay Them:** the word (and its arrow, where there is one) is centered as a pair, and set the same touch low.
- **Pay amount and the You Make row:** centered in the card. The negative tracking on the big figures used to pull them 1 to 2px to one side; that is corrected.
- **Picked item:** the picture and name are centered together.
- **Fluid sizes:** the weight, pad digits, Next, Pay Them and the pay amount use `clamp()`. The weight and the pay amount also scale by their number of characters (a `--n` variable set in `sale.mjs`), so "88888.888" and "$123,456.78" stay on one line and inside their boxes at every size. Before, large pay amounts wrapped onto two lines.

`/sell` was checked and not changed. It is a question flow with no number pad, and its button labels are centered.

### The guide

- A soft gold ring with a slow pulse sits around the one thing to tap, with a small hint of one to four words: Tap Your Item, Tap The Coin, Type The Weight, Tap Next, Tap Pay Them, Tap How You Paid, Tap Print, Tap Next Customer.
- It moves along as he goes. The hint sits beside the ring on empty background only (see Guide Placement Fix below).
- It never takes a tap: the ring and hint ignore pointer events, so a tap always lands on the real control.
- It shows by itself for the first three finished sales on a device (kept in `localStorage` under `agowner:guide`), then rests. Menu has a new row, Show Me How, which brings it back for one more sale.
- It hides in Customer View, over Help and Menu, and over the save-customer steps.
- With reduced motion it holds still: no pulse, no sliding.

### Tests

- `node tests/owner-center.mjs` (new): ink-based centering of every pad digit, the weight at four lengths, the unit, Next, the pay amount at three lengths, the You Make row and Pay Them, at the three sizes, plus the `/sell` button labels.
- `tests/owner-browser.mjs`: the guide's words and ring position at each step, that taps pass through, that it hides where it should, that it rests after three sales and returns from Show Me How, and that it holds still under reduced motion.

## Guide Placement Fix

Branch `owner-guide`. Jason's review: centering passed, but the hints covered content on tighter screens (the market block, the 0 key, Add Item and Change Price, Next Customer), and the ring's glow ran off the bottom at 320. Only `src/owner/guide.mjs`, `src/owner/guide.css` and the tests changed.

- **The hint only sits on empty background.** Before it is placed, `guide.mjs` collects the box of every control, picture, run of text, the market block, the You Make row and the Owner View band that is showing on top. The hint goes in the nearest place that touches none of them, with 6px of clear space around it. It tries below the ring, then above, then either side.
- **It stays next to its ring.** The hint is only shown within 24px of the ring. An earlier try let it travel further, and it landed under other buttons, where the words read as belonging to them.
- **No free place, no words.** When there is nowhere clear beside the ring, the words are dropped and the soft ring shows alone. The button's own label already says what it does.
- **The ring stays on the screen.** Near an edge the ring pulls in, and the reach of its glow (`--g`) is set from the room that is left, so the gold line and all of its glow are inside the screen at every step.

Where the words show today:

| Step | 320x568 | 390x844 | 820x1180 |
|---|---|---|---|
| Pick (market open or closed) | Ring only | Words | Words |
| Item list and coin picker | Ring only | Words | Words |
| Weigh, nothing typed | Ring only | Ring only | Ring only |
| Weigh, weight typed | Ring only | Ring only | Words |
| Pay | Ring only | Ring only | Ring only |
| How you paid | Ring only | Ring only | Ring only |
| Paid, and paid after printing | Ring only | Ring only | Ring only |

Test: `node tests/owner-center.mjs` now walks every guide step at the three sizes (pick with the market open and closed, item list, coin picker, weigh empty and typed, pay with the market closed and open, how you paid, paid, paid after printing). At each one it intersects the hint's box with the box of everything on the screen and fails on any overlap, fails if the hint is off the screen, over the Owner View band or more than 30px from its ring, and fails if the ring's glow reaches past the screen or is lost. It prints one line per step. `--shots <dir>` saves a picture of each.

## Calm Pass

Branch `owner-calm`, from `main`. Sale math, storage keys, the owner code and auth, the `/api` routes, the Worker, the receipt and PDF output, the consent line and `/desk` are unchanged. New files: `src/owner/calm.css`, `src/owner/sound.mjs`, `src/owner/sounds/` (three WAV files and their licence note).

### Pick Item

- **No logo.** The logo is gone from every owner screen, the sign-in card included. The header on Pick is just Help and Menu. The printed receipt keeps its mark, since that is the customer's copy.
- **Market status is one line.** A small moon and "Market Closed" in deep gold, then the price; a small green check and "Market Open" when open. No fill, border or shadow. It is still a full-height tap target and still opens Silver Price.
- **More air.** Wider gaps between the item tiles and around the heading. Tiles stay as large as the screen allows, and no sale screen clips at 320x568, 390x844 or 820x1180.
- The guide and the centered digits are untouched. The guide overlap test still passes at all three sizes.

### Tap sounds

- A soft click on buttons, a lighter tick on the number pad, and a gentle chime when a customer is paid and when a receipt prints.
- Three short recorded files (1 KB, 5 KB and 28 KB), loaded when the dashboard opens and played through Web Audio at a low level. The pad ticks the moment a finger lands; other buttons sound on the tap, so scrolling a list is silent.
- Menu has a new row, **Sound: On / Sound: Off**. The choice is kept on the device (`localStorage`, key `agowner:sound`).
- The files are from Kenney's Interface Sounds pack, which is CC0 (public domain); see `src/owner/sounds/LICENSE.txt`. The repo had no sound files before.
- A sound can never block a tap: every call is wrapped and a failure is silent. Phones on silent stay silent.

### Customer book

- **Front:** three big numbers (Customers, Sales, Paid Out), the search box, then one row per customer with the name, the last visit and the total. The initials circle, phone number and item line are off the row.
- **One tap down:** the customer page shows three numbers (Visits, Paid Out, Last Visit) and then every sale as its own card: the date, each item with its weight and purity, the payout for each item and for the sale, how it was paid, and a button that opens that receipt. Under the sales is a Notes box that saves as he types.
- **Data:** nothing was removed. Each customer now also carries a `note`, and the download (CSV) has two more columns at the end, Weights and Notes. Still never stored: ID numbers, signatures, addresses or private margin numbers.

### Tests

- `tests/owner-browser.mjs`: the market line (one line, no fill, 64px tap height, 18px text), no logo, the Sound row and that the three sounds load and play at the right moments, the front of the book, and the full customer page (items, weights, payouts, payment, receipt opens, note saved), with the 64px and 18px checks on both book screens.
- `tests/owner-center.mjs`: unchanged, still passes (centering and the guide overlap test).

## My Margins

Branch `owner-margin`, from `main` (`da33b6a`). **Not merged and not deployed.** New files: `src/owner/margins.mjs`, `src/owner/margin.css`, `tests/owner-margin.test.mjs`. Screenshots: `docs/owner-margin-shots/` (one sheet each for 320x568, 390x844 and 820x1180).

### Why

Jason saw "You Make" sitting near the same number and asked whether profit was fixed. It is not: there is no flat amount, cap or stale weight in the calculator, and the dollars already grow with the lot. What was fixed is the **share**, one pair of percents per item, with no way to see or change it on `/owner`. Every earlier screenshot also used the same 500 gram sterling sale. This pass makes the share visible and editable, and adds Today and This Week.

### What did not change

- The math. It is still the Buy Desk engine, `src/desk/pricing.mjs`, imported unchanged. `margins.mjs` only chooses which two percents to hand `priceItem` for a line.
- `/desk`, its screen and its own saved settings. The owner settings live under a separate key, `agcalc:margins`, and never read or write the Buy Desk's.
- The receipt, the PDF and Customer View: none of them show what he makes, the share, the minimum warning, Today, This Week or My Margins.
- The customer book: still no margin on a customer and none in the CSV. Today and This Week are summed from the saved receipts (`agcalc:history`) each time.
- Receipts already paid keep the numbers they were saved with.
- Stage mode and the unit-price formula from the older calculator are not back. This does not close AR-4.

### The starting numbers are placeholders

The defaults are the engine's catalog rates. They are **not** Dennis's confirmed rates. The screen says so: "Starting Numbers Only. Jason Still Has To Confirm The Real Ones With You." Jason still has to confirm the real ones with Dennis.

| Item | Pay Them | I Get Back | He Keeps |
|---|---|---|---|
| Sterling Silver | 80% | 95% | 15% |
| Silver Coins | 90% | 98% | 8% |
| Bars And Rounds | 92% | 99% | 7% |
| Scrap And Jewelry | 75% | 93% | 18% |
| Industrial Silver | 80% | 95% | 15% |
| Silver Solder | 70% | 90% | 20% |
| Laboratory Silver | 65% | 88% | 23% |
| Dental Scrap | 60% | 85% | 25% |
| Watch Batteries | 55% | 85% | 30% |
| X-Ray Film | 50% | 80% | 30% |

Silver plate stays excluded on `/owner`.

### What he sees now

- **Menu, My Margins.** One screen. A one-line explanation, then one row per item with Pay Them, I Get Back and a live example ("500 Grams: Pay $374.72, You Make $70") at the current silver price. Tapping a row opens two big plus and minus steppers (1% a tap); the example changes at once and the change is saved as he taps. The sale in hand reprices.
- **Minimum I Make.** Off by default, amount $0 until he sets one ($5 a tap). When a sale would make less, the pay card says "This Sale Makes Less Than Your Minimum" in amber. It is a warning only: the payout does not change and he can still pay, or use Change Price.
- **Larger Lots.** Off by default and visually secondary. When on, each item has a second set of numbers for lots over a cutoff, in that item's usual unit (coins are counted). The second set follows the main numbers until he types one, so turning it on changes nothing by itself. **A lot of exactly the cutoff is "Up To"; "Over" means more than the cutoff.** Placeholder cutoffs: 500 grams, 100 pennyweight, 25 troy ounces, 10 pounds, 100 coins.
- **Back To Starting Numbers**, with a confirm (Yes, Start Over / Keep Mine).
- **Pay card, Owner View:** "You Make $703 · 15%". The dollars, and the share of the silver's value he keeps.
- **Pick screen, Owner View:** one slim line under the market line, "Today You Made $X · This Week $Y". Shop time (America/Chicago), week starts Monday. Hidden until there is a sale this week. On a narrow phone it sets as two short lines.
- **Customer book and Receipts:** the same line, under the three numbers and at the top of Receipts. Four numbers crowded a phone, so it is a line.

### Tests

- `tests/owner-margin.test.mjs` (13 tests, part of `npm test`): starting numbers price exactly as the engine does; 500 g at $31.50 pays $374.72 and makes $70; 5,000 g makes ten times 500 g within a cent; changing a percent changes the result and reset restores it; Larger Lots off, on, the boundary and unit conversion; the minimum; cleaning of stored settings; Today and This Week across midnight and week edges; no margin in the book or CSV; no margin in the receipt or PDF; house rules.
- `tests/owner-browser.mjs` has a My Margins run at 320x568, 390x844 and 820x1180: small lot against large lot, Customer View hiding everything, the Today line and the guide, the My Margins screen, a percent change carried into the next sale, the minimum warning, Larger Lots, reset, the book and Receipts. `--margin-only` runs just these.

### Quiet pass on the profit display

Jason asked that profit read as part of the same calm flow and not as an add-on. Same branch, look only; no numbers or behavior changed.

- **Pay card:** one gold line under the amount. A small "You Make", the dollars large in Newsreader, the share small beside it, with space above and below. Market Closed sits under it in a quieter grey so the gold line is the only accent.
- **Today and This Week:** a light line with the two figures in Newsreader and a small gold dot between them. No boxes.
- **My Margins:** one item to a row with two plain numbers (Pay Them, I Get Back) in large Newsreader, a hairline, then the example in quiet text. More room between rows. The steppers in the editor are larger.

## Home, My Money And Wide Screens

Same branch (`owner-margin`, draft PR #26). **Not merged and not deployed.** Jason said the dashboard still felt complex. New file: `src/owner/home.css`. Sale math, storage keys, auth, the `/api` routes, the receipt, the PDF, the consent line and `/desk` are unchanged.

### Home

- After the code, Dennis lands on **Home**: "Hi Dennis" and exactly three big choices, **Start A Sale**, **Customers** and **My Money**. Help and Menu stay small in the corner.
- **Start A Sale** opens the same step-by-step sale as before (Pick, Weigh, Pay, how he paid, Print). The Pick and Paid screens have a **Home** button where the logo used to be; Weigh and Pay keep Back.
- **My Money** holds two figures, Today You Made and This Week, and two rows, My Margins and Receipts. My Margins goes back to My Money.
- The Today line is **off the Pick screen**. It now sits under the greeting on Home (once there is a sale that week) and on My Money, so the sale steps carry nothing extra.
- Menu is now Home, Receipts, Silver Price, Paper, Sound, Show Me How, Sign Out. Customers and My Margins left the menu because Home and My Money hold them.
- The guide starts on Home with "Tap Start A Sale" and carries on through the sale as before. Show Me How starts the lesson from Home.
- In Customer View, Home, My Money and My Margins do not open; the screen stays on the sale.
- Routes: `#/` Home, `#/sale`, `#/customers`, `#/customer/<id>`, `#/money`, `#/margins`, `#/receipts`.

### Wide screens (1024px and up, and again at 1440px)

Designed layouts, not the phone column stretched. Phones (320, 390) and the iPad (820) keep the layouts they had.

- **Home:** three large cards side by side with generous margins.
- **The sale:** two columns. The step is on the left (item tiles, the number pad, or the pay card). On the right, "This Sale" follows along as he types: the item and weight, Pay, and You Make with the share, plus the silver price. On the Pay step the amount is said once, on the card, so the right side keeps to the items. You Make is hidden there in Customer View too. The paid screen stands alone, centered.
- **Customers:** the list on the left, the customer he tapped on the right, on one screen. The open customer is outlined in the list.
- **My Margins:** a grid, two across at 1024 and three across at 1440.
- **My Money and Receipts:** a wider, calmer column.
- A short laptop (1024x768) still shows each sale step whole: the tiles, pad and pay card size to the height of the screen.

### Tests

- `tests/owner-browser.mjs`: Home (greeting, exactly three choices, fits, guide), the way back Home, and a new wide-screen run at **1024x768 and 1440x900** covering Home in a row, the two-column sale with the live summary, Customers side by side, My Money and the My Margins grid, with the 64px tap and 18px text checks and no scrolling on the sale steps. `--desk-only` runs just these.
- `tests/owner-center.mjs`: the guide overlap test now includes Home at 320, 390 and 820.

## My Numbers: The Walkthrough

Same branch (`owner-margin`, draft PR #26). **Not merged and not deployed.** Dennis has trouble reading, so the My Margins settings screen is gone. In its place is a short walkthrough he taps through once, and a picture summary on My Money. New files: `src/owner/setup.mjs`, `src/owner/setup.css`.

### How it goes

One question to a page, a big picture, a few words, big taps. The dashboard header is hidden so nothing else is on the screen. Back goes one page back; Close leaves.

1. **Your Numbers** (Start).
2. A picture of sterling: **"When You Buy This, You Pay About…"** with 70%, 75%, 80%, 85% and Other. His current number is outlined in gold.
3. **"The Refiner Pays You About…"** with 90%, 93%, 95%, 98% and Other.
4. A check page in dollars: **"On 500 Grams"**, You Pay $351.30, You Make $94. Looks Right, or Change.
5. **"Set Other Items Too?"** Yes opens "Which One?", a grid of item pictures. He taps only what he buys; each item is the same two questions and the check page, and gets a tick when done. Not Now skips it and the other items keep their starting numbers.
6. **"Warn You On Small Sales?"** Yes asks "Warn When You Make Under…" ($10, $20, $50, Other).
7. **"Pay More On Big Lots?"** Yes asks "A Big Lot Is Over…" (500, 1,000 or 2,000 Grams, Other) and "On Big Lots, You Pay About…", then shows the dollars on a big lot.
8. **All Set**, then See My Money.

"Other" opens one big number with plus and minus (1% a tap, $5 for the warning). The choices for each item sit around that item's starting number, so sterling offers 70 to 85 and coins offer 80 to 95.

### Exact, and in his favor

- The math is unchanged: his two answers are handed to the Buy Desk engine (`src/desk/pricing.mjs`) for each line, and every dollar on the check pages and in the sale comes from it.
- **An answer that would lose money is stopped on the spot.** If what he pays is the same as, or more than, what the refiner pays him, the page says "This Loses Money" and offers only Pick Again. Big-lot choices that would lose money are not offered at all.
- **Nothing is saved until All Set.** Closing partway leaves his numbers as they were.
- Items he does not answer keep the starting numbers. The small-sale warning and the big-lot numbers are off unless he says yes. A lot of exactly the cutoff is not a big lot.
- The small-sale warning never changes what he pays. Payouts still round to the cent as the engine always has; no rounding rule was added.
- **Big lots are asked for sterling only.** Nobody has said how he treats big lots of other items, so none was invented.
- The starting numbers are still the engine's catalog rates and are still placeholders. Until he finishes the walkthrough, My Money says "Starting Numbers Only. Jason Still Has To Confirm The Real Ones With You."

### My Money afterwards

Today You Made and This Week, then **My Numbers**: one card per item with its picture, "You Pay 80%" as the big number and the dollars he makes on a sample lot. A gold-edged card appears for the Small Sale Warning and for Big Lots when they are on. One button, **Change My Answers**, runs the walkthrough again; its first page also offers Use Starting Numbers. Receipts is below.

`#/margins` now opens My Money. The old rows, steppers, switches and reset sheet are removed. Words like recovery, melt, spread and margin do not appear on any owner screen.

### Sizes

Phones and the iPad stack the picture over the question. At 1024px and up the picture is on the left and the question and answers on the right, and the summary is a grid (two across, three at 1440). Every page of the walkthrough fits the screen at 320x568, 390x844, 820x1180, 1024x768 and 1440x900 except "Which One?" on phones, where the list scrolls and Done stays at the bottom.

### Tests

- `tests/owner-margin.test.mjs`: the choice sets, the losing-answer rule, the remembered setup flag, and that no jargon is on screen.
- `tests/owner-browser.mjs`: the whole walkthrough at 320, 390 and 820 (every page checked for one question, a picture, few words, fit, 64px taps, 18px text, no jargon), an Other answer, a losing answer stopped, nothing saved until the end, the summary before and after, the sale using his answers, leaving partway, and Use Starting Numbers. The wide-screen run covers the two-column walkthrough and the summary grid at 1024 and 1440.

### Polish after review

- **Two items on a phone:** the Pay screen tightens (smaller pictures and gaps) when the sale has more than one item, so it fits 390x844 without scrolling. The test now checks it with the market open and with Market Closed showing, so the result does not depend on the day it runs.
- **My Money:** Set My Numbers / Change My Answers sits at the top of My Numbers, right under the two figures, in view without scrolling on phones and wide screens. On wide screens the item cards are a compact grid of pictures, five across.
- **Today and This Week** are on Home and My Money only. The line is gone from Customers and from Receipts (each receipt still shows what it made).
- **Home on wide screens:** the three cards always sit level. The hover effect is a deeper shadow only; it used to lift the card under the pointer by 3px.

## Header Room And A Guide That Retires

Branch `owner-polish-2`, from `main` after PR #26. **Not merged and not deployed.** Only `src/owner/home.css`, `src/owner/guide.mjs`, `src/owner/guide.css` and the tests changed. Sale math, storage of sales and customers, auth, the `/api` routes, the consent line and `/desk` are untouched.

### The sale header

The Owner View band ends in a 5px gold rule that overlaps the top of the header, and Home, Help and Menu (or Back and the step dots) used to start right at it. The button row now stands clear: 13px under the rule on phones, 10px on short phones, more on the iPad and desktop. On a 320px phone the band's own side margins give a little so "Only You See This" and Hide Numbers are not pressed together. "Owner View" stays Title Case at 18px or more, with no logo, pills or badges. Every sale step still fits 320x568, 390x844, 820x1180, 1024x768 and 1440x900 without scrolling.

### The guide

The only glow or pulse on `/owner` is the guide ring (the other animations are one-shot: the paid check, screens sliding in, sheets rising). It now follows one rule, **guide once, then get out of the way**:

- **Each hint retires when he first uses what it points at.** There are ten: Start A Sale on Home, the item tiles, the full item list, the coin picker, the number pad, Next, Pay Them, how he paid, Print and Next Customer. A tap inside the ringed control retires that hint (so does typing a number on a keyboard for the pad). It is saved on the device (`localStorage`, key `agowner:guide`, as `used`) and never shows again, including after a reload.
- **A hint he never acts on also retires**, after three showings (counted once per sale). Nothing asks forever.
- **The ring never loops.** It pulses three times when a hint comes up, then holds still.
- **Reduced motion gets no glow:** no pulse and no halo, only a plain 3px gold line where to tap.
- **Show Me How** in the Menu still brings the whole lesson back for one sale, whatever has been retired.
- A device from before this change only kept a count of finished sales. If it finished at least one, every sale hint counts as used; the Home hint, which is newer, shows once.

Before this, the whole guide ran for the first three sales and its ring pulsed without end while it was up.

### Tests

- `tests/owner-browser.mjs`: a header run at 320x568, 375x667, 390x844, 430x932, 820x1180 and 1440x900 measuring the air between the band and the buttons on Pick, Weigh and Pay (`--header-only` runs just these). The guide checks now cover: each hint retired once used, still retired after a reload, an unused hint still waiting, retirement after three showings, the finite pulse, the older-device case, Show Me How, and no glow under reduced motion.
- `tests/owner-center.mjs`: unchanged and passing (the hint overlap test at every step).

## Thank-You Text On The Paid Screen

Branch `owner-review-in-sale`. Not merged and not deployed.

Before this, the thank-you text lived only in My Customers, so a finished sale never offered it. Now every finished sale offers it once, on the Paid screen, between Print and Next Customer.

### What Dennis Sees

- **Paid screen order:** Print, Text Thank You, Next Customer. One filled button at a time: Print first, Text Thank You after printing, Next Customer once the text is sent, or when there is nothing to offer.
- **Skipping costs nothing.** Next Customer is always there and always one tap. Skipping saves nothing and sends nothing.
- **A walk-in:** tap Text Thank You. A small sheet, "Text Them A Thank You", has one field (Their Phone), one checkbox (Yes, Text, with the consent line under it) and Send Text. English and Espanol sit under Send Text for the times he needs them. Send Text stays off until there is a full phone number and the box is ticked. The box is never ticked for him.
- **Someone who has been in before:** typing their phone shows "Welcome Back" with their name, and the yes already on file is ticked. One more tap sends it.
- **A receipt already tied to a saved customer with a yes and a phone:** the Text Thank You button is the text itself. One tap, no sheet, no typing.
- **After the tap:** his own Messages app opens with the thank-you and the review link filled in. The Paid screen shows "Thank You Sent", the Save Customer tile reads Saved, and Next Customer is the filled button.
- **Never offered:** to anyone who replied STOP (by phone or by receipt), twice for the same receipt, or in Customer View.

### What Happens Behind The Tap

Sending does the Save Customer trip for him:

1. Saves or updates the customer in the book by phone (`book.save`), with the yes dated and versioned.
2. Attaches the sale and ties the receipt to the customer (`linkReceipt`).
3. Records the thank-you against that receipt (`markThanked`, channel `sms-own-phone`).

The name comes from Add Name on the sale when he used it. With no name the message says "friend" and the customer shows by phone number until he edits it.

### Rules Kept

- Texts go only from Dennis's own phone through the `sms:` link. No server text, no paid service, no new account.
- The consent line is word for word: "One thank-you text with a review link. Reply STOP to opt out. Msg & data rates may apply."
- No review gating, incentive or filtering. Every customer gets the same message and the same link: `agrefining.com/r` in English, `agrefining.com/resena` in Spanish.
- "Thank You Sent" means his Messages app was opened with the text ready. The dashboard cannot see whether he pressed send there.

### The Review Link, Checked Nov 30, 2026

`/r` goes to `/reviews`, whose button goes to `https://search.google.com/local/writereview?placeid=ChIJMRKZYGKXQIYRloXurhXnxbc` (`defaultGoogleReviewUrl` in `scripts/build.mjs`). That place ID opens the Google Maps listing for AG Refining, 9125 Airport Blvd Suite B-1, Houston, TX 77061, (281) 898-2719, with the right hours and website. It is correct and was not changed.

One thing to flag, not changed here: the listing's category reads "Gold dealer" on Google Maps. The site makes no gold claims until Dennis confirms in writing, so the category is worth a look in the Business Profile.

### Guide

One new hint, "Tap Text Thank You", on the same rule as the rest (`agowner:guide`): three pulses, retires for good the first time he taps the button, and retires by itself after three showings he ignores. While it is still wanted it shows after printing; once retired, the guide goes straight to Next Customer. A device that used the dashboard before this change still sees the new hint.

### Layout

- Phone and iPad: the new button sits in the column between Print and Next Customer. Everything on the Paid screen is on the first screen at 320x568, 390x844 and 820x1180.
- A short phone and a wide screen (1024px and up): the green check sits beside the amount, so the three buttons and the Save and PDF row fit without scrolling.
- Also fixed on short phones: the word "Paid" is 18px and Next Customer is 64px tall.

### Files

`src/owner/owner.mjs` (the step and its sheet), `src/owner/book.mjs` (`thankState`), `src/owner/sale.mjs` (one event after the Paid screen paints), `src/owner/guide.mjs`, `src/owner/index.html`, new `src/owner/thanks.css`. Sale math, storage keys, auth, the `/api` routes, the receipt, the PDF and `/desk` are untouched.

### Tests And Shots

- `tests/owner.test.mjs`: `thankState` (ask, ready, sent, off), the English and Spanish links, one record per receipt, and the guide and markup order.
- `tests/owner-browser.mjs`: a thank-you run at 320x568, 390x844, 820x1180 and 1440x900 (`--thank-only` runs just these): skip with no penalty, the fill order, the sheet, the consent line, both languages, the saved customer, the tied receipt, the record, a returning customer, the one-tap case, STOP, and Customer View.
- `tests/owner-center.mjs`: the hint overlap test covers the new hint.
- Shots in `docs/owner-review-shots/`: phone, iPad and desktop, each as paid before the tap, the sheet, and paid after.

## Thank-You Sheet: Simpler, Self-Formatting, With Sound

Branch `owner-thanks-simple`. Not merged and not deployed. Jason asked for it to be extremely simple, with a sound, and for the phone number to format by itself.

- **The sheet is three things:** Their Phone, the Yes, Text box with the consent line, and Send Text. The English and Espanol row is gone. A saved customer's language still picks the link (`/r` or `/resena`); a new customer gets English. Language can still be set from the customer's page.
- **The phone sets itself as he types.** He types digits only and sees (713) 555-0144. A leading 1 is dropped, digits past ten are ignored, and Backspace always removes a digit. The same applies to the phone field in Save Customer, Add Customer and Edit Customer (`typePhone` in `src/owner/book.mjs`).
- **Sound.** A soft tick for each digit typed, and the gentle chime (the one Paid and Print use) when the thank-you goes out, from the sheet or from the one-tap button. No new sound files. Menu, Sound still turns it all off.
- The consent line, the `sms:` link from his own phone, no gating, STOP handling, once per receipt, and Next Customer in one tap are unchanged.
- Tests: `typePhone` in `tests/owner.test.mjs`; the thank-you run in `tests/owner-browser.mjs` types raw digits, checks the format, the ticks, the chime and that the sheet holds only three controls. Shots in `docs/owner-review-shots/` were retaken.

## Nov 30 Review: The Rebuilt Sale

Branch `nov30-review`. Not merged and not deployed. Built from the Nov 30, 2026 review call with Dennis and Jason. This replaces the layered screens of the earlier passes with one clean build: one stylesheet (`app.css`), creme and navy with gold, Manrope and Newsreader, Title Case, no logo, no pills or badges, every control 64px or taller and every word 18px or larger. Made for the 11-inch iPad first, then the iPhone and a desktop browser.

### What Dennis Sees

- **Home:** Start A Sale and Customers. Nothing else. My Money, the margins walkthrough and the guide hints are gone. When tickets are waiting on the lab, one line on Home says how many.
- **Price bar on every screen:** gold, silver, platinum and palladium in dollars per troy ounce (never per gram), green when up on the day, red when down. Menu, Set Today's Prices takes his own price per metal; "Your Price" shows on the bar and on the pay screen until he taps Use Live Prices.
- **1. Customer:** "Who Is Selling?" New Customer opens Name, Business Name, Phone and Email. English only. The phone formats itself as (713) 555-0144. A phone already in the book offers that customer. Or pick from the list (search by name, business or phone). Tickets waiting on the lab are listed here too.
- **2. Items:** each item is, in this order, Purity Type (Gold, Silver, Platinum, Palladium or Coins tabs, then the karat or fineness), Description, To Be Determined (purity waits on the lab assay), and Weight (grams, pennyweight, troy ounces or pounds). Coin presets fill in the weight from a count (four 90% quarters = 25 grams), and the weight stays editable. Owner View shows the market value as he types.
- **3. Pay:** the percentage lives on the last screen before paying. Market value = live $/oz x weight x purity. 70% to start (then whatever he used last), tap 25, 40, 50, 60, 65, 70, 75, 80, 85 or 90, step by one, or type any percentage. Owner View shows market value, percentage and Your Margin; Hide Numbers turns the iPad into Customer View (only the items and We Pay). One button: Pay Now, then Cash, Check, Wire or Other.
- **Paid:** a big check, the amount and the receipt number, a signature pad ("Customer Signs Here"), Print Receipt, Email Receipt, Save PDF, then Next Customer. One filled button at a time.
- **Pay later (To Be Determined):** any item marked To Be Determined turns the button into Save For Lab Assay. The ticket keeps the customer, items, descriptions and weights, without paying. Print Ticket gives the customer an Assay Intake Ticket with a signature line ("Not paid yet"). When the result is back, he opens the ticket from Customers (or the Customer step), taps Set Purity, then Next and Pay Now. The paid receipt keeps the ticket's number.
- **Customers:** Waiting On Assay first, then the list (name, business, formatted phone, total, last visit). A customer's page shows business, phone, email, visits, every sale with its receipt, notes, Start A Sale For Them, and Edit Details.

### Receipts

Print and PDF both show the seller's name, business, formatted phone and email, the items with purity and weight, Total Paid, the $/oz price of each metal in the sale, and a Customer Signature line (with the finger signature drawn on it when he has one) beside a Date line. Nothing private prints: no market value, percentage or margin. Email Receipt sends the PDF through `/api/receipt` while he is signed in (`RESEND_API_KEY` must be set; without it the screen says to use Print or Save PDF).

### Thank-You Texts

Off. Menu, Thank-You Texts turns them back on later. The consent line is kept word for word in Menu and on the text sheet: "One thank-you text with a review link. Reply STOP to opt out. Msg & data rates may apply." When on, a Text Thank You button appears on the Paid screen; the box is never ticked for a new customer, and texts only leave from his own phone through an `sms:` link.

### Storage

Still on the device (localStorage): `agowner:customers` (now with `business`), `agowner:tickets`, `agcalc:history` and `agcalc:next` (earlier receipts still show), `agcalc:opts`, `agowner:prices` and `agowner:manual`.

### Server Changes (Need A Deploy To Take Effect)

- `api/spot.js`: `GET /api/spot?metals=all` returns gold, silver, platinum and palladium with the day's change (gold-api.com spot, COMEX futures change). The plain `/api/spot` the Buy Desk uses is unchanged. Until the Worker is redeployed, the dashboard and the site fall back to gold-api.com from the browser (prices without the day's change).
- `api/receipt.js`: the signed-in owner (the `ag_owner` cookie) can email `/owner` receipts and assay tickets; the Buy Desk still needs its code. Ticket emails say the result and payout come before any payment.

### Files

New: `src/owner/app.css`, `actions.mjs`, `data.mjs`, `metals.mjs`, `prices.mjs`, `receipt.mjs`. Rewritten: `index.html`, `owner.mjs`, `sale.mjs`, `pdf.mjs`. Changed: `book.mjs` (business). Removed: the thirteen layered stylesheets, `art.mjs`, `icons.mjs`, `guide.mjs`, `setup.mjs`, `margins.mjs`, `tests/owner-center.mjs`, `tests/owner-margin.test.mjs`. `/desk` and `src/desk/pricing.mjs` are untouched.

### Tests And Shots

`node tests/owner-browser.mjs` walks the whole brief at 390x844, 834x1194 (11-inch iPad), 1194x834 and 1440x900: Home, the price bar colors, the customer form, phone formatting, the item field order, coin presets, the exact market value and payout math, Owner View, Pay Now methods, the signature, print, PDF and email contents, the assay ticket path, customer pages, his own prices, and thank-you texts off by default. `tests/owner.test.mjs` covers the metals math, `/api/spot?metals=all` and the owner email path. Screenshots: `docs/owner-nov30-shots/`.

### Open For Jason

- One percentage applies to the whole sale. Per-item percentages are a small follow-up if mixed lots need them.
- A ticket with a mix of known and To Be Determined items is saved whole and paid whole.
- Margins, the walkthrough and the Today and This Week figures are gone with My Money; the receipts still hold the private numbers if a money screen comes back.

## Luxury Revision After Jason's Review

Same branch `nov30-review` (PR #30). Not merged and not deployed. Every Nov 30 feature above still works; this round changes the look and the pacing.

- **Home, to the standard of the first luxury `/owner` home (commit `606af67`):**
  - Warm cream canvas (`#F4F1EA`).
  - The date and a Newsreader time-of-day greeting ("Good Evening, Dennis", Houston time).
  - One quiet white price card: silver per troy ounce large, gold beside it, live or market-closed status. Tapping it opens Set Today's Prices.
  - Two large cards with their own drawn icons: a deep navy Start A Sale (a balance scale with gold pans) and a white Customers (a gold-accented customer card).
- **No price bar on `/owner`.** The gold, silver, platinum and palladium bar is gone from every owner screen. The prices a sale used still show on the Pay page, and Set Today's Prices stays in Menu.
- **The sale, one calm page at a time:**
  - **Customer:** Who Is Selling? (New Customer, or pick one, or reopen a ticket). New customers get one page for First Name and Last Name, then one for Business Name, Phone (formats itself) and Email. English only.
  - **Item:** three pages each, in order: Purity Type; Description with To Be Determined under it; Weight on a calculator keypad (Grams, Pennyweight, Troy Ounces, Pounds; coin presets count on the same keypad). A metal with no purity picked starts on To Be Determined.
  - **Review:** the item list.
  - **Pay:** the percentage, Owner View, then Pay Now.
- **Progress bar:** across the top of the sale. It fills page by page under four labels (Customer, Item, Review, Pay); finished stages get a gold check, and "Step 2 Of 4" sits under it. Hidden in Customer View.
- **The main button never falls below the fold:** every page's main button sits in a bar fixed to the bottom of the screen, with Back beside it. On Pay the bar shows We Pay and Pay Now.
- **Feedback for every finished step:**
  - A short buzz through `navigator.vibrate` where the device supports it. Phones and many Android tablets do; iPad Safari does not.
  - A gold check that pops in with a word: Customer Saved, Purity Set, Description Set, Item Added, Items Ready, Ticket Saved, Sale Complete.
  - Reduced motion keeps the check and drops the movement.
- **Customer edit sheet:** First Name and Last Name, Business Name, Phone, Email.

Tests: `tests/owner-browser.mjs` was rewritten for the page-by-page flow and runs at 390x844, 834x1194, 1194x834 and 1440x900. It checks that Home has no price bar, the greeting and the large cards, every page's main button being on screen, the progress bar moving forward, the buzz and the gold check, and the keypad. The money math, receipts, tickets and email checks are unchanged. Screenshots: `docs/owner-nov30-shots/`.

## Public Site Header, Revised

The gold-and-white bar read as heavy. The header is now quiet and editorial:
- a warm white nav bar with one hairline;
- the address set small and muted above it, behind a short gold thread;
- the phone in navy, the email and Español beside it;
- the live spot bar as a calm ledger: small capital metal names, large Newsreader figures, and the day's change in green or red.

The site-wide button now reads **Get Paid For Gold And Silver** (Spanish: **Reciba Pago Por Su Oro Y Plata**).

## One Question A Page: The Answers Pick The Path

Jason asked for the sale to feel like a tutorial Dennis never notices: one question to a page, as few words as possible, and the answer he gives decides the next page. The order follows the shop's SOP: the customer first (so the lead is saved even if the deal falls through), then the material, then his percentage, then the price.

- **Who Is Selling?** One big New Customer card, a search box and the customer list. Lab tickets are listed under it.
  - New Customer: **Name** (First, Last), then **Details** (Business Name, Phone, Email). Next saves the customer.
  - A customer picked from the list who has a ticket at the lab gets **Lab Ticket Waiting**: Open Ticket (the main card) or New Sale.
- **What Metal?** Six big tiles (Gold, Silver, Platinum, Palladium, Coins, Jeweler Sweeps), each with a small drawn coin of that metal. No Next button: the tap is the answer.
  - A metal goes to **Gold Purity** (or Silver, Platinum, Palladium): the purities plus **To Be Determined** (the tile read Not Sure until Dec 22).
  - **Silver Oxide Battery** has its own tile on What Metal?, because it is an everyday purchase and he should not have to work out which metal it is. It goes straight to Weight. The same item, shown as **Silver Oxide Battery (30%)**, is also on Silver Purity. It names itself, so it skips What Is It? and goes straight to **Weight**. The 30% is an estimate (the same one the Buy Desk uses), set once as `BATTERY_FINE` in `src/owner/metals.mjs`; the tile, the payout and the receipt ("About 30% Silver") follow it. For a lot with a known percent he taps Other, and for one going to the lab the last tile.
  - Coins go to **Which Coin?**, then straight to **How Many?** (a coin names itself, so there is no description page).
  - **Jeweler Sweeps** go straight to **Weight** and are always To Be Determined, because mixed sweepings have no stamp to read. No More Items saves the lab ticket. When the ticket is reopened, its button reads **Lab Result**: he types the percent of each metal from the lab's report (blank means none, and they cannot add up to more than 100). The market value is the weight times each metal's percent times that metal's price, added up; his percent then works as usual. The receipt lists the metals found, such as "Gold 4.2%, Silver 10%".
- **What Is It?** One Description box and the To Be Determined box (already ticked after the To Be Determined tile). Next.
- **Weight** on the calculator pad, and **Done**. In Owner View, one line under the pad reads "Market $X".
- **Another Item?** Two huge cards, Yes and No. Yes goes back to What Metal. A quiet See Items link opens the list for Edit or Remove.
  - No, with anything To Be Determined: the assay ticket is saved at once (**Saved For Lab**), nothing is priced.
  - No, with everything known: **Your Percent**.
- **You Keep** (Owner View only; was Your Percent until Dec 4). The big number is the share he keeps, with minus and plus, six chips (25 to 50), an Other box, and They Get Paid and You Keep in dollars underneath. The customer gets the rest: keep 30 means pay 70. The stored number and the pricing math are unchanged (still the pay percent). In Customer View this page reads only "One Moment".
- **We Pay.** One giant green number, "3 Items" folded under it, the $/oz prices used in small type (Owner View only), and one button: Pay Now. Paid How? is Cash, Check, Wire or Other.
- **Paid.** The check, the amount, Sign Here, then Email and PDF; Print and Next Customer in the bottom bar.

The pricing, the receipt and PDF, the ticket and signature records, Owner View, storage and the `/api` routes are unchanged. The progress bar's four stages are now Customer, Item, Percent and Pay.

## Calmer Frame And Natural Title Case

Jason said the screens looked busy, then asked for two polish tweaks.

- **One quiet header on the sale.** The navy Owner View band, the boxed Home and Menu buttons and the wordmark are gone from sale pages. The header is Home on the left and Hide Numbers (with an eye icon) on the right. A thin gold rule along the top marks Owner View.
- **Progress is a hairline** under the header across the full width. The stage names and "Step 2 of 4" are kept for screen readers only.
- **The check mark** shows in the empty middle of the header, so it never covers content. On phones it is the check alone.
- **Centered pages.** On the iPad and wider, each page sits in the middle of the screen, and the tiles grow. (Since Dec 23 the headings start at one fixed height instead, so nothing jumps from page to page; only We Pay and Paid are centered.)
- **Units** are one segmented control: Grams, Dwt, Troy Oz, Pounds.
- **Price page.** The $/oz line moved inside the folded "3 Items". Email and PDF on the Paid page sit side by side as quiet buttons.
- **Weight readout.** There is real space between the Weight label and the number. The unit is larger and sits on the right edge, level with the number.
- **Natural Title Case.** Of, a, an, the, for, and, to and in stay lowercase unless they open or close the line, or follow "?", "!" or ":". This covers the build's normalizer (English pages only; Spanish is unchanged) and the hand-written `/owner` strings, for example "Step 2 of 4", "Start a Sale", "Saved for Lab", "Get Paid for Gold and Silver", "Houston Gold and Silver Buyer". Abbreviations like "U.S." keep their capitals (this also fixes "U.s." on the coins guide).
- **Not changed:** the lead email templates (`api/leads.js`) keep their every-word Title Case labels.

## Sign-In: Six Dots And A Number Pad

The sign-in screen is now "Enter Your Code", six dots and a big number pad, like a phone's lock screen. The sixth digit tries the code by itself; the arrow key does the same for a code of another length, and a keyboard works on a computer. A wrong code shakes the dots, buzzes where the device can, clears, and says "Wrong Code. Try Again." The code is still checked only on the server (`/api/owner`), and the code itself lives only in the `OWNER_ACCESS_CODE` environment variable, never in the repo.

For the `nov30-review` preview, `OWNER_ACCESS_CODE` and `OWNER_COOKIE_SECRET` are set in Vercel for Preview on that branch only. Production has no owner code set. Before `/owner` goes live, set a real code there (and on the Cloudflare Worker): a six-digit code fits the pad best.

## Delete, Business Branch, Presets, 3D Piece, Clearer Percent

Jason clicked through the whole sale and kept First and Last Name, Another Item?, the single We Pay number, Pay Now and the signed receipt exactly as they were. Four upgrades:

- **Delete a customer.** Every customer row (the list on Who Is Selling? and the Customers screen) has a Delete button on the right. It opens a small card over a blurred screen: "Delete Name?", "Their receipts stay in Receipts.", a red **Hold to Delete** button and Keep. The customer only goes when the button is held until the ring fills (1.5 seconds). Letting go early resets it, so a stray tap can never delete anyone. Holding Space or Enter works on a keyboard. Receipts are kept because they are the sale records (`book.remove` in `src/owner/book.mjs`, `src/owner/remove.mjs`).
- **Is this a business?** After Name comes one question with two very big cards, Yes and No.
  - Yes goes to Business Name, then Phone and Email.
  - No skips straight to Phone and Email.
  - **Required fields:** Next stays off until First Name and Last Name, the Business Name (on Yes), and a full phone number and a real email address are filled in. One quiet gold line says what is missing ("Add Their Last Name", "Add Their Email"), and Enter cannot skip ahead.
  - The customer is saved to Customers as soon as Phone and Email is done, as before.
- **What Is It?** is now tappable answers for the metal, with Other opening a "Describe It" box. To Be Determined stays as the same checkbox.
  - Gold: Ring, Chain / Bracelet, Earrings / Pendant, Dental Gold, Scrap Lot.
  - Silver: Sterling Flatware, Jewelry, Bullion / Bar, Industrial / Solder, Scrap Lot.
  - Platinum: Jewelry, Bullion / Bar, Industrial, Scrap Lot.
  - Palladium: Jewelry, Bullion / Bar, Dental, Industrial, Scrap Lot.
- **The 3D piece.** Above the answers sits a metal piece in that metal's finish (`src/owner/form3d.mjs`), drawn with plain CSS 3D faces (no library):
  - a band ring for jewelry answers, an ingot for bars, industrial, flatware and scrap, and a coin for Other;
  - drag it to turn it with the mouse; on a phone or iPad, a sideways swipe turns it, so the page still scrolls up and down; it eases to a stop, and arrow keys work too;
  - before the first touch it turns slowly; with reduced motion it holds still; it stops drawing when the page changes.
- **Your Percent.**
  - "Market" is replaced by **They Get Paid**, the customer's payout, next to **You Keep** in green.
  - **Customer View on this page:** Hide Numbers now shows only "We Pay" and the payout in large green numbers. The percent, the chips, Other, They Get Paid, You Keep and the Back and Next bar are all hidden. Back to Owner View brings them back.

## Leads From The Website

Branch `claude/lead-store-owner-leads`. Home has a third card, Leads, under Start a Sale and Customers. It shows how many requests are new since he last looked. The Leads screen lists requests from the website newest first: when it came in, the name in large type, the business if any, what they have, a Call button and, when they gave one, an Email button. Nothing else.

Requests are kept on the server in the Cloudflare KV namespace bound as `LEADS`, not on the device, so they show on his phone and his iPad alike. The screen reads `GET /api/leads?view=owner`, which needs the owner cookie. When email is on and some saved requests were never emailed, one button appears at the top: Email Me Saved Requests. It sends each to the owner address once.

Going live needs the `LEADS` binding and the Worker passing its `env` to `/api/leads`; see `GO-LIVE.md`. Sale math, receipts, the customer book, the owner code and `/desk` are unchanged.

A visitor who gave a name and a phone or email but did not finish shows too, with a small Unfinished tag; if they finish later it is the same card, without the tag. Posts caught by the spam checks are kept but stay out of the list and the counts. When there are any, a quiet Possible Spam link sits under the list and opens them, so a real person caught by mistake can still be called.
