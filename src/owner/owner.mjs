import { openQuestions } from "./questions.mjs";
/* AG Refining owner dashboard: sign in, the price bar, Home, Customers, Receipts and Menu.
   The sale itself lives in sale.mjs, loaded only after the server accepts the owner code. */
import { book, tickets, history, receiptByNo, nextNo, setNextNo, opts, setOpt } from "./data.mjs";
import { emailOk, normalizePhone, formatPhone, typePhone, splitName, fullName, totalCents, lastOrder, canThank } from "./book.mjs";
import { METALS, money, perOz } from "./metals.mjs";
import { loadPrices, onPrices, liveInfo, spotFor, isManual, setManual, priceStatus, marketClosed } from "./prices.mjs";
import { receiptHTML, fDate } from "./receipt.mjs";
import { printRecord, savePdf, openPdf, emailRecord, toast, openSheet, closeSheets, canOfferThanks, openThanks } from "./actions.mjs";
import { buildCustomerListPdf } from "./pdf.mjs";
import { soundInit } from "./sound.mjs";
import { deleteButton } from "./remove.mjs";
import { leadsInit, loadLeads, openLeads, paintLeadsCard } from "./leads.mjs";
soundInit();
leadsInit();

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const TZ = "America/Chicago";
const cents = (c) => money(c / 100);
const shortDay = (iso) => new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric" });
let sale = null;          // sale.mjs, once signed in

/* ---------------- sign in ---------------- */
async function checkSession() {
  try { const r = await fetch("/api/owner", { cache: "no-store", credentials: "same-origin" }); return r.ok ? "ok" : r.status === 503 ? "unconfigured" : "locked"; }
  catch { return "offline"; }
}
function showLock(state) {
  document.body.dataset.auth = "locked"; document.body.dataset.screen = "lock";
  const err = $("#lockError"); err.hidden = true;
  if (state === "unconfigured") { err.textContent = "Code Not Set Up Yet"; err.hidden = false; }
  if (state === "offline") { err.textContent = "No Connection. Try Again."; err.hidden = false; }
  paintDots();
  if (!matchMedia("(pointer: coarse)").matches) setTimeout(() => $("#lockCode").focus(), 50);
}
// Six dots fill as he types; the sixth digit tries the code.
function paintDots() {
  const n = $("#lockCode").value.length, dots = $("#lockDots");
  dots.innerHTML = Array.from({ length: Math.max(6, n) }, (_, i) => `<i class="${i < n ? "is-on" : ""}"></i>`).join("");
  $("#lockBtn").disabled = !n;
}
function lockKey(k) {
  const input = $("#lockCode");
  if (k === "back") input.value = input.value.slice(0, -1);
  else if (input.value.length < 12) input.value += k;
  $("#lockError").hidden = true; paintDots();
  if (k !== "back" && input.value.length === 6) $("#lockForm").requestSubmit();
}
$("#lockPad").addEventListener("click", (e) => { const b = e.target.closest("[data-lk]"); if (b) lockKey(b.dataset.lk); });
$("#lockCode").addEventListener("input", () => { $("#lockCode").value = $("#lockCode").value.replace(/\D/g, ""); paintDots(); });
$("#lockForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = $("#lockCode").value.trim(), err = $("#lockError"), btn = $("#lockBtn"); if (!code) return;
  btn.disabled = true; err.hidden = true;
  let r = null;
  try { r = await fetch("/api/owner", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "login", code }) }); } catch {}
  btn.disabled = false;
  if (r && r.ok) { $("#lockCode").value = ""; paintDots(); return start(); }
  err.textContent = !r ? "No Connection. Try Again." : r.status === 429 ? "Too Many Tries. Wait 15 Minutes." : r.status === 503 ? "Code Not Set Up Yet" : "Wrong Code. Try Again.";
  err.hidden = false; $("#lockCode").value = ""; paintDots();
  const dots = $("#lockDots"); dots.classList.remove("is-wrong"); void dots.offsetWidth; dots.classList.add("is-wrong");
  try { if (navigator.vibrate) navigator.vibrate([30, 40, 30]); } catch {}
});
$("#signOut").addEventListener("click", async () => {
  try { await fetch("/api/owner", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "logout" }) }); } catch {}
  location.hash = "#/"; location.reload();
});
async function start() {
  if (!sale) sale = await import("./sale.mjs");
  document.body.dataset.auth = "ok";
  paintPrices(); loadPrices(); setInterval(loadPrices, 5 * 60 * 1000);
  loadLeads(); setInterval(() => { if (document.body.dataset.screen === "home") loadLeads(); }, 5 * 60 * 1000);
  route();
}

/* ---------------- one quiet price card on Home: silver, with gold beside it, dollars per troy ounce ---------------- */
function paintPrices() {
  const silver = spotFor("silver"), gold = spotFor("gold"), mine = isManual("silver") || isManual("gold");
  $("#spotSilver").textContent = silver ? perOz(silver) : "Not Set";
  $("#spotGold").textContent = gold ? perOz(gold) : "Not Set";
  const info = liveInfo("silver"), st = mine ? "manual" : marketClosed() ? "closed" : priceStatus();
  $("#homeSpot").dataset.state = st;
  $("#spotTime").textContent = mine ? "Your Price, Set in Menu" : st === "closed" ? "Market Closed, Last Price" : st === "off" ? "No Live Price, Tap to Set" : st === "stale" ? "Last Price" : info?.at ? `Live, ${new Date(info.at).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" })}` : "Checking the market";
}
$("#homeSpot").addEventListener("click", () => $("#menuPrices").click());
onPrices(paintPrices);

/* ---------------- screens ---------------- */
const parseHash = () => { const p = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean); return { name: p[0] || "home", id: p[1] ? decodeURIComponent(p[1]) : null }; };
function route() {
  if (document.body.dataset.auth !== "ok") return;
  let { name, id } = parseHash();
  if (name === "ticket" && id) { sale.start({ ticketId: id }); history_replace("#/sale"); name = "sale"; }
  if (!["home", "sale", "customers", "customer", "receipts", "leads", "questions"].includes(name)) name = "home";
  // While the customer is looking at the screen, stay on the sale.
  if (document.body.dataset.view === "customer" && name !== "sale") { toast("Owner View First"); history_replace("#/sale"); name = "sale"; }
  const changed = document.body.dataset.screen !== name;
  document.body.dataset.screen = name; closeSheets();
  if (name === "home") paintHome();
  if (name === "sale") { if (sale.finished()) sale.start(); else sale.render(); }
  if (name === "customers") paintCustomers();
  if (name === "customer") paintCustomer(id);
  if (name === "receipts") paintReceipts();
  if (name === "leads") openLeads();
  if (name === "questions") openQuestions();
  if (changed) window.scrollTo(0, 0);
}
const history_replace = (h) => { if (location.hash !== h) window.history.replaceState(null, "", h); };
addEventListener("hashchange", route);

// "Good Evening, Dennis": the greeting follows the time of day in Houston.
export const greeting = (d = new Date()) => { const h = +new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hour12: false }).format(d) % 24;
  return h < 12 ? "Good Morning, Dennis" : h < 17 ? "Good Afternoon, Dennis" : "Good Evening, Dennis"; };
function paintHome() {
  $("#homeTitle").textContent = greeting();
  $("#homeDate").textContent = new Date().toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
  const n = tickets.all().length, line = $("#homeWaiting");
  line.hidden = !n; line.textContent = n ? `${n} ${n === 1 ? "Ticket" : "Tickets"} Waiting On Assay` : "";
  $("#homeSaleTitle").textContent = sale.inProgress() ? "Continue Sale" : "Start a Sale";
  const c = book.all().length; $("#homeCustomersSub").textContent = c ? `${c} ${c === 1 ? "Customer" : "Customers"} in Your Book` : "Everyone you have bought from";
  paintPrices(); paintLeadsCard();
}

/* ---------------- Owner View and Customer View ---------------- */
function setView(v) { document.body.dataset.view = v; if (v === "customer") window.scrollTo(0, 0); }
$("#toCustomer").addEventListener("click", () => setView("customer"));
$("#toOwner").addEventListener("click", () => setView("owner"));

/* ---------------- Customers ---------------- */
let query = "";
function paintCustomers() {
  const waiting = tickets.all();
  $("#waitingList").innerHTML = waiting.length ? `<h2 class="s-sub">Waiting On Assay</h2><ul class="o-list">${waiting.map(sale.ticketRow).join("")}</ul>` : "";
  const all = book.all(), rows = book.search(query);
  $("#search").value = query;
  $("#listOut").hidden = !all.length;
  $("#customerList").innerHTML = !all.length ? `<li class="o-empty">No Customers Yet</li>` : !rows.length ? `<li class="o-empty">No Match</li>`
    : rows.map((c) => { const o = lastOrder(c);
      return `<li class="o-row-wrap"><a class="o-row" href="#/customer/${encodeURIComponent(c.id)}"><span class="o-row-main"><b>${esc(fullName(c))}</b><small>${[esc(c.business || ""), c.phone ? `<span class="phone">${esc(formatPhone(c.phone))}</span>` : ""].filter(Boolean).join(" · ") || "&nbsp;"}</small></span>
        <span class="o-row-side"><b class="num">${cents(totalCents(c))}</b><small>${o ? `Last Visit ${esc(shortDay(o.sold_at))}` : "No Sales Yet"}</small></span></a>${deleteButton(c)}</li>`; }).join("");
}
$("#search").addEventListener("input", (e) => { query = e.target.value; paintCustomers(); });
// A customer was deleted: refresh whatever list is showing, and the count on Home.
document.addEventListener("ag:book", () => { if (document.body.dataset.screen === "customers") paintCustomers(); paintHome(); });
$("#waitingList").addEventListener("click", (e) => { const t = e.target.closest("[data-ticket]"); if (t) location.hash = `#/ticket/${encodeURIComponent(t.dataset.ticket)}`; });
$("#addCustomer").addEventListener("click", () => openEdit(null));
// The whole book as a PDF, A to Z by name, whatever is typed in Search.
$("#listPdf").addEventListener("click", () => {
  const rows = book.all().map((c) => { const o = lastOrder(c);
    return { name: fullName(c), business: c.business || "", phone: c.phone ? formatPhone(c.phone) : "", email: c.email || "", visits: c.orders.length, last: o ? new Date(o.sold_at).toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" }) : "", paid: cents(totalCents(c)) }; })
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  const day = new Date().toLocaleDateString("en-US", { timeZone: TZ, month: "long", day: "numeric", year: "numeric" });
  openPdf(buildCustomerListPdf(rows, day), `AG-Refining-Customers-${new Date().toLocaleDateString("en-CA", { timeZone: TZ })}.pdf`);
});
$("#exportCsv").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([book.exportCsv()], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `AG-Refining-Customers-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
});

function paintCustomer(id) {
  const c = book.get(id), host = $("#customerDetail");
  if (!c) { host.innerHTML = `<p class="o-empty">Not Found</p><p><a class="o-link" href="#/customers">Back to Customers</a></p>`; return; }
  const orders = [...c.orders].sort((a, b) => new Date(b.sold_at) - new Date(a.sold_at)), waiting = tickets.forCustomer(c.id);
  host.innerHTML = `<p class="o-back"><a class="o-link" href="#/customers">Customers</a></p>
    <h1>${esc(fullName(c))}</h1>
    <dl class="o-facts">
      ${c.business ? `<div><dt>Business</dt><dd>${esc(c.business)}</dd></div>` : ""}
      <div><dt>Phone</dt><dd>${c.phone ? `<a href="tel:+1${esc(c.phone)}">${esc(formatPhone(c.phone))}</a>` : "None"}</dd></div>
      <div><dt>Email</dt><dd>${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : "None"}</dd></div>
    </dl>
    <div class="o-sum"><div><b class="num">${orders.length}</b><span>${orders.length === 1 ? "Visit" : "Visits"}</span></div><div><b class="num">${cents(totalCents(c))}</b><span>Paid Out</span></div><div><b class="num">${orders.length ? esc(shortDay(orders[0].sold_at)) : "None"}</b><span>Last Visit</span></div></div>
    <button class="o-btn o-btn-primary o-wide o-btn-big" type="button" data-start-sale>Start a Sale For ${esc(c.first || "Them")}</button>
    ${waiting.length ? `<h2 class="s-sub">Waiting On Assay</h2><ul class="o-list">${waiting.map(sale.ticketRow).join("")}</ul>` : ""}
    <h2 class="s-sub">Every Sale</h2>
    ${orders.length ? orders.map((o) => `<article class="o-sale-card"><header><b>${esc(fDate(o.sold_at))}</b><span class="num">${cents(o.total_cents)}</span></header>
      <ul>${o.items.map((i) => `<li><span>${esc(i.label)}<small>${esc([i.purity, i.weight].filter(Boolean).join(" · "))}</small></span><span class="num">${cents(i.amount_cents)}</span></li>`).join("")}</ul>
      <footer><span>${o.payment ? `Paid ${esc(o.payment)}` : "Paid"}</span>${receiptByNo(o.receipt_no) ? `<button class="o-btn o-btn-secondary" type="button" data-receipt="${esc(o.receipt_no)}">Receipt ${esc(o.receipt_no)}</button>` : `<span>Receipt ${esc(o.receipt_no)}</span>`}</footer></article>`).join("")
      : `<p class="o-empty">None Yet</p>`}
    <label class="o-label" for="custNote">Notes</label><textarea class="o-input o-textarea" id="custNote" rows="3" maxlength="2000">${esc(c.note || "")}</textarea>
    <p class="o-foot-links"><button class="o-link" type="button" data-edit-customer>Edit Details</button>${opts().thanks && !c.opted_out_at ? `<button class="o-link" type="button" data-stop>They Replied STOP</button>` : ""}${c.opted_out_at ? `<span class="o-fine">No Texts</span>` : ""}</p>`;
}
$("#customerDetail").addEventListener("click", (e) => {
  const id = parseHash().id, c = book.get(id); if (!c) return;
  if (e.target.closest("[data-start-sale]")) { sale.start({ customerId: id }); location.hash = "#/sale"; return; }
  const tk = e.target.closest("[data-ticket]"); if (tk) { location.hash = `#/ticket/${encodeURIComponent(tk.dataset.ticket)}`; return; }
  const rc = e.target.closest("[data-receipt]"); if (rc) { const r = receiptByNo(rc.dataset.receipt); if (r) showRecord(r); return; }
  if (e.target.closest("[data-edit-customer]")) return openEdit(id);
  if (e.target.closest("[data-stop]")) { book.stop(id); toast("No More Texts"); paintCustomer(id); }
});
$("#customerDetail").addEventListener("input", (e) => { if (e.target.id === "custNote") book.setNote(parseHash().id, e.target.value); });
$("#customerDetail").addEventListener("change", (e) => { if (e.target.id === "custNote") toast("Saved"); });

/* ---- new or edit customer: Name, Business Name, Phone, Email. English only. ---- */
let editing = null;
function openEdit(id) {
  const c = id ? book.get(id) : null; editing = id;
  $("#editTitle").textContent = c ? "Edit Customer" : "New Customer";
  $("#editForm").innerHTML = `
    <label class="o-label" for="eFirst">First Name</label><input class="o-input" id="eFirst" value="${esc(c?.first || "")}" autocapitalize="words" autocomplete="off">
    <label class="o-label" for="eLast">Last Name</label><input class="o-input" id="eLast" value="${esc(c?.last || "")}" autocapitalize="words" autocomplete="off">
    <label class="o-label" for="eBiz">Business Name <em>(If Any)</em></label><input class="o-input" id="eBiz" value="${esc(c?.business || "")}" autocapitalize="words" autocomplete="off">
    <label class="o-label" for="ePhone">Phone</label><input class="o-input" id="ePhone" type="tel" inputmode="tel" value="${esc(c?.phone ? formatPhone(c.phone) : "")}" placeholder="(713) 555-0100" autocomplete="off">
    <label class="o-label" for="eEmail">Email (Optional)</label><input class="o-input" id="eEmail" type="text" inputmode="email" value="${esc(c?.email || "")}" autocapitalize="off" autocomplete="off">
    <p class="o-error" id="editError" role="alert" hidden></p>
    <div class="o-actions"><button class="o-btn o-btn-secondary" type="button" data-close>Cancel</button><button class="o-btn o-btn-primary" type="submit" id="editSave">Save</button></div>`;
  openSheet("editSheet"); setTimeout(() => { const a = document.activeElement; if (!a || !a.matches("input")) $("#eFirst").focus(); }, 40);
}
$("#editForm").addEventListener("input", (e) => { if (e.target.id === "ePhone") e.target.value = typePhone(e.target.value); });
$("#editForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const first = $("#eFirst").value.trim(), last = $("#eLast").value.trim(), phone = $("#ePhone").value, err = $("#editError");
  if (!first) { err.textContent = "Type a First Name"; err.hidden = false; return; }
  if (phone && !normalizePhone(phone)) { err.textContent = "Phone Needs 10 Digits"; err.hidden = false; return; }
  const email = $("#eEmail").value.trim();
  if (email && email !== book.get(editing)?.email && !emailOk(email)) { err.textContent = "Check Their Email"; err.hidden = false; return; }
  const c = book.save({ id: editing || undefined, first, last, business: $("#eBiz").value.trim(), phone: normalizePhone(phone), email });
  closeSheets(); sale.done("Customer Saved", [10, 40, 10]);
  if (location.hash === `#/customer/${encodeURIComponent(c.id)}`) paintCustomer(c.id); else location.hash = `#/customer/${encodeURIComponent(c.id)}`;
});

/* ---------------- Receipts ---------------- */
function paintReceipts() {
  const list = history();
  $("#receiptList").innerHTML = list.length ? list.map((r) => `<li><button class="o-row" type="button" data-no="${esc(r.no)}"><span class="o-row-main"><b>Receipt ${esc(r.no)}</b><small>${esc(r.customer || "Customer")} · ${esc(shortDay(r.at))}</small></span><span class="o-row-side"><b class="num">${money(r.total)}</b></span></button></li>`).join("")
    : `<li class="o-empty">No Receipts Yet</li>`;
  $("#startNo").value = nextNo();
}
$("#receiptList").addEventListener("click", (e) => { const b = e.target.closest("[data-no]"); if (b) { const r = receiptByNo(b.dataset.no); if (r) showRecord(r); } });
$("#saveNo").addEventListener("click", () => { setNextNo($("#startNo").value); $("#startNo").value = nextNo(); toast("Saved"); });

let shown = null;
function showRecord(r) {
  shown = r;
  $("#receiptTitle").textContent = `${r.ticket ? "Ticket" : "Receipt"} ${r.no}`;
  $("#receiptActions").innerHTML = `<button class="o-btn o-btn-primary" type="button" data-r="print">Print</button><button class="o-btn o-btn-secondary" type="button" data-r="email">Email</button><button class="o-btn o-btn-secondary" type="button" data-r="pdf">Save PDF</button>${canOfferThanks(r) ? `<button class="o-btn o-btn-secondary" type="button" data-r="thanks">Text Thank You</button>` : ""}`;
  $("#receiptView").innerHTML = receiptHTML(r, "letter");
  openSheet("receiptSheet");
}
$("#receiptActions").addEventListener("click", (e) => {
  const a = e.target.closest("[data-r]")?.dataset.r; if (!a || !shown) return;
  if (a === "print") printRecord(shown);
  if (a === "pdf") savePdf(shown);
  if (a === "email") emailRecord(shown);
  if (a === "thanks") openThanks(shown);
});

/* ---------------- Menu ---------------- */
$("#menuBtn").addEventListener("click", () => { paintMenu(); openSheet("menuSheet"); });
function paintMenu() {
  const o = opts();
  $("#paperText").textContent = o.paper === "thermal" ? "Paper: Receipt Roll" : "Paper: Regular";
  $("#thanksText").textContent = o.thanks ? "Thank-You Texts: On" : "Thank-You Texts: Off";
  $("#thanksBtn").setAttribute("aria-pressed", String(!!o.thanks));
}
$("#paperBtn").addEventListener("click", () => { setOpt("paper", opts().paper === "thermal" ? "letter" : "thermal"); paintMenu(); });
$("#thanksBtn").addEventListener("click", () => { setOpt("thanks", !opts().thanks); paintMenu(); toast(opts().thanks ? "Thank-You Texts On" : "Thank-You Texts Off"); });
$("#menuSheet").addEventListener("click", (e) => { if (e.target.closest("a")) closeSheets(); });

// Today's prices: live unless he types his own, per metal, in dollars per troy ounce.
$("#menuPrices").addEventListener("click", () => {
  $("#priceFields").innerHTML = METALS.map((m) => { const live = liveInfo(m.id)?.price;
    return `<label class="o-label" for="price-${m.id}">${m.label} <em>${live ? `Live ${perOz(live)}` : "No Live Price"}</em></label>
      <input class="o-input" id="price-${m.id}" data-metal="${m.id}" inputmode="decimal" placeholder="${live ? live.toFixed(2) : "Dollars Per Ounce"}" value="${isManual(m.id) ? spotFor(m.id).toFixed(2) : ""}" autocomplete="off">`; }).join("");
  openSheet("priceSheet");
});
$("#savePrices").addEventListener("click", () => { $$("#priceFields [data-metal]").forEach((i) => setManual(i.dataset.metal, parseFloat(i.value.replace(/[^\d.]/g, "")) || 0)); closeSheets(); toast("Prices Saved"); });
$("#useLive").addEventListener("click", () => { METALS.forEach((m) => setManual(m.id, 0)); closeSheets(); toast("Using Live Prices"); });

/* ---------------- sheets ---------------- */
document.addEventListener("click", (e) => { const s = e.target.closest(".o-sheet"); if (!s) return; if (e.target === s || e.target.closest("[data-close]")) s.hidden = true; });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheets(); });
addEventListener("hashchange", () => closeSheets());

/* ---------------- go ---------------- */
(async () => { const s = await checkSession(); if (s === "ok") start(); else showLock(s); })();
window.__owner = { book, tickets, route, openEdit, showRecord, paintPrices };

// On iPad the keyboard shrinks the visual viewport but leaves fixed buttons below it.
const viewport = window.visualViewport;
function fitKeyboard() {
  const field = document.activeElement;
  const editingField = field?.matches("input, textarea");
  const inset = viewport && viewport.scale === 1 && editingField
    ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop) : 0;
  document.documentElement.style.setProperty("--keyboard", inset + "px");
  document.documentElement.toggleAttribute("data-keyboard", editingField && (inset > 0 || innerHeight <= 600));
  if (!editingField || (!inset && innerHeight > 600)) return;
  const rect = field.getBoundingClientRect();
  const top = viewport?.offsetTop || 0;
  const bottom = top + (viewport?.height || innerHeight);
  if (rect.bottom > bottom - 110 || rect.top < top + 85) {
    field.scrollIntoView({ block: "center", behavior: "instant" });
  }
}
viewport?.addEventListener("resize", fitKeyboard);
document.addEventListener("focusin", fitKeyboard);
document.addEventListener("focusout", () => requestAnimationFrame(fitKeyboard));
