// AG Refining owner dashboard: what Dennis buys and how a payout is worked out.
// Everything is bought by weight. Market value = troy ounces of pure metal x the spot price per troy ounce.
// The payout is that market value times the percentage Dennis sets on the last screen before paying.
// Pure functions only, so Node tests can check the math.

export const GRAMS_PER_OZT = 31.1034768;
export const UNITS = [
  { id: "g", label: "Grams", short: "g", grams: 1 },
  { id: "dwt", label: "Pennyweight", short: "dwt", grams: 1.55517384 },
  { id: "ozt", label: "Troy Ounces", short: "ozt", grams: GRAMS_PER_OZT },
  { id: "lb", label: "Pounds", short: "lb", grams: 453.59237 }
];
export const unitById = (id) => UNITS.find((u) => u.id === id) || UNITS[0];

export const METALS = [
  { id: "gold", label: "Gold", symbol: "XAU" },
  { id: "silver", label: "Silver", symbol: "XAG" },
  { id: "platinum", label: "Platinum", symbol: "XPT" },
  { id: "palladium", label: "Palladium", symbol: "XPD" }
];
export const metalById = (id) => METALS.find((m) => m.id === id) || null;

// Silver oxide batteries are bought by the pound, the way the trade does it: today's silver price per troy ounce is read as
// dollars per pound, he keeps a flat amount of every pound, and the customer gets the rest. At $40.00/oz a pound is $40.00:
// he keeps $10.00 and pays $30.00. This is where the amount he keeps starts; he can change it on each sale.
export const BATTERY_KEEP = 10;
export const GRAMS_PER_LB = 453.59237;

// Purity types, in the order Dennis sees them. The fraction is the share of pure metal.
export const PURITIES = [
  { id: "au24", metal: "gold", label: "24K Gold", fine: 0.999 },
  { id: "au22", metal: "gold", label: "22K Gold", fine: 0.9167 },
  { id: "au18", metal: "gold", label: "18K Gold", fine: 0.750 },
  { id: "au14", metal: "gold", label: "14K Gold", fine: 0.585 },
  { id: "au10", metal: "gold", label: "10K Gold", fine: 0.417 },
  { id: "ag999", metal: "silver", label: "Fine Silver .999", fine: 0.999 },
  { id: "ag925", metal: "silver", label: "Sterling .925", fine: 0.925 },
  { id: "ag900", metal: "silver", label: "Coin Silver .900", fine: 0.900 },
  { id: "ag800", metal: "silver", label: "Silver .800", fine: 0.800 },
  // names: the item names itself, so it skips What Is It? and goes to Weight. byPound: priced by batteryPrice, never by purity.
  { id: "agbattery", metal: "silver", label: "Silver Oxide", fine: null, names: "Silver Oxide Battery", byPound: true },
  { id: "pt950", metal: "platinum", label: "Platinum .950", fine: 0.950 },
  { id: "pt999", metal: "platinum", label: "Platinum .999", fine: 0.999 },
  { id: "pd950", metal: "palladium", label: "Palladium .950", fine: 0.950 },
  { id: "pd999", metal: "palladium", label: "Palladium .999", fine: 0.999 }
];
export const purityById = (id) => PURITIES.find((p) => p.id === id) || null;

// Coin presets: a count of coins fills in the weight (standard gross weights) and the purity. Both stay editable.
export const COINS = [
  { id: "dime90", label: "Dime, 90%", metal: "silver", fine: 0.900, grams: 2.50, purityLabel: "Coin Silver .900" },
  { id: "quarter90", label: "Quarter, 90%", metal: "silver", fine: 0.900, grams: 6.25, purityLabel: "Coin Silver .900" },
  { id: "half90", label: "Half Dollar, 90%", metal: "silver", fine: 0.900, grams: 12.50, purityLabel: "Coin Silver .900" },
  { id: "dollar90", label: "Silver Dollar, 90%", metal: "silver", fine: 0.900, grams: 26.73, purityLabel: "Coin Silver .900" },
  { id: "half40", label: "Kennedy Half, 40%", metal: "silver", fine: 0.400, grams: 11.50, purityLabel: "Silver .400" },
  { id: "warnickel", label: "War Nickel, 35%", metal: "silver", fine: 0.350, grams: 5.00, purityLabel: "Silver .350" },
  { id: "silvereagle", label: "Silver Eagle, 1 oz", metal: "silver", fine: 0.999, grams: 31.103, purityLabel: "Fine Silver .999" },
  { id: "goldeagle1", label: "Gold Eagle, 1 oz", metal: "gold", fine: 0.9167, grams: 33.931, purityLabel: "22K Gold" },
  { id: "goldmaple1", label: "Gold Maple Leaf, 1 oz", metal: "gold", fine: 0.9999, grams: 31.103, purityLabel: "24K Gold .9999" },
  { id: "pteagle1", label: "Platinum Eagle, 1 oz", metal: "platinum", fine: 0.9995, grams: 31.120, purityLabel: "Platinum .9995" }
];
export const coinById = (id) => COINS.find((c) => c.id === id) || null;

export const toGrams = (amount, unit) => (Number(amount) || 0) * unitById(unit).grams;
export const roundCents = (v) => Math.round((Number(v) || 0) * 100) / 100;

// Custom silver travels in the same purity field as a preset, including on saved tickets.
export function silverPurity(value) {
  const raw = String(value).trim().replace(",", ".");
  if (!/^(?:0?\.\d{1,4}|1(?:\.0{1,4})?)$/.test(raw) || Number(raw) <= 0) return null;
  return "silver:" + Number(raw).toFixed(Math.max(3, raw.split(".")[1]?.length || 0)).replace(/^0/, "");
}

// Jeweler sweeps are bench and floor sweepings: mixed metal with no stamp to read. They always go to the lab, and the
// lab's percent of each metal is what prices them. Returns { gold: 4.2, ... }, or null when it does not add up.
export function cleanAssay(raw) {
  const out = {};
  for (const m of METALS) {
    const text = String(raw?.[m.id] ?? "").trim().replace(",", ".");
    if (!text) continue;
    if (!/^(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
    if (Number(text) > 0) out[m.id] = Number(text);
  }
  const total = Object.values(out).reduce((a, v) => a + v, 0);
  return total > 0 && total <= 100 + 1e-9 ? out : null;
}

// What one item is made of, wherever its purity came from: a purity type, a coin preset, or nothing yet (To Be Determined).
export function fineOf(item) {
  if (item.tbd) return null;
  if (item.coin) { const c = coinById(item.coin); return c ? { metal: c.metal, fine: c.fine, label: c.purityLabel } : null; }
  if (item.metal === "silver" && item.purity?.startsWith?.("silver:")) {
    const value = item.purity.slice(7);
    if (silverPurity(value)) return { metal: "silver", fine: Number(value), label: "Silver " + value };
    return null;
  }
  const p = purityById(item.purity);
  return p ? { metal: p.metal, fine: p.fine, label: p.label } : null;
}

// Every metal in one item. Sweeps can hold several; everything else holds one.
export function partsOf(item) {
  if (item.metal === "sweeps") {
    const assay = item.tbd ? null : cleanAssay(item.assay);
    return assay ? METALS.filter((m) => assay[m.id]).map((m) => ({ metal: m.id, fine: assay[m.id] / 100, label: `${m.label} ${assay[m.id]}%` })) : [];
  }
  const f = fineOf(item);
  return f ? [f] : [];
}

// Market value of one item at the given spot prices ($ per troy ounce, keyed by metal id).
export function marketValue(item, spot) {
  if (isByPound(item)) return roundCents(pounds(item) * roundCents(spot?.silver));
  const ounces = toGrams(item.amount, item.unit) / GRAMS_PER_OZT;
  return roundCents(partsOf(item).reduce((a, p) => a + ounces * p.fine * (Number(spot?.[p.metal]) || 0), 0));
}

export const clampPct = (p) => Math.min(100, Math.max(1, Math.round((Number(p) || 0) * 10) / 10));

// One pound of batteries, in dollars: the price, what he keeps (own is his amount for this sale) and what the customer gets.
// He can never keep more than the whole price, so a low silver price pays nothing rather than less than nothing.
export const isByPound = (item) => !item.tbd && !item.coin && !!purityById(item.purity)?.byPound;
const pounds = (item) => toGrams(item.amount, item.unit) / GRAMS_PER_LB;
export function batteryPrice(silver, own = null) {
  const price = Math.max(0, roundCents(silver)), keep = Math.min(price, Math.max(0, roundCents(own ?? BATTERY_KEEP)));
  return { price, keep, pays: roundCents(price - keep) };
}

// The whole ticket. Batteries pay by the pound. Every other line pays its market value times its percentage (one percentage for the ticket unless a line has its own).
export function priceTicket(items, spot, pct, keepLb = null) {
  const lines = items.map((item) => {
    const value = marketValue(item, spot);
    if (isByPound(item)) { const perLb = batteryPrice(spot?.silver, keepLb).pays; return { item, value, perLb, pay: roundCents(pounds(item) * perLb) }; }
    const linePct = clampPct(item.pct ?? pct);
    return { item, value, pct: linePct, pay: roundCents(value * linePct / 100) };
  });
  const value = roundCents(lines.reduce((a, l) => a + l.value, 0));
  const pay = roundCents(lines.reduce((a, l) => a + l.pay, 0));
  return { lines, value, pay, margin: roundCents(value - pay), ready: items.length > 0 && items.every((i) => !i.tbd && partsOf(i).length > 0 && toGrams(i.amount, i.unit) > 0) };
}

export const money = (v) => (Number(v) || 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
export const perOz = (v) => `${money(v)}/oz`;
export const formatWeight = (amount, unit) => {
  const u = unitById(unit), n = Number(amount) || 0;
  return `${n.toLocaleString("en-US", { maximumFractionDigits: u.id === "g" ? 2 : 3 })} ${u.label}`;
};

// How an item reads on the screen and the receipt: what it is, how pure, how heavy.
export function describeItem(item, perLb = 0) {
  const sweeps = item.metal === "sweeps", f = fineOf(item), coin = item.coin ? coinById(item.coin) : null;
  const what = (item.description || "").trim() || coin?.label || (sweeps ? "Jeweler Sweeps" : f ? f.label : "Item");
  return {
    title: what,
    purity: item.tbd ? (sweeps ? "To Be Determined" : `${metalById(item.metal)?.label || "Metal"}, To Be Determined`) : sweeps ? partsOf(item).map((p) => p.label).join(", ") : f ? f.label : "",
    weight: formatWeight(item.amount, item.unit) + (coin && item.count ? ` (${item.count} ${item.count === 1 ? "Coin" : "Coins"})` : "") + (perLb > 0 ? ` at ${money(perLb)}/lb` : "")
  };
}
