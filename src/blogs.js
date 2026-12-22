// Ask Dennis: sends a question to his private inbox and shows the answers he has published.
const $ = selector => document.querySelector(selector);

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
answers().catch(() => {}); // The articles never depend on the inbox.
