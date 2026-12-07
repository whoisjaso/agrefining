// Leads: requests that came in from the website, newest first. Each one is kept on the server
// (/api/leads?view=owner, behind the owner code), so no request is lost while email is off.
// Big plain text, one tap to call, one tap to email.
import { formatPhone, normalizePhone } from "./book.mjs";
import { toast } from "./actions.mjs";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const TZ = "America/Chicago";
const SEEN = "agowner:leads-seen";
const URL_ = "/api/leads?view=owner";
let showSpam = false;   // the Possible Spam view, opened from the quiet link under the list

let mark = "";      // what he had seen when he opened the screen, so "New" stays put while he reads
let state = { loaded: false, ok: false, storage: false, delivery: false, leads: [], unsent: 0, spam: 0, spamView: false };

const seenAt = () => { try { return localStorage.getItem(SEEN) || ""; } catch { return ""; } };
const markSeen = () => { try { if (!state.spamView && state.leads[0]) localStorage.setItem(SEEN, state.leads[0].at); } catch {} };
let fresh = 0, total = 0;   // counts from the main list only; possible spam never counts
export const newCount = () => fresh;

// "Today, 2:15 PM", "Yesterday, 9:02 AM", "Dec 3, 4:40 PM": the day in Houston.
export function when(iso, now = new Date()) {
  const d = new Date(iso);
  const day = (x) => x.toLocaleDateString("en-US", { timeZone: TZ });
  const time = d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  if (day(d) === day(now)) return `Today, ${time}`;
  if (day(d) === day(new Date(now.getTime() - 864e5))) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric" })}, ${time}`;
}

export async function loadLeads(method = "GET") {
  try {
    const r = await fetch(showSpam && method === "GET" ? `${URL_}&spam=1` : URL_, method === "POST"
      ? { method, credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "flush" }) }
      : { cache: "no-store", credentials: "same-origin" });
    const data = await r.json().catch(() => ({}));
    if (r.ok && data.ok) state = { loaded: true, ok: true, storage: Boolean(data.storage), delivery: Boolean(data.delivery), leads: Array.isArray(data.leads) ? data.leads : [], unsent: Number(data.unsent) || 0, spam: Number(data.spam) || 0, spamView: showSpam && method === "GET", flushed: data.flushed };
    else state = { ...state, loaded: true, ok: false };
  } catch { state = { ...state, loaded: true, ok: false }; }
  if (state.ok && !state.spamView) { total = state.leads.length; fresh = state.leads.filter((lead) => lead.at > seenAt()).length; }
  document.dispatchEvent(new CustomEvent("ag:leads"));
  return state;
}

// The Home card: how many are new since he last looked.
export function paintLeadsCard() {
  const sub = $("#homeLeadsSub"), card = $("#homeLeads"); if (!sub || !card) return;
  const all = total;
  card.dataset.fresh = fresh ? "yes" : "no";
  sub.textContent = fresh ? `${fresh} New` : all ? `${all} ${all === 1 ? "Request" : "Requests"}` : "Requests from the website";
}

function row(lead) {
  const digits = normalizePhone(lead.phone);
  const fresh = lead.at > mark;
  const facts = [lead.bringing, lead.amount, lead.how].filter(Boolean).join(" · ");
  return `<li class="l-card${fresh ? " is-new" : ""}">
    <p class="l-when">${fresh ? `<b>New</b>` : ""}${esc(when(lead.at))}${lead.language === "es" ? " · Spanish" : ""}${lead.unfinished ? `<span class="l-tag">Unfinished</span>` : ""}</p>
    <h2 class="l-name">${esc(lead.name || "No Name")}</h2>
    ${lead.business ? `<p class="l-biz">${esc(lead.business)}</p>` : ""}
    ${facts ? `<p class="l-facts">${esc(facts)}</p>` : ""}
    ${lead.note ? `<p class="l-note">${esc(lead.note)}</p>` : ""}
    <div class="l-actions">
      ${lead.phone ? `<a class="o-btn o-btn-primary l-call" href="tel:${digits ? `+1${digits}` : esc(lead.phone.replace(/[^\d+]/g, ""))}">Call ${esc(digits ? formatPhone(digits) : lead.phone)}</a>` : ""}
      ${lead.email ? `<a class="o-btn o-btn-secondary l-mail" href="mailto:${esc(lead.email)}">Email</a>` : ""}
    </div>
  </li>`;
}

export function paintLeads() {
  const list = $("#leadList"), bar = $("#leadBar");
  if (!state.loaded) { list.innerHTML = `<li class="o-empty">Checking</li>`; bar.hidden = true; return; }
  if (!state.ok) { list.innerHTML = `<li class="o-empty">No Connection. Try Again.</li>`; bar.hidden = true; return; }
  if (!state.storage) { list.innerHTML = `<li class="o-empty">Leads Are Not Set Up Yet</li>`; bar.hidden = true; return; }
  list.innerHTML = state.leads.length ? state.leads.map(row).join("") : `<li class="o-empty">${state.spamView ? "Nothing Here" : "No Requests Yet"}</li>`;
  $("#leadsTitle").textContent = state.spamView ? "Possible Spam" : "Leads";
  // Possible spam stays out of the way: one quiet link under the list, only when there is some.
  const link = $("#leadSpam");
  link.hidden = !(state.spamView || state.spam);
  link.textContent = state.spamView ? "Back to Leads" : `Possible Spam (${state.spam})`;
  // One button, only when there is something to send and email is on.
  bar.hidden = state.spamView || !(state.unsent && state.delivery);
  $("#leadFlush").textContent = `Email Me ${state.unsent} Saved ${state.unsent === 1 ? "Request" : "Requests"}`;
  markSeen(); if (!state.spamView) fresh = 0; paintLeadsCard();
}

export async function openLeads() { showSpam = false; mark = seenAt(); paintLeads(); await loadLeads(); if (document.body.dataset.screen === "leads") paintLeads(); }

export function leadsInit() {
  $("#leadFlush").addEventListener("click", async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    const s = await loadLeads("POST"); btn.disabled = false;
    toast(!s.ok ? "No Connection. Try Again." : s.flushed ? `${s.flushed} Sent` : "Nothing Sent. Try Later.");
    paintLeads();
  });
  $("#leadSpam").addEventListener("click", async () => { showSpam = !showSpam; await loadLeads(); paintLeads(); window.scrollTo(0, 0); });
  document.addEventListener("ag:leads", paintLeadsCard);
}
