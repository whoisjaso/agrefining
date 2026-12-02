# Light Atelier (Dec 2, 2026)

Dennis asked for a much lighter, airier site so gold and the precious metals pop. Jason rejected a plain recolor (the spot bar stacked over the dark hero film looked wrong), so the home page structure was rebuilt, drawing on the sites Dennis shared: uscoinandjewelry.com (a bright white-and-gold header with the Houston address), elemetal.com (a clean Silver / Gold / PGM refining structure with accepted metals) and kitco.com (live spot prices in $/oz right under the header, green up and red down).

Branch `light-theme-redesign`. Not merged and not deployed.

## Revision after Jason's review (Dec 2, 2026)

Jason made two corrections, and both are done:

1. **The site stays blue.** Blue is the main color again, but much lighter than the old heavy `#102a43` navy, so the gold and the metals stand out. The ivory-only look is gone.
   - Grounds: very light blue `#f2f7fd`, with white `#fafcff` cards.
   - Light blue bands: `#e4eff9`. This covers the proof-point band, the four steps, the service area, the closing band and the footer.
   - Ink: a lighter navy, `#1f4a78`.
   - Light beige `#f6f0e6` is the warm second color, behind the metal tiles and the pickup card.
   - Gold is still the one action color.
   - The phone status bar is `#f2f7fd`.
   - `/owner` uses the same tokens. `/desk` is untouched.
2. **The original hero film is back.** It is the same nine-clip process film on desktop and seven clips on phones, played by `src/cinematic-hero-video.js` (unchanged), with the same poster and the same two video layers.
   - It plays in a rounded window with a light blue frame, a thin gold rule along the bottom, and no dark overlay.
   - Desktop: the words are on the left and the window on the right.
   - Phones: the words come first and the window fills the rest of the first screen.
   - Portrait iPads get a portrait window, so the 9:16 clips are not cropped.
   - At 1440x900 and at 390x844, the headline, the gold button and the whole window sit inside the first screen. `tests/site-chrome-browser.mjs` checks this.
   - The render that stood in for the film is off the home page. The renders stay on the metal tiles, the facility card and the inner page heroes.


## The home page, top to bottom

1. **Header:** white and gold, on every page. A light blue line above it carries the address (9125 Airport Blvd., Suite B-1, Houston, TX 77061), the phone and the email. It is solid and in place from the first frame. The loading screen and the header that hid over the film are gone.
2. **Live prices:** right under the header on every page, Home included: gold, silver, platinum and palladium in $/oz, green up, red down, with a small live dot. On a phone all four sit in one row.
3. **Hero** (superseded by the revision above: the right side is now the original film): on the left, the headline "Houston Gold and Silver Buyer, Valued Precisely.", one line, "See the Weight. You Decide.", one gold button, "Get Paid for Gold and Silver", and a quiet "Or call" line. On the right (below the button on phones), a bright render of gold bars, a silver bar, silver and platinum coins and a gold ring. Everything fits the first screen at 1440x900 and at 390x844, and both sizes are checked in `tests/site-chrome-browser.mjs`.
4. **The four proof points** (Houston-Based, Free Pickup, On-Site Weighing, Weigh and Pay in One Visit) sit on a light beige band.
5. **What Are You Selling?:** one question answered with six picture tiles: Gold, Silver, Platinum, Palladium, Coins and Bars, Industrial and Dental. Each tile opens the sell portal already on that metal. Below it, the six material pages stay one tap away as light text links.
6. Then: Sell Gold, Silver and Platinum With Confidence; Gold Content by Karat; Silver, Gold and PGM Refining with the Accepted Metals table; Four Simple Steps on a light blue band; We Come to Your Facility on a beige card with a bars render; Industries; Service Areas on light blue; the map; the family story; questions; a warm gold closing band; a light beige footer.

## The palette (first pass, superseded by the blue revision above)

- Grounds: ivory `#fbf8f1`, white `#fffdf9`, light beige `#f3ece1`.
- Light blue accents: `#edf4fb` (bands) and `#cfe0f1` (hairlines).
- Ink: navy `#1b3553`.
- Gold is the one action color. Every primary button, the closing band button, the Get Paid pill and the `/owner` main buttons are gold with dark ink on them. The gold reads at a glance and passes the accessibility check on every page.
- Light now everywhere it was dark: the closing band, the footer, the inner page heroes (Our Story, How It Works, Contact, Espanol), the sell portal, the Reviews page, the mobile menu and the accepted metals table header.

## The images

- The site had no gold photography, and every still was silver on dark navy velvet. The connected Higgsfield account has 0 credits, so the new images are studio renders: gold, silver, platinum and palladium bars, coins, rings and grain on a light ivory set.
- They are made with Mitsuba 3, a physically based renderer, by `scripts/render/metals.py`. Output is in `assets/v3/` (604 KB for 22 files).
- They are brand renders, not photographs of the shop, and are never presented as Dennis's shop or staff.
- They are not for Google Business Profile, Apple or Yelp, which stay real photos only.
- Material, city and guide pages keep their existing photographs for now, framed on the light page. New light photography of the real shop and materials is the next step for those pages.

## Also

- The `/gold-buyer-houston` page now opens on the gold render.
- `/owner` uses the same palette: ivory and beige grounds, gold main buttons, and a warm gold Start a Sale card. Selected answers stay navy. Every flow from PR #30 is unchanged, and the full owner run passes on phone, both iPad orientations and desktop.
- Fixed on every page: closing the phone menu used to scroll the page up about 400px (focus went back to the Menu control in the sticky header). The menu now keeps the reader's place.

## Unchanged

- `/desk`, `/api` (including the live four-metal `/api/spot`), `vercel.json` and every redirect.
- The NuCor listings and Bluehost DNS and MX.
- All copy and SEO from PR #30: gold, silver and platinum featured, no "qualifying" anywhere, the four steps, phone fields that format as (XXX) XXX-XXXX, titles, schema and the sitemap (55 pages).
- The home process film is retired from the home page only. `src/cinematic-hero-video.js` and the clips stay in the build, unused.
