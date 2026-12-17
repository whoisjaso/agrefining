const siteHeader = document.querySelector("[data-site-header]");
const toggle = document.querySelector("[data-nav-toggle]");
const nav = document.querySelector("[data-nav]");
const navScrim = document.querySelector("[data-nav-scrim]");
const navClose = document.querySelector("[data-nav-close]");
const headerBar = siteHeader?.querySelector(".hdr-bar");
const navBackground = Array.from(document.querySelectorAll("main, .mobile-actions, .footer, .hdr-bar, .skip"));
const materialsResetEvent = "materials-disclosure-reset";
const spanish = document.documentElement.lang.startsWith("es");
let navReturnFocus = null;
let navHideTimer = 0;

// The menu is one panel on every page and every width: full screen on a phone, a left panel
// over a dimmed page on a desktop. While it is open, focus stays inside it and the page behind
// it is inert.
function navFocusables() {
  return Array.from(nav?.querySelectorAll("a[href], button:not([disabled])") || [])
    .filter((control) => !control.closest("[hidden], [inert]"));
}

function setNavBackgroundInert(inert) {
  navBackground.forEach((element) => {
    element.inert = inert;
    if (inert) element.setAttribute("inert", "");
    else element.removeAttribute("inert");
  });
}

function setNavOpen(open, { restoreFocus = false } = {}) {
  if (!toggle || !nav) return;
  const wasOpen = document.body.classList.contains("nav-open");
  if (open === wasOpen) return;
  window.clearTimeout(navHideTimer);
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", open
    ? (spanish ? "Cerrar menú" : "Close menu")
    : (spanish ? "Menú: abrir navegación" : "Menu: open navigation"));
  if (open) {
    navReturnFocus = document.activeElement;
    nav.hidden = false;
    if (navScrim) navScrim.hidden = false;
    // One frame so the panel can slide in from its hidden position.
    void nav.offsetWidth;
    document.body.classList.add("nav-open");
    setNavBackgroundInert(true);
    (navClose || navFocusables()[0])?.focus({ preventScroll: true });
  } else {
    document.body.classList.remove("nav-open");
    setNavBackgroundInert(false);
    window.dispatchEvent(new Event(materialsResetEvent));
    navHideTimer = window.setTimeout(() => {
      nav.hidden = true;
      if (navScrim) navScrim.hidden = true;
    }, 320);
    if (restoreFocus) (navReturnFocus && navReturnFocus !== document.body ? navReturnFocus : toggle).focus?.({ preventScroll: true });
    navReturnFocus = null;
  }
  updateChrome();
}

function initializeNav() {
  if (!siteHeader || !toggle || !nav) return;
  toggle.addEventListener("click", () => setNavOpen(!document.body.classList.contains("nav-open"), { restoreFocus: true }));
  navClose?.addEventListener("click", () => setNavOpen(false, { restoreFocus: true }));
  navScrim?.addEventListener("click", () => setNavOpen(false, { restoreFocus: true }));
  nav.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => setNavOpen(false)));
  document.addEventListener("keydown", (event) => {
    if (!document.body.classList.contains("nav-open")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setNavOpen(false, { restoreFocus: true });
      return;
    }
    if (event.key !== "Tab") return;
    const focusables = navFocusables();
    const first = focusables[0];
    const last = focusables.at(-1);
    if (!nav.contains(document.activeElement)) {
      event.preventDefault();
      first?.focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  });
  siteHeader.dataset.navEnhanced = "true";
}

initializeNav();

// Reviews page: tappable stars with a friendly line. Nothing here is saved or sent, and the
// Google button is the same for every rating.
function initializeReviewStars() {
  const group = document.querySelector("[data-review-stars]");
  if (!group) return;
  const bubble = document.querySelector("[data-review-bubble]");
  const pill = group.querySelector("[data-review-pill]");
  const stars = [...group.querySelectorAll(".thanks-star")];
  const inputs = stars.map((star) => star.querySelector("input"));
  const paint = (count) => stars.forEach((star, index) => star.toggleAttribute("data-on", index < count));
  const chosen = () => inputs.findIndex((input) => input.checked) + 1;
  // One pale pill wraps the chosen stars, from the first star to the one picked.
  const wrap = () => {
    const count = chosen();
    if (!pill || !count) return;
    const first = stars[0];
    const last = stars[count - 1];
    pill.style.left = `${first.offsetLeft}px`;
    pill.style.width = `${last.offsetLeft + last.offsetWidth - first.offsetLeft}px`;
    pill.classList.add("is-shown");
  };
  // The bubble's tail sits under the star that was picked.
  const aim = () => {
    const count = chosen();
    if (!bubble || !count) return;
    // Layout offsets, not screen rectangles: the bubble is mid-animation (scaled) when this runs.
    const star = stars[count - 1];
    const center = group.offsetLeft + star.offsetLeft + star.offsetWidth / 2;
    const x = Math.max(18, Math.min(bubble.offsetWidth - 18, center - bubble.offsetLeft - bubble.clientLeft));
    bubble.style.setProperty("--tail-x", `${x}px`);
  };
  group.hidden = false;
  stars.forEach((star, index) => {
    star.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") paint(index + 1); });
    star.addEventListener("pointerleave", () => paint(chosen()));
    inputs[index].addEventListener("change", () => {
      paint(chosen());
      wrap();
      if (!bubble) return;
      bubble.textContent = inputs[index].dataset.line || "";
      bubble.classList.remove("is-popping");
      void bubble.offsetWidth;
      bubble.classList.add("is-shown", "is-popping");
      aim();
    });
  });
  window.addEventListener("resize", () => { wrap(); aim(); }, { passive: true });
}
initializeReviewStars();
initializeProcessSteps();
initializeSpotBar();

// The process steps ("Four Simple Steps"): the steps come out one at a time, slowly, only while the
// section is on screen. For each step the number lands with its bell, then the title and the line
// are typed out with a caret and a soft key tick, and only then does the next step begin. When the
// section leaves the screen it resets, so it plays again next time.
// The words never leave the page: the typed part and the part still to come sit in two spans in the
// same line, the second one see-through, so the space is held, nothing shifts, and search engines
// and screen readers get the whole text all along. Reduced motion, or no script, shows it all at once.
const STEP_TIMING = { number: 280, typing: 1000, between: 100, rest: 180 };
function initializeProcessSteps() {
  // The old Sound On / Off choice is gone; clear what it left behind.
  try { window.localStorage.removeItem("ag-step-sound"); } catch { /* storage can be blocked */ }
  const box = document.querySelector(".process-steps, .process-six");
  if (!box || !("IntersectionObserver" in window)) return;
  const quiet = window.matchMedia("(prefers-reduced-motion: reduce)");
  const steps = Array.from(box.querySelectorAll("article"));
  const nums = steps.map((step) => step.querySelector("span"));
  const finals = nums.map((num) => (num ? num.textContent : ""));
  // The title and the line of each step, when they are plain text.
  const lines = steps.map((step) => Array.from(step.querySelectorAll("h3, p"))
    .filter((el) => el.childNodes.length === 1 && el.firstChild.nodeType === Node.TEXT_NODE && el.textContent.trim())
    .map((el) => ({ el, full: el.textContent, done: null, rest: null, shown: -1 })));
  const all = lines.flat();
  let timers = [];
  let playing = false;
  let frame = 0;
  let lastKey = 0;
  const later = (fn, ms) => { timers.push(window.setTimeout(fn, ms)); };
  const split = (line) => {
    if (line.done) return;
    line.done = document.createElement("span");
    line.rest = document.createElement("span");
    line.done.className = "step-typed";
    line.rest.className = "step-untyped";
    line.el.replaceChildren(line.done, line.rest);
  };
  const paint = (line, count) => {
    if (line.shown === count) return;
    line.shown = count;
    line.done.textContent = line.full.slice(0, count);
    line.rest.textContent = line.full.slice(count);
  };
  const whole = (line) => {
    line.el.classList.remove("is-typing");
    if (!line.done) return;
    line.el.textContent = line.full;
    line.done = null;
    line.rest = null;
    line.shown = -1;
  };
  const reset = () => {
    timers.forEach((id) => window.clearTimeout(id));
    timers = [];
    window.cancelAnimationFrame(frame);
    frame = 0;
    playing = false;
    box.classList.remove("is-playing");
    steps.forEach((step, i) => { step.classList.remove("is-in"); if (nums[i]) nums[i].textContent = finals[i]; });
    all.forEach((line) => {
      line.el.classList.remove("is-typing");
      if (quiet.matches) whole(line);
      else { split(line); paint(line, 0); }
    });
  };
  const arm = () => { reset(); box.classList.toggle("is-armed", !quiet.matches); };
  // When each character of a step appears, in ms from the start of the play. The pace wanders a
  // little, like a person typing, and always adds up to the same length.
  const schedule = (stepLines, from) => {
    const count = stepLines.reduce((sum, line) => sum + line.full.length, 0);
    const budget = STEP_TIMING.typing - STEP_TIMING.between * Math.max(0, stepLines.length - 1);
    const gaps = Array.from({ length: count }, () => 0.65 + Math.random() * 0.7);
    const scale = budget / (gaps.reduce((sum, gap) => sum + gap, 0) || 1);
    let at = from;
    let used = 0;
    return stepLines.map((line, index) => {
      if (index > 0) at += STEP_TIMING.between;
      const times = Array.from(line.full, () => { at += gaps[used] * scale; used += 1; return at; });
      return { line, times };
    });
  };
  const play = () => {
    if (playing || quiet.matches) return;
    playing = true;
    box.classList.add("is-playing");
    const stepLength = STEP_TIMING.number + STEP_TIMING.typing + STEP_TIMING.rest;
    const typed = [];
    steps.forEach((step, i) => {
      const start = 140 + i * stepLength;
      typed.push(...schedule(lines[i], start + STEP_TIMING.number));
      later(() => {
        if (i > 0 && nums[i]) { nums[i].textContent = finals[i - 1]; later(() => { nums[i].textContent = finals[i]; }, 150); }
        step.classList.add("is-in");
        // A bell for every step, every time they play. Before the visitor's first tap or key press
        // the browser allows no sound, so that pass is silent and the next one rings.
        flowSound.ding(i);
      }, start);
    });
    // One loop paints every character on the frame it is due.
    const began = performance.now();
    const tick = (now) => {
      const elapsed = now - began;
      let waiting = false;
      for (const { line, times } of typed) {
        if (line.shown >= times.length) continue;
        let count = Math.max(line.shown, 0);
        while (count < times.length && times[count] <= elapsed) count += 1;
        if (count > line.shown && count > 0) {
          // A soft key for a letter that just appeared: never for a space, and never two too close.
          if (/\S/.test(line.full.slice(Math.max(line.shown, 0), count)) && now - lastKey > 45) { lastKey = now; flowSound.key(); }
          paint(line, count);
        }
        const active = count > 0 && count < times.length;
        line.el.classList.toggle("is-typing", active);
        if (count < times.length) waiting = true;
      }
      frame = waiting ? window.requestAnimationFrame(tick) : 0;
    };
    frame = window.requestAnimationFrame(tick);
  };
  arm();
  if (quiet.addEventListener) quiet.addEventListener("change", arm);
  // A tap on a step rings that step's own bell. One bell sounds at a time.
  box.addEventListener("click", (event) => {
    if (quiet.matches) return;
    const index = steps.indexOf(event.target.closest?.("article"));
    if (index < 0) return;
    flowSound.unlock();
    flowSound.ding(index);
  });
  new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) reset();
      else if (entry.intersectionRatio >= 0.25) play();
    }
  }, { threshold: [0, 0.25] }).observe(box);
}

// Live spot prices under the header: gold, silver and platinum in dollars per troy ounce.
// Green when a metal is up on the day, red when it is down. The site's own /api/spot?metals=all comes first;
// if that is not answering (or an older server gives silver only), gold-api.com is asked straight from the browser.
function initializeSpotBar() {
  const bar = document.querySelector("[data-spot-bar]");
  if (!bar) return;
  const symbols = { gold: "XAU", silver: "XAG", platinum: "XPT", palladium: "XPD" };
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let held = false;
  // On Home the strip waits out of sight while the visitor is on the first screen, then its prices
  // rise in one after another on the first scroll. Reduced motion and inner pages show it at once.
  if (bar.previousElementSibling?.classList.contains("atelier-hero") && window.scrollY < 8 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    bar.classList.add("is-held");
    held = true;
    const release = () => {
      if (window.scrollY < 8) return;
      window.removeEventListener("scroll", release);
      held = false;
      bar.classList.remove("is-held");
      bar.classList.add("is-arriving");
      // The figures count up to the live price as the strip arrives.
      bar.querySelectorAll("[data-metal]").forEach((cell, i) => { if (cell.spotPrice > 0) roll(cell, cell.spotPrice * 0.94, cell.spotPrice, 1100, 140 + i * 120); });
    };
    window.addEventListener("scroll", release, { passive: true });
  }
  const usd = (n) => "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const getJson = async (url) => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(url, { cache: "no-store", signal: controller.signal, headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(String(response.status));
      return await response.json();
    } finally { window.clearTimeout(timer); }
  };
  // Runs a figure from one price to another; under reduced motion it lands at once.
  const roll = (cell, from, to, ms = 700, wait = 0) => {
    const out = cell.querySelector("[data-price]");
    window.cancelAnimationFrame(cell.spotFrame);
    if (calm.matches || !(from > 0) || from === to) { out.textContent = usd(to); return; }
    out.textContent = usd(from);
    let start = 0;
    const step = (now) => {
      if (!start) start = now + wait;
      const t = Math.min(1, Math.max(0, (now - start) / ms));
      out.textContent = usd(from + (to - from) * (1 - Math.pow(1 - t, 3)));
      if (t < 1) cell.spotFrame = window.requestAnimationFrame(step);
    };
    cell.spotFrame = window.requestAnimationFrame(step);
  };
  // One state at a time, worked out from the age of the prices on screen:
  //   loading   nothing yet, first request in flight (ends within 8 seconds, whatever happens)
  //   live      prices fetched in the last 3 minutes
  //   delayed   prices 3 to 30 minutes old, refresh failing; labelled with their time
  //   cached    prices up to 12 hours old (an earlier visit, or the server's last good set); labelled, never called live
  //   off       no usable price; the message and the phone number show in place of the figures
  // A failed refresh retries after 15s, 30s, then every 60s, and any success returns the strip to live.
  const LIVE_MS = 3 * 60000, DELAYED_MS = 30 * 60000, CACHED_MS = 12 * 3600000, WATCHDOG_MS = 8000, STORE = "ag-spot-v1";
  const list = bar.querySelector(".spot-list");
  const off = bar.querySelector("[data-spot-off]");
  const label = bar.querySelector("[data-spot-label]");
  const unit = bar.querySelector("[data-spot-unit]");
  const stamp = bar.querySelector("[data-spot-time]");
  const lang = document.documentElement.lang === "es" ? "es-US" : "en-US";
  const clock = (ms) => {
    const d = new Date(ms), sameDay = d.toDateString() === new Date().toDateString();
    return d.toLocaleString(lang, sameDay ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  };
  let lastGood = 0;      // when the prices on screen were fetched
  let settled = false;   // the first attempt has finished, or the watchdog has fired
  let failures = 0;
  let timer = 0;
  const stateNow = () => {
    const age = lastGood ? Date.now() - lastGood : Infinity;
    if (age < LIVE_MS) return "live";
    if (age < DELAYED_MS) return "delayed";
    if (age < CACHED_MS) return "cached";
    return settled ? "off" : "loading";
  };
  const render = () => {
    const state = stateNow();
    if (state === "off" && off && !off.firstChild) {
      const link = document.createElement("a");
      link.href = "tel:" + off.dataset.tel;
      link.textContent = off.dataset.phone;
      off.append(off.dataset.message + " ", link, ".");
    }
    bar.dataset.state = state;
    if (list) list.hidden = state === "off";
    if (off) off.hidden = state !== "off";
    if (label) label.textContent = label.dataset[state] || label.dataset.idle;
    if (unit) unit.textContent = state === "delayed" || state === "cached" ? unit.dataset.asOf + " " + clock(lastGood) : unit.dataset.label;
    if (stamp) stamp.textContent = state === "live" ? stamp.dataset.updated + " " + clock(lastGood) : "";
  };
  const paint = (metals, at = Date.now()) => {
    bar.querySelectorAll("[data-metal]").forEach((cell) => {
      const info = metals[cell.dataset.metal];
      if (!info || !(info.price > 0)) return;
      const pct = Number.isFinite(info.changePct) ? info.changePct : null;
      const before = cell.spotPrice;
      cell.spotPrice = info.price;
      cell.dataset.dir = pct == null || pct === 0 ? "flat" : pct > 0 ? "up" : "down";
      cell.dataset.live = "";
      cell.querySelector("[data-change]").textContent = pct == null ? "" : (pct > 0 ? "+" : "") + pct.toFixed(2) + "%";
      if (held || !before) { cell.querySelector("[data-price]").textContent = usd(info.price); return; }
      if (before === info.price) return;
      // A price that moved runs to its new figure and the cell lights for a moment.
      roll(cell, before, info.price);
      cell.dataset.tick = info.price > before ? "up" : "down";
      window.clearTimeout(cell.spotTick);
      cell.spotTick = window.setTimeout(() => { delete cell.dataset.tick; }, 1200);
    });
    lastGood = at;
    render();
  };
  const remember = (metals, at) => { try { window.localStorage.setItem(STORE, JSON.stringify({ at, metals })); } catch { /* storage is optional */ } };
  const recall = () => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORE) || "null");
      return saved && saved.metals && Number.isFinite(saved.at) && saved.at <= Date.now() && Date.now() - saved.at < CACHED_MS ? saved : null;
    } catch { return null; }
  };
  // The server's own figures first (it may hand back its last good set, marked stale, with its age);
  // then the public feed straight from the browser. Returns true when fresh prices were painted.
  const fetchPrices = async () => {
    try {
      const data = await getJson("/api/spot?metals=all&stale=ok");
      if (data && data.metals && Object.keys(data.metals).length) {
        const age = data.stale ? Math.max(0, Number(data.ageSeconds) || 0) * 1000 : 0;
        const at = Date.now() - age;
        if (at > lastGood) { paint(data.metals, at); remember(data.metals, at); }
        if (!data.stale) return true;
      }
    } catch { /* fall through to the public feed */ }
    const pairs = await Promise.all(Object.entries(symbols).map(async ([metal, symbol]) => {
      try { const d = await getJson("https://api.gold-api.com/price/" + symbol); return d && d.price > 0 ? [metal, { price: d.price, changePct: null }] : null; } catch { return null; }
    }));
    const found = Object.fromEntries(pairs.filter(Boolean));
    if (!Object.keys(found).length) return false;
    paint(found);
    remember(found, Date.now());
    return true;
  };
  const schedule = (ms) => { window.clearTimeout(timer); timer = window.setTimeout(load, ms); };
  async function load() {
    if (document.visibilityState === "hidden") return schedule(60000);
    let ok = false;
    try { ok = await fetchPrices(); } catch { ok = false; }
    settled = true;
    failures = ok ? 0 : failures + 1;
    render();
    schedule(ok ? 60000 : failures === 1 ? 15000 : failures === 2 ? 30000 : 60000);
  }
  // Prices from an earlier visit show at once, labelled with their time, while the first request runs.
  const saved = recall();
  if (saved) paint(saved.metals, saved.at);
  render();
  // Loading is bounded: if the first request has not answered in 8 seconds the strip says so.
  window.setTimeout(() => { if (!settled) { settled = true; render(); } }, WATCHDOG_MS);
  load();
  // Prices age even when no request is in flight, so the label is re-checked every 30 seconds.
  window.setInterval(render, 30000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - lastGood > 60000) schedule(0); });
}

// Every phone field on the site formats itself as (XXX) XXX-XXXX while typing.
document.querySelectorAll('input[type="tel"]').forEach((input) => bindPhoneInput(input));

const actionDock = document.querySelector(".mobile-actions");
const footer = document.querySelector(".footer");
const closingBand = document.querySelector("main > .conversion-band:last-child");
const firstSection = document.querySelector("main > section");
const reviewFormZone = document.querySelector("[data-review-form], #askForm");
let chromeTicking = false;

// The pill stays out of the first screen: it appears once most of the opening section has scrolled away.
function revealOffset() {
  const height = firstSection?.offsetHeight || 0;
  return Math.max(320, Math.round(height * 0.6));
}

const heroButton = document.querySelector(".atelier-hero .hero-actions .button");
const dockPill = actionDock?.querySelector(".get-paid-pill");
const calmMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let dockShown = false;
let dockFlight = null;

// On Home the pill does not just rise: it leaves the hero button's place, travels to the bottom
// center and lands with one soft ring. Everywhere else, and under reduced motion, it rises as before.
function flyDockFromHero() {
  if (!heroButton || !dockPill || calmMotion.matches || typeof dockPill.animate !== "function") return;
  const from = heroButton.getBoundingClientRect();
  const viewportHeight = window.innerHeight;
  if (!from.width || from.bottom < -from.height || from.top > viewportHeight) return;
  actionDock.classList.add("from-hero");
  const to = dockPill.getBoundingClientRect();
  if (!to.width) { actionDock.classList.remove("from-hero"); return; }
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const sx = Math.max(0.8, Math.min(1.6, from.width / to.width));
  dockFlight?.cancel();
  actionDock.classList.remove("landed");
  dockFlight = dockPill.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(${sx}, 1)`, opacity: 0.4 },
    { opacity: 1, offset: 0.25 },
    { transform: "translate(0, 0) scale(1.06, 1.06)", offset: 0.82 },
    { transform: "translate(0, 0) scale(1, 1)", opacity: 1 }
  ], { duration: 760, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  const flight = dockFlight;
  flight.finished.then(() => {
    if (dockFlight !== flight) return;
    actionDock.classList.remove("from-hero");
    actionDock.classList.add("landed");
    window.setTimeout(() => actionDock.classList.remove("landed"), 900);
  }).catch(() => actionDock.classList.remove("from-hero"));
}

// On phones a soft veil in the page's own colour sits behind the pill, so copy fades out before it
// reaches the pill instead of showing through around it. The colour is read from whatever section
// is under the pill, so the veil is navy over navy bands and cream over cream ones.
const phoneWidth = window.matchMedia("(max-width: 767px)");
let veilColor = "";
function paintDockVeil(viewportHeight) {
  if (!phoneWidth.matches || typeof document.elementsFromPoint !== "function") return;
  let color = "";
  for (const hit of document.elementsFromPoint(window.innerWidth / 2, viewportHeight - 6)) {
    if (actionDock.contains(hit)) continue;
    for (let node = hit; node && node !== document.documentElement; node = node.parentElement) {
      const background = window.getComputedStyle(node).backgroundColor;
      const parts = background.match(/[\d.]+/g) || [];
      if (parts.length >= 3 && (parts.length < 4 || Number(parts[3]) > 0.95)) { color = `rgb(${parts[0]}, ${parts[1]}, ${parts[2]})`; break; }
    }
    break;
  }
  if (!color || color === veilColor) return;
  veilColor = color;
  actionDock.style.setProperty("--veil", color);
}

// On phones the pill also steps aside while the visit card (address, Call, Get Directions and the
// call-ahead line) or the metal cards pass through the strip the pill and its veil occupy, so
// nothing in them is ever faded or covered.
// A zone runs from where its first words start to its end: for the metal cards that is the first
// card's copy, so the pill can still make its trip from the hero while only the photos are low.
const pillClearZones = Array.from(document.querySelectorAll(".map-band-card, .metal-trio"))
  .map((zone) => ({ from: zone.querySelector(".metal-copy") || zone, to: zone }));
function pillZoneBusy(viewportHeight) {
  if (!phoneWidth.matches) return false;
  const stripTop = viewportHeight - 156;
  return pillClearZones.some(({ from, to }) => {
    const end = to.getBoundingClientRect();
    return end.height > 0 && from.getBoundingClientRect().top < viewportHeight && end.bottom > stripTop;
  });
}

function updateChrome() {
  chromeTicking = false;
  const offset = window.scrollY;
  siteHeader?.setAttribute("data-stuck", offset > 12 ? "true" : "false");
  if (!actionDock) return;
  const viewportHeight = window.visualViewport?.height || window.innerHeight;
  const footerTop = footer ? footer.getBoundingClientRect().top : Number.POSITIVE_INFINITY;
  // On phones the cream header steps aside as soon as the dark close of the page (the closing
  // band, then the footer) comes into view, so a light bar never sits over it (see html.at-footer).
  const darkCloseTop = Math.min(footerTop, closingBand ? closingBand.getBoundingClientRect().top : Number.POSITIVE_INFINITY);
  document.documentElement.classList.toggle("at-footer", darkCloseTop < viewportHeight - 40);
  const navOpen = document.body.classList.contains("nav-open");
  const typing = document.activeElement?.matches?.("input, select, textarea") ?? false;
  const formOnScreen = reviewFormZone ? reviewFormZone.getBoundingClientRect().top < viewportHeight && reviewFormZone.getBoundingClientRect().bottom > 0 : false;
  // The pill follows the visitor down the page. It steps aside only for the open menu, a field
  // being typed in, and the close of the page, which has its own button.
  const visible = offset > revealOffset() && !navOpen && !typing && !formOnScreen && darkCloseTop > viewportHeight + 24 && !pillZoneBusy(viewportHeight);
  actionDock.setAttribute("data-visible", visible ? "true" : "false");
  actionDock.setAttribute("aria-hidden", visible ? "false" : "true");
  actionDock.inert = !visible;
  if (visible) actionDock.removeAttribute("inert");
  else actionDock.setAttribute("inert", "");
  // One Get Paid at a time: while the pill is up, the header's compact button and the hero button rest.
  document.documentElement.classList.toggle("pill-up", visible);
  if (visible) paintDockVeil(viewportHeight);
  if (visible && !dockShown) flyDockFromHero();
  if (!visible && dockShown) { dockFlight?.cancel(); actionDock.classList.remove("from-hero", "landed"); }
  dockShown = visible;
}

// Scroll, resize and the keyboard all ask through one gate: one update a frame at most.
function queueChrome() {
  if (chromeTicking) return;
  chromeTicking = true;
  window.requestAnimationFrame(updateChrome);
}
window.addEventListener("scroll", queueChrome, { passive: true });
window.addEventListener("resize", queueChrome, { passive: true });
document.addEventListener("focusin", updateChrome);
document.addEventListener("focusout", queueChrome);
window.visualViewport?.addEventListener("resize", queueChrome, { passive: true });
window.visualViewport?.addEventListener("scroll", queueChrome, { passive: true });
updateChrome();

const reviewForm = document.querySelector("[data-review-form]");
const formLocale = reviewForm?.dataset.locale === "es" || spanish ? "es" : "en";
const formUi = {
  en: {
    errorHeading: "One more thing:",
    required: (label) => `Please add your ${label.toLowerCase()}.`,
    choose: (question) => `Please pick one: ${question}`,
    invalidEmail: "Enter a valid email.",
    invalidField: (label) => `Enter a valid ${label.toLowerCase()}.`,
    shortDetails: "Add a little more detail so the material can be reviewed.",
    sendingButton: "Sending Request...",
    sendingStatus: "Sending your material review request.",
    success: "Your request was received. AG Refining will review the details and follow up using your preferred contact method.",
    emailDetails: "Email these details",
    networkError: "The request could not be sent. Please call (281) 898-2719 or try again.",
    submit: "Get My Offer Call",
    flowBlank: "Please type your answer to continue.",
    flowPhone: "Please enter a complete 10-digit phone number.",
    flowPick: "Please pick one to continue.",
    affirmFirst: (name) => (name ? `Nice to meet you, ${name}.` : ""),
    affirm: {
      phone: "Got it. Dennis can reach you now.",
      gold: "Good. We buy gold jewelry, scrap and coins.",
      silver: "Nice. Silver is our specialty.",
      platinum: "Good. We buy platinum and palladium.",
      coins: "Good. We buy coins and bullion.",
      dental: "Good. We handle dental and X-ray material.",
      industrial: "Good. We work with shops and plants.",
      unsure: "No problem. We will sort it out together.",
      "amount-1": "Perfect. Small lots are welcome.",
      "amount-2": "Perfect. We handle that size.",
      "amount-3": "Perfect. We handle business volume.",
      shop: "Good. Dennis will set a time for your visit.",
      visit: "Good. Dennis will confirm the details on the call."
    },
    doneHeading: "We've Received Your Request",
    doneSteps: ["Dennis calls the number you gave.", "You tell him what you have.", "He sets a time for your visit or comes to you."],
    doneCall: "Call (281) 898-2719",
    doneNote: "No obligation.",
    subject: (intent) => `AG Refining ${intent === "quote" ? "quote" : "pickup"} request`,
    labels: ["Name", "Business", "Phone", "Email", "Material", "Amount", "Location", "Frequency", "Preferred pickup"],
    notProvided: "Not provided"
  },
  es: {
    errorHeading: "Falta un detalle:",
    required: (label) => `Por favor agregue: ${label.toLowerCase()}.`,
    choose: (question) => `Elija una opción: ${question}`,
    invalidEmail: "Escriba un correo electrónico válido.",
    invalidField: (label) => `Escriba un ${label.toLowerCase()} válido.`,
    shortDetails: "Añada un poco más de información para revisar el material.",
    sendingButton: "Enviando Solicitud...",
    sendingStatus: "Enviando su solicitud de revisión del material.",
    success: "Recibimos su solicitud. AG Refining revisará los detalles y se comunicará por el medio que prefirió.",
    emailDetails: "Enviar estos datos por correo",
    networkError: "No se pudo enviar la solicitud. Llame al (281) 898-2719 o inténtelo de nuevo.",
    submit: "Reciba Mi Llamada",
    flowBlank: "Escriba su respuesta para continuar.",
    flowPhone: "Escriba un teléfono completo de 10 dígitos.",
    flowPick: "Elija una opción para continuar.",
    affirmFirst: (name) => (name ? `Mucho gusto, ${name}.` : ""),
    affirm: {
      phone: "Listo. Dennis ya puede llamarle.",
      gold: "Bien. Compramos joyas, chatarra y monedas de oro.",
      silver: "Muy bien. La plata es nuestra especialidad.",
      platinum: "Bien. Compramos platino y paladio.",
      coins: "Bien. Compramos monedas y lingotes.",
      dental: "Bien. Manejamos material dental y de rayos X.",
      industrial: "Bien. Trabajamos con talleres y plantas.",
      unsure: "No hay problema. Lo vemos juntos.",
      "amount-1": "Perfecto. Los lotes pequeños son bienvenidos.",
      "amount-2": "Perfecto. Manejamos ese tamaño.",
      "amount-3": "Perfecto. Manejamos volumen de negocio.",
      shop: "Bien. Dennis acordará una hora para su visita.",
      visit: "Bien. Dennis confirma los detalles en la llamada."
    },
    doneHeading: "Recibimos Su Solicitud",
    doneSteps: ["Dennis llama al número que nos dio.", "Usted le cuenta qué tiene.", "Él acuerda una hora para su visita o va a usted."],
    doneCall: "Llame al (281) 898-2719",
    doneNote: "Sin compromiso.",
    subject: () => "Solicitud de recogida de AG Refining",
    labels: ["Nombre", "Empresa", "Teléfono", "Correo electrónico", "Material", "Cantidad", "Ubicación", "Frecuencia", "Recogida preferida"],
    notProvided: "No indicado"
  }
}[formLocale];

const MATERIAL_GROUPS = [
  ["gold", ["gold"]],
  ["silver", ["scrap_silver", "silver_flatware", "jewelry_scrap"]],
  ["platinum", ["platinum"]],
  ["coins", ["silver_coins", "silver_bars"]],
  ["dental", ["dental_material", "xray_film"]],
  ["industrial", ["industrial_silver", "silver_flake", "laboratory_silver", "silver_solder", "silver_oxide_batteries"]],
  ["unsure", ["unknown"]]
];

function prefillReviewForm(form) {
  if (!form) return;
  const params = new URLSearchParams(window.location.search);
  const pickupDate = form.querySelector("[data-pickup-date]");
  if (pickupDate) {
    const today = new Date();
    const local = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    pickupDate.min = local;
  }
  const requestedMaterial = params.get("material")?.trim();
  if (requestedMaterial) {
    const tiles = Array.from(form.querySelectorAll("input[type='radio'][name='material']"));
    const group = MATERIAL_GROUPS.find(([, values]) => values.includes(requestedMaterial));
    const tileInput = group ? tiles.find((input) => input.dataset.tile === group[0]) : null;
    if (tileInput) {
      // Keep the exact material from the link (for example xray_film) on its tile.
      tileInput.value = requestedMaterial;
      tileInput.checked = true;
    }
  }
  ["intent", "frequency"].forEach((name) => {
    const field = form.elements.namedItem(name);
    const requested = params.get(name)?.trim();
    if (!field || !requested) return;
    if (field instanceof HTMLSelectElement) {
      const supported = Array.from(field.options).some((option) => option.value === requested);
      if (supported) field.value = requested;
      return;
    }
    if (field instanceof HTMLInputElement) field.value = requested.slice(0, field.maxLength > 0 ? field.maxLength : 120);
  });
}

function createSubmissionKey() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  const random = window.crypto?.getRandomValues
    ? Array.from(window.crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16)).join("")
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `web-${Date.now().toString(36)}-${random}`.slice(0, 100);
}

function readAttribution() {
  const allowed = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid"];
  const params = new URLSearchParams(window.location.search);
  let firstTouch = {};
  try {
    firstTouch = JSON.parse(window.sessionStorage.getItem("ag_first_touch") || "{}");
  } catch {
    firstTouch = {};
  }

  if (!firstTouch.landing_page) {
    firstTouch = {
      landing_page: window.location.href.slice(0, 1000),
      referrer: document.referrer.slice(0, 1000)
    };
    allowed.forEach((key) => {
      const value = params.get(key);
      if (value) firstTouch[key] = value.slice(0, 255);
    });
    try {
      window.sessionStorage.setItem("ag_first_touch", JSON.stringify(firstTouch));
    } catch {
      // Submissions still work when session storage is unavailable.
    }
  }

  return {
    ...firstTouch,
    submission_page: window.location.href.slice(0, 1000)
  };
}

readAttribution();

function fieldLabel(field) {
  return field.labels?.[0]?.textContent?.replace(/Required|Obligatorio/gi, "").trim() || field.name;
}

function validateReviewForm(form) {
  const issues = [];
  const fields = Array.from(form.elements).filter((field) => field.name && !field.disabled && field.type !== "hidden");

  const radioGroups = new Set();
  fields.forEach((field) => {
    field.removeAttribute("aria-invalid");
    if (field.name === "company_url") return;
    if (field.type === "radio") {
      // One calm prompt per tile question, worded from the question itself.
      if (radioGroups.has(field.name)) return;
      radioGroups.add(field.name);
      if (!field.checkValidity()) {
        const question = field.closest("fieldset")?.querySelector("legend")?.textContent?.trim() || field.name;
        issues.push({ field, message: formUi.choose(question) });
      }
      return;
    }
    if (!field.checkValidity()) {
      const message = field.validity.valueMissing
        ? formUi.required(fieldLabel(field))
        : field.validity.typeMismatch
          ? (field.name === "email" ? formUi.invalidEmail : formUi.invalidField(fieldLabel(field)))
          : field.validity.tooShort && field.name === "details"
            ? formUi.shortDetails
            : formUi.invalidField(fieldLabel(field));
      issues.push({ field, message });
      field.setAttribute("aria-invalid", "true");
    }
  });

  return issues;
}

function showFormIssues(form, issues) {
  const summary = form.querySelector("[data-form-errors]");
  if (!summary) return;
  if (!issues.length) {
    summary.hidden = true;
    summary.replaceChildren();
    return;
  }

  const heading = document.createElement("p");
  heading.textContent = formUi.errorHeading;
  const list = document.createElement("ul");
  issues.forEach(({ field, message }) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = `#${field.id}`;
    link.textContent = message;
    link.addEventListener("click", () => window.setTimeout(() => field.focus(), 0));
    item.append(link);
    list.append(item);
  });
  summary.replaceChildren(heading, list);
  summary.hidden = false;
  summary.focus();
}

function setFormStatus(form, message, state = "") {
  const status = form.querySelector("[data-form-status]");
  if (!status) return;
  status.textContent = message;
  if (state) status.dataset.state = state;
  else delete status.dataset.state;
}

// Calm confirmation: what happens next and one tap-to-call button.
// "confirmation" comes from /api/leads and carries the confirmation email's own lines, written from
// the visitor's answers. Without it (an older endpoint) the plain lines are shown.
function showFormDone(form, confirmation) {
  const matched = confirmation && typeof confirmation.heading === "string" && Array.isArray(confirmation.steps) && confirmation.steps.length
    ? confirmation : null;
  const panel = document.createElement("div");
  panel.className = "flow-done";
  panel.setAttribute("role", "status");
  panel.tabIndex = -1;
  // One gold line draws across, then the heading, the steps and the button rise in after it.
  const rule = document.createElement("span");
  rule.className = "flow-done-rule";
  rule.setAttribute("aria-hidden", "true");
  const heading = document.createElement("h3");
  heading.textContent = matched ? matched.heading : formUi.doneHeading;
  const thanks = document.createElement("p");
  thanks.className = "flow-done-thanks";
  thanks.textContent = matched && typeof matched.thanks === "string" ? matched.thanks : "";
  const list = document.createElement("ol");
  if (matched?.nextTitle) list.setAttribute("aria-label", matched.nextTitle);
  (matched ? matched.steps : formUi.doneSteps).forEach((text) => {
    const item = document.createElement("li");
    item.textContent = text;
    list.append(item);
  });
  const call = document.createElement("a");
  call.className = "button button-primary";
  call.href = "tel:+12818982719";
  call.textContent = formUi.doneCall;
  const note = document.createElement("p");
  note.className = "flow-reassure";
  note.textContent = formUi.doneNote;
  panel.append(rule, heading, ...(thanks.textContent ? [thanks] : []), list, call, note);
  const bar = form.querySelector("[data-flow-bar]");
  if (bar) bar.style.setProperty("--flow-fill", "1");
  form.querySelector("[data-flow-progress]")?.setAttribute("aria-valuenow", "100");
  form.dataset.flowDone = "true";
  clearFlowStore();
  form.querySelectorAll(".flow-step, [data-flow-nav], [data-flow-affirm]").forEach((element) => { element.hidden = true; });
  // The card has its own call button; the "Or call" link under the form would be a second one.
  document.querySelectorAll(".flow-call").forEach((element) => { element.hidden = true; });
  form.append(panel);
  panel.focus();
}

// Step-by-step flow: one question per screen. Without this script the form is a plain stacked form.
const FLOW_STORE = "ag-pickup-flow-v1";
const FLOW_KEEP_MS = 14 * 24 * 60 * 60 * 1000;
const FLOW_TRANSITION_MS = 400;

function readFlowStore() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(FLOW_STORE) || "null");
    if (!saved || typeof saved !== "object" || saved.locale !== formLocale) return null;
    if (!Number.isFinite(saved.savedAt) || Date.now() - saved.savedAt > FLOW_KEEP_MS) return null;
    return saved;
  } catch {
    return null;
  }
}

function clearFlowStore() {
  try { window.localStorage.removeItem(FLOW_STORE); } catch { /* storage can be blocked; the form still works */ }
}

// Strict US phone: digits only, ten of them, shown as (281) 898-2719 while typing.
function phoneDigits(value) {
  let digits = String(value || "").replace(/\D/g, "");
  // Drop a leading country code: +1 or 1.
  if (digits.length > 10 && digits.startsWith("1")) digits = digits.slice(1);
  else if (digits.startsWith("1")) digits = digits.slice(1);
  return digits.slice(0, 10);
}

function formatPhone(digits) {
  if (digits.length === 0) return "";
  if (digits.length < 3) return `(${digits}`;
  if (digits.length === 3) return `(${digits}) `;
  if (digits.length < 7) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

// Complete and plausible: ten digits, area code and exchange both starting 2 to 9.
function validPhone(value) {
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(phoneDigits(value));
}

function bindPhoneInput(input) {
  if (!input || input.dataset.phoneBound) return;
  input.dataset.phoneBound = "1";
  let deleting = false;
  const apply = () => {
    const before = input.value;
    // Backspacing over the ") " after the area code must not put it straight back.
    if (deleting && phoneDigits(before).length <= 3) {
      const digits = phoneDigits(before);
      input.value = digits ? `(${digits}` : "";
      return;
    }
    const caret = input.selectionStart ?? before.length;
    const digitsBeforeCaret = before.slice(0, caret).replace(/\D/g, "").length;
    const formatted = formatPhone(phoneDigits(before));
    if (formatted === before) return;
    input.value = formatted;
    // Keep the cursor after the same digit it was after before formatting.
    let position = 0;
    let seen = 0;
    while (position < formatted.length && seen < digitsBeforeCaret) {
      if (/\d/.test(formatted[position])) seen += 1;
      position += 1;
    }
    if (digitsBeforeCaret >= formatted.replace(/\D/g, "").length) position = formatted.length;
    try { input.setSelectionRange(position, position); } catch { /* some keyboards do not allow it */ }
  };
  input.addEventListener("beforeinput", (event) => {
    deleting = String(event.inputType || "").startsWith("delete");
    // Block anything that is not a digit; pasted text is cleaned by the input handler.
    if (event.inputType === "insertText" && event.data && /\D/.test(event.data)) event.preventDefault();
  });
  input.addEventListener("input", apply);
  apply();
}

// Quiet interface sounds, built with Web Audio: a soft tick on Next, a fuller chime on submit.
// They only ever play after a tap or key press, stay silent under reduced motion, follow the phone's
// silent switch until the first tap (after it they play like a video with sound), and any failure is swallowed.
let soundAllowed = false;
const flowSound = (() => {
  let context = null;
  let unlocked = false;
  let bell = [];
  let keyNoise = null;
  const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function ready() {
    if (quiet()) return null;
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      if (!context) context = new AudioCtor();
      if (context.state !== "running") context.resume().catch(() => {});
      return context;
    } catch {
      return null;
    }
  }
  // iPhone Safari only starts an audio context from inside a tap, click or key press. A context made
  // or resumed later (a timer, a scroll) stays suspended and nothing is heard. So the first gesture
  // on the page makes the context, resumes it and plays one silent sample to open it.
  function unlock() {
    soundAllowed = true;
    try {
      // Play like a video with sound does, so the ringer switch on an iPhone does not silence it.
      try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch { /* not every browser has it */ }
      const audio = ready();
      if (!audio || (unlocked && audio.state === "running")) return;
      const source = audio.createBufferSource();
      source.buffer = audio.createBuffer(1, 1, 22050);
      source.connect(audio.destination);
      source.start(0);
      unlocked = true;
    } catch { /* sound is optional */ }
  }
  function tone(audio, { frequency, start, length, peak, type = "sine", glide = 0 }) {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const at = audio.currentTime + start;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    if (glide) oscillator.frequency.exponentialRampToValueAtTime(frequency * glide, at + length);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(at);
    oscillator.stop(at + length + 0.02);
    return gain;
  }
  return {
    tick() {
      try {
        const audio = ready();
        if (audio) tone(audio, { frequency: 1250, start: 0, length: 0.07, peak: 0.035, type: "triangle", glide: 0.7 });
      } catch { /* sound is optional */ }
    },
    // One soft key for a typed letter in the steps: a very short, quiet breath of filtered noise
    // with a low tap under it. The pitch and the loudness wander a little so it never sounds like
    // a machine. It follows the same rule as the bells: nothing before the first tap or key press.
    key() {
      try {
        if (!soundAllowed) return;
        const audio = ready();
        if (!audio || audio.state !== "running") return;
        if (!keyNoise) {
          keyNoise = audio.createBuffer(1, Math.round(audio.sampleRate * 0.03), audio.sampleRate);
          const data = keyNoise.getChannelData(0);
          for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
        }
        const at = audio.currentTime;
        const loud = 0.014 + Math.random() * 0.008;
        const source = audio.createBufferSource();
        const filter = audio.createBiquadFilter();
        const gain = audio.createGain();
        source.buffer = keyNoise;
        source.playbackRate.value = 0.85 + Math.random() * 0.3;
        filter.type = "bandpass";
        filter.frequency.value = 1700 + Math.random() * 900;
        filter.Q.value = 0.9;
        gain.gain.setValueAtTime(loud, at);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.035);
        source.connect(filter).connect(gain).connect(audio.destination);
        source.start(at);
        tone(audio, { frequency: 170 + Math.random() * 50, start: 0, length: 0.03, peak: loud * 0.5, glide: 0.7 });
      } catch { /* sound is optional */ }
    },
    // One soft bell per step, each a note higher than the last. Browsers only allow sound after the
    // visitor has tapped or pressed a key on the page, so before that the steps arrive in silence.
    ding(step) {
      try {
        if (!soundAllowed) return;
        const audio = ready();
        if (!audio) return;
        this.hush();                               // one bell at a time: the last one fades as the next begins
        const note = [783.99, 987.77, 1174.66, 1567.98][Math.min(step, 3)];
        bell = [
          tone(audio, { frequency: note, start: 0, length: 0.55, peak: 0.06 }),
          tone(audio, { frequency: note * 2, start: 0, length: 0.3, peak: 0.018 })
        ];
      } catch { /* sound is optional */ }
    },
    hush() {
      try {
        if (!context) return;
        bell.forEach((gain) => {
          gain.gain.cancelScheduledValues(context.currentTime);
          gain.gain.setTargetAtTime(0.0001, context.currentTime, 0.015);
        });
        bell = [];
      } catch { /* sound is optional */ }
    },
    unlock,
    get open() { return unlocked && !!context && context.state === "running"; },
    chime() {
      try {
        const audio = ready();
        if (!audio) return;
        tone(audio, { frequency: 659.25, start: 0, length: 0.5, peak: 0.05 });
        tone(audio, { frequency: 987.77, start: 0.11, length: 0.7, peak: 0.045 });
      } catch { /* sound is optional */ }
    }
  };
})();
// The first gesture anywhere on the page opens the sound. The listeners come off once the context
// is running; a gesture the browser does not count (a pointerdown on an iPhone) leaves them on for
// the touchend or click that follows.
const soundGestures = ["pointerdown", "touchend", "click", "keydown"];
function openSoundOnGesture() {
  flowSound.unlock();
  window.setTimeout(() => {
    if (flowSound.open) soundGestures.forEach((type) => document.removeEventListener(type, openSoundOnGesture, true));
  }, 0);
}
soundGestures.forEach((type) => document.addEventListener(type, openSoundOnGesture, { capture: true, passive: true }));

// Standalone portal: the page is locked to the visible screen and never scrolls. The keyboard
// must never make the layout work frame by frame, so the two jobs are kept apart:
// - "Typing" comes from focus, not from the viewport. On a touch screen a focused field moves the
//   card to the top of the screen once (a short transform), where the keyboard cannot cover it.
// - The portal's height follows the visible screen only after the viewport has stopped moving, and
//   only when the number really changed. With the card already at the top, that changes nothing
//   the visitor can see.
function lockPortal(portal) {
  if (!portal) return;
  const root = document.documentElement;
  root.classList.add("portal-locked");
  const viewport = window.visualViewport;
  const card = portal.querySelector(".portal-card");
  const touch = window.matchMedia("(hover: none) and (pointer: coarse)");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const isField = (node) => node?.matches?.("input:not([type=radio]):not([type=checkbox]):not([type=hidden]), textarea") ?? false;
  let typing = false;
  let height = -1;
  let top = -1;
  let settle = 0;
  let glide = null;
  const write = (nextHeight, nextTop) => {
    if (nextHeight !== height) { height = nextHeight; root.style.setProperty("--portal-height", `${height}px`); }
    if (nextTop !== top) { top = nextTop; root.style.setProperty("--portal-top", `${top}px`); }
  };
  const fit = () => {
    settle = 0;
    write(Math.round(viewport ? viewport.height : window.innerHeight), Math.round(viewport ? viewport.offsetTop : 0));
    if (!typing && window.scrollY !== 0) window.scrollTo(0, 0);
  };
  // The viewport is moving (keyboard, toolbar, rotation): wait until it has stopped, then fit once.
  const queue = () => {
    window.clearTimeout(settle);
    settle = window.setTimeout(fit, 160);
  };
  const setTyping = (on) => {
    if (on === typing) return;
    const before = card ? card.getBoundingClientRect().top : 0;
    typing = on;
    portal.classList.toggle("is-typing", on);
    // The keyboard is leaving: the portal takes the full screen back now, so the card can return
    // to the middle in one move.
    if (!on) { window.clearTimeout(settle); settle = 0; write(Math.round(window.innerHeight), 0); }
    if (!card || still.matches || typeof card.animate !== "function") return;
    const shift = before - card.getBoundingClientRect().top;
    if (Math.abs(shift) < 2) return;
    glide?.cancel();
    glide = card.animate(
      [{ transform: `translate3d(0, ${shift}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
      { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  };
  portal.addEventListener("focusin", (event) => { if (touch.matches && isField(event.target)) setTyping(true); });
  // Moving from one field to the next is not leaving, so look again once focus has landed.
  portal.addEventListener("focusout", () => window.setTimeout(() => { if (!isField(document.activeElement)) setTyping(false); }, 0));
  fit();
  viewport?.addEventListener("resize", queue, { passive: true });
  viewport?.addEventListener("scroll", queue, { passive: true });
  window.addEventListener("orientationchange", () => window.setTimeout(fit, 250));
}

// One-question-per-screen flow. Without this script the form is a plain stacked form.
// Answers are kept in this browser so a returning visitor resumes where they stopped. Once a valid
// phone is in, an unfinished lead is posted so the shop can call people who stop part way.
function initializeFormFlow(form) {
  const steps = Array.from(form.querySelectorAll("[data-flow-step]"));
  const progress = form.querySelector("[data-flow-progress]");
  const bar = form.querySelector("[data-flow-bar]");
  const affirm = form.querySelector("[data-flow-affirm]");
  const nav = form.querySelector("[data-flow-nav]");
  const back = form.querySelector("[data-flow-back]");
  const next = form.querySelector("[data-flow-next]");
  const stage = form.querySelector("[data-flow-stage]");
  const sessionField = form.elements.namedItem("submission_key");
  if (steps.length < 2 || !progress || !bar || !nav || !back || !next) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const names = steps.map((step) => step.dataset.flowStep);
  const phoneIndex = names.indexOf("phone");
  const last = steps.length - 1;
  const typedSelector = "input[type='text'], input[type='tel'], input[type='email']";
  // The spam trap is a text field too; it is never one of the visitor's answers.
  const textInputs = (step) => Array.from(step.querySelectorAll(typedSelector)).filter((input) => input.name !== "company_url");
  const textInput = (step) => textInputs(step)[0];
  const phoneInput = form.elements.namedItem("phone");
  let current = 0;
  let furthest = 0;
  let partialSent = false;
  let leftSent = false;
  let leaveTimer = 0;

  bindPhoneInput(phoneInput);

  // The answers pick the path. Dental and industrial material is business volume, so that question
  // is not asked. The business name is asked only of a business. A few pieces come to the shop, so
  // the how-to-sell question is not asked either. A screen that is not asked gets its answer set here.
  const pickedTile = (name) => form.querySelector(`input[name='${name}']:checked`)?.dataset.tile || "";
  const setTile = (name, tile) => {
    const input = form.querySelector(`input[name='${name}'][data-tile='${tile}']`);
    if (input && !input.checked) input.checked = true;
  };
  function isBusiness() {
    return ["dental", "industrial"].includes(pickedTile("material")) || pickedTile("quantity") === "amount-3";
  }
  function asked(index) {
    const name = names[index];
    if (name === "quantity") return !["dental", "industrial"].includes(pickedTile("material"));
    if (name === "business") return isBusiness();
    if (name === "location") return pickedTile("quantity") !== "amount-1";
    return true;
  }
  function settle() {
    if (["dental", "industrial"].includes(pickedTile("material"))) setTile("quantity", "amount-3");
    if (pickedTile("quantity") === "amount-1") setTile("location", "shop");
    const business = form.elements.namedItem("business");
    if (business && !isBusiness()) business.value = "";
  }
  function step(from, by) {
    let index = from + by;
    while (index > 0 && index < last && !asked(index)) index += by;
    return Math.max(0, Math.min(last, index));
  }

  function stepProblem(index) {
    const step = steps[index];
    const inputs = textInputs(step);
    if (!inputs.length) return step.querySelector("input[type='radio']:checked") ? "" : formUi.flowPick;
    for (const input of inputs) {
      const value = input.value.trim();
      if (input.name === "phone") { if (!validPhone(value)) return formUi.flowPhone; }
      else if (input.name === "email") { if (value && !input.checkValidity()) return formUi.invalidEmail; }
      else if (input.name === "business") continue;
      else if (!value) return formUi.flowBlank;
    }
    return "";
  }

  function reward(index) {
    const step = steps[index];
    if (!step) return "";
    const picked = step.querySelector("input[type='radio']:checked");
    if (picked) return formUi.affirm[picked.dataset.tile] || "";
    if (names[index] === "name") return formUi.affirmFirst(form.elements.namedItem("first_name")?.value.trim() || "");
    return formUi.affirm[names[index]] || "";
  }

  // The phone screen only lets Next through once the number is complete.
  function syncNext() {
    const blocked = names[current] === "phone" && !validPhone(phoneInput?.value);
    next.disabled = blocked;
    next.setAttribute("aria-disabled", String(blocked));
  }

  function save() {
    try {
      const values = {};
      ["first_name", "last_name", "phone", "email", "business"].forEach((name) => { values[name] = form.elements.namedItem(name)?.value || ""; });
      ["material", "quantity", "location"].forEach((name) => { values[name] = form.querySelector(`input[name='${name}']:checked`)?.value || ""; });
      window.localStorage.setItem(FLOW_STORE, JSON.stringify({
        values, stepName: names[current], furthestName: names[furthest], partialSent, leftSent,
        session: sessionField?.value || "", locale: formLocale, savedAt: Date.now()
      }));
    } catch { /* storage can be blocked; the form still works */ }
  }

  function restore() {
    const saved = readFlowStore();
    if (!saved) return;
    const values = saved.values || {};
    ["first_name", "last_name", "phone", "email", "business"].forEach((name) => {
      const field = form.elements.namedItem(name);
      if (field && typeof values[name] === "string" && !field.value) field.value = values[name].slice(0, 254);
    });
    if (phoneInput) phoneInput.value = formatPhone(phoneDigits(phoneInput.value));
    if (!form.querySelector("input[name='material']:checked") && values.material) {
      const group = MATERIAL_GROUPS.find(([, list]) => list.includes(values.material));
      const tile = group && form.querySelector(`input[name='material'][data-tile='${group[0]}']`);
      if (tile) { tile.value = values.material; tile.checked = true; }
    }
    ["quantity", "location"].forEach((name) => {
      const match = Array.from(form.querySelectorAll(`input[name='${name}']`)).find((input) => input.value === values[name]);
      if (match) match.checked = true;
    });
    if (sessionField && typeof saved.session === "string" && saved.session) sessionField.value = saved.session.slice(0, 100);
    partialSent = Boolean(saved.partialSent);
    leftSent = Boolean(saved.leftSent);
    // Screens are remembered by name, so a saved visit still resumes correctly if the order changes.
    furthest = Math.max(0, names.indexOf(saved.furthestName));
    current = Math.max(0, names.indexOf(saved.stepName));
    // Never resume past a screen that still needs an answer.
    settle();
    for (let index = 0; index < current; index += 1) {
      if (asked(index) && stepProblem(index)) { current = index; break; }
    }
    if (!asked(current)) current = step(current, 1);
    furthest = Math.max(furthest, current);
  }

  function post(status, { beacon = false } = {}) {
    const payload = { ...formPayload(form), lead_status: status, lead_step: names[furthest] };
    const body = JSON.stringify(payload);
    if (beacon && navigator.sendBeacon) {
      navigator.sendBeacon(form.action, new Blob([body], { type: "application/json" }));
      return;
    }
    fetch(form.action, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body,
      credentials: "same-origin",
      keepalive: true
    }).catch(() => {});
  }

  function show(index, { focus = true, direction = "forward", message } = {}) {
    const previous = current;
    // The height the question area has now, before anything changes, so it can ease to the next one.
    const fromHeight = stage ? stage.getBoundingClientRect().height : 0;
    current = Math.max(0, Math.min(last, index));
    furthest = Math.max(furthest, current);
    window.clearTimeout(leaveTimer);
    if (stage) { stage.classList.remove("is-sizing"); stage.style.height = ""; }
    const animate = !reduced && focus && previous !== current;
    steps.forEach((step, stepIndex) => {
      step.classList.remove("is-entering", "is-entering-back", "is-leaving", "is-leaving-back");
      step.removeAttribute("aria-hidden");
      // The outgoing screen stays for the length of the transition, then goes.
      step.hidden = stepIndex !== current && !(animate && stepIndex === previous);
    });
    if (animate) {
      const leaving = steps[previous];
      const goingBack = direction === "back";
      leaving.setAttribute("aria-hidden", "true");
      leaving.classList.add(goingBack ? "is-leaving-back" : "is-leaving");
      // Restart the entrance animation on the new screen.
      void steps[current].offsetWidth;
      steps[current].classList.add(goingBack ? "is-entering-back" : "is-entering");
      // The question area eases from the old screen's height to the new one's instead of snapping.
      const toHeight = steps[current].getBoundingClientRect().height;
      if (stage && fromHeight > 0 && Math.abs(toHeight - fromHeight) > 1) {
        stage.style.height = `${fromHeight}px`;
        void stage.offsetHeight;
        stage.classList.add("is-sizing");
        stage.style.height = `${toHeight}px`;
      }
      leaveTimer = window.setTimeout(() => {
        leaving.hidden = true;
        leaving.classList.remove("is-leaving", "is-leaving-back");
        leaving.removeAttribute("aria-hidden");
        steps[current].classList.remove("is-entering", "is-entering-back");
        if (stage) { stage.classList.remove("is-sizing"); stage.style.height = ""; }
      }, FLOW_TRANSITION_MS + 40);
    }
    const percent = Math.round(((current + 1) / (steps.length + 1)) * 100);
    bar.style.setProperty("--flow-fill", String(percent / 100));
    progress.setAttribute("aria-valuenow", String(percent));
    const line = message ?? (current > 0 ? reward(step(current, -1)) : "");
    const lineChanged = affirm.textContent !== line;
    affirm.textContent = line;
    affirm.hidden = !line;
    delete affirm.dataset.state;
    // A new line fades up; the same line stays put.
    if (animate && line && lineChanged) { affirm.classList.remove("is-fresh"); void affirm.offsetWidth; affirm.classList.add("is-fresh"); }
    nav.hidden = false;
    back.hidden = current === 0;
    next.hidden = current === last;
    syncNext();
    if (focus) {
      const input = textInputs(steps[current]).find((field) => !field.value.trim()) || textInput(steps[current]);
      (input || steps[current].querySelector("legend"))?.focus({ preventScroll: true });
      // In the locked portal the question area goes back to its top; outside it, each new question
      // starts just under the header.
      const scroller = form.closest(".portal-body");
      if (document.documentElement.classList.contains("portal-locked")) {
        // With the keyboard up the phone does its own scrolling to the field, so no glide then.
        const keyboardUp = scroller?.closest(".portal")?.classList.contains("is-typing");
        if (scroller && scroller.scrollTop > 0) scroller.scrollTo({ top: 0, behavior: reduced || keyboardUp ? "auto" : "smooth" });
      } else {
        const anchor = form.closest("[id]") || form;
        const top = anchor.getBoundingClientRect().top;
        if (top < 0 || top > window.innerHeight * 0.4) anchor.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      }
    }
    save();
  }

  function advance() {
    const problem = stepProblem(current);
    if (problem) {
      affirm.textContent = problem;
      affirm.hidden = false;
      affirm.dataset.state = "prompt";
      const inputs = textInputs(steps[current]);
      (inputs.find((field) => !field.value.trim()) || inputs[0])?.focus({ preventScroll: true });
      return;
    }
    if (current === last) return;
    const leaving = current;
    flowSound.tick();
    settle();
    show(step(current, 1));
    if (phoneIndex >= 0 && leaving >= phoneIndex) {
      // First valid phone: one partial lead. After that, quiet progress updates for the same session.
      post(partialSent ? "progress" : "partial");
      partialSent = true;
      save();
    }
  }

  form.dataset.flow = "ready";
  progress.hidden = false;
  lockPortal(form.closest("[data-portal]"));
  restore();
  show(current, { focus: false });
  if (form.closest("[data-portal]") && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    // With a mouse and keyboard the cursor starts in the question. On a phone it waits for a tap,
    // so the first screen opens calm and uncrowded.
    const focusFirst = () => window.setTimeout(() => {
      const inputs = textInputs(steps[current]);
      (inputs.find((field) => !field.value.trim()) || inputs[0])?.focus({ preventScroll: true });
    }, 60);
    if (document.readyState === "complete") focusFirst();
    else window.addEventListener("load", focusFirst, { once: true });
  }

  steps.forEach((step, index) => {
    step.addEventListener("input", () => { syncNext(); save(); });
    step.addEventListener("change", save);
    // A tap or click on a tile moves on by itself. Keyboard choices use Next, so arrow keys never jump ahead.
    step.addEventListener("click", (event) => {
      const input = event.target.closest("input[type='radio']");
      if (!input || event.detail === 0 || index === last || index !== current) return;
      window.setTimeout(advance, reduced ? 0 : 160);
    });
  });
  next.addEventListener("click", advance);
  // Enter moves on: to the next field on the same screen first, then to the next screen.
  form.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing || !event.target.matches?.(typedSelector)) return;
    const inputs = textInputs(steps[current]);
    const position = inputs.indexOf(event.target);
    if (position >= 0 && position < inputs.length - 1) {
      event.preventDefault();
      inputs[position + 1].focus({ preventScroll: true });
      return;
    }
    if (current === last && !stepProblem(current)) return;
    event.preventDefault();
    advance();
  });
  back.addEventListener("click", () => show(step(current, -1), { direction: "back" }));
  // Only the last screen submits.
  form.addEventListener("submit", (event) => {
    if (form.dataset.flowDone === "true") return;
    const problem = stepProblem(current);
    if (current < last || problem) {
      event.preventDefault();
      event.stopImmediatePropagation();
      advance();
    }
  }, true);
  // Leaving the page part way: one last update so the shop knows how far this person got.
  window.addEventListener("pagehide", () => {
    // Only when there is something new to tell: an answer beyond the phone number.
    const answeredMore = Boolean(form.querySelector("input[name='material']:checked"));
    if (!partialSent || leftSent || form.dataset.flowDone === "true" || !answeredMore) return;
    leftSent = true;
    save();
    post("left", { beacon: true });
  });
  form.flowShowField = (field) => {
    const index = steps.indexOf(field?.closest?.("[data-flow-step]"));
    if (index >= 0 && index !== current) show(index, { focus: false, direction: "back" });
  };
}

function formPayload(form) {
  const data = new FormData(form);
  return {
    name: String(data.get("name") || "").trim() || [data.get("first_name"), data.get("last_name")].map((part) => String(part || "").trim()).filter(Boolean).join(" "),
    first_name: String(data.get("first_name") || "").trim(),
    last_name: String(data.get("last_name") || "").trim(),
    lead_status: "complete",
    business: String(data.get("business") || "").trim(),
    phone: String(data.get("phone") || "").trim(),
    email: String(data.get("email") || "").trim(),
    intent: String(data.get("intent") || "pickup").trim(),
    material: String(data.get("material") || "").trim(),
    quantity: String(data.get("quantity") || "").trim(),
    location: String(data.get("location") || "").trim(),
    frequency: String(data.get("frequency") || "unknown").trim(),
    preferred_contact: String(data.get("preferred_contact") || "phone").trim(),
    details: String(data.get("details") || "").trim(),
    pickup_date: String(data.get("pickup_date") || "").trim(),
    pickup_window: String(data.get("pickup_window") || "any").trim(),
    company_url: String(data.get("company_url") || "").trim(),
    form_started: String(data.get("form_started") || ""),
    submission_key: String(data.get("submission_key") || ""),
    locale: String(data.get("locale") || formLocale),
    turnstile_token: String(data.get("cf-turnstile-response") || ""),
    attribution: readAttribution()
  };
}

function fallbackMailto(payload, recipient) {
  const subject = formUi.subject(payload.intent);
  const values = [
    payload.name,
    payload.business || formUi.notProvided,
    payload.phone,
    payload.email,
    payload.material.replaceAll("_", " "),
    payload.quantity || formUi.notProvided,
    payload.location,
    payload.frequency.replaceAll("_", " "),
    [payload.pickup_date, payload.pickup_window === "any" ? "" : payload.pickup_window].filter(Boolean).join(" ") || formUi.notProvided
  ];
  const body = [
    ...formUi.labels.map((label, index) => `${label}: ${values[index]}`),
    "",
    payload.details
  ].join("\n");
  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function showDeliveryFallback(form, message, recipient, payload) {
  const status = form.querySelector("[data-form-status]");
  if (!status) return;
  const text = document.createElement("span");
  text.textContent = `${message} `;
  const link = document.createElement("a");
  link.href = fallbackMailto(payload, recipient);
  link.textContent = formUi.emailDetails;
  status.replaceChildren(text, link);
  status.dataset.state = "error";
}

if (reviewForm) {
  prefillReviewForm(reviewForm);
  const started = reviewForm.elements.namedItem("form_started");
  const submissionKey = reviewForm.elements.namedItem("submission_key");
  if (started) started.value = String(Date.now());
  if (submissionKey) submissionKey.value = createSubmissionKey();
  initializeFormFlow(reviewForm);

  reviewForm.addEventListener("input", (event) => {
    event.target.removeAttribute?.("aria-invalid");
  });

  reviewForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const issues = validateReviewForm(form);
    if (issues.length) form.flowShowField?.(issues[0].field);
    showFormIssues(form, issues);
    if (issues.length) return;

    const button = form.querySelector("[data-submit-button]");
    const originalButtonMarkup = button?.innerHTML;
    if (button) {
      button.disabled = true;
      button.textContent = formUi.sendingButton;
    }
    form.setAttribute("aria-busy", "true");
    setFormStatus(form, formUi.sendingStatus);

    const payload = formPayload(form);
    let responseErrorMessage = "";
    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify(payload),
        credentials: "same-origin"
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (result.fields && typeof result.fields === "object") {
          const serverIssues = Object.entries(result.fields).flatMap(([name, message]) => {
            const field = form.elements.namedItem(name);
            if (!field || typeof message !== "string") return [];
            field.setAttribute("aria-invalid", "true");
            return [{ field, message }];
          });
          if (serverIssues.length) showFormIssues(form, serverIssues);
        }
        if (result.fallback_email) {
          showDeliveryFallback(
            form,
            result.message || formUi.networkError,
            result.fallback_email,
            payload
          );
          return;
        }
        responseErrorMessage = typeof result.message === "string" && result.message
          ? result.message
          : formUi.networkError;
        throw new Error("Lead request failed");
      }

      form.reset();
      if (started) started.value = String(Date.now());
      if (submissionKey) submissionKey.value = createSubmissionKey();
      window.turnstile?.reset?.();
      showFormIssues(form, []);
      setFormStatus(form, "");
      flowSound.chime();
      showFormDone(form, result.confirmation);
    } catch {
      setFormStatus(form, responseErrorMessage || formUi.networkError, "error");
    } finally {
      form.removeAttribute("aria-busy");
      if (button) {
        button.disabled = false;
        button.innerHTML = originalButtonMarkup || formUi.submit;
      }
    }
  });

  reviewForm.noValidate = true;
  reviewForm.dataset.enhanced = "true";
}

// Get Directions opens the visitor's own maps app: Apple Maps on iPhone, iPad and Mac, a geo: link on
// Android, and Google Maps (the link already in the page) everywhere else.
function directionsHref(link) {
  const destination = link.dataset.destination || "";
  const place = link.dataset.place || "";
  if (!destination) return "";
  const agent = navigator.userAgent || "";
  const apple = /iPhone|iPad|iPod|Macintosh/.test(agent);
  if (apple) return `https://maps.apple.com/?daddr=${encodeURIComponent(destination)}&q=${encodeURIComponent(place || destination)}`;
  if (/Android/.test(agent)) return `geo:0,0?q=${encodeURIComponent(`${place ? `${place}, ` : ""}${destination}`)}`;
  return "";
}

document.querySelectorAll("[data-directions]").forEach((link) => {
  const href = directionsHref(link);
  if (!href) return;
  link.href = href;
  if (href.startsWith("geo:")) link.removeAttribute("target");
});

// A pickup call to action on the page that already holds the form scrolls to it instead of reloading.
document.addEventListener("click", (event) => {
  const link = event.target.closest?.("a[href*='#']");
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  let url;
  try { url = new URL(link.href, window.location.href); } catch { return; }
  const samePath = url.origin === window.location.origin && url.pathname.replace(/\/$/, "") === window.location.pathname.replace(/\/$/, "");
  if (!samePath || url.hash.length < 2) return;
  const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
  if (!target || !target.querySelector("[data-review-form]")) return;
  event.preventDefault();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  window.history.replaceState(null, "", url.hash);
  const material = url.searchParams.get("material");
  const field = target.querySelector("select[name='material']");
  if (material && field && Array.from(field.options).some((option) => option.value === material)) field.value = material;
});

// What We Buy in the menu: the list slides open and shut. The height it opens to is measured from the
// list itself, so the motion is the same length whatever the screen.
(() => {
  const root = document.querySelector("[data-materials-disclosure]");
  const panel = root?.querySelector("[data-materials-panel]");
  if (!root || !panel) return;
  const measure = () => { if (panel.scrollHeight > 0) panel.style.setProperty("--materials-h", `${panel.scrollHeight + 24}px`); };
  ["pointerenter", "pointerdown", "focusin"].forEach((type) => root.addEventListener(type, measure, true));
  window.addEventListener("resize", measure, { passive: true });
})();
