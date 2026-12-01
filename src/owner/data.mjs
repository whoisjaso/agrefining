// AG Refining owner dashboard: everything kept on this device (localStorage), in one place.
// The customer book, tickets waiting on a lab assay, paid receipts, the receipt counter and a few settings.
// Keys from earlier versions are kept (agcalc:history, agcalc:next, agcalc:opts) so old receipts still show.
import { createBook } from "./book.mjs";

const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export const book = createBook();

// Receipt numbers: one counter for paid receipts and assay tickets, so a ticket keeps its number when it is paid.
export const RECEIPT_START = 1001;
export const nextNo = () => get("agcalc:next", RECEIPT_START);
export function takeNo() { const n = nextNo(); set("agcalc:next", n + 1); return n; }
export function setNextNo(n) { const v = Math.floor(Number(n)); if (v >= 1 && v < 10_000_000) set("agcalc:next", v); }

// Paid receipts, newest first.
const HISTORY = "agcalc:history", HISTORY_MAX = 300;
export const history = () => get(HISTORY, []);
export function addReceipt(r) { const h = history().filter((x) => x.no !== r.no); h.unshift(r); set(HISTORY, h.slice(0, HISTORY_MAX)); }
export function updateReceipt(no, patch) { const h = history(); const r = h.find((x) => x.no === no); if (r) { Object.assign(r, patch); set(HISTORY, h); } return r || null; }
export const receiptByNo = (no) => history().find((r) => String(r.no) === String(no)) || null;

// Tickets waiting on a lab assay: customer, items, descriptions and weights, saved without paying.
const TICKETS = "agowner:tickets";
export const tickets = {
  all: () => get(TICKETS, []).sort((a, b) => new Date(b.at) - new Date(a.at)),
  get: (id) => get(TICKETS, []).find((t) => t.id === id) || null,
  forCustomer: (customerId) => tickets.all().filter((t) => t.customerId === customerId),
  save(t) { const list = get(TICKETS, []).filter((x) => x.id !== t.id); list.push(t); set(TICKETS, list); return t; },
  remove(id) { set(TICKETS, get(TICKETS, []).filter((t) => t.id !== id)); }
};

// Settings. Thank-you texts are off until Jason and Dennis turn them on.
const OPTS = "agcalc:opts";
export const opts = () => ({ paper: "letter", thanks: false, pct: 70, ...get(OPTS, {}) });
export function setOpt(k, v) { set(OPTS, { ...get(OPTS, {}), [k]: v }); }
