export const emailOk = value => /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(value.trim());

// My Customers: the owner's customer book.
// This build keeps the book on the owner's own device (localStorage). The record shapes follow the
// planned Cloudflare D1 schema (customers, orders, order_items, review_requests) so the move to D1 is a copy.
// Never stored here: ID numbers, signatures, addresses, or private margin numbers.
// Each customer also carries one free-text note the owner types himself.

export const STORE_KEY = "agowner:customers";
export const CONSENT_VERSION = "2026-11-28";
const REVIEW_LINK = { en: "agrefining.com/r", es: "agrefining.com/resena" };

// US phone numbers only. Returns 10 digits, or "" when it is not a full number.
export function normalizePhone(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  return digits.length === 10 ? digits : "";
}
export const toE164 = (phone) => (normalizePhone(phone) ? `+1${normalizePhone(phone)}` : "");
export function formatPhone(phone) {
  const d = normalizePhone(phone);
  return d ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : String(phone || "");
}

// The phone as he types it: digits only, a leading 1 dropped, ten at most, shown as (713) 555-0144.
// The closing bracket and the dash only appear once a digit follows them, so Backspace always removes a digit.
export function typePhone(value) {
  let d = String(value || "").replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("1")) d = d.slice(1);
  d = d.slice(0, 10);
  if (!d) return "";
  if (d.length <= 3) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

export function splitName(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length || /^walk-in customer$/i.test(parts.join(" "))) return { first: "", last: "" };
  return { first: parts[0], last: parts.slice(1).join(" ") };
}
export const fullName = (c) => [c.first, c.last].filter(Boolean).join(" ").trim() || formatPhone(c.phone) || "Customer";
export function initials(c) {
  const parts = fullName(c).split(/\s+/).filter((p) => /[a-z]/i.test(p));
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "Ag";
}

export function thankYouMessage(customer, lang = customer.lang || "en") {
  const first = customer.first || (lang === "es" ? "amigo" : "friend");
  const link = REVIEW_LINK[lang === "es" ? "es" : "en"];
  return lang === "es"
    ? `Gracias por vender su plata con AG Refining, ${first}. Si lo atendimos bien, una reseña rápida en Google significaría mucho: ${link} Responda STOP para no recibir mensajes.`
    : `Thank you for selling your silver with AG Refining, ${first}. If we treated you right, a quick Google review would mean a lot: ${link} Reply STOP to opt out.`;
}
// The text is sent from the owner's own phone: this only builds the sms: link the phone opens.
export function smsHref(customer, lang) {
  const to = toE164(customer.phone);
  return to ? `sms:${to}?&body=${encodeURIComponent(thankYouMessage(customer, lang))}` : "";
}
export function mailtoHref(customer, lang) {
  if (!customer.email) return "";
  const subject = lang === "es" ? "Gracias de AG Refining" : "Thank You From AG Refining";
  const body = `${thankYouMessage(customer, lang).replace(/ (Reply STOP to opt out\.|Responda STOP para no recibir mensajes\.)$/, "")}\n\nDennis\nAG Refining, 9125 Airport Blvd., Suite B-1, Houston, TX 77061\n(281) 898-2719`;
  return `mailto:${encodeURIComponent(customer.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
// Where a finished sale stands on its one thank-you text.
// "ask": no phone or no yes on file yet. "ready": phone and yes on file, so one tap sends it.
// "sent": this receipt already had its thank-you. "off": they opted out, so it is never offered.
export function thankState(customer, receiptNo) {
  if (!customer) return "ask";
  if (customer.opted_out_at) return "off";
  if ((customer.thanks || []).some((t) => t.receipt_no === String(receiptNo))) return "sent";
  return customer.ok_text && normalizePhone(customer.phone) ? "ready" : "ask";
}
export const canThank = (c) => !c.opted_out_at && ((c.ok_text && normalizePhone(c.phone)) || (c.ok_email && c.email));

export function blankCustomer(now = new Date().toISOString()) {
  return {
    id: "", first: "", last: "", business: "", phone: "", email: "", lang: "en",
    ok_text: false, ok_email: false, consent_at: null, consent_version: null, opted_out_at: null,
    // Reserved for member sign-ups later. Not shown anywhere yet.
    photo_url: null, account_status: "guest", member_id: null,
    note: "", created_at: now, updated_at: now, orders: [], thanks: []
  };
}

// A sale as the book keeps it: what the customer sees on their receipt, nothing private.
export function orderFromReceipt(r) {
  return {
    receipt_no: String(r.no), sold_at: r.at, payment: r.paidBy || "",
    items: (r.lines || []).map((l) => ({ label: l.title, purity: l.purity || "", weight: l.weight || "", amount_cents: Math.round((l.amount || 0) * 100) })),
    total_cents: Math.round((r.total || 0) * 100)
  };
}

export const totalCents = (c) => c.orders.reduce((a, o) => a + o.total_cents, 0);
export const lastOrder = (c) => [...c.orders].sort((a, b) => new Date(b.sold_at) - new Date(a.sold_at))[0] || null;
// The big numbers on the front of the book.
export function bookSummary(list) {
  return { customers: list.length, sales: list.reduce((a, c) => a + c.orders.length, 0), paid_cents: list.reduce((a, c) => a + totalCents(c), 0) };
}
export const lastActivity = (c) => lastOrder(c)?.sold_at || c.updated_at;

export function createBook(storage = globalThis.localStorage, { now = () => new Date().toISOString(), id = () => Math.random().toString(36).slice(2, 10) } = {}) {
  const read = () => { try { const v = JSON.parse(storage.getItem(STORE_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
  const write = (list) => storage.setItem(STORE_KEY, JSON.stringify(list));
  const api = {
    all() { return read().sort((a, b) => new Date(lastActivity(b)) - new Date(lastActivity(a))); },
    get(customerId) { return read().find((c) => c.id === customerId) || null; },
    byPhone(phone) { const d = normalizePhone(phone); return d ? read().find((c) => c.phone === d) || null : null; },
    byReceipt(no) { return read().find((c) => c.orders.some((o) => o.receipt_no === String(no))) || null; },
    search(q) {
      const t = String(q || "").trim().toLowerCase(), d = t.replace(/\D/g, "");
      return api.all().filter((c) => !t || fullName(c).toLowerCase().includes(t) || String(c.business || "").toLowerCase().includes(t) || (d.length >= 3 && c.phone.includes(d)));
    },
    // Upsert by phone (or id), then attach the order once per receipt number.
    save(details, order = null) {
      const list = read(), at = now();
      const phone = normalizePhone(details.phone);
      let c = (details.id && list.find((x) => x.id === details.id)) || (phone && list.find((x) => x.phone === phone)) || null;
      if (!c) { c = { ...blankCustomer(at), id: id() }; list.push(c); }
      for (const k of ["first", "last", "business", "email", "lang"]) if (details[k] !== undefined) c[k] = String(details[k] || "").trim() || (k === "lang" ? "en" : "");
      if (phone) c.phone = phone;
      for (const k of ["ok_text", "ok_email"]) if (details[k] !== undefined) {
        if (details[k] && !c[k]) { c.consent_at = at; c.consent_version = CONSENT_VERSION; }
        c[k] = Boolean(details[k]);
      }
      if (order && !list.some((x) => x.orders.some((o) => o.receipt_no === order.receipt_no))) c.orders.push(order);
      c.updated_at = at; write(list); return c;
    },
    markThanked(customerId, receiptNo, channel) {
      const list = read(), c = list.find((x) => x.id === customerId); if (!c) return null;
      if (!canThank(c)) return null;
      const key = receiptNo ? String(receiptNo) : null;
      if (!c.thanks.some((t) => t.receipt_no === key && t.channel === channel)) c.thanks.push({ receipt_no: key, channel, at: now() });
      c.updated_at = now(); write(list); return c;
    },
    // Take a customer out of the book. Their receipts stay in Receipts, since those are the sale records.
    remove(customerId) {
      const list = read(), next = list.filter((c) => c.id !== customerId);
      if (next.length === list.length) return false;
      write(next); return true;
    },
    setNote(customerId, text) {
      const list = read(), c = list.find((x) => x.id === customerId); if (!c) return null;
      c.note = String(text || "").slice(0, 2000); c.updated_at = now(); write(list); return c;
    },
    stop(customerId) {
      const list = read(), c = list.find((x) => x.id === customerId); if (!c) return null;
      c.opted_out_at = now(); c.ok_text = false; c.ok_email = false; c.updated_at = now(); write(list); return c;
    },
    exportCsv() {
      const rows = [["Customer", "Business", "Phone", "Email", "Language", "OK Text", "OK Email", "Receipt", "Date", "Paid By", "Items", "Total", "Weights", "Notes"]];
      for (const c of api.all()) for (const o of c.orders.length ? c.orders : [null]) rows.push([
        fullName(c), c.business || "", formatPhone(c.phone), c.email, c.lang, c.ok_text ? "yes" : "no", c.ok_email ? "yes" : "no",
        o?.receipt_no || "", o?.sold_at || "", o?.payment || "", o ? o.items.map((i) => i.label).join("; ") : "", o ? (o.total_cents / 100).toFixed(2) : "",
        o ? o.items.map((i) => i.weight).filter(Boolean).join("; ") : "", c.note || ""
      ]);
      return rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    }
  };
  return api;
}
