// My Margins on the owner dashboard: the owner's own Pay Them / I Get Back numbers, Larger Lots, the minimum,
// and Today / This Week. The math is the Buy Desk engine, unchanged; these tests pin what the owner sees.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MATERIALS, materialById, priceItem } from "../src/desk/pricing.mjs";
import { MARGIN_KEY, startingMargins, cleanMargins, ratesFor, priceWith, quantityFor, exampleFor, belowFloor, madeTotals } from "../src/owner/margins.mjs";
import { createBook, orderFromReceipt } from "../src/owner/book.mjs";
import { payChoices, backChoices, bigLotChoices, losesMoney, FLOOR_CHOICES } from "../src/owner/setup.mjs";

const MATS = MATERIALS.filter((m) => m.id !== "plated");
const sterling = materialById("sterling");
const lot = (grams) => ({ material: "sterling", unit: "g", purity: 0.925, amount: grams });
const SPOT = 31.5;

test("starting numbers are the catalog defaults, and price exactly as the engine does", () => {
  const mg = startingMargins(MATS);
  assert.equal(MARGIN_KEY, "agcalc:margins");
  assert.equal(mg.rates.plated, undefined, "silver plate is not an owner item");
  for (const m of MATS) assert.deepEqual(mg.rates[m.id], { pay: m.payout, back: m.recovery });
  assert.equal(mg.tiers.on, false); assert.deepEqual(mg.floor, { on: false, amount: 0 });
  for (const m of MATS.filter((x) => x.mode !== "coins")) {
    const item = { material: m.id, mode: m.mode, unit: m.unit, purity: m.purity, amount: 123.4 }, a = priceWith(m, item, SPOT, mg), b = priceItem(item, SPOT);
    assert.equal(a.offer, b.offer, m.id); assert.equal(a.spread, b.spread, m.id);
  }
});

test("500 g of sterling at $31.50 still pays $374.72 and makes $70", () => {
  const p = priceWith(sterling, lot(500), SPOT, startingMargins(MATS));
  assert.equal(p.offer, 374.72); assert.equal(Math.round(p.spread), 70);
  assert.equal(Math.round((p.spread / p.marketValue) * 100), 15, "he keeps 15% of the silver's value");
});

test("what he makes grows with the lot: ten times the weight is ten times the profit", () => {
  const mg = startingMargins(MATS);
  const small = priceWith(sterling, lot(500), SPOT, mg).spread, big = priceWith(sterling, lot(5000), SPOT, mg).spread;
  assert.ok(Math.abs(big - small * 10) <= 0.011, `${big} is 10x ${small} within a cent`);
  const huge = priceWith(sterling, lot(10000), 43.702, mg).spread;
  assert.ok(huge > 1900, `10 kg makes ${huge}, nowhere near a fixed number`);
});

test("changing Pay Them or I Get Back changes what he makes; reset returns to the starting numbers", () => {
  const mg = startingMargins(MATS), before = priceWith(sterling, lot(500), SPOT, mg);
  mg.rates.sterling.pay = 0.7;
  const less = priceWith(sterling, lot(500), SPOT, mg);
  assert.ok(less.offer < before.offer && less.spread > before.spread, "paying less makes more");
  mg.rates.sterling.back = 0.9;
  assert.ok(priceWith(sterling, lot(500), SPOT, mg).spread < less.spread, "getting less back makes less");
  assert.deepEqual(priceWith(sterling, lot(500), SPOT, startingMargins(MATS)), before, "reset");
});

test("Larger Lots off: one set of numbers at every weight", () => {
  const mg = startingMargins(MATS); mg.tiers.bands.sterling.over = { pay: 0.9, back: 0.95 };
  for (const g of [1, 500, 501, 50000]) assert.equal(ratesFor(sterling, lot(g), mg).band, "base");
});

test("Larger Lots on: turning it on changes nothing until a second set is typed", () => {
  const mg = startingMargins(MATS), before = priceWith(sterling, lot(5000), SPOT, mg).offer;
  mg.tiers.on = true;
  assert.equal(priceWith(sterling, lot(5000), SPOT, mg).offer, before);
});

test("Larger Lots on: over the cutoff uses the second set, and exactly the cutoff is still Up To", () => {
  const mg = startingMargins(MATS); mg.tiers.on = true; mg.tiers.bands.sterling = { cut: 500, over: { pay: 0.85, back: 0.95 } };
  assert.equal(ratesFor(sterling, lot(499), mg).band, "base");
  assert.equal(ratesFor(sterling, lot(500), mg).band, "base", "500 of Up To 500 is the first band");
  assert.equal(ratesFor(sterling, lot(500.1), mg).band, "over", "over means more than the cutoff");
  assert.equal(ratesFor(sterling, lot(500.1), mg).pay, 0.85);
  // the cutoff is in the item's usual unit, whatever unit the lot was weighed in
  assert.equal(ratesFor(sterling, { material: "sterling", unit: "lb", purity: 0.925, amount: 2 }, mg).band, "over", "2 lb is over 500 g");
  assert.equal(ratesFor(sterling, { material: "sterling", unit: "ozt", purity: 0.925, amount: 10 }, mg).band, "base", "10 ozt is under 500 g");
  const coins = materialById("coins"); mg.tiers.bands.coins = { cut: 100, over: { pay: 0.93, back: 0.98 } };
  assert.equal(quantityFor(coins, { material: "coins", mode: "coins", coin: "quarter90", byFace: true, amount: 30 }), 120, "$30 face in quarters is 120 coins");
  assert.equal(ratesFor(coins, { material: "coins", mode: "coins", coin: "quarter90", amount: 100 }, mg).band, "base");
  assert.equal(ratesFor(coins, { material: "coins", mode: "coins", coin: "quarter90", amount: 101 }, mg).band, "over");
  // the big-lot numbers pay more per gram and keep a smaller share
  const up = priceWith(sterling, lot(500), SPOT, mg), over = priceWith(sterling, lot(5000), SPOT, mg);
  assert.equal(Math.round((up.spread / up.marketValue) * 100), 15); assert.equal(Math.round((over.spread / over.marketValue) * 100), 10);
});

test("the minimum is a warning only: off says nothing, on warns below it, and the payout never moves", () => {
  const mg = startingMargins(MATS), p = priceWith(sterling, lot(100), SPOT, mg);
  assert.equal(belowFloor(mg, p.spread, true), false, "off");
  mg.floor = { on: true, amount: 0 };
  assert.equal(belowFloor(mg, p.spread, true), false, "on with no amount");
  mg.floor.amount = 25;
  assert.equal(belowFloor(mg, p.spread, true), true, `${p.spread} is under 25`);
  assert.equal(belowFloor(mg, 25, true), false, "exactly the minimum is fine");
  assert.equal(belowFloor(mg, p.spread, false), false, "nothing on the sale yet");
  assert.equal(priceWith(sterling, lot(100), SPOT, mg).offer, p.offer, "what he pays is unchanged");
});

test("stored settings are cleaned: bad values fall back to the starting numbers", () => {
  const mg = cleanMargins({ rates: { sterling: { pay: "0.82", back: 7 }, plated: { pay: 0.1, back: 0.2 }, coins: null }, tiers: { on: "yes", bands: { sterling: { cut: -4, over: { pay: 0.9 } } } }, floor: { on: true, amount: 99999 } }, MATS);
  assert.deepEqual(mg.rates.sterling, { pay: 0.82, back: 0.95 }); assert.equal(mg.rates.plated, undefined);
  assert.deepEqual(mg.rates.coins, { pay: 0.9, back: 0.98 });
  assert.equal(mg.tiers.on, false); assert.equal(mg.tiers.bands.sterling.cut, 500); assert.deepEqual(mg.tiers.bands.sterling.over, { pay: 0.9, back: 0.95 });
  assert.deepEqual(mg.floor, { on: true, amount: 1000 });
  assert.deepEqual(cleanMargins(null, MATS), startingMargins(MATS)); assert.deepEqual(cleanMargins("junk", MATS), startingMargins(MATS));
});

test("the example beside an item follows the percent and the silver price", () => {
  const mg = startingMargins(MATS), a = exampleFor(sterling, SPOT, mg);
  assert.equal(a.item.amount, 500); assert.equal(a.offer, 374.72);
  mg.rates.sterling.pay = 0.75;
  assert.ok(exampleFor(sterling, SPOT, mg).offer < a.offer);
  assert.ok(exampleFor(sterling, 40, startingMargins(MATS)).offer > a.offer);
});

test("Today and This Week: Chicago days, week starts Monday, summed from the receipts", () => {
  const r = (at, spread) => ({ no: 1, at, private: { spread } });
  // Wednesday Dec 2, 2026, 3 PM in Chicago
  const now = new Date("2026-12-02T21:00:00Z");
  const history = [
    r("2026-12-02T15:00:00Z", 70.26),       // today, 9 AM
    r("2026-12-03T04:30:00Z", 10),          // today, 10:30 PM Chicago (already Thursday in UTC)
    r("2026-12-01T18:00:00Z", 20),          // Tuesday
    r("2026-11-30T06:30:00Z", 5),           // Monday 12:30 AM Chicago
    r("2026-11-30T05:30:00Z", 1000),        // Sunday 11:30 PM Chicago: last week
    r("2026-11-25T18:00:00Z", 500),         // last week
    { no: 9, at: "2026-12-02T16:00:00Z" }   // an old receipt with no private numbers
  ];
  assert.deepEqual(madeTotals(history, now), { today: 80.26, week: 105.26, todaySales: 2, weekSales: 4 });
  assert.deepEqual(madeTotals([], now), { today: 0, week: 0, todaySales: 0, weekSales: 0 });
  // on a Monday the week is just today; on a Sunday it reaches back to Monday
  assert.equal(madeTotals(history, new Date("2026-11-30T18:00:00Z")).week, 5);
  assert.equal(madeTotals(history, new Date("2026-11-30T04:00:00Z")).week, 1500, "Sunday night still belongs to last week");
});

test("the customer book still keeps no margin: no private, spread, melt or return on a customer or in the CSV", () => {
  const data = new Map(), storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  const book = createBook(storage);
  const receipt = { no: 1001, at: "2026-12-02T15:00:00Z", paidBy: "Cash", total: 374.72, lines: [{ title: "Sterling Silver", purity: "Sterling .925", weight: "500 Grams", amount: 374.72 }], private: { melt: 468.4, ret: 444.98, spread: 70.26, pct: 0.15 } };
  book.save({ first: "Sample", last: "Customer", phone: "7135550101" }, orderFromReceipt(receipt));
  const stored = [...data.values()].join(" ") + book.exportCsv();
  for (const word of ["private", "spread", "melt", "70.26", "444.98", "Made"]) assert.equal(stored.includes(word), false, word);
});

test("owner files: the margin work keeps the house rules", () => {
  for (const f of ["margins.mjs", "margin.css", "setup.mjs", "setup.css", "home.css", "sale.mjs", "index.html", "owner.mjs"]) {
    const s = readFileSync(new URL(`../src/owner/${f}`, import.meta.url), "utf8");
    assert.equal(s.includes(String.fromCharCode(0x2014)), false, `${f}: no em dashes`);
    assert.equal(/class="[^"]*\b(pill|badge)\b/.test(s), false, `${f}: no pills or badges`);
    assert.equal(/\bstage\b/i.test(s), false, `${f}: no Stage`);
    assert.equal(s.includes("agdesk:"), false, `${f}: never touches the Buy Desk's own settings`);
  }
  const html = readFileSync(new URL("../src/owner/index.html", import.meta.url), "utf8"), sale = readFileSync(new URL("../src/owner/sale.mjs", import.meta.url), "utf8");
  const walk = readFileSync(new URL("../src/owner/setup.mjs", import.meta.url), "utf8");
  assert.match(walk, /Starting Numbers Only\. Jason Still Has To Confirm The Real Ones With You\./, "until he answers, the numbers are labeled as placeholders");
  for (const q of ["When You Buy This, You Pay About", "The Refiner Pays You About", "Set Other Items Too?", "Warn You On Small Sales?", "Pay More On Big Lots?", "Change My Answers"]) assert.ok(walk.includes(q), q);
  // plain words only: nothing he reads says recovery, melt, spread or margin
  const shown = [...walk.matchAll(/>([A-Z][A-Za-z ,.?'%:]+)</g), ...walk.matchAll(/"([A-Z][^"]*)"/g)].map((m) => m[1]).join(" | ") + " " + html.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ");
  assert.ok(shown.includes("Set Other Items Too?") && shown.includes("Hi Dennis"), "the check reads the words on screen");
  for (const jargon of ["Recovery", "Melt", "Spread", "Margin", "Basis Points"]) assert.equal(new RegExp(`\\b${jargon}`, "i").test(shown), false, `no "${jargon}" on screen`);
  assert.equal(html.includes('data-screen-panel="margins"') || html.includes("marginSheet"), false, "the settings screen is gone");
  // the receipt and the PDF never carry what he makes
  const pdf = readFileSync(new URL("../src/owner/pdf.mjs", import.meta.url), "utf8");
  assert.equal(/private|spread|You Make/.test(pdf), false, "the PDF has no margin");
  const from = sale.indexOf("function receiptHTML"), receipt = sale.slice(from, sale.indexOf("/* =====", from));
  assert.ok(receipt.length > 200); assert.equal(/private|spread|You Make/.test(receipt), false, "the printed receipt has no margin");
  const owner = readFileSync(new URL("../src/owner/owner.mjs", import.meta.url), "utf8");
  assert.match(owner, /One thank-you text with a review link\. Reply STOP to opt out\. Msg &amp; data rates may apply\.|One thank-you text with a review link\. Reply STOP to opt out\. Msg & data rates may apply\./, "the consent line is unchanged");
});

test("the walkthrough offers big choices around the starting number, and never lets a losing answer through", () => {
  assert.deepEqual(payChoices(sterling), [0.7, 0.75, 0.8, 0.85]);
  assert.deepEqual(backChoices(sterling), [0.9, 0.93, 0.95, 0.98]);
  for (const m of MATS) { assert.ok(payChoices(m).includes(m.payout), m.id); assert.ok(backChoices(m).includes(m.recovery), m.id); assert.ok([...payChoices(m), ...backChoices(m)].every((v) => v > 0 && v <= 1), m.id); }
  assert.deepEqual(FLOOR_CHOICES, [10, 20, 50]);
  // a big-lot choice is always more than he pays now and less than the refiner pays him
  assert.deepEqual(bigLotChoices(0.8, 0.95), [0.82, 0.85, 0.88]);
  assert.deepEqual(bigLotChoices(0.9, 0.95), [0.92], "choices that would lose money are not offered");
  assert.equal(losesMoney({ pay: 0.8, back: 0.95 }), false);
  assert.equal(losesMoney({ pay: 0.95, back: 0.95 }), true, "paying what the refiner pays makes nothing");
  assert.equal(losesMoney({ pay: 0.97, back: 0.95 }), true);
});

test("the settings remember whether he has been through the walkthrough", () => {
  assert.deepEqual(startingMargins(MATS).setup, { done: false });
  assert.deepEqual(cleanMargins({ setup: { done: true, at: "2026-11-29T20:00:00.000Z" } }, MATS).setup, { done: true, at: "2026-11-29T20:00:00.000Z" });
  assert.deepEqual(cleanMargins({ setup: { done: "yes" } }, MATS).setup, { done: false });
});
