/* AG Refining owner dashboard: sign-in, home, receipts, My Customers and the thank-you flow.
   New Sale is the calculator in calc.mjs, loaded only after the server accepts the owner code. */
import { createBook, normalizePhone, formatPhone, splitName, fullName, initials, thankYouMessage, smsHref, mailtoHref, canThank,
  orderFromReceipt, totalCents, lastOrder } from "./book.mjs";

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
const touch = matchMedia("(hover: none) and (pointer: coarse)").matches;
const isPhone = () => matchMedia("(max-width: 700px)").matches && touch;

const book = createBook();
let ag = null;               // the calculator, once loaded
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
  if (state === "unconfigured") { err.textContent = "The owner code has not been set up on the website yet."; err.hidden = false; }
  if (state === "offline") { err.textContent = "Could not reach the website. Check the internet connection and try again."; err.hidden = false; }
  setTimeout(() => $("#lockCode").focus(), 50);
}
$("#lockForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = $("#lockCode").value.trim(), err = $("#lockError"), btn = $("#lockBtn");
  if (!code) return;
  btn.disabled = true; btn.textContent = "Checking"; err.hidden = true;
  let r = null;
  try { r = await fetch("/api/owner", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "login", code }) }); } catch {}
  btn.disabled = false; btn.textContent = "Open My Dashboard";
  if (r && r.ok) { $("#lockCode").value = ""; return start(); }
  err.textContent = !r ? "Could not reach the website. Try again." : r.status === 429 ? "Too many tries. Wait 15 minutes, then try again."
    : r.status === 503 ? "The owner code has not been set up on the website yet." : "That code did not match. Try again.";
  err.hidden = false; $("#lockCode").select();
});
$("#signOut").addEventListener("click", async () => {
  try { await fetch("/api/owner", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "logout" }) }); } catch {}
  location.hash = "#/"; location.reload();
});

async function start() {
  if (!ag) { await import("./calc.mjs"); ag = window.__ag; }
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
  if (!["home", "sale", "receipts", "customers", "customer"].includes(name)) name = "home";
  // While the customer is looking at the screen, stay on the sale.
  if (ag.state.view === "customer" && name !== "sale") {
    ag.toast("Switch back to Owner View first.");
    if (location.hash !== "#/sale") history.replaceState(null, "", "#/sale");
    name = "sale";
  }
  const changed = document.body.dataset.screen !== name || name === "customer";
  document.body.dataset.screen = name;
  closeFlow(false);
  if (name === "home") renderHome();
  if (name === "receipts") ag.openHistory();
  if (name === "customers") renderList();
  if (name === "customer") renderDetail(id);
  if (name === "sale") renderSaveBox();
  if (changed) window.scrollTo(0, 0);
  const h1 = $(`[data-screen-panel="${name}"] h1`); if (changed && h1 && !touch) { h1.setAttribute("tabindex", "-1"); h1.focus({ preventScroll: true }); }
}
addEventListener("hashchange", route);

/* ---------------- home ---------------- */
function greeting() {
  const h = +new Date().toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", hour12: false }) % 24;
  return h < 12 ? "Good Morning, Dennis" : h < 17 ? "Good Afternoon, Dennis" : "Good Evening, Dennis";
}
function renderHome() {
  $("#homeTitle").textContent = greeting();
  $("#homeDate").textContent = new Date().toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
  const people = book.all().length, receipts = ag.history();
  const today = receipts.filter((r) => dayKey(r.at) === dayKey(new Date()));
  $("#tileCustomers").textContent = people ? `${people} ${people === 1 ? "customer" : "customers"} saved.` : "Everyone you have bought from.";
  $("#tileReceipts").textContent = today.length
    ? `${today.length} paid today, ${money(Math.round(today.reduce((a, r) => a + r.total, 0) * 100))} in all.`
    : receipts.length ? `${receipts.length} saved. None yet today.` : "Every paid receipt, ready to reprint.";
  paintHomePrice();
}
function paintHomePrice() {
  if (!ag) return;
  const m = ag.market, sp = ag.spotNow();
  $("#homePriceVal").textContent = sp ? sp.toLocaleString("en-US", { style: "currency", currency: "USD" }) : "Unavailable";
  const at = m.manual?.at || m.silver?.fetchedAt;
  const t = at ? new Date(at).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }) : "";
  $("#homePriceTime").textContent = { live: `Live, updated ${t}. Checks every 10 minutes.`, closed: `Markets closed. Last price at ${t}.`,
    stale: `Last known price, ${t}. Tap to check again.`, off: "No price yet. Tap to enter one by hand.", manual: "Entered by hand.", loading: "Checking the market" }[m.status] || "";
  $("#homePrice").dataset.state = m.status;
}
document.addEventListener("ag:market", paintHomePrice);
$("#homePrice").addEventListener("click", () => $("#marketBtn").click());
// New Sale from home always starts a fresh customer once the last one is paid.
$(".o-tile-main").addEventListener("click", () => { if (ag?.state.paid) ag.newCustomer(); });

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
  if (c) $("#savedLine").innerHTML = `Saved to <a href="#/customer/${encodeURIComponent(c.id)}">${esc(fullName(c))}</a>.`;
}
document.addEventListener("ag:paid", () => setTimeout(renderSaveBox, 0));
$("#saveCustomer").addEventListener("click", () => { const r = paidRecord(); if (r) openFlow({ receipt: r }); });
$("#nextCustomer").addEventListener("click", () => { $("#saveCustomer").hidden = false; $("#savedLine").hidden = true; });

/* ---------------- receipts ---------------- */
$("#historyBody").addEventListener("click", (e) => {
  const save = e.target.closest("[data-save-receipt]"), open = e.target.closest("[data-customer]");
  if (save) { const r = ag.history()[+save.dataset.saveReceipt]; if (r) openFlow({ receipt: r }); }
  if (open) location.hash = `#/customer/${encodeURIComponent(open.dataset.customer)}`;
});

/* ---------------- My Customers ---------------- */
function itemsLine(o) { return o ? o.items.map((i) => i.label).join(", ") : "No sales yet"; }
function mono(c, big = false) {
  return c.photo_url ? `<img class="o-mono${big ? " big" : ""}" src="${esc(c.photo_url)}" alt="">` : `<span class="o-mono${big ? " big" : ""}" aria-hidden="true">${esc(initials(c))}</span>`;
}
function renderList() {
  const all = book.all(), rows = book.search(query);
  $("#searchWrap").hidden = !all.length;
  $("#customersLede").hidden = !all.length;
  $("#listFoot").hidden = !all.length;
  const list = $("#customerList");
  if (!all.length) {
    list.innerHTML = `<li class="o-empty"><span class="o-mono big" aria-hidden="true">Ag</span><h2>No Customers Yet</h2>
      <p>After a sale, tap Save To My Customers. They will show up here with their last sale and what they have sold in all.</p>
      <a class="button button-primary big" href="#/sale">Start A New Sale</a>
      <p><button class="o-link" type="button" data-add>Add A Customer</button></p></li>`;
    return;
  }
  if (!rows.length) { list.innerHTML = `<li class="o-empty"><h2>No One Matches</h2><p>Try a different name or phone number.</p></li>`; return; }
  list.innerHTML = rows.map((c) => { const o = lastOrder(c);
    return `<li><a class="o-row" href="#/customer/${encodeURIComponent(c.id)}">
      ${mono(c)}
      <span class="o-name">${esc(fullName(c))}</span>
      <span class="o-phone">${esc(formatPhone(c.phone))}</span>
      <span class="o-meta"><span class="o-last"><b>${esc(itemsLine(o))}</b>${o ? ago(o.sold_at) : ""}</span><span class="num o-total">${money(totalCents(c))}</span></span>
    </a></li>`; }).join("");
}
$("#search").addEventListener("input", (e) => { query = e.target.value; renderList(); });
$("#customerList").addEventListener("click", (e) => { if (e.target.closest("[data-add]")) openFlow({}); });
$("#addCustomer").addEventListener("click", () => openFlow({}));
$("#exportCsv").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([book.exportCsv()], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `AG-Refining-Customers-${dayKey(new Date())}.csv` });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
});

let moreOpen = false;
function renderDetail(id) {
  const c = book.get(id), host = $("#customerDetail");
  if (!c) { host.innerHTML = `<div class="o-empty"><h2>Customer Not Found</h2><p>They may have been saved on another device.</p></div>`; return; }
  const lastThanks = c.thanks.length ? c.thanks[c.thanks.length - 1] : null;
  const orders = [...c.orders].sort((a, b) => new Date(b.sold_at) - new Date(a.sold_at));
  host.innerHTML = `<div class="o-detail">
    ${mono(c, true)}
    <h1 class="o-d-name">${esc(fullName(c))}</h1>
    ${c.phone ? `<a class="o-d-tel" href="tel:+1${esc(c.phone)}">${esc(formatPhone(c.phone))}</a>` : ""}
    ${lastThanks ? `<p class="o-quiet">Thank you sent ${esc(ago(lastThanks.at).toLowerCase())}</p>` : ""}
    ${c.opted_out_at ? `<p class="o-quiet">They asked not to get messages.</p>`
      : canThank(c) ? `<button class="button button-primary big o-d-main" type="button" data-thank>Send Thank You</button>`
      : `<p class="o-quiet o-gap">They have not said it is OK to send a thank you.</p><button class="button button-secondary big o-d-main" type="button" data-ask>Ask To Send A Thank You</button>`}
    <section class="o-sales" aria-label="Sales">
      <h2>Sales</h2>
      ${orders.length ? orders.map((o) => `<div class="o-sale"><div><b>${when(o.sold_at)}</b><span>${esc(itemsLine(o))} · No. ${esc(o.receipt_no)}</span></div><span class="num">${money(o.total_cents)}</span></div>`).join("")
        : `<p class="o-quiet">No sales saved yet.</p>`}
      ${orders.length ? `<div class="o-sale o-sale-total"><div><b>Sold In All</b></div><span class="num">${money(totalCents(c))}</span></div>` : ""}
    </section>
    <div class="o-more-links"><button class="o-link" type="button" data-edit>Edit</button><button class="o-link" type="button" data-more>${moreOpen ? "Less" : "More"}</button></div>
    ${moreOpen ? `<div class="o-more">
      <p><b>Email</b><br>${c.email ? esc(c.email) : "None on file"}</p>
      <p><b>OK To Contact</b><br>Text ${c.ok_text ? "yes" : "no"} · Email ${c.ok_email ? "yes" : "no"}${c.consent_at ? `, said yes ${esc(when(c.consent_at))}` : ""}</p>
      <p><b>Language</b><br>${c.lang === "es" ? "Spanish" : "English"}</p>
      ${c.opted_out_at ? "" : `<p><button class="o-link" type="button" data-stop>They Replied STOP</button></p>`}
    </div>` : ""}
  </div>`;
}
$("#customerDetail").addEventListener("click", (e) => {
  const id = parseHash().id, c = book.get(id); if (!c) return;
  if (e.target.closest("[data-thank]")) openFlow({ customerId: id, step: 3 });
  if (e.target.closest("[data-ask]")) openFlow({ customerId: id, step: 2 });
  if (e.target.closest("[data-edit]")) openFlow({ customerId: id, edit: true });
  if (e.target.closest("[data-more]")) { moreOpen = !moreOpen; renderDetail(id); }
  if (e.target.closest("[data-stop]")) { book.stop(id); ag.toast("Saved. No more messages to them."); renderDetail(id); }
});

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
  return `<div class="o-sheet-top"><div class="o-sheet-row"><span class="o-eyebrow">${label}</span><button class="o-link" type="button" data-close-flow>Close</button></div>
    ${progress ? `<div class="o-progress" aria-hidden="true">${[1, 2, 3].map((n) => `<span class="${n <= progress ? "on" : ""}"></span>`).join("")}</div>` : ""}</div>`;
}
function renderFlow() {
  const f = flow, c = f.c, sheet = $("#flowSheet");
  const r = f.receipt, digits = normalizePhone(c.phone);
  const saleLine = r ? `<p class="o-sale-line">Receipt No. ${esc(r.no)} · ${esc(r.lines.map((l) => l.title).join(", "))} · ${money(Math.round(r.total * 100))}</p>` : "";
  const lang = c.lang === "es" ? "es" : "en";
  const langSeg = `<div class="seg big-seg o-lang" role="group" aria-label="Language"><button type="button" data-lang="en" aria-pressed="${lang === "en"}">English</button><button type="button" data-lang="es" aria-pressed="${lang === "es"}">Español</button></div>`;
  let head = "", body = "", foot = "";
  if (f.edit) {
    head = flowHead("Edit", 0);
    body = `<h2 id="flowTitle">Edit Customer</h2><p class="o-hint">Change their name or how you reach them.</p>
      <div class="o-two"><label class="o-field"><span>First Name</span><input data-f="first" value="${esc(c.first)}" autocomplete="off" autocapitalize="words"></label>
      <label class="o-field"><span>Last Name</span><input data-f="last" value="${esc(c.last)}" autocomplete="off" autocapitalize="words"></label></div>
      <label class="o-field"><span>Phone</span><input data-f="phone" inputmode="tel" value="${esc(c.phone)}" autocomplete="off"></label>
      <label class="o-field"><span>Email <em>(Optional)</em></span><input data-f="email" type="email" value="${esc(c.email)}" autocomplete="off"></label>`;
    foot = `<button class="button button-secondary big" type="button" data-close-flow>Cancel</button><button class="button button-primary big" type="button" data-save-edit ${digits || !c.phone ? "" : "disabled"}>Save</button>`;
  } else if (f.step === 1) {
    const match = !f.existing && digits && book.byPhone(digits);
    head = flowHead(r ? "Save Customer" : "Add A Customer", 1);
    body = `<h2 id="flowTitle">Who Is Selling?</h2>${saleLine}<p class="o-hint">Start with their phone. If they have been here before, the rest fills in.</p>
      <label class="o-field"><span>Phone</span><input data-f="phone" inputmode="tel" value="${esc(c.phone)}" placeholder="(713) 555-0100" autocomplete="off"></label>
      ${match ? `<div class="o-returning"><b>Welcome back, ${esc(fullName(match))}.</b><br>We filled in their name from the last visit.</div>` : ""}
      <div class="o-two"><label class="o-field"><span>First Name</span><input data-f="first" value="${esc(c.first)}" autocomplete="off" autocapitalize="words"></label>
      <label class="o-field"><span>Last Name</span><input data-f="last" value="${esc(c.last)}" autocomplete="off" autocapitalize="words"></label></div>
      <label class="o-field"><span>Email <em>(Optional)</em></span><input data-f="email" type="email" value="${esc(c.email)}" autocomplete="off"></label>`;
    foot = `<button class="button button-secondary big" type="button" data-close-flow>Cancel</button><button class="button button-primary big" type="button" data-next ${c.first && digits ? "" : "disabled"}>Next</button>`;
  } else if (f.step === 2) {
    head = flowHead(f.existing && !r ? "Thank You" : "Save Customer", f.existing && !r ? 0 : 2);
    body = `<h2 id="flowTitle">OK To Say Thank You?</h2>${saleLine}<p class="o-hint">Ask them out loud, then tick what they say yes to.</p>
      <p class="o-script">You can say: <b>"Mind if I send you a quick thank-you text with a link to leave us a review? Just the one text."</b></p>
      <label class="o-check"><input type="checkbox" data-c="ok_text" ${c.ok_text ? "checked" : ""}><span><b>Yes, Text Me</b><small>One thank-you text with a review link to ${digits ? esc(formatPhone(digits)) : "this number"}. Reply STOP to opt out. Message and data rates may apply.</small></span></label>
      <label class="o-check"><input type="checkbox" data-c="ok_email" ${c.ok_email ? "checked" : ""} ${c.email ? "" : "disabled"}><span><b>Yes, Email Me</b><small>${c.email ? `One thank-you email to ${esc(c.email)}.` : "No email on file. Go back to add one."}</small></span></label>
      <span class="o-field-label">Their Language</span>${langSeg}`;
    foot = `<button class="button button-secondary big" type="button" data-back>${f.existing && !r ? "Cancel" : "Back"}</button><button class="button button-primary big" type="button" data-next>${c.ok_text || (c.ok_email && c.email) ? "Next" : "Save Without Thank You"}</button>`;
  } else if (f.step === 3) {
    const cust = { ...c, phone: digits };
    const sms = c.ok_text && digits ? smsHref(cust, lang) : "", mail = c.ok_email && c.email ? mailtoHref(cust, lang) : "";
    head = flowHead("Thank You", f.existing && !r ? 0 : 3);
    body = `<h2 id="flowTitle">Send Thank You</h2><p class="o-hint">Here is exactly what ${esc(c.first || "they")} will get.</p>
      ${langSeg}
      ${sms ? `<div class="o-bubble-wrap"><span class="o-field-label">Text Message</span><div class="o-bubble">${esc(thankYouMessage(cust, lang))}</div></div>` : ""}
      <div class="o-stack">
        ${sms ? `<a class="button button-primary big wide" href="${esc(sms)}" data-send="sms-own-phone">Text Thank You From My Phone</a>` : ""}
        ${mail ? `<a class="button ${sms ? "button-secondary" : "button-primary"} big wide" href="${esc(mail)}" data-send="email-own-app">Email Thank You</a>` : ""}
      </div>
      ${sms && !isPhone() ? `<p class="o-sale-line o-center">On a tablet or computer, this opens a text you can send from your phone.</p>` : ""}
      <p class="o-center"><button class="o-link" type="button" data-skip>Not Now</button></p>`;
  } else {
    const saved = book.get(f.id);
    head = flowHead("Done", 0);
    body = `<div class="o-done"><div class="done-mark" aria-hidden="true"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg></div>
      <h2 id="flowTitle">${f.sent ? `Thank You Sent To ${esc(fullName(saved || c))}` : `${esc(fullName(saved || c))} Is Saved`}</h2>
      <p class="o-hint">${f.sent ? "You can come back to their page any time." : "You can send a thank you later from their page."}</p></div>`;
    foot = `<button class="button button-secondary big" type="button" data-close-flow>Done</button><button class="button button-primary big" type="button" data-open-customer>Open Their Page</button>`;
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
  if (t.closest("[data-save-edit]")) { const s = saveFromFlow(); closeFlow(false); ag.toast(`${fullName(s)} saved`); return route(); }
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
  if (key === "phone" && !f.existing && !f.edit) {
    const m = book.byPhone(e.target.value);
    if (m) { Object.assign(f.c, { first: m.first, last: m.last, email: m.email || f.c.email, lang: m.lang, ok_text: m.ok_text, ok_email: m.ok_email }); f.id = m.id; }
    const pos = e.target.selectionStart; renderFlow(); const inp = $("#flowSheet [data-f=phone]"); if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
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
