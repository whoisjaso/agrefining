/* AG Refining owner dashboard: My Margins.
   The owner's own settings for what he pays and what he gets back, kept on his device under "agcalc:margins".
   All the math is still the Buy Desk engine (src/desk/pricing.mjs), used unchanged: this file only chooses which
   two percents to hand it for a line. It never reads or writes the Buy Desk's own saved settings.

   Pay Them    = share of melt paid to the seller (the engine's "payout").
   I Get Back  = share of melt the refinery returns (the engine's "recovery").
   You Make    = melt x (I Get Back - Pay Them). Never a typed dollar amount.

   The starting numbers are the engine's catalog defaults. They are placeholders, not Dennis's confirmed rates. */
import { MATERIALS, TROY_OZ_PER, coinById, priceItem } from "../desk/pricing.mjs";

export const MARGIN_KEY = "agcalc:margins";            // the full localStorage key
const START_CUT = { g: 500, dwt: 100, ozt: 25, lb: 10, count: 100 };       // placeholder cutoffs for Larger Lots
export const CUT_STEP = { g: 50, dwt: 10, ozt: 5, lb: 1, count: 10 };
export const UNIT_WORD = { g: "Grams", dwt: "Pennyweight", ozt: "Troy Ounces", lb: "Pounds", count: "Coins" };
const SAMPLE = { g: 500, dwt: 100, ozt: 25, lb: 10, count: 40 };           // the example lot shown beside each item
export const FLOOR_STEP = 5, FLOOR_MAX = 1000;

// Larger Lots are measured in the item's usual unit; coins are counted.
export const bandUnit = (m) => (m.mode === "coins" ? "count" : m.unit || "g");
const rate = (v, fallback) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 1 ? Math.round(n * 1000) / 1000 : fallback; };

export function startingMargins(mats = MATERIALS) {
  return {
    v: 1,
    rates: Object.fromEntries(mats.map((m) => [m.id, { pay: m.payout, back: m.recovery }])),
    // "over" is null until he sets it, which means "same as the main numbers": turning Larger Lots on changes nothing by itself.
    tiers: { on: false, bands: Object.fromEntries(mats.map((m) => [m.id, { cut: START_CUT[bandUnit(m)], over: null }])) },
    floor: { on: false, amount: 0 },
    setup: { done: false }                        // true once he has answered the walkthrough himself
  };
}

// Whatever is in storage, hand back a complete, safe settings object. Anything odd falls back to the starting number.
export function cleanMargins(raw, mats = MATERIALS) {
  const out = startingMargins(mats), r = raw && typeof raw === "object" ? raw : {};
  for (const m of mats) {
    const got = r.rates?.[m.id], band = r.tiers?.bands?.[m.id];
    out.rates[m.id] = { pay: rate(got?.pay, m.payout), back: rate(got?.back, m.recovery) };
    const cut = Number(band?.cut);
    out.tiers.bands[m.id] = {
      cut: Number.isFinite(cut) && cut > 0 ? cut : START_CUT[bandUnit(m)],
      over: band?.over && typeof band.over === "object" ? { pay: rate(band.over.pay, out.rates[m.id].pay), back: rate(band.over.back, out.rates[m.id].back) } : null
    };
  }
  out.tiers.on = r.tiers?.on === true;
  const amount = Number(r.floor?.amount);
  out.floor = { on: r.floor?.on === true, amount: Number.isFinite(amount) && amount > 0 ? Math.min(FLOOR_MAX, Math.round(amount * 100) / 100) : 0 };
  out.setup = r.setup?.done === true ? { done: true, at: typeof r.setup.at === "string" ? r.setup.at : null } : { done: false };
  return out;
}

// How much of the item this line is, in the unit Larger Lots are measured in.
export function quantityFor(m, item) {
  const amount = Number(item.amount) > 0 ? Number(item.amount) : 0;
  if (m.mode === "coins") { const coin = coinById(item.coin); return item.byFace && coin?.face > 0 ? amount / coin.face : amount; }
  return (amount * (TROY_OZ_PER[item.unit] || 0)) / TROY_OZ_PER[bandUnit(m)];
}

// The two percents for one line. With Larger Lots on, a lot OVER the cutoff uses the second set.
// A lot of exactly the cutoff is "Up To": "over" means strictly greater than the cutoff.
export function ratesFor(m, item, mg) {
  const base = mg.rates[m.id] || { pay: m.payout, back: m.recovery }, band = mg.tiers.bands[m.id];
  if (mg.tiers.on && band && quantityFor(m, item) > band.cut + 1e-9) return { ...(band.over || base), band: "over" };
  return { ...base, band: "base" };
}

// Price one line with the Buy Desk engine, handing it the owner's two percents for that line.
export function priceWith(m, item, spot, mg) {
  const r = ratesFor(m, item, mg);
  return { ...priceItem(item, spot, { payout: { [m.id]: r.pay }, recovery: { [m.id]: r.back }, rounding: "cents" }), band: r.band };
}

// The example lot shown beside an item: a fixed size for the main numbers, twice the cutoff for the larger-lot numbers.
export function sampleItem(m, mg, band = "base") {
  const unit = bandUnit(m), cut = mg.tiers.bands[m.id].cut;
  const amount = band === "over" ? cut * 2 : mg.tiers.on ? Math.min(SAMPLE[unit], cut) : SAMPLE[unit];
  return m.mode === "coins" ? { material: m.id, mode: "coins", coin: "quarter90", byFace: false, amount }
    : { material: m.id, mode: m.mode, unit, purity: m.purity, amount };
}

export const bandRates = (m, mg, band = "base") => (band === "over" ? mg.tiers.bands[m.id].over || mg.rates[m.id] : mg.rates[m.id]);
export function exampleFor(m, spot, mg, band = "base") {
  const item = sampleItem(m, mg, band), r = bandRates(m, mg, band);
  return { item, ...priceItem(item, spot, { payout: { [m.id]: r.pay }, recovery: { [m.id]: r.back }, rounding: "cents" }) };
}

// Minimum I Make: only a warning. It never changes what he pays.
export const belowFloor = (mg, spread, has) => !!has && mg.floor.on && mg.floor.amount > 0 && spread + 0.005 < mg.floor.amount;

// What he made today and this week (Monday to Sunday), by the shop's clock, from the saved receipts.
export function madeTotals(history, now = new Date(), tz = "America/Chicago") {
  const key = (d) => new Date(d).toLocaleDateString("en-CA", { timeZone: tz });
  const today = key(now);
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(now));
  const monday = new Date(Date.parse(`${today}T12:00:00Z`) - Math.max(0, weekday) * 864e5).toISOString().slice(0, 10);
  const out = { today: 0, week: 0, todaySales: 0, weekSales: 0 };
  for (const r of Array.isArray(history) ? history : []) {
    const made = Number(r?.private?.spread); if (!r?.at || !Number.isFinite(made)) continue;
    const k = key(r.at);
    if (k >= monday && k <= today) { out.week += made; out.weekSales += 1; }
    if (k === today) { out.today += made; out.todaySales += 1; }
  }
  out.today = Math.round(out.today * 100) / 100; out.week = Math.round(out.week * 100) / 100;
  return out;
}
