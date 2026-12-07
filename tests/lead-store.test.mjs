// Lead storage: every finished request is saved in the LEADS KV binding, the visitor gets a real
// success screen while email is off, saved requests go to the owner once when email comes on, and
// the owner's list sits behind the owner code. KV and the email provider are faked here.
import assert from "node:assert/strict";
import test from "node:test";
import handler from "../api/leads.js";
import { sign, COOKIE } from "../api/owner.js";
import { leadStore, leadRecord } from "../src/lead-store.mjs";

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
  assert.deepEqual(health.payload, { delivery: false, provider: "resend", missing: ["RESEND_API_KEY"], storage: "ready", saved_leads: 1, unsent_leads: 1 });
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
  assert.deepEqual(await store.counts(), { saved: 1, unsent: 0 });
});
