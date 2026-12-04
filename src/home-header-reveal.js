// Home page header. Over the film it is transparent with white ink (State A); once the film has
// scrolled away it is the solid paper bar every other page starts with (State B). The last 160px
// of the film's scroll ramp one into the other through --hdr-progress (0 to 1) on the header.
// Without this script, or with reduced motion, the header is simply State B.
(() => {
  const root = document.documentElement;
  const header = document.querySelector("[data-site-header]");
  const hero = document.querySelector(".atelier-hero");
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const RAMP = 160;
  let frame = 0;
  let last = -1;

  if (!header || !hero || reducedMotion?.matches) {
    root.classList.remove("hdr-live");
    root.classList.add("home-header-solid");
    return;
  }

  const update = () => {
    frame = 0;
    const solidHeight = window.innerWidth < 768 ? 56 : 64;
    const remaining = hero.getBoundingClientRect().bottom - solidHeight;
    const progress = Math.max(0, Math.min(1, 1 - remaining / RAMP));
    if (progress === last) return;
    last = progress;
    header.style.setProperty("--hdr-progress", progress.toFixed(3));
    root.classList.toggle("home-header-solid", progress >= 1);
    root.classList.toggle("home-header-ink", progress >= 0.3);
  };
  const requestUpdate = () => {
    if (!frame) frame = window.requestAnimationFrame(update);
  };

  root.classList.add("hdr-live");
  update();
  window.addEventListener("scroll", requestUpdate, { passive: true });
  window.addEventListener("resize", requestUpdate, { passive: true });
  window.addEventListener("pagehide", () => {
    window.removeEventListener("scroll", requestUpdate);
    window.removeEventListener("resize", requestUpdate);
    if (frame) window.cancelAnimationFrame(frame);
  }, { once: true });
})();
