/* AG Refining owner dashboard: the sale, one calm page at a time.
   Customer (pick one, or First and Last Name, then Business, Phone, Email), then each item as three pages
   (Purity Type, Description and To Be Determined, Weight on a calculator pad), then the items, then Pay.
   The payout is market value (live $/oz x weight x purity) times the percentage Dennis sets on the Pay page.
   Items marked To Be Determined make an assay ticket instead: saved without paying, reopened when the lab result is in.
   A progress bar runs across the top, the main button sits in a bar at the bottom so it is never below the fold,
   and every finished step answers with a short buzz (where the device has one) and a gold check. */
import { METALS, PURITIES, COINS, UNITS, metalById, coinById, priceTicket, describeItem, money, perOz, clampPct, fineOf, toGrams, unitById } from "./metals.mjs";
import { book, tickets, takeNo, addReceipt, updateReceipt, opts, setOpt } from "./data.mjs";
import { typePhone, normalizePhone, formatPhone, fullName, orderFromReceipt } from "./book.mjs";
import { spotAll, spotFor, isManual, onPrices } from "./prices.mjs";
import { printRecord, savePdf, emailRecord, toast, openSheet, closeSheets, canOfferThanks, openThanks } from "./actions.mjs";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const host = () => $("#saleHost");
const PCT_CHIPS = [25, 40, 50, 60, 65, 70, 75, 80, 85, 90];
const blankForm = () => ({ first: "", last: "", business: "", phone: "", email: "" });
const blankDraft = (tab = "silver") => ({ tab, purity: tab === "silver" ? "ag925" : null, coin: null, count: "", description: "", tbd: false, amount: "", unit: "g", pad: "amount" });

// Every page of the sale, in order. The progress bar fills along this list; its four labels group the pages.
const PAGES = ["customer", "cname", "ccontact", "purity", "details", "weight", "items", "pay", "paid"];
const STAGES = [["Customer", ["customer", "cname", "ccontact"]], ["Item", ["purity", "details", "weight"]], ["Review", ["items"]], ["Pay", ["pay", "paid", "saved"]]];

const fresh = () => ({ step: "customer", customerId: null, form: blankForm(), query: "", items: [], editing: null, draft: blankDraft(),
  pct: opts().pct, lock: null, ticketId: null, no: null, paid: null, saved: null, printed: false, emailed: false });
export const S = fresh();

export const inProgress = () => !!S.customerId && !S.paid && !S.saved;
export const finished = () => !!(S.paid || S.saved);

/* ---------------- feel: a short buzz and a gold check for every finished step ---------------- */
const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export function done(label, pattern = 12) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch {}
  const el = $("#doneMark"); if (!el) return;
  el.querySelector("span").textContent = label; el.hidden = false;
  el.classList.remove("is-on"); void el.offsetWidth; el.classList.add("is-on");
  clearTimeout(done.t); done.t = setTimeout(() => { el.hidden = true; el.classList.remove("is-on"); }, quiet() ? 1400 : 1700);
  done.log.push(label);
}
done.log = [];

/* ---------------- starting points ---------------- */
export function start({ customerId = null, ticketId = null } = {}) {
  Object.assign(S, fresh());
  if (ticketId) {
    const t = tickets.get(ticketId);
    if (t) Object.assign(S, { customerId: t.customerId, items: t.items.map((i) => ({ ...i })), ticketId: t.id, no: t.no, step: "items" });
  } else if (customerId && book.get(customerId)) Object.assign(S, { customerId, step: S.items.length ? "items" : "purity" });
  render();
}

const customer = () => (S.customerId ? book.get(S.customerId) : null);
const anyTbd = () => S.items.some((i) => i.tbd);
const priced = () => priceTicket(S.items, S.lock?.prices || spotAll(), S.pct);
const metalsUsed = () => [...new Set(S.items.map((i) => fineOf(i)?.metal).filter(Boolean))];

/* ---------------- paint ---------------- */
export function render() {
  const h = host(); if (!h) return;
  document.body.dataset.step = S.step;
  paintProgress();
  const page = { customer: customerPage, cname: namePage, ccontact: contactPage, purity: purityPage, details: detailsPage, weight: weightPage, items: itemsPage, pay: payPage, paid: paidPage, saved: savedPage }[S.step]();
  h.innerHTML = `<section class="s-page" data-page="${S.step}">${page.body}</section>${page.bar ? `<div class="s-bar"><div class="s-bar-in">${page.bar}</div></div>` : ""}`;
  if (S.step === "customer") paintCustomerList();
  if (S.step === "purity") paintPurity();
  if (S.step === "weight") paintWeight();
  if (S.step === "pay") paintPay();
  if (S.step === "paid" || S.step === "saved") initPad();
}
function paintProgress() {
  const page = S.step === "saved" ? "paid" : S.step, at = Math.max(0, PAGES.indexOf(page));
  const fill = Math.round((at / (PAGES.length - 1)) * 1000) / 10;
  const bar = $("#progress"); if (!bar) return;
  bar.style.setProperty("--fill", `${fill}%`);
  bar.setAttribute("aria-valuenow", String(Math.round(fill)));
  $$("#progress li").forEach((li, i) => { const [, pages] = STAGES[i], first = PAGES.indexOf(pages[0]);
    li.dataset.now = String(pages.includes(S.step)); li.dataset.done = String(!pages.includes(S.step) && at > first); });
  $("#progressText").textContent = S.step === "paid" ? "Paid" : S.step === "saved" ? "Saved For The Lab" : `Step ${STAGES.findIndex(([, p]) => p.includes(S.step)) + 1} Of 4`;
}
const go = (step) => { S.step = step; render(); window.scrollTo(0, 0); const h1 = host().querySelector("h1"); if (h1 && !matchMedia("(pointer: coarse)").matches) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); } };
const back = (to) => `<button class="o-btn o-btn-quiet s-back" type="button" data-go="${to}">Back</button>`;

const who = () => { const c = customer(); if (!c) return "";
  return `<div class="s-who"><span>Selling</span><b>${esc(fullName(c))}</b>${c.business ? `<em>${esc(c.business)}</em>` : ""}</div>`; };

/* ---------------- 1. Customer ---------------- */
function customerPage() {
  const waiting = tickets.all();
  return { body: `
    <p class="s-eyebrow">Customer</p><h1>Who Is Selling?</h1>
    <button class="s-choice s-choice-main" type="button" id="newCustomer" data-go="cname"><span class="s-choice-title">New Customer</span><span class="s-choice-sub">First and last name, then their details</span></button>
    ${waiting.length ? `<h2 class="s-sub">Waiting On Assay</h2><ul class="o-list">${waiting.map(ticketRow).join("")}</ul>` : ""}
    <h2 class="s-sub">Or Pick A Customer</h2>
    <input class="o-input" id="custSearch" type="search" placeholder="Search Name, Business Or Phone" value="${esc(S.query)}" aria-label="Search Customers" autocomplete="off">
    <ul class="o-list" id="custList"></ul>`, bar: "" };
}
export const ticketRow = (t) => { const c = book.get(t.customerId);
  return `<li><button class="o-row" type="button" data-ticket="${esc(t.id)}"><span class="o-row-main"><b>${esc(c ? fullName(c) : t.customer || "Customer")}</b><small>Ticket ${esc(t.no)} · ${t.items.length} ${t.items.length === 1 ? "Item" : "Items"}</small></span><span class="o-row-side">Waiting</span></button></li>`; };
function paintCustomerList() {
  const list = $("#custList"); if (!list) return;
  const rows = book.search(S.query).slice(0, S.query ? 30 : 8);
  list.innerHTML = rows.length ? rows.map((c) => `<li><button class="o-row" type="button" data-pick="${esc(c.id)}"><span class="o-row-main"><b>${esc(fullName(c))}</b><small>${esc([c.business, c.phone ? formatPhone(c.phone) : ""].filter(Boolean).join(" · ")) || "&nbsp;"}</small></span></button></li>`).join("")
    : `<li class="o-empty">${book.all().length ? "No Match" : "No Customers Yet"}</li>`;
}
function namePage() {
  const f = S.form;
  return { body: `
    <p class="s-eyebrow">New Customer</p><h1>Their Name</h1>
    <form class="s-card" id="nameForm" autocomplete="off" novalidate>
      <label class="o-label" for="cFirst">First Name</label><input class="o-input o-input-lg" id="cFirst" data-f="first" value="${esc(f.first)}" autocapitalize="words" autocomplete="off" enterkeyhint="next">
      <label class="o-label" for="cLast">Last Name</label><input class="o-input o-input-lg" id="cLast" data-f="last" value="${esc(f.last)}" autocapitalize="words" autocomplete="off" enterkeyhint="next">
    </form>`, bar: `${back("customer")}<button class="o-btn o-btn-primary" type="submit" form="nameForm" id="nameNext" ${f.first.trim() ? "" : "disabled"}>Next</button>` };
}
function contactPage() {
  const f = S.form, match = normalizePhone(f.phone) ? book.byPhone(f.phone) : null;
  return { body: `
    <p class="s-eyebrow">New Customer</p><h1>${esc(f.first)}'s Details</h1>
    <form class="s-card" id="contactForm" autocomplete="off" novalidate>
      <label class="o-label" for="cBiz">Business Name <em>(If Any)</em></label><input class="o-input" id="cBiz" data-f="business" value="${esc(f.business)}" autocapitalize="words" autocomplete="off">
      <label class="o-label" for="cPhone">Phone</label><input class="o-input" id="cPhone" data-f="phone" type="tel" inputmode="tel" value="${esc(f.phone)}" placeholder="(713) 555-0100" autocomplete="off">
      <div id="cMatch">${match ? matchNote(match) : ""}</div>
      <label class="o-label" for="cEmail">Email</label><input class="o-input" id="cEmail" data-f="email" type="email" inputmode="email" value="${esc(f.email)}" autocapitalize="off" autocomplete="off">
    </form>`, bar: `${back("cname")}<button class="o-btn o-btn-primary" type="submit" form="contactForm" id="custNext">Save Customer</button>` };
}
const matchNote = (m) => `<div class="s-match"><span>Already In Your Book: <b>${esc(fullName(m))}</b></span><button class="o-btn o-btn-secondary" type="button" data-pick="${esc(m.id)}">Use ${esc(m.first || "Them")}</button></div>`;
function saveNewCustomer() {
  const f = S.form;
  const c = book.save({ first: f.first.trim(), last: f.last.trim(), business: f.business.trim(), phone: normalizePhone(f.phone), email: f.email.trim() });
  S.customerId = c.id; S.form = blankForm();
  done("Customer Saved", [10, 40, 10]); openItem(-1);
}
function pickCustomer(id) { S.customerId = id; S.form = blankForm(); done("Customer Picked"); S.items.length ? go("items") : openItem(-1); }

/* ---------------- 2. Item: Purity Type, Description and To Be Determined, Weight ---------------- */
const itemHead = (n) => `<p class="s-eyebrow">${S.editing >= 0 ? "Edit Item" : `Item ${S.items.length + 1}`} · ${n} Of 3</p>`;
function purityPage() {
  const d = S.draft;
  return { body: `${who()}${itemHead(1)}<h1>Purity Type</h1>
    <div class="s-tabs" role="group" aria-label="Metal">${[...METALS.map((m) => [m.id, m.label]), ["coins", "Coins"]].map(([id, label]) => `<button type="button" data-tab="${id}" aria-pressed="${d.tab === id}">${label}</button>`).join("")}</div>
    <div class="o-tiles" id="purityTiles"></div>
    <p class="s-note" id="tbdNote" ${d.tbd ? "" : "hidden"}>Marked To Be Determined. The lab sets the purity.</p>`,
    bar: `<button class="o-btn o-btn-quiet s-back" type="button" data-act="cancel-item">${S.items.length || S.editing >= 0 ? "Back" : "Cancel"}</button><button class="o-btn o-btn-primary" type="button" id="purityNext" data-act="purity-next">Next</button>` };
}
function paintPurity() {
  const d = S.draft, tiles = $("#purityTiles");
  $$("[data-tab]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tab === d.tab)));
  tiles.innerHTML = d.tab === "coins"
    ? COINS.map((c) => `<button class="o-tile" type="button" data-coin="${c.id}" aria-pressed="${d.coin === c.id}">${esc(c.label)}</button>`).join("")
    : PURITIES.filter((p) => p.metal === d.tab).map((p) => `<button class="o-tile" type="button" data-purity="${p.id}" aria-pressed="${d.purity === p.id}">${esc(p.label)}</button>`).join("");
  tiles.classList.toggle("is-muted", d.tbd);
  // A metal is enough to move on: with no purity picked, the next page starts on To Be Determined. A coin needs its coin.
  $("#purityNext").disabled = d.tab === "coins" && !d.coin;
}
function detailsPage() {
  const d = S.draft;
  if (d.tab !== "coins" && !d.purity) d.tbd = true;           // no purity picked: the lab will set it
  return { body: `${who()}${itemHead(2)}<h1>Description</h1>
    <div class="s-card">
      <label class="o-label" for="itemDesc">Description</label>
      <input class="o-input o-input-lg" id="itemDesc" value="${esc(d.description)}" placeholder="Example: Class Ring, Broken Chains" autocapitalize="words" autocomplete="off" enterkeyhint="next">
      <label class="o-check s-tbd"><input type="checkbox" id="itemTbd" ${d.tbd ? "checked" : ""}><span><b>To Be Determined</b><small>Purity waits on the lab assay</small></span></label>
      <p class="s-note" id="needPurity" ${detailsOk() ? "hidden" : ""}>Go Back And Pick A Purity, Or Keep To Be Determined.</p>
    </div>`, bar: `${back("purity")}<button class="o-btn o-btn-primary" type="button" id="detailsNext" data-act="details-next" ${detailsOk() ? "" : "disabled"}>Next</button>` };
}
const detailsOk = () => { const d = S.draft; return d.tbd || (d.tab === "coins" ? !!d.coin : !!d.purity); };
function weightPage() {
  const d = S.draft, coin = d.tab === "coins" && d.coin && !d.tbd ? coinById(d.coin) : null;
  return { body: `${who()}${itemHead(3)}<h1>Weight</h1>
    <div class="s-calc">
      <div class="s-displays">
        ${coin ? `<button class="s-display" type="button" data-pad="count" id="coinCount"><span>How Many Coins</span><b class="num" data-val></b><em>${esc(coin.label)}</em></button>` : ""}
        <button class="s-display" type="button" data-pad="amount" id="itemWeight"><span>Weight</span><b class="num" data-val></b><em id="weightUnit"></em></button>
      </div>
      <div class="s-units" role="group" aria-label="Unit">${UNITS.map((u) => `<button type="button" data-unit="${u.id}" aria-pressed="${d.unit === u.id}">${u.label}</button>`).join("")}</div>
      <div class="s-pad" id="pad">${["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"].map((k) => `<button type="button" data-k="${k}"${k === "back" ? ' aria-label="Delete"' : ""}>${k === "back" ? '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M18 12h22v24H18L8 24z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M24 19l10 10M34 19L24 29" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>' : k}</button>`).join("")}</div>
      <p class="s-preview owner-only" id="itemPreview"></p>
    </div>`, bar: `${back("details")}<button class="o-btn o-btn-primary" type="button" id="saveItem" data-act="save-item">${S.editing >= 0 ? "Save Item" : "Add Item"}</button>` };
}
function paintWeight() {
  const d = S.draft, coin = d.tab === "coins" && d.coin && !d.tbd;
  if (!coin && d.pad === "count") d.pad = "amount";
  $$("[data-pad]").forEach((b) => { const v = b.dataset.pad === "count" ? d.count : d.amount; b.querySelector("[data-val]").textContent = v || "0"; b.classList.toggle("is-active", b.dataset.pad === d.pad); });
  $("#weightUnit").textContent = unitById(d.unit).label;
  $$("[data-unit]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.unit === d.unit)));
  const item = draftItem(), f = fineOf(item), spot = f ? spotFor(f.metal) : 0;
  $("#saveItem").disabled = !itemValid(item);
  $("#itemPreview").textContent = f && toGrams(item.amount, item.unit) > 0 && spot ? `Market Value ${money(priceTicket([item], spotAll(), 100).value)} at ${perOz(spot)}` : "";
}
function typeKey(k) {
  const d = S.draft, field = d.pad === "count" ? "count" : "amount"; let v = String(d[field] || "");
  if (k === "back") v = v.slice(0, -1);
  else if (k === ".") { if (field === "count" || v.includes(".")) return; v = (v || "0") + "."; }
  else { if (v.replace(".", "").length >= 9) return; v = v === "0" ? k : v + k; }
  d[field] = v;
  if (field === "count") { const c = coinById(d.coin); d.amount = v ? String(Math.round(Number(v) * c.grams * 100) / 100) : ""; d.unit = "g"; }
  paintWeight();
}
const draftItem = () => { const d = S.draft;
  return { metal: d.tab === "coins" ? coinById(d.coin)?.metal || "silver" : d.tab, purity: d.tab === "coins" || d.tbd ? null : d.purity, coin: d.tab === "coins" && !d.tbd ? d.coin : null,
    count: d.coin && d.count ? Number(d.count) || 0 : 0, description: d.description.trim(), tbd: d.tbd, amount: String(d.amount).trim(), unit: d.unit }; };
const itemValid = (i) => toGrams(i.amount, i.unit) > 0 && (i.tbd || !!i.purity || !!i.coin);
function openItem(index = -1) {
  S.editing = index;
  if (index >= 0) { const it = S.items[index];
    S.draft = { tab: it.coin ? "coins" : it.metal, purity: it.purity, coin: it.coin, count: it.count ? String(it.count) : "", description: it.description || "", tbd: !!it.tbd, amount: it.amount, unit: it.unit, pad: "amount" };
    if (S.ticketId && it.tbd) S.draft.tbd = false;           // reopened ticket: he is here to set the purity
  } else S.draft = blankDraft(S.items.length ? S.items[S.items.length - 1].metal : "silver");
  go("purity");
}
function saveItem() {
  const item = draftItem(); if (!itemValid(item)) return;
  const editing = S.editing >= 0;
  if (editing) S.items[S.editing] = item; else S.items.push(item);
  S.editing = null; done(editing ? "Item Saved" : "Item Added", [10, 40, 10]); go("items");
}

/* ---------------- 3. Review the items ---------------- */
function itemsPage() {
  const tbd = anyTbd(), n = S.items.length;
  const rows = S.items.map((it, i) => { const d = describeItem(it);
    return `<li class="s-item ${it.tbd ? "is-tbd" : ""}"><div class="s-item-text"><b>${esc(d.title)}</b><span>${esc(d.purity)}</span><span>${esc(d.weight)}</span></div>
      <div class="s-item-acts"><button class="o-btn ${it.tbd && S.ticketId ? "o-btn-primary" : "o-btn-secondary"}" type="button" data-edit="${i}">${it.tbd && S.ticketId ? "Set Purity" : "Edit"}</button><button class="o-link" type="button" data-remove="${i}">Remove</button></div></li>`; }).join("");
  const primary = !n ? `<button class="o-btn o-btn-primary" type="button" id="addItem" data-act="add-item">Add An Item</button>`
    : tbd ? `<button class="o-btn o-btn-primary" type="button" id="saveTicket" data-act="save-ticket">${S.ticketId ? "Save Ticket" : "Save For Lab Assay"}</button>`
    : `<button class="o-btn o-btn-primary" type="button" id="toPay" data-act="to-pay">Next</button>`;
  return { body: `${who()}<p class="s-eyebrow">Review</p><h1>${S.ticketId ? `Ticket ${esc(S.no)}` : n === 1 ? "1 Item" : `${n} Items`}</h1>
    ${n ? `<ul class="s-items">${rows}</ul>` : `<p class="o-empty">No Items Yet</p>`}
    ${n ? `<button class="s-add" type="button" id="addAnother" data-act="add-item"><span aria-hidden="true">+</span> Add Another Item</button>` : ""}
    ${tbd ? `<p class="s-note">Items marked To Be Determined wait for the lab assay. Save the ticket now and pay when the result comes back.</p>` : ""}
    <p class="s-quiet"><button class="o-link" type="button" data-act="cancel-sale">${S.ticketId ? "Close Ticket" : "Cancel Sale"}</button></p>`,
    bar: `${S.ticketId ? "" : `<button class="o-btn o-btn-quiet s-back" type="button" data-act="change-customer">Customer</button>`}${primary}` };
}

/* ---------------- 4. Pay ---------------- */
function lockPrices() { S.lock = { prices: spotAll(), at: new Date().toISOString(), manual: Object.fromEntries(METALS.map((m) => [m.id, isManual(m.id)])) }; }
function payPage() {
  const t = priced();
  return { body: `${who()}
    <p class="s-eyebrow owner-only">Pay</p><h1 class="owner-only">Set The Payout</h1><h1 class="customer-only">Your Payout</h1>
    <div class="s-pay-grid">
      <div>
        <table class="s-lines"><thead><tr><th>Item</th><th class="owner-only">Market Value</th><th>Pay</th></tr></thead><tbody>
          ${t.lines.map((l) => { const d = describeItem(l.item); return `<tr><td><b>${esc(d.title)}</b><span>${esc(d.purity)} · ${esc(d.weight)}</span></td><td class="owner-only num">${money(l.value)}</td><td class="num" data-line-pay>${money(l.pay)}</td></tr>`; }).join("")}
        </tbody></table>
        <p class="s-used" id="pricesUsed"></p>
        <p class="s-warn" id="priceWarn" hidden>No price for this metal yet. Open Menu, Set Today's Prices.</p>
      </div>
      <div class="s-pct owner-only">
        <div class="s-pct-top"><span>Market Value</span><b class="num" id="mvOut">${money(t.value)}</b></div>
        <div class="s-pct-row"><button class="o-btn o-btn-secondary s-step-btn" type="button" data-pct-step="-1" aria-label="One Percent Less">&minus;</button>
          <output class="num" id="pctOut" aria-live="polite">${S.pct}%</output>
          <button class="o-btn o-btn-secondary s-step-btn" type="button" data-pct-step="1" aria-label="One Percent More">+</button></div>
        <div class="s-chips" role="group" aria-label="Percentage">${PCT_CHIPS.map((p) => `<button type="button" data-pct="${p}" aria-pressed="${S.pct === p}">${p}%</button>`).join("")}</div>
        <label class="o-label" for="pctOther">Any Other Percentage</label>
        <input class="o-input" id="pctOther" inputmode="decimal" placeholder="Type A Percentage" autocomplete="off">
        <div class="s-pct-top s-margin"><span>Your Margin</span><b class="num" id="marginOut">${money(t.margin)}</b></div>
      </div>
    </div>`,
    bar: `<button class="o-btn o-btn-quiet s-back owner-only" type="button" data-go="items">Back</button><div class="s-payout"><span>We Pay</span><b class="num" id="payOut">${money(t.pay)}</b></div><button class="o-btn o-btn-pay" type="button" id="payNow" data-act="pay-now">Pay Now</button>` };
}
function paintPay() {
  const t = priced();
  $("#mvOut").textContent = money(t.value); $("#marginOut").textContent = money(t.margin); $("#payOut").textContent = money(t.pay); $("#pctOut").textContent = `${S.pct}%`;
  $$("[data-line-pay]").forEach((el, i) => { el.textContent = money(t.lines[i].pay); });
  $$("[data-pct]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.pct === S.pct)));
  const missing = metalsUsed().filter((m) => !(S.lock.prices[m] > 0));
  $("#priceWarn").hidden = !missing.length;
  $("#payNow").disabled = !!missing.length || !(t.pay > 0);
  $("#pricesUsed").innerHTML = metalsUsed().filter((m) => S.lock.prices[m] > 0).map((m) => `${metalById(m).label} ${perOz(S.lock.prices[m])}${S.lock.manual[m] ? " (Your Price)" : ""}`).join(" · ")
    + ` <button class="o-link owner-only" type="button" data-act="relock">Use Latest Prices</button>`;
}
function setPct(p) { S.pct = clampPct(p); setOpt("pct", S.pct); paintPay(); }

function pay(method) {
  const t = priced(); if (!t.ready || !(t.pay > 0)) return;
  const c = customer(), used = metalsUsed();
  const r = {
    no: S.no || takeNo(), at: new Date().toISOString(), customerId: c?.id || null, customer: c ? fullName(c) : "Customer",
    business: c?.business || "", phone: c?.phone || "", email: c?.email || "", paidBy: method, paid: true,
    lines: t.lines.map((l) => ({ ...describeItem(l.item), amount: l.pay })), total: t.pay,
    prices: Object.fromEntries(used.map((m) => [m, S.lock.prices[m]])), pricesAt: S.lock.at, signature: null,
    private: { value: t.value, margin: t.margin, pct: S.pct }          // Owner View only, never printed
  };
  addReceipt(r);
  if (c) book.save({ id: c.id }, orderFromReceipt(r));
  if (S.ticketId) tickets.remove(S.ticketId);
  S.paid = r; closeSheets(); go("paid");
  done("Sale Complete", [15, 60, 25]);
  document.dispatchEvent(new CustomEvent("ag:paid", { detail: r }));
}

/* ---------------- after: paid, or saved for the lab ---------------- */
const CHECK = `<svg class="s-check" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" fill="none" stroke="#b8913f" stroke-width="3"/><circle cx="60" cy="60" r="44" fill="#1f5d3a"/><path d="M40 61l14 14 27-29" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const signPad = () => `<div class="s-sign"><div class="s-sign-head"><span>Customer Signs Here</span><button class="o-link" type="button" data-act="sig-clear">Clear</button></div><canvas id="sigPad" aria-label="Customer Signature Pad"></canvas></div>`;
function paidPage() {
  const r = S.paid, firstDone = S.printed || S.emailed, thanks = canOfferThanks(r);
  return { body: `<div class="s-done">${CHECK}
    <h1><span>Paid</span> <b class="num" id="paidAmt">${money(r.total)}</b></h1>
    <p class="s-done-sub">Receipt ${esc(r.no)} · ${esc(r.paidBy)}</p></div>
    ${signPad()}
    <div class="s-done-row"><button class="o-btn o-btn-secondary" type="button" id="emailBtn" data-act="email">Email Receipt</button>
      <button class="o-btn o-btn-secondary" type="button" id="pdfBtn" data-act="pdf">Save PDF</button>
      ${thanks ? `<button class="o-btn o-btn-secondary" type="button" id="thankBtn" data-act="thanks">Text Thank You</button>` : ""}</div>`,
    bar: `<button class="o-btn ${firstDone ? "o-btn-secondary" : "o-btn-primary"}" type="button" id="printBtn" data-act="print">Print Receipt</button>
      <button class="o-btn ${firstDone ? "o-btn-pay" : "o-btn-secondary"}" type="button" id="nextCustomer" data-act="next-customer">Next Customer</button>` };
}
function saveTicket() {
  const c = customer(), no = S.no || takeNo(), old = S.ticketId ? tickets.get(S.ticketId) : null;
  const t = { id: S.ticketId || `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, no, at: old?.at || new Date().toISOString(),
    updatedAt: new Date().toISOString(), customerId: c?.id || null, customer: c ? fullName(c) : "Customer", items: S.items.map((i) => ({ ...i })), signature: old?.signature || null, signedAt: old?.signedAt || null };
  tickets.save(t);
  S.ticketId = t.id; S.no = no; S.saved = ticketRecord(t); go("saved");
  done("Ticket Saved", [10, 40, 10]);
}
export function ticketRecord(t) { const c = book.get(t.customerId);
  return { ticket: true, ticketId: t.id, no: t.no, at: t.at, customerId: t.customerId, customer: c ? fullName(c) : t.customer, business: c?.business || "", phone: c?.phone || "", email: c?.email || "",
    lines: t.items.map((i) => ({ ...describeItem(i), amount: 0 })), total: 0, signature: t.signature || null, signedAt: t.signedAt || null }; }
function savedPage() {
  const r = S.saved, firstDone = S.printed || S.emailed;
  return { body: `<div class="s-done"><p class="s-eyebrow">Assay Ticket</p><h1>Ticket Saved</h1>
    <p class="s-done-sub">Ticket ${esc(r.no)} · Waiting On Lab Assay</p></div>
    <p class="s-note">Find it under Customers when the result comes back, then pay from there.</p>
    ${signPad()}
    <div class="s-done-row"><button class="o-btn o-btn-secondary" type="button" id="emailBtn" data-act="email">Email Ticket</button>
      <button class="o-btn o-btn-secondary" type="button" id="pdfBtn" data-act="pdf">Save PDF</button></div>`,
    bar: `<button class="o-btn ${firstDone ? "o-btn-secondary" : "o-btn-primary"}" type="button" id="printBtn" data-act="print">Print Ticket</button>
      <button class="o-btn ${firstDone ? "o-btn-primary" : "o-btn-secondary"}" type="button" id="doneBtn" data-act="done">Done</button>` };
}
const record = () => S.paid || S.saved;
function afterFirst() { S.printed = true; render(); }

/* ---------------- signature pad ---------------- */
let pad = null;
function initPad() {
  const cv = $("#sigPad"); if (!cv) return;
  const box = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(box.width * dpr); cv.height = Math.round(box.height * dpr);
  const ctx = cv.getContext("2d"); ctx.scale(dpr, dpr); ctx.lineWidth = 2.6; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#102a43";
  pad = { cv, ctx, w: Math.round(box.width), h: Math.round(box.height), strokes: (record()?.signature?.strokes || []).map((s) => [...s]), cur: null };
  drawSaved();
  const pt = (e) => { const b = cv.getBoundingClientRect(); return [Math.round((e.clientX - b.left) * 10) / 10, Math.round((e.clientY - b.top) * 10) / 10]; };
  cv.addEventListener("pointerdown", (e) => { e.preventDefault(); cv.setPointerCapture(e.pointerId); pad.cur = pt(e); pad.strokes.push(pad.cur); });
  cv.addEventListener("pointermove", (e) => { if (!pad.cur) return; const [x, y] = pt(e), n = pad.cur.length; ctx.beginPath(); ctx.moveTo(pad.cur[n - 2], pad.cur[n - 1]); ctx.lineTo(x, y); ctx.stroke(); pad.cur.push(x, y); });
  const end = () => { if (!pad.cur) return; if (pad.cur.length === 2) pad.cur.push(pad.cur[0] + 0.5, pad.cur[1] + 0.5); pad.cur = null; keepSignature(); };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end); cv.addEventListener("pointerleave", end);
}
function drawSaved() { if (!pad) return; const { ctx } = pad; ctx.clearRect(0, 0, pad.w, pad.h);
  pad.strokes.forEach((s) => { ctx.beginPath(); ctx.moveTo(s[0], s[1]); for (let i = 2; i < s.length; i += 2) ctx.lineTo(s[i], s[i + 1]); ctx.stroke(); }); }
function keepSignature() {
  const sig = pad.strokes.length ? { w: pad.w, h: pad.h, strokes: pad.strokes.map((s) => [...s]) } : null, at = sig ? new Date().toISOString() : null;
  if (S.paid) { S.paid.signature = sig; S.paid.signedAt = at; updateReceipt(S.paid.no, { signature: sig, signedAt: at }); }
  if (S.saved) { S.saved.signature = sig; S.saved.signedAt = at; const t = tickets.get(S.saved.ticketId); if (t) tickets.save({ ...t, signature: sig, signedAt: at }); }
}

/* ---------------- taps ---------------- */
const inSale = (el) => { const h = host(); return h && h.contains(el); };
document.addEventListener("click", (e) => {
  const t = e.target; if (!inSale(t)) return;
  const act = t.closest("[data-act]")?.dataset.act;
  const pick = t.closest("[data-pick]"); if (pick) return pickCustomer(pick.dataset.pick);
  const tk = t.closest("[data-ticket]"); if (tk) return start({ ticketId: tk.dataset.ticket });
  const tab = t.closest("[data-tab]"); if (tab) { const d = S.draft; d.tab = tab.dataset.tab; d.purity = null; d.coin = null; d.count = ""; return paintPurity(); }
  const pur = t.closest("[data-purity]"); if (pur) { S.draft.purity = pur.dataset.purity; S.draft.tbd = false; $("#tbdNote").hidden = true; return paintPurity(); }
  const coin = t.closest("[data-coin]"); if (coin) { const d = S.draft; d.coin = coin.dataset.coin; d.tbd = false; d.unit = "g"; d.pad = "count";
    if (!d.description) d.description = coinById(d.coin).label; $("#tbdNote").hidden = true; return paintPurity(); }
  const k = t.closest("[data-k]"); if (k) return typeKey(k.dataset.k);
  const pd = t.closest("[data-pad]"); if (pd) { S.draft.pad = pd.dataset.pad; return paintWeight(); }
  const unit = t.closest("[data-unit]"); if (unit) { S.draft.unit = unit.dataset.unit; return paintWeight(); }
  const ed = t.closest("[data-edit]"); if (ed) return openItem(+ed.dataset.edit);
  const rm = t.closest("[data-remove]"); if (rm) { S.items.splice(+rm.dataset.remove, 1); return render(); }
  const pc = t.closest("[data-pct]"); if (pc) { $("#pctOther").value = ""; return setPct(+pc.dataset.pct); }
  const ps = t.closest("[data-pct-step]"); if (ps) { $("#pctOther").value = ""; return setPct(Math.round(S.pct) + +ps.dataset.pctStep); }
  switch (act) {
    case "change-customer": if (S.ticketId) return; S.customerId = null; return go("customer");
    case "add-item": return openItem(-1);
    case "cancel-item": S.editing = null; return S.items.length ? go("items") : (S.customerId = null, go("customer"));
    case "purity-next": done("Purity Set"); return go("details");
    case "details-next": done("Description Set"); return go("weight");
    case "save-item": return saveItem();
    case "to-pay": lockPrices(); done("Items Ready"); return go("pay");
    case "relock": lockPrices(); paintPay(); return toast("Latest Prices");
    case "pay-now": return openSheet("paySheet");
    case "save-ticket": return saveTicket();
    case "cancel-sale": Object.assign(S, fresh()); location.hash = "#/"; return;
    case "print": printRecord(record()); return afterFirst();
    case "pdf": return savePdf(record());
    case "email": return emailRecord(record(), () => { S.emailed = true; render(); });
    case "thanks": return openThanks(S.paid, () => render());
    case "sig-clear": if (pad) { pad.strokes = []; drawSaved(); keepSignature(); } return;
    case "next-customer": Object.assign(S, fresh()); render(); window.scrollTo(0, 0); return;
    case "done": Object.assign(S, fresh()); location.hash = "#/"; return;
  }
  const g = t.closest("[data-go]"); if (g) return go(g.dataset.go);
});
document.addEventListener("submit", (e) => {
  if (e.target.id === "nameForm") { e.preventDefault(); if (S.form.first.trim()) go("ccontact"); }
  if (e.target.id === "contactForm") { e.preventDefault(); saveNewCustomer(); }
});
document.addEventListener("input", (e) => {
  const t = e.target; if (!inSale(t)) return;
  if (t.dataset.f) {
    if (t.dataset.f === "phone") t.value = typePhone(t.value);
    S.form[t.dataset.f] = t.value;
    if (t.dataset.f === "first") $("#nameNext").disabled = !S.form.first.trim();
    if (t.dataset.f === "phone") { const m = normalizePhone(t.value) ? book.byPhone(t.value) : null; $("#cMatch").innerHTML = m ? matchNote(m) : ""; }
    return;
  }
  if (t.id === "custSearch") { S.query = t.value; return paintCustomerList(); }
  if (t.id === "itemDesc") { S.draft.description = t.value; return; }
  if (t.id === "pctOther") { const v = parseFloat(t.value); if (v > 0) setPct(v); return; }
});
document.addEventListener("change", (e) => { if (e.target.id === "itemTbd") { S.draft.tbd = e.target.checked; $("#detailsNext").disabled = !detailsOk(); $("#needPurity").hidden = detailsOk(); } });
// A keyboard works on the calculator too.
document.addEventListener("keydown", (e) => {
  if (S.step !== "weight" || document.body.dataset.screen !== "sale" || e.target.matches("input, textarea") || e.metaKey || e.ctrlKey) return;
  if (/^[0-9.]$/.test(e.key)) { typeKey(e.key); e.preventDefault(); }
  else if (e.key === "Backspace") { typeKey("back"); e.preventDefault(); }
  else if (e.key === "Enter" && !$("#saveItem").disabled) { saveItem(); e.preventDefault(); }
});
// How he paid: one tap pays.
$("#payBy").addEventListener("click", (e) => { const b = e.target.closest("[data-p]"); if (b) pay(b.dataset.p); });
onPrices(() => { if (S.step === "weight" && $("#itemPreview")) paintWeight(); });

window.__ag = { S, start, render, priced, lockPrices, setPct, pay, saveTicket, done, get state() { return S; } };
