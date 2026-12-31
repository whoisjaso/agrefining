// Each Blender turntable is an 8 by 6 WebP sheet. Keep only the current sheet in the DOM.
const models = {
  Ring: "ring",
  "Chain / Bracelet": "chain",
  "Earrings / Pendant": "earrings",
  "Dental Gold": "crown",
  "Sterling Flatware": "flatware",
  Jewelry: "ring",
  "Bullion / Bar": "bar",
  "Industrial / Solder": "spool",
  Industrial: "spool",
  Dental: "crown",
  "Scrap Lot": "scrap",
  Other: "grain"
};
const asset = (metal, label) => new URL(`./pieces/${metal}-${models[label]}`, import.meta.url).href;

export function preload(metal, labels) {
  for (const label of [...labels, "Other"]) {
    const still = new Image();
    still.src = asset(metal, label) + "-still.webp";
  }
}

export function markup(metal, label) {
  const name = metal[0].toUpperCase() + metal.slice(1);
  const title = label === "Dental Gold" ? label : `${name} ${label}`;
  return `<div class="m3d" data-form="${models[label]}" role="img" aria-label="${title}. Drag to turn." tabindex="0">
    <div class="m3d-obj"><img alt="" draggable="false" src="${asset(metal, label)}-still.webp"></div>
  </div>`;
}

export function animate(el) {
  if (!el || el.dataset.live) return;
  el.dataset.live = "1";
  const obj = el.querySelector(".m3d-obj");
  const sheet = new Image();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let position = 0, lastX = null;
  function paint() {
    const frame = ((Math.round(position) % 48) + 48) % 48;
    sheet.style.transform = `translate(${-(frame % 8) * 100 / 8}%, ${-Math.floor(frame / 8) * 100 / 6}%)`;
  }
  function load() {
    if (sheet.src) return;
    sheet.alt = "";
    sheet.className = "m3d-sheet";
    sheet.src = obj.firstElementChild.src.replace("-still.webp", ".webp");
    sheet.decode().then(() => {
      if (!el.isConnected) return;
      paint();
      obj.replaceChildren(sheet);
    }).catch(() => {}); // Keep the matching still if the sheet is unavailable.
  }
  if (!reduced.matches) load();
  el.addEventListener("pointerdown", (e) => {
    load();
    lastX = e.clientX;
    el.setPointerCapture?.(e.pointerId);
    el.classList.add("is-drag");
  });
  el.addEventListener("pointermove", (e) => {
    if (lastX === null) return;
    const delta = (e.clientX - lastX) / 7;
    position += delta;
    lastX = e.clientX;
    paint();
  });
  function end() {
    if (lastX === null) return;
    lastX = null;
    el.classList.remove("is-drag");
  }
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(event, end);
  el.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -2, ArrowRight: 2, ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    load();
    position += step;
    paint();
  });
}
