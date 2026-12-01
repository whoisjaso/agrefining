// AG Refining owner dashboard: a small sculptural metal piece that turns under the finger.
// Built from plain CSS 3D faces (no library, no canvas): an ingot, a coin or a band ring, finished in
// gold, silver, platinum or palladium. Drag (or swipe sideways on a phone) to turn it; it eases to a stop.
// Before the first touch it turns very slowly by itself; with reduced motion it holds still.
// Arrow keys turn it too. It stops drawing as soon as it leaves the page.
const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const FINISH = {
  gold: ["#fbeab5", "#d4a64a", "#8a6420"], silver: ["#ffffff", "#c9ced4", "#7d858e"],
  platinum: ["#f4f6f7", "#b3babf", "#6c7378"], palladium: ["#f3f0ea", "#bdb5aa", "#77706a"]
};
// Light comes from the upper left; each face gets a shade from its direction.
const shade = (nx, ny, nz) => Math.max(0, Math.min(1, 0.5 + 0.42 * (-0.45 * nx - 0.55 * ny + 0.7 * nz)));
const face = (w, h, transform, l, extra = "") => `<i class="m3d-f ${extra}" style="width:${w}px;height:${h}px;margin:${-h / 2}px 0 0 ${-w / 2}px;transform:${transform};--l:${l.toFixed(3)}"></i>`;

function bar() {
  const W = 168, H = 44, D = 92; let f = "";
  f += face(W, H, `translateZ(${D / 2}px)`, shade(0, 0, 1), "m3d-bright");
  f += face(W, H, `rotateY(180deg) translateZ(${D / 2}px)`, shade(0, 0, -1));
  f += face(D, H, `rotateY(90deg) translateZ(${W / 2}px)`, shade(1, 0, 0));
  f += face(D, H, `rotateY(-90deg) translateZ(${W / 2}px)`, shade(-1, 0, 0));
  f += face(W, D, `rotateX(90deg) translateZ(${H / 2}px)`, shade(0, -1, 0), "m3d-top");
  f += face(W, D, `rotateX(-90deg) translateZ(${H / 2}px)`, shade(0, 1, 0));
  return f;
}
function coin() {
  const R = 70, T = 12, N = 44; let f = "";
  f += face(R * 2, R * 2, `translateZ(${T / 2}px)`, shade(0, 0, 1), "m3d-disc m3d-bright");
  f += face(R * 2, R * 2, `rotateY(180deg) translateZ(${T / 2}px)`, shade(0, 0, -1), "m3d-disc");
  const w = (2 * Math.PI * R) / N + 0.8;
  for (let i = 0; i < N; i++) { const a = (i / N) * 360, r = (a * Math.PI) / 180;
    f += face(w, T, `rotateZ(${a}deg) translateY(${-R}px) rotateX(90deg)`, shade(Math.sin(r), -Math.cos(r), 0), "m3d-edge"); }
  return f;
}
function ring() {
  const RO = 66, RI = 54, B = 30, N = 48; let f = "";
  f += face(RO * 2, RO * 2, `translateZ(${B / 2}px)`, shade(0, 0, 1), "m3d-annulus");
  f += face(RO * 2, RO * 2, `rotateY(180deg) translateZ(${B / 2}px)`, shade(0, 0, -1), "m3d-annulus");
  const wo = (2 * Math.PI * RO) / N + 0.8, wi = (2 * Math.PI * RI) / N + 0.8;
  for (let i = 0; i < N; i++) { const a = (i / N) * 360, r = (a * Math.PI) / 180;
    f += face(wo, B, `rotateZ(${a}deg) translateY(${-RO}px) rotateX(90deg)`, shade(Math.sin(r), -Math.cos(r), 0), "m3d-edge");
    f += face(wi, B, `rotateZ(${a}deg) translateY(${-RI}px) rotateX(-90deg)`, shade(-Math.sin(r), Math.cos(r), 0) * 0.8, "m3d-edge"); }
  return f;
}
const BUILD = { bar, coin, ring };
const NAMES = { bar: "Bar", coin: "Coin", ring: "Ring" };

export const markup = (metal = "silver", form = "bar") => {
  const [c1, c2, c3] = FINISH[metal] || FINISH.silver, label = `${metal[0].toUpperCase()}${metal.slice(1)} ${NAMES[form] || "Bar"}`;
  return `<div class="m3d" data-form="${form}" role="img" aria-label="${label}. Drag to turn." tabindex="0" style="--m1:${c1};--m2:${c2};--m3:${c3}"><div class="m3d-floor" aria-hidden="true"></div><div class="m3d-obj" aria-hidden="true">${(BUILD[form] || bar)()}</div></div>`;
};

// Bring one preview to life. Safe to call again after the page is repainted.
export function animate(el) {
  if (!el || el.dataset.live) return; el.dataset.live = "1";
  const obj = el.querySelector(".m3d-obj");
  let ry = -28, rx = -16, vy = 0, vx = 0, dragging = false, touched = false, last = null, raf = 0;
  const paint = () => { obj.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`; };
  const loop = () => {
    if (!el.isConnected) { raf = 0; return; }
    if (!dragging) {
      if (!touched && !quiet()) ry += 0.18;
      ry += vy; rx = Math.max(-62, Math.min(62, rx + vx)); vy *= 0.94; vx *= 0.9;
    }
    paint();
    if (dragging || Math.abs(vy) > 0.01 || Math.abs(vx) > 0.01 || (!touched && !quiet())) raf = requestAnimationFrame(loop); else raf = 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
  el.addEventListener("pointerdown", (e) => { dragging = touched = true; last = [e.clientX, e.clientY, e.pointerType]; vx = vy = 0; el.setPointerCapture?.(e.pointerId); el.classList.add("is-drag"); kick(); });
  el.addEventListener("pointermove", (e) => {
    if (!dragging || !last) return;
    const dx = e.clientX - last[0], dy = last[2] === "mouse" ? e.clientY - last[1] : 0;
    ry += dx * 0.55; rx = Math.max(-62, Math.min(62, rx - dy * 0.45)); vy = dx * 0.55; vx = -dy * 0.45; last = [e.clientX, e.clientY, last[2]];
  });
  const end = () => { dragging = false; el.classList.remove("is-drag"); if (quiet()) vx = vy = 0; kick(); };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end); el.addEventListener("lostpointercapture", end);
  el.addEventListener("keydown", (e) => {
    const k = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key]; if (!k) return;
    e.preventDefault(); touched = true; ry += k[0]; rx = Math.max(-62, Math.min(62, rx + k[1])); paint();
  });
  paint(); kick();
}
