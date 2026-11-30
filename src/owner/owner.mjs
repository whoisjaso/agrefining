/* AG Refining owner dashboard: sign-in, receipts, My Customers and the thank-you flow.
   The sale is the one-screen calculator in sale.mjs, loaded only after the server accepts the owner code. */
import { createBook, normalizePhone, formatPhone, splitName, fullName, thankYouMessage, smsHref, mailtoHref, canThank, thankState, typePhone,
  orderFromReceipt, totalCents, lastOrder, bookSummary } from "./book.mjs";
import { soundInit, play } from "./sound.mjs";
import { icon, hydrateIcons } from "./icons.mjs";
import { hydrateArt } from "./art.mjs";
hydrateIcons(); hydrateArt(); soundInit();

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const TZ = "America/Chicago";
const money = (cents) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const dayKey = (d) => new Date(d).toLocaleDateString("en-CA", { timeZone: TZ });
function ago(iso) {
  if (!iso) return "";
  const days = Math.round((new Date(dayKey(new Date())) - new Date(dayKey(iso))) / 864e5);
  if (days <= 0) return "Today"; if (days === 1) return "Yesterday"; if (days < 7) return `${days} days ago`;
  return new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" });
}
const when = (iso) => new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" });
const wholeMoney = (cents) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const shortDay = (iso) => new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric" });
const wide = matchMedia("(min-width: 1024px)");                        // room for two columns
const touch = matchMedia("(hover: none) and (pointer: coarse)").matches;

const book = createBook();
let ag = null;               // the sale screen, once loaded
let query = "";

/* ---------------- sign in ---------------- */
async function checkSession() {
  try {
    const r = await fetch("/api/owner", { cache: "no-store", credentials: "same-origin" });
    if (r.ok) return "ok";
    return r.status === 503 ? "unconfigured" : "locked";
  } catch { return "offline"; }
}
function showLock(state) {
  document.body.dataset.auth = "locked"; document.body.dataset.screen = "lock";
  const err = $("#lockError");
  err.hidden = true;
  if (state === "unconfigured") { err.textContent = "Code Not Set Up Yet"; err.hidden = false; }
  if (state === "offline") { err.textContent = "No Connection. Try Again."; err.hidden = false; }
  setTimeout(() => $("#lockCode").focus(), 50);
}
$("#lockForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = $("#lockCode").value.trim(), err = $("#lockError"), btn = $("#lockBtn");
  if (!code) return;
  btn.disabled = true; btn.textContent = "Checking"; err.hidden = true;
  let r = null;
  try { r = await fetch("/api/owner", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "login", code }) }); } catch {}
  btn.disabled = false; btn.textContent = "Open";
  if (r && r.ok) { $("#lockCode").value = ""; return start(); }
  err.textContent = !r ? "No Connection. Try Again." : r.status === 429 ? "Too Many Tries. Wait 15 Minutes."
    : r.status === 503 ? "Code Not Set Up Yet" : "Wrong Code. Try Again.";
  err.hidden = false; $("#lockCode").select();
});
$("#signOut").addEventListener("click", async () => {
  try { await fetch("/api/owner", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "logout" }) }); } catch {}
  location.hash = "#/"; location.reload();
});

async function start() {
  if (!ag) { await import("./sale.mjs"); ag = window.__ag; }
  document.body.dataset.auth = "ok";
  route();
}

/* ---------------- screens ---------------- */
function parseHash() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  return { name: parts[0] || "home", id: parts[1] ? decodeURIComponent(parts[1]) : null };
}
function route() {
  if (document.body.dataset.auth !== "ok") return;
  let { name, id } = parseHash();
  if (name === "margins") name = "money";                              // the old settings screen is gone: My Money holds his numbers
  if (!["home", "sale", "money", "setup", "receipts", "customers", "customer"].includes(name)) name = "home";
  // While the customer is looking at the screen, stay on the sale.
  if (ag.state.view === "customer" && name !== "sale") {
    ag.toast("Owner View First");
    if (location.hash !== "#/sale") history.replaceState(null, "", "#/sale");
    name = "sale";
  }
  // On a wide screen the customer he tapped opens beside the list, on the same screen.
  const beside = name === "customer" && wide.matches;
  if (beside) name = "customers";
  const changed = document.body.dataset.screen !== name || (name === "customer" && !beside);
  document.body.dataset.screen = name;
  closeFlow(false);
  // Today and this week, for the owner only. Summed from the receipts; never stored on a customer.
  const made = ag.margins.madeText();
  $("#homeMade").hidden = !made; $("#homeMade").innerHTML = made;       // on Home (and as two figures on My Money), nowhere else
  if (name === "money") { const m = ag.margins.made();
    $("#moneyBody").innerHTML = `<div><span>Today You Made</span><b class="num">${wholeMoney(Math.round(m.today * 100))}</b></div><div><span>This Week</span><b class="num">${wholeMoney(Math.round(m.week * 100))}</b></div>`;
    $("#moneySummary").innerHTML = ag.margins.setup.summary(); }
  if (name === "setup" && changed) ag.margins.setup.start();
  if (name === "receipts") ag.openHistory();
  if (name === "customers") { renderList(beside ? id : null); $("#customerDetail").innerHTML = "";
    if (beside) renderDetail(id, $("#customerPane")); else $("#customerPane").innerHTML = wide.matches && book.all().length ? `<p class="c-pane-empty">Tap A Customer</p>` : ""; }
  if (name === "customer") { $("#customerPane").innerHTML = ""; renderDetail(id); }
  if (name === "sale") renderSaveBox();
  if (changed) window.scrollTo(0, 0);
  const h1 = $(`[data-screen-panel="${name}"] h1`); if (changed && h1 && !touch) { h1.setAttribute("tabindex", "-1"); h1.focus({ preventScroll: true }); }
}
addEventListener("hashchange", route);
wide.addEventListener("change", () => route());

/* ---------------- More menu ---------------- */
// Any link inside a sheet closes it, so the next screen is not covered.
addEventListener("hashchange", () => $$(".sheet").forEach((x) => { x.hidden = true; }));
$("#moreSheet").addEventListener("click", (e) => { if (e.target.closest("a")) $("#moreSheet").hidden = true; });
$("#menuSilver").addEventListener("click", () => { $("#moreSheet").hidden = true; ag.openSheet("silverSheet"); });

/* ---------------- New Sale: save the customer ---------------- */
function paidRecord() {
  const paid = ag?.state.paid; if (!paid) return null;
  return ag.history().find((r) => r.no === paid.no) || null;
}
function renderSaveBox() {
  const r = paidRecord(); if (!r) return;
  const c = r.customerId ? book.get(r.customerId) : book.byReceipt(r.no);
  $("#saveCustomer").hidden = !!c;
  $("#savedLine").hidden = !c;
  if (c) $("#savedLine").innerHTML = `<a class="p-tile is-saved" href="#/customer/${encodeURIComponent(c.id)}" aria-label="${esc(fullName(c))}">${icon("tick")}<span>Saved</span></a>`;
  paintThank(r, c);
}
document.addEventListener("ag:paid", () => setTimeout(renderSaveBox, 0));
document.addEventListener("ag:paid-render", () => { if (ag) renderSaveBox(); });

/* ---------------- Paid: text them a thank you ----------------
   One step on the Paid screen, between Print and Next Customer. The text goes from his own phone: this only builds
   the sms: link. Every customer gets the same message and the same review link. It is never offered to someone who
   opted out, and never twice for one receipt. Skipping it costs nothing: Next Customer is always one tap. */
const SMS = "sms-own-phone";
let thankHtml = null, tk = null;
function paintThank(r, c) {
  const st = thankState(c, r.no), printed = !!ag.state.paid.printed, waiting = st === "ask" || st === "ready";
  const slot = $("#thankSlot"), fill = printed ? " button-primary" : " button-secondary";
  $("#paid").dataset.thank = st;
  const html = st === "off" ? ""
    : st === "sent" ? `<p class="t-sent" id="thankSent">${icon("tick")}<span>Thank You Sent</span></p>`
    : st === "ready" ? `<a class="p-tile p-thank${fill}" id="thankBtn" data-state="ready" href="${esc(smsHref(c))}">${icon("text")}<span>Text Thank You</span></a>`
    : `<button class="p-tile p-thank${fill}" type="button" id="thankBtn" data-state="ask">${icon("text")}<span>Text Thank You</span></button>`;
  if (html !== thankHtml) { slot.innerHTML = html; thankHtml = html; }   // only when it changes, so the guide keeps hold of the button
  slot.hidden = !html;
  // one filled button at a time: Print, then Text Thank You, then Next Customer
  const next = $("#nextCustomer"), nextFilled = printed && !waiting;
  next.classList.toggle("button-pay", nextFilled); next.classList.toggle("button-secondary", !nextFilled);
}
function thanked(customerId, r) {                       // the phone's Messages app is opening: keep the record, then tidy the screen
  book.markThanked(customerId, r.no, SMS); play("done");   // the same gentle chime as Paid and Print
  setTimeout(() => { $("#thankSheet").hidden = true; tk = null; ag.render(); ag.guide.update(); ag.toast("Thank You Sent"); }, 400);
}
$("#thankSlot").addEventListener("click", (e) => {
  const b = e.target.closest("#thankBtn"), r = paidRecord(); if (!b || !r) return;
  const c = r.customerId ? book.get(r.customerId) : book.byReceipt(r.no);
  if (b.dataset.state === "ready" && c) { book.save({ id: c.id }, orderFromReceipt(r)); return thanked(c.id, r); }   // one tap: consent and phone are on file
  // otherwise ask for the phone and the yes, on one small sheet
  tk = { r, linked: c?.id || null, id: c?.id || null, phone: c?.phone ? formatPhone(c.phone) : "", ok: false, lang: c?.lang || "en" };
  $("#thankPhone").value = tk.phone;
  thankMatch(); renderThank(); ag.openSheet("thankSheet"); ag.guide.update();
  if (!tk.phone) $("#thankPhone").focus();
});
// A phone already in the book brings its owner along: name, language, and the yes if it is on file.
function thankMatch() {
  const m = book.byPhone(tk.phone), id = m ? m.id : tk.linked;
  if (id === tk.id && tk.matched !== undefined) return;
  const c = id ? book.get(id) : null;
  tk.id = id; tk.matched = m ? m.id : null;
  tk.ok = !!(c && c.ok_text && !c.opted_out_at); tk.lang = c?.lang || "en";
}
function renderThank() {
  const digits = normalizePhone(tk.phone), c = tk.id ? book.get(tk.id) : null, known = tk.matched && tk.matched !== tk.linked ? c : null;
  const first = c?.first || splitName(tk.r.customer).first;
  const lang = tk.lang === "es" ? "es" : "en";
  const href = digits && tk.ok ? smsHref({ first, phone: digits, lang }, lang) : "";
  $("#thankBody").innerHTML = c?.opted_out_at ? `<p class="t-off" id="thankOff">They Asked For No Texts</p>` : `
    ${known ? `<p class="o-returning"><b>Welcome Back, ${esc(fullName(known))}</b></p>` : ""}
    <label class="o-check"><input type="checkbox" id="thankOk" ${tk.ok ? "checked" : ""}><span><b>Yes, Text</b><small>One thank-you text with a review link. Reply STOP to opt out. Msg &amp; data rates may apply.</small></span></label>
    ${href ? `<a class="button button-primary big wide" id="thankSend" href="${esc(href)}">${icon("text")}Send Text</a>`
      : `<button class="button button-primary big wide" type="button" id="thankSend" disabled>${icon("text")}Send Text</button>`}`;
}
// The number sets itself as he types, with a soft tick for each digit.
$("#thankPhone").addEventListener("input", (e) => { if (!tk) return;
  const was = tk.phone.replace(/\D/g, "").length, shown = typePhone(e.target.value);
  e.target.value = shown; tk.phone = shown; if (shown.replace(/\D/g, "").length > was) play("key");
  thankMatch(); renderThank(); });
$("#thankBody").addEventListener("change", (e) => { if (tk && e.target.id === "thankOk") { tk.ok = e.target.checked; renderThank(); } });
$("#thankBody").addEventListener("click", (e) => {
  if (!tk) return;
  if (!e.target.closest("a#thankSend")) return;
  // Sending saves or updates the customer, ties the receipt to them and records the thank-you. No separate Save Customer trip.
  const digits = normalizePhone(tk.phone), details = { id: tk.id, phone: digits, ok_text: true, lang: tk.lang };
  if (!tk.id) Object.assign(details, splitName(tk.r.customer));
  const saved = book.save(details, orderFromReceipt(tk.r));
  ag.linkReceipt(tk.r.no, saved.id);
  thanked(saved.id, tk.r);
});
$("#saveCustomer").addEventListener("click", () => { const r = paidRecord(); if (r) openFlow({ receipt: r }); });
$("#nextCustomer").addEventListener("click", () => { $("#saveCustomer").hidden = false; $("#savedLine").hidden = true; $("#thankSlot").hidden = true; tk = null; });

/* ---------------- receipts ---------------- */
$("#historyBody").addEventListener("click", (e) => {
  const save = e.target.closest("[data-save-receipt]"), open = e.target.closest("[data-customer]");
  if (save) { const r = ag.history()[+save.dataset.saveReceipt]; if (r) openFlow({ receipt: r }); }
  if (open) location.hash = `#/customer/${encodeURIComponent(open.dataset.customer)}`;
});

/* ---------------- My Customers ---------------- */
function renderList(openId = null) {
  const all = book.all(), rows = book.search(query), sum = bookSummary(all);
  // the front of the book: three big numbers, then a plain list
  $("#bookSum").hidden = !all.length;
  $("#bookSum").innerHTML = `<div><b class="num">${sum.customers}</b><span>${sum.customers === 1 ? "Customer" : "Customers"}</span></div>
    <div><b class="num">${sum.sales}</b><span>${sum.sales === 1 ? "Sale" : "Sales"}</span></div>
    <div><b class="num">${wholeMoney(sum.paid_cents)}</b><span>Paid Out</span></div>`;
  $("#searchWrap").hidden = !all.length;
  $("#listFoot").hidden = !all.length;
  const list = $("#customerList");
  if (!all.length) {
    list.innerHTML = `<li class="o-empty"><h2>No Customers Yet</h2>
      <a class="button button-primary big" href="#/sale">New Sale</a>
      <p><button class="o-link" type="button" data-add>Add Customer</button></p></li>`;
    return;
  }
  if (!rows.length) { list.innerHTML = `<li class="o-empty"><h2>No Match</h2></li>`; return; }
  list.innerHTML = rows.map((c) => { const o = lastOrder(c);
    return `<li><a class="o-row c-row" href="#/customer/${encodeURIComponent(c.id)}"${c.id === openId ? ' aria-current="true"' : ""}>
      <span class="o-name">${esc(fullName(c))}</span>
      <span class="c-last">${o ? `Last Visit ${esc(ago(o.sold_at))}` : "No Sales Yet"}</span>
      <span class="num o-total">${money(totalCents(c))}</span>
    </a></li>`; }).join("");
}
$("#search").addEventListener("input", (e) => { query = e.target.value; renderList(wide.matches ? parseHash().id : null); });
$("#customerList").addEventListener("click", (e) => { if (e.target.closest("[data-add]")) openFlow({}); });
$("#addCustomer").addEventListener("click", () => openFlow({}));
$("#exportCsv").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([book.exportCsv()], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `AG-Refining-Customers-${dayKey(new Date())}.csv` });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
});

let moreOpen = false;
function renderDetail(id, host = $("#customerDetail")) {
  const c = book.get(id);
  if (!c) { host.innerHTML = `<div class="o-empty"><h2>Not Found</h2></div>`; return; }
  const lastThanks = c.thanks.length ? c.thanks[c.thanks.length - 1] : null;
  const orders = [...c.orders].sort((a, b) => new Date(b.sold_at) - new Date(a.sold_at));
  const receipts = ag ? ag.history() : [];
  const saleCard = (o) => `<article class="c-sale">
      <header><b>${esc(when(o.sold_at))}</b><span class="num">${money(o.total_cents)}</span></header>
      <ul>${o.items.map((i) => `<li><span>${esc(i.label)}<small>${esc([i.weight, i.purity].filter(Boolean).join(" · "))}</small></span><span class="num">${money(i.amount_cents)}</span></li>`).join("")}</ul>
      <footer><span>${o.payment ? `Paid ${esc(o.payment)}` : "Paid"}</span>${receipts.some((r) => String(r.no) === o.receipt_no)
        ? `<button class="button button-secondary" type="button" data-receipt="${esc(o.receipt_no)}">${icon("receipt")}Receipt ${esc(o.receipt_no)}</button>` : `<span>Receipt ${esc(o.receipt_no)}</span>`}</footer>
    </article>`;
  host.innerHTML = `<div class="o-detail c-detail">
    <h1 class="o-d-name">${esc(fullName(c))}</h1>
    ${c.phone ? `<a class="o-d-tel" href="tel:+1${esc(c.phone)}">${esc(formatPhone(c.phone))}</a>` : ""}
    <div class="c-sum" aria-label="Summary">
      <div><b class="num">${orders.length}</b><span>${orders.length === 1 ? "Visit" : "Visits"}</span></div>
      <div><b class="num">${wholeMoney(totalCents(c))}</b><span>Paid Out</span></div>
      <div><b class="num">${orders.length ? esc(shortDay(orders[0].sold_at)) : "-"}</b><span>Last Visit</span></div>
    </div>
    ${lastThanks ? `<p class="o-quiet">Thanked ${esc(ago(lastThanks.at))}</p>` : ""}
    ${c.opted_out_at ? `<p class="o-quiet">No Messages</p>`
      : canThank(c) ? `<button class="button button-primary big o-d-main" type="button" data-thank>${icon("text")}Send Thank You</button>`
      : `<button class="button button-secondary big o-d-main" type="button" data-ask>${icon("text")}Ask To Thank</button>`}
    <section class="o-sales c-sales" aria-label="Every Sale">
      <h2>Every Sale</h2>
      ${orders.length ? orders.map(saleCard).join("") : `<p class="o-quiet">None Yet</p>`}
    </section>
    <section class="c-notes"><label for="custNote">Notes</label>
      <textarea id="custNote" rows="3" maxlength="2000">${esc(c.note || "")}</textarea></section>
    <div class="o-more-links"><button class="o-link" type="button" data-edit>Edit</button><button class="o-link" type="button" data-more>${moreOpen ? "Less" : "More"}</button></div>
    ${moreOpen ? `<div class="o-more">
      <p><b>Email</b><br>${c.email ? esc(c.email) : "None"}</p>
      <p><b>OK To Contact</b><br>Text ${c.ok_text ? "Yes" : "No"} · Email ${c.ok_email ? "Yes" : "No"}${c.consent_at ? `, ${esc(when(c.consent_at))}` : ""}</p>
      <p><b>Language</b><br>${c.lang === "es" ? "Spanish" : "English"}</p>
      ${c.opted_out_at ? "" : `<p><button class="o-link" type="button" data-stop>They Replied STOP</button></p>`}
    </div>` : ""}
  </div>`;
}
for (const detailHost of [$("#customerDetail"), $("#customerPane")]) detailHost.addEventListener("click", (e) => {
  const id = parseHash().id, c = book.get(id); if (!c) return;
  const rc = e.target.closest("[data-receipt]");
  if (rc && ag) { const r = ag.history().find((x) => String(x.no) === rc.dataset.receipt); if (r) ag.openReprint(r); }
  if (e.target.closest("[data-thank]")) openFlow({ customerId: id, step: 3 });
  if (e.target.closest("[data-ask]")) openFlow({ customerId: id, step: 2 });
  if (e.target.closest("[data-edit]")) openFlow({ customerId: id, edit: true });
  if (e.target.closest("[data-more]")) { moreOpen = !moreOpen; renderDetail(id, detailHost); }
  if (e.target.closest("[data-stop]")) { book.stop(id); ag.toast("No More Messages"); renderDetail(id, detailHost); }
});

// Notes save as he types, and say so once when he leaves the box.
for (const detailHost of [$("#customerDetail"), $("#customerPane")]) {
  detailHost.addEventListener("input", (e) => { if (e.target.id === "custNote") book.setNote(parseHash().id, e.target.value); });
  detailHost.addEventListener("change", (e) => { if (e.target.id === "custNote" && ag) ag.toast("Saved"); });
}

/* ---------------- save customer and thank-you flow ---------------- */
let flow = null;
function openFlow({ receipt = null, customerId = null, step = 1, edit = false }) {
  const existing = customerId ? book.get(customerId) : (receipt && (receipt.customerId ? book.get(receipt.customerId) : book.byReceipt(receipt.no)));
  const base = existing ? { ...existing } : { ...splitName(receipt?.customer), phone: "", email: "", lang: "en", ok_text: false, ok_email: false };
  flow = { step: existing && !edit && step === 1 ? 2 : step, edit, receipt, c: { ...base, phone: base.phone ? formatPhone(base.phone) : "" }, id: existing?.id || null, sent: false, existing: !!existing };
  $("#flow").hidden = false; document.documentElement.classList.add("o-noscroll");
  renderFlow();
}
function closeFlow(refresh = true) {
  if (!flow) return; flow = null; $("#flow").hidden = true; document.documentElement.classList.remove("o-noscroll");
  if (refresh) route();
}
function saveFromFlow() {
  const f = flow, c = f.c;
  const saved = book.save({ id: f.id, first: c.first, last: c.last, phone: c.phone, email: c.email, lang: c.lang, ok_text: c.ok_text, ok_email: c.ok_email },
    f.receipt ? orderFromReceipt(f.receipt) : null);
  f.id = saved.id;
  if (f.receipt) ag.linkReceipt(f.receipt.no, saved.id);
  return saved;
}
function flowHead(label, progress) {
  return `<div class="o-sheet-top"><div class="o-sheet-row"><span class="o-eyebrow"></span><button class="o-link" type="button" data-close-flow>Close</button></div>
    ${progress ? `<div class="o-progress" aria-hidden="true">${[1, 2, 3].map((n) => `<span class="${n <= progress ? "on" : ""}"></span>`).join("")}</div>` : ""}</div>`;
}
function renderFlow() {
  const f = flow, c = f.c, sheet = $("#flowSheet");
  const r = f.receipt, digits = normalizePhone(c.phone);
  const lang = c.lang === "es" ? "es" : "en";
  const langSeg = `<div class="seg big-seg o-lang" role="group" aria-label="Language"><button type="button" data-lang="en" aria-pressed="${lang === "en"}">English</button><button type="button" data-lang="es" aria-pressed="${lang === "es"}">Español</button></div>`;
  let head = "", body = "", foot = "";
  if (f.edit) {
    head = flowHead("Edit", 0);
    body = `<h2 id="flowTitle">Edit Customer</h2>
      <div class="o-two"><label class="o-field"><span>First Name</span><input data-f="first" value="${esc(c.first)}" autocomplete="off" autocapitalize="words"></label>
      <label class="o-field"><span>Last Name</span><input data-f="last" value="${esc(c.last)}" autocomplete="off" autocapitalize="words"></label></div>
      <label class="o-field"><span>Phone</span><input data-f="phone" inputmode="tel" value="${esc(c.phone)}" autocomplete="off"></label>
      <label class="o-field"><span>Email <em>(Optional)</em></span><input data-f="email" type="email" value="${esc(c.email)}" autocomplete="off"></label>`;
    foot = `<button class="button button-secondary big" type="button" data-close-flow>Cancel</button><button class="button button-primary big" type="button" data-save-edit ${digits || !c.phone ? "" : "disabled"}>Save</button>`;
  } else if (f.step === 1) {
    const match = !f.existing && digits && book.byPhone(digits);
    head = flowHead(r ? "Save Customer" : "Add A Customer", 1);
    body = `<h2 id="flowTitle">${r ? "Save Customer" : "Add Customer"}</h2>
      <label class="o-field"><span>Phone</span><input data-f="phone" inputmode="tel" value="${esc(c.phone)}" placeholder="(713) 555-0100" autocomplete="off"></label>
      ${match ? `<div class="o-returning"><b>Welcome Back, ${esc(fullName(match))}</b></div>` : ""}
      <div class="o-two"><label class="o-field"><span>First Name</span><input data-f="first" value="${esc(c.first)}" autocomplete="off" autocapitalize="words"></label>
      <label class="o-field"><span>Last Name</span><input data-f="last" value="${esc(c.last)}" autocomplete="off" autocapitalize="words"></label></div>`;
    foot = `<button class="button button-secondary big" type="button" data-close-flow>Cancel</button><button class="button button-primary big" type="button" data-next ${c.first && digits ? "" : "disabled"}>Next</button>`;
  } else if (f.step === 2) {
    head = flowHead(f.existing && !r ? "Thank You" : "Save Customer", f.existing && !r ? 0 : 2);
    body = `<h2 id="flowTitle">OK To Thank?</h2>
      <p class="o-script">Ask: <b>"Can I text you a thank you with a review link? Just the one text."</b></p>
      <label class="o-check"><input type="checkbox" data-c="ok_text" ${c.ok_text ? "checked" : ""}><span><b>Yes, Text</b><small>${digits ? `${esc(formatPhone(digits))}<br>` : ""}One thank-you text with a review link. Reply STOP to opt out. Msg &amp; data rates may apply.</small></span></label>
      ${c.email ? `<label class="o-check"><input type="checkbox" data-c="ok_email" ${c.ok_email ? "checked" : ""}><span><b>Yes, Email</b><small>${esc(c.email)}</small></span></label>` : ""}
      <span class="o-field-label">Language</span>${langSeg}`;
    foot = `<button class="button button-secondary big" type="button" data-back>${f.existing && !r ? "Cancel" : "Back"}</button><button class="button button-primary big" type="button" data-next>${c.ok_text || (c.ok_email && c.email) ? "Next" : "Save"}</button>`;
  } else if (f.step === 3) {
    const cust = { ...c, phone: digits };
    const sms = c.ok_text && digits ? smsHref(cust, lang) : "", mail = c.ok_email && c.email ? mailtoHref(cust, lang) : "";
    head = flowHead("Thank You", f.existing && !r ? 0 : 3);
    body = `<h2 id="flowTitle">Send Thank You</h2>
      ${sms ? `<div class="o-bubble-wrap"><div class="o-bubble">${esc(thankYouMessage(cust, lang))}</div></div>` : ""}
      <div class="o-stack">
        ${sms ? `<a class="button button-primary big wide" href="${esc(sms)}" data-send="sms-own-phone">${icon("text")}Send Text</a>` : ""}
        ${mail ? `<a class="button ${sms ? "button-secondary" : "button-primary"} big wide" href="${esc(mail)}" data-send="email-own-app">${icon("mail")}Send Email</a>` : ""}
      </div>
      <p class="o-center"><button class="o-link" type="button" data-skip>Not Now</button></p>`;
  } else {
    const saved = book.get(f.id);
    head = flowHead("Done", 0);
    body = `<div class="o-done"><div class="done-mark" aria-hidden="true"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg></div>
      <h2 id="flowTitle">${f.sent ? "Thank You Sent" : "Saved"}</h2><p class="o-hint">${esc(fullName(saved || c))}</p></div>`;
    foot = `<button class="button button-secondary big" type="button" data-close-flow>Done</button><button class="button button-primary big" type="button" data-open-customer>Open Page</button>`;
  }
  sheet.innerHTML = `${head}<div class="o-sheet-body">${body}</div>${foot ? `<div class="o-sheet-foot">${foot}</div>` : ""}`;
  const at = `${f.edit}-${f.step}`; if (f.shownAt !== at) { sheet.scrollTop = 0; f.shownAt = at; }
}
$("#flow").addEventListener("click", (e) => {
  if (!flow) return;
  const t = e.target, f = flow;
  if (t.closest("[data-close-flow]")) return closeFlow();
  const lang = t.closest("[data-lang]"); if (lang) { f.c.lang = lang.dataset.lang; return renderFlow(); }
  if (t.closest("[data-back]")) { if (f.existing && !f.receipt && f.step === 2) return closeFlow(); f.step -= 1; return renderFlow(); }
  if (t.closest("[data-save-edit]")) { const s = saveFromFlow(); closeFlow(false); ag.toast("Saved"); return route(); }
  if (t.closest("[data-next]")) {
    if (f.step === 1) { f.step = 2; return renderFlow(); }
    if (f.step === 2) { saveFromFlow(); f.step = f.c.ok_text || (f.c.ok_email && f.c.email) ? 3 : 4; return renderFlow(); }
  }
  const send = t.closest("[data-send]");
  if (send) {           // let the link open the phone's text or mail app, then mark it sent
    if (!f.id) saveFromFlow();
    book.markThanked(f.id, f.receipt?.no || lastOrder(book.get(f.id))?.receipt_no || null, send.dataset.send);
    f.sent = true; setTimeout(() => { if (flow === f) { f.step = 4; renderFlow(); } }, 400);
    return;
  }
  if (t.closest("[data-skip]")) { if (!f.id) saveFromFlow(); f.step = 4; return renderFlow(); }
  if (t.closest("[data-open-customer]")) { const id = f.id; closeFlow(false); location.hash = `#/customer/${encodeURIComponent(id)}`; route(); }
});
$("#flow").addEventListener("input", (e) => {
  if (!flow || !e.target.dataset.f) return;
  const f = flow, key = e.target.dataset.f; f.c[key] = e.target.value;
  if (key === "phone") { e.target.value = f.c.phone = typePhone(e.target.value); }
  if (key === "phone" && !f.existing && !f.edit) {
    const m = book.byPhone(e.target.value);
    if (m) { Object.assign(f.c, { first: m.first, last: m.last, email: m.email || f.c.email, lang: m.lang, ok_text: m.ok_text, ok_email: m.ok_email }); f.id = m.id; }
    renderFlow(); const inp = $("#flowSheet [data-f=phone]"); if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    return;
  }
  const next = $("#flowSheet [data-next]"); if (next && f.step === 1) next.disabled = !(f.c.first && normalizePhone(f.c.phone));
  const save = $("#flowSheet [data-save-edit]"); if (save) save.disabled = !!f.c.phone && !normalizePhone(f.c.phone);
});
$("#flow").addEventListener("change", (e) => { if (flow && e.target.dataset.c) { flow.c[e.target.dataset.c] = e.target.checked; renderFlow(); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && flow) closeFlow(); });

/* ---------------- go ---------------- */
(async () => { const s = await checkSession(); if (s === "ok") start(); else showLock(s); })();
window.__owner = { book, route, openFlow };
