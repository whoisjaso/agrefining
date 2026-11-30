/* AG Refining owner dashboard: quiet tap sounds.
   Three short recorded sounds, loaded ahead of time: a soft click for buttons, a lighter tick for the number pad,
   and a gentle chime when a customer is paid or a receipt prints. Menu has a Sound row to turn them off.
   The files are from Kenney's Interface Sounds pack (CC0, public domain); see sounds/LICENSE.txt.
   Nothing here can block a tap: every call is wrapped, and a failure is silent. */

const KEY = "agowner:sound";
const FILES = { tap: "/owner/sounds/tap.wav", key: "/owner/sounds/key.wav", done: "/owner/sounds/done.wav" };
const LEVEL = { tap: 0.22, key: 0.16, done: 0.2 };       // quiet on purpose
const CONTROL = "button, a[href], summary, [role=button], label.o-check";

let ctx = null, on = true, lastKeyAt = 0;
const buffers = {}, played = [];

const readOn = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };
const writeOn = (v) => { try { localStorage.setItem(KEY, v ? "on" : "off"); } catch {} };

async function load() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC();
  await Promise.all(Object.entries(FILES).map(async ([name, url]) => {
    try { const data = await (await fetch(url)).arrayBuffer(); buffers[name] = await new Promise((ok, no) => { const p = ctx.decodeAudioData(data, ok, no); if (p && p.then) p.then(ok, no); }); } catch {}
  }));
}
const wake = () => { try { if (ctx && ctx.state === "suspended") ctx.resume(); } catch {} };

export function play(name) {
  played.push(name); if (played.length > 50) played.shift();
  if (!on || !ctx || !buffers[name]) return;
  try {
    wake();
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buffers[name]; gain.gain.value = LEVEL[name] || 0.2;
    src.connect(gain); gain.connect(ctx.destination); src.start();
  } catch {}
}

function paintRow() {
  const row = document.getElementById("soundText"); if (row) row.textContent = on ? "Sound: On" : "Sound: Off";
  const btn = document.getElementById("soundLink"); if (btn) btn.setAttribute("aria-pressed", String(on));
}

export function soundInit() {
  on = readOn(); paintRow();
  load().catch(() => {});
  const usable = (t) => { const el = t.closest ? t.closest(CONTROL) : null; return el && !el.disabled && el.getAttribute("aria-disabled") !== "true" ? el : null; };
  // The number pad answers the moment a finger lands. Everything else sounds on the tap itself, so scrolling a list is silent.
  document.addEventListener("pointerdown", (e) => { wake(); const el = usable(e.target); if (el && el.closest("#pad")) { lastKeyAt = performance.now(); play("key"); } }, { capture: true, passive: true });
  document.addEventListener("keydown", wake, { capture: true, passive: true });
  document.addEventListener("click", (e) => {
    const el = usable(e.target); if (!el) return;
    if (el.id === "soundLink") { on = !on; writeOn(on); paintRow(); if (on) play("tap"); return; }
    if (el.closest("#pad")) { if (performance.now() - lastKeyAt > 600) play("key"); return; }
    if (el.id === "printBtn") return play("done");
    if (el.id === "thankSend" || (el.id === "thankBtn" && el.dataset.state === "ready")) return;   // the chime comes when the thank-you is recorded
    if (el.closest("#paidBy [data-p]")) return;            // the chime comes when the sale is recorded as paid
    play("tap");
  }, true);
  document.addEventListener("ag:paid", () => play("done"));
  window.__sound = { get on() { return on; }, played, get ready() { return Object.keys(buffers); } };
}
