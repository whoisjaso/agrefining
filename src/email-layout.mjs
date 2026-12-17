import { escapeHtml as esc } from "./review-form.mjs";

export const PHONE_DISPLAY = "(281) 898-2719";
export const PHONE_HREF = "+12818982719";
const ADDRESS = "9125 Airport Blvd., Suite B-1, Houston, TX 77061";
const HEADER = "https://www.agrefining.com/assets/v2/email-header-1200x400.jpg";
const phoneLink = `<a href="tel:${PHONE_HREF}" style="color:inherit;white-space:nowrap">${PHONE_DISPLAY}</a>`;
const quiet = "color:#526478;font-size:14px;line-height:21px";
const title = "font-family:Georgia,'Times New Roman',serif;font-size:32px;line-height:36px;text-wrap:balance;color:#102a43";
const table = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';

// Fixed table layout keeps long answers and referral URLs inside the mobile card.
function row(html, style = "") {
  return `<tr><td style="overflow-wrap:anywhere;word-break:break-word;${style}">${html}</td></tr>`;
}

function details(rows, small = false) {
  return rows.map(([label, value]) => row(
    `<span style="${quiet};font-weight:bold">${esc(label)}</span><br>${esc(value)}`,
    `padding:9px 0;border-top:1px solid #e3dfd6;${small ? quiet : ""}`
  )).join("");
}

export function emailShell({ lang = "en", preheader = "", heading, contact, lines = [], button,
  rows = [], note, secondary = [], receiptNo, amount }) {
  const content = [
    contact && row(esc(heading), `${quiet};font-weight:bold;padding-bottom:6px`),
    row(esc(contact ? contact.name : heading), title),
    receiptNo && row(esc(receiptNo), `${quiet};padding:4px 0 10px`),
    contact && row(`<a href="${esc(button.href)}" style="font-size:22px;line-height:32px;color:#102a43;text-decoration:underline">${esc(button.plain)}</a>`, "padding-top:6px"),
    contact && row(`<span style="${quiet}">Bringing</span><br><strong>${esc(contact.bringing)}</strong>`, "padding-top:14px"),
    ...lines.map(line => row(esc(line), "padding-top:10px")),
    button && row(`<table ${table} style="table-layout:fixed"><tr><td align="center" bgcolor="#102a43" style="border-radius:28px"><a href="${esc(button.href)}" style="display:block;padding:15px 12px;font-size:18px;line-height:24px;font-weight:bold;color:#faf8f2;text-decoration:none">${esc(button.label)}</a></td></tr></table>`, "padding:22px 0 18px"),
    amount && row(`<span style="${quiet}">Amount Paid</span><br><strong style="font-size:34px;line-height:44px;color:#102a43">${esc(amount)}</strong>`, "padding-top:22px"),
    details(rows),
    note && row(esc(note), `${quiet};padding-top:14px`),
    secondary.length > 0 && row("How They Found Us", `${quiet};font-weight:bold;padding:22px 0 8px`),
    details(secondary, true),
    receiptNo && row(`Dennis Stevens<br>${phoneLink}`, "padding-top:26px")
  ].filter(Boolean).join("");
  return `<!DOCTYPE html>
<html lang="${lang}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(heading)}</title></head>
<body style="margin:0;padding:0;background:#f1ede4">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</span>
<table ${table} bgcolor="#f1ede4"><tr><td align="center" style="padding:16px 12px;font-family:Arial,Helvetica,sans-serif">
  <table ${table} bgcolor="#faf8f2" style="max-width:520px;table-layout:fixed;border-radius:16px">
    <tr><td bgcolor="#102a43" style="border-radius:16px 16px 0 0;color:#faf8f2"><img src="${HEADER}" width="520" height="173" alt="AG Refining" style="display:block;width:100%;height:auto;border:0;border-radius:16px 16px 0 0;color:#faf8f2"></td></tr>
    <tr><td style="padding:26px 7% 22px">
      <table ${table} style="table-layout:fixed;font-family:Arial,Helvetica,sans-serif;font-size:17px;line-height:25px;color:#20354c">${content}</table>
    </td></tr>
  </table>
  ${receiptNo ? "" : `<table ${table} style="max-width:520px"><tr><td align="center" style="${quiet};padding:16px 8px 4px">${ADDRESS} ${phoneLink}</td></tr></table>`}
</td></tr></table>
</body></html>`;
}

export function emailPlain({ heading, contact, lines = [], button, rows = [], note, secondary = [] }) {
  const answers = items => items.map(([key, value]) => `${key}: ${value}`).join("\n");
  return [
    heading,
    contact && `Name: ${contact.name}\n${button.href.startsWith("tel:") ? "Phone" : "Email"}: ${button.plain}\nBringing: ${contact.bringing}`,
    ...lines,
    button.label,
    answers(rows),
    note,
    secondary.length && `How They Found Us\n${answers(secondary)}`,
    `AG Refining\n${ADDRESS}\n${PHONE_DISPLAY}`
  ].filter(Boolean).join("\n\n");
}
