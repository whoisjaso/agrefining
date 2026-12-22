import { metalArt } from "./metal-art.js";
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
const surface = $(".bench-surface");
const dial = $(".dial");
const challenge = $(".challenge");
const after = $(".after");
const flow = $(".quiz-flow");
const transitions = new Set();

function tween(element, frames, duration = 280, delay = 0) {
  const animation = element.animate(frames, {
    duration, delay, fill: "backwards", easing: "cubic-bezier(.22,.75,.28,1)"
  });
  transitions.add(animation);
  animation.onfinish = animation.oncancel = () => transitions.delete(animation);
}

function stopTransitions() {
  for (const animation of transitions) animation.cancel();
  transitions.clear();
}
motion.addEventListener("change", stopTransitions);

function changeStep(update, focus) {
  // Read the current painted positions so a quick second tap can interrupt a move.
  const height = surface.getBoundingClientRect().height;
  const dialY = dial.getBoundingClientRect().top;
  const promptY = challenge.getBoundingClientRect().top;
  const oldSpace = flow.offsetHeight + parseFloat(getComputedStyle(flow).marginBottom);
  stopTransitions();
  update();
  focus.focus({ preventScroll: true });
  const question = focus === $("#prompt");
  const panel = challenge.getBoundingClientRect();
  const top = $(".site-header")?.offsetHeight || 80;
  const bottom = innerHeight - 88;
  const card = bench.getBoundingClientRect();
  const showCard = question && card.height <= bottom - top - 12;
  const offset = (showCard ? card.top : panel.top) - top - 12;
  const delta = question && offset < 0 ? offset : Math.max(0, panel.bottom - bottom);
  if (delta) window.scrollBy({ top: delta, behavior: motion.matches ? "smooth" : "instant" });
  if (!motion.matches || !bench.animate) return;

  // Animate the background independently. Text and controls always have their
  // natural height, even on the first frame of a long answer.
  const growth = card.height - height;
  const enter = [{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }];
  const shift = distance => [{ transform: "translateY(" + distance + "px)" }, { transform: "none" }];
  // On growth, let the rim pass the bottom of the new controls before they fade in.
  const delay = growth > 12 ? 150 : 0;
  tween(surface, [{ transform: "scaleY(" + height/card.height + ")" }, { transform: "none" }], 210);
  tween(flow, [{ marginBottom: oldSpace - flow.offsetHeight + "px" }, { marginBottom: "0px" }]);
  tween(dial, shift(dialY - dial.getBoundingClientRect().top));
  if (question) {
    tween(challenge, enter, 250, delay);
    tween($("#piece"), enter);
    tween($("#round"), enter);
  } else {
    tween(challenge, shift(promptY - panel.top), 210);
    tween(focus, enter, 240, delay);
    tween(after, enter, 240, delay);
  }
}

function play() {
  const index = state.played % count;
  const spot = $('#spot[data-state="live"] [data-metal="gold"]')?.spotPrice;
  const [game, piece, mark, prompt, options, why] = deal(index, spot);
  $("#round").textContent = String(index + 1).padStart(2,"0") + " / " + count + "   " + game;
  scoreboard();
  const image = $("#piece");
  bench.classList.remove("answered");
  image.innerHTML = metalArt(piece, mark, "quiz");
  image.setAttribute("aria-label", piece.replace("-", " ") + ", " + mark);
  $("#prompt").textContent = prompt;
  $("#reveal").hidden = $(".after").hidden = true;
  $(".track").style.transform = "scaleX(" + (index+1)/count + ")";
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
        bench.classList.add("answered");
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
