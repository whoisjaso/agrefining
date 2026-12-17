import { advance, count, deal } from "./rounds.js";

const $ = selector => document.querySelector(selector);
const key = "ag:refinery:v1";
let state = { played: 0, score: 0, streak: 0, best: 0, roundScore: 0 };
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (saved && Object.keys(state).every(k => Number.isSafeInteger(saved[k]) && saved[k] >= 0)) state = saved;
} catch { /* Private browsing still gets the full game. */ }

function scoreboard() {
  $("#score").textContent = [state.best >= 3 ? "Sharp Eye" : "", state.score + " Correct", state.streak + " Streak"].filter(Boolean).join("  ·  ");
}
const bench = $("#bench");
const motion = matchMedia("(prefers-reduced-motion: no-preference)");
let resize;

function changeStep(update, focus) {
  // Measure the natural destination before animating so scrolling lands on
  // the right control even with wrapped answers or a short phone viewport.
  const height = bench.offsetHeight;
  const after = $(".after");
  const gap = parseFloat(getComputedStyle(after).marginTop);
  const previousSpace = after.offsetHeight + gap;
  resize?.cancel();
  update();
  focus.focus({ preventScroll: true });
  const question = focus === $("#prompt");
  const panel = $(".challenge").getBoundingClientRect();
  const top = $(".site-header")?.offsetHeight || 80;
  const bottom = innerHeight - 88;
  // Keep the current reading position unless the header or floating pill
  // would cover the next step. Prioritize the active control on short screens.
  const overflow = panel.bottom - bottom;
  const card = bench.getBoundingClientRect();
  const showCard = question && card.height <= bottom - top - 12;
  const offset = (showCard ? card.top : panel.top) - top - 12;
  const delta = question && offset < 0 ? offset : Math.max(0, overflow);
  if (delta) window.scrollBy({ top: delta, behavior: motion.matches ? "smooth" : "instant" });
  if (!motion.matches || !bench.animate) return;

  const timing = { duration: 300, easing: "cubic-bezier(.22,.7,.3,1)" };
  resize = bench.animate([{ height: height + "px" }, { height: bench.offsetHeight + "px" }], timing);
  if (!question) {
    after.animate([
      { height: "0px", marginTop: "0px", opacity: 0, overflow: "clip" },
      { height: after.offsetHeight + "px", marginTop: gap + "px", opacity: 1, overflow: "clip" }
    ], timing);
  } else {
    bench.animate([{ marginBottom: previousSpace + "px" }, { marginBottom: "0px" }], timing);
    for (const el of [focus, $("#choices"), $("#piece"), $("#mark"), $("#round")]) {
      el.animate([{ opacity: 0, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }], timing);
    }
  }
}

function play() {
  const index = state.played % count;
  const spot = $('#spot[data-state="live"] [data-metal="gold"]')?.spotPrice;
  const [game, piece, mark, prompt, options, why] = deal(index, spot);
  $("#round").textContent = String(index + 1).padStart(2,"0") + " / " + count + "   " + game;
  scoreboard();
  const image = $("#piece");
  image.hidden = false;
  image.onerror = () => { image.hidden = true; };
  image.src = "/owner/pieces/" + piece + "-still.webp";
  $("#piece").alt = piece.replace("-", " ");
  $("#mark").textContent = mark;
  $("#prompt").textContent = prompt;
  $("#reveal").hidden = $(".after").hidden = true;
  $(".track").style.width = (100 * (index+1)/count) + "%";
  const choices = $("#choices");
  choices.hidden = false;
  choices.replaceChildren();
  const offset = (index + 1 + Math.floor(state.played / count)) % options.length;
  for (const option of [...options.slice(offset), ...options.slice(0, offset)]) {
    const button = document.createElement("button");
    button.textContent = option;
    button.onclick = () => {
      if (choices.hidden) return;
      const correct = option === options[0];
      state = advance(state, correct);
      try { localStorage.setItem(key, JSON.stringify(state)); } catch {}
      scoreboard();
      changeStep(() => {
        choices.hidden = true;
        $("#verdict").textContent = (correct ? "Correct! " : "Answer: ") + options[0];
        $("#why").textContent = why;
        const finished = index === count - 1;
        $("#badge").textContent = finished ? "Round Complete · " + state.roundScore + " of " + count + " Correct" :
          state.streak === 3 ? "Sharp Eye · Three in a Row" : "";
        $("#next").firstChild.textContent = finished ? "Play Again " : "Next Question ";
        $("#reveal").hidden = $(".after").hidden = false;
      }, $("#reveal"));
    };
    choices.append(button);
  }
}
bench.hidden = false;
play();
$("#next").onclick = () => {
  if ($("#reveal").hidden) return;
  changeStep(play, $("#prompt"));
};

const endpoint = "/api/leads?view=questions";
const form = $("#askForm");
const submit = form.querySelector("button");
submit.disabled = false;
form.onsubmit = async e => {
  e.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  const status = $("#askStatus");
  status.textContent = "Sending…";
  try {
    const response = await fetch(endpoint, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(Object.fromEntries(new FormData(form))) });
    if (response.status === 429) {
      status.textContent = "Please wait 15 minutes before asking again.";
      return;
    }
    if (response.status === 400) {
      status.textContent = (await response.json()).empty
        ? "Please add your question without personal details."
        : "Please enter a question of at least five characters.";
      return;
    }
    if (!response.ok || !(await response.json()).ok) throw Error();
    form.reset();
    status.textContent = "Sent to Dennis. Check back here for published answers.";
  } catch {
    status.textContent = "Couldn’t send your question. Please try again later.";
  } finally { submit.disabled = false; }
};

async function answers() {
  const response = await fetch(endpoint);
  if (!response.ok) return;
  const { questions } = await response.json();
  if (!questions?.length) return;
  const schema = { "@context":"https://schema.org", "@type":"FAQPage", mainEntity:[] };
  for (const { question, answer } of questions) {
    const card = document.createElement("article");
    const heading = document.createElement("h3");
    const copy = document.createElement("p");
    heading.textContent = question;
    copy.textContent = answer;
    card.append(heading, copy);
    $("#answers div").append(card);
    schema.mainEntity.push({ "@type":"Question", name:question, acceptedAnswer:{ "@type":"Answer", text:answer } });
  }
  $("#answers").hidden = false;
  const script = document.createElement("script");
  script.type = "application/ld+json";
  script.textContent = JSON.stringify(schema).replaceAll("<", "\\u003c");
  document.head.append(script);
}
answers().catch(() => {}); // Games and field notes work independently of the inbox.
