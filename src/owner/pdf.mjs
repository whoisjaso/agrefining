/* Receipt PDF writer: draws the same layout as the on-screen receipt, with the site fonts embedded (Newsreader + Manrope). */
import { PDF_FONTS } from "./pdf-fonts.mjs";
import { BIZ } from "./biz.mjs";
import { money as formatMoney } from "./metals.mjs";
import { priceLine, sellerRows, fDate, fTime, itemTitle, signatureInk } from "./receipt.mjs";
const WINANSI = { 0x2013: 0x96, 0x2014: 0x97, 0x2019: 0x92, 0x2018: 0x91, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95 };
function pdfCodes(s) { const out = []; for (const ch of String(s)) { const u = ch.codePointAt(0); const c = WINANSI[u] ?? (u >= 32 && u <= 255 ? u : null); if (c != null) out.push(c); } return out; }
function pdfWidth(s, f, size, track = 0) { const w = PDF_FONTS[f].w; const codes = pdfCodes(s); return codes.reduce((a, c) => a + (w[c - 32] || 0), 0) * size / 1000 + track * Math.max(0, codes.length - 1); }
function pdfStr(s) { return "(" + pdfCodes(s).map(c => c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c) : c < 128 ? String.fromCharCode(c) : "\\" + c.toString(8).padStart(3, "0")).join("") + ")"; }
const hex = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(" ");
function wrapPdf(s, f, size, maxW) { const words = String(s).split(/\s+/).filter(Boolean), lines = []; let cur = "";
  for (const w of words) { const t = cur ? cur + " " + w : w; if (pdfWidth(t, f, size) <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur); return lines.length ? lines : [""]; }

export function buildReceiptPdf(r, kind = "letter") {
  const th = kind === "thermal";
  const W = th ? 226.77 : 612, M = th ? 12 : 64, R = W - M, CW = R - M;
  const NAVY = "#102a43", INK = "#20354c", MUTED = "#586b7e", BLUE = "#416b94", HAIR = "#c9d1d9", ROW = "#ece8de", GREEN = "#2f7a4f";
  const money = v => formatMoney(v);
  const contact = `${BIZ.phone} · ${BIZ.site} · ${BIZ.email}`;

  function layout(H) {
    const pages = [[]]; let ops = pages[0], y = th ? 16 : 58;
    const Y = v => (H - v).toFixed(2);
    const T = (s, x, yy, f, size, col, al = "l", track = 0) => { const w = pdfWidth(s, f, size, track); const px = al === "r" ? x - w : al === "c" ? x - w / 2 : x;
      ops.push(`BT /${f} ${size} Tf ${track} Tc ${hex(col)} rg ${px.toFixed(2)} ${Y(yy)} Td ${pdfStr(s)} Tj ET`); };
    const L = (x1, yy, x2, w, col, dash) => ops.push(`q ${w} w ${hex(col)} RG ${dash ? "[2 2] 0 d " : ""}${x1.toFixed(2)} ${Y(yy)} m ${x2.toFixed(2)} ${Y(yy)} l S Q`);
    const logo = (x, yy, s) => {
      // Match ag-mark-path.svg in its 72-unit coordinate system.
      ops.push(`q ${s / 72} 0 0 ${s / 72} ${x} ${Y(yy + s)} cm 1 1 70 70 re W n /Blue sh ${hex("#b8cfdd")} RG 2 w 1 1 70 70 re S Q`);
      T("47", x + s * .15, yy + s * .21, "SB", s * .11, "#f7f4eb");
      T("Ag", x + s / 2, yy + s * .64, "SR", s * .46, "#f7f4eb", "c");
    };
    const label = (s, x, yy, al = "l") => T(s.toUpperCase(), x, yy, "SB", th ? 5.6 : 6.3, BLUE, al, th ? 0.9 : 1.25);
    const check = (x, yy) => ops.push(`q 0.9 w ${hex(GREEN)} RG 1 J 1 j ${x} ${Y(yy - 3)} m ${x + 2.4} ${Y(yy - 0.6)} l ${x + 6.6} ${Y(yy - 6)} l S Q`);
    const newPage = () => { pages.push([]); ops = pages[pages.length - 1]; y = th ? 16 : 58; label(`Receipt No. ${r.no}, Continued`, M, y + 6); y += 26; };

    const ticket = !!r.ticket;
    const meta = [...sellerRows(r), ["Date", fDate(r.at)], ["Time", fTime(r.at)], ticket ? ["Status", "Waiting On Lab Assay"] : ["Paid By", r.paidBy || "Not Noted"]];
    const prices = ticket ? "" : priceLine(r);
    // The customer's signature, drawn from its strokes into the box above the signature line.
    const drawSig = (x, yLine, w, h) => {
      const ink = signatureInk(r.signature);
      if (!ink) return;
      const pen = th ? .9 : 1.3;
      const scale = Math.min((w - pen) / (ink.width || 1), (h - pen) / (ink.height || 1));
      ops.push(`q ${pen} w ${hex(NAVY)} RG 1 J 1 j`);
      for (const stroke of ink.strokes) {
        for (let i = 0; i < stroke.length; i += 2) {
          const px = x + pen / 2 + (stroke[i] - ink.left) * scale;
          const py = yLine - pen / 2 - (ink.bottom - stroke[i + 1]) * scale;
          ops.push(`${px.toFixed(2)} ${Y(py)} ${i ? "l" : "m"}`);
        }
        ops.push("S");
      }
      ops.push("Q");
    };
    const signBlock = (x1, x2, yy, small) => {
      const gap = small ? 8 : 16, dateW = small ? 76 : 110, sigR = x2 - dateW - gap;
      drawSig(x1, yy, sigR - x1, small ? 34 : 40);
      L(x1, yy, sigR, .5, "#8796a5"); L(x2 - dateW, yy, x2, .5, "#8796a5");
      T(fDate(r.signedAt || r.at), x2 - dateW / 2, yy - 4, "SN", small ? 7 : 9.5, INK, "c");
      T("Customer Signature", x1, yy + (small ? 9 : 11), "SN", small ? 6.5 : 7.2, MUTED, "l", .3);
      T("Date", x2 - dateW, yy + (small ? 9 : 11), "SN", small ? 6.5 : 7.2, MUTED, "l", .3);
    };

    if (th) {
      logo(W / 2 - 12, y, 24); y += 38;
      T("AG Refining", W / 2, y, "SB", 11, NAVY, "c"); y += 12;
      [BIZ.street, BIZ.city, contact].forEach(l => { T(l, W / 2, y, "SN", 7, MUTED, "c"); y += 9; });
      y += 4; L(M, y, R, .5, MUTED, true); y += 14;
      label(ticket ? "Ticket No." : "Receipt No.", W / 2, y, "c"); y += 19; T(String(r.no), W / 2, y, "SR", 20, NAVY, "c"); y += 20;
      T(ticket ? "Assay Intake Ticket" : "Purchase Receipt", W / 2, y, "SR", 13, NAVY, "c"); y += 16;
      meta.forEach(([k, v]) => { label(k, M, y); const ls = wrapPdf(v, "SN", 7.5, CW - 52); ls.forEach((l, n) => T(l, M + 52, y + n * 9, "SN", 7.5, INK)); y += ls.length * 9 + 3; });
      y += 3; L(M, y, R, .5, MUTED, true); y += 13;
      r.lines.forEach(l => { const ls = wrapPdf(itemTitle(l), "SB", 8, CW - 62); ls.forEach((t, n) => { T(t, M, y, "SB", 8, NAVY); if (!n && !ticket) T(money(l.amount), R, y, "SN", 8, INK, "r"); y += 10; });
        wrapPdf([l.purity, l.weight].filter(Boolean).join(" · "), "SN", 6.8, CW).forEach((t, n) => { if (n) y += 8.5; T(t, M, y - 1, "SN", 6.8, MUTED); }); y += 12; });
      L(M, y - 2, R, .5, MUTED, true); y += 16;
      if (ticket) { wrapPdf("Not paid yet. AG Refining will call with the assay result and the payout before any payment is made.", "SN", 7, CW).forEach(l => { T(l, M, y, "SN", 7, INK); y += 9; }); y += 4; }
      else {
        label("Total Paid", M, y); T(money(r.total), R, y + 2, "SR", 18, NAVY, "r"); y += 14;
        if (r.paid) { const s = "PAID IN FULL", w = pdfWidth(s, "SB", 6.3, 1.1); check(W / 2 - w / 2 - 10, y); T(s, W / 2 + 5, y, "SB", 6.3, GREEN, "c", 1.1); y += 12; }
      }
      if (prices) { wrapPdf(prices, "SN", 6.5, CW).forEach(l => { T(l, W / 2, y, "SN", 6.5, MUTED, "c"); y += 8.5; }); y += 2; }
      y += 44; signBlock(M, R, y, true); y += 12;
      y += 18; T("Thank You for Choosing AG Refining.", W / 2, y, "SR", 10, NAVY, "c"); y += 14;
      T(contact, W / 2, y, "SN", 6.5, MUTED, "c"); y += 14;
      return { pages, end: y };
    }

    // ---- Letter ----
    // Share spare space between sections on short receipts. Reserve the bottom for signing.
    const space = Math.max(0, 8 - r.lines.length);
    logo(M, y, 26); T("AG Refining", M + 36, y + 17, "SB", 12.5, NAVY);
    label(ticket ? "Ticket No." : "Receipt No.", R, y + 8, "r"); T(String(r.no), R, y + 36, "SR", 30, NAVY, "r");
    [BIZ.street, BIZ.city, contact].forEach((l, i) => T(l, M, y + 44 + i * 11.5, "SN", 8, MUTED));
    y += 86 + space * 2; L(M, y, R, .5, HAIR); y += 42 + space * 2;
    T(ticket ? "Assay Intake Ticket" : "Purchase Receipt", M, y, "SR", 30, NAVY); y += 32 + space * 2;
    const colW = CW / 4;
    for (let i = 0; i < meta.length; i += 4) {
      let mh = 0; meta.slice(i, i + 4).forEach(([k, v], j) => { const x = M + j * colW; label(k, x, y); const ls = wrapPdf(v, "SN", 9.5, colW - 12).slice(0, 2); ls.forEach((l, n) => T(l, x, y + 14 + n * 12, "SN", 9.5, INK)); mh = Math.max(mh, 14 + ls.length * 12); });
      y += mh + 10 + space;
    }
    y += 12 + space * 3;
    const cx = { item: M, purity: M + 222, weight: M + 330 };
    const head = () => { label("Item", cx.item, y); label("Purity", cx.purity, y); label("Weight", cx.weight, y); if (!ticket) label("Amount", R, y, "r"); y += 8; L(M, y, R, .5, HAIR); };
    head();
    r.lines.forEach(l => {
      const ls = wrapPdf(itemTitle(l), "SB", 9.5, 210), ps = wrapPdf(l.purity || "", "SN", 9, 102), ws = wrapPdf(l.weight, "SN", 9, ticket ? R - cx.weight : 110), h = 11 + space * 2 + Math.max(ls.length, ps.length, ws.length) * 12;
      if (y + h > 640) { newPage(); head(); }
      ls.forEach((t, n) => T(t, cx.item, y + 16 + space + n * 12, "SB", 9.5, NAVY));
      ps.forEach((t, n) => T(t, cx.purity, y + 16 + space + n * 12, "SN", 9, MUTED)); ws.forEach((t, n) => T(t, cx.weight, y + 16 + space + n * 12, "SN", 9, MUTED)); if (!ticket) T(money(l.amount), R, y + 16 + space, "SN", 9.5, INK, "r");
      y += h; L(M, y, R, .5, ROW);
    });
    if (y > 534) newPage();
    y += 34 + space * 2;
    if (ticket) { wrapPdf("Not paid yet. AG Refining will call with the assay result and the payout before any payment is made.", "SN", 10, CW).forEach(l => { T(l, M, y, "SN", 10, INK); y += 14; }); }
    else {
      label("Total Paid", M, y); T(money(r.total), R, y + 4, "SR", 32, NAVY, "r"); y += 14; L(M, y, R, .8, NAVY); y += 18;
      if (r.paid) { const s = "PAID IN FULL", w = pdfWidth(s, "SB", 6.8, 1.3); check(R - w - 12, y); T(s, R, y, "SB", 6.8, GREEN, "r", 1.3); }
      y += 24 + space * 2;
    }
    if (prices) {
      const size = Math.max(7.3, Math.min(8, CW / pdfWidth(prices, "SN", 1)));
      wrapPdf(prices, "SN", size, CW).forEach(l => { T(l, M, y, "SN", size, MUTED); y += 11; });
    }
    y = Math.max(636, y + 48); signBlock(M, R, y, false);
    y = Math.max(695, y + 46); T("Thank You for Choosing AG Refining.", M, y, "SR", 20, NAVY);
    const fy = Math.max(y + 46, 744); L(M, fy - 13, R, .5, HAIR); T("AG Refining · Houston, Texas", M, fy, "SN", 7.5, MUTED); T(contact, R, fy, "SN", 7.5, MUTED, "r");
    return { pages, end: fy + 40 };
  }

  const H = th ? Math.ceil(layout(3000).end + 8) : 792;
  const { pages } = layout(H);
  return assemblePdf(pages, W, H, `AG Refining ${r.ticket ? "Ticket" : "Receipt"} ${r.no}`);
}

// Turns drawn pages into a PDF file: the fonts, the blue logo shading, the pages and the index.
function assemblePdf(pages, W, H, title) {
  // ---- assemble ----
  const enc = new TextEncoder(), parts = [], offsets = []; let len = 0;
  const pushStr = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; parts.push(b); len += b.length; };
  const pushBytes = b => { parts.push(b); len += b.length; };
  const objs = []; // each: string or {head, bytes}
  const add = o => (objs.push(o), objs.length);
  const catalog = add(null), pagesObj = add(null);
  const fontKeys = ["SR", "SN", "SB"], fontNames = { SR: "Newsreader", SN: "Manrope-Regular", SB: "Manrope-Bold" }, fontRef = {};
  fontKeys.forEach((k, i) => { const F = PDF_FONTS[k], bin = Uint8Array.from(atob(F.b64), c => c.charCodeAt(0)), tag = "AGRF" + "ABC"[i] + "A+";
    const file = add({ head: `<< /Length ${bin.length} /Length1 ${bin.length} >>`, bytes: bin });
    const desc = add(`<< /Type /FontDescriptor /FontName /${tag}${fontNames[k]} /Flags 32 /FontBBox [${F.bbox.join(" ")}] /ItalicAngle 0 /Ascent ${F.asc} /Descent ${F.desc} /CapHeight ${F.cap} /StemV 80 /FontFile2 ${file} 0 R >>`);
    fontRef[k] = add(`<< /Type /Font /Subtype /TrueType /BaseFont /${tag}${fontNames[k]} /FirstChar 32 /LastChar 255 /Widths [${F.w.join(" ")}] /Encoding /WinAnsiEncoding /FontDescriptor ${desc} 0 R >>`); });
  const gradient = add(`<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [1 71 71 1]
    /Function << /FunctionType 3 /Domain [0 1] /Bounds [.52] /Encode [0 1 0 1] /Functions [
      << /FunctionType 2 /Domain [0 1] /C0 [${hex("#0d5d94")}] /C1 [${hex("#0a4470")}] /N 1 >>
      << /FunctionType 2 /Domain [0 1] /C0 [${hex("#0a4470")}] /C1 [${hex("#061f36")}] /N 1 >>
    ] >> >>`);
  const res = `<< /Shading << /Blue ${gradient} 0 R >> /Font << ${fontKeys.map(k => `/${k} ${fontRef[k]} 0 R`).join(" ")} >> >>`;
  const kids = pages.map(ops => { const c = ops.join("\n"); const co = add({ head: `<< /Length ${c.length} >>`, bytes: Uint8Array.from(c, ch => ch.charCodeAt(0) & 255) });
    return add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${W} ${H}] /Resources ${res} /Contents ${co} 0 R >>`); });
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + " 0 R").join(" ")}] /Count ${kids.length} >>`;
  pushStr("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  objs.forEach((o, i) => { offsets.push(len); pushStr(`${i + 1} 0 obj\n`);
    if (typeof o === "string") pushStr(o + "\n"); else { pushStr(o.head + "\nstream\n"); pushBytes(o.bytes); pushStr("\nendstream\n"); }
    pushStr("endobj\n"); });
  const xref = len;
  pushStr(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("") +
    `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info << /Title (${title}) /Producer (AG Refining) >> >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: "application/pdf" });
}

// The customer list: every customer on letter paper, as many pages as it takes.
// rows: [{ name, business, phone, email, visits, last, paid }], already in the order to print.
export function buildCustomerListPdf(rows, day) {
  const W = 612, H = 792, M = 48, R = W - M, BOTTOM = 730;
  const NAVY = "#102a43", INK = "#20354c", MUTED = "#586b7e", BLUE = "#416b94", HAIR = "#c9d1d9", ROW = "#ece8de";
  const pages = []; let ops, y;
  const Y = (v) => (H - v).toFixed(2);
  const T = (s, x, yy, f, size, col, al = "l", track = 0) => { const px = al === "r" ? x - pdfWidth(s, f, size, track) : x;
    ops.push(`BT /${f} ${size} Tf ${track} Tc ${hex(col)} rg ${px.toFixed(2)} ${Y(yy)} Td ${pdfStr(s)} Tj ET`); };
  const L = (yy, w, col) => ops.push(`q ${w} w ${hex(col)} RG ${M} ${Y(yy)} m ${R} ${Y(yy)} l S Q`);
  // Long names, businesses and emails wrap; one unbroken word too long for its column is split.
  const fit = (s, f, size, maxW) => wrapPdf(s, f, size, maxW).flatMap((line) => { const out = []; let cur = "";
    for (const ch of line) { if (cur && pdfWidth(cur + ch, f, size) > maxW) { out.push(cur); cur = ""; } cur += ch; }
    return [...out, cur]; });
  const col = { name: M, contact: M + 190, last: M + 372, paid: R };
  const newPage = () => {
    ops = []; pages.push(ops); y = 52;
    if (pages.length === 1) {
      T("AG Refining", M, y, "SB", 11, NAVY); T(day, R, y, "SN", 10, MUTED, "r"); y += 40;
      T("Customer List", M, y, "SR", 30, NAVY); T(`${rows.length} ${rows.length === 1 ? "Customer" : "Customers"}`, R, y, "SN", 10, MUTED, "r"); y += 34;
    }
    const head = (s, x, al) => T(s, x, y, "SB", 9, BLUE, al);
    head("Customer", col.name); head("Phone and Email", col.contact); head("Last Visit", col.last); head("Paid Out", col.paid, "r");
    y += 9; L(y, .8, HAIR);
  };
  newPage();
  for (const row of rows) {
    const names = fit(row.name, "SB", 11, 178), firm = row.business ? fit(row.business, "SN", 9.5, 178) : [];
    const mail = row.email ? fit(row.email, "SN", 9.5, 170) : [];
    const left = names.length * 14 + firm.length * 12, mid = (row.phone ? 14 : 0) + mail.length * 12;
    const h = 18 + Math.max(left, mid, 26);
    if (y + h > BOTTOM) newPage();
    let a = y + 20, b = y + 20;
    names.forEach((t) => { T(t, col.name, a, "SB", 11, NAVY); a += 14; });
    firm.forEach((t) => { T(t, col.name, a, "SN", 9.5, MUTED); a += 12; });
    if (row.phone) { T(row.phone, col.contact, b, "SN", 11, INK); b += 14; }
    mail.forEach((t) => { T(t, col.contact, b, "SN", 9.5, MUTED); b += 12; });
    T(row.last || "No Sales Yet", col.last, y + 20, "SN", 10, INK);
    if (row.visits) T(`${row.visits} ${row.visits === 1 ? "Visit" : "Visits"}`, col.last, y + 33, "SN", 9.5, MUTED);
    T(row.paid, col.paid, y + 20, "SB", 11, NAVY, "r");
    y += h; L(y, .5, ROW);
  }
  pages.forEach((page, i) => { ops = page; T("Private. For AG Refining Only.", M, 760, "SN", 8.5, MUTED); T(`Page ${i + 1} of ${pages.length}`, R, 760, "SN", 8.5, MUTED, "r"); });
  return assemblePdf(pages, W, H, "AG Refining Customer List");
}
