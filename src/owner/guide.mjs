/* AG Refining owner dashboard: the first-use guide.
   A soft gold ring and a small hint sit by the one thing to tap on each screen and move along as he goes.
   It shows by itself for the first few sales on a device, and "Show Me How" in the menu brings it back.
   The ring and the hint ignore taps (pointer-events: none), so a tap always lands on the real control. */

const KEY = "agowner:guide";
const AUTO_SALES = 3;                                  // it shows by itself for this many finished sales
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };

let ring = null, hint = null, replay = false, getState = null, lastKey = "", raf = 0, until = 0;

const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
const open = (id) => { const s = document.getElementById(id); return !!s && !s.hidden; };

/* What to point at right now: [element, words]. Null means stay out of the way. */
function target() {
  const st = getState ? getState() : null; if (!st) return null;
  const body = document.body.dataset;
  if (body.screen !== "sale" || body.view === "customer") return null;
  const q = (s) => document.querySelector(s);
  if (document.querySelector(".o-modal:not([hidden])")) return null;
  if (open("whatSheet")) { if (visible(q("#coins"))) return [q("#coins"), "Tap The Coin"]; if (visible(q("#whatTiles"))) return [q("#whatTiles"), "Tap Your Item"]; return null; }
  if (open("confirmSheet")) return [q("#paidBy"), "Tap How You Paid"];
  if ([...document.querySelectorAll(".sheet")].some((s) => !s.hidden)) return null;   // Help, Menu and the rest: no pointing
  if (st.paid) return st.paid.printed ? [q("#nextCustomer"), "Tap Next Customer"] : [q("#printBtn"), "Tap Print"];
  if (st.step === "pick") return [q("#quick"), "Tap Your Item"];
  if (st.step === "weigh") return (parseFloat(st.draft.amount) || 0) > 0 ? [q("#toPay"), "Tap Next"] : [q("#pad"), "Type The Weight"];
  if (st.step === "pay") return [q("#payBtn"), "Tap Pay Them"];
  return null;
}

export const guideOn = () => replay || (read().sales || 0) < AUTO_SALES;

function place() {
  const t = guideOn() ? target() : null;
  if (!t || !visible(t[0])) { ring.classList.remove("is-on"); hint.classList.remove("is-on"); lastKey = ""; return; }
  const [el, words] = t, r = el.getBoundingClientRect(), pad = 6;
  ring.style.width = `${r.width + pad * 2}px`; ring.style.height = `${r.height + pad * 2}px`;
  ring.style.transform = `translate(${r.left - pad}px, ${r.top - pad}px)`;
  if (hint.textContent !== words) hint.textContent = words;
  const h = hint.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
  const band = document.getElementById("ownerBand"), top = band && band.getClientRects().length ? band.getBoundingClientRect().bottom : 0;
  // The hint sits half on the edge of its target, so it never lands on something he needs to read.
  // A single button carries it on its bottom edge (clear of the label and of the line above);
  // a big group (the tiles, the pad) carries it on its top edge. If that would leave the screen, it takes the other edge.
  const small = r.height < 150;                              // a single button: keep well clear of its label
  const onBottom = small ? r.bottom - 8 : r.bottom - h.height / 2, onTop = small ? r.top - h.height + 12 : r.top - h.height / 2;
  let side = small ? "below" : "above", y = side === "below" ? onBottom : onTop;
  if (side === "below" && y + h.height > vh - 4) { side = "above"; y = onTop; }
  if (side === "above" && y < top + 4) { side = "below"; y = Math.min(onBottom, vh - h.height - 4); }
  const x = Math.max(8, Math.min(vw - h.width - 8, r.left + r.width / 2 - h.width / 2));
  hint.dataset.side = side; hint.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  ring.classList.add("is-on"); hint.classList.add("is-on");
  lastKey = words;
}
/* Follow the target for a short while after anything changes (screens slide in, sheets rise), then rest. */
function follow() { cancelAnimationFrame(raf); until = performance.now() + 900; const tick = () => { place(); if (performance.now() < until) raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick); }

export function guideUpdate() { if (ring) follow(); }
export function guideSaleDone() {                      // called when he taps Next Customer: one more sale behind him
  const g = read(); g.sales = (g.sales || 0) + 1; write(g);
  if (replay) replay = false;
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
  guideUpdate();
}
export const guideDebug = { read, write, key: KEY, get words() { return lastKey; } };
