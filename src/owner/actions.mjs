// AG Refining owner dashboard: what can be done with a receipt or an assay ticket.
// Print it, save it as a PDF, email the PDF (through /api/receipt, signed in as the owner), and,
// only when Thank-You Texts are turned on in Menu, text a thank-you from Dennis's own phone (an sms: link).
import { receiptHTML } from "./receipt.mjs";
import { buildReceiptPdf } from "./pdf.mjs";
import { opts, book } from "./data.mjs";
import { money } from "./metals.mjs";
import { emailOk, typePhone, normalizePhone, smsHref, thankState } from "./book.mjs";

const $ = (s) => document.querySelector(s);
export const toast = (msg) => { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600); };
export function openSheet(id) { document.querySelectorAll(".o-sheet").forEach((s) => { s.hidden = s.id !== id; }); $("#" + id).hidden = false; }
export const closeSheets = () => document.querySelectorAll(".o-sheet").forEach((s) => { s.hidden = true; });

const fileName = (r) => `${r.ticket ? "Ticket" : "Receipt"}-AG-${r.no}.pdf`;

export function printRecord(r) {
  const paper = opts().paper;
  $("#page-size").textContent = paper === "thermal" ? "@page{size:80mm auto;margin:0}" : "@page{size:letter;margin:0}";
  $("#printHost").innerHTML = receiptHTML(r, paper);
  // Wait for the mark to load so it prints, but never longer than a moment, and print even if it fails to load.
  const img = $("#printHost img"); let done = false; const go = () => { if (!done) { done = true; window.print(); } };
  if (img && !img.complete) { img.addEventListener("load", go, { once: true }); img.addEventListener("error", go, { once: true }); setTimeout(go, 1200); } else go();
}

export function savePdf(r) {
  const url = URL.createObjectURL(buildReceiptPdf(r, opts().paper));
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName(r) });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// Opens a PDF on screen, where it can be saved or printed. The home-screen app cannot open a second
// tab, and a browser may block one, so then the file is saved instead.
export function openPdf(blob, name) {
  const url = URL.createObjectURL(blob);
  const app = window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  const tab = app ? null : window.open(url, "_blank");
  if (!tab) { const a = Object.assign(document.createElement("a"), { href: url, download: name }); document.body.appendChild(a); a.click(); a.remove(); }
  setTimeout(() => URL.revokeObjectURL(url), 600000);
}

const toBase64 = (blob) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1] || ""); fr.onerror = no; fr.readAsDataURL(blob); });

let emailing = null;
export function emailRecord(r, onSent) {
  emailing = { r, onSent };
  $("#emailTitle").textContent = r.ticket ? "Email Ticket" : "Email Receipt";
  $("#emailTo").value = r.email || book.get(r.customerId)?.email || "";
  $("#emailError").hidden = true; $("#emailSend").disabled = false; $("#emailSend").textContent = "Send Email";
  openSheet("emailSheet");
  if (!r.email) setTimeout(() => $("#emailTo").focus(), 60);
}
$("#emailForm").addEventListener("submit", async (e) => {
  e.preventDefault(); if (!emailing) return;
  const { r, onSent } = emailing, to = $("#emailTo").value.trim(), err = $("#emailError"), btn = $("#emailSend");
  if (!emailOk(to)) { err.textContent = "Check Their Email"; err.hidden = false; return; }
  err.hidden = true; btn.disabled = true; btn.textContent = "Sending";
  let res = null, msg = "";
  try {
    const pdfBase64 = await toBase64(buildReceiptPdf(r, "letter"));
    res = await fetch("/api/receipt", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to, name: r.customer || "", receiptNo: `AG-${r.no}`, total: r.ticket ? "" : money(r.total), kind: r.ticket ? "ticket" : "receipt", pdfBase64 }) });
    if (!res.ok) { try { msg = (await res.json()).message || ""; } catch {} }
  } catch {}
  btn.disabled = false; btn.textContent = "Send Email";
  if (res && res.ok) {
    if (r.customerId && to && !book.get(r.customerId)?.email) book.save({ id: r.customerId, email: to });
    $("#emailSheet").hidden = true; toast("Email Sent"); emailing = null; onSent && onSent(to); return;
  }
  err.textContent = !res ? "No Connection. Try Again." : res.status === 503 ? "Email Is Not Set Up Yet. Use Print Or Save PDF." : msg || "Could Not Send. Try Again.";
  err.hidden = false;
});

/* ---- Thank-you text: off unless turned on in Menu. Never offered after STOP, never twice for one receipt. ---- */
let thanking = null;
export const thanksOn = () => !!opts().thanks;
export function canOfferThanks(r) {
  if (!thanksOn() || r.ticket) return false;
  const c = r.customerId ? book.get(r.customerId) : null;
  const st = thankState(c, r.no);
  return st === "ask" || st === "ready";
}
export function openThanks(r, onSent) {
  const c = r.customerId ? book.get(r.customerId) : null;
  thanking = { r, onSent, ok: !!(c && c.ok_text && !c.opted_out_at), phone: c?.phone ? typePhone(c.phone) : "" };
  $("#thankPhone").value = thanking.phone;
  paintThanks(); openSheet("thankSheet");
}
function paintThanks() {
  const t = thanking, c = t.r.customerId ? book.get(t.r.customerId) : null, digits = normalizePhone(t.phone);
  const href = digits && t.ok ? smsHref({ first: c?.first || "", phone: digits, lang: c?.lang || "en" }) : "";
  $("#thankBody").innerHTML = c?.opted_out_at ? `<p class="o-fine">They Asked for No Texts</p>` : `
    <label class="o-check"><input type="checkbox" id="thankOk" ${t.ok ? "checked" : ""}><span><b>Yes, Text</b><small>One thank-you text with a review link. Reply STOP to opt out. Msg &amp; data rates may apply.</small></span></label>
    ${href ? `<a class="o-btn o-btn-primary o-wide" id="thankSend" href="${href.replace(/"/g, "&quot;")}">Send Text</a>` : `<button class="o-btn o-btn-primary o-wide" type="button" id="thankSend" disabled>Send Text</button>`}`;
}
$("#thankPhone").addEventListener("input", (e) => { if (!thanking) return; e.target.value = thanking.phone = typePhone(e.target.value); paintThanks(); });
$("#thankBody").addEventListener("change", (e) => { if (thanking && e.target.id === "thankOk") { thanking.ok = e.target.checked; paintThanks(); } });
$("#thankBody").addEventListener("click", (e) => {
  if (!thanking || !e.target.closest("a#thankSend")) return;
  const { r, onSent } = thanking, digits = normalizePhone(thanking.phone);
  const saved = book.save({ id: r.customerId || undefined, phone: digits, ok_text: true });
  book.markThanked(saved.id, r.no, "sms-own-phone");
  setTimeout(() => { $("#thankSheet").hidden = true; thanking = null; toast("Thank You Sent"); onSent && onSent(); }, 300);
});
