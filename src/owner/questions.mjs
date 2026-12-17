import { review } from "./question-privacy.mjs";
const endpoint = "/api/leads?view=owner-questions";
const list = document.querySelector("#qList");
const status = document.querySelector("#qStatus");
const tabs = document.querySelectorAll("#qTabs button");
const more = document.querySelector("#qMore");
const warning = "Personal Details Removed. Review Before Saving.";
let current;
let tab;

function card({ id, question, answer, removed }) {
  const published = tab === "published";
  const form = document.createElement("form");
  form.innerHTML = `
    <label>Question<textarea class="o-input" name="question" required maxlength="300" rows="2"></textarea></label>
    <label>Your Answer<textarea class="o-input" name="answer" required maxlength="1200" rows="5" placeholder="Type your answer"></textarea></label>
    <p role="status"></p>
    <footer>
      <button class="o-btn o-btn-quiet" value="${published ? "unpublish" : "dismiss"}" formnovalidate>${published ? "Unpublish" : "Dismiss"}</button>
      <button class="o-btn o-btn-primary" value="${published ? "edit" : "publish"}">${published ? "Save Changes" : "Publish"}</button>
    </footer>`;
  const hint = form.querySelector("p");
  function fill(q, a, stripped) {
    form.elements.question.value = q;
    form.elements.answer.value = a || "";
    hint.toggleAttribute("data-warning", stripped);
    hint.textContent = stripped ? warning : "Check for Personal Details.";
  }
  fill(question, answer, removed);
  form.onsubmit = async e => {
    e.preventDefault();
    const action = e.submitter?.value;
    if (!action || (action === "dismiss" && !confirm("Dismiss This Question?"))) return;
    if (action === "unpublish" && !confirm("Move the Saved Answer Back to Pending?")) return;
    const controls = form.querySelectorAll("button, textarea");
    const payload = { ...Object.fromEntries(new FormData(form)), id, action };
    if (action === "edit" || action === "publish") {
      const q = review(payload.question), a = review(payload.answer, { answer:true });
      if (q.removed || a.removed) return fill(q.text, a.text, true);
    }
    controls.forEach(c => c.disabled = true);
    hint.textContent = "Saving…";
    try {
      const response = await fetch(endpoint, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(payload) });
      const data = await response.json();
      if (!form.isConnected) return;
      if (response.status === 422) return fill(data.question, data.answer, true);
      if (data.duplicate) {
        hint.textContent = "Already Published. Check Published Questions.";
        return;
      }
      if (!response.ok || !data.ok) throw Error();
      if (action === "edit") {
        hint.textContent = "Changes Saved";
        hint.removeAttribute("data-warning");
        return;
      }
      form.remove();
      if (!list.childElementCount && !more.hidden) return openQuestions(tab);
      status.textContent = {publish:"Published",dismiss:"Dismissed",unpublish:"Moved to Pending"}[action];
      status.scrollIntoView({ block:"nearest" });
    } catch {
      hint.textContent = "Couldn’t Save. Refresh and Try Again.";
    } finally {
      controls.forEach(c => c.disabled = false);
    }
  };
  return form;
}

export async function openQuestions(next = "pending", append = false) {
  current?.abort();
  current = new AbortController();
  tab = next;
  for (const button of tabs) {
    const active = button.value === tab;
    button.setAttribute("aria-pressed", String(active));
    button.classList.toggle("o-btn-primary", active);
    button.classList.toggle("o-btn-quiet", !active);
  }
  if (!append) list.replaceChildren();
  more.hidden = true;
  status.textContent = "Loading…";
  try {
    const response = await fetch(endpoint + "&list=" + tab + "&offset=" + list.childElementCount, { signal:current.signal });
    const data = await response.json();
    if (!response.ok || !data.ok) throw Error();
    list.append(...data.questions.map(card));
    more.hidden = !data.more;
    status.textContent = list.childElementCount ? list.childElementCount + (tab === "pending" ? " Waiting" : " Published")
      : tab === "pending" ? "All Caught Up" : "No Published Questions";
  } catch (error) {
    if (error.name !== "AbortError") status.textContent = "Questions Unavailable. Please Try Again.";
  }
}

for (const button of tabs) button.onclick = () => {
  if (button.value !== tab || !list.childElementCount) openQuestions(button.value);
};
more.onclick = () => openQuestions(tab, true);
