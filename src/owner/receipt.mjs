// AG Refining owner dashboard: the receipt and the assay intake ticket as HTML, for the screen and for printing.
// The PDF (pdf.mjs) draws the same layout. Never printed: market value, percentage or margin.
import { BIZ } from "./biz.mjs";
import { formatPhone } from "./book.mjs";
import { money, METALS } from "./metals.mjs";

const TZ = "America/Chicago";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const fDate = (d) => new Date(d).toLocaleDateString("en-US", { timeZone: TZ, month: "long", day: "numeric", year: "numeric" });
export const fTime = (d) => new Date(d).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit", timeZoneName: "short" });
export const fShortDate = (d) => new Date(d).toLocaleDateString("en-US", { timeZone: TZ, month: "2-digit", day: "2-digit", year: "numeric" });

// The market prices printed on the receipt: the metals in this sale, in dollars per troy ounce.
export function priceLine(r) {
  if (r.prices && Object.keys(r.prices).length) {
    const parts = METALS.filter((m) => r.prices[m.id] > 0).map((m) => `${m.label} ${money(r.prices[m.id])}/oz`);
    return parts.length ? `Market prices at time of purchase: ${parts.join(", ")}, ${fTime(r.pricesAt || r.at)}.` : "";
  }
  if (r.spot?.price) return `Silver market price at time of purchase: ${money(r.spot.price)}/oz, ${fTime(r.spot.at)}.`;   // receipts from before
  return "";
}

// Who sold: name, business, phone, email, as they are known.
export function sellerRows(r) {
  return [["Seller", r.customer || "Customer"], r.business ? ["Business", r.business] : null, r.phone ? ["Phone", formatPhone(r.phone)] : null, r.email ? ["Email", r.email] : null].filter(Boolean);
}

// A finger signature, kept as strokes so it prints sharp on paper, in the PDF and on screen.
export function signatureSVG(sig) {
  if (!sig || !sig.strokes?.length) return "";
  const lines = sig.strokes.filter((s) => s.length >= 4).map((s) => `<polyline points="${s.map((v) => Math.round(v * 10) / 10).join(" ")}"/>`).join("");
  return `<svg class="rc-sigmark" viewBox="0 0 ${sig.w} ${sig.h}" preserveAspectRatio="xMidYMax meet" aria-label="Customer signature">
    <g fill="none" stroke="#102a43" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${lines}</g></svg>`;
}

export function receiptHTML(r, kind = "letter") {
  const ticket = !!r.ticket;
  const rows = r.lines.map((l) => `<tr><td>${esc(l.title)}</td><td class="sm">${esc(l.purity)}</td><td class="sm">${esc(l.weight)}</td>${ticket ? "" : `<td class="num">${money(l.amount)}</td>`}</tr>`).join("")
    || `<tr><td colspan="${ticket ? 3 : 4}">No items.</td></tr>`;
  const meta = [...sellerRows(r), ["Date", fDate(r.at)], ["Time", fTime(r.at)], ticket ? ["Status", "Waiting On Lab Assay"] : ["Paid By", r.paidBy || "Not Noted"]];
  const prices = ticket ? "" : priceLine(r);
  return `<article class="rc ${kind === "thermal" ? "thermal" : ""}">
    <div class="rc-top">
      <div><div class="rc-brand"><img src="/assets/ag-mark-path.svg" alt=""><b>AG Refining</b></div>
        <div class="rc-addr">${BIZ.street}<br>${BIZ.city}<br>${BIZ.phone} · ${BIZ.site}</div></div>
      <div class="rc-no"><span class="lbl">${ticket ? "Ticket No." : "Receipt No."}</span><strong class="num">${esc(r.no)}</strong></div>
    </div>
    <h3 class="rc-title">${ticket ? "Assay Intake Ticket" : "Purchase Receipt"}</h3>
    <dl class="rc-meta">${meta.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
    <table><thead><tr><th>Item</th><th>Purity</th><th>Weight</th>${ticket ? "" : "<th>Amount</th>"}</tr></thead><tbody>${rows}</tbody></table>
    ${ticket ? `<p class="rc-note">Not paid yet. AG Refining will call with the assay result and the payout before any payment is made.</p>`
      : `<div class="rc-total"><span class="lbl">Total Paid</span><strong class="num">${money(r.total)}</strong></div>
    <p class="rc-paid">Paid In Full</p>`}
    ${prices ? `<p class="rc-spot">${esc(prices)}</p>` : ""}
    <div class="rc-sign">
      <div class="rc-sigline">${signatureSVG(r.signature)}<span>Customer Signature</span></div>
      <div class="rc-dateline"><b>${esc(fShortDate(r.signedAt || r.at))}</b><span>Date</span></div>
    </div>
    <p class="rc-thanks">Thank You For Choosing AG Refining.</p>
    <div class="rc-foot"><span>AG Refining · Houston, Texas</span><span>${BIZ.site} · ${BIZ.phone}</span></div>
  </article>`;
}
