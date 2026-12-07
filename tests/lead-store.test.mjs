// Lead storage: every finished request is saved in the LEADS KV binding, the visitor gets a real
// success screen while email is off, saved requests go to the owner once when email comes on, and
// the owner's list sits behind the owner code. KV and the email provider are faked here.
import assert from "node:assert/strict";
import test from "node:test";
import handler from "../api/leads.js";
import { sign, COOKIE } from "../api/owner.js";
import { leadStore, leadRecord, UNFINISHED_QUIET_MS } from "../src/lead-store.mjs";

function fakeKv() {
  const data = new Map();
  return {
    data,
    async get(key) { return data.has(key) ? data.get(key).value : null; },
    async put(key, value, options = {}) { data.set(key, { value, metadata: options.metadata || null }); },
    async list({ prefix = "" } = {}) {
      return { keys: [...data].filter(([name]) => name.startsWith(prefix)).map(([name, entry]) => ({ name, metadata: entry.metadata })), list_complete: true };
    }
  };
}

const lead = (over = {}) => ({
  name: "Maria Lopez", phone: "(281) 555-0144", email: "maria@example.com", business: "",
  material: "silver_flatware", quantity: "A box or bag", location: "Bring it to the shop",
  details: "", locale: "en", submission_key: "lead-a",
  attribution: { landing_page: "https://www.agrefining.com/sell", submission_page: "https://www.agrefining.com/sell?material=sterling" },
  ...over
});
const OWNER = { OWNER_ACCESS_CODE: "246810" };
const KEY = { RESEND_API_KEY: "synthetic-key", AG_LEAD_TO_EMAIL: "owner@example.org" };

async function call(env, { method = "POST", body, query = {}, cookie = "", accept = "application/json" } = {}) {
  const state = { status: 200, payload: undefined, headers: {}, body: "" };
  const res = {
    setHeader(k, v) { state.headers[k.toLowerCase()] = String(v); return res; },
    status(code) { state.status = code; return res; },
    json(value) { state.payload = value; state.body = JSON.stringify(value); return res; },
    send(value = "") { state.body = String(value); return res; },
    end() { return res; }
  };
  await handler({ method, headers: { accept, "content-type": "application/json", cookie }, body, query, url: "/api/leads" }, res, { env });
  return state;
}
async function withFetch(impl, run) {
  const before = globalThis.fetch; globalThis.fetch = impl;
  try { return await run(); } finally { globalThis.fetch = before; }
}
const ownerCookie = (env) => `${COOKIE}=${sign(Date.now() + 60_000, env)}`;

test("with email off, a finished request is saved and the visitor gets the matched success screen", async () => {
  const LEADS = fakeKv(), env = { LEADS };
  const response = await call(env, { body: lead() });
  assert.equal(response.status, 200);
  assert.equal(response.payload.ok, true);
  assert.equal(response.payload.confirmation.heading, "We've Received Your Request");
  assert.match(response.payload.confirmation.thanks, /^Thank you, Maria\./);
  assert.ok(response.payload.confirmation.steps.some((line) => line.includes("(281) 555-0144")));
  assert.equal(response.payload.confirmation.call, "Call (281) 898-2719");
  assert.doesNotMatch(response.body, /being set up/);

  const record = JSON.parse(LEADS.data.get("lead:lead-a").value);
  assert.equal(record.emailed, false);
  assert.equal(record.language, "en");
  assert.equal(record.page, "https://www.agrefining.com/sell?material=sterling");
  assert.equal(record.answers.name, "Maria Lopez");
  assert.equal(record.answers.material, "silver_flatware");
  assert.ok(!("company_url" in record.answers));
  assert.ok(!Number.isNaN(Date.parse(record.at)));
});

test("the Spanish success screen is Spanish and matched to the answers", async () => {
  const response = await call({ LEADS: fakeKv() }, { body: lead({ locale: "es", location: "Dennis comes to me", business: "Clinica Sur" }) });
  assert.equal(response.payload.confirmation.heading, "Recibimos Su Solicitud");
  assert.match(response.payload.confirmation.thanks, /^Gracias, Maria\. Clinica Sur/);
  assert.ok(response.payload.confirmation.steps.some((line) => /Dennis vaya/.test(line)));
  assert.match(response.payload.confirmation.call, /\(281\) 898-2719/);
});

test("with email off and no storage, the old fallback still answers", async () => {
  const response = await call({}, { body: lead() });
  assert.equal(response.status, 503);
  assert.equal(typeof response.payload.fallback_email, "string");
});

test("a failed send still ends in success when the request is saved", async () => {
  const LEADS = fakeKv();
  const response = await withFetch(async () => ({ ok: false, status: 500 }), () => call({ LEADS, ...KEY }, { body: lead() }));
  assert.equal(response.status, 200);
  assert.equal(JSON.parse(LEADS.data.get("lead:lead-a").value).emailed, false);
});

test("when email works the request is saved and marked sent", async () => {
  const LEADS = fakeKv(), sent = [];
  const response = await withFetch(async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true }; }, () => call({ LEADS, ...KEY }, { body: lead() }));
  assert.equal(response.status, 200);
  assert.equal(sent.length, 2, "owner email and the visitor's confirmation");
  const record = JSON.parse(LEADS.data.get("lead:lead-a").value);
  assert.equal(record.emailed, true);
  assert.ok(record.emailed_at);
});

test("saved requests go to the owner once on the next lead after the key is added", async () => {
  const LEADS = fakeKv();
  await call({ LEADS }, { body: lead({ submission_key: "old-1", name: "Ana Ruiz" }) });
  await call({ LEADS }, { body: lead({ submission_key: "old-2", name: "Ben Cole", email: "" }) });
  const sent = [];
  const impl = async (url, init) => { sent.push({ key: init.headers["Idempotency-Key"], body: JSON.parse(init.body) }); return { ok: true }; };
  await withFetch(impl, () => call({ LEADS, ...KEY }, { body: lead({ submission_key: "new-1" }) }));
  const owner = sent.filter((mail) => mail.body.to[0] === "owner@example.org");
  assert.deepEqual(owner.map((mail) => mail.key).sort(), ["new-1", "old-1", "old-2"]);
  assert.match(owner.find((mail) => mail.key === "old-1").body.text, /saved while email was off/);
  assert.equal(sent.filter((mail) => mail.body.to[0] === "maria@example.com").length, 1, "only the new visitor is emailed");

  sent.length = 0;
  await withFetch(impl, () => call({ LEADS, ...KEY }, { body: lead({ submission_key: "new-2" }) }));
  assert.deepEqual(sent.filter((mail) => mail.body.to[0] === "owner@example.org").map((mail) => mail.key), ["new-2"], "nothing repeats");
});

test("health reports storage and counts with no personal data", async () => {
  const LEADS = fakeKv();
  await call({ LEADS }, { body: lead() });
  const health = await call({ LEADS }, { method: "GET", query: { status: "health" } });
  assert.deepEqual(health.payload, { delivery: false, provider: "resend", missing: ["RESEND_API_KEY"], storage: "ready", saved_leads: 1, unsent_leads: 1, possible_spam: 0 });
  assert.doesNotMatch(health.body, /Maria|555|example\.com/);
  const broken = await call({ LEADS: { get: async () => null, put: async () => {}, list: async () => { throw new Error("down"); } } }, { method: "GET", query: { status: "health" } });
  assert.equal(broken.payload.storage, "error");
});

test("the owner list needs the owner code, is newest first, and the button sends the backlog once", async () => {
  const LEADS = fakeKv(), env = { LEADS, ...OWNER };
  const store = leadStore(env);
  await store.save(leadRecord(lead({ submission_key: "first", name: "First Person" }), Date.parse("2026-12-01T15:00:00Z")));
  await store.save(leadRecord(lead({ submission_key: "second", name: "Second Person" }), Date.parse("2026-12-02T15:00:00Z")));

  assert.equal((await call(env, { method: "GET", query: { view: "owner" } })).status, 401);
  assert.equal((await call(env, { method: "GET", query: { view: "owner" }, cookie: `${COOKIE}=1.bad` })).status, 401);
  assert.equal((await call(env, { method: "POST", query: { view: "owner" }, body: { action: "flush" } })).status, 401);

  const cookie = ownerCookie(env);
  const list = await call(env, { method: "GET", query: { view: "owner" }, cookie });
  assert.equal(list.status, 200);
  assert.deepEqual(list.payload.leads.map((item) => item.name), ["Second Person", "First Person"]);
  assert.equal(list.payload.unsent, 2);
  assert.equal(list.payload.delivery, false);
  assert.equal(list.payload.leads[0].bringing, "Silver Flatware");

  const off = await call(env, { method: "POST", query: { view: "owner" }, body: { action: "flush" }, cookie });
  assert.equal(off.payload.flushed, 0);

  const sent = [];
  const on = { ...env, ...KEY };
  const impl = async (url, init) => { sent.push(init.headers["Idempotency-Key"]); return { ok: true }; };
  const flushed = await withFetch(impl, () => call(on, { method: "POST", query: { view: "owner" }, body: { action: "flush" }, cookie: ownerCookie(on) }));
  assert.equal(flushed.payload.flushed, 2);
  assert.equal(flushed.payload.unsent, 0);
  assert.deepEqual(sent, ["first", "second"], "oldest first");
  const again = await withFetch(impl, () => call(on, { method: "POST", query: { view: "owner" }, body: { action: "flush" }, cookie: ownerCookie(on) }));
  assert.equal(again.payload.flushed, 0);
  assert.equal(sent.length, 2);
});

test("a retry of the same request keeps one record and its sent mark", async () => {
  const LEADS = fakeKv(), store = leadStore({ LEADS });
  await store.save(leadRecord(lead(), 1000));
  await store.markSent("lead-a");
  await store.save(leadRecord(lead(), 5000));
  assert.equal(LEADS.data.size, 1);
  assert.deepEqual(await store.counts(), { saved: 1, unsent: 0, spam: 0 });
});

test("the success lines use the reviewed wording in both languages", async () => {
  const en = await call({ LEADS: fakeKv() }, { body: lead() });
  assert.ok(en.payload.confirmation.steps.includes("In most cases, we can weigh and pay you in one visit."));
  assert.doesNotMatch(en.body, /transaction/);
  const es = await call({ LEADS: fakeKv() }, { body: lead({ locale: "es" }) });
  assert.ok(es.payload.confirmation.steps.includes("Usted planea llevarlo a la tienda. Por favor llame antes de venir."));
  assert.doesNotMatch(es.body, /antes de visitar/);
  const { confirmationContent } = await import("../api/leads.js");
  const mail = confirmationContent({ ...lead({ locale: "es" }), pickup_window: "any" });
  assert.match(mail.text, /Por favor llame antes de venir\./);
  assert.doesNotMatch(mail.text, /antes de visitar/i);
  assert.match(confirmationContent({ ...lead(), pickup_window: "any" }).text, /In most cases, we can weigh and pay you in one visit\./);
});

test("an unfinished request is saved, updated in place, and becomes the finished one", async () => {
  const LEADS = fakeKv(), env = { LEADS, ...OWNER };
  const partial = { first_name: "Maria", last_name: "Lopez", phone: "(281) 555-0144", submission_key: "one-person", lead_status: "partial", lead_step: "phone", locale: "en" };
  assert.equal((await call(env, { body: partial })).status, 200);
  let record = JSON.parse(LEADS.data.get("lead:one-person").value);
  assert.equal(record.status, "unfinished");
  assert.equal(record.answers.name, "Maria Lopez");

  await call(env, { body: { ...partial, lead_status: "progress", lead_step: "quantity", material: "silver_flatware" } });
  assert.equal(LEADS.data.size, 1, "the same record, not a second one");
  record = JSON.parse(LEADS.data.get("lead:one-person").value);
  assert.equal(record.answers.material, "silver_flatware");
  assert.equal(record.step, "quantity");

  const list = await call(env, { method: "GET", query: { view: "owner" }, cookie: ownerCookie(env) });
  assert.equal(list.payload.leads.length, 1);
  assert.equal(list.payload.leads[0].unfinished, true);

  await call(env, { body: lead({ submission_key: "one-person" }) });
  assert.equal(LEADS.data.size, 1);
  record = JSON.parse(LEADS.data.get("lead:one-person").value);
  assert.equal(record.status, "complete");
  await call(env, { body: { ...partial, lead_status: "left" } });
  assert.equal(JSON.parse(LEADS.data.get("lead:one-person").value).status, "complete", "a late unfinished post does not undo it");
});

test("a name with only an email is enough to save an unfinished request; a name alone is not", async () => {
  const LEADS = fakeKv();
  assert.equal((await call({ LEADS }, { body: { name: "Ana", email: "ana@example.com", submission_key: "mail-only", lead_status: "partial" } })).status, 200);
  assert.equal(JSON.parse(LEADS.data.get("lead:mail-only").value).status, "unfinished");
  assert.equal((await call({ LEADS }, { body: { name: "Ana", submission_key: "nothing", lead_status: "partial" } })).status, 422);
  assert.equal(LEADS.data.size, 1);
});

test("the backlog includes unfinished requests, labeled, once they have gone quiet", async () => {
  const LEADS = fakeKv(), store = leadStore({ LEADS });
  const old = Date.now() - UNFINISHED_QUIET_MS - 60_000;
  await store.save(leadRecord({ ...lead({ submission_key: "quiet" }), name: "Quiet Person", lead_step: "quantity" }, old, { status: "unfinished" }));
  await store.save(leadRecord({ ...lead({ submission_key: "typing" }), name: "Still Typing" }, Date.now(), { status: "unfinished" }));
  const sent = [];
  const on = { LEADS, ...OWNER, ...KEY };
  const flushed = await withFetch(async (url, init) => { sent.push({ key: init.headers["Idempotency-Key"], body: JSON.parse(init.body) }); return { ok: true }; },
    () => call(on, { method: "POST", query: { view: "owner" }, body: { action: "flush" }, cookie: ownerCookie(on) }));
  assert.equal(flushed.payload.flushed, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].key, "quiet-unfinished");
  assert.match(sent[0].body.subject, /^Unfinished Request: Quiet Person/);
  assert.match(sent[0].body.text, /Status\s*\n?\s*Unfinished|Unfinished/);
  assert.equal(JSON.parse(LEADS.data.get("lead:quiet").value).emailed, true);
  assert.equal(JSON.parse(LEADS.data.get("lead:typing").value).emailed, false);
});

test("hidden-field and too-fast posts are never emailed but are kept as possible spam, out of the list and counts", async () => {
  const LEADS = fakeKv(), env = { LEADS, ...OWNER, ...KEY };
  const sent = [];
  const impl = async (url, init) => { sent.push(init); return { ok: true }; };
  const trap = await withFetch(impl, () => call(env, { body: lead({ submission_key: "trap", company_url: "https://spam.example" }) }));
  const fast = await withFetch(impl, () => call(env, { body: lead({ submission_key: "fast", form_started: String(Date.now()) }) }));
  assert.equal(trap.status, 200);
  assert.equal(fast.status, 200);
  assert.equal(sent.length, 0, "nothing is emailed");
  assert.equal(JSON.parse(LEADS.data.get("lead:trap").value).spam, "hidden_field");
  assert.equal(JSON.parse(LEADS.data.get("lead:fast").value).spam, "too_fast");
  assert.ok(!("company_url" in JSON.parse(LEADS.data.get("lead:trap").value).answers));

  const cookie = ownerCookie(env);
  const list = await call(env, { method: "GET", query: { view: "owner" }, cookie });
  assert.equal(list.payload.leads.length, 0);
  assert.equal(list.payload.unsent, 0);
  assert.equal(list.payload.spam, 2);
  const spam = await call(env, { method: "GET", query: { view: "owner", spam: "1" }, cookie });
  assert.deepEqual(spam.payload.leads.map((item) => item.id).sort(), ["fast", "trap"]);
  const health = await call(env, { method: "GET", query: { status: "health" } });
  assert.equal(health.payload.saved_leads, 0);
  assert.equal(health.payload.unsent_leads, 0);
  assert.equal(health.payload.possible_spam, 2);
  const flushed = await withFetch(impl, () => call(env, { method: "POST", query: { view: "owner" }, body: { action: "flush" }, cookie }));
  assert.equal(flushed.payload.flushed, 0);
  assert.equal(sent.length, 0);
});

test("the first owner email carries the lead id as its Idempotency-Key, the same key a later backlog send uses", async () => {
  const data = fakeKv();
  let failMark = true;
  // The sent mark fails twice (first try and the retry), as if storage blinked right after the send.
  const LEADS = { ...data, async put(key, value, options) { if (failMark && JSON.parse(value).emailed) throw new Error("kv down"); return data.put(key, value, options); } };
  const env = { LEADS, ...OWNER, ...KEY };
  const sent = [];
  const impl = async (url, init) => { sent.push({ key: init.headers["Idempotency-Key"], to: JSON.parse(init.body).to[0] }); return { ok: true }; };
  const first = await withFetch(impl, () => call(env, { body: lead({ submission_key: "idem-1", email: "" }) }));
  assert.equal(first.status, 200);
  assert.deepEqual(sent, [{ key: "idem-1", to: "owner@example.org" }]);
  assert.equal(JSON.parse(data.data.get("lead:idem-1").value).emailed, false, "the mark was lost");

  failMark = false;
  await withFetch(impl, () => call(env, { method: "POST", query: { view: "owner" }, body: { action: "flush" }, cookie: ownerCookie(env) }));
  assert.equal(sent.length, 2);
  assert.equal(sent[1].key, "idem-1", "same key, so the provider drops the repeat");
  assert.equal(JSON.parse(data.data.get("lead:idem-1").value).emailed, true);
});
