/* AG Refining owner dashboard: the first-use guide.
   A soft gold ring and a small hint sit by the one thing to tap on each screen and move along as he goes.
   Guide once, then get out of the way: each hint shows only until he first uses the thing it points at, and then
   never again on that device (kept in localStorage). A hint he ignores also retires after a few showings, so nothing
   nags. The ring pulses a few times and then holds still; it never loops. "Show Me How" in the menu brings the whole
   lesson back for one sale.
   The ring and the hint ignore taps (pointer-events: none), so a tap always lands on the real control.
   The hint only ever sits on empty background. If there is no free place for it, the ring shows alone. */

const KEY = "agowner:guide";
export const GUIDE_STEPS = ["home", "pick", "items", "coin", "weigh", "next", "pay", "paid", "print", "thank", "nextCustomer"];
const SALE_STEPS = GUIDE_STEPS.filter((k) => k !== "home" && k !== "thank");   // the two newer hints still show once on an older device
export const MAX_SHOWINGS = 3;                          // a hint he never acts on stops after this many showings
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
// What this device remembers: which hints he has used, and how often each has been shown.
// A device from before this change kept only a count of finished sales: anyone who finished a sale has used every sale step.
function read() {
  let g = {}; try { g = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  const used = { ...(g.used || {}) }, seen = { ...(g.seen || {}) };
  if (!g.used && g.sales >= 1) for (const k of SALE_STEPS) used[k] = true;
  return { used, seen };
}
const retired = (g, key) => g.used[key] === true || (g.seen[key] || 0) > MAX_SHOWINGS;
function markUsed(key) { const g = read(); if (g.used[key]) return; g.used[key] = true; write(g); }

const counted = new Set();                              // a hint counts as shown once per sale, however often the screen redraws
let ring = null, hint = null, replay = false, getState = null, lastKey = "", raf = 0, until = 0, nowKey = "", nowEl = null;

const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
const open = (id) => { const s = document.getElementById(id); return !!s && !s.hidden; };

/* What to point at right now: [element, words, which hint]. Null means stay out of the way. */
function target() {
  const st = getState ? getState() : null; if (!st) return null;
  const body = document.body.dataset;
  if (body.view === "customer") return null;
  if (body.screen === "home") return document.querySelector(".o-modal:not([hidden]), .sheet:not([hidden])") ? null : [document.querySelector("#homeSale"), "Tap Start A Sale", "home"];
  if (body.screen !== "sale") return null;
  const q = (s) => document.querySelector(s);
  if (document.querySelector(".o-modal:not([hidden])")) return null;
  if (open("whatSheet")) { if (visible(q("#coins"))) return [q("#coins"), "Tap The Coin", "coin"]; if (visible(q("#whatTiles"))) return [q("#whatTiles"), "Tap Your Item", "items"]; return null; }
  if (open("confirmSheet")) return [q("#paidBy"), "Tap How You Paid", "paid"];
  if ([...document.querySelectorAll(".sheet")].some((s) => !s.hidden)) return null;   // Help, Menu and the rest: no pointing
  if (st.paid) {
    if (!st.paid.printed) return [q("#printBtn"), "Tap Print", "print"];
    // after printing: the thank-you text while it is on offer and its hint is still wanted, then Next Customer
    const thank = q("#thankBtn");
    if (thank && visible(thank) && guideOn("thank")) return [thank, "Tap Text Thank You", "thank"];
    return [q("#nextCustomer"), "Tap Next Customer", "nextCustomer"];
  }
  if (st.step === "pick") return [q("#quick"), "Tap Your Item", "pick"];
  if (st.step === "weigh") return (parseFloat(st.draft.amount) || 0) > 0 ? [q("#toPay"), "Tap Next", "next"] : [q("#pad"), "Type The Weight", "weigh"];
  if (st.step === "pay") return [q("#payBtn"), "Tap Pay Them", "pay"];
  return null;
}

// Is this hint still wanted? During "Show Me How" every hint shows. With no key: is anything left to show at all?
export const guideOn = (key) => { if (replay) return true; const g = read(); return key ? !retired(g, key) : GUIDE_STEPS.some((k) => !retired(g, k)); };

/* ---- where things are ----
   The hint may only sit on empty background. Everything he reads or taps is an obstacle: every control, every
   picture, the market block, the Owner View band, and every run of text that is showing on top. */
const AIR = 6;                                         // clear space kept between the hint and anything else
const SOLID = "button,a[href],input,select,textarea,svg,img,canvas,.s-silver,.s-owner-row,#ownerBand,.done-mark";
const shown = (el) => (el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : el.getClientRects().length > 0);
function onTop(el, r) {                                 // is it painted here, or under a sheet's backdrop?
  const x = Math.min(window.innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(window.innerHeight - 1, Math.max(0, r.top + r.height / 2));
  const hit = document.elementFromPoint(x, y);
  return !!hit && (hit === el || el.contains(hit) || hit.contains(el));
}
function obstacles() {
  const out = [], vw = window.innerWidth, vh = window.innerHeight;
  const add = (el, r) => { if (r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw && onTop(el, r)) out.push(r); };
  for (const el of document.querySelectorAll(SOLID)) { if (el === ring || el === hint || el.closest("#artDefs,.visually-hidden") || !shown(el)) continue; add(el, el.getBoundingClientRect()); }
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const host = n.parentElement;
    if (!host || host === hint || host.closest("script,style,.visually-hidden,#artDefs") || !shown(host)) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) add(host, r);
  }
  return out;
}
const hits = (a, o) => o.left < a.right && o.right > a.left && o.top < a.bottom && o.bottom > a.top;

/* A free place for the hint right beside the ring: below or above it first, then to either side. It must touch
   nothing, and it must sit next to the ring (within REACH), so the words are never read as belonging to some
   other button. Null means there is no such place, and the ring shows alone. */
const REACH = 24;
function spot(box, w, h, obs, top) {
  const vw = window.innerWidth, vh = window.innerHeight, m = 6;
  const minX = m, maxX = vw - w - m, minY = top + m, maxY = vh - h - m;
  if (maxX < minX || maxY < minY) return null;
  const all = obs.concat([{ left: box.left - 3, top: box.top - 3, right: box.right + 3, bottom: box.bottom + 3 }]);
  const free = (x, y) => x >= minX - .5 && x <= maxX + .5 && y >= minY - .5 && y <= maxY + .5 && !all.some((o) => hits({ left: x - AIR, top: y - AIR, right: x + w + AIR, bottom: y + h + AIR }, o));
  const fit = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  if (last && last.words === hint.textContent) {                     // stay where it was, if that is still clear
    const x = Math.round(box.left + last.dx), y = Math.round(box.top + last.dy);
    const gap = Math.max(y - box.bottom, box.top - (y + h), x - box.right, box.left - (x + w));
    if (gap <= REACH + 4 && free(x, y)) return { x, y };
  }
  const xs = [...new Set([box.left + box.width / 2 - w / 2, box.left, box.right - w].map((x) => Math.round(fit(x, minX, maxX))))];
  const ys = [...new Set([box.top + box.height / 2 - h / 2, box.top, box.bottom - h].map((y) => Math.round(fit(y, minY, maxY))))];
  for (let d = 8; d <= REACH; d += 4) {
    for (const y of [box.bottom + 3 + d, box.top - 3 - d - h]) { if (y < minY || y > maxY) continue; for (const x of xs) if (free(x, Math.round(y))) return { x, y: Math.round(y) }; }
    for (const x of [box.right + 3 + d, box.left - 3 - d - w]) { if (x < minX || x > maxX) continue; for (const y of ys) if (free(Math.round(x), y)) return { x: Math.round(x), y }; }
  }
  return null;
}
let last = null;

function place() {
  const t = target(), wanted = t && visible(t[0]) && guideOn(t[2]);
  if (!wanted) { ring.classList.remove("is-on"); hint.classList.remove("is-on"); lastKey = ""; nowKey = ""; nowEl = null; last = null; delete ring.dataset.words; return; }
  const [el, words, key] = t, r = el.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
  if (key !== nowKey) {                                 // a hint has just come up: count the showing, and let the ring pulse afresh
    if (!replay && !counted.has(key)) { counted.add(key); const g = read(); g.seen[key] = (g.seen[key] || 0) + 1; write(g); if (retired(g, key)) { nowKey = ""; nowEl = null; return place(); } }
    ring.classList.remove("is-on"); void ring.offsetWidth;
  }
  nowKey = key; nowEl = el;
  // The ring: 6px outside its target where there is room. Near an edge of the screen it pulls in, so the gold line
  // and its glow are always whole and never run off the screen.
  const out = (room) => Math.max(0, Math.min(6, room - 10));
  const box = { left: Math.max(8, r.left - out(r.left)), top: Math.max(8, r.top - out(r.top)), right: Math.min(vw - 8, r.right + out(vw - r.right)), bottom: Math.min(vh - 8, r.bottom + out(vh - r.bottom)) };
  box.width = box.right - box.left; box.height = box.bottom - box.top;
  const room = Math.min(box.left, box.top, vw - box.right, vh - box.bottom);
  ring.style.setProperty("--g", `${Math.max(0, Math.min(vw >= 700 ? 18 : 12, Math.floor(room - 4)))}px`);   // how far the glow may reach past the 3px line
  ring.style.width = `${box.width}px`; ring.style.height = `${box.height}px`;
  ring.style.transform = `translate(${box.left}px, ${box.top}px)`;
  ring.dataset.words = words;
  if (hint.textContent !== words) { hint.textContent = words; last = null; }
  const h = hint.getBoundingClientRect();
  const band = document.getElementById("ownerBand"), top = band && band.getClientRects().length ? Math.max(0, band.getBoundingClientRect().bottom) : 0;
  const at = spot(box, h.width, h.height, obstacles(), top);
  ring.classList.add("is-on");
  if (at) { hint.style.transform = `translate(${at.x}px, ${at.y}px)`; hint.classList.add("is-on"); last = { words, dx: at.x - box.left, dy: at.y - box.top }; }
  else { hint.classList.remove("is-on"); last = null; }               // no free place: the ring alone
  lastKey = words;
}
/* Follow the target for a short while after anything changes (screens slide in, sheets rise), then rest. */
function follow() { cancelAnimationFrame(raf); until = performance.now() + 900; const tick = () => { place(); if (performance.now() < until) raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick); }

export function guideUpdate() { if (ring) follow(); }
export function guideSaleDone() {                      // called when he taps Next Customer: the "Show Me How" lesson ends with the sale
  if (replay) replay = false;
  counted.clear();
  guideUpdate();
}
export function guideReplay() { replay = true; guideUpdate(); }
export function guideInit(stateGetter) {
  getState = stateGetter;
  ring = document.createElement("div"); ring.className = "g-ring"; ring.setAttribute("aria-hidden", "true");
  hint = document.createElement("div"); hint.className = "g-hint"; hint.setAttribute("role", "status"); hint.id = "guideHint";
  document.body.append(ring, hint);
  for (const ev of ["scroll", "resize"]) window.addEventListener(ev, guideUpdate, { passive: true });
  window.visualViewport?.addEventListener("resize", guideUpdate, { passive: true });
  new MutationObserver(guideUpdate).observe(document.body, { attributes: true, attributeFilter: ["data-screen", "data-view", "data-step", "data-phase"] });
  for (const s of document.querySelectorAll(".sheet, .o-modal")) new MutationObserver(guideUpdate).observe(s, { attributes: true, attributeFilter: ["hidden"] });
  // He used the thing the hint points at: that hint is done for good. Taps anywhere inside its target count,
  // and so does typing a number on a keyboard while the hint is on the number pad.
  document.addEventListener("click", (e) => { if (nowKey && nowEl && nowEl.contains(e.target)) { markUsed(nowKey); guideUpdate(); } }, true);
  document.addEventListener("keydown", (e) => { if (nowKey === "weigh" && /^[0-9.]$/.test(e.key) && !e.target.closest?.("input,textarea")) { markUsed("weigh"); guideUpdate(); } }, true);
  guideUpdate();
}
export const guideDebug = { read, write, key: KEY, get words() { return lastKey; }, get now() { return nowKey; } };
