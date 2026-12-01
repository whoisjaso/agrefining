// AG Refining owner dashboard: live spot prices in dollars per troy ounce, with an optional price Dennis sets himself.
// Order: the site's own /api/spot?metals=all (gold, silver, platinum, palladium with the day's change), then
// gold-api.com straight from the browser, one metal at a time. A price he sets himself always wins until he clears it.
import { METALS } from "./metals.mjs";

const LIVE_KEY = "agowner:prices", MANUAL_KEY = "agowner:manual";
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

let live = read(LIVE_KEY, {});            // { gold: { price, changePct, direction, at }, ... }
let manual = read(MANUAL_KEY, {});        // { gold: { price, at }, ... }
let status = "loading";                   // loading | live | stale | off
const listeners = new Set();
const tell = () => listeners.forEach((fn) => { try { fn(); } catch {} });

async function getJSON(url) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 6000);
  try { const r = await fetch(url, { cache: "no-store", signal: c.signal, headers: { Accept: "application/json" } }); if (!r.ok) throw new Error(r.status); return await r.json(); }
  finally { clearTimeout(t); }
}

export async function loadPrices() {
  let got = null;
  try { const d = await getJSON("/api/spot?metals=all"); if (d && d.metals && Object.keys(d.metals).length) got = d.metals; } catch {}
  if (!got) {
    // An older server answers /api/spot with silver only: fall back to gold-api.com per metal (no day's change).
    const each = await Promise.all(METALS.map(async (m) => { try { const d = await getJSON(`https://api.gold-api.com/price/${m.symbol}`); return d && d.price > 0 ? [m.id, { price: +d.price, changePct: null, direction: "flat", updatedAt: d.updatedAt }] : null; } catch { return null; } }));
    const ok = each.filter(Boolean); if (ok.length) got = Object.fromEntries(ok);
  }
  if (got) { const at = new Date().toISOString(); live = Object.fromEntries(Object.entries(got).map(([k, v]) => [k, { ...v, at }])); write(LIVE_KEY, live); status = "live"; }
  else status = Object.keys(live).length ? "stale" : "off";
  tell();
}

export const onPrices = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const priceStatus = () => status;
export const isManual = (metal) => Boolean(manual[metal]?.price > 0);
// The price used for buying: his own price when he set one, otherwise the live one.
export const spotFor = (metal) => (isManual(metal) ? manual[metal].price : live[metal]?.price) || 0;
export const spotAll = () => Object.fromEntries(METALS.map((m) => [m.id, spotFor(m.id)]));
export const liveInfo = (metal) => live[metal] || null;
export function setManual(metal, price) {
  const n = Math.round((Number(price) || 0) * 100) / 100;
  if (n > 0) manual[metal] = { price: n, at: new Date().toISOString() }; else delete manual[metal];
  write(MANUAL_KEY, manual); tell();
}
export const clearManual = () => { manual = {}; write(MANUAL_KEY, manual); tell(); };

// COMEX metals trade Sunday 5 PM to Friday 4 PM Central. Holidays are not handled.
export function marketClosed(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short", hour: "numeric", hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  const h = +p.hour % 24; return p.weekday === "Sat" || (p.weekday === "Sun" && h < 17) || (p.weekday === "Fri" && h >= 16);
}
