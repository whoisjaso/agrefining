// Platinum and palladium landing pages, and the gold, platinum and palladium guides.
// Added Dec 12, 2026. scripts/content/guides.mjs adds these to its own lists.
//
// What AG Refining buys and how it pays comes only from copy already on the site:
// platinum and palladium are bought in any form and priced on confirmed content, every
// lot is weighed in front of the seller, unmarked pieces are tested before an offer,
// items that need a lab assay go on an intake ticket and are paid when the result is back,
// and a government-issued photo ID is needed. Purity marks come from the FTC Jewelry
// Guides (16 CFR 23.3 and 23.6) and coin specifications from 31 U.S.C. 5112.
// No rates, percentages, turnaround times or payment methods are stated here.

export const metalsReviewed = "2026-12-12";

const ftcGold = ["FTC Jewelry Guides, 16 CFR 23.3, Misrepresentation as to gold content", "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-B/part-23/section-23.3"];
const ftcPgm = ["FTC Jewelry Guides, 16 CFR 23.6, Platinum, palladium and the other platinum group metals", "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-B/part-23/section-23.6"];
const ftcMixed = ["FTC Jewelry Guides, 16 CFR 23.8, Products containing more than one precious metal", "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-B/part-23/section-23.8"];
const txDefinitions = ["Texas Occupations Code 1956.051, Definitions", "https://statutes.capitol.texas.gov/Docs/OC/htm/OC.1956.htm#1956.051"];
const txReport = ["Texas Occupations Code 1956.063, Form of report", "https://statutes.capitol.texas.gov/Docs/OC/htm/OC.1956.htm#1956.063"];
const usCoins = ["31 U.S. Code 5112, Denominations, specifications, and design of coins", "https://www.law.cornell.edu/uscode/text/31/5112"];
const lbmaGold = ["LBMA, LBMA Gold Price", "https://www.lbma.org.uk/prices-and-data/lbma-gold-price"];
const lbmaPgm = ["LBMA, LBMA Platinum and Palladium Price", "https://www.lbma.org.uk/prices-and-data/lbma-platinum-and-palladium-price"];

const whereWeAre = `<p>9125 Airport Blvd., Suite B-1, Houston, TX 77061, near Hobby Airport. Monday through Friday 9:00 AM to 5:00 PM, Saturday 9:00 AM to 12:00 PM, closed Sunday. Please call (281) 898-2719 before you visit. Hablamos español.</p>`;
const whatToBring = `<p>Bring the items as they are and a government-issued photo ID. Texas law requires dealers that buy crafted precious metal to record the seller’s name, physical description, and address. The Texas definition of precious metal includes gold, silver, platinum, and palladium.</p>`;
const payment = `<p>In most transactions, we can weigh and pay in one simple transaction. Items that need a lab assay are written on an intake ticket and paid when the result is back. You see the weight before any payment, and you decide whether to accept the offer.</p>`;

export const metalPages = [
  {
    path: "platinum-buyer-houston",
    pending: false,
    reviewed: metalsReviewed,
    material: "platinum",
    title: "Platinum Buyer in Houston Near Hobby Airport | AG Refining",
    description: "Sell platinum jewelry, coins, bars, and scrap in Houston near Hobby Airport. AG Refining weighs it in front of you and prices it on confirmed platinum content.",
    eyebrow: "Platinum",
    heading: "Platinum Buyer in Houston, Near Hobby Airport",
    answer: "AG Refining buys platinum in any form at 9125 Airport Blvd., Suite B-1, Houston, TX 77061. We weigh it in front of you and price it on its confirmed platinum content at the live platinum market price. Call (281) 898-2719 before you visit and tell us what you have.",
    sections: [
      ["What We Buy", `<p>We buy platinum in any form, priced on confirmed content. Pieces people often ask about:</p><ul><li>Platinum jewelry: rings, wedding bands, chains, and broken or single pieces</li><li>Platinum coins and bars</li><li>Dental alloys and lab scrap that contain platinum</li><li>Unmarked pieces you believe are platinum. We test them before any offer</li></ul><p>Not sure whether something is platinum, white gold, or silver? Call or bring it in and we will tell you.</p>`],
      ["Platinum Marks and Purity", `<p>Platinum purity is marked in parts per thousand. The Federal Trade Commission’s Jewelry Guides describe how the word and its abbreviations may be used:</p><table class="karat-table"><thead><tr><th>Mark</th><th>What It Means</th><th>Platinum Content</th></tr></thead><tbody><tr><td>Platinum, Plat. or Pt. alone</td><td>At least 950 parts per thousand pure platinum</td><td>95.0% or more</td></tr><tr><td>950Pt. or 950Plat.</td><td>950 parts per thousand pure platinum</td><td>95.0%</td></tr><tr><td>900Pt. or 900Plat.</td><td>900 parts per thousand pure platinum</td><td>90.0%</td></tr><tr><td>850Pt. or 850Plat.</td><td>850 parts per thousand pure platinum</td><td>85.0%</td></tr><tr><td>600Pt.350Ir. and similar</td><td>Platinum alloyed with another platinum group metal, each part marked</td><td>60.0% in this example</td></tr></tbody></table><p>Look for the stamp inside a ring band or near a clasp. A piece with no stamp can still be platinum, and a stamp can be worn or wrong, so the mark is where we start, not where we stop.</p>`],
      ["How We Evaluate Platinum", `<ol><li>We weigh your platinum in front of you.</li><li>We read the marks and confirm the metal. Unmarked pieces are tested before any offer.</li><li>We price the confirmed platinum content at the live platinum market price per troy ounce.</li><li>If a piece needs a lab assay to confirm what it contains, we write it on an intake ticket and pay when the result is back.</li></ol>`],
      ["What Affects the Price", `<ul><li><strong>Platinum content.</strong> A 950 piece holds more platinum than an 850 piece of the same weight.</li><li><strong>Weight.</strong> Precious metals are priced by the troy ounce, which is 31.1035 grams. Stones and other parts that are not metal are not part of the metal weight.</li><li><strong>The market that day.</strong> The platinum price moves through the trading day. The prices shown on this website are market reference prices, not purchase offers.</li><li><strong>Mixed metals.</strong> Dental alloys and some jewelry mix platinum with gold, palladium, or other metals. Those are priced on what testing confirms.</li></ul><p>An offer is made after the material is weighed and its metal content is confirmed.</p>`],
      ["How Payment Works", payment],
      ["What To Bring", whatToBring],
      ["Where We Are", whereWeAre]
    ],
    faqs: [
      ["Do you buy platinum jewelry?", "Yes. We buy platinum in any form, including rings, wedding bands, chains, and broken or single pieces. It is priced on confirmed platinum content and weight."],
      ["How is platinum priced?", "By its weight and its confirmed platinum content, at the live platinum market price per troy ounce on the day you sell. The prices shown on this website are market reference prices, not purchase offers."],
      ["What does 950 mean on a platinum ring?", "It means 950 parts per thousand, or 95.0%, pure platinum. Under the FTC Jewelry Guides, a piece marked Platinum, Plat. or Pt. with no number should be at least 950 parts per thousand pure platinum."],
      ["My ring has no stamp. Can you still tell if it is platinum?", "Yes. Unmarked pieces are tested before any offer. If a piece needs a lab assay, we write it on an intake ticket and pay when the result is back."],
      ["Is platinum the same as white gold?", "No. White gold is a gold alloy and is marked in karats, such as 14K or 18K. Platinum is a different metal and is marked in parts per thousand, such as 950. We buy both."]
    ],
    sources: [ftcPgm, usCoins, lbmaPgm, txDefinitions, txReport],
    related: ["palladium-buyer-houston", "gold-buyer-houston", "guides/platinum-vs-palladium", "dental-scrap-buyer-houston", "accepted-materials", "how-it-works"]
  },
  {
    path: "palladium-buyer-houston",
    pending: false,
    reviewed: metalsReviewed,
    material: "palladium",
    title: "Palladium Buyer in Houston Near Hobby Airport | AG Refining",
    description: "Sell palladium jewelry, coins, bars, and dental alloys in Houston near Hobby Airport. AG Refining weighs it in front of you and prices the confirmed content.",
    eyebrow: "Palladium",
    heading: "Palladium Buyer in Houston, Near Hobby Airport",
    answer: "AG Refining buys palladium in any form, including dental alloys, at 9125 Airport Blvd., Suite B-1, Houston, TX 77061. We weigh it in front of you and price it on its confirmed palladium content at the live palladium market price. Call (281) 898-2719 before you visit and tell us what you have.",
    sections: [
      ["What We Buy", `<p>We buy palladium in any form, including dental alloys, priced on confirmed content. Pieces people often ask about:</p><ul><li>Palladium jewelry: rings, wedding bands, and broken or single pieces</li><li>Palladium coins and bars</li><li>Dental alloys and lab scrap that contain palladium</li><li>Unmarked white metal you believe is palladium. We test it before any offer</li></ul><p>Palladium is easy to mistake for platinum, white gold, or silver. If you are not sure, call or bring it in and we will tell you.</p>`],
      ["Palladium Marks and Purity", `<p>Palladium is one of the six platinum group metals named in the Federal Trade Commission’s Jewelry Guides. The guides allow two abbreviations for it as a quality mark: <strong>Pall.</strong> and <strong>Pd.</strong></p><ul><li>A number in front of the mark is parts per thousand. A piece marked 950Pd. is 95.0% palladium.</li><li>Palladium also appears as one part of a platinum mark. A piece marked 550Pt.350Pd.50Ir. is 55.0% platinum, 35.0% palladium, and 5.0% iridium.</li><li>The American Eagle palladium bullion coin weighs one troy ounce and is .9995 fine palladium under federal law.</li><li>Dental alloys seldom carry a stamp. They are confirmed by testing.</li></ul><p>A stamp can be worn or wrong, so the mark is where we start, not where we stop.</p>`],
      ["How We Evaluate Palladium", `<ol><li>We weigh your palladium in front of you.</li><li>We read the marks and confirm the metal. Unmarked pieces are tested before any offer.</li><li>We price the confirmed palladium content at the live palladium market price per troy ounce.</li><li>If a piece needs a lab assay to confirm what it contains, we write it on an intake ticket and pay when the result is back.</li></ol>`],
      ["What Affects the Price", `<ul><li><strong>Palladium content.</strong> Coins and bars are close to pure. Jewelry and dental alloys hold less, and the rest is other metal.</li><li><strong>Weight.</strong> Precious metals are priced by the troy ounce, which is 31.1035 grams. Stones and other parts that are not metal are not part of the metal weight.</li><li><strong>The market that day.</strong> The palladium price moves through the trading day, and it does not move with gold or platinum. The prices shown on this website are market reference prices, not purchase offers.</li><li><strong>Mixed metals.</strong> Dental alloys can hold gold, silver, platinum, and palladium together. They are priced on what testing confirms.</li></ul><p>An offer is made after the material is weighed and its metal content is confirmed.</p>`],
      ["How Payment Works", payment],
      ["What To Bring", whatToBring],
      ["Where We Are", whereWeAre]
    ],
    faqs: [
      ["Do you buy palladium?", "Yes. We buy palladium in any form, including jewelry, coins, bars, and dental alloys. It is priced on confirmed palladium content and weight."],
      ["How is palladium priced?", "By its weight and its confirmed palladium content, at the live palladium market price per troy ounce on the day you sell. The prices shown on this website are market reference prices, not purchase offers."],
      ["What does Pd mean on a ring?", "Pd. and Pall. are the quality marks for palladium under the FTC Jewelry Guides. A number in front, such as 950Pd., is the palladium content in parts per thousand."],
      ["Do you buy dental alloys that contain palladium?", "Yes. Dental crowns, bridges, and lab scrap may contain gold, silver, platinum, or palladium. The material must be clean, identified, and safe to handle. See our dental scrap page."],
      ["How can I tell palladium from platinum?", "By the mark, when there is one: platinum is marked Pt. or Plat., and palladium is marked Pd. or Pall. Without a mark the two look alike, so we test the piece before any offer."]
    ],
    sources: [ftcPgm, usCoins, lbmaPgm, txDefinitions, txReport],
    related: ["platinum-buyer-houston", "gold-buyer-houston", "guides/platinum-vs-palladium", "dental-scrap-buyer-houston", "accepted-materials", "how-it-works"]
  }
];

export const metalGuides = [
  {
    path: "guides/gold-karats-and-purity-marks",
    published: metalsReviewed,
    reviewed: metalsReviewed,
    title: "Gold Karats and Purity Marks Explained | AG Refining",
    description: "What 10K, 14K, 18K, 22K, and 24K mean, how to read 417, 585, and 750 stamps, how to spot plated gold marks, and how karat changes what your gold is worth.",
    eyebrow: "Guide for Sellers",
    heading: "Gold Karats and Purity Marks: How They Change What Your Gold Is Worth",
    answer: "A karat is one twenty-fourth. 24K gold is pure gold, 18K is 18 parts gold out of 24 (75.0%), 14K is 58.3%, and 10K is 41.7%. Gold is paid on the gold it actually holds, so two rings of the same weight can be worth very different amounts. Find the stamp, multiply the weight by the gold content, and you have the pure gold a buyer is pricing.",
    sections: [
      ["Karats and the Numbers That Mean the Same Thing", `<p>Gold purity is stamped two ways: in karats, or in parts per thousand. They say the same thing.</p><table class="karat-table"><thead><tr><th>Karat Mark</th><th>Number Mark</th><th>Gold Content</th></tr></thead><tbody><tr><td>24K</td><td>999</td><td>99.9%</td></tr><tr><td>22K</td><td>916 or 917</td><td>91.7%</td></tr><tr><td>18K</td><td>750</td><td>75.0%</td></tr><tr><td>14K</td><td>583 or 585</td><td>58.3% to 58.5%</td></tr><tr><td>10K</td><td>417</td><td>41.7%</td></tr></tbody></table><p>To turn any karat into a percentage, divide it by 24. Under the Federal Trade Commission’s Jewelry Guides, the word gold with no karat in front of it should describe only fine, 24 karat gold. Anything less should carry its karat.</p>`],
      ["Where To Find the Stamp", `<ul><li><strong>Rings:</strong> inside the band.</li><li><strong>Chains and bracelets:</strong> on the clasp or the small tag beside it.</li><li><strong>Earrings:</strong> on the post or the back.</li><li><strong>Coins and bars:</strong> on the face, with the weight and fineness.</li></ul><p>A magnifying glass and good light help. Stamps wear down, and resized rings sometimes lose them. When a piece has no mark, we test it before any offer.</p>`],
      ["Marks That Mean Plated or Filled, Not Solid", `<p>Some stamps describe a layer of gold over another metal. The Jewelry Guides set out how those terms may be used.</p><ul><li><strong>GP, gold plate, or gold plated:</strong> a thin layer of gold alloy on the surface.</li><li><strong>HGE or gold electroplate:</strong> a layer applied by electroplating.</li><li><strong>GF, gold filled, RGP, or rolled gold plate:</strong> a thicker layer bonded on by heat and pressure, often written as a fraction such as 1/20 12K GF.</li><li><strong>Vermeil:</strong> gold over sterling silver.</li></ul><p>A piece marked 14K GF is not 14 karat gold all the way through. It holds far less gold than a solid 14K piece of the same weight. Call first if most of what you have carries these marks.</p>`],
      ["How Karat Changes the Value", `<p>Gold is priced by the troy ounce, which is 31.1035 grams. The steps are the same for any piece:</p><ol><li>Weigh the gold in grams.</li><li>Multiply by the gold content. For 14K, multiply by 0.583.</li><li>Divide by 31.1035 to get troy ounces of pure gold.</li><li>Multiply by the gold market price that day. That is the melt value.</li></ol><p>Ten grams of 14K holds 5.83 grams of pure gold. Ten grams of 18K holds 7.5 grams. Ten grams of 10K holds 4.17 grams. Same weight on the scale, three different amounts of gold.</p><p>A buyer’s offer is normally below the full melt value, because testing, refining, and handling cost money. Stones are not part of the gold weight. See <a href="/guides/gold-spot-price-vs-purchase-offer">gold spot price versus a purchase offer</a> for how the two differ.</p>`],
      ["How AG Refining Checks Gold", `<p>At 9125 Airport Blvd., Suite B-1, near Hobby Airport, we weigh your gold in front of you, confirm the karat, and price it at the live gold market price per troy ounce. Bring the items as they are and a government-issued photo ID. Call (281) 898-2719 before you visit, or see our <a href="/gold-buyer-houston">gold page</a>.</p>`]
    ],
    faqs: [
      ["What does 585 mean on gold jewelry?", "585 means 585 parts per thousand, or 58.5% gold. It is the number mark for 14 karat gold."],
      ["Is 18K gold worth more than 14K gold?", "For the same weight, yes. 18K is 75.0% gold and 14K is about 58.3% gold, so an 18K piece holds more pure gold."],
      ["What does GF mean on a gold stamp?", "GF means gold filled: a layer of gold alloy bonded over another metal. It is not solid gold and holds far less gold than a solid piece of the same weight."],
      ["My gold has no stamp. Is it still gold?", "It can be. Stamps wear off and resized rings can lose them. An unmarked piece is tested before any offer."]
    ],
    sources: [ftcGold, ["FTC Jewelry Guides, 16 CFR 23.4, Misuse of the word vermeil", "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-B/part-23/section-23.4"], ["15 U.S. Code 297, National Gold and Silver Stamping Act definitions", "https://www.law.cornell.edu/uscode/text/15/297"], usCoins],
    related: ["gold-buyer-houston", "guides/gold-spot-price-vs-purchase-offer", "guides/selling-inherited-gold-jewelry-houston", "guides/platinum-vs-palladium"]
  },
  {
    path: "guides/gold-spot-price-vs-purchase-offer",
    published: metalsReviewed,
    reviewed: metalsReviewed,
    title: "Gold Spot Price vs. a Purchase Offer | AG Refining",
    description: "Why the gold price on a chart is not what a buyer pays for jewelry: what spot means, how karat and weight set melt value, and what to ask before you sell.",
    eyebrow: "Guide for Sellers",
    heading: "Gold Spot Price Versus a Purchase Offer: Why the Two Numbers Differ",
    answer: "The gold spot price is a market reference for one troy ounce of refined gold. It is not an offer for your jewelry. A purchase offer starts from the pure gold your pieces hold, which depends on weight and karat, and is normally below the full melt value because testing, refining, and handling cost money. A clear buyer shows you the weight and explains how the number was reached before you decide.",
    sections: [
      ["What the Spot Price Is", `<p>Gold trades around the world in troy ounces. One troy ounce is 31.1035 grams, heavier than the ordinary ounce used for food, which is about 28.35 grams. The spot price you see online is the going market price for one troy ounce of refined gold, and it moves through the trading day. Benchmarks such as the LBMA Gold Price are set by daily auctions in London and are used as reference points by the trade.</p><p>The live prices on this website work the same way. They are market reference prices, not purchase offers.</p>`],
      ["From Spot Price to Melt Value", `<p>Jewelry is not refined gold. It is an alloy, and the karat tells you how much of it is gold.</p><ol><li>Weigh the gold in grams.</li><li>Multiply by the gold content: 0.417 for 10K, 0.583 for 14K, 0.750 for 18K.</li><li>Divide by 31.1035 to get troy ounces of pure gold.</li><li>Multiply by the spot price.</li></ol><p>The result is the melt value: what the gold in the piece would be worth as refined metal. A 10 gram 14K chain holds 5.83 grams of pure gold, which is about 0.187 troy ounces. See <a href="/guides/gold-karats-and-purity-marks">gold karats and purity marks</a> for the full table.</p>`],
      ["Why an Offer Is Below Melt Value", `<ul><li><strong>Testing and refining.</strong> Mixed jewelry has to be tested, melted, and refined back to pure gold before it is worth the spot price.</li><li><strong>Weight that is not gold.</strong> Stones, springs in clasps, and solder are not gold.</li><li><strong>Holding time.</strong> Under Texas Occupations Code 1956.064, a dealer generally must hold reported crafted precious metal for a period before melting or reselling it, and the market can move during that time.</li><li><strong>Running the business.</strong> Rent, staff, and equipment come out of the difference.</li></ul><p>Some pieces are worth more than their gold. Coins with collector demand and signed jewelry in good condition can sell for more than melt, so ask before you agree to a melt price for those.</p>`],
      ["What To Ask Before You Accept", `<ul><li>Can I see the scale readout, and is it in grams or pennyweight?</li><li>How was the karat confirmed, and was each karat weighed separately?</li><li>What market price is the offer based on?</li><li>Were stones or non-gold parts taken out of the weight?</li><li>Will I get a written receipt with the weights and the amount?</li></ul><p>A pennyweight is one twentieth of a troy ounce, about 1.555 grams. Offers quoted per pennyweight and per gram are easy to confuse, so ask which one you are hearing.</p>`],
      ["How AG Refining Prices Gold", `<p>We weigh your gold in front of you, confirm the karat, and price it at the live gold market price per troy ounce. Offers depend on confirmed metal content, weight, condition, and the market that day, and the offer is made after the material is weighed and its content is confirmed. In most transactions, we can weigh and pay in one simple transaction. Call (281) 898-2719 before you visit, or see our <a href="/gold-buyer-houston">gold page</a>.</p>`]
    ],
    faqs: [
      ["Will a gold buyer pay me the spot price?", "Not for jewelry or scrap. Spot is the price of refined gold in the market. Jewelry has to be tested and refined, so a purchase offer is normally below the full melt value."],
      ["How do I work out the melt value of my gold?", "Multiply the weight in grams by the gold content for its karat, divide by 31.1035 to get troy ounces of pure gold, and multiply by the gold market price that day."],
      ["Why do two buyers offer different amounts for the same gold?", "They may weigh in different units, test differently, deduct different amounts for stones and non-gold parts, or keep a different share for refining and costs. Ask each one to show the weight and explain the number."],
      ["Are the prices on this website what you pay?", "No. They are market reference prices per troy ounce of refined metal. An offer is made after your material is weighed and its metal content is confirmed."]
    ],
    sources: [lbmaGold, ftcGold, ["Texas Occupations Code 1956.064, Required retention of crafted precious metal", "https://statutes.capitol.texas.gov/Docs/OC/htm/OC.1956.htm#1956.064"], txReport],
    related: ["gold-buyer-houston", "guides/gold-karats-and-purity-marks", "guides/how-silver-buyers-price-scrap-houston", "how-it-works"]
  },
  {
    path: "guides/selling-inherited-gold-jewelry-houston",
    published: metalsReviewed,
    reviewed: metalsReviewed,
    title: "Selling Inherited Gold Jewelry in Houston | AG Refining",
    description: "A plain plan for a box of inherited gold jewelry: sort by stamp, set aside plated pieces and anything worth more than its gold, and know what to bring to sell.",
    eyebrow: "Guide for Families",
    heading: "Selling Inherited Gold Jewelry in Houston: Sort It Before You Sell It",
    answer: "Start by sorting the jewelry by its stamp: 10K, 14K, 18K, and anything marked GF, GP, or HGE, which is plated or filled and holds little gold. Set aside signed pieces, coins, and anything a family member may want. Do not clean it or pull out stones. Then have the solid gold weighed by karat in front of you, with a government-issued photo ID in hand.",
    sections: [
      ["Sort by Stamp First", `<p>You do not need tools to do a first sort. Use good light and a magnifying glass.</p><ul><li><strong>Solid gold:</strong> 10K, 14K, 18K, 22K, or the numbers 417, 585, 750, 916.</li><li><strong>Plated or filled:</strong> GP, HGE, GF, RGP, or a fraction such as 1/20 12K GF. These hold a layer of gold over another metal.</li><li><strong>Silver:</strong> 925 or sterling. Gold-colored pieces marked 925 are gold over silver.</li><li><strong>Platinum and palladium:</strong> Plat., Pt., 950, Pd., or Pall.</li><li><strong>No mark:</strong> keep these in their own pile. They are tested before any offer.</li></ul><p>Keep each karat in its own bag. Gold is paid on its gold content, so mixing 10K with 18K in one pile helps no one. Our <a href="/guides/gold-karats-and-purity-marks">karat guide</a> explains every mark.</p>`],
      ["What Not To Do", `<ul><li>Do not clean or polish the jewelry. It does not raise the gold value.</li><li>Do not pull out stones or cut pieces apart. A buyer can account for stones, and an intact piece may be worth more than its gold.</li><li>Do not rush. The jewelry has usually waited years. A few days to sort it and ask the family will not change its gold content.</li><li>Do not mail it anywhere without written terms for how it is logged and how you can decline.</li></ul>`],
      ["Pieces That May Be Worth More Than Their Gold", `<p>Most inherited gold is worth its gold. A few things are worth a second look before they are priced as scrap:</p><ul><li>Pieces signed by a known maker, in good condition.</li><li>Gold coins, which can carry collector demand above their gold content.</li><li>Jewelry with larger diamonds or colored stones. A gold buyer prices the metal, and the stones may have value of their own.</li><li>Watches, where the brand and movement can matter more than the case.</li></ul><p>If you are unsure, ask before you agree to a melt price.</p>`],
      ["What To Bring and What To Expect", `<p>Bring the jewelry as it is and a government-issued photo ID. Texas law requires dealers that buy crafted precious metal to record the seller’s name, physical description, and address.</p><p>At AG Refining we weigh your gold in front of you, confirm the karat, and price it at the live gold market price per troy ounce. In most transactions, we can weigh and pay in one simple transaction. You decide whether to accept the offer.</p><p>We are at 9125 Airport Blvd., Suite B-1, Houston, TX 77061, near Hobby Airport. Call (281) 898-2719 before you visit and tell us roughly what you have. If the box also holds silver, see <a href="/sell-estate-silver-houston">selling estate silver</a>.</p>`]
    ],
    faqs: [
      ["Do I need to sort inherited jewelry before I bring it in?", "No, but a first sort by stamp helps you understand what you have. We read the marks, test unmarked pieces, and weigh each karat in front of you."],
      ["Should I remove the stones first?", "No. Bring the pieces as they are. Stones are not part of the gold weight, and an intact piece may be worth more than its gold."],
      ["Is gold-filled jewelry worth anything?", "It holds a layer of gold over another metal, so it holds far less gold than a solid piece of the same weight. Call first if most of what you have is marked GF, GP, or HGE."],
      ["What ID do I need to sell inherited gold in Texas?", "A government-issued photo ID. Texas law requires dealers that buy crafted precious metal to record the seller’s name, physical description, and address."]
    ],
    sources: [ftcGold, txReport, txDefinitions, usCoins],
    related: ["gold-buyer-houston", "guides/gold-karats-and-purity-marks", "guides/gold-spot-price-vs-purchase-offer", "sell-estate-silver-houston", "guides/id-to-sell-silver-texas"]
  },
  {
    path: "guides/platinum-vs-palladium",
    published: metalsReviewed,
    reviewed: metalsReviewed,
    title: "Platinum vs. Palladium: Marks and Value | AG Refining",
    description: "How to tell platinum from palladium and white gold by the stamp, what 950, Pt, and Pd mean, and how each metal is weighed, tested, and priced when you sell.",
    eyebrow: "Guide for Sellers",
    heading: "Platinum Versus Palladium: How To Tell Them Apart and How Each Is Evaluated",
    answer: "Platinum and palladium are two different platinum group metals that look alike. Tell them apart by the stamp: platinum is marked Pt. or Plat., palladium is marked Pd. or Pall., and white gold is marked in karats. A number such as 950 is the content in parts per thousand. Each metal has its own market price, so each is weighed, confirmed, and priced separately.",
    sections: [
      ["Read the Stamp", `<table class="karat-table"><thead><tr><th>Stamp</th><th>Metal</th><th>What It Tells You</th></tr></thead><tbody><tr><td>Platinum, Plat., Pt.</td><td>Platinum</td><td>With no number, at least 950 parts per thousand pure platinum</td></tr><tr><td>950Pt., 900Pt., 850Pt.</td><td>Platinum</td><td>95.0%, 90.0%, or 85.0% platinum</td></tr><tr><td>Pd., Pall., 950Pd.</td><td>Palladium</td><td>The number is the palladium content in parts per thousand</td></tr><tr><td>550Pt.350Pd.50Ir.</td><td>Platinum alloy</td><td>Each platinum group metal is listed with its own number</td></tr><tr><td>10K, 14K, 18K, 585, 750</td><td>White gold</td><td>A gold alloy, marked in karats, not platinum or palladium</td></tr><tr><td>925, sterling</td><td>Silver</td><td>Sterling silver</td></tr></tbody></table><p>These marks follow the Federal Trade Commission’s Jewelry Guides, which name six platinum group metals: platinum, iridium, palladium, ruthenium, rhodium, and osmium.</p>`],
      ["When There Is No Stamp", `<p>Platinum and palladium are both white metals that do not tarnish the way silver does, and without a stamp they are hard to tell apart by eye. Platinum is the denser of the two, so a platinum ring feels heavier in the hand than a palladium ring of the same size, but feel is not a test.</p><p>Many white gold pieces are plated with rhodium, another platinum group metal, to make them look whiter. The plating does not make the piece platinum. At AG Refining, unmarked pieces are tested before any offer, and a piece that needs a lab assay is written on an intake ticket and paid when the result is back.</p>`],
      ["How Each Is Priced", `<ul><li><strong>Separate markets.</strong> Platinum and palladium each have their own market price per troy ounce, and the two do not move together. Benchmarks such as the LBMA Platinum and Palladium Price are used as reference points by the trade.</li><li><strong>Content.</strong> The price applies to the confirmed metal in the piece. A 950 piece holds more of the metal than an 850 piece of the same weight.</li><li><strong>Weight.</strong> A troy ounce is 31.1035 grams. Stones and other parts that are not metal are not part of the metal weight.</li><li><strong>Mixed alloys.</strong> Dental alloys can hold gold, silver, platinum, and palladium together, and are priced on what testing confirms.</li></ul><p>The prices shown on this website are market reference prices, not purchase offers. An offer is made after the material is weighed and its metal content is confirmed.</p>`],
      ["Coins and Bars", `<p>Bullion is the simplest case, because the weight and fineness are stamped on it. Under federal law the American Eagle palladium bullion coin weighs one troy ounce and is .9995 fine palladium. The United States Mint also issues platinum bullion coins. Bring coins and bars as they are, in their holders if they have them.</p>`],
      ["Selling Platinum or Palladium in Houston", `<p>AG Refining buys both metals in any form at 9125 Airport Blvd., Suite B-1, Houston, TX 77061, near Hobby Airport. We weigh the material in front of you. Bring a government-issued photo ID and call (281) 898-2719 before you visit. See the <a href="/platinum-buyer-houston">platinum page</a> and the <a href="/palladium-buyer-houston">palladium page</a>.</p>`]
    ],
    faqs: [
      ["Is palladium worth more than platinum?", "It depends on the day. Each metal has its own market price per troy ounce, and the two do not move together. The live prices on this website show both as market reference prices."],
      ["How do I know if my ring is platinum or white gold?", "Check the stamp. Platinum is marked Pt., Plat., or a number such as 950. White gold is marked in karats, such as 14K or 585. With no stamp, the piece needs to be tested."],
      ["What does 950 mean?", "950 parts per thousand, or 95.0%. 950Pt. is 95.0% platinum and 950Pd. is 95.0% palladium."],
      ["Do dental crowns contain platinum or palladium?", "Some do. Crowns, bridges, and lab scrap may contain gold, silver, platinum, or palladium, and are confirmed by testing. See our dental scrap page."]
    ],
    sources: [ftcPgm, ["FTC Jewelry Guides, 16 CFR 23.7, Disclosure of surface-layer application of rhodium", "https://www.ecfr.gov/current/title-16/chapter-I/subchapter-B/part-23/section-23.7"], ftcMixed, usCoins, lbmaPgm],
    related: ["platinum-buyer-houston", "palladium-buyer-houston", "gold-buyer-houston", "dental-scrap-buyer-houston", "guides/gold-karats-and-purity-marks"]
  }
];
