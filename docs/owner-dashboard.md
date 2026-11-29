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
