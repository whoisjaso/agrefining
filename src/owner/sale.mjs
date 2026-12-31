/* AG Refining owner dashboard: the sale, one question to a page, and the answers pick the path.
   Who Is Selling (pick one, or Name then Details), What Metal, its purity (or Which Coin), What Is It, Weight on a
   calculator pad, Another Item? Yes goes round again; No goes to You Keep (his percent), then one big We Pay number and Pay Now.
   To Be Determined and Jeweler Sweeps wait on the assay, and No then saves an assay ticket instead of paying; a customer with a
   ticket waiting is offered that ticket first. The payout is market value ($/oz x weight x purity) x his percent.
   A progress bar runs across the top, the main button sits in a bar at the bottom so it is never below the fold,
   and every finished step answers with a short buzz (where the device has one) and a gold check. */
import { silverPurity, METALS, PURITIES, COINS, UNITS, metalById, coinById, purityById, isByPound, batteryPrice, priceTicket, describeItem, money, perOz, clampPct, partsOf, cleanAssay, toGrams, unitById } from "./metals.mjs";
import { book, tickets, takeNo, addReceipt, updateReceipt, opts, setOpt } from "./data.mjs";
import { confirmHold } from "./hold.mjs";
import { emailOk, typePhone, normalizePhone, formatPhone, fullName, orderFromReceipt } from "./book.mjs";
import { spotAll, spotFor, isManual, onPrices } from "./prices.mjs";
import { deleteButton } from "./remove.mjs";
import * as m3d from "./form3d.mjs";
import { printRecord, savePdf, emailRecord, toast, openSheet, closeSheets, canOfferThanks, openThanks } from "./actions.mjs";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const host = () => $("#saleHost");
const KEEP_CHIPS = [25, 30, 35, 40, 45, 50];        // what he keeps; the customer gets the rest
const keepOf = (pay) => Math.round((100 - pay) * 10) / 10;
const UNIT_SHORT = { g: "Grams", dwt: "Dwt", ozt: "Troy Oz", lb: "Pounds" };
const blankForm = () => ({ first: "", last: "", isBiz: null, business: "", phone: "", email: "" });
const blankDraft = (tab = "silver") => ({ tab, purity: null, coin: null, count: "", description: "", tbd: false, assay: null, amount: "", unit: "g", pad: "amount" });

// Every page of the sale, in order. The answers pick the path: a metal goes to its purities, Coins go to the coins and
// skip the description, Jeweler Sweeps go straight to Weight and always wait on the lab, No More Items goes to the percentage (or straight to
// the lab ticket when anything waits on the assay), and a customer with a waiting lab ticket is offered that ticket.
const PAGES = ["customer", "cname", "cbiz", "cbizname", "ccontact", "metal", "purity", "details", "weight", "more", "pct", "perlb", "pay", "paid"];
const ALIAS = { waiting: "customer", coin: "purity", assay: "purity", items: "more", saved: "paid" };
const STAGES = [["Customer", ["customer", "cname", "cbiz", "cbizname", "ccontact", "waiting"]], ["Item", ["metal", "purity", "coin", "assay", "details", "weight", "more", "items"]], ["Percent", ["pct", "perlb"]], ["Pay", ["pay", "paid", "saved"]]];

const fresh = () => ({ step: "customer", customerId: null, form: blankForm(), query: "", items: [], editing: null, draft: blankDraft(),
  pct: opts().pct, keepLb: null, lock: null, ticketId: null, no: null, paid: null, saved: null, printed: false, emailed: false });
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
  } else if (customerId && book.get(customerId)) { S.customerId = customerId; S.step = tickets.forCustomer(customerId).length ? "waiting" : "metal"; }
  render();
}

const customer = () => (S.customerId ? book.get(S.customerId) : null);
const anyTbd = () => S.items.some((i) => i.tbd);
const priced = () => priceTicket(S.items, S.lock?.prices || spotAll(), S.pct, S.keepLb);
const metalsUsed = () => [...new Set(S.items.flatMap((i) => partsOf(i).map((p) => p.metal)))];
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

/* ---------------- paint ---------------- */
// Ignore the bottom clearance reserved for the fixed actions. A list or an
// expanded tray can change height without a scroll or a window resize.
function updateScrollCue() {
  const bar = $("#saleHost .s-bar");
  if (!bar || !bar.offsetHeight) return;
  const page = bar.previousElementSibling;
  const end = page.getBoundingClientRect().bottom - parseFloat(getComputedStyle(page).paddingBottom);
  bar.classList.toggle("has-more", end > bar.getBoundingClientRect().top + 1);
}
window.addEventListener("scroll", updateScrollCue, { passive: true });
window.addEventListener("resize", updateScrollCue);
const saleSize = new ResizeObserver(updateScrollCue);
saleSize.observe(host());

export function render() {
  const h = host(); if (!h) return;
  document.body.dataset.step = S.step;
  paintProgress();
  const page = { customer: customerPage, waiting: waitingPage, cname: namePage, cbiz: bizPage, cbizname: bizNamePage, ccontact: contactPage, metal: metalPage, purity: purityPage, coin: coinPage, assay: assayPage,
    details: detailsPage, weight: weightPage, more: morePage, items: itemsPage, pct: pctPage, perlb: perLbPage, pay: payPage, paid: paidPage, saved: savedPage }[S.step]();
  h.innerHTML = `<section class="s-page" data-page="${S.step}">${page.body}</section>${page.bar ? `<div class="s-bar${page.ownerBar ? " owner-only" : ""}"><div class="s-bar-in">${page.bar}</div></div>` : ""}`;
  if (S.step === "customer") paintCustomerList();
  if (S.step === "weight") paintWeight();
  if (S.step === "details") m3d.animate($("#m3dHost .m3d"));
  if (S.step === "pct") paintPct();
  if (S.step === "perlb") paintPerLb();
  if (S.step === "pay") paintPay();
  if (S.step === "paid" || S.step === "saved") initPad();
  updateScrollCue();
}
function paintProgress() {
  const page = ALIAS[S.step] || S.step, at = Math.max(0, PAGES.indexOf(page));
  const fill = Math.round((at / (PAGES.length - 1)) * 1000) / 10;
  const bar = $("#progress"); if (!bar) return;
  bar.style.setProperty("--fill", `${fill}%`);
  bar.setAttribute("aria-valuenow", String(Math.round(fill)));
  const stage = STAGES.findIndex(([, p]) => p.includes(S.step));
  $$("#progress li").forEach((li, i) => { li.dataset.now = String(i === stage); li.dataset.done = String(i < stage); });
  $("#progressText").textContent = S.step === "paid" ? "Paid" : S.step === "saved" ? "Saved For Lab" : `Step ${stage + 1} of 4`;
}
const go = (step) => { S.step = step; render(); window.scrollTo(0, 0); const h1 = host().querySelector("h1"); if (h1 && !matchMedia("(pointer: coarse)").matches) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); } };
const back = (to) => `<button class="o-btn o-btn-quiet s-back" type="button" data-go="${to}">Back</button>`;
const backAct = (act, label = "Back") => `<button class="o-btn o-btn-quiet s-back" type="button" data-act="${act}">${label}</button>`;

const who = () => { const c = customer(); if (!c) return "";
  return `<div class="s-who"><b>${esc(fullName(c))}</b>${c.business ? `<em>${esc(c.business)}</em>` : ""}</div>`; };

/* ---------------- 1. Customer ---------------- */
function customerPage() {
  const waiting = tickets.all();
  return { body: `
    <h1>Who Is Selling?</h1>
    <button class="s-choice s-choice-main" type="button" id="newCustomer" data-go="cname"><span class="s-choice-title">New Customer</span></button>
    <input class="o-input s-search" id="custSearch" type="search" placeholder="Search Customers" value="${esc(S.query)}" aria-label="Search Customers" autocomplete="off">
    <ul class="o-list" id="custList"></ul>
    ${waiting.length ? `<h2 class="s-sub">Lab Tickets</h2><ul class="o-list">${waiting.map(ticketRow).join("")}</ul>` : ""}`, bar: "" };
}
export const ticketRow = (t) => { const c = book.get(t.customerId);
  return `<li><button class="o-row" type="button" data-ticket="${esc(t.id)}"><span class="o-row-main"><b>${esc(c ? fullName(c) : t.customer || "Customer")}</b><small>Ticket ${esc(t.no)} · ${plural(t.items.length, "Item")}</small></span><span class="o-row-side">Waiting</span></button></li>`; };
function paintCustomerList() {
  const list = $("#custList"); if (!list) return;
  const rows = book.search(S.query).slice(0, S.query ? 30 : 6);
  list.innerHTML = rows.length ? rows.map((c) => `<li class="o-row-wrap"><button class="o-row" type="button" data-pick="${esc(c.id)}"><span class="o-row-main"><b>${esc(fullName(c))}</b><small>${[esc(c.business || ""), c.phone ? `<span class="phone">${esc(formatPhone(c.phone))}</span>` : ""].filter(Boolean).join(" · ") || "&nbsp;"}</small></span></button>${deleteButton(c)}</li>`).join("")
    : book.all().length ? `<li class="o-empty">No Match</li>` : "";
}
// A returning customer with a ticket at the lab: offer that ticket first, a new sale second.
function waitingPage() {
  const c = customer(), list = tickets.forCustomer(S.customerId);
  return { body: `${who()}<h1>Lab Ticket Waiting</h1>
    <div class="s-choices">${list.map((t) => `<button class="s-choice s-choice-main" type="button" data-ticket="${esc(t.id)}"><span class="s-choice-title">Open Ticket ${esc(t.no)}</span><span class="s-choice-sub">${plural(t.items.length, "Item")}</span></button>`).join("")}
      <button class="s-choice" type="button" id="newSale" data-act="new-sale"><span class="s-choice-title">New Sale</span></button></div>`,
    bar: backAct("change-customer") };
}
// Every customer page waits for its answers: Next stays off, and one quiet line says what is still missing.
const nameMissing = (f) => !f.first.trim() ? "Add Their First Name" : !f.last.trim() ? "Add Their Last Name" : "";
const contactMissing = (f) => !normalizePhone(f.phone) ? "Add Their Phone" : f.email.trim() && !emailOk(f.email) ? "Check Their Email" : "";
const nudge = (id, text) => `<p class="s-nudge" id="${id}" aria-live="polite">${esc(text)}</p>`;
function namePage() {
  const f = S.form, miss = nameMissing(f);
  return { body: `<h1>Name</h1>
    <form class="s-card" id="nameForm" autocomplete="off" novalidate>
      <label class="o-label" for="cFirst">First Name</label><input class="o-input o-input-lg" id="cFirst" data-f="first" value="${esc(f.first)}" autocapitalize="words" autocomplete="off" enterkeyhint="next" required>
      <label class="o-label" for="cLast">Last Name</label><input class="o-input o-input-lg" id="cLast" data-f="last" value="${esc(f.last)}" autocapitalize="words" autocomplete="off" enterkeyhint="next" required>
      ${nudge("nameNudge", miss)}
    </form>`, bar: `${back("customer")}<button class="o-btn o-btn-primary" type="submit" form="nameForm" id="nameNext" ${miss ? "disabled" : ""}>Next</button>` };
}
// Is this a business? Two big answers; Yes asks for the business name, No goes straight to phone and email.
function bizPage() {
  const f = S.form;
  return { body: `<h1>Is This A Business?</h1>
    <div class="s-yesno"><button class="s-choice ${f.isBiz === true ? "s-choice-main" : ""}" type="button" id="bizYes" data-biz="yes" aria-pressed="${f.isBiz === true}"><span class="s-choice-title">Yes</span></button>
      <button class="s-choice ${f.isBiz === false ? "s-choice-main" : ""}" type="button" id="bizNo" data-biz="no" aria-pressed="${f.isBiz === false}"><span class="s-choice-title">No</span></button></div>`,
    bar: back("cname") };
}
function bizNamePage() {
  const f = S.form, miss = f.business.trim() ? "" : "Add the Business Name";
  return { body: `<h1>Business Name</h1>
    <form class="s-card" id="bizForm" autocomplete="off" novalidate>
      <label class="o-label" for="cBiz">Business Name</label><input class="o-input o-input-lg" id="cBiz" data-f="business" value="${esc(f.business)}" autocapitalize="words" autocomplete="off" enterkeyhint="next" required>
      ${nudge("bizNudge", miss)}
    </form>`, bar: `${back("cbiz")}<button class="o-btn o-btn-primary" type="submit" form="bizForm" id="bizNext" ${miss ? "disabled" : ""}>Next</button>` };
}
function contactPage() {
  const f = S.form, match = normalizePhone(f.phone) ? book.byPhone(f.phone) : null, miss = contactMissing(f);
  return { body: `<h1>Phone and Email</h1>
    <form class="s-card" id="contactForm" autocomplete="off" novalidate>
      <label class="o-label" for="cPhone">Phone</label><input class="o-input o-input-lg" id="cPhone" data-f="phone" type="tel" inputmode="tel" value="${esc(f.phone)}" placeholder="(713) 555-0100" autocomplete="off" required>
      <div id="cMatch">${match ? matchNote(match) : ""}</div>
      <label class="o-label" for="cEmail">Email (Optional)</label><input class="o-input o-input-lg" id="cEmail" data-f="email" type="email" inputmode="email" value="${esc(f.email)}" autocapitalize="off" autocomplete="off">
      ${nudge("contactNudge", miss)}
    </form>
    <dialog id="noEmail" aria-labelledby="noEmailTitle" aria-describedby="noEmailQuestion">
      <h2 id="noEmailTitle">No Email For ${esc(f.first.trim())} ${esc(f.last.trim())}</h2>
      <p id="noEmailQuestion">Are you sure you want to continue without an email?</p>
      <button class="o-btn o-btn-primary o-wide" type="button" id="holdConfirm" autofocus><span>Hold To Confirm</span></button>
      <button class="o-btn o-btn-secondary o-wide" type="button" id="addEmail">Add Email</button>
    </dialog>`, bar: `${back(f.isBiz ? "cbizname" : "cbiz")}<button class="o-btn o-btn-primary" type="submit" form="contactForm" id="custNext" ${miss ? "disabled" : ""}>Next</button>` };
}
const matchNote = (m) => `<div class="s-match"><span>In Your Book: <b>${esc(fullName(m))}</b></span><button class="o-btn o-btn-secondary" type="button" data-pick="${esc(m.id)}">Use ${esc(m.first || "Them")}</button></div>`;
function saveNewCustomer(confirmed = false) {
  const f = S.form;
  if (nameMissing(f) || contactMissing(f) || (f.isBiz && !f.business.trim())) return;
  if (!f.email.trim() && !confirmed && !book.byPhone(f.phone)?.email?.trim()) {
    return confirmHold($("#noEmail"), () => saveNewCustomer(true), () => $("#cEmail")?.focus());
  }
  const c = book.save({ first: f.first.trim(), last: f.last.trim(), business: f.isBiz ? f.business.trim() : "", phone: normalizePhone(f.phone), email: f.email.trim() || undefined });
  S.customerId = c.id; S.form = blankForm();
  done("Customer Saved", [10, 40, 10]); openItem(-1);
}
function pickCustomer(id) {
  S.customerId = id; S.form = blankForm(); done("Customer Picked");
  if (S.items.length) return go("more");
  if (tickets.forCustomer(id).length) return go("waiting");
  openItem(-1);
}

/* ---------------- 2. Each item: What Metal, then its purity (or its coin), What Is It, Weight ---------------- */
const BATTERY = "agbattery";
const metalLabel = (id) => (id === "battery" ? purityById(BATTERY).names : id === "coins" ? "Coins" : id === "sweeps" ? "Jeweler Sweeps" : metalById(id)?.label || "");
const tileOf = (d) => (d.purity === BATTERY ? "battery" : d.tab);
// Use the existing metal purities. A dental description alone never determines fineness.
const dental = { gold: "Gold", silver: "Silver", platinum: "Platinum", palladium: "Palladium", mixed: "Mixed" };
function dentalLabel(d) {
  const id = d.tab === "sweeps" ? "mixed" : d.tab;
  if (!dental[id]) return "";
  const name = "Dental " + dental[id];
  return d.description === name || (id === "palladium" && d.description === "Dental") ? name : "";
}
function metalPage() {
  const d = S.draft, selected = dentalLabel(d);
  const picture = id => `<img alt="" width="480" height="480" src="/owner/materials/${id}.webp">`;
  const tile = id => `<button class="s-big" type="button" data-metal="${id}" aria-pressed="${isEditing() && !selected && tileOf(d) === id}">${picture(id === "battery" ? "batteries" : id)}<span>${metalLabel(id)}</span></button>`;
  return { body: `${who()}<h1>What Metal?</h1>
    <div class="s-big-tiles" role="group" id="metalTiles" aria-label="Metal">
      ${METALS.map(m => tile(m.id)).join("")}
      <div class="s-dental">
        <button type="button" id="dentalToggle" aria-controls="dentalChoices" aria-expanded="false">${picture("dental")}${selected || "Dental"}</button>
        <div id="dentalChoices" inert><div role="group" aria-label="Dental">${Object.entries(dental).map(([id, label]) =>
          `<button type="button" data-dental="${id}" aria-pressed="${selected === "Dental " + label}">${label}</button>`).join("")}</div></div>
      </div>
      ${tile("coins")}${tile("battery")}${tile("sweeps")}
    </div>`,
    bar: backAct("cancel-item", S.items.length || isEditing() ? "Back" : "Cancel") };
}
function purityPage() {
  const d = S.draft;
  const dentalName = dentalLabel(d);
  const custom = !d.tbd && d.purity?.startsWith("silver:") ? d.purity.slice(7) : "";
  return { body: `${who()}<h1>${esc(dentalName || metalLabel(d.tab))} Purity</h1>
    <div class="s-big-tiles" id="purityTiles">${PURITIES.filter((p) => p.metal === d.tab && !(dentalName && p.byPound)).map((p) => `<button class="s-big" type="button" data-purity="${p.id}" aria-pressed="${!d.tbd && d.purity === p.id}"><span>${esc(p.names || p.label)}</span></button>`).join("")}
      ${d.tab === "silver" ? `<button class="s-big" type="button" data-purity="other" aria-controls="customSilver" aria-pressed="${!!custom}">Other</button>` : ""}
      <button class="s-big s-big-unsure" type="button" data-purity="tbd" aria-pressed="${d.tbd}"><span>To Be Determined</span></button></div>
    ${d.tab === "silver" ? `<form id="customSilver" ${custom ? "" : "hidden"}>
      <label class="o-label" for="silverFine">Silver Purity (.0001 to 1.0000)</label>
      <div class="o-inline"><input class="o-input" id="silverFine" inputmode="decimal" placeholder=".875" value="${esc(custom)}" autocomplete="off" required>
      <button class="o-btn o-btn-primary" type="submit" ${custom ? "" : "disabled"}>Next</button></div>
    </form>` : ""}`,
    bar: back(isEditing() && S.ticketId ? "items" : "metal") };
}
function coinPage() {
  const d = S.draft;
  return { body: `${who()}<h1>Which Coin?</h1>
    <div class="s-big-tiles" id="coinTiles">${COINS.map((c) => `<button class="s-big" type="button" data-coin="${c.id}" aria-pressed="${d.coin === c.id}"><span>${esc(c.label)}</span></button>`).join("")}</div>`,
    bar: back("metal") };
}
// Sweeps back from the lab: the percent of each metal on the lab's report. Blank means none.
function assayPage() {
  const a = S.draft.assay || {}, miss = assayMissing(a);
  return { body: `${who()}<h1>Lab Result</h1>
    <form class="s-card" id="assayForm" autocomplete="off" novalidate>
      <div class="s-assay">${METALS.map((m) => `<div><label class="o-label" for="assay-${m.id}">${m.label} %</label><input class="o-input o-input-lg" id="assay-${m.id}" data-assay="${m.id}" inputmode="decimal" placeholder="0" value="${esc(a[m.id] ?? "")}" autocomplete="off"></div>`).join("")}</div>
      ${nudge("assayNudge", miss)}
    </form>`, bar: `${back("items")}<button class="o-btn o-btn-primary" type="submit" form="assayForm" id="assayNext" ${miss ? "disabled" : ""}>Next</button>` };
}
const assayMissing = (a) => cleanAssay(a) ? "" : Object.values(a).some((v) => String(v).trim()) ? "Check the Percents" : "Add the Lab's Percents";
// What is it? Tappable answers that already say what the piece is, tailored to the metal, and Other for anything else.
const PRESETS = {
  gold: ["Ring", "Chain / Bracelet", "Earrings / Pendant", "Scrap Lot"],
  silver: ["Sterling Flatware", "Jewelry", "Bullion / Bar", "Industrial / Solder", "Scrap Lot"],
  platinum: ["Jewelry", "Bullion / Bar", "Industrial", "Scrap Lot"],
  palladium: ["Jewelry", "Bullion / Bar", "Industrial", "Scrap Lot"]
};
const presetsFor = (metal) => PRESETS[metal] || PRESETS.silver;
function detailsPage() {
  const d = S.draft, list = presetsFor(d.tab);
  if (d.preset === undefined) d.preset = !d.description ? "" : list.includes(d.description) ? d.description : "Other";
  return { body: `${who()}<h1>What Is It?</h1>
    <div class="s-details">
      <div id="m3dHost">${m3d.markup(d.tab, d.preset || list[0])}</div>
      <div>
        <div class="s-presets" role="group" aria-label="What It Is">${[...list, "Other"].map((p) => `<button class="s-preset" type="button" data-preset="${esc(p)}" aria-pressed="${d.preset === p}">${esc(p)}</button>`).join("")}</div>
        <div class="s-other" id="otherBox" ${d.preset === "Other" ? "" : "hidden"}><label class="o-label" for="itemDesc">Describe It</label>
          <input class="o-input o-input-lg" id="itemDesc" value="${esc(d.preset === "Other" ? d.description : "")}" placeholder="Class Ring, Broken Chains" autocapitalize="words" autocomplete="off" enterkeyhint="done"></div>
        <label class="o-check s-tbd"><input type="checkbox" id="itemTbd" ${d.tbd ? "checked" : ""}><span><b>To Be Determined</b></span></label>
        <p class="s-note" id="needPurity" ${detailsOk() ? "hidden" : ""}>Pick a Purity First</p>
      </div>
    </div>`, bar: `${back("purity")}<button class="o-btn o-btn-primary" type="button" id="detailsNext" data-act="details-next" ${detailsOk() ? "" : "disabled"}>Next</button>` };
}
function pickPreset(label) {
  const d = S.draft; d.preset = label;
  d.description = label === "Other" ? "" : label;
  $$("[data-preset]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.preset === label)));
  $("#otherBox").hidden = label !== "Other";
  $("#m3dHost").innerHTML = m3d.markup(d.tab, label); m3d.animate($("#m3dHost .m3d"));
  if (label === "Other") $("#itemDesc").focus();
}
const detailsOk = () => { const d = S.draft; return d.tbd || (d.tab === "coins" ? !!d.coin : !!d.purity); };
function weightPage() {
  const d = S.draft, coin = d.tab === "coins" && d.coin && !d.tbd ? coinById(d.coin) : null;
  const previous = d.tab === "sweeps" ? (S.ticketId && isEditing() ? "assay" : "metal")
    : namesItself(d.purity) ? d.from || "purity"
    : dentalLabel(d) ? "purity" : coin ? "coin" : "details";
  return { body: `${who()}<h1>${coin ? "How Many?" : dentalLabel(d) || "Weight"}</h1>
    <div class="s-calc">
      <div class="s-displays">
        ${coin ? `<button class="s-display" type="button" data-pad="count" id="coinCount"><span>Coins</span><b class="num" data-val></b><em>${esc(coin.label)}</em></button>` : ""}
        <button class="s-display" type="button" data-pad="amount" id="itemWeight"><span>${esc(namesItself(d.purity) || "Weight")}</span><b class="num" data-val></b><em id="weightUnit"></em></button>
      </div>
      <div class="s-units" role="group" aria-label="Unit">${UNITS.map((u) => `<button type="button" data-unit="${u.id}" aria-pressed="${d.unit === u.id}" aria-label="${u.label}">${UNIT_SHORT[u.id] || u.label}</button>`).join("")}</div>
      <div class="s-pad" id="pad">${["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"].map((k) => `<button type="button" data-k="${k}"${k === "back" ? ' aria-label="Delete"' : ""}>${k === "back" ? '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M18 12h22v24H18L8 24z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M24 19l10 10M34 19L24 29" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>' : k}</button>`).join("")}</div>
      <p class="s-preview owner-only" id="itemPreview"></p>
    </div>`, bar: `${back(previous)}<button class="o-btn o-btn-primary" type="button" id="saveItem" data-act="save-item">Done</button>` };
}
const weightNote = (item) => { const l = priceTicket([item], spotAll(), 100).lines[0];
  return isByPound(item) ? `${money(l.perLb)} a Pound, Pays ${money(l.pay)}` : `Market ${money(l.value)}`; };
function paintWeight() {
  const d = S.draft, coin = d.tab === "coins" && d.coin && !d.tbd;
  if (!coin && d.pad === "count") d.pad = "amount";
  $$("[data-pad]").forEach((b) => {
    const value = (b.dataset.pad === "count" ? d.count : d.amount) || "0";
    const number = b.querySelector("[data-val]");
    number.textContent = value;
    number.style.setProperty("--digits", Math.max(1, value.length));
    b.classList.toggle("is-long", value.length > 6);
    b.classList.toggle("is-active", b.dataset.pad === d.pad);
  });
  $("#weightUnit").textContent = unitById(d.unit).label;
  $$("[data-unit]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.unit === d.unit)));
  const item = draftItem(), parts = partsOf(item), priced = parts.length > 0 && parts.every((p) => spotFor(p.metal) > 0);
  $("#saveItem").disabled = !itemValid(item);
  $("#itemPreview").textContent = priced && toGrams(item.amount, item.unit) > 0 ? weightNote(item) : "";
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
    count: d.coin && d.count ? Number(d.count) || 0 : 0, description: d.description.trim(), tbd: d.tbd, ...(d.tab === "sweeps" && !d.tbd ? { assay: cleanAssay(d.assay) } : {}), amount: String(d.amount).trim(), unit: d.unit }; };
const itemValid = (i) => toGrams(i.amount, i.unit) > 0 && (i.tbd || !!i.purity || !!i.coin || !!i.assay);
const isEditing = () => Number.isInteger(S.editing) && S.editing >= 0 && S.editing < S.items.length;
function openItem(index = -1) {
  S.editing = index;
  if (isEditing()) { const it = S.items[index];
    S.draft = { tab: it.coin ? "coins" : it.metal, purity: it.purity, coin: it.coin, count: it.count ? String(it.count) : "", description: it.description || "", tbd: !!it.tbd, assay: it.assay || null, amount: it.amount, unit: it.unit, pad: "amount" };
    if (S.ticketId && it.tbd) S.draft.tbd = false;           // reopened ticket: he is here to set the purity
    if (it.metal === "sweeps") return go(S.ticketId ? "assay" : "weight");
    return go(S.draft.tab === "coins" ? "coin" : "purity");
  }
  S.draft = blankDraft(S.items.length ? S.items[S.items.length - 1].metal : "silver");
  go("metal");
}
function pickMetal(id, asDental = false) {
  const d = S.draft;
  if (id !== "battery" && namesItself(d.purity) && !d.amount) d.unit = "g";
  if (id === "sweeps" || id === "mixed") {                                          // mixed metal: nothing to pick, weigh it for the lab
    Object.assign(S.draft, { tab: "sweeps", purity: null, coin: null, count: "", tbd: true, assay: null, preset: undefined, description: asDental ? "Dental Mixed" : "Jeweler Sweeps", pad: "amount" });
    done("To Be Determined"); return go("weight");
  }
  if (id === "battery") {                                         // his everyday purchase: one tap here, then the weight
    Object.assign(d, { tab: "silver", coin: null, count: "", assay: null, pad: "amount" });
    return pickPurity(BATTERY, "metal");
  }
  if (!asDental && id !== "coins") m3d.preload(id, presetsFor(id));
  if (d.tab !== id || !!dentalLabel(d) !== asDental) Object.assign(d, { tab: id, purity: null, coin: null, count: "", tbd: false, assay: null, preset: undefined, description: "" });
  if (asDental) d.description = "Dental " + dental[id];
  go(id === "coins" ? "coin" : "purity");
}
document.addEventListener("submit", (e) => {
  if (e.target.id !== "customSilver") return;
  e.preventDefault();
  const purity = silverPurity($("#silverFine").value);
  if (purity) pickPurity(purity);
});
// A silver oxide battery names itself, like a coin does: no description page, straight to Weight.
const namesItself = (id) => purityById(id)?.names || "";
function pickPurity(id, from = "purity") {
  if (id === "other") {
    $$("#purityTiles button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.purity === id)));
    $("#customSilver").hidden = false;
    $("#silverFine").focus();
    return;
  }
  const d = S.draft, name = namesItself(id); d.from = from;   // where Back on Weight returns to
  if (name || namesItself(d.purity)) Object.assign(d, { description: name, preset: undefined });   // never leave one item's name on another
  if (!d.amount && (name || namesItself(d.purity))) d.unit = purityById(id)?.byPound ? "lb" : "g";   // batteries start in pounds
  if (id === "tbd") { d.purity = null; d.tbd = true; done("To Be Determined"); }
  else { d.purity = id; d.tbd = false; done(name ? "Battery Set" : "Purity Set"); }
  go(name || dentalLabel(d) ? "weight" : "details");
}
function pickCoin(id) {
  const d = S.draft, was = d.coin;
  Object.assign(d, { coin: id, tbd: false, unit: "g", pad: "count" });
  if (!d.description || (was && d.description === coinById(was).label)) d.description = coinById(id).label;
  if (was !== id) { d.count = ""; d.amount = ""; }
  done("Coin Set"); go("weight");                                 // a coin names itself: no description page
}
function saveItem() {
  const item = draftItem(); if (!itemValid(item)) return;
  const editing = isEditing();
  if (editing) S.items[S.editing] = item; else S.items.push(item);
  S.editing = null; done(editing ? "Item Saved" : "Item Added", [10, 40, 10]); go(editing ? "items" : "more");
}

/* ---------------- 3. Another item? Yes goes round again; No goes on (or to the lab) ---------------- */
function morePage() {
  const n = S.items.length;
  return { body: `${who()}<h1>Another Item?</h1>
    <div class="s-yesno"><button class="s-choice s-choice-main" type="button" id="moreYes" data-act="add-item"><span class="s-choice-title">Yes</span></button>
      <button class="s-choice" type="button" id="moreNo" data-act="no-more"><span class="s-choice-title">No</span></button></div>
    <p class="s-quiet"><button class="o-link" type="button" id="seeItems" data-go="items">See ${plural(n, "Item")}</button></p>`,
    bar: S.ticketId ? "" : backAct("change-customer", "Customer") };
}
function itemsPage() {
  const tbd = anyTbd(), n = S.items.length;
  const rows = S.items.map((it, i) => { const d = describeItem(it);
    return `<li class="s-item ${it.tbd ? "is-tbd" : ""}"><div class="s-item-text"><b>${esc(d.title)}</b><span>${esc(d.purity)}</span><span>${esc(d.weight)}</span></div>
      <div class="s-item-acts"><button class="o-btn ${it.tbd && S.ticketId ? "o-btn-primary" : "o-btn-secondary"}" type="button" data-edit="${i}">${it.tbd && S.ticketId ? (it.metal === "sweeps" ? "Lab Result" : "Set Purity") : "Edit"}</button><button class="o-link" type="button" data-remove="${i}">Remove</button></div></li>`; }).join("");
  const primary = !n ? `<button class="o-btn o-btn-primary" type="button" id="addItem" data-act="add-item">Add an Item</button>`
    : tbd ? `<button class="o-btn o-btn-primary" type="button" id="saveTicket" data-act="save-ticket">Save For Lab</button>`
    : `<button class="o-btn o-btn-primary" type="button" id="toPay" data-act="to-pay">Next</button>`;
  return { body: `${who()}<h1>${S.ticketId ? `Ticket ${esc(S.no)}` : plural(n, "Item")}</h1>
    ${n ? `<ul class="s-items">${rows}</ul>` : `<p class="o-empty">No Items Yet</p>`}
    ${n ? `<button class="s-add" type="button" id="addAnother" data-act="add-item"><span aria-hidden="true">+</span> Add Item</button>` : ""}
    <p class="s-quiet"><button class="o-link" type="button" data-act="cancel-sale">${S.ticketId ? "Close Ticket" : "Cancel Sale"}</button></p>`,
    bar: `${S.ticketId ? "" : back("more")}${primary}` };
}
function noMore() {
  if (anyTbd()) return saveTicket();                             // anything waiting on the lab: save the ticket, pay later
  lockPrices(); done("Items Ready"); go(firstPrice());
}

/* ---------------- 4. His percentage (Owner View only) ---------------- */
function lockPrices() { S.lock = { prices: spotAll(), at: new Date().toISOString(), manual: Object.fromEntries(METALS.map((m) => [m.id, isManual(m.id)])) }; }
function pctPage() {
  return { body: `${who()}<div class="owner-only"><h1>You Keep</h1>
      <div class="s-pct">
        <div class="s-pct-row"><button class="o-btn o-btn-secondary s-step-btn" type="button" data-pct-step="-1" aria-label="Keep One Percent Less">&minus;</button>
          <output class="num s-pct-big" id="pctOut" aria-live="polite">${keepOf(S.pct)}%</output>
          <button class="o-btn o-btn-secondary s-step-btn" type="button" data-pct-step="1" aria-label="Keep One Percent More">+</button></div>
        <div class="s-chips" role="group" aria-label="Percent You Keep">${KEEP_CHIPS.map((p) => `<button type="button" data-pct="${p}" aria-pressed="${keepOf(S.pct) === p}">${p}%</button>`).join("")}</div>
        <input class="o-input s-pct-other" id="pctOther" inputmode="decimal" placeholder="Other %" aria-label="Other Percent You Keep" autocomplete="off">
        <div class="s-pct-sums"><div><span>They Get Paid</span><b class="num" id="theyOut"></b></div><div class="s-keep"><span>You Keep</span><b class="num" id="marginOut"></b></div></div>
      </div></div>
    <div class="customer-only s-price"><p class="s-price-label">We Pay</p><b class="num s-price-big" id="pctPayOut"></b></div>`,
    ownerBar: true,
    bar: `${backAct("back-items")}<button class="o-btn o-btn-primary" type="button" id="toPrice" data-act="to-price">Next</button>` };
}
// The two sums under the number: only the items this page prices, so they always agree with it. The customer's view shows the whole ticket.
function paintSums(byPound) {
  const t = priced(), mine = t.lines.filter((l) => isByPound(l.item) === byPound);
  const value = mine.reduce((a, l) => a + l.value, 0), pay = mine.reduce((a, l) => a + l.pay, 0);
  $("#theyOut").textContent = money(pay); $("#marginOut").textContent = money(value - pay); showAmount($("#pctPayOut"), money(t.pay));
}
function paintPct() {
  paintSums(false); $("#pctOut").textContent = `${keepOf(S.pct)}%`;
  $$("[data-pct]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.pct === keepOf(S.pct))));
}
function setPct(p) { S.pct = clampPct(p); setOpt("pct", S.pct); if (S.step === "pct") paintPct(); if (S.step === "pay") paintPay(); }

// Batteries: the same page in dollars a pound. It opens at the usual amount on every sale; a change is for this sale only.
const hasBatteries = () => S.items.some(isByPound);
const firstPrice = () => (S.items.every(isByPound) ? "perlb" : "pct");
const poundNow = () => batteryPrice((S.lock?.prices || spotAll()).silver, S.keepLb);
const KEEP_LB_CHIPS = [5, 10, 15];
function perLbPage() {
  return { body: `${who()}<div class="owner-only"><h1>You Keep</h1>
      <div class="s-pct">
        <div class="s-pct-row"><button class="o-btn o-btn-secondary s-step-btn" type="button" data-lb-step="-1" aria-label="Keep One Dollar Less a Pound">&minus;</button>
          <output class="num s-pct-big" id="lbOut" aria-live="polite"></output>
          <button class="o-btn o-btn-secondary s-step-btn" type="button" data-lb-step="1" aria-label="Keep One Dollar More a Pound">+</button></div>
        <p class="s-lb-note num" id="lbSum"></p>
        <div class="s-chips" role="group" aria-label="Dollars You Keep a Pound">${KEEP_LB_CHIPS.map((v) => `<button type="button" data-lb="${v}">$${v}</button>`).join("")}</div>
        <input class="o-input s-pct-other" id="lbOther" inputmode="decimal" placeholder="Other $" aria-label="Other Dollars You Keep a Pound" autocomplete="off">
        <div class="s-pct-sums"><div><span>They Get Paid</span><b class="num" id="theyOut"></b></div><div class="s-keep"><span>You Keep</span><b class="num" id="marginOut"></b></div></div>
      </div></div>
    <div class="customer-only s-price"><p class="s-price-label">We Pay</p><b class="num s-price-big" id="pctPayOut"></b></div>`,
    ownerBar: true,
    bar: `${S.items.every(isByPound) ? backAct("back-items") : back("pct")}<button class="o-btn o-btn-primary" type="button" id="toPrice" data-act="to-price">Next</button>` };
}
function paintPerLb() {
  const p = poundNow();
  paintSums(true);
  $("#lbOut").textContent = money(p.keep);
  $("#lbSum").innerHTML = `${money(p.price)} a Pound, <b>They Get ${money(p.pays)}</b>`;
  $$("[data-lb]").forEach((b) => { b.disabled = +b.dataset.lb > p.price; b.setAttribute("aria-pressed", String(+b.dataset.lb === p.keep)); });
}
function setKeepLb(v) { S.keepLb = v; S.keepLb = poundNow().keep; if (S.step === "perlb") paintPerLb(); }

/* ---------------- 5. The price: one big number and one button ---------------- */
function payPage() {
  const t = priced();
  return { body: `<div class="s-price">
      <p class="s-price-label">We Pay</p>
      <b class="num s-price-big" id="payOut">${money(t.pay)}</b>
      <details class="s-price-items"><summary>${plural(S.items.length, "Item")}</summary>
        <table class="s-lines"><tbody>${t.lines.map((l) => { const d = describeItem(l.item, l.perLb); return `<tr><td><b>${esc(d.title)}</b><span>${esc(d.weight)}</span></td><td class="num" data-line-pay>${money(l.pay)}</td></tr>`; }).join("")}</tbody></table>
        <p class="s-used owner-only" id="pricesUsed"></p></details>
      <p class="s-warn" id="priceWarn" hidden>No Price for This Metal. Menu, Set Today's Prices.</p>
    </div>`,
    bar: `<button class="o-btn o-btn-quiet s-back owner-only" type="button" data-go="${hasBatteries() ? "perlb" : "pct"}">Back</button><button class="o-btn o-btn-pay" type="button" id="payNow" data-act="pay-now">Pay Now</button>` };
}
function showAmount(el, amount) {
  el.textContent = amount;
  el.style.setProperty("--digits", amount.length);
}
function paintPay() {
  const t = priced();
  showAmount($("#payOut"), money(t.pay));
  $$("[data-line-pay]").forEach((el, i) => { el.textContent = money(t.lines[i].pay); });
  const missing = metalsUsed().filter((m) => !(S.lock.prices[m] > 0));
  $("#priceWarn").hidden = !missing.length;
  $("#payNow").disabled = !!missing.length || !(t.pay > 0);
  $("#pricesUsed").innerHTML = metalsUsed().filter((m) => S.lock.prices[m] > 0).map((m) => `${metalById(m).label} ${perOz(S.lock.prices[m])}${S.lock.manual[m] ? " (Your Price)" : ""}`).join(" · ")
    + ` <button class="o-link" type="button" data-act="relock">Refresh</button>`;
}

function pay(method) {
  const t = priced(); if (!t.ready || !(t.pay > 0)) return;
  const c = customer(), used = metalsUsed();
  const r = {
    no: S.no || takeNo(), at: new Date().toISOString(), customerId: c?.id || null, customer: c ? fullName(c) : "Customer",
    business: c?.business || "", phone: c?.phone || "", email: c?.email || "", paidBy: method, paid: true,
    lines: t.lines.map((l) => ({ ...describeItem(l.item, l.perLb), metal: l.item.metal, amount: l.pay })), total: t.pay,
    prices: Object.fromEntries(used.map((m) => [m, S.lock.prices[m]])), pricesAt: S.lock.at, signature: null,
    private: { value: t.value, margin: t.margin, ...(S.items.every(isByPound) ? {} : { pct: S.pct }), ...(hasBatteries() ? { keepLb: poundNow().keep } : {}) }   // Owner View only, never printed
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
const signPad = () => `<div class="s-sign"><div class="s-sign-head"><span>Sign Here</span><button class="o-link" type="button" data-act="sig-clear">Clear</button></div><canvas id="sigPad" aria-label="Customer Signature Pad"></canvas></div>`;
function paidPage() {
  const r = S.paid, firstDone = S.printed || S.emailed, thanks = canOfferThanks(r);
  return { body: `<div class="s-done">${CHECK}
    <h1><span>Paid</span> <b class="num" id="paidAmt">${money(r.total)}</b></h1>
    <p class="s-done-sub">Receipt ${esc(r.no)} · ${esc(r.paidBy)}</p></div>
    ${signPad()}
    <div class="s-done-row"><button class="o-btn o-btn-secondary" type="button" id="emailBtn" data-act="email">Email</button>
      <button class="o-btn o-btn-secondary" type="button" id="pdfBtn" data-act="pdf">PDF</button>
      ${thanks ? `<button class="o-btn o-btn-secondary" type="button" id="thankBtn" data-act="thanks">Thank You Text</button>` : ""}</div>`,
    bar: `<button class="o-btn ${firstDone ? "o-btn-secondary" : "o-btn-primary"}" type="button" id="printBtn" data-act="print">Print</button>
      <button class="o-btn ${firstDone ? "o-btn-pay" : "o-btn-secondary"}" type="button" id="nextCustomer" data-act="next-customer">Next Customer</button>` };
}
function saveTicket() {
  const c = customer(), no = S.no || takeNo(), old = S.ticketId ? tickets.get(S.ticketId) : null;
  const t = { id: S.ticketId || `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, no, at: old?.at || new Date().toISOString(),
    updatedAt: new Date().toISOString(), customerId: c?.id || null, customer: c ? fullName(c) : "Customer", items: S.items.map((i) => ({ ...i })), signature: old?.signature || null, signedAt: old?.signedAt || null };
  tickets.save(t);
  S.ticketId = t.id; S.no = no; S.saved = ticketRecord(t); go("saved");
  done("Saved For Lab", [10, 40, 10]);
}
export function ticketRecord(t) { const c = book.get(t.customerId);
  return { ticket: true, ticketId: t.id, no: t.no, at: t.at, customerId: t.customerId, customer: c ? fullName(c) : t.customer, business: c?.business || "", phone: c?.phone || "", email: c?.email || "",
    lines: t.items.map((i) => ({ ...describeItem(i), metal: i.metal, amount: 0 })), total: 0, signature: t.signature || null, signedAt: t.signedAt || null }; }
function savedPage() {
  const r = S.saved, firstDone = S.printed || S.emailed;
  return { body: `<div class="s-done">${CHECK.replace("#1f5d3a", "#102a43")}<h1>Saved For Lab</h1>
    <p class="s-done-sub">Ticket ${esc(r.no)}</p></div>
    ${signPad()}
    <div class="s-done-row"><button class="o-btn o-btn-secondary" type="button" id="emailBtn" data-act="email">Email</button>
      <button class="o-btn o-btn-secondary" type="button" id="pdfBtn" data-act="pdf">PDF</button></div>`,
    bar: `<button class="o-btn ${firstDone ? "o-btn-secondary" : "o-btn-primary"}" type="button" id="printBtn" data-act="print">Print</button>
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
  // Fit earlier pads uniformly, keeping the signature aligned to the baseline.
  const saved = record()?.signature, w = Math.round(box.width), h = Math.round(box.height);
  const scale = saved ? Math.min(w / saved.w, h / saved.h) : 1;
  const strokes = saved ? saved.strokes.map(stroke => stroke.map((v, i) =>
    v * scale + (i % 2 ? h - saved.h * scale : (w - saved.w * scale) / 2))) : [];
  pad = { cv, ctx, w, h, strokes, cur: null };
  drawSaved();
  const pt = (e) => { const b = cv.getBoundingClientRect(); return [Math.round((e.clientX - b.left) * w / b.width * 10) / 10, Math.round((e.clientY - b.top) * h / b.height * 10) / 10]; };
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
  const ps0 = t.closest("[data-preset]"); if (ps0) return pickPreset(ps0.dataset.preset);
  const bz = t.closest("[data-biz]"); if (bz) { S.form.isBiz = bz.dataset.biz === "yes"; if (!S.form.isBiz) S.form.business = ""; done(S.form.isBiz ? "Business" : "Person"); return go(S.form.isBiz ? "cbizname" : "ccontact"); }
  const toggle = t.closest("#dentalToggle");
  if (toggle) {
    const open = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(open));
    const panel = $("#dentalChoices");
    panel.inert = !open;
    if (open) {
      const reveal = () => {
        const bottom = $(".s-bar")?.getBoundingClientRect().top ?? innerHeight;
        // On phones align the tray with the progress line, clearing the previous row.
        const room = toggle.getBoundingClientRect().top - $("#progress").getBoundingClientRect().bottom - 10;
        const overflow = panel.getBoundingClientRect().bottom + 16 - bottom;
        const delta = matchMedia("(max-width:699px)").matches ? room : Math.max(0, Math.min(room, overflow));
        if (!panel.inert && delta) window.scrollBy({ top: delta, behavior: quiet() ? "instant" : "smooth" });
      };
      if (quiet() || !panel.getAnimations().length) reveal();
      else panel.addEventListener("transitionend", reveal, { once: true });
    }
    return;
  }
  const choice = t.closest("[data-dental]");
  if (choice) return pickMetal(choice.dataset.dental, true);
  const mt = t.closest("[data-metal]"); if (mt) return pickMetal(mt.dataset.metal);
  const pur = t.closest("[data-purity]"); if (pur) return pickPurity(pur.dataset.purity);
  const coin = t.closest("[data-coin]"); if (coin) return pickCoin(coin.dataset.coin);
  const k = t.closest("[data-k]"); if (k) return typeKey(k.dataset.k);
  const pd = t.closest("[data-pad]"); if (pd) { S.draft.pad = pd.dataset.pad; return paintWeight(); }
  const unit = t.closest("[data-unit]"); if (unit) { S.draft.unit = unit.dataset.unit; return paintWeight(); }
  const ed = t.closest("[data-edit]"); if (ed) return openItem(+ed.dataset.edit);
  const rm = t.closest("[data-remove]"); if (rm) { S.items.splice(+rm.dataset.remove, 1); return render(); }
  const pc = t.closest("[data-pct]"); if (pc) { $("#pctOther").value = ""; return setPct(100 - +pc.dataset.pct); }
  const lb = t.closest("[data-lb]"); if (lb) { $("#lbOther").value = ""; return setKeepLb(+lb.dataset.lb); }
  const ls = t.closest("[data-lb-step]"); if (ls) { $("#lbOther").value = ""; return setKeepLb(poundNow().keep + +ls.dataset.lbStep); }
  const ps = t.closest("[data-pct-step]"); if (ps) { $("#pctOther").value = ""; return setPct(100 - (Math.round(keepOf(S.pct)) + +ps.dataset.pctStep)); }
  switch (act) {
    case "change-customer": if (S.ticketId) return; S.customerId = null; return go("customer");
    case "new-sale": return openItem(-1);
    case "add-item": return openItem(-1);
    case "no-more": return noMore();
    case "back-items": return go("more");
    case "cancel-item": { const wasEditing = isEditing(); S.editing = null; return wasEditing ? go("items") : S.items.length ? go("more") : (S.customerId = null, go("customer")); }
    case "details-next": done("Described"); return go("weight");
    case "save-item": return saveItem();
    case "to-pay": lockPrices(); done("Items Ready"); return go(firstPrice());
    case "to-price": done(S.step === "perlb" ? "Price Set" : "Percent Set"); return go(S.step === "pct" && hasBatteries() ? "perlb" : "pay");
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
  if (e.target.id === "nameForm") { e.preventDefault(); if (!nameMissing(S.form)) { done("Name Set"); go("cbiz"); } }
  if (e.target.id === "bizForm") { e.preventDefault(); if (S.form.business.trim()) { done("Business Set"); go("ccontact"); } }
  if (e.target.id === "assayForm") { e.preventDefault(); if (!assayMissing(S.draft.assay || {})) { done("Purity Set"); go("weight"); } }
  if (e.target.id === "contactForm") { e.preventDefault(); saveNewCustomer(); }
});
document.addEventListener("input", (e) => {
  const t = e.target; if (!inSale(t)) return;
  if (t.id === "silverFine") {
    $("#customSilver button").disabled = !silverPurity(t.value);
    return;
  }
  if (t.dataset.assay) {
    S.draft.assay = { ...S.draft.assay, [t.dataset.assay]: t.value };
    const m = assayMissing(S.draft.assay); $("#assayNext").disabled = !!m; $("#assayNudge").textContent = m; return;
  }
  if (t.dataset.f) {
    if (t.dataset.f === "phone") t.value = typePhone(t.value);
    S.form[t.dataset.f] = t.value;
    if (t.dataset.f === "first" || t.dataset.f === "last") { const m = nameMissing(S.form); $("#nameNext").disabled = !!m; $("#nameNudge").textContent = m; }
    if (t.dataset.f === "business") { const m = S.form.business.trim() ? "" : "Add the Business Name"; $("#bizNext").disabled = !!m; $("#bizNudge").textContent = m; }
    if (t.dataset.f === "phone" || t.dataset.f === "email") { const m = contactMissing(S.form); $("#custNext").disabled = !!m; $("#contactNudge").textContent = m; }
    if (t.dataset.f === "phone") { const m = normalizePhone(t.value) ? book.byPhone(t.value) : null; $("#cMatch").innerHTML = m ? matchNote(m) : ""; }
    return;
  }
  if (t.id === "custSearch") { S.query = t.value; return paintCustomerList(); }
  if (t.id === "itemDesc") { S.draft.description = t.value; return; }
  if (t.id === "lbOther") { const v = parseFloat(t.value.replace("$", "")); if (v >= 0) setKeepLb(v); return; }
  if (t.id === "pctOther") { const v = parseFloat(t.value); if (v >= 0 && v < 100) setPct(100 - v); return; }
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
document.addEventListener("ag:book", () => { if (S.step === "customer") paintCustomerList(); });

window.__ag = { S, start, render, priced, lockPrices, setPct, pay, saveTicket, done, noMore, get state() { return S; } };
