/* AG Refining owner dashboard: New Sale (the v3b silver calculator). Prices with the Buy Desk engine, imported unchanged. */
import { MATERIALS, COINS, UNIT_LABELS, materialById, coinById, roundCents, priceItem, formatMoney, formatNumber } from "../desk/pricing.mjs";
import { buildReceiptPdf } from "./pdf.mjs";
import { BIZ } from "./biz.mjs";

/* ===================== CONFIG (flag anything unconfirmed) ===================== */
const CONFIG = {
  REFRESH_MS: 10 * 60 * 1000,              // Jason: refresh market price every 10 minutes
  RECEIPT_START: 1001,                      // first receipt number on a new device; changeable in History > Settings
  RECEIPT_PREFIX: "AG-",                    // used in file names and History ("AG-1042"); receipts show "No. 1042"
  EXCLUDE_MATERIALS: ["plated"],            // Dennis does not buy silver-plated items
  ENABLE_STAGE_MODE: false,                 // Hidden by default. Jason does not know what Stage meant (t154u). Set true to restore Adeola's Stage 1-5 (10%-50%).
  STAGE_DIVISOR: 10,                        // Adeola: stage 1 = 10% ... stage 5 = 50%
  SHOW_GOLD_REFERENCE: true,                // gold price in Owner View only, reference only, never on a receipt
  HISTORY_MAX: 200,
  TZ: "America/Chicago"
};
// Price sources, in order: the site's own /api/spot (server failover: gold-api.com, then Swissquote, then COMEX
// futures), then gold-api.com straight from the browser (free, no key, CORS open) if /api/spot cannot be reached.
const SILVER_SOURCES = [
  { name: "AG Refining Feed", url: "/api/spot", parse: d => d && d.price > 0 ? { price: +d.price, at: d.updatedAt || d.fetchedAt, via: d.source } : null },
  { name: "gold-api.com", url: "https://api.gold-api.com/price/XAG", parse: d => d && d.price > 0 ? { price: +d.price, at: d.updatedAt, via: "gold-api" } : null }
];
const GOLD_SOURCES = [
  { name: "gold-api.com", url: "https://api.gold-api.com/price/XAU", parse: d => d && d.price > 0 ? { price: +d.price, at: d.updatedAt, via: "gold-api" } : null }
];

/* ===================== helpers ===================== */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const store = { get(k, d) { try { const v = localStorage.getItem("agcalc:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
                set(k, v) { try { localStorage.setItem("agcalc:" + k, JSON.stringify(v)); } catch {} } };
const money = v => formatMoney(v);
const money0 = v => formatMoney(v, { cents: v % 1 !== 0 });
const pct = v => `${(v * 100).toFixed(1).replace(/\.0$/, "")}%`;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tTime = d => new Date(d).toLocaleTimeString("en-US", { timeZone: CONFIG.TZ, hour: "numeric", minute: "2-digit" });
const tTimeZ = d => new Date(d).toLocaleTimeString("en-US", { timeZone: CONFIG.TZ, hour: "numeric", minute: "2-digit", timeZoneName: "short" });
const tDate = d => new Date(d).toLocaleDateString("en-US", { timeZone: CONFIG.TZ, month: "long", day: "numeric", year: "numeric" });
const tShort = d => new Date(d).toLocaleDateString("en-US", { timeZone: CONFIG.TZ, month: "short", day: "numeric" });
const title = s => String(s).replace(/\b([a-z])/g, (m, c) => c.toUpperCase());
function countTo(el, to, fmt = money) {
  if (!el) return; const from = el._v ?? to; el._v = to; cancelAnimationFrame(el._raf);
  if (reduce || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), dur = 480;
  const step = now => { const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(from + (to - from) * e); if (p < 1) el._raf = requestAnimationFrame(step); };
  el._raf = requestAnimationFrame(step);
}

/* ===================== materials (from the Buy Desk engine) ===================== */
const MATS = MATERIALS.filter(m => !CONFIG.EXCLUDE_MATERIALS.includes(m.id));
const img = p => p;
const UNITS = [["g", "Grams"], ["dwt", "Pennyweight"], ["ozt", "Troy Oz"], ["lb", "Pounds"]];
const purityText = (m, p) => (m.purities?.find(([v]) => v === p)?.[1] || "").replace(/\s*\(est\.\)/, "");

/* ===================== state ===================== */
const blankDraft = () => ({ material: null, purity: null, unit: "g", coin: null, byFace: false, amount: "", mode: "rate", price: "", stage: 3, target: "amount" });
let S = {
  view: store.get("view", "owner"), step: 1, customer: "", paidBy: "", items: [], lock: null, draft: blankDraft(),
  opts: store.get("opts", { spot: true, sig: true, paper: "letter" }), paid: null, confirming: false
};
let market = { silver: store.get("silver", null), gold: store.get("gold", null), status: "loading", manual: null, checkedAt: null };
const undo = [];
const snap = () => JSON.parse(JSON.stringify({ customer: S.customer, items: S.items, lock: S.lock, paid: S.paid, paidBy: S.paidBy }));

/* ===================== pricing ===================== */
const spotNow = () => market.manual?.price || market.silver?.price || 0;
const spotUsed = () => S.lock?.price || spotNow();
function priceDraft(d, spot) {
  const m = materialById(d.material); if (!m) return null;
  const item = { material: m.id, mode: m.mode, unit: d.unit, purity: d.purity, coin: d.coin, byFace: d.byFace, amount: parseFloat(d.amount) || 0 };
  const base = priceItem(item, spot);                       // Buy Desk rate
  let offer = base.offer, rateNote;
  if (d.mode === "price") { offer = roundCents(parseFloat(d.price) || 0); rateNote = "Your typed price"; }
  else if (d.mode === "stage") { offer = roundCents(base.marketValue * d.stage / CONFIG.STAGE_DIVISOR); rateNote = `Stage ${d.stage}: ${d.stage * 100 / CONFIG.STAGE_DIVISOR}% of market value (Adeola's stages, unconfirmed)`; }
  else rateNote = `Our rate: ${Math.round(base.payoutRate * 100)}% of market value`;
  const spread = roundCents(base.expectedReturn - offer);
  return { item, m, fine: base.fine, melt: base.marketValue, ret: base.expectedReturn, offer, spread, spreadPct: base.expectedReturn > 0 ? spread / base.expectedReturn : 0,
           defSpread: base.spread, defPct: base.expectedReturn > 0 ? base.spread / base.expectedReturn : 0, rateNote, payoutRate: base.marketValue > 0 ? offer / base.marketValue : 0 };
}
// Color: green at or above the Buy Desk's own default margin for that material, amber if below it but still positive, red at zero or a loss.
const tone = (spread, defSpread, has) => !has ? "none" : spread <= 0 ? "loss" : spread + 0.005 < defSpread ? "thin" : "good";
function describe(line) {
  const it = line.item, m = materialById(it.material);
  if (it.mode === "coins") { const c = coinById(it.coin); const n = it.amount;
    return { title: title(c?.label || "Silver Coins"), purity: c?.id === "eagle" ? "Fine .999" : /\d+$/.test(c?.id || "") ? c.id.match(/\d+$/)[0] + "% Silver" : "Silver",
             weight: it.byFace ? `${money(n)} Face` : `${formatNumber(n, 0)} ${n === 1 ? "Coin" : "Coins"}` }; }
  return { title: title(m.name), purity: purityText(m, it.purity), weight: `${formatNumber(it.amount, it.unit === "lb" || it.unit === "ozt" ? 2 : 1)} ${title(UNIT_LABELS[it.unit])}` };
}
function totals() {
  const t = S.items.reduce((a, l) => ({ pay: a.pay + l.offer, melt: a.melt + l.melt, ret: a.ret + l.ret, def: a.def + l.defSpread }), { pay: 0, melt: 0, ret: 0, def: 0 });
  t.pay = roundCents(t.pay); t.spread = roundCents(t.ret - t.pay); t.pctv = t.ret > 0 ? t.spread / t.ret : 0; return t;
}
function repriceAll(spot) {      // used when Dennis taps "Use New Price"
  S.items = S.items.map(l => { const p = priceDraft(l.draft, spot); return { ...l, ...p, item: p.item }; });
}

/* ===================== market ===================== */
async function getJSON(url) { const c = new AbortController(); const t = setTimeout(() => c.abort(), 6000);
  try { const r = await fetch(url, { cache: "no-store", signal: c.signal, headers: { Accept: "application/json" } }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); } }
async function fromSources(list) { for (const s of list) { try { const p = s.parse(await getJSON(s.url)); if (p) return { ...p, source: s.name, fetchedAt: new Date().toISOString() }; } catch {} } return null; }
function marketClosed(d = new Date()) {   // COMEX/OTC silver: closed Fri 4 PM to Sun 5 PM Central (holidays not handled)
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: CONFIG.TZ, weekday: "short", hour: "numeric", hour12: false }).formatToParts(d).map(x => [x.type, x.value]));
  const h = +p.hour % 24; return p.weekday === "Sat" || (p.weekday === "Sun" && h < 17) || (p.weekday === "Fri" && h >= 16);
}
async function loadMarket() {
  market.status = market.silver ? market.status : "loading"; paintMarket();
  const [s, g] = await Promise.all([fromSources(SILVER_SOURCES), CONFIG.SHOW_GOLD_REFERENCE ? fromSources(GOLD_SOURCES) : null]);
  market.checkedAt = new Date().toISOString();
  if (s) { market.silver = s; store.set("silver", s); market.status = marketClosed() ? "closed" : "live"; }
  else market.status = market.silver ? "stale" : "off";
  if (g) { market.gold = g; store.set("gold", g); }
  if (market.manual) market.status = "manual";
  paintMarket(); render();
}
function paintMarket() {
  const b = $("#marketBtn"); b.dataset.state = market.status;
  const sp = spotNow();
  $("#mPrice").textContent = sp ? `${money(sp)}/oz` : "Unavailable";
  const at = market.manual?.at || market.silver?.fetchedAt;
  $("#mTime").textContent = market.status === "manual" ? "Entered By Hand" : market.status === "off" ? "Tap To Enter" :
    market.status === "stale" ? `Last Known · ${tTime(at)}` : market.status === "closed" ? `Markets Closed · ${tTime(at)}` : market.status === "loading" ? "Checking" : `Updated ${tTime(at)}`;
  if (!$("#marketSheet").hidden) paintMarketSheet();
  document.dispatchEvent(new CustomEvent("ag:market", { detail: { market, spot: spotNow() } }));
}
function paintMarketSheet() {
  const s = market.silver, g = market.gold, sp = spotNow();
  const statusLine = { live: "Live", closed: "Markets are closed for the weekend. This is the last trading price.", stale: "Could not reach the price feed. Showing the last known price.", off: "No price yet. Enter today's price by hand below.", manual: "Using the price you entered by hand.", loading: "Checking…" }[market.status];
  $("#marketBody").innerHTML = `
    <div class="mk">
      <div class="mk-row"><div><span>Silver, Per Troy Ounce</span><br><b class="num">${sp ? money(sp) : "-"}</b></div><span>${s ? `Updated ${tTimeZ(s.fetchedAt)}<br>${esc(s.source)}${s.via && s.via !== "gold-api" ? " · " + esc(s.via) : ""}` : ""}</span></div>
      ${g && S.view === "owner" ? `<div class="mk-row"><div><span>Gold, Per Troy Ounce <em class="private">Reference Only</em></span><br><b class="num">${money(g.price)}</b></div><span>Owner View only.<br>Never shown on a receipt.</span></div>` : ""}
    </div>
    <p class="mk-note">${statusLine} The price checks itself every 10 minutes.${S.lock ? ` This customer's items are priced at ${money(S.lock.price)} (locked at ${tTime(S.lock.at)}).` : ""}</p>
    <div class="actions"><button class="button button-primary big" type="button" id="mkRefresh">Check Price Now</button></div>
    <div class="owner-only settings"><label class="field" for="mkManual">Enter Silver Price By Hand</label>
      <div class="row"><div style="flex:1"><input class="input" id="mkManual" inputmode="decimal" placeholder="${sp ? sp.toFixed(2) : "0.00"}" value="${market.manual ? market.manual.price : ""}"></div>
      <button class="button button-secondary big" type="button" id="mkUse">Use</button>${market.manual ? `<button class="button button-secondary big" type="button" id="mkClear">Use Live</button>` : ""}</div></div>`;
  $("#mkRefresh").onclick = () => loadMarket();
  $("#mkUse").onclick = () => { const v = parseFloat($("#mkManual").value); if (v > 5 && v < 500) { market.manual = { price: v, at: new Date().toISOString() }; market.status = "manual"; paintMarket(); render(); toast(`Silver set to ${money(v)} by hand`); } };
  if ($("#mkClear")) $("#mkClear").onclick = () => { market.manual = null; loadMarket(); };
}

/* ===================== receipt numbers ===================== */
const nextNo = () => store.get("next", CONFIG.RECEIPT_START);
function takeNo() { const n = nextNo(); store.set("next", n + 1); return n; }

/* ===================== record (customer-facing data only) ===================== */
function buildRecord(no, at) {
  const t = totals();
  return {
    no, at: at || new Date().toISOString(), customer: S.customer.trim() || "Walk-In Customer", paidBy: S.paidBy || "",
    lines: S.items.map(l => ({ ...describe(l), amount: l.offer })), total: t.pay,
    spot: S.opts.spot && spotUsed() ? { price: spotUsed(), at: S.lock?.at || market.silver?.fetchedAt || new Date().toISOString() } : null,
    sig: S.opts.sig, paid: !!S.paid,
    private: { melt: t.melt, ret: t.ret, spread: t.spread, pct: t.pctv }   // Owner View only, never printed
  };
}

/* ===================== receipt HTML (same layout the PDF draws) ===================== */
function receiptHTML(r, kind = "letter") {
  const rows = r.lines.length ? r.lines.map((l, i) => `<tr data-i="${i}"><td>${esc(l.title)}</td><td class="sm">${esc(l.purity)}</td><td class="sm">${esc(l.weight)}</td><td class="num">${money(l.amount)}</td></tr>`).join("")
    : `<tr class="placeholder"><td colspan="4">Items appear here as you add them.</td></tr>`;
  return `<article class="rc ${kind === "thermal" ? "thermal" : ""}">
    <div class="rc-top">
      <div><div class="rc-brand"><img src="/assets/ag-mark-path.svg" alt=""><b>AG Refining</b></div>
        <div class="rc-addr">${BIZ.street}<br>${BIZ.city}<br>${BIZ.phone} · ${BIZ.site}</div></div>
      <div class="rc-no"><span class="lbl">Receipt No.</span><strong class="num">${r.no}</strong></div>
    </div>
    <hr class="rule">
    <h3 class="rc-title">Purchase Receipt</h3>
    <div class="meta">
      <div><span class="lbl">Seller</span><span>${esc(r.customer)}</span></div>
      <div><span class="lbl">Date</span><span>${tDate(r.at)}</span></div>
      <div><span class="lbl">Time</span><span>${tTimeZ(r.at)}</span></div>
      <div><span class="lbl">Paid By</span><span>${esc(r.paidBy) || "Not Noted"}</span></div>
    </div>
    <table><thead><tr><th>Item</th><th>Purity</th><th>Weight</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="total"><span class="lbl">Total Paid</span><strong class="num" data-total>${money(r.total)}</strong></div>
    <div class="paidline ${r.paid ? "on" : ""}"><i>✓</i>Paid In Full</div>
    ${r.spot ? `<p class="spot">Silver market price at time of purchase: ${money(r.spot.price)} per troy ounce, ${tTimeZ(r.spot.at)}.</p>` : ""}
    ${r.sig ? `<div class="sig"><div>Seller Signature</div><div>For AG Refining</div></div>` : ""}
    <p class="thanks">Thank You For Selling With Us.</p>
    <div class="foot"><span>AG Refining · Houston, Texas</span><span>${BIZ.site} · ${BIZ.phone}</span></div>
  </article>`;
}
let lastRows = 0;
function paintReceipt() {
  const r = buildRecord(S.paid?.no || nextNo(), S.paid?.at);
  $("#receiptHost").innerHTML = receiptHTML(r, S.opts.paper);
  const rows = $$("#receiptHost tbody tr[data-i]");
  if (rows.length > lastRows) rows.slice(lastRows).forEach(tr => tr.classList.add("new"));
  lastRows = rows.length;
}

/* ===================== rendering ===================== */
function setStep(n) {
  if (S.paid && n < 4) return toast("This receipt is paid. Start the next customer to begin again.");
  S.step = n; document.body.dataset.step = n; S.confirming = false; render();
  window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
}
function render() {
  document.body.dataset.view = S.view;
  $("#viewBtn").setAttribute("aria-checked", String(S.view === "owner"));
  $("#viewBtn .vt-text").textContent = "Owner View";
  $$("#steps button").forEach(b => { const n = +b.dataset.go; b.setAttribute("aria-current", n === S.step ? "step" : "false");
    b.classList.toggle("done", n < S.step && (n !== 2 || S.items.length > 0) || (S.paid && n < 4)); });
  renderMoved(); renderStep2(); renderReview(); renderPay(); paintReceipt();
}
function renderMoved() {
  const b = $("#moved"), live = spotNow();
  const show = S.view === "owner" && S.lock && !S.paid && live && Math.abs(live - S.lock.price) >= 0.005;
  b.hidden = !show; if (!show) return;
  b.innerHTML = `<span>Market moved to <b>${money(live)}</b>. These items use ${money(S.lock.price)} from ${tTime(S.lock.at)}.</span><button class="button button-secondary" type="button" id="useNew">Use New Price</button>`;
  $("#useNew").onclick = () => { pushUndo("Prices updated"); S.lock = { price: live, at: market.manual?.at || market.silver?.fetchedAt }; repriceAll(live); render(); };
}
function renderTiles() {
  $("#tiles").innerHTML = MATS.map(m => `<button type="button" class="tile" data-mat="${m.id}"><img src="${img(m.image)}" alt="" loading="lazy"><strong>${esc(title(m.name))}</strong><small>${esc(m.note)}</small></button>`).join("");
  $$("#tiles .tile").forEach(t => t.onclick = () => pickMaterial(t.dataset.mat));
}
function pickMaterial(id) {
  const m = materialById(id), d = blankDraft(); d.material = id; d.mode = S.draft.mode && S.view === "owner" ? "rate" : "rate";
  if (m.mode === "coins") { d.coin = "quarter90"; } else { d.unit = m.unit; d.purity = m.purity; }
  S.draft = d; render();
}
function renderStep2() {
  const d = S.draft, m = d.material && materialById(d.material);
  $("#pick").hidden = !!m; $("#build").hidden = !m;
  const t = totals();
  $("#soFar").hidden = !S.items.length;
  $("#soFar").innerHTML = `<span>${S.items.length} ${S.items.length === 1 ? "item" : "items"} so far · <b class="num">${money(t.pay)}</b></span><button class="button button-primary big" type="button" id="soFarNext">Next: Review</button>`;
  if ($("#soFarNext")) $("#soFarNext").onclick = () => setStep(3);
  if (!m) return;
  $("#bTitle").textContent = title(m.name);
  if (!CONFIG.ENABLE_STAGE_MODE && d.mode === "stage") { d.mode = "rate"; if (d.target === "price") d.target = "amount"; }
  const coins = m.mode === "coins";
  $("#purityBox").hidden = coins || !m.purities; $("#unitBox").hidden = coins; $("#coinBox").hidden = !coins;
  if (!coins && m.purities) $("#purities").innerHTML = m.purities.map(([v, l]) => `<button type="button" data-pur="${v}" aria-pressed="${v === d.purity}">${esc(l)}</button>`).join("");
  if (coins) {
    $("#coins").innerHTML = COINS.map(c => `<button type="button" data-coin="${c.id}" aria-pressed="${c.id === d.coin}">${esc(title(c.short))}</button>`).join("");
    const c = coinById(d.coin); $("#coinMode").hidden = !c?.face; if (!c?.face) d.byFace = false;
    $$("#coinMode button").forEach(b => b.setAttribute("aria-pressed", String((b.dataset.cm === "face") === d.byFace)));
  } else $("#units").innerHTML = UNITS.map(([u, l]) => `<button type="button" data-unit="${u}" aria-pressed="${u === d.unit}">${l}</button>`).join("");
  $$("#modes button").forEach(b => { b.setAttribute("aria-pressed", String(b.dataset.mode === d.mode)); if (b.dataset.mode === "stage") b.hidden = !CONFIG.ENABLE_STAGE_MODE; });
  $("#stages").hidden = d.mode !== "stage";
  $("#stages").innerHTML = [1, 2, 3, 4, 5].map(s => `<button type="button" data-stage="${s}" aria-pressed="${s === d.stage}">${s}</button>`).join("");
  // displays
  const lbl = coins ? (d.byFace ? "Face Value" : "How Many Coins") : "Weight";
  $("#dAmountLabel").textContent = lbl;
  $("#dAmountVal").textContent = (coins && d.byFace ? "$" : "") + (d.amount || "0");
  $("#dAmountUnit").textContent = coins ? (d.byFace ? "face value in dollars" : (coinById(d.coin)?.label || "")) : UNIT_LABELS[d.unit];
  $("#dPrice").hidden = d.mode !== "price" || S.view !== "owner";
  if (S.view !== "owner" && d.target === "price") d.target = "amount";
  $("#dPriceVal").textContent = "$" + (d.price || "0");
  $("#dAmount").classList.toggle("active", d.target === "amount"); $("#dPrice").classList.toggle("active", d.target === "price");
  // readout
  const sp = spotUsed(), p = priceDraft(d, sp), has = (parseFloat(d.amount) || 0) > 0;
  countTo($("#rPay"), p && has ? p.offer : 0);
  countTo($("#rMelt"), p && has ? p.melt : 0); countTo($("#rReturn"), p && has ? p.ret : 0); countTo($("#rMargin"), p && has ? p.spread : 0);
  $("#rMarginPct").textContent = p && has && p.ret > 0 ? `(${pct(p.spreadPct)})` : "";
  $("#rMarginRow").dataset.tone = tone(p?.spread || 0, p?.defSpread || 0, p && has && sp > 0);
  $("#rRateNote").textContent = !sp ? "No market price yet. Tap the price at the top to enter one." : `${p.rateNote}. Refinery estimate ${Math.round((p.ret / (p.melt || 1)) * 100)}%. Silver ${money(sp)}${S.lock ? " (locked " + tTime(S.lock.at) + ")" : ""}.`;
  $("#addItem").disabled = !(has && p && p.offer > 0);
  $("#addItem").textContent = has && p?.offer > 0 ? `Add To Receipt · ${money(p.offer)}` : "Add To Receipt";
}
function renderReview() {
  const ul = $("#review");
  ul.innerHTML = S.items.length ? S.items.map((l, i) => { const d = describe(l), tn = tone(l.spread, l.defSpread, l.ret > 0);
    return `<li><div><div class="t">${esc(d.title)}</div><div class="d">${esc([d.purity, d.weight].filter(Boolean).join(" · "))}</div></div>
      <div class="a num">${money(l.offer)}</div>
      <button class="rm" type="button" data-rm="${i}">Remove</button>
      <span class="m owner-only" data-tone="${tn}">Margin ${money(l.spread)}${l.ret > 0 ? " · " + pct(l.spreadPct) : ""}</span></li>`; }).join("")
    : `<li><span class="empty">No items yet. Tap Add Another Item.</span></li>`;
  $$("#review [data-rm]").forEach(b => b.onclick = () => { pushUndo("Item removed"); S.items.splice(+b.dataset.rm, 1); if (!S.items.length) S.lock = null; render(); });
  const t = totals();
  countTo($("#tPay"), t.pay); countTo($("#tMelt"), t.melt); countTo($("#tReturn"), t.ret); countTo($("#tMargin"), t.spread);
  $("#tMarginPct").textContent = t.ret > 0 ? `(${pct(t.pctv)})` : "";
  $("#tMarginRow").dataset.tone = tone(t.spread, t.def, t.ret > 0);
  $("#toPay").disabled = !S.items.length;
}
function renderPay() {
  const t = totals();
  $("#payForm").hidden = !!S.paid; $("#done").hidden = !S.paid;
  $$("#paidBy button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.p === S.paidBy)));
  $$("#paper button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.paper === S.opts.paper)));
  $("#optSpot").checked = S.opts.spot; $("#optSig").checked = S.opts.sig;
  $("#payBtn").textContent = `Pay Customer · ${money(t.pay)}`; $("#payBtn").disabled = !S.items.length;
  $("#confirm").hidden = !S.confirming; $("#payActions").hidden = S.confirming;
  $("#confirmText").textContent = `Pay ${money(t.pay)} to ${S.customer.trim() || "this customer"}${S.paidBy ? " by " + S.paidBy.toLowerCase() : ""}?`;
  if (S.paid) { $("#doneAmt").textContent = money(S.paid.total); $("#doneSub").textContent = `Receipt No. ${S.paid.no} is saved. Print it or download it below.`; }
}

/* ===================== number pad ===================== */
function key(k) {
  const d = S.draft; if (!d.material) return;
  const f = d.target === "price" ? "price" : "amount"; let v = d[f];
  const intOnly = f === "amount" && materialById(d.material).mode === "coins" && !d.byFace;
  if (k === "back") v = v.slice(0, -1);
  else if (k === ".") { if (!intOnly && !v.includes(".")) v = (v || "0") + "."; }
  else if (/\d/.test(k)) { if (v === "0") v = ""; const dec = v.split(".")[1]; if (!(dec && dec.length >= (f === "price" ? 2 : 3)) && v.replace(".", "").length < 8) v += k; }
  d[f] = v; renderStep2();
}

/* ===================== actions ===================== */
function pushUndo(label) { undo.push(snap()); if (undo.length > 30) undo.shift(); toast(label, true); }
function doUndo() { const s = undo.pop(); if (!s) return; if (S.paid && !s.paid) { const h = store.get("history", []); if (h[0]?.no === S.paid.no) { h.shift(); store.set("history", h); store.set("next", S.paid.no); } }
  Object.assign(S, s); if (S.step === 4 && !S.paid) S.confirming = false; hideToast(); render(); }
let toastTimer;
function toast(text, canUndo = false) { $("#toastText").textContent = text; $("#toastUndo").hidden = !canUndo; $("#toast").hidden = false;
  $("#toast").style.animation = "none"; void $("#toast").offsetWidth; $("#toast").style.animation = ""; clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, canUndo ? 7000 : 3500); }
function hideToast() { $("#toast").hidden = true; }
function addItem() {
  const d = S.draft, sp = spotUsed(); const p = priceDraft(d, sp); if (!p || p.offer <= 0) return;
  pushUndo(`${describe(p).title} added · ${money(p.offer)}`);
  if (!S.lock && sp) S.lock = { price: sp, at: market.manual?.at || market.silver?.fetchedAt || new Date().toISOString() };
  S.items.push({ ...p, draft: { ...d } });
  S.draft = blankDraft(); render();
}
function pay() {
  pushUndo("Payment recorded");
  const no = takeNo(), r = buildRecord(no); r.paid = true; S.paid = { no, at: r.at, total: r.total };
  const h = store.get("history", []); h.unshift(r); store.set("history", h.slice(0, CONFIG.HISTORY_MAX));
  S.confirming = false; render();
  document.dispatchEvent(new CustomEvent("ag:paid", { detail: r }));
}
function current() { const r = buildRecord(S.paid?.no || nextNo(), S.paid?.at); r.paid = !!S.paid; return r; }
function doPrint(r, kind) {
  $("#page-size").textContent = kind === "thermal" ? "@page{size:80mm auto;margin:0}" : "@page{size:letter;margin:0}";
  $("#printHost").innerHTML = receiptHTML(r, kind);
  const imgEl = $("#printHost img"); const go = () => window.print();
  imgEl && !imgEl.complete ? imgEl.addEventListener("load", go, { once: true }) : go();
}
function doPdf(r, kind) {
  const blob = buildReceiptPdf(r, kind); const url = URL.createObjectURL(blob); const a = document.createElement("a");
  a.href = url; a.download = `Receipt-${CONFIG.RECEIPT_PREFIX}${r.no}${kind === "thermal" ? "-80mm" : ""}.pdf`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function newCustomer() { S = { ...S, step: 1, customer: "", paidBy: "", items: [], lock: null, draft: blankDraft(), paid: null, confirming: false }; undo.length = 0; lastRows = 0; $("#customer").value = ""; hideToast(); setStep(1); }

/* ===================== history ===================== */
function openHistory() {
  const h = store.get("history", []);
  $("#historyBody").innerHTML = (h.length ? `<ul class="hist">${h.map((r, i) => `<li><div><div class="no">No. ${r.no}</div><div class="who">${esc(r.customer)} · ${tShort(r.at)}, ${tTime(r.at)}${S.view === "owner" && r.private ? ` · <span class="owner-only">Margin ${money(r.private.spread)}</span>` : ""}</div></div>
      <div class="amt num">${money(r.total)}</div><div class="hist-actions"><button class="button button-secondary" type="button" data-open="${i}">Reprint</button>${r.customerId ? `<button class="button button-secondary" type="button" data-customer="${esc(r.customerId)}">Customer</button>` : `<button class="button button-secondary" type="button" data-save-receipt="${i}">Save Customer</button>`}</div></li>`).join("")}</ul>`
    : `<p class="mk-note">No receipts yet. Paid receipts are saved here on this device.</p>`) +
    `<div class="settings owner-only"><label class="field" for="startNo">Next Receipt Number</label><div class="row"><div style="flex:1"><input class="input" id="startNo" inputmode="numeric" value="${nextNo()}"></div><button class="button button-secondary big" type="button" id="saveNo">Save</button></div>
     <p class="mk-note">Receipts are numbered on this device and saved only here. Clearing the browser clears them.</p></div>`;
  $$("#historyBody [data-open]").forEach(b => b.onclick = () => openReprint(h[+b.dataset.open]));
  $("#saveNo").onclick = () => { const v = parseInt($("#startNo").value, 10); if (v > 0) { store.set("next", v); toast(`Next receipt is No. ${v}`); render(); } };
}
let reprintRec = null;
function openReprint(r) { reprintRec = r; $("#reprintTitle").textContent = `Receipt No. ${r.no}`; $("#reprintHost").innerHTML = receiptHTML(r, S.opts.paper); $("#reprintSheet").hidden = false; }

/* ===================== wire up ===================== */
renderTiles();
$$("[data-go]").forEach(b => b.addEventListener("click", () => setStep(+b.dataset.go)));
$("#customer").addEventListener("input", e => { S.customer = e.target.value; paintReceipt(); });
$("#customer").addEventListener("keydown", e => { if (e.key === "Enter") setStep(2); });
$("#walkIn").onclick = () => { S.customer = ""; $("#customer").value = ""; setStep(2); };
function toggleView(){ S.view = S.view === "owner" ? "customer" : "owner"; store.set("view", S.view); render(); if (!$("#marketSheet").hidden) paintMarketSheet(); toast(S.view === "owner" ? "Owner View: only you see the margins" : "Customer View: margins hidden"); }
$("#viewBtn").onclick = toggleView;
$("#toCustomer").onclick = toggleView;
$("#marketBtn").onclick = () => { paintMarketSheet(); $("#marketSheet").hidden = false; };
$$(".sheet").forEach(s => s.addEventListener("click", e => { if (e.target === s || e.target.closest("[data-close]")) s.hidden = true; }));
$("#changeMat").onclick = () => { S.draft = blankDraft(); render(); };
$("#build").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return; const d = S.draft;
  if (b.dataset.pur) d.purity = +b.dataset.pur;
  else if (b.dataset.unit) d.unit = b.dataset.unit;
  else if (b.dataset.coin) { d.coin = b.dataset.coin; }
  else if (b.dataset.cm) { d.byFace = b.dataset.cm === "face"; d.amount = ""; }
  else if (b.dataset.mode) { d.mode = b.dataset.mode; d.target = d.mode === "price" ? "price" : "amount"; }
  else if (b.dataset.stage) d.stage = +b.dataset.stage;
  else if (b.dataset.target) d.target = b.dataset.target;
  else if (b.dataset.k) return key(b.dataset.k);
  else return;
  renderStep2();
});
$("#addItem").onclick = addItem;
document.addEventListener("keydown", e => {
  if (document.body.dataset.screen !== "sale") return;
  if (S.step !== 2 || !S.draft.material || e.target.matches("input")) return;
  if (/^[0-9.]$/.test(e.key)) key(e.key); else if (e.key === "Backspace") key("back"); else if (e.key === "Enter" && !$("#addItem").disabled) addItem();
});
$("#paidBy").onclick = e => { const b = e.target.closest("button"); if (b) { S.paidBy = S.paidBy === b.dataset.p ? "" : b.dataset.p; render(); } };
$("#paper").onclick = e => { const b = e.target.closest("button"); if (b) { S.opts.paper = b.dataset.paper; store.set("opts", S.opts); render(); } };
$("#optSpot").onchange = e => { S.opts.spot = e.target.checked; store.set("opts", S.opts); render(); };
$("#optSig").onchange = e => { S.opts.sig = e.target.checked; store.set("opts", S.opts); render(); };
$("#payBtn").onclick = () => { S.confirming = true; render(); };
$("#confirmNo").onclick = () => { S.confirming = false; render(); };
$("#confirmYes").onclick = pay;
$("#printBtn").onclick = () => doPrint(current(), S.opts.paper);
$("#pdfBtn").onclick = () => doPdf(current(), S.opts.paper);
$("#rpPrint").onclick = () => reprintRec && doPrint(reprintRec, S.opts.paper);
$("#rpPdf").onclick = () => reprintRec && doPdf(reprintRec, S.opts.paper);
$("#nextCustomer").onclick = newCustomer;
$("#toastUndo").onclick = doUndo;
document.addEventListener("visibilitychange", () => { if (!document.hidden && (!market.checkedAt || Date.now() - new Date(market.checkedAt) > CONFIG.REFRESH_MS)) loadMarket(); });

render(); paintMarket(); loadMarket(); setInterval(loadMarket, CONFIG.REFRESH_MS);
function linkReceipt(no, customerId) {   // remember which customer a saved receipt belongs to
  const h = store.get("history", []); const r = h.find(x => x.no === no); if (r) { r.customerId = customerId; store.set("history", h); }
}
const receiptHistory = () => store.get("history", []);
window.__ag = { S, market, setStep, openHistory, openReprint, toast, history: receiptHistory, linkReceipt, newCustomer, loadMarket, spotNow, toggleView, pickMaterial, key, addItem, pay, current, buildReceiptPdf: (r, k) => buildReceiptPdf(r, k), render, get state() { return S; } };
