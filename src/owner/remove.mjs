// AG Refining owner dashboard: deleting a customer. A Delete button sits on the right of each customer row.
// It opens a small card over a blurred screen, and the customer only goes when Dennis presses and holds
// Hold to Delete until the ring fills (about a second and a half). Letting go early stops it, so a stray
// tap can never delete anyone. A keyboard works too: hold Space or Enter. Receipts are kept.
import { book } from "./data.mjs";
import { fullName } from "./book.mjs";
import { toast } from "./actions.mjs";

const $ = (s) => document.querySelector(s);
const HOLD_MS = 1500;
let target = null, raf = 0, startedAt = 0, done = false;

export const deleteButton = (c) => `<button class="o-del-btn" type="button" data-delete="${String(c.id).replace(/"/g, "&quot;")}" aria-label="Delete ${fullName(c).replace(/"/g, "&quot;")}">Delete</button>`;

function setProgress(p) { $("#delHold").style.setProperty("--p", String(p)); }
function open(id) {
  const c = book.get(id); if (!c) return;
  target = id; done = false; setProgress(0);
  $("#delName").textContent = fullName(c);
  $("#delSheet").hidden = false;
  $("#delHold").focus({ preventScroll: true });
}
function close() { cancel(); target = null; $("#delSheet").hidden = true; }
function tick(now) {
  const p = Math.min(1, (now - startedAt) / HOLD_MS); setProgress(p);
  if (p < 1) { raf = requestAnimationFrame(tick); return; }
  done = true; raf = 0;
  const c = book.get(target), name = c ? fullName(c) : "Customer";
  book.remove(target);
  try { if (navigator.vibrate) navigator.vibrate([20, 50, 20]); } catch {}
  close(); toast(`${name} Deleted`);
  document.dispatchEvent(new CustomEvent("ag:book"));
}
function begin() { if (!target || raf || done) return; $("#delHold").classList.add("is-holding"); startedAt = performance.now(); raf = requestAnimationFrame(tick); }
function cancel() {
  if (raf) cancelAnimationFrame(raf); raf = 0;
  const b = $("#delHold"); b.classList.remove("is-holding");
  if (!done) setProgress(0);
}

document.addEventListener("click", (e) => {
  const d = e.target.closest("[data-delete]"); if (d) { e.preventDefault(); e.stopPropagation(); open(d.dataset.delete); }
}, true);
const hold = $("#delHold");
hold.addEventListener("pointerdown", (e) => { e.preventDefault(); hold.setPointerCapture?.(e.pointerId); begin(); });
for (const ev of ["pointerup", "pointercancel", "pointerleave"]) hold.addEventListener(ev, cancel);
hold.addEventListener("contextmenu", (e) => e.preventDefault());
hold.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); begin(); } });
hold.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") cancel(); });
$("#delKeep").addEventListener("click", close);
$("#delSheet").addEventListener("click", (e) => { if (e.target.id === "delSheet") close(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#delSheet").hidden) close(); });
