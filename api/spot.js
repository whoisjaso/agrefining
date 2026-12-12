// Live silver spot price for the Buy Desk, with ordered failover across public feeds.
// Responds with { price, bid, ask, source, updatedAt, fetchedAt } in USD per troy ounce.

const TIMEOUT_MS = 4500;
const MIN_PLAUSIBLE = 5;
const MAX_PLAUSIBLE = 500;

function plausible(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > MIN_PLAUSIBLE && n < MAX_PLAUSIBLE ? n : null;
}

async function getJson(url, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (AG Refining Buy Desk)" }
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

export const SOURCES = [
  {
    name: "gold-api",
    url: "https://api.gold-api.com/price/XAG",
    parse(data) {
      const price = plausible(data?.price);
      return price ? { price, updatedAt: data.updatedAt || null } : null;
    }
  },
  {
    name: "swissquote",
    url: "https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/XAG/USD",
    parse(data) {
      const quote = Array.isArray(data) ? data[0] : null;
      const prices = quote?.spreadProfilePrices?.[0];
      const bid = plausible(prices?.bid);
      const ask = plausible(prices?.ask);
      if (!bid || !ask) return null;
      return { price: (bid + ask) / 2, bid, ask, updatedAt: quote.ts ? new Date(quote.ts).toISOString() : null };
    }
  },
  {
    name: "comex",
    url: "https://query1.finance.yahoo.com/v8/finance/chart/SI=F?interval=1m&range=1d",
    parse(data) {
      const meta = data?.chart?.result?.[0]?.meta;
      const price = plausible(meta?.regularMarketPrice);
      return price ? { price, updatedAt: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null } : null;
    }
  }
];

export async function fetchSpot(fetchImpl = fetch, sources = SOURCES) {
  const errors = [];
  for (const source of sources) {
    try {
      const parsed = source.parse(await getJson(source.url, fetchImpl));
      if (parsed) {
        return {
          price: Math.round(parsed.price * 1000) / 1000,
          bid: parsed.bid ?? null,
          ask: parsed.ask ?? null,
          source: source.name,
          updatedAt: parsed.updatedAt,
          fetchedAt: new Date().toISOString()
        };
      }
      errors.push(`${source.name}: unparseable`);
    } catch (error) {
      errors.push(`${source.name}: ${error.message || "failed"}`);
    }
  }
  const failure = new Error("All silver price sources failed");
  failure.details = errors;
  throw failure;
}

// Gold, silver, platinum and palladium together, for the public price bar and the owner dashboard (?metals=all).
// Spot comes from gold-api.com; the day's change comes from the COMEX front-month futures (Yahoo), so the bar can
// show green when a metal is up and red when it is down. A metal whose change cannot be read shows no direction.
export const METALS = [
  { id: "gold", symbol: "XAU", future: "GC=F", min: 300, max: 20000 },
  { id: "silver", symbol: "XAG", future: "SI=F", min: 5, max: 500 },
  { id: "platinum", symbol: "XPT", future: "PL=F", min: 200, max: 10000 },
  { id: "palladium", symbol: "XPD", future: "PA=F", min: 200, max: 10000 }
];
const within = (value, m) => { const n = Number(value); return Number.isFinite(n) && n > m.min && n < m.max ? n : null; };

export async function fetchMetal(m, fetchImpl = fetch) {
  const [spotResult, futureResult] = await Promise.allSettled([
    getJson(`https://api.gold-api.com/price/${m.symbol}`, fetchImpl),
    getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(m.future)}?interval=1d&range=1d`, fetchImpl)
  ]);
  const meta = futureResult.status === "fulfilled" ? futureResult.value?.chart?.result?.[0]?.meta : null;
  let price = spotResult.status === "fulfilled" ? within(spotResult.value?.price, m) : null;
  const updatedAt = spotResult.status === "fulfilled" ? spotResult.value?.updatedAt || null : null;
  if (!price) price = within(meta?.regularMarketPrice, m);
  if (!price) return null;
  let changePct = meta?.regularMarketChangePercent == null ? NaN : Number(meta.regularMarketChangePercent);
  if (!Number.isFinite(changePct)) {
    const last = Number(meta?.regularMarketPrice), prev = Number(meta?.previousClose ?? meta?.chartPreviousClose);
    changePct = Number.isFinite(last) && Number.isFinite(prev) && prev > 0 ? (last - prev) / prev * 100 : null;
  }
  const pct = changePct == null ? null : Math.round(changePct * 100) / 100;
  return {
    price: Math.round(price * 100) / 100,
    changePct: pct,
    direction: pct == null ? "flat" : pct > 0 ? "up" : pct < 0 ? "down" : "flat",
    updatedAt
  };
}

export async function fetchAllMetals(fetchImpl = fetch, metals = METALS) {
  const results = await Promise.all(metals.map((m) => fetchMetal(m, fetchImpl).catch(() => null)));
  const out = {};
  metals.forEach((m, i) => { if (results[i]) out[m.id] = results[i]; });
  if (!Object.keys(out).length) throw new Error("All metal price sources failed");
  return { metals: out, unit: "USD per troy ounce", fetchedAt: new Date().toISOString() };
}

// Best effort only: kept in this instance's memory, so a fresh instance starts with none.
const STALE_LIMIT_MS = 12 * 60 * 60 * 1000;
let lastGoodMetals = null;
export function forgetLastGoodMetals() { lastGoodMetals = null; }

export default async function handler(req, res, options = {}) {
  res.setHeader("X-Robots-Tag", "noindex");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ message: "Use GET." });
  }
  if (String(req.query?.metals || "") === "all") {
    // The public price strip adds stale=ok: when every feed fails it may be given this instance's last good set,
    // clearly marked stale with its age, and never older than 12 hours. Without stale=ok nothing changes.
    const staleOk = String(req.query?.stale || "") === "ok";
    try {
      const all = await fetchAllMetals(options.fetchImpl || fetch);
      lastGoodMetals = { body: all, at: Date.now() };
      res.setHeader("Cache-Control", "public, max-age=0, s-maxage=30, stale-while-revalidate=60");
      return res.status(200).json(all);
    } catch {
      res.setHeader("Cache-Control", "no-store");
      const age = lastGoodMetals ? Date.now() - lastGoodMetals.at : Infinity;
      if (staleOk && age < STALE_LIMIT_MS) {
        return res.status(200).json({ ...lastGoodMetals.body, stale: true, ageSeconds: Math.round(age / 1000) });
      }
      return res.status(502).json({ message: "Live metal prices are unavailable." });
    }
  }
  try {
    const spot = await fetchSpot();
    // Shared 20s edge cache keeps every tablet on the same number without hammering the feeds.
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=20, stale-while-revalidate=40");
    return res.status(200).json(spot);
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ message: "Live silver price is unavailable.", details: error.details || [] });
  }
}
