// Each rendered turntable (assets-src/3d) is an 8 by 6 WebP sheet. Keep only the current sheet in the DOM.
const models = {
  Ring: "ring",
  "Chain / Bracelet": "chain",
  "Earrings / Pendant": "earrings",
  "Dental Gold": "crown",
  "Sterling Flatware": "flatware",
  Jewelry: "ring",
  "Bullion / Bar": "bar",
  "Industrial / Solder": "coil",
  Industrial: "coil",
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
  let position = 0, velocity = 0, lastX = null, touched = false, ready = false;
  let timer, raf;
  function paint() {
    const frame = ((Math.round(position) % 48) + 48) % 48;
    sheet.style.transform = `translate(${-(frame % 8) * 100 / 8}%, ${-Math.floor(frame / 8) * 100 / 6}%)`;
  }
  function stop() {
    touched = true;
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    velocity = 0;
  }
  function idle() {
    if (touched || reduced.matches || !el.isConnected || !el.getClientRects().length) return;
    position++;
    paint();
    if (position < 48) timer = setTimeout(idle, 130); // One calm turn, then it rests facing front.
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
      ready = true;
      if (!touched) timer = setTimeout(idle, 700);
    }).catch(() => {}); // Keep the matching still if the sheet is unavailable.
  }
  if (!reduced.matches) load();
  el.addEventListener("pointerdown", (e) => {
    stop();
    load();
    lastX = e.clientX;
    el.setPointerCapture?.(e.pointerId);
    el.classList.add("is-drag");
  });
  el.addEventListener("pointermove", (e) => {
    if (lastX === null) return;
    const delta = (e.clientX - lastX) / 7;
    position += delta;
    velocity = Math.max(-1, Math.min(1, delta));
    lastX = e.clientX;
    paint();
  });
  function coast() {
    if (!el.isConnected || !el.getClientRects().length || reduced.matches || Math.abs(velocity) < .04) return;
    position += velocity;
    velocity *= .88;
    paint();
    raf = requestAnimationFrame(coast);
  }
  function end() {
    if (lastX === null) return;
    lastX = null;
    el.classList.remove("is-drag");
    if (ready) coast();
  }
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(event, end);
  el.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -2, ArrowRight: 2, ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    stop();
    load();
    position += step;
    paint();
  });
}
