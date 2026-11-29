/* AG Refining owner dashboard: the one-screen sale. Prices with the Buy Desk engine, imported unchanged.
   Three numbered steps on one screen: what they are selling, how much it weighs, pay them.
   Sterling silver in grams is the default, so the usual sale is: type the weight, tap Pay Them, tap Print Receipt. */
import { MATERIALS, COINS, UNIT_LABELS, materialById, coinById, roundCents, priceItem, formatMoney, formatNumber } from "../desk/pricing.mjs";
import { buildReceiptPdf } from "./pdf.mjs";
import { BIZ } from "./biz.mjs";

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
const freshState = () => ({ items: [], lock: null, draft: draftFor(CONFIG.DEFAULT_MATERIAL), name: "", paidBy: "Cash", paid: null });
const S = {
  view: store.get("view", "owner"), ...freshState(),
  opts: { spot: true, sig: true, ...store.get("opts", {}) }          // the receipt shows the silver price and a signature line, as before
};
let market = { silver: store.get("silver", null), status: "loading", manual: null, checkedAt: null };

/* ===================== pricing ===================== */
const spotNow = () => market.manual?.price || market.silver?.price || 0;
const spotUsed = () => S.lock?.price || spotNow();
function priceDraft(d, spot) {
  const m = materialById(d.material); if (!m) return null;
  const item = { material: m.id, mode: m.mode, unit: d.unit, purity: d.purity, coin: d.coin, byFace: d.byFace, amount: parseFloat(d.amount) || 0 };
  const base = priceItem(item, spot);                       // Buy Desk rate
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
function paintMarket() {
  const sp = spotNow(), at = market.manual?.at || market.silver?.fetchedAt, p = sp ? `${money(sp)} an ounce` : "";
  const line = { live: `Silver today: ${p}`, closed: `Silver, market closed: ${p}`, stale: `Silver, last known: ${p}`, manual: `Silver, price you typed: ${p}`,
    off: "No silver price yet. Tap to type one.", loading: "Checking the silver price" }[market.status];
  $("#silverText").textContent = line; $("#silverLine").dataset.state = market.status; $("#silverLine").title = at ? `Updated ${tTime(at)}` : "";
  if (!$("#silverSheet").hidden) paintSilverSheet();
  document.dispatchEvent(new CustomEvent("ag:market", { detail: { market, spot: spotNow() } }));
}
function paintSilverSheet() {
  const s = market.silver, sp = spotNow();
  const statusLine = { live: "This is the live price.", closed: "Markets are closed for the weekend. This is the last trading price.", stale: "Could not reach the price feed. Showing the last known price.", off: "No price yet. Type today's price below.", manual: "Using the price you typed.", loading: "Checking" }[market.status];
  $("#silverBody").innerHTML = `
    <div class="mk"><div class="mk-row"><div><span>Silver, Per Troy Ounce</span><br><b class="num">${sp ? money(sp) : "-"}</b></div><span>${s ? `Updated ${tTimeZ(s.fetchedAt)}` : ""}</span></div></div>
    <p class="mk-note">${statusLine} It checks itself every 10 minutes.${S.lock ? ` This customer is priced at ${money(S.lock.price)}, locked at ${tTime(S.lock.at)}.` : ""}</p>
    <div class="actions"><button class="button button-primary big" type="button" id="mkRefresh">Check Price Now</button></div>
    <div class="settings"><label class="field" for="mkManual">Type The Silver Price</label>
      <div class="row"><div style="flex:1"><input class="input" id="mkManual" inputmode="decimal" placeholder="${sp ? sp.toFixed(2) : "0.00"}" value="${market.manual ? market.manual.price : ""}"></div>
      <button class="button button-secondary big" type="button" id="mkUse">Use</button>${market.manual ? `<button class="button button-secondary big" type="button" id="mkClear">Use Live</button>` : ""}</div></div>`;
  $("#mkRefresh").onclick = () => loadMarket();
  $("#mkUse").onclick = () => { const v = parseFloat($("#mkManual").value); if (v > 5 && v < 500) { market.manual = { price: v, at: new Date().toISOString() }; market.status = "manual"; paintMarket(); render(); toast(`Silver set to ${money(v)}`); } };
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
// Plain words for the line under the item name. Display only: the pricing engine is untouched.
const PLAIN_NOTES = { sterling: "Forks, spoons, jewelry marked 925", bullion: "Bars and rounds marked .999", industrial: "Flake, grain, contacts and other shop silver", solder: "Silver solder wire, rod and strip" };
function whatText() {
  const d = S.draft, m = materialById(d.material);
  if (m.mode === "coins") { const c = coinById(d.coin); return { name: "Silver Coins", note: title(c?.label || "") }; }
  const p = purityText(m, d.purity);
  return { name: title(m.name), note: d.purity !== m.purity && p ? `${p}` : PLAIN_NOTES[m.id] || m.note };
}
function amountText() {
  const d = S.draft, m = materialById(d.material), a = d.amount || "0";
  if (m.mode === "coins") return d.byFace ? { q: "What is the face value?", val: "$" + a, unit: "face value" } : { q: "How many coins?", val: a, unit: coinById(d.coin)?.short?.replace(/^90% /, "") || "coins" };
  return { q: "How much does it weigh?", val: a, unit: UNIT_LABELS[d.unit] };
}
function render() {
  renderNow();
  onPadFrame();
}
function renderNow() {
  document.body.dataset.view = S.view;
  const owner = S.view === "owner", paid = !!S.paid;
  document.body.dataset.phase = paid ? "paid" : "entry";
  $("#entry").hidden = paid; $("#paid").hidden = !paid;
  $("#viewBtn").setAttribute("aria-checked", owner ? "true" : "false");
  if (paid) return renderPaid();

  const w = whatText(), a = amountText(), d = S.draft;
  $("#whatName").textContent = w.name; $("#whatNote").textContent = w.note;
  $("#howQ").textContent = a.q; $("#amtVal").textContent = a.val; $("#amtUnit").textContent = a.unit;
  // the button beside the number says what it changes ("Not Grams?"), so the two Change buttons never read the same
  const coinsNow = materialById(d.material).mode === "coins";
  $("#changeHow").textContent = coinsNow ? "Change" : `Not ${title(a.unit)}?`;
  $("#changeHow").hidden = coinsNow && !coinById(d.coin)?.face;

  // the items already on this sale
  $("#itemsBox").hidden = !S.items.length;
  $("#items").innerHTML = S.items.map((l, i) => { const x = describe(l); return `<li><div><b>${esc(x.title)}</b><span>${esc(x.weight)}</span></div><span class="a num">${money(l.offer)}</span><button class="o-link" type="button" data-rm="${i}">Remove</button></li>`; }).join("");

  // step 3
  const lines = allLines(), t = totals(lines), has = lines.length > 0 && t.pay > 0;
  $("#payBig").textContent = money(t.pay);
  $("#payBtn").disabled = !has; $("#payBtn").textContent = has ? `Pay Them ${money(t.pay)}` : "Pay Them";
  $("#addAnother").disabled = !draftHas();
  $("#otherAmount").disabled = !draftHas();
  const ml = $("#marginLine");
  ml.hidden = !has; ml.dataset.tone = tone(t.spread, t.def, has);
  ml.textContent = !has ? "" : t.spread <= 0 ? `You lose about ${money0(Math.abs(t.spread))} on this.` : `You make about ${money0(t.spread)}`;
  const live = spotNow(), moved = S.lock && live && Math.abs(live - S.lock.price) >= 0.005 && !S.paid && owner;
  $("#movedLine").hidden = !moved;
  if (moved) $("#movedText").textContent = `Silver is now ${money(live)}. This sale is at ${money(S.lock.price)}.`;
}
function renderPaid() {
  const r = S.paid.record;
  $("#doneAmt").textContent = money(S.paid.total);
  $("#doneSub").textContent = `Receipt No. ${S.paid.no} is saved.`;
  const thermal = S.opts.paper === "thermal";
  $("#paperText").textContent = thermal ? "Printing on a receipt printer." : "Printing on regular paper.";
  $("#paperLink").textContent = thermal ? "Use Regular Paper" : "Use A Receipt Printer";
  $("#receiptHost").innerHTML = receiptHTML(r, S.opts.paper);
  // one main thing at a time: first Print Receipt, then Next Customer
  const printed = !!S.paid.printed;
  $("#paid").dataset.printed = printed ? "yes" : "no";
  $("#doNext").textContent = printed ? "Receipt sent to the printer. Ready for the next customer." : "Now print their receipt.";
  $("#printBtn").classList.toggle("button-primary", !printed); $("#printBtn").classList.toggle("button-secondary", printed);
  $("#nextCustomer").classList.toggle("button-pay", printed); $("#nextCustomer").classList.toggle("button-secondary", !printed);
}

/* ===================== number pad ===================== */
function key(k) {
  if (S.paid) return;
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
  showPayCard();
}

/* ===================== phone: the pay card never covers the number pad =====================
   On phones the pay card rides at the bottom of the screen. Whenever it would sit on top of any
   part of the number pad, it lets go and drops back to its own place right under the pad, so
   every key (the 0 row included) stays clear. After a key press the page glides just far enough
   to show the pad and the pay card together. */
const phoneLayout = matchMedia("(max-width: 899px)"), glideLayout = matchMedia("(max-width: 699px)");
function clearPad() {
  const card = $(".s-pay"), pad = $("#pad");
  if (!card || !pad) return;
  if (!phoneLayout.matches || S.paid || document.body.dataset.screen !== "sale") { card.classList.remove("is-let-go"); return; }
  const vh = window.visualViewport?.height || window.innerHeight;
  const p = pad.getBoundingClientRect();
  const stuckTop = vh - 8 - card.offsetHeight;             // where the card would sit if it rode the bottom edge
  card.classList.toggle("is-let-go", p.top < vh && p.bottom > stuckTop - 6);
}
function showPayCard() {
  clearPad();
  if (!glideLayout.matches || S.paid) return;                // iPad and wider: the sale fits, so the page stays put
  const card = $(".s-pay"), vh = window.visualViewport?.height || window.innerHeight;
  const below = card.getBoundingClientRect().bottom - (vh - 8);
  if (below <= 0) return;
  const band = $("#ownerBand").getBoundingClientRect(), room = $("#amount").getBoundingClientRect().top - Math.max(0, band.bottom) - 6;
  const by = Math.min(below, Math.max(0, room));            // never push the number he is typing off the top
  if (by > 1) window.scrollBy({ top: by, behavior: reduce ? "auto" : "smooth" });
}
let padTick = false;
const onPadFrame = () => { if (padTick) return; padTick = true; requestAnimationFrame(() => { padTick = false; clearPad(); }); };
window.addEventListener("scroll", onPadFrame, { passive: true });
window.addEventListener("resize", onPadFrame, { passive: true });
window.visualViewport?.addEventListener("resize", onPadFrame, { passive: true });
if ("ResizeObserver" in window) new ResizeObserver(onPadFrame).observe($(".s-pay"));


/* ===================== sheets ===================== */
function openSheet(id) { $$(".sheet").forEach(s => { if (s.id !== id) s.hidden = true; }); $("#" + id).hidden = false; if (id === "silverSheet") paintSilverSheet(); if (id === "whatSheet") paintWhatSheet(); if (id === "howSheet") paintHowSheet(); }
function closeSheets() { $$(".sheet").forEach(s => { s.hidden = true; }); }
const sheetOpen = () => $$(".sheet").some(s => !s.hidden);

function paintWhatSheet() {
  const d = S.draft, m = materialById(d.material);
  $("#whatTiles").innerHTML = MATS.map(x => `<button class="tile" type="button" data-mat="${x.id}" aria-pressed="${x.id === d.material}"><img src="${esc(x.image || "")}" alt="" loading="lazy"><strong>${esc(title(x.name))}</strong><small>${esc(PLAIN_NOTES[x.id] || x.note)}</small></button>`).join("");
  const showP = m.mode !== "coins" && m.purities?.length > 1;
  $("#purityBox").hidden = !showP;
  $("#purities").innerHTML = showP ? m.purities.map(([v, l]) => `<button type="button" data-pur="${v}" aria-pressed="${v === d.purity}">${esc(l.replace(/\s*\(est\.\)/, ""))}</button>`).join("") : "";
  $("#coinBox").hidden = m.mode !== "coins";
  $("#coins").innerHTML = m.mode === "coins" ? COINS.map(c => `<button type="button" data-coin="${c.id}" aria-pressed="${c.id === d.coin}">${esc(title(c.label))}</button>`).join("") : "";
}
function paintHowSheet() {
  const d = S.draft, m = materialById(d.material), coins = m.mode === "coins";
  $("#unitBox").hidden = coins; $("#coinMode").hidden = !coins || !coinById(d.coin)?.face;
  $("#howTitle").textContent = coins ? "Count Or Face Value?" : "How Are You Measuring?";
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
  if (b.dataset.mat) return setMaterial(b.dataset.mat);
  if (b.dataset.pur) d.purity = +b.dataset.pur;
  else if (b.dataset.coin) { d.coin = b.dataset.coin; if (!coinById(d.coin)?.face) d.byFace = false; }
  else return;
  d.override = ""; paintWhatSheet(); render();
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
function addItem() {
  const sp = spotUsed(), p = priceDraft(S.draft, sp); if (!p || p.offer <= 0) return;
  lockIfNeeded();
  S.items.push({ ...p, draft: { ...S.draft } });
  S.draft = draftFor(S.draft.material);                   // same kind of item is the likely next one
  render(); toast(`${describe(p).title} added`);
}
function openConfirm() {
  const t = totals(); if (!(t.pay > 0)) return;
  lockIfNeeded();
  $("#confirmTitle").textContent = `Pay Them ${money(t.pay)}`;
  $("#payName").value = S.name;
  $$("#paidBy button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.p === S.paidBy)));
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
function newCustomer() { Object.assign(S, freshState()); hideToast(); closeSheets(); render(); window.scrollTo(0, 0); }

/* ===================== receipts list ===================== */
function openHistory() {
  const h = store.get("history", []);
  $("#historyBody").innerHTML = (h.length ? `<ul class="hist">${h.map((r, i) => `<li><div><div class="no">No. ${r.no}</div><div class="who">${esc(r.customer)} · ${tShort(r.at)}, ${tTime(r.at)}${S.view === "owner" && r.private ? ` · <span class="owner-only">Made ${money0(r.private.spread)}</span>` : ""}</div></div>
      <div class="amt num">${money(r.total)}</div><div class="hist-actions"><button class="button button-secondary" type="button" data-open="${i}">Print Again</button>${r.customerId ? `<button class="button button-secondary" type="button" data-customer="${esc(r.customerId)}">See Customer</button>` : `<button class="button button-secondary" type="button" data-save-receipt="${i}">Save Customer</button>`}</div></li>`).join("")}</ul>`
    : `<p class="mk-note">No receipts yet. Paid receipts are saved here on this device.</p>`) +
    `<div class="settings owner-only"><label class="field" for="startNo">Next Receipt Number</label><div class="row"><div style="flex:1"><input class="input" id="startNo" inputmode="numeric" value="${nextNo()}"></div><button class="button button-secondary big" type="button" id="saveNo">Save</button></div>
     <p class="mk-note">Receipts are numbered on this device and saved only here. Clearing the browser clears them.</p></div>`;
  $$("#historyBody [data-open]").forEach(b => b.onclick = () => openReprint(h[+b.dataset.open]));
  $("#saveNo").onclick = () => { const v = parseInt($("#startNo").value, 10); if (v > 0) { store.set("next", v); toast(`Next receipt is No. ${v}`); } };
}
let reprintRec = null;
function openReprint(r) { reprintRec = r; $("#reprintTitle").textContent = `Receipt No. ${r.no}`; $("#reprintHost").innerHTML = receiptHTML(r, S.opts.paper); openSheet("reprintSheet"); }

/* ===================== wire up ===================== */
function toggleView() { S.view = S.view === "owner" ? "customer" : "owner"; store.set("view", S.view); closeSheets(); render(); toast(S.view === "owner" ? "Owner View. Only you see what you make." : "Your numbers are hidden. Safe to show the customer."); }
$("#viewBtn").onclick = toggleView;
$("#toCustomer").onclick = toggleView;
$("#silverLine").onclick = () => openSheet("silverSheet");
$("#helpBtn").onclick = () => openSheet("helpSheet");
$("#moreBtn").onclick = () => openSheet("moreSheet");
$$(".sheet").forEach(s => s.addEventListener("click", e => { if (e.target === s || e.target.closest("[data-close]")) s.hidden = true; }));
$("#changeWhat").onclick = () => openSheet("whatSheet");
$("#changeHow").onclick = () => openSheet("howSheet");
$("#pad").addEventListener("click", e => { const b = e.target.closest("button"); if (b) key(b.dataset.k); });
document.addEventListener("keydown", e => {
  if (document.body.dataset.screen !== "sale" || S.paid || sheetOpen() || e.target.matches("input,textarea") || e.metaKey || e.ctrlKey) return;
  if (/^[0-9.]$/.test(e.key)) key(e.key); else if (e.key === "Backspace") key("back"); else if (e.key === "Enter" && !$("#payBtn").disabled) openConfirm();
});
$("#items").addEventListener("click", e => {
  const b = e.target.closest("[data-rm]"); if (!b) return; const [gone] = S.items.splice(+b.dataset.rm, 1);
  if (!S.items.length && !draftHas()) S.lock = null;
  render(); toast(`${describe(gone).title} removed`);
});
$("#addAnother").onclick = addItem;
$("#payBtn").onclick = openConfirm;
$("#confirmYes").onclick = pay;
$("#paidBy").onclick = e => { const b = e.target.closest("button"); if (b) { S.paidBy = b.dataset.p; $$("#paidBy button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); } };
$("#useNew").onclick = () => { const sp = spotNow(); if (!sp) return; S.lock = { price: sp, at: market.manual?.at || market.silver?.fetchedAt || new Date().toISOString() }; repriceAll(sp); render(); toast(`Now priced at ${money(sp)}`); };
$("#otherAmount").onclick = () => { const l = draftLine(); $("#otherInput").value = S.draft.override || ""; $("#otherInput").placeholder = l ? l.offer.toFixed(2) : "0.00"; openSheet("amountSheet"); setTimeout(() => $("#otherInput").focus(), 60); };
$("#useOther").onclick = () => { const v = parseFloat($("#otherInput").value); if (v > 0) { S.draft.override = String(v); closeSheets(); render(); } };
$("#clearOther").onclick = () => { S.draft.override = ""; closeSheets(); render(); };
$("#printBtn").onclick = () => { doPrint(current(), S.opts.paper); if (S.paid) { S.paid.printed = true; renderPaid(); } };
$("#pdfBtn").onclick = () => doPdf(current(), S.opts.paper);
$("#paperLink").onclick = () => { S.opts.paper = S.opts.paper === "thermal" ? "letter" : "thermal"; store.set("opts", S.opts); render(); };
$("#rpPrint").onclick = () => reprintRec && doPrint(reprintRec, S.opts.paper);
$("#rpPdf").onclick = () => reprintRec && doPdf(reprintRec, S.opts.paper);
$("#nextCustomer").onclick = newCustomer;
document.addEventListener("visibilitychange", () => { if (!document.hidden && (!market.checkedAt || Date.now() - new Date(market.checkedAt) > CONFIG.REFRESH_MS)) loadMarket(); });

render(); paintMarket(); loadMarket(); setInterval(loadMarket, CONFIG.REFRESH_MS);
function linkReceipt(no, customerId) {   // remember which customer a saved receipt belongs to
  const h = store.get("history", []); const r = h.find(x => x.no === no); if (r) { r.customerId = customerId; store.set("history", h); }
}
const receiptHistory = () => store.get("history", []);
window.__ag = { S, market, openHistory, openReprint, openSheet, toast, history: receiptHistory, linkReceipt, newCustomer, loadMarket, spotNow, toggleView, key, addItem, pay, current, buildReceiptPdf: (r, k) => buildReceiptPdf(r, k), render, get state() { return S; } };
