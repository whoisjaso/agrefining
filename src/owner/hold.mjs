// The dialog owns this gesture. A click alone (including a synthesized click) never confirms.
export function confirmHold(dialog, confirm, cancel) {
  const button = dialog.querySelector("#holdConfirm");
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let active = null, timer;
  function reset() {
    clearTimeout(timer);
    active = null;
    button.classList.remove("holding");
  }
  function finish(accepted) {
    if (!dialog.open) return;
    reset();
    listeners.abort();
    dialog.close();
    if (accepted) confirm();
    else cancel();
  }
  function begin(source) {
    if (active !== null) return;
    active = source;
    button.classList.add("holding");
    timer = setTimeout(() => {
      if (dialog.open && button.isConnected && !document.hidden) finish(true);
      else reset();
    }, 1000);
  }
  // A completed hold removes this dialog before the finger lifts. Suppress
  // the compatibility click so it cannot pick a metal underneath the finger.
  button.addEventListener("touchstart", e => e.preventDefault(), { ...options, passive: false });
  button.oncontextmenu = e => e.preventDefault();
  button.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || active !== null) return;
    button.setPointerCapture(e.pointerId);
    begin(e.pointerId);
  };
  button.onpointermove = e => {
    if (active !== e.pointerId) return;
    const r = button.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) reset();
  };
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = e => {
    if (active === e.pointerId) reset();
  };
  button.onkeydown = e => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (!e.repeat) begin(e.key);
  };
  button.onkeyup = e => { if (active === e.key) reset(); };
  button.onblur = reset;
  window.addEventListener("blur", reset, options);
  document.addEventListener("visibilitychange", reset, options);
  window.addEventListener("hashchange", () => finish(false), options);
  dialog.oncancel = e => { e.preventDefault(); finish(false); };
  dialog.querySelector("#addEmail").onclick = () => finish(false);
  dialog.showModal();
}
