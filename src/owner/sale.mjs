/* AG Refining owner dashboard: the one-screen sale. Prices with the Buy Desk engine, imported unchanged.
   Three numbered steps on one screen: what they are selling, how much it weighs, pay them.
   Sterling silver in grams is the default, so the usual sale is: type the weight, tap Pay Them, tap Print Receipt. */
import { MATERIALS, COINS, UNIT_LABELS, materialById, coinById, roundCents, priceItem, formatMoney, formatNumber } from "../desk/pricing.mjs";
import { buildReceiptPdf } from "./pdf.mjs";
import { BIZ } from "./biz.mjs";
import { icon } from "./icons.mjs";
import { art } from "./art.mjs";
import { cleanMargins, startingMargins, priceWith, exampleFor, bandRates, bandUnit, belowFloor, madeTotals, CUT_STEP, UNIT_WORD, FLOOR_STEP, FLOOR_MAX } from "./margins.mjs";
import { guideInit, guideUpdate, guideSaleDone, guideReplay, guideOn, guideDebug } from "./guide.mjs";

/* ===================== CONFIG ===================== */
const CONFIG = {
  REFRESH_MS: 10 * 60 * 1000,              // refresh the silver price every 10 minutes
  RECEIPT_START: 1001,                      // first receipt number on a new device; changeable under More > Receipts
  RECEIPT_PREFIX: "AG-",                    // used in file names ("AG-1042"); receipts show "No. 1042"
  EXCLUDE_MATERIALS: ["plated"],            // Dennis does not buy silver-plated items
  DEFAULT_MATERIAL: "sterling",             // the usual sale: sterling silver, in grams
  HISTORY_MAX: 200,
  TZ: "America/Chicago"
};
// Price sources, in order: the site's own /api/spot (server failover), then gold-api.com straight from the browser.
const SILVER_SOURCES = [
  { name: "AG Refining Feed", url: "/api/spot", parse: d => d && d.price > 0 ? { price: +d.price, at: d.updatedAt || d.fetchedAt, via: d.source } : null },
  { name: "gold-api.com", url: "https://api.gold-api.com/price/XAG", parse: d => d && d.price > 0 ? { price: +d.price, at: d.updatedAt, via: "gold-api" } : null }
];

/* ===================== helpers ===================== */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const store = { get(k, d) { try { const v = localStorage.getItem("agcalc:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
                set(k, v) { try { localStorage.setItem("agcalc:" + k, JSON.stringify(v)); } catch {} } };
const money = v => formatMoney(v);
const money0 = v => formatMoney(v, { cents: false });
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tTime = d => new Date(d).toLocaleTimeString("en-US", { timeZone: CONFIG.TZ, hour: "numeric", minute: "2-digit" });
const tTimeZ = d => new Date(d).toLocaleTimeString("en-US", { timeZone: CONFIG.TZ, hour: "numeric", minute: "2-digit", timeZoneName: "short" });
const tDate = d => new Date(d).toLocaleDateString("en-US", { timeZone: CONFIG.TZ, month: "long", day: "numeric", year: "numeric" });
const tShort = d => new Date(d).toLocaleDateString("en-US", { timeZone: CONFIG.TZ, month: "short", day: "numeric" });
const title = s => String(s).replace(/\b([a-z])/g, (m, c) => c.toUpperCase());

/* ===================== materials (from the Buy Desk engine) ===================== */
const MATS = MATERIALS.filter(m => !CONFIG.EXCLUDE_MATERIALS.includes(m.id));
const UNITS = [["g", "Grams"], ["dwt", "Pennyweight"], ["ozt", "Troy Ounces"], ["lb", "Pounds"]];
const purityText = (m, p) => (m.purities?.find(([v]) => v === p)?.[1] || "").replace(/\s*\(est\.\)/, "");

/* ===================== state ===================== */
const draftFor = id => {
  const m = materialById(id);
  return { material: id, unit: m.unit || "g", purity: m.purity, coin: m.mode === "coins" ? "quarter90" : null, byFace: false, amount: "", override: "" };
};
const freshState = () => ({ items: [], lock: null, draft: draftFor(CONFIG.DEFAULT_MATERIAL), name: "", paidBy: "Cash", paid: null, step: "pick" });
const S = {
  view: store.get("view", "owner"), ...freshState(),
  opts: { spot: true, sig: true, ...store.get("opts", {}) }          // the receipt shows the silver price and a signature line, as before
};
let MG = cleanMargins(store.get("margins", null), MATS);            // My Margins: his own Pay Them / I Get Back numbers
let market = { silver: store.get("silver", null), status: "loading", manual: null, checkedAt: null };

/* ===================== pricing ===================== */
const spotNow = () => market.manual?.price || market.silver?.price || 0;
const spotUsed = () => S.lock?.price || spotNow();
function priceDraft(d, spot) {
  const m = materialById(d.material); if (!m) return null;
  const item = { material: m.id, mode: m.mode, unit: d.unit, purity: d.purity, coin: d.coin, byFace: d.byFace, amount: parseFloat(d.amount) || 0 };
  const base = priceWith(m, item, spot, MG);                // the Buy Desk engine, with his My Margins numbers
  const custom = parseFloat(d.override) > 0;
  const offer = custom ? roundCents(parseFloat(d.override)) : base.offer;
  const spread = roundCents(base.expectedReturn - offer);
  return { item, m, melt: base.marketValue, ret: base.expectedReturn, offer, spread, defSpread: base.spread, custom };
}
// Green at or above the Buy Desk's own margin for that material, amber below it but positive, red at zero or a loss.
const tone = (spread, defSpread, has) => !has ? "none" : spread <= 0 ? "loss" : spread + 0.005 < defSpread ? "thin" : "good";
function describe(line) {
  const it = line.item, m = materialById(it.material);
  if (it.mode === "coins") { const c = coinById(it.coin); const n = it.amount;
    return { title: title(c?.label || "Silver Coins"), purity: c?.id === "eagle" ? "Fine .999" : /\d+$/.test(c?.id || "") ? c.id.match(/\d+$/)[0] + "% Silver" : "Silver",
             weight: it.byFace ? `${money(n)} Face` : `${formatNumber(n, 0)} ${n === 1 ? "Coin" : "Coins"}` }; }
  return { title: title(m.name), purity: purityText(m, it.purity), weight: `${formatNumber(it.amount, it.unit === "lb" || it.unit === "ozt" ? 2 : 1)} ${title(UNIT_LABELS[it.unit])}` };
}
const draftHas = () => (parseFloat(S.draft.amount) || 0) > 0;
const draftLine = () => draftHas() ? priceDraft(S.draft, spotUsed()) : null;
function allLines() { const d = draftLine(); return d && d.offer > 0 ? [...S.items, { ...d, draft: { ...S.draft } }] : S.items; }
function totals(lines = allLines()) {
  const t = lines.reduce((a, l) => ({ pay: a.pay + l.offer, melt: a.melt + l.melt, ret: a.ret + l.ret, def: a.def + l.defSpread }), { pay: 0, melt: 0, ret: 0, def: 0 });
  t.pay = roundCents(t.pay); t.spread = roundCents(t.ret - t.pay); t.pctv = t.ret > 0 ? t.spread / t.ret : 0; return t;
}
function repriceAll(spot) {      // used when Dennis taps "Use New Price"
  S.items = S.items.map(l => { const p = priceDraft(l.draft, spot); return { ...l, ...p, item: p.item }; });
}
function lockIfNeeded() {
  const sp = spotNow();
  if (!S.lock && sp) S.lock = { price: sp, at: market.manual?.at || market.silver?.fetchedAt || new Date().toISOString() };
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
  const s = await fromSources(SILVER_SOURCES);
  market.checkedAt = new Date().toISOString();
  if (s) { market.silver = s; store.set("silver", s); market.status = marketClosed() ? "closed" : "live"; }
  else market.status = market.silver ? "stale" : "off";
  if (market.manual) market.status = "manual";
  paintMarket(); render();
}
// The market block on the Pick screen: one picture, one or two words, and the price. Closed is a gold block with a moon
// that he cannot miss; open is a calm green mark. The longer explanation lives in the Silver Price sheet.
const MARKET_WORD = { live: "Market Open", closed: "Market Closed", stale: "Last Price", manual: "Your Price", off: "Set Price", loading: "Checking" };
const MARKET_IC = {
  live: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="#256a43"/><path d="M14 25l7 7 13-15" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  closed: '<svg viewBox="0 0 48 48"><path d="M33 5a20 20 0 1 0 10 31A17 17 0 0 1 33 5z" fill="#102a43"/><circle cx="37" cy="11" r="2.4" fill="#102a43"/><circle cx="43" cy="20" r="1.7" fill="#102a43"/></svg>',
  other: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="none" stroke="#102a43" stroke-width="4"/><path d="M24 12v13l8 5" fill="none" stroke="#102a43" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
function paintMarket() {
  const sp = spotNow(), at = market.manual?.at || market.silver?.fetchedAt, st = market.status;
  $("#marketWord").textContent = MARKET_WORD[st] || "Checking";
  $("#silverText").textContent = sp && st !== "off" && st !== "loading" ? `${money(sp)} / oz` : "";
  if ($("#marketIc").dataset.for !== st) { $("#marketIc").dataset.for = st; $("#marketIc").innerHTML = MARKET_IC[st] || MARKET_IC.other; }
  $("#silverLine").dataset.state = st; $("#silverLine").title = at ? `Updated ${tTime(at)}` : "";
  $("#payClosed").hidden = st !== "closed";
  if (!$("#silverSheet").hidden) paintSilverSheet();
  document.dispatchEvent(new CustomEvent("ag:market", { detail: { market, spot: spotNow() } }));
}
function paintSilverSheet() {
  const s = market.silver, sp = spotNow();
  const statusLine = { live: "Live", closed: "Market Closed", stale: "Last Known Price", off: "No Price Yet", manual: "Your Price", loading: "Checking" }[market.status];
  $("#silverBody").innerHTML = `
    <div class="mk-big"><b class="num">${sp ? money(sp) : "-"}</b><span>${statusLine}${s ? ` · ${tTime(s.fetchedAt)}` : ""}</span>${S.lock ? `<span>This Sale: ${money(S.lock.price)}</span>` : ""}</div>
    <div class="actions"><button class="button button-primary big" type="button" id="mkRefresh">${icon("refresh")}Refresh</button></div>
    <div class="settings"><label class="field" for="mkManual">Set Price</label>
      <div class="row"><div style="flex:1"><input class="input" id="mkManual" inputmode="decimal" placeholder="${sp ? sp.toFixed(2) : "0.00"}" value="${market.manual ? market.manual.price : ""}"></div>
      <button class="button button-secondary big" type="button" id="mkUse">Use</button>${market.manual ? `<button class="button button-secondary big" type="button" id="mkClear">Use Live</button>` : ""}</div></div>`;
  $("#mkRefresh").onclick = () => loadMarket();
  $("#mkUse").onclick = () => { const v = parseFloat($("#mkManual").value); if (v > 5 && v < 500) { market.manual = { price: v, at: new Date().toISOString() }; market.status = "manual"; paintMarket(); render(); toast(`Silver ${money(v)}`); } };
  if ($("#mkClear")) $("#mkClear").onclick = () => { market.manual = null; loadMarket(); };
}

/* ===================== receipt numbers ===================== */
const nextNo = () => store.get("next", CONFIG.RECEIPT_START);
function takeNo() { const n = nextNo(); store.set("next", n + 1); return n; }

/* ===================== record (customer-facing data only) ===================== */
function buildRecord(no, at, lines = allLines()) {
  const t = totals(lines);
  return {
    no, at: at || new Date().toISOString(), customer: S.name.trim() || "Walk-In Customer", paidBy: S.paidBy || "",
    lines: lines.map(l => ({ ...describe(l), amount: l.offer })), total: t.pay,
    spot: S.opts.spot && spotUsed() ? { price: spotUsed(), at: S.lock?.at || market.silver?.fetchedAt || new Date().toISOString() } : null,
    sig: S.opts.sig, paid: !!S.paid,
    private: { melt: t.melt, ret: t.ret, spread: t.spread, pct: t.pctv }   // Owner View only, never printed
  };
}

/* ===================== receipt HTML (same layout the PDF draws) ===================== */
function receiptHTML(r, kind = "letter") {
  const rows = r.lines.length ? r.lines.map((l, i) => `<tr data-i="${i}"><td>${esc(l.title)}</td><td class="sm">${esc(l.purity)}</td><td class="sm">${esc(l.weight)}</td><td class="num">${money(l.amount)}</td></tr>`).join("")
    : `<tr class="placeholder"><td colspan="4">No items.</td></tr>`;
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

/* ===================== rendering ===================== */
// One or two words under each picture. Display only: the pricing engine and the receipt wording are untouched.
const TILE_LABEL = { sterling: "Sterling", coins: "Coins", bullion: "Bars", scrap: "Scrap", industrial: "Industrial", solder: "Solder", lab: "Lab", dental: "Dental", batteries: "Batteries", xray: "X-Ray Film" };
const QUICK = ["sterling", "coins", "bullion", "scrap"];                 // the four on the sale screen; the rest sit behind More
const COIN_TILE = { dime90: ["Dime", "To 1964"], quarter90: ["Quarter", "To 1964"], half90: ["Half Dollar", "To 1964"], half40: ["Half Dollar", "1965 To 1970"],
  dollar90: ["Silver Dollar", "Morgan, Peace"], nickel35: ["War Nickel", "1942 To 1945"], eagle: ["1 Oz Round", "Silver Eagle"] };
const tile = (id, attrs, pressed, label, note = "") => `<button class="v-tile" type="button" ${attrs} aria-pressed="${pressed}">${art(id)}<span>${esc(label)}</span>${note ? `<small>${esc(note)}</small>` : ""}</button>`;
function whatText() {
  const d = S.draft, m = materialById(d.material);
  if (m.mode === "coins") return { name: "Silver Coins" };
  return { name: title(m.name) };
}
function amountText() {
  const d = S.draft, m = materialById(d.material), a = d.amount || "0";
  if (m.mode === "coins") return d.byFace ? { q: "Face Value", val: "$" + a, unit: "Face Value" } : { q: "Coins", val: a, unit: title(coinById(d.coin)?.short?.replace(/^90% /, "") || "coins") };
  return { q: "Weight", val: a, unit: title(UNIT_LABELS[d.unit]) };
}
function paintQuick() {
  const id = draftHas() ? S.draft.material : "", other = !!id && !QUICK.includes(id);   // nothing is marked until something is weighed
  $("#quick").innerHTML = QUICK.map(q => tile(q, `data-mat="${q}"`, q === id, TILE_LABEL[q])).join("")
    + tile(other ? id : "more", `id="changeWhat"`, other, other ? TILE_LABEL[id] || "More" : "More");
}
// One job per screen: pick, weigh, pay. The paid screen comes after.
function setStep(step) {
  if (S.paid) return;
  if (step === "pay" && !(totals().pay > 0)) step = draftHas() ? "pay" : "weigh";
  const changed = S.step !== step; S.step = step; closeSheets(); render();
  if (changed) window.scrollTo(0, 0);
}
function goBack() {
  if (S.step === "pay") return setStep(draftHas() ? "weigh" : "pick");
  if (S.step === "weigh") return setStep("pick");
  if (S.items.length) setStep("pay");                       // adding one more item: Back returns to the amount
}
function render() { renderNow(); guideUpdate(); }
function renderNow() {
  document.body.dataset.view = S.view;
  const owner = S.view === "owner", paid = !!S.paid;
  document.body.dataset.phase = paid ? "paid" : "entry";
  document.body.dataset.step = paid ? "paid" : S.step;
  $("#entry").hidden = paid; $("#paid").hidden = !paid;
  $("#viewBtn").setAttribute("aria-checked", owner ? "true" : "false");
  $("#backBtn").hidden = paid || (S.step === "pick" && !S.items.length);
  if (paid) return renderPaid();
  $$("[data-step-panel]").forEach(el => { el.hidden = el.dataset.stepPanel !== S.step; });

  const w = whatText(), a = amountText(), d = S.draft;
  $("#whatName").textContent = w.name; paintQuick();
  // the picked item, as a picture with its name, above the number he is typing
  const coinsNow = materialById(d.material).mode === "coins";
  const heroId = coinsNow ? d.coin : d.material;
  if ($("#heroArt").dataset.id !== heroId) { $("#heroArt").dataset.id = heroId; $("#heroArt").innerHTML = art(heroId); $("#amtArt").innerHTML = art(heroId); }
  $("#heroName").textContent = coinsNow ? (COIN_TILE[d.coin] || [w.name])[0] : w.name;
  $("#howQ").textContent = a.q; $("#amtVal").textContent = a.val; $("#amtVal").dataset.long = String(a.val.length >= 5); $("#amtVal").style.setProperty("--n", String(Math.max(1, a.val.length))); $("#amtUnit").textContent = a.unit;
  // the unit is the button: tap "Grams" to change it. A coin with no face value has nothing to change.
  $("#changeHow").disabled = coinsNow && !coinById(d.coin)?.face;
  $("#toPay").disabled = !draftHas();

  // the pay screen
  const lines = allLines(), t = totals(lines), has = lines.length > 0 && t.pay > 0, many = lines.length > 1;
  $("#items").dataset.many = String(many);
  $("#items").innerHTML = lines.map((l, i) => { const x = describe(l), id = l.item.mode === "coins" ? l.item.coin : l.item.material;
    return `<li>${art(id)}<div><b>${esc(x.title)}</b><span>${esc(x.weight)}</span></div>${many ? `<span class="a num">${money(l.offer)}</span><button class="o-link" type="button" data-rm="${i}">Remove</button>` : ""}</li>`; }).join("");
  paintDots(paid);
  $("#payBig").textContent = money(t.pay); $("#payBig").style.setProperty("--n", String(money(t.pay).length));
  $("#payBtn").disabled = !has;
  $("#otherAmount").hidden = !draftHas();
  const ml = $("#marginLine");
  ml.hidden = !has; ml.dataset.tone = tone(t.spread, t.def, has);
  // the dollars, and the share of the silver's value he keeps: the share is what tells a big lot from a small one
  ml.innerHTML = !has ? "" : t.spread <= 0 ? `<span>You Lose</span> <b class="num">${money0(Math.abs(t.spread))}</b>`
    : `<span>You Make</span> <b class="num">${money0(t.spread)}</b><span class="dot"> · </span><small class="num">${t.melt > 0 ? Math.round((t.spread / t.melt) * 100) : 0}%</small>`;
  $("#floorLine").hidden = !belowFloor(MG, t.spread, has);   // a warning only: what he pays never changes by itself
  document.body.dataset.floor = $("#floorLine").hidden ? "no" : "yes";
  // Wide screens: the sale so far sits beside the step he is on, and follows every key he types.
  const makeHTML = ml.innerHTML;
  $("#deskSum").innerHTML = `<h2>This Sale</h2>${has
    ? `<ul class="d-items">${lines.map(l => { const x = describe(l); return `<li><b>${esc(x.title)}</b><span>${esc(x.weight)}</span></li>`; }).join("")}</ul>
       <div class="d-pay"><span>Pay</span><b class="num">${money(t.pay)}</b></div>
       <p class="d-make owner-only" data-tone="${ml.dataset.tone}">${makeHTML}</p>`
    : `<p class="d-empty">${S.step === "weigh" ? `${esc(w.name)}` : "Nothing Yet"}</p>`}
    ${spotUsed() ? `<p class="d-spot">Silver <b class="num">${money(spotUsed())}</b> / oz</p>` : ""}`;
  const live = spotNow(), moved = S.lock && live && Math.abs(live - S.lock.price) >= 0.005 && !S.paid && owner;
  $("#movedLine").hidden = !moved;
  if (moved) $("#movedText").textContent = `Silver Now ${money(live)}`;
}
// Three quiet dots say where he is. A dot turns gold once its step is behind him; the one he is on has a navy ring. No words.
function paintDots(paid) {
  const at = paid ? 3 : { pick: 0, weigh: 1, pay: 2 }[S.step];
  $$("#dots li").forEach((li, i) => { li.dataset.done = String(i < at); li.dataset.now = String(i === at); });
}
function renderPaid() {
  const r = S.paid.record; paintDots(true);
  $("#doneAmt").textContent = money(S.paid.total);
  $("#doneSub").textContent = `Receipt ${S.paid.no}`;
  $("#receiptHost").innerHTML = receiptHTML(r, S.opts.paper);
  // one filled button at a time: first Print Receipt, then Next Customer
  const printed = !!S.paid.printed;
  $("#paid").dataset.printed = printed ? "yes" : "no";
  $("#printBtn").classList.toggle("button-primary", !printed); $("#printBtn").classList.toggle("button-secondary", printed);
  $("#nextCustomer").classList.toggle("button-pay", printed); $("#nextCustomer").classList.toggle("button-secondary", !printed);
}
const paintPaper = () => { $("#paperText").textContent = S.opts.paper === "thermal" ? "Paper: Receipt Roll" : "Paper: Regular"; };

/* ===================== number pad ===================== */
function key(k) {
  if (S.paid || S.step !== "weigh") return;
  const d = S.draft; let v = d.amount;
  const intOnly = materialById(d.material).mode === "coins" && !d.byFace;
  if (k === "back") v = v.slice(0, -1);
  else if (k === ".") { if (!intOnly && !v.includes(".")) v = (v || "0") + "."; }
  else if (/\d/.test(k)) { if (v === "0") v = ""; const dec = v.split(".")[1]; if (!(dec && dec.length >= 3) && v.replace(".", "").length < 8) v += k; }
  if (v !== d.amount) d.override = "";                      // a new weight means a new price
  d.amount = v;
  if (v && !S.lock) lockIfNeeded();                         // the price is locked from the first number typed
  if (!v && !S.items.length) S.lock = null;
  render();
}

/* ===================== sheets ===================== */
function openSheet(id) { $$(".sheet").forEach(s => { if (s.id !== id) s.hidden = true; }); $("#" + id).hidden = false; if (id === "silverSheet") paintSilverSheet(); if (id === "whatSheet") paintWhatSheet(); if (id === "howSheet") paintHowSheet(); }
function closeSheets() { $$(".sheet").forEach(s => { s.hidden = true; }); guideUpdate(); }
const sheetOpen = () => $$(".sheet").some(s => !s.hidden);

// The item sheet has three faces: every item (More), the coin picker (after tapping Coins), or purity (tapping a picked item again).
let whatMode = "all";
function openWhat(mode) { whatMode = mode; openSheet("whatSheet"); }
function paintWhatSheet() {
  const d = S.draft, m = materialById(d.material), coins = m.mode === "coins";
  const showP = !coins && m.purities?.length > 1;
  const mode = whatMode === "coin" && !coins ? "all" : whatMode === "purity" && !showP ? "all" : whatMode;
  $("#whatTitle").textContent = mode === "coin" ? "Coin" : mode === "purity" ? "Purity" : "Item";
  $("#whatTiles").hidden = mode !== "all";
  $("#whatTiles").innerHTML = MATS.map(x => tile(x.id, `data-mat="${x.id}"`, x.id === d.material, TILE_LABEL[x.id] || title(x.name))).join("");
  $("#purityBox").hidden = !showP || mode === "coin";
  $("#purities").innerHTML = showP ? m.purities.map(([v, l]) => `<button type="button" data-pur="${v}" aria-pressed="${v === d.purity}">${esc(l.replace(/\s*\(est\.\)/, ""))}</button>`).join("") : "";
  $("#coinBox").hidden = !coins;
  $("#coins").innerHTML = coins ? COINS.map(c => tile(c.id, `data-coin="${c.id}"`, c.id === d.coin, ...(COIN_TILE[c.id] || [title(c.label)]))).join("") : "";
}
function paintHowSheet() {
  const d = S.draft, m = materialById(d.material), coins = m.mode === "coins";
  $("#unitBox").hidden = coins; $("#coinMode").hidden = !coins || !coinById(d.coin)?.face;
  $("#howTitle").textContent = coins ? "Count Or Value" : "Unit";
  $("#units").innerHTML = UNITS.map(([u, l]) => `<button type="button" data-unit="${u}" aria-pressed="${u === d.unit}">${l}</button>`).join("");
  $$("#coinMode button").forEach(b => b.setAttribute("aria-pressed", String((b.dataset.cm === "face") === d.byFace)));
}
function setMaterial(id) {
  if (id === S.draft.material) return;
  S.draft = draftFor(id);                                   // a new kind of item starts with a clean weight, so grams never turn into ounces
  if (!S.items.length) S.lock = null;
  paintWhatSheet(); render();
}
$("#whatSheet").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return; const d = S.draft;
  if (b.dataset.mat) {                                      // from More: a picked item moves straight on, coins ask which coin first
    setMaterial(b.dataset.mat);
    if (materialById(b.dataset.mat).mode === "coins") { whatMode = "coin"; return paintWhatSheet(); }
    return setStep("weigh");
  }
  if (b.dataset.coin) { if (b.dataset.coin !== d.coin) { d.coin = b.dataset.coin; d.amount = ""; d.override = ""; if (!coinById(d.coin)?.face) d.byFace = false; } return setStep("weigh"); }
  if (b.dataset.pur) { d.purity = +b.dataset.pur; d.override = ""; paintWhatSheet(); render(); }
});
$("#howSheet").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return; const d = S.draft;
  if (b.dataset.unit) d.unit = b.dataset.unit;
  else if (b.dataset.cm) { d.byFace = b.dataset.cm === "face"; d.amount = ""; }
  else return;
  d.override = ""; paintHowSheet(); render();
});

/* ===================== actions ===================== */
let toastTimer;
function toast(text) { $("#toastText").textContent = text; $("#toast").hidden = false;
  $("#toast").style.animation = "none"; void $("#toast").offsetWidth; $("#toast").style.animation = ""; clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, 3500); }
function hideToast() { $("#toast").hidden = true; }
function addItem() {                                        // keep what is weighed so far and go pick the next thing
  if (draftHas()) { const p = priceDraft(S.draft, spotUsed()); if (p && p.offer > 0) { lockIfNeeded(); S.items.push({ ...p, draft: { ...S.draft } }); S.draft = draftFor(S.draft.material); } }
  setStep("pick");
}
function openConfirm() {
  const t = totals(); if (!(t.pay > 0)) return;
  lockIfNeeded();
  $("#confirmTitle").textContent = `Pay ${money(t.pay)}`;
  $("#payName").value = S.name; $("#nameBox").hidden = !S.name; $("#addName").hidden = !!S.name;
  $$("#paidBy button").forEach(b => b.setAttribute("aria-pressed", "false"));
  openSheet("confirmSheet");
}
function pay() {
  if (S.paid) return;
  const lines = allLines(); if (!lines.length || !(totals(lines).pay > 0)) return;
  lockIfNeeded();
  S.name = $("#payName").value;
  S.items = lines; S.draft = draftFor(CONFIG.DEFAULT_MATERIAL);
  const no = takeNo(), r = buildRecord(no, null, lines); r.paid = true;
  S.paid = { no, at: r.at, total: r.total, record: r };
  const h = store.get("history", []); h.unshift(r); store.set("history", h.slice(0, CONFIG.HISTORY_MAX));
  closeSheets(); render(); window.scrollTo(0, 0);
  document.dispatchEvent(new CustomEvent("ag:paid", { detail: r }));
}
const current = () => S.paid ? S.paid.record : buildRecord(nextNo());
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
function newCustomer() { if (S.paid) guideSaleDone(); Object.assign(S, freshState()); hideToast(); closeSheets(); render(); window.scrollTo(0, 0); }

/* ===================== receipts list ===================== */
function openHistory() {
  const h = store.get("history", []);
  $("#historyBody").innerHTML = (h.length ? `<ul class="hist">${h.map((r, i) => `<li><div><div class="no">No. ${r.no}</div><div class="who">${esc(r.customer)} · ${tShort(r.at)}, ${tTime(r.at)}${S.view === "owner" && r.private ? ` · <span class="owner-only">Made ${money0(r.private.spread)}</span>` : ""}</div></div>
      <div class="amt num">${money(r.total)}</div><div class="hist-actions"><button class="button button-secondary" type="button" data-open="${i}">${icon("print")}Print</button>${r.customerId ? `<button class="button button-secondary" type="button" data-customer="${esc(r.customerId)}">${icon("person")}Customer</button>` : `<button class="button button-secondary" type="button" data-save-receipt="${i}">${icon("person")}Save</button>`}</div></li>`).join("")}</ul>`
    : `<p class="o-none">No Receipts Yet</p>`) +
    `<div class="settings owner-only"><label class="field" for="startNo">Next Receipt Number</label><div class="row"><div style="flex:1"><input class="input" id="startNo" inputmode="numeric" value="${nextNo()}"></div><button class="button button-secondary big" type="button" id="saveNo">Save</button></div></div>`;
  $$("#historyBody [data-open]").forEach(b => b.onclick = () => openReprint(h[+b.dataset.open]));
  $("#saveNo").onclick = () => { const v = parseInt($("#startNo").value, 10); if (v > 0) { store.set("next", v); toast(`Next Is No. ${v}`); } };
}
let reprintRec = null;
function openReprint(r) { reprintRec = r; $("#reprintTitle").textContent = `Receipt ${r.no}`; $("#reprintHost").innerHTML = receiptHTML(r, S.opts.paper); openSheet("reprintSheet"); }

/* ===================== wire up ===================== */
function toggleView() { S.view = S.view === "owner" ? "customer" : "owner"; store.set("view", S.view); closeSheets(); render(); toast(S.view === "owner" ? "Owner View" : "Numbers Hidden"); }
$("#viewBtn").onclick = toggleView;
$("#toCustomer").onclick = toggleView;
$("#silverLine").onclick = () => openSheet("silverSheet");
$("#helpBtn").onclick = () => openSheet("helpSheet");
$("#moreBtn").onclick = () => openSheet("moreSheet");
$$(".sheet").forEach(s => s.addEventListener("click", e => { if (e.target === s || e.target.closest("[data-close]")) s.hidden = true; }));
$("#quick").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.id === "changeWhat") return openWhat("all");
  setMaterial(b.dataset.mat);
  if (b.dataset.mat === "coins") return openWhat("coin");            // which coin is the next thing he needs to say
  setStep("weigh");
});
$("#backBtn").onclick = goBack;
$("#showGuide").onclick = () => { closeSheets(); if (S.paid) newCustomer(); else setStep("pick"); guideReplay(); location.hash = "#/"; };   // the lesson starts from Home
$("#toPay").onclick = () => setStep("pay");
$("#heroBtn").onclick = () => { const m = materialById(S.draft.material); if (m.mode === "coins") openWhat("coin"); else if (m.purities?.length > 1) openWhat("purity"); };
$("#changeHow").onclick = () => openSheet("howSheet");
$("#pad").addEventListener("click", e => { const b = e.target.closest("button"); if (b) key(b.dataset.k); });
document.addEventListener("keydown", e => {
  if (document.body.dataset.screen !== "sale" || S.paid || sheetOpen() || e.target.matches("input,textarea") || e.metaKey || e.ctrlKey) return;
  if (/^[0-9.]$/.test(e.key)) key(e.key); else if (e.key === "Backspace") key("back"); else if (e.key === "Enter" && S.step === "weigh" && draftHas()) setStep("pay"); else if (e.key === "Enter" && S.step === "pay" && !$("#payBtn").disabled) openConfirm();
});
$("#items").addEventListener("click", e => {
  const b = e.target.closest("[data-rm]"); if (!b) return; const i = +b.dataset.rm;
  if (i < S.items.length) S.items.splice(i, 1); else { S.draft.amount = ""; S.draft.override = ""; }
  if (!S.items.length && !draftHas()) S.lock = null;
  toast("Removed"); if (totals().pay > 0) render(); else setStep("pick");
});
$("#addAnother").onclick = addItem;
$("#payBtn").onclick = openConfirm;
// one tap says how he paid and that he paid: Paid Cash, Paid Check or Paid Other
$("#paidBy").onclick = e => { const b = e.target.closest("button"); if (b) { S.paidBy = b.dataset.p; pay(); } };
$("#addName").onclick = () => { $("#nameBox").hidden = false; $("#addName").hidden = true; setTimeout(() => $("#payName").focus(), 60); };
$("#useNew").onclick = () => { const sp = spotNow(); if (!sp) return; S.lock = { price: sp, at: market.manual?.at || market.silver?.fetchedAt || new Date().toISOString() }; repriceAll(sp); render(); toast(`Silver ${money(sp)}`); };
$("#otherAmount").onclick = () => { const l = draftLine(); $("#otherInput").value = S.draft.override || ""; $("#otherInput").placeholder = l ? l.offer.toFixed(2) : "0.00"; openSheet("amountSheet"); setTimeout(() => $("#otherInput").focus(), 60); };
$("#useOther").onclick = () => { const v = parseFloat($("#otherInput").value); if (v > 0) { S.draft.override = String(v); closeSheets(); render(); } };
$("#clearOther").onclick = () => { S.draft.override = ""; closeSheets(); render(); };
$("#printBtn").onclick = () => { doPrint(current(), S.opts.paper); if (S.paid) { S.paid.printed = true; renderPaid(); guideUpdate(); } };
$("#pdfBtn").onclick = () => doPdf(current(), S.opts.paper);
$("#paperLink").onclick = () => { S.opts.paper = S.opts.paper === "thermal" ? "letter" : "thermal"; store.set("opts", S.opts); paintPaper(); render(); };
$("#rpPrint").onclick = () => reprintRec && doPrint(reprintRec, S.opts.paper);
$("#rpPdf").onclick = () => reprintRec && doPdf(reprintRec, S.opts.paper);
$("#nextCustomer").onclick = newCustomer;
document.addEventListener("visibilitychange", () => { if (!document.hidden && (!market.checkedAt || Date.now() - new Date(market.checkedAt) > CONFIG.REFRESH_MS)) loadMarket(); });

/* ===================== My Margins ===================== */
const pctText = v => `${Math.round(v * 1000) / 10}%`;
// Today and this week, from the saved receipts. Empty until there is a sale this week.
function madeText() {
  const t = madeTotals(store.get("history", []), new Date(), CONFIG.TZ);
  return t.weekSales ? `<span>Today You Made <b class="num">${money0(t.today)}</b></span><span class="dot"> · </span><span>This Week <b class="num">${money0(t.week)}</b></span>` : "";
}
function saveMargins() {
  store.set("margins", MG);
  if (S.items.length) repriceAll(spotUsed());               // the sale in hand follows the new numbers; paid receipts keep theirs
  render(); paintMargins();
}
const cutWords = m => `${formatNumber(MG.tiers.bands[m.id].cut, 0)} ${UNIT_WORD[bandUnit(m)]}`;
function exampleText(m, band) {
  const sp = spotUsed(); if (!sp) return "No Silver Price Yet";
  const x = exampleFor(m, sp, MG, band), n = formatNumber(x.item.amount, 0);
  return `${m.mode === "coins" ? `${n} Quarters` : `${n} ${UNIT_WORD[x.item.unit]}`}: Pay ${money(x.offer)}, ${x.spread < 0 ? `You Lose ${money0(-x.spread)}` : `You Make ${money0(x.spread)}`}`;
}
const ratesText = (m, band) => { const r = bandRates(m, MG, band); return `<span><i>Pay Them</i> <b class="num">${pctText(r.pay)}</b></span><span><i>I Get Back</i> <b class="num">${pctText(r.back)}</b></span>`; };
const stepper = (key, value, label) => `<div class="m-step" data-step="${key}"><button type="button" data-d="-1" aria-label="${label} Less">${icon("minus")}</button><b class="num">${value}</b><button type="button" data-d="1" aria-label="${label} More">${icon("plus")}</button></div>`;
function paintMargins() {
  const host = $("#marginsBody"); if (!host || document.body.dataset.screen !== "margins") return;
  const tiers = MG.tiers.on;
  host.innerHTML = `<p class="m-lede">These numbers decide what you pay and what you make. They are starting numbers. They can be changed.</p>
    <p class="m-note">Starting Numbers Only. Jason Still Has To Confirm The Real Ones With You.</p>
    <ul class="m-list">${MATS.map(m => `<li><button class="m-row" type="button" data-m="${m.id}">${art(m.id)}
      <span class="m-name">${esc(title(m.name))}</span>
      ${tiers ? `<span class="m-band">Up To ${cutWords(m)}</span>` : ""}<span class="m-rates">${ratesText(m, "base")}</span><span class="m-ex">${exampleText(m, "base")}</span>
      ${tiers ? `<span class="m-band">Over ${cutWords(m)}</span><span class="m-rates">${ratesText(m, "over")}</span><span class="m-ex">${exampleText(m, "over")}</span>` : ""}
    </button></li>`).join("")}</ul>
    <section class="m-opt"><div class="m-opt-head"><h2>Minimum I Make</h2><button class="button button-secondary m-switch" type="button" id="mFloor" aria-pressed="${MG.floor.on}">${MG.floor.on ? "On" : "Off"}</button></div>
      ${MG.floor.on ? `${stepper("floor", money0(MG.floor.amount), "Minimum")}<p class="m-ex">${MG.floor.amount > 0 ? "You Get A Warning When A Sale Makes Less" : "Set An Amount To Get A Warning"}</p>` : ""}</section>
    <section class="m-opt m-quiet"><div class="m-opt-head"><h2>Larger Lots</h2><button class="button button-secondary m-switch" type="button" id="mTiers" aria-pressed="${tiers}">${tiers ? "On" : "Off"}</button></div>
      ${tiers ? `<p class="m-ex">Each Item Has A Second Set Of Numbers For Bigger Lots</p>` : ""}</section>
    <p class="m-foot"><button class="o-link" type="button" id="mReset">Back To Starting Numbers</button></p>`;
}
let marginId = null;
function paintMarginSheet() {
  const m = materialById(marginId); if (!m) return;
  const tiers = MG.tiers.on;
  const block = band => { const r = bandRates(m, MG, band);
    return `<div class="m-edit"><span>Pay Them</span>${stepper(`${band}.pay`, pctText(r.pay), "Pay Them")}</div>
      <div class="m-edit"><span>I Get Back</span>${stepper(`${band}.back`, pctText(r.back), "I Get Back")}</div>
      <p class="m-ex m-live" data-ex="${band}">${exampleText(m, band)}</p>`; };
  $("#marginTitle").textContent = title(m.name);
  $("#marginBody").innerHTML = (tiers ? `<h3 class="m-band">Up To ${cutWords(m)}</h3>` : "") + block("base")
    + (tiers ? `<h3 class="m-band">Over ${cutWords(m)}</h3>${block("over")}<div class="m-edit m-cut"><span>Larger Lots Start Over</span>${stepper("cut", formatNumber(MG.tiers.bands[m.id].cut, 0), "Cutoff")}</div>` : "");
}
const nudge = (v, d) => Math.min(1, Math.max(0, Math.round((v + d * 0.01) * 100) / 100));
function stepMargin(key, d) {
  if (key === "floor") { MG.floor.amount = Math.min(FLOOR_MAX, Math.max(0, MG.floor.amount + d * FLOOR_STEP)); return; }
  const m = materialById(marginId); if (!m) return; const band = MG.tiers.bands[m.id];
  if (key === "cut") { const s = CUT_STEP[bandUnit(m)]; band.cut = Math.max(s, band.cut + d * s); return; }
  const [which, field] = key.split(".");
  if (which === "over") { band.over = band.over || { ...MG.rates[m.id] }; band.over[field] = nudge(band.over[field], d); }
  else MG.rates[m.id][field] = nudge(MG.rates[m.id][field], d);
}
document.addEventListener("click", e => {
  const step = e.target.closest(".m-step button"), row = e.target.closest(".m-row");
  if (step) { stepMargin(step.parentElement.dataset.step, +step.dataset.d); saveMargins(); if (!$("#marginSheet").hidden) paintMarginSheet(); return; }
  if (row) { marginId = row.dataset.m; paintMarginSheet(); openSheet("marginSheet"); return; }
  if (e.target.closest("#mFloor")) { MG.floor.on = !MG.floor.on; return saveMargins(); }
  if (e.target.closest("#mTiers")) { MG.tiers.on = !MG.tiers.on; return saveMargins(); }
  if (e.target.closest("#mReset")) return openSheet("resetSheet");
  if (e.target.closest("#mResetYes")) { MG = startingMargins(MATS); closeSheets(); saveMargins(); toast("Starting Numbers"); }
});

guideInit(() => S); paintPaper(); render(); paintMarket(); loadMarket(); setInterval(loadMarket, CONFIG.REFRESH_MS);
function linkReceipt(no, customerId) {   // remember which customer a saved receipt belongs to
  const h = store.get("history", []); const r = h.find(x => x.no === no); if (r) { r.customerId = customerId; store.set("history", h); }
}
const receiptHistory = () => store.get("history", []);
window.__ag = { margins: { get: () => MG, paint: paintMargins, madeText, made: () => madeTotals(store.get("history", []), new Date(), CONFIG.TZ) }, S, setStep, paintMarket, guide: { on: guideOn, update: guideUpdate, replay: guideReplay, debug: guideDebug }, market, openHistory, openReprint, openSheet, toast, history: receiptHistory, linkReceipt, newCustomer, loadMarket, spotNow, toggleView, key, addItem, pay, current, buildReceiptPdf: (r, k) => buildReceiptPdf(r, k), render, get state() { return S; } };
