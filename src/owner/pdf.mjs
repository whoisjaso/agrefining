/* Receipt PDF writer: draws the same layout as the on-screen receipt, with the site fonts embedded (Newsreader + Manrope). */
import { formatMoney } from "../desk/pricing.mjs";
import { PDF_FONTS } from "./pdf-fonts.mjs";
import { BIZ } from "./biz.mjs";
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
  const fDate = d => new Date(d).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric", year: "numeric" });
  const fTime = d => new Date(d).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit", timeZoneName: "short" });

  function layout(H) {
    const pages = [[]]; let ops = pages[0], y = th ? 16 : 58;
    const Y = v => (H - v).toFixed(2);
    const T = (s, x, yy, f, size, col, al = "l", track = 0) => { const w = pdfWidth(s, f, size, track); const px = al === "r" ? x - w : al === "c" ? x - w / 2 : x;
      ops.push(`BT /${f} ${size} Tf ${track} Tc ${hex(col)} rg ${px.toFixed(2)} ${Y(yy)} Td ${pdfStr(s)} Tj ET`); };
    const L = (x1, yy, x2, w, col, dash) => ops.push(`q ${w} w ${hex(col)} RG ${dash ? "[2 2] 0 d " : ""}${x1.toFixed(2)} ${Y(yy)} m ${x2.toFixed(2)} ${Y(yy)} l S Q`);
    const logo = (x, yy, s) => { ops.push(`${hex("#0a4470")} rg ${x.toFixed(2)} ${Y(yy + s)} ${s} ${s} re f`); T("47", x + s * .11, yy + s * .25, "SB", s * .15, "#ffffff"); T("Ag", x + s / 2, yy + s * .7, "SR", s * .48, "#ffffff", "c"); };
    const label = (s, x, yy, al = "l") => T(s.toUpperCase(), x, yy, "SB", th ? 5.6 : 6.3, BLUE, al, th ? 0.9 : 1.25);
    const check = (x, yy) => ops.push(`q 0.9 w ${hex(GREEN)} RG 1 J 1 j ${x} ${Y(yy - 3)} m ${x + 2.4} ${Y(yy - 0.6)} l ${x + 6.6} ${Y(yy - 6)} l S Q`);
    const newPage = () => { pages.push([]); ops = pages[pages.length - 1]; y = th ? 16 : 58; label(`Receipt No. ${r.no}, Continued`, M, y + 6); y += 26; };

    if (th) {
      logo(W / 2 - 12, y, 24); y += 38;
      T("AG Refining", W / 2, y, "SB", 11, NAVY, "c"); y += 12;
      [BIZ.street, BIZ.city, `${BIZ.phone} · ${BIZ.site}`].forEach(l => { T(l, W / 2, y, "SN", 7, MUTED, "c"); y += 9; });
      y += 4; L(M, y, R, .5, MUTED, true); y += 14;
      label("Receipt No.", W / 2, y, "c"); y += 19; T(String(r.no), W / 2, y, "SR", 20, NAVY, "c"); y += 20;
      T("Purchase Receipt", W / 2, y, "SR", 13, NAVY, "c"); y += 16;
      const meta = [["Seller", r.customer], ["Date", fDate(r.at)], ["Time", fTime(r.at)], ["Paid By", r.paidBy || "Not Noted"]];
      for (let i = 0; i < 4; i += 2) { const yy = y; let h = 0;
        [0, 1].forEach(j => { const [k, v] = meta[i + j], x = M + j * (CW / 2 + 4); label(k, x, yy); const ls = wrapPdf(v, "SN", 7.5, CW / 2 - 6); ls.forEach((l, n) => T(l, x, yy + 10 + n * 9, "SN", 7.5, INK)); h = Math.max(h, 10 + ls.length * 9); });
        y += h + 6; }
      L(M, y, R, .5, MUTED, true); y += 13;
      r.lines.forEach(l => { const ls = wrapPdf(l.title, "SB", 8, CW - 62); ls.forEach((t, n) => { T(t, M, y, "SB", 8, NAVY); if (!n) T(money(l.amount), R, y, "SN", 8, INK, "r"); y += 10; });
        T([l.purity, l.weight].filter(Boolean).join(" · "), M, y - 1, "SN", 6.8, MUTED); y += 12; });
      L(M, y - 2, R, .5, MUTED, true); y += 16;
      label("Total Paid", M, y); T(money(r.total), R, y + 2, "SR", 18, NAVY, "r"); y += 14;
      if (r.paid) { const s = "PAID IN FULL", w = pdfWidth(s, "SB", 6.3, 1.1); check(W / 2 - w / 2 - 10, y); T(s, W / 2 + 5, y, "SB", 6.3, GREEN, "c", 1.1); y += 12; }
      if (r.spot) { wrapPdf(`Silver market price at time of purchase: ${money(r.spot.price)} per troy ounce, ${fTime(r.spot.at)}.`, "SN", 6.5, CW).forEach(l => { T(l, W / 2, y, "SN", 6.5, MUTED, "c"); y += 8.5; }); y += 2; }
      if (r.sig) { y += 22; L(M + 10, y, R - 10, .5, "#8796a5"); y += 9; T("Seller Signature", W / 2, y, "SN", 6.5, MUTED, "c"); y += 6; }
      y += 16; T("Thank You For Selling With Us.", W / 2, y, "SR", 11, NAVY, "c"); y += 14;
      T(`${BIZ.site} · ${BIZ.phone}`, W / 2, y, "SN", 6.5, MUTED, "c"); y += 14;
      return { pages, end: y };
    }

    // ---- Letter ----
    logo(M, y, 26); T("AG Refining", M + 36, y + 17, "SB", 12.5, NAVY);
    label("Receipt No.", R, y + 8, "r"); T(String(r.no), R, y + 36, "SR", 30, NAVY, "r");
    [BIZ.street, BIZ.city, `${BIZ.phone} · ${BIZ.site}`].forEach((l, i) => T(l, M, y + 44 + i * 11.5, "SN", 8, MUTED));
    y += 92; L(M, y, R, .5, HAIR); y += 46;
    T("Purchase Receipt", M, y, "SR", 30, NAVY); y += 34;
    const meta = [["Seller", r.customer], ["Date", fDate(r.at)], ["Time", fTime(r.at)], ["Paid By", r.paidBy || "Not Noted"]], colW = CW / 4;
    let mh = 0; meta.forEach(([k, v], i) => { const x = M + i * colW; label(k, x, y); const ls = wrapPdf(v, "SN", 9.5, colW - 12).slice(0, 2); ls.forEach((l, n) => T(l, x, y + 14 + n * 12, "SN", 9.5, INK)); mh = Math.max(mh, 14 + ls.length * 12); });
    y += mh + 34;
    const cx = { item: M, purity: M + 222, weight: M + 318 };
    const head = () => { label("Item", cx.item, y); label("Purity", cx.purity, y); label("Weight", cx.weight, y); label("Amount", R, y, "r"); y += 8; L(M, y, R, .5, HAIR); };
    head();
    r.lines.forEach(l => {
      const ls = wrapPdf(l.title, "SB", 9.5, 210), h = 14 + ls.length * 12;
      if (y + h > 650) { newPage(); head(); }
      ls.forEach((t, n) => T(t, cx.item, y + 20 + n * 12, "SB", 9.5, NAVY));
      T(l.purity || "", cx.purity, y + 20, "SN", 9, MUTED); T(l.weight, cx.weight, y + 20, "SN", 9, MUTED); T(money(l.amount), R, y + 20, "SN", 9.5, INK, "r");
      y += h; L(M, y, R, .5, ROW);
    });
    if (y > 560) newPage();
    y += 34; label("Total Paid", M, y); T(money(r.total), R, y + 4, "SR", 32, NAVY, "r"); y += 14; L(M, y, R, .8, NAVY); y += 18;
    if (r.paid) { const s = "PAID IN FULL", w = pdfWidth(s, "SB", 6.8, 1.3); check(R - w - 12, y); T(s, R, y, "SB", 6.8, GREEN, "r", 1.3); }
    y += 26;
    if (r.spot) { T(`Silver market price at time of purchase: ${money(r.spot.price)} per troy ounce, ${fTime(r.spot.at)}.`, M, y, "SN", 8, MUTED); y += 12; }
    if (r.sig) { y += 46; const half = (CW - 28) / 2; L(M, y, M + half, .5, "#8796a5"); L(R - half, y, R, .5, "#8796a5"); y += 11; T("Seller Signature", M, y, "SN", 7.2, MUTED, "l", .3); T("For AG Refining", R - half, y, "SN", 7.2, MUTED, "l", .3); }
    y += 52; T("Thank You For Selling With Us.", M, y, "SR", 20, NAVY);
    const fy = Math.max(y + 46, 744); L(M, fy - 13, R, .5, HAIR); T("AG Refining · Houston, Texas", M, fy, "SN", 7.5, MUTED); T(`${BIZ.site} · ${BIZ.phone}`, R, fy, "SN", 7.5, MUTED, "r");
    return { pages, end: fy + 40 };
  }

  const H = th ? Math.ceil(layout(3000).end + 8) : 792;
  const { pages } = layout(H);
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
  const res = `<< /Font << ${fontKeys.map(k => `/${k} ${fontRef[k]} 0 R`).join(" ")} >> >>`;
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
    `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info << /Title (AG Refining Receipt ${r.no}) /Producer (AG Refining) >> >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: "application/pdf" });
}
