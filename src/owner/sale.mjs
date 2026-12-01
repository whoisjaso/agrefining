/* AG Refining owner dashboard: the sale. Three steps, one clear button on each.
   1. Customer: pick someone from the book or add a new one (Name, Business Name, Phone, Email).
   2. Items: for each item, Purity Type, Description, To Be Determined, Weight. Everything is bought by weight.
   3. Pay: the payout is market value (live $/oz x weight x purity) times the percentage Dennis sets, then Pay Now.
   Items marked To Be Determined make an assay ticket instead: saved without paying, reopened when the lab result is in. */
import { METALS, PURITIES, COINS, UNITS, metalById, purityById, coinById, priceTicket, describeItem, money, perOz, clampPct, fineOf, toGrams } from "./metals.mjs";
import { book, tickets, takeNo, addReceipt, updateReceipt, opts, setOpt } from "./data.mjs";
import { typePhone, normalizePhone, formatPhone, fullName, splitName, orderFromReceipt } from "./book.mjs";
import { spotAll, spotFor, isManual, onPrices } from "./prices.mjs";
import { printRecord, savePdf, emailRecord, toast, openSheet, closeSheets, canOfferThanks, openThanks } from "./actions.mjs";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const host = () => $("#saleHost");
const PCT_CHIPS = [25, 40, 50, 60, 65, 70, 75, 80, 85, 90];
const blankForm = () => ({ name: "", business: "", phone: "", email: "" });
const blankDraft = (tab = "silver") => ({ tab, metal: tab === "coins" ? "silver" : tab, purity: tab === "silver" ? "ag925" : null, coin: null, count: "", description: "", tbd: false, amount: "", unit: "g" });

const fresh = () => ({ step: "customer", customerId: null, adding: false, form: blankForm(), query: "", items: [], editing: null, draft: blankDraft(),
  pct: opts().pct, lock: null, ticketId: null, no: null, paid: null, saved: null, printed: false, emailed: false });
export const S = fresh();

export const inProgress = () => !!S.customerId && !S.paid && !S.saved;
export const finished = () => !!(S.paid || S.saved);

/* ---------------- starting points ---------------- */
export function start({ customerId = null, ticketId = null } = {}) {
  Object.assign(S, fresh());
  if (ticketId) {
    const t = tickets.get(ticketId);
    if (t) Object.assign(S, { customerId: t.customerId, items: t.items.map((i) => ({ ...i })), ticketId: t.id, no: t.no, step: "items" });
  } else if (customerId && book.get(customerId)) Object.assign(S, { customerId, step: "items" });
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
  $$("#steps li").forEach((li) => {
    const order = ["customer", "items", "pay"], at = { customer: 0, items: 1, item: 1, pay: 2, paid: 3, saved: 3 }[S.step];
    const i = order.indexOf(li.dataset.step); li.dataset.done = String(i < at); li.dataset.now = String(i === at);
  });
  h.innerHTML = { customer: customerStep, items: itemsStep, item: itemStep, pay: payStep, paid: paidStep, saved: savedStep }[S.step]();
  if (S.step === "item") paintItemForm();
  if (S.step === "pay") paintPay();
  if (S.step === "paid" || S.step === "saved") initPad();
  if (S.step === "customer") paintCustomerList();
}
const go = (step) => { S.step = step; render(); window.scrollTo(0, 0); const h1 = host().querySelector("h1"); if (h1 && !matchMedia("(pointer: coarse)").matches) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); } };

const who = () => { const c = customer(); if (!c) return "";
  return `<div class="s-who"><div><span>Selling</span><b>${esc(fullName(c))}</b>${c.business ? `<em>${esc(c.business)}</em>` : ""}</div>
    ${S.ticketId || S.step === "pay" ? "" : `<button class="o-link owner-only" type="button" data-act="change-customer">Change</button>`}</div>`; };

/* ---------------- 1. Customer ---------------- */
function customerStep() {
  const waiting = tickets.all();
  const f = S.form, match = !S.customerId && normalizePhone(f.phone) ? book.byPhone(f.phone) : null;
  return `<section class="s-step">
    <h1>Who Is Selling?</h1>
    ${S.adding ? `<form class="s-card" id="custForm" autocomplete="off" novalidate>
      <h2>New Customer</h2>
      <label class="o-label" for="cName">Name</label><input class="o-input" id="cName" data-f="name" value="${esc(f.name)}" autocapitalize="words" autocomplete="off">
      <label class="o-label" for="cBiz">Business Name <em>(If Any)</em></label><input class="o-input" id="cBiz" data-f="business" value="${esc(f.business)}" autocapitalize="words" autocomplete="off">
      <label class="o-label" for="cPhone">Phone</label><input class="o-input" id="cPhone" data-f="phone" type="tel" inputmode="tel" value="${esc(f.phone)}" placeholder="(713) 555-0100" autocomplete="off">
      <div id="cMatch">${match ? matchNote(match) : ""}</div>
      <label class="o-label" for="cEmail">Email</label><input class="o-input" id="cEmail" data-f="email" type="email" inputmode="email" value="${esc(f.email)}" autocapitalize="off" autocomplete="off">
      <div class="o-actions"><button class="o-btn o-btn-secondary" type="button" data-act="cancel-new">Cancel</button>
        <button class="o-btn o-btn-primary" type="submit" id="custNext" ${f.name.trim() ? "" : "disabled"}>Next</button></div>
    </form>` : `<button class="o-btn o-btn-primary o-wide o-btn-big" type="button" id="newCustomer" data-act="new-customer">New Customer</button>`}
    ${waiting.length && !S.adding ? `<h2 class="s-sub">Waiting On Assay</h2><ul class="o-list">${waiting.map(ticketRow).join("")}</ul>` : ""}
    ${S.adding ? "" : `<h2 class="s-sub">Or Pick A Customer</h2>
    <input class="o-input" id="custSearch" type="search" placeholder="Search Name, Business Or Phone" value="${esc(S.query)}" aria-label="Search Customers" autocomplete="off">
    <ul class="o-list" id="custList"></ul>`}
  </section>`;
}
const matchNote = (m) => `<div class="s-match"><span>Already In Your Book: <b>${esc(fullName(m))}</b></span><button class="o-btn o-btn-secondary" type="button" data-pick="${esc(m.id)}">Use ${esc(m.first || "Them")}</button></div>`;
export const ticketRow = (t) => { const c = book.get(t.customerId);
  return `<li><button class="o-row" type="button" data-ticket="${esc(t.id)}"><span class="o-row-main"><b>${esc(c ? fullName(c) : t.customer || "Customer")}</b><small>Ticket ${esc(t.no)} · ${t.items.length} ${t.items.length === 1 ? "Item" : "Items"}</small></span><span class="o-row-side">Waiting</span></button></li>`; };
function paintCustomerList() {
  const list = $("#custList"); if (!list) return;
  const rows = book.search(S.query).slice(0, S.query ? 30 : 8);
  list.innerHTML = rows.length ? rows.map((c) => `<li><button class="o-row" type="button" data-pick="${esc(c.id)}"><span class="o-row-main"><b>${esc(fullName(c))}</b><small>${esc([c.business, c.phone ? formatPhone(c.phone) : ""].filter(Boolean).join(" · ")) || "&nbsp;"}</small></span></button></li>`).join("")
    : `<li class="o-empty">${book.all().length ? "No Match" : "No Customers Yet"}</li>`;
}
function saveNewCustomer() {
  const f = S.form, { first, last } = splitName(f.name);
  const c = book.save({ first, last: last || "", business: f.business.trim(), phone: normalizePhone(f.phone), email: f.email.trim() });
  S.customerId = c.id; S.adding = false; S.form = blankForm(); go("items");
}

/* ---------------- 2. Items ---------------- */
function itemsStep() {
  const tbd = anyTbd(), n = S.items.length;
  const rows = S.items.map((it, i) => { const d = describeItem(it);
    return `<li class="s-item ${it.tbd ? "is-tbd" : ""}"><div class="s-item-text"><b>${esc(d.title)}</b><span>${esc(d.purity)}</span><span>${esc(d.weight)}</span></div>
      <div class="s-item-acts"><button class="o-btn ${it.tbd && S.ticketId ? "o-btn-primary" : "o-btn-secondary"}" type="button" data-edit="${i}">${it.tbd && S.ticketId ? "Set Purity" : "Edit"}</button><button class="o-link" type="button" data-remove="${i}">Remove</button></div></li>`; }).join("");
  const primary = !n ? `<button class="o-btn o-btn-primary o-wide o-btn-big" type="button" id="addItem" data-act="add-item">Add An Item</button>`
    : tbd ? `<button class="o-btn o-btn-primary o-wide o-btn-big" type="button" id="saveTicket" data-act="save-ticket">${S.ticketId ? "Save Ticket" : "Save For Lab Assay"}</button>`
    : `<button class="o-btn o-btn-primary o-wide o-btn-big" type="button" id="toPay" data-act="to-pay">Next</button>`;
  return `<section class="s-step">${who()}
    <h1>${S.ticketId ? `Ticket ${esc(S.no)}` : "Items"}</h1>
    ${n ? `<ul class="s-items">${rows}</ul>` : `<p class="o-empty">No Items Yet</p>`}
    ${tbd ? `<p class="s-note">Items marked To Be Determined wait for the lab assay. Save the ticket now and pay when the result comes back.</p>` : ""}
    ${primary}
    ${n ? `<button class="o-btn o-btn-secondary o-wide" type="button" id="addAnother" data-act="add-item">Add Another Item</button>` : ""}
    <p class="s-quiet"><button class="o-link" type="button" data-act="cancel-sale">${S.ticketId ? "Close Ticket" : "Cancel Sale"}</button></p>
  </section>`;
}

function itemStep() {
  const d = S.draft, editing = S.editing != null && S.editing >= 0;
  return `<section class="s-step">${who()}
    <h1>${editing ? "Edit Item" : "Add An Item"}</h1>
    <form class="s-card s-itemform" id="itemForm" autocomplete="off" novalidate>
      <fieldset><legend>Purity Type</legend>
        <div class="s-tabs" role="group" aria-label="Metal">${[...METALS.map((m) => [m.id, m.label]), ["coins", "Coins"]].map(([id, label]) => `<button type="button" data-tab="${id}" aria-pressed="${d.tab === id}">${label}</button>`).join("")}</div>
        <div class="o-tiles" id="purityTiles"></div>
      </fieldset>
      <label class="o-label" for="itemDesc">Description</label>
      <input class="o-input" id="itemDesc" value="${esc(d.description)}" placeholder="Example: Class Ring, Broken Chains" autocapitalize="words" autocomplete="off">
      <label class="o-check s-tbd"><input type="checkbox" id="itemTbd" ${d.tbd ? "checked" : ""}><span><b>To Be Determined</b><small>Purity waits on the lab assay</small></span></label>
      <fieldset><legend>Weight</legend>
        <div id="coinCountRow"></div>
        <div class="s-weight"><input class="o-input o-input-xl" id="itemWeight" inputmode="decimal" value="${esc(d.amount)}" placeholder="0" aria-label="Weight" autocomplete="off">
          <div class="s-units" role="group" aria-label="Unit">${UNITS.map((u) => `<button type="button" data-unit="${u.id}" aria-pressed="${d.unit === u.id}">${u.label}</button>`).join("")}</div></div>
        <p class="s-preview owner-only" id="itemPreview"></p>
      </fieldset>
      <div class="o-actions"><button class="o-btn o-btn-secondary" type="button" data-act="cancel-item">Cancel</button>
        <button class="o-btn o-btn-primary" type="submit" id="saveItem">${editing ? "Save Item" : "Add Item"}</button></div>
    </form></section>`;
}
function paintItemForm() {
  const d = S.draft, tiles = $("#purityTiles");
  $$("[data-tab]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tab === d.tab)));
  tiles.innerHTML = d.tab === "coins"
    ? COINS.map((c) => `<button class="o-tile" type="button" data-coin="${c.id}" aria-pressed="${d.coin === c.id}">${esc(c.label)}</button>`).join("")
    : PURITIES.filter((p) => p.metal === d.tab).map((p) => `<button class="o-tile" type="button" data-purity="${p.id}" aria-pressed="${d.purity === p.id}">${esc(p.label)}</button>`).join("");
  tiles.classList.toggle("is-muted", d.tbd);
  const coin = d.coin ? coinById(d.coin) : null;
  $("#coinCountRow").innerHTML = coin && !d.tbd ? `<label class="o-label" for="coinCount">How Many Coins <em>(Fills In The Weight)</em></label><input class="o-input" id="coinCount" inputmode="numeric" value="${esc(d.count)}" autocomplete="off">` : "";
  $$("[data-unit]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.unit === d.unit)));
  paintItemState();
}
function paintItemState() {
  const d = S.draft, item = draftItem(), ok = itemValid(item);
  $("#saveItem").disabled = !ok;
  const f = fineOf(item), spot = f ? spotFor(f.metal) : 0;
  $("#itemPreview").textContent = f && toGrams(item.amount, item.unit) > 0 && spot ? `Market Value ${money(priceTicket([item], spotAll(), 100).value)} at ${perOz(spot)}` : "";
}
const draftItem = () => { const d = S.draft;
  return { metal: d.tab === "coins" ? coinById(d.coin)?.metal || "silver" : d.tab, purity: d.tab === "coins" || d.tbd ? null : d.purity, coin: d.tab === "coins" && !d.tbd ? d.coin : null,
    count: d.coin && d.count ? Number(d.count) || 0 : 0, description: d.description.trim(), tbd: d.tbd, amount: String(d.amount).trim(), unit: d.unit }; };
const itemValid = (i) => toGrams(i.amount, i.unit) > 0 && (i.tbd || !!i.purity || !!i.coin);
function openItem(index = -1) {
  S.editing = index;
  if (index >= 0) { const it = S.items[index];
    S.draft = { tab: it.coin ? "coins" : it.metal, metal: it.metal, purity: it.purity, coin: it.coin, count: it.count ? String(it.count) : "", description: it.description || "", tbd: !!it.tbd, amount: it.amount, unit: it.unit };
    if (S.ticketId && it.tbd) S.draft.tbd = false;           // reopened ticket: he is here to set the purity
  } else S.draft = blankDraft(S.items.length ? S.items[S.items.length - 1].metal : "silver");
  go("item");
}
function saveItem() {
  const item = draftItem(); if (!itemValid(item)) return;
  if (S.editing >= 0) S.items[S.editing] = item; else S.items.push(item);
  S.editing = null; go("items");
}

/* ---------------- 3. Pay ---------------- */
function lockPrices() { S.lock = { prices: spotAll(), at: new Date().toISOString(), manual: Object.fromEntries(METALS.map((m) => [m.id, isManual(m.id)])) }; }
function payStep() {
  const t = priced();
  return `<section class="s-step s-pay">${who()}
    <h1 class="owner-only">Set The Payout</h1><h1 class="customer-only">Your Payout</h1>
    <table class="s-lines"><thead><tr><th>Item</th><th class="owner-only">Market Value</th><th>Pay</th></tr></thead><tbody>
      ${t.lines.map((l) => { const d = describeItem(l.item); return `<tr><td><b>${esc(d.title)}</b><span>${esc(d.purity)} · ${esc(d.weight)}</span></td><td class="owner-only num">${money(l.value)}</td><td class="num" data-line-pay>${money(l.pay)}</td></tr>`; }).join("")}
    </tbody></table>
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
    <div class="s-payout"><span>We Pay</span><b class="num" id="payOut">${money(t.pay)}</b></div>
    <p class="s-used" id="pricesUsed"></p>
    <p class="s-warn" id="priceWarn" hidden>No price for this metal yet. Open Menu, Set Today's Prices.</p>
    <button class="o-btn o-btn-pay o-wide o-btn-big" type="button" id="payNow" data-act="pay-now">Pay Now</button>
  </section>`;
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
  document.dispatchEvent(new CustomEvent("ag:paid", { detail: r }));
}

/* ---------------- after: paid, or saved for the lab ---------------- */
const CHECK = `<svg class="s-check" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" fill="none" stroke="#c4a35a" stroke-width="4"/><circle cx="60" cy="60" r="44" fill="#256a43"/><path d="M40 61l14 14 27-29" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const signPad = () => `<div class="s-sign"><div class="s-sign-head"><span>Customer Signs Here</span><button class="o-link" type="button" data-act="sig-clear">Clear</button></div><canvas id="sigPad" aria-label="Customer Signature Pad"></canvas><div class="s-sign-line"></div></div>`;
function paidStep() {
  const r = S.paid, firstDone = S.printed || S.emailed, thanks = canOfferThanks(r);
  return `<section class="s-step s-done">${CHECK}
    <h1><span>Paid</span> <b class="num" id="paidAmt">${money(r.total)}</b></h1>
    <p class="s-done-sub">Receipt ${esc(r.no)} · ${esc(r.paidBy)}</p>
    ${signPad()}
    <div class="s-done-acts">
      <button class="o-btn ${firstDone ? "o-btn-secondary" : "o-btn-primary"} o-btn-big" type="button" id="printBtn" data-act="print">Print Receipt</button>
      <div class="s-done-row"><button class="o-btn o-btn-secondary" type="button" id="emailBtn" data-act="email">Email Receipt</button>
        <button class="o-btn o-btn-secondary" type="button" id="pdfBtn" data-act="pdf">Save PDF</button></div>
      ${thanks ? `<button class="o-btn o-btn-secondary" type="button" id="thankBtn" data-act="thanks">Text Thank You</button>` : ""}
      <button class="o-btn ${firstDone ? "o-btn-pay" : "o-btn-secondary"} o-btn-big" type="button" id="nextCustomer" data-act="next-customer">Next Customer</button>
    </div></section>`;
}
function saveTicket() {
  const c = customer(), no = S.no || takeNo();
  const t = { id: S.ticketId || `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, no, at: S.ticketId ? tickets.get(S.ticketId)?.at || new Date().toISOString() : new Date().toISOString(),
    updatedAt: new Date().toISOString(), customerId: c?.id || null, customer: c ? fullName(c) : "Customer", items: S.items.map((i) => ({ ...i })), signature: S.ticketId ? tickets.get(S.ticketId)?.signature || null : null };
  tickets.save(t);
  S.ticketId = t.id; S.no = no; S.saved = ticketRecord(t); go("saved");
}
export function ticketRecord(t) { const c = book.get(t.customerId);
  return { ticket: true, ticketId: t.id, no: t.no, at: t.at, customerId: t.customerId, customer: c ? fullName(c) : t.customer, business: c?.business || "", phone: c?.phone || "", email: c?.email || "",
    lines: t.items.map((i) => ({ ...describeItem(i), amount: 0 })), total: 0, signature: t.signature || null, signedAt: t.signedAt || null }; }
function savedStep() {
  const r = S.saved, firstDone = S.printed || S.emailed;
  return `<section class="s-step s-done">
    <h1>Ticket Saved</h1>
    <p class="s-done-sub">Ticket ${esc(r.no)} · Waiting On Lab Assay</p>
    <p class="s-note">Find it under Customers when the result comes back, then pay from there.</p>
    ${signPad()}
    <div class="s-done-acts">
      <button class="o-btn ${firstDone ? "o-btn-secondary" : "o-btn-primary"} o-btn-big" type="button" id="printBtn" data-act="print">Print Ticket</button>
      <div class="s-done-row"><button class="o-btn o-btn-secondary" type="button" id="emailBtn" data-act="email">Email Ticket</button>
        <button class="o-btn o-btn-secondary" type="button" id="pdfBtn" data-act="pdf">Save PDF</button></div>
      <button class="o-btn ${firstDone ? "o-btn-primary" : "o-btn-secondary"} o-btn-big" type="button" id="doneBtn" data-act="done">Done</button>
    </div></section>`;
}
const record = () => S.paid || S.saved;
function afterFirst() { S.printed = true; const keep = record()?.signature; render(); if (keep) drawSaved(); }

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

// Put the cursor in a field, unless he has already tapped into another one.
const focusIfIdle = (sel) => setTimeout(() => { const a = document.activeElement; if (!a || a === document.body || !a.matches("input, textarea")) $(sel)?.focus(); }, 30);

/* ---------------- taps ---------------- */
document.addEventListener("click", (e) => {
  const h = host(); if (!h || !h.contains(e.target)) return;
  const t = e.target, act = t.closest("[data-act]")?.dataset.act;
  const pick = t.closest("[data-pick]"); if (pick) { S.customerId = pick.dataset.pick; S.adding = false; S.form = blankForm(); return go("items"); }
  const tk = t.closest("[data-ticket]"); if (tk) return start({ ticketId: tk.dataset.ticket });
  const tab = t.closest("[data-tab]"); if (tab) { const d = S.draft; d.tab = tab.dataset.tab; d.metal = d.tab === "coins" ? "silver" : d.tab; d.purity = null; d.coin = null; return paintItemForm(); }
  const pur = t.closest("[data-purity]"); if (pur) { S.draft.purity = pur.dataset.purity; S.draft.tbd = false; $("#itemTbd").checked = false; return paintItemForm(); }
  const coin = t.closest("[data-coin]"); if (coin) { const d = S.draft; d.coin = coin.dataset.coin; d.tbd = false; $("#itemTbd").checked = false; d.unit = "g";
    if (!d.description) { d.description = coinById(d.coin).label; $("#itemDesc").value = d.description; }
    if (d.count) { d.amount = String(Math.round(Number(d.count) * coinById(d.coin).grams * 100) / 100); $("#itemWeight").value = d.amount; }
    paintItemForm(); if (!d.count) focusIfIdle("#coinCount"); return; }
  const unit = t.closest("[data-unit]"); if (unit) { S.draft.unit = unit.dataset.unit; return paintItemForm(); }
  const ed = t.closest("[data-edit]"); if (ed) return openItem(+ed.dataset.edit);
  const rm = t.closest("[data-remove]"); if (rm) { S.items.splice(+rm.dataset.remove, 1); return render(); }
  const pc = t.closest("[data-pct]"); if (pc) { $("#pctOther").value = ""; return setPct(+pc.dataset.pct); }
  const ps = t.closest("[data-pct-step]"); if (ps) { $("#pctOther").value = ""; return setPct(Math.round(S.pct) + +ps.dataset.pctStep); }
  switch (act) {
    case "new-customer": S.adding = true; render(); return focusIfIdle("#cName");
    case "cancel-new": S.adding = false; S.form = blankForm(); return render();
    case "change-customer": S.customerId = null; return go("customer");
    case "add-item": return openItem(-1);
    case "cancel-item": S.editing = null; return go("items");
    case "to-pay": lockPrices(); return go("pay");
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
});
document.addEventListener("submit", (e) => {
  if (e.target.id === "custForm") { e.preventDefault(); if (S.form.name.trim()) saveNewCustomer(); }
  if (e.target.id === "itemForm") { e.preventDefault(); saveItem(); }
});
document.addEventListener("input", (e) => {
  const t = e.target, h = host(); if (!h || !h.contains(t)) return;
  if (t.dataset.f) {
    if (t.dataset.f === "phone") t.value = typePhone(t.value);
    S.form[t.dataset.f] = t.value;
    $("#custNext").disabled = !S.form.name.trim();
    if (t.dataset.f === "phone") { const m = normalizePhone(t.value) ? book.byPhone(t.value) : null; $("#cMatch").innerHTML = m ? matchNote(m) : ""; }
    return;
  }
  if (t.id === "custSearch") { S.query = t.value; return paintCustomerList(); }
  if (t.id === "itemDesc") { S.draft.description = t.value; return; }
  if (t.id === "itemWeight") { t.value = t.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1"); S.draft.amount = t.value; return paintItemState(); }
  if (t.id === "coinCount") { t.value = t.value.replace(/\D/g, "").slice(0, 5); const d = S.draft; d.count = t.value; const c = coinById(d.coin);
    if (c) { d.amount = d.count ? String(Math.round(Number(d.count) * c.grams * 100) / 100) : ""; d.unit = "g"; $("#itemWeight").value = d.amount; $$("[data-unit]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.unit === "g"))); }
    return paintItemState(); }
  if (t.id === "pctOther") { const v = parseFloat(t.value); if (v > 0) setPct(v); return; }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "itemTbd") { S.draft.tbd = e.target.checked; paintItemForm(); }
});
// How he paid: one tap pays.
$("#payBy").addEventListener("click", (e) => { const b = e.target.closest("[data-p]"); if (b) pay(b.dataset.p); });
onPrices(() => { if (S.step === "item" && $("#itemPreview")) paintItemState(); });

window.__ag = { S, start, render, priced, lockPrices, setPct, pay, saveTicket, get state() { return S; } };
