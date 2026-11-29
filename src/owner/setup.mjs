/* AG Refining owner dashboard: My Numbers, as a short walkthrough.
   One question to a page, a big picture, a few words, big taps. No settings screen.
   He answers "what do you pay" and "what does the refiner pay you" for an item; everything else is worked out from that
   by the Buy Desk engine, exactly, and the sale just shows him the right numbers.

   Built to favor him:
   - An answer that would lose money (he pays as much as, or more than, the refiner pays him) is stopped on the spot.
   - Nothing is saved until he reaches the end, so a half-finished run changes nothing.
   - Small-sale warnings and big-lot numbers are yes or no questions, off unless he says yes. */
import { exampleFor, bandUnit, bandRates, startingMargins, UNIT_WORD, CUT_STEP, FLOOR_STEP, FLOOR_MAX } from "./margins.mjs";

const pct = (v) => `${Math.round(v * 1000) / 10}%`;
const near = (center, offsets) => [...new Set(offsets.map((o) => Math.round((center + o) * 100) / 100))].filter((v) => v > 0 && v <= 1);
// The four big choices sit around the item's starting number: 70 / 75 / 80 / 85 for sterling.
export const payChoices = (m) => near(m.payout, [-0.1, -0.05, 0, 0.05]);
export const backChoices = (m) => near(m.recovery, [-0.05, -0.02, 0, 0.03]);
export const bigLotChoices = (pay, back) => near(pay, [0.02, 0.05, 0.08]).filter((v) => v < back);
export const FLOOR_CHOICES = [10, 20, 50];
export const losesMoney = (r) => !(r.back > r.pay);

export function createSetup({ host, backBtn, mats, main, get, save, spot, art, icon, money, money0, title, number }) {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const mat = (id) => mats.find((m) => m.id === id);
  const name = (m) => title(m.name);
  const unitWords = (m, n) => `${number(n, 0)} ${m.mode === "coins" ? "Coins" : UNIT_WORD[bandUnit(m)]}`;
  let W = null, stack = [], done = new Set();

  /* ---------- pages ---------- */
  const choice = (v, label, on) => `<button class="w-choice" type="button" data-v="${v}" aria-pressed="${on}">${label}</button>`;
  const other = (label, on) => `<button class="w-choice w-other" type="button" data-other aria-pressed="${on}">${label}</button>`;
  const yesNo = (yes = "Yes", no = "No") => `<div class="w-yn"><button class="button button-primary big" type="button" data-yes>${yes}</button><button class="button button-secondary big" type="button" data-no>${no}</button></div>`;
  const page = (pic, small, q, body) => `<div class="w-page"><div class="w-pic">${pic}<p class="w-item">${small}</p></div><div class="w-ask"><h1 class="w-q">${q}</h1>${body}</div></div>`;
  function percentPage(p, q, choices, current) {
    const m = mat(p.item), custom = !choices.includes(current);
    return page(art(m.id), esc(name(m)), q, `<div class="w-choices">${choices.map((v) => choice(v, pct(v), v === current)).join("")}${other(custom ? `Other: ${pct(current)}` : "Other", custom)}</div>`);
  }
  function examplePage(p) {
    const m = mat(p.item), r = bandRates(m, W, p.band), sp = spot();
    if (losesMoney(r)) return page(icon("stop"), esc(name(m)), "This Loses Money", `<p class="w-line">You Pay ${pct(r.pay)}. The Refiner Pays You ${pct(r.back)}.</p><div class="w-yn"><button class="button button-primary big" type="button" data-again>Pick Again</button></div>`);
    const x = sp ? exampleFor(m, sp, W, p.band) : null;
    return page(art(m.id), esc(name(m)), x ? `On ${unitWords(m, x.item.amount)}` : "Your Numbers",
      `<div class="w-two"><div><span>You Pay</span><b class="num">${x ? money(x.offer) : pct(r.pay)}</b></div><div class="w-gold"><span>You Make</span><b class="num">${x ? money0(x.spread) : pct(r.back - r.pay)}</b></div></div>${yesNo("Looks Right", "Change")}`);
  }
  function stepperPage(p) {
    const m = p.item ? mat(p.item) : null, kinds = {
      pay: ["When You Buy This, You Pay About…", pct(p.value)], back: ["The Refiner Pays You About…", pct(p.value)], bigpay: ["On Big Lots, You Pay About…", pct(p.value)],
      floor: ["Warn When You Make Under…", money0(p.value)], cut: ["A Big Lot Is Over…", m ? unitWords(m, p.value) : ""]
    }[p.kind];
    return page(m ? art(m.id) : icon("dollar"), m ? esc(name(m)) : "", kinds[0],
      `<div class="m-step w-step"><button type="button" data-d="-1" aria-label="Less">${icon("minus")}</button><b class="num">${kinds[1]}</b><button type="button" data-d="1" aria-label="More">${icon("plus")}</button></div><div class="w-yn"><button class="button button-primary big" type="button" data-next>Next</button></div>`);
  }
  const PAGES = {
    intro: () => page(art(main), "", "Your Numbers", `<p class="w-line">A Few Quick Taps</p><div class="w-yn"><button class="button button-primary big" type="button" data-next>Start</button>${get().setup?.done ? `<button class="button button-secondary big" type="button" data-reset>Use Starting Numbers</button>` : ""}</div>`),
    pay: (p) => percentPage(p, "When You Buy This, You Pay About…", payChoices(mat(p.item)), W.rates[p.item].pay),
    back: (p) => percentPage(p, "The Refiner Pays You About…", backChoices(mat(p.item)), W.rates[p.item].back),
    check: examplePage,
    other: stepperPage,
    more: () => page(icon("grid"), "", "Set Other Items Too?", yesNo("Yes", "Not Now")),
    pick: () => `<div class="w-page w-wide"><div class="w-ask"><h1 class="w-q">Which One?</h1><div class="w-items">${mats.filter((m) => m.id !== main).map((m) =>
      `<button class="w-tile" type="button" data-item="${m.id}" data-done="${done.has(m.id)}">${art(m.id)}<span>${esc(name(m))}</span>${done.has(m.id) ? icon("tick") : ""}</button>`).join("")}</div><div class="w-yn"><button class="button button-primary big" type="button" data-next>Done</button></div></div></div>`,
    floorAsk: () => page(icon("bell"), "", "Warn You On Small Sales?", yesNo()),
    floorAmt: () => page(icon("bell"), "", "Warn When You Make Under…", `<div class="w-choices">${FLOOR_CHOICES.map((v) => choice(v, money0(v), W.floor.on && W.floor.amount === v)).join("")}${other("Other", W.floor.on && !FLOOR_CHOICES.includes(W.floor.amount))}</div>`),
    bigAsk: () => page(art(main), esc(name(mat(main))), "Pay More On Big Lots?", yesNo()),
    bigCut: () => { const m = mat(main), base = startingMargins(mats).tiers.bands[main].cut, cuts = [base, base * 2, base * 4], cur = W.tiers.bands[main].cut;
      return page(art(main), esc(name(m)), "A Big Lot Is Over…", `<div class="w-choices">${cuts.map((v) => choice(v, unitWords(m, v), W.tiers.on && cur === v)).join("")}${other("Other", W.tiers.on && !cuts.includes(cur))}</div>`); },
    bigPay: () => { const m = mat(main), r = W.rates[main], cs = bigLotChoices(r.pay, r.back), cur = W.tiers.bands[main].over?.pay;
      return page(art(main), esc(name(m)), "On Big Lots, You Pay About…", `<div class="w-choices">${cs.map((v) => choice(v, pct(v), cur === v)).join("")}${other("Other", cur != null && !cs.includes(cur))}</div>`); },
    done: () => page(icon("tick"), "", "All Set", `<div class="w-yn"><a class="button button-primary big" href="#/money" data-finish>See My Money</a></div>`)
  };

  /* ---------- moving through it ---------- */
  const cur = () => stack[stack.length - 1];
  function paint() {
    const p = cur(); host.dataset.page = p.id; host.innerHTML = PAGES[p.id](p);
    if (backBtn) backBtn.hidden = stack.length < 2 || p.id === "done";
    window.scrollTo(0, 0);
  }
  const go = (p) => { stack.push(p); paint(); };
  const swap = (p) => { stack[stack.length - 1] = p; paint(); };
  function finish() { save({ ...W, setup: { done: true, at: new Date().toISOString() } }); go({ id: "done" }); }
  // one answer, wherever it came from (a big choice or the Other stepper)
  function answer(kind, item, v) {
    if (kind === "pay") { W.rates[item].pay = v; return go({ id: "back", item }); }
    if (kind === "back") { W.rates[item].back = v; return go({ id: "check", item, band: "base" }); }
    if (kind === "floor") { W.floor = { on: v > 0, amount: v }; return go({ id: "bigAsk" }); }
    if (kind === "cut") { W.tiers.bands[main].cut = v; return go({ id: "bigPay" }); }
    if (kind === "bigpay") { W.tiers.on = true; W.tiers.bands[main].over = { pay: v, back: W.rates[main].back }; return go({ id: "check", item: main, band: "over" }); }
  }
  const kindOf = (p) => ({ pay: "pay", back: "back", floorAmt: "floor", bigCut: "cut", bigPay: "bigpay" }[p.id]);
  const startValue = (p) => ({ pay: () => W.rates[p.item].pay, back: () => W.rates[p.item].back, floorAmt: () => W.floor.amount || FLOOR_CHOICES[1],
    bigCut: () => W.tiers.bands[main].cut, bigPay: () => W.tiers.bands[main].over?.pay ?? Math.min(1, Math.round((W.rates[main].pay + 0.05) * 100) / 100) }[p.id]());

  host.addEventListener("click", (e) => {
    const p = cur(); if (!p) return;
    const t = (sel) => e.target.closest(sel);
    if (t("[data-v]")) return answer(kindOf(p), p.item || main, +t("[data-v]").dataset.v);
    if (t("[data-other]")) return go({ id: "other", kind: kindOf(p), item: p.item || (p.id === "floorAmt" ? null : main), value: startValue(p) });
    if (t("[data-d]") && p.id === "other") {
      const d = +t("[data-d]").dataset.d;
      if (p.kind === "floor") p.value = Math.min(FLOOR_MAX, Math.max(FLOOR_STEP, p.value + d * FLOOR_STEP));
      else if (p.kind === "cut") { const s = CUT_STEP[bandUnit(mat(main))]; p.value = Math.max(s, p.value + d * s); }
      else p.value = Math.min(1, Math.max(0.01, Math.round((p.value + d * 0.01) * 100) / 100));
      return paint();
    }
    if (t("[data-reset]")) { save({ ...startingMargins(mats), setup: { done: false } }); location.hash = "#/money"; return; }
    if (t("[data-item]")) return go({ id: "pay", item: t("[data-item]").dataset.item });
    if (t("[data-again]")) { stack.pop(); return p.band === "over" ? swap({ id: "bigPay" }) : (stack.pop(), swap({ id: "pay", item: p.item })); }
    if (t("[data-next]")) {
      if (p.id === "intro") return go({ id: "pay", item: main });
      if (p.id === "other") return answer(p.kind, p.item || main, p.value);
      if (p.id === "pick") return go({ id: "floorAsk" });
    }
    if (t("[data-yes]")) {
      if (p.id === "check") { if (p.band === "over") return finish(); done.add(p.item); return go(p.item === main ? { id: "more" } : { id: "pick" }); }
      if (p.id === "more") return go({ id: "pick" });
      if (p.id === "floorAsk") return go({ id: "floorAmt" });
      if (p.id === "bigAsk") return go({ id: "bigCut" });
    }
    if (t("[data-no]")) {
      if (p.id === "check") { stack.pop(); if (p.band === "over") return swap({ id: "bigPay" }); stack.pop(); return swap({ id: "pay", item: p.item }); }
      if (p.id === "more") return go({ id: "floorAsk" });
      if (p.id === "floorAsk") { W.floor = { on: false, amount: 0 }; return go({ id: "bigAsk" }); }
      if (p.id === "bigAsk") { W.tiers.on = false; W.tiers.bands[main].over = null; return finish(); }
    }
  });
  if (backBtn) backBtn.addEventListener("click", () => { if (stack.length > 1) { stack.pop(); paint(); } });

  /* ---------- the summary on My Money ---------- */
  function summary() {
    const mg = get(), sp = spot(), set = mg.setup?.done === true, m0 = mat(main);
    const card = (m) => { const r = mg.rates[m.id], x = sp ? exampleFor(m, sp, mg, "base") : null;
      return `<li class="n-card">${art(m.id)}<div><b>${esc(name(m))}</b>${x ? `<span>${unitWords(m, x.item.amount)}: You Make ${money0(x.spread)}</span>` : ""}</div><p><span>You Pay</span><b class="num">${pct(r.pay)}</b></p></li>`; };
    const extra = [];
    if (mg.floor.on && mg.floor.amount > 0) extra.push(`<li class="n-card n-extra">${icon("bell")}<div><b>Small Sale Warning</b></div><p><span>Under</span><b class="num">${money0(mg.floor.amount)}</b></p></li>`);
    if (mg.tiers.on && mg.tiers.bands[main].over) extra.push(`<li class="n-card n-extra">${art(main)}<div><b>Big Lots</b><span>Over ${unitWords(m0, mg.tiers.bands[main].cut)}</span></div><p><span>You Pay</span><b class="num">${pct(mg.tiers.bands[main].over.pay)}</b></p></li>`);
    return `<h2 class="n-title">My Numbers</h2>
      ${set ? "" : `<p class="m-note">Starting Numbers Only. Jason Still Has To Confirm The Real Ones With You.</p>`}
      <ul class="n-list">${mats.map(card).join("")}${extra.join("")}</ul>
      <a class="button button-primary big n-change" href="#/setup" id="changeAnswers">${set ? "Change My Answers" : "Set My Numbers"}</a>`;
  }

  return { start() { W = JSON.parse(JSON.stringify(get())); stack = []; done = new Set(); go({ id: "intro" }); }, summary, get page() { return cur()?.id || ""; } };
}
