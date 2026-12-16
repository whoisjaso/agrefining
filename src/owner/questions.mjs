const endpoint = "/api/leads?view=owner-questions";
const list = document.querySelector("#qList");
const status = document.querySelector("#qStatus");
let current;

function card({ id, question }, more) {
  const form = document.createElement("form");
  form.innerHTML = `
    <label>Question<textarea class="o-input" name="question" required maxlength="300" rows="2"></textarea></label>
    <label>Your Answer<textarea class="o-input" name="answer" required maxlength="1200" rows="5" placeholder="Type your answer"></textarea></label>
    <p role="status">Remove personal details before publishing.</p>
    <footer>
      <button class="o-btn o-btn-quiet" value="dismiss" formnovalidate>Dismiss</button>
      <button class="o-btn o-btn-primary" value="publish">Publish</button>
    </footer>`;
  form.elements.question.value = question;
  form.onsubmit = async e => {
    e.preventDefault();
    const action = e.submitter?.value;
    if (!action || (action === "dismiss" && !confirm("Dismiss this question?"))) return;
    const controls = form.querySelectorAll("button, textarea");
    const payload = { ...Object.fromEntries(new FormData(form)), id, action };
    controls.forEach(c => c.disabled = true);
    const hint = form.querySelector("p");
    hint.textContent = "Saving…";
    try {
      const response = await fetch(endpoint, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(payload) });
      if (!response.ok || !(await response.json()).ok) throw Error();
      if (!form.isConnected) return;
      form.remove();
      if (!list.childElementCount && more) return openQuestions();
      status.textContent = (action === "publish" ? "Published" : "Dismissed") + (list.childElementCount ? " · " + list.childElementCount + " Waiting" : " · All Caught Up");
      status.scrollIntoView({ block:"nearest" });
    } catch {
      hint.textContent = "Couldn’t save. Check your connection and sign-in.";
      controls.forEach(c => c.disabled = false);
    }
  };
  return form;
}

export async function openQuestions() {
  current?.abort();
  current = new AbortController();
  list.replaceChildren();
  status.textContent = "Loading…";
  try {
    const response = await fetch(endpoint, { signal:current.signal });
    const data = await response.json();
    if (!response.ok || !data.ok) throw Error();
    list.replaceChildren(...data.questions.map(q => card(q, data.more)));
    status.textContent = list.childElementCount ? list.childElementCount + " Waiting" : "All Caught Up";
  } catch (error) {
    if (error.name !== "AbortError") status.textContent = "Questions Unavailable. Please Try Again.";
  }
}
