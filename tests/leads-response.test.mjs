import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/leads.js";

const validLead = {
  name: "Maria Gomez",
  business: "Gulf Medical Imaging",
  phone: "281-555-0144",
  email: "maria@example.com",
  intent: "pickup",
  material: "xray_film",
  quantity: "12 archive boxes",
  location: "Houston, TX",
  frequency: "one_time",
  preferred_contact: "email",
  details: "De-identified film cleared for an authorized material review.",
  company_url: "",
  form_started: "0",
  submission_key: "test-native-001",
  locale: "en"
};

function encoded(values) {
  return new URLSearchParams(values).toString();
}

async function invoke({
  method = "POST",
  headers = {},
  body,
  query = {},
  url = "/api/leads"
} = {}) {
  const state = {
    statusCode: 200,
    headers: {},
    body: "",
    payload: undefined
  };
  const res = {
    setHeader(name, value) {
      state.headers[String(name).toLowerCase()] = String(value);
      return res;
    },
    status(code) {
      state.statusCode = code;
      return res;
    },
    json(value) {
      state.payload = value;
      state.body = JSON.stringify(value);
      if (!state.headers["content-type"]) state.headers["content-type"] = "application/json; charset=utf-8";
      return res;
    },
    send(value = "") {
      state.body = String(value);
      return res;
    },
    end(value = "") {
      if (value !== undefined) state.body = String(value);
      return res;
    }
  };
  await handler({ method, headers, body, query, url }, res);
  return state;
}

async function withDelivery({ apiKey, fetchImpl }, callback) {
  const previousKey = process.env.RESEND_API_KEY;
  const previousFetch = globalThis.fetch;
  if (apiKey === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = apiKey;
  if (fetchImpl) globalThis.fetch = fetchImpl;
  try {
    return await callback();
  } finally {
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
    globalThis.fetch = previousFetch;
  }
}

test("URL-encoded invalid native submission returns escaped HTML recovery", { concurrency: false }, async () => {
  const response = await invoke({
    headers: {
      accept: "text/html",
      "content-type": "application/x-www-form-urlencoded"
    },
    body: encoded({
      ...validLead,
      name: "<script>alert(1)</script>",
      phone: "1",
      email: "not-an-email",
      material: "not-a-material",
      location: "",
      details: "short"
    })
  });

  assert.equal(response.statusCode, 422);
  assert.equal(response.headers["content-type"], "text/html; charset=utf-8");
  assert.match(response.body, /<html lang="en">/);
  assert.match(response.body, /data-lead-result="validation"/);
  assert.match(response.body, /href="#email"/);
  assert.match(response.body, /<form[^>]*data-review-form/);
  assert.match(response.body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(response.body, /<script>alert\(1\)<\/script>/);
});

test("native delivery-unavailable response preserves phone and email recovery", { concurrency: false }, async () => {
  let fetchCalls = 0;
  const response = await withDelivery({
    apiKey: undefined,
    fetchImpl: async () => {
      fetchCalls += 1;
      return { ok: true };
    }
  }, () => invoke({
    headers: {
      accept: "text/html",
      "content-type": "application/x-www-form-urlencoded"
    },
    body: encoded(validLead)
  }));

  assert.equal(fetchCalls, 0);
  assert.equal(response.statusCode, 503);
  assert.equal(response.headers["content-type"], "text/html; charset=utf-8");
  assert.match(response.body, /data-lead-result="delivery-failure"/);
  assert.match(response.body, /href="tel:\+12818982719"/);
  assert.match(response.body, /href="mailto:dennis@agrefining\.com\?subject=/);
  assert.match(response.body, /xray_film/);
  assert.match(response.body, /Houston%2C%20TX/);
});

test("native success uses a private 303 receipt and GET does not redeliver", { concurrency: false }, async () => {
  const calls = [];
  const post = await withDelivery({
    apiKey: "synthetic-test-key",
    fetchImpl: async (...args) => {
      calls.push(args);
      return { ok: true };
    }
  }, () => invoke({
    headers: {
      accept: "text/html",
      "content-type": "application/x-www-form-urlencoded"
    },
    body: encoded(validLead)
  }));

  assert.equal(calls.length, 2, "one email to AG Refining, one confirmation to the visitor");
  const [ownerEmail, confirmation] = calls.map(([, init]) => JSON.parse(init.body));
  assert.deepEqual(ownerEmail.to, ["dennis@agrefining.com"]);
  assert.equal(ownerEmail.reply_to, "maria@example.com");
  assert.deepEqual(confirmation.to, ["maria@example.com"]);
  assert.equal(confirmation.reply_to, "dennis@agrefining.com");
  assert.equal(confirmation.subject, "We've Received Your Request | AG Refining");
  assert.notEqual(calls[0][1].headers["Idempotency-Key"], calls[1][1].headers["Idempotency-Key"]);
  assert.equal(post.statusCode, 303);
  assert.equal(post.headers.location, "/api/leads?status=received&lang=en");
  assert.doesNotMatch(post.headers.location, /Maria|Gulf|Houston|xray|maria%40/i);

  const receipt = await invoke({
    method: "GET",
    headers: { accept: "text/html" },
    query: { status: "received", lang: "en" },
    url: post.headers.location
  });
  assert.equal(receipt.statusCode, 200);
  assert.equal(receipt.headers["content-type"], "text/html; charset=utf-8");
  assert.match(receipt.body, /data-lead-result="success"/);
  assert.match(receipt.body, /<meta name="robots" content="noindex,nofollow">/);
  assert.match(receipt.body, /Received Your Request/i);
  assert.match(receipt.body, /href="\/sell"/);
  assert.match(receipt.body, /href="tel:\+12818982719"/);
});

test("Spanish native validation and delivery failure stay Spanish", { concurrency: false }, async () => {
  const invalid = await invoke({
    headers: {
      accept: "text/html",
      "content-type": "application/x-www-form-urlencoded"
    },
    body: encoded({ ...validLead, locale: "es", email: "mal", phone: "1", details: "corto" })
  });
  assert.equal(invalid.statusCode, 422);
  assert.match(invalid.body, /<html lang="es">/);
  assert.match(invalid.body, /Revise los campos indicados/);
  assert.match(invalid.body, /correo electr[oó]nico v[aá]lido/i);
  assert.match(invalid.body, /href="\/vender"/);
  assert.doesNotMatch(invalid.body, /Please review the highlighted fields/);

  const unavailable = await withDelivery({ apiKey: undefined }, () => invoke({
    headers: {
      accept: "text/html",
      "content-type": "application/x-www-form-urlencoded"
    },
    body: encoded({ ...validLead, locale: "es" })
  }));
  assert.equal(unavailable.statusCode, 503);
  assert.match(unavailable.body, /<html lang="es">/);
  assert.match(unavailable.body, /Enviar estos datos por correo/);
  assert.match(unavailable.body, /href="\/vender"/);
  assert.doesNotMatch(unavailable.body, /Online delivery is being set up/);
});

test("enhanced JSON remains backward-compatible", { concurrency: false }, async () => {
  const jsonHeaders = { accept: "application/json", "content-type": "application/json" };
  const invalid = await invoke({ headers: jsonHeaders, body: { ...validLead, email: "bad" } });
  assert.equal(invalid.statusCode, 422);
  assert.equal(invalid.payload.message, "Please review the highlighted fields.");
  assert.equal(typeof invalid.payload.fields, "object");
  assert.equal(typeof invalid.payload.fields.email, "string");

  const success = await withDelivery({
    apiKey: "synthetic-test-key",
    fetchImpl: async () => ({ ok: true })
  }, () => invoke({ headers: jsonHeaders, body: validLead }));
  assert.equal(success.statusCode, 200);
  assert.equal(success.payload.ok, true);
  assert.equal(success.payload.confirmation.heading, "We've Received Your Request");

  const unavailable = await withDelivery({ apiKey: undefined }, () => invoke({ headers: jsonHeaders, body: validLead }));
  assert.equal(unavailable.statusCode, 503);
  assert.equal(typeof unavailable.payload.message, "string");
  assert.equal(unavailable.payload.fallback_email, "dennis@agrefining.com");

  const failed = await withDelivery({
    apiKey: "synthetic-test-key",
    fetchImpl: async () => ({ ok: false })
  }, () => invoke({ headers: jsonHeaders, body: validLead }));
  assert.equal(failed.statusCode, 502);
  assert.equal(failed.payload.fallback_email, "dennis@agrefining.com");
});

test("content negotiation selects safe browser and JSON defaults", { concurrency: false }, async () => {
  const native = await invoke({
    headers: { accept: "*/*", "content-type": "application/x-www-form-urlencoded" },
    body: encoded({ ...validLead, email: "bad" })
  });
  assert.equal(native.statusCode, 422);
  assert.equal(native.headers["content-type"], "text/html; charset=utf-8");

  const json = await invoke({
    headers: { "content-type": "application/json" },
    body: { ...validLead, email: "bad" }
  });
  assert.equal(json.statusCode, 422);
  assert.equal(json.headers["content-type"], "application/json; charset=utf-8");
  assert.equal(typeof json.payload.fields.email, "string");

  const browserGet = await invoke({
    method: "GET",
    headers: { accept: "text/html" },
    query: { lang: "es" },
    url: "/api/leads?lang=es"
  });
  assert.equal(browserGet.statusCode, 405);
  assert.equal(browserGet.headers["content-type"], "text/html; charset=utf-8");
  assert.match(browserGet.body, /href="\/vender"/);

  const jsonGet = await invoke({ method: "GET", headers: { accept: "application/json" } });
  assert.equal(jsonGet.statusCode, 405);
  assert.equal(jsonGet.payload.message, "Use the pickup request form.");
});

test("oversized and malformed bodies stay recoverable", { concurrency: false }, async () => {
  const oversizedHtml = await invoke({
    headers: {
      accept: "text/html",
      "content-type": "application/x-www-form-urlencoded",
      "content-length": "32001"
    },
    body: ""
  });
  assert.equal(oversizedHtml.statusCode, 413);
  assert.match(oversizedHtml.body, /href="tel:\+12818982719"/);
  assert.match(oversizedHtml.body, /href="\/sell"/);

  const oversizedJson = await invoke({
    headers: { accept: "application/json", "content-type": "application/json", "content-length": "32001" },
    body: "{}"
  });
  assert.equal(oversizedJson.statusCode, 413);
  assert.equal(typeof oversizedJson.payload.message, "string");

  const malformedHtml = await invoke({
    headers: { accept: "text/html", "content-type": "text/plain" },
    body: "{"
  });
  assert.equal(malformedHtml.statusCode, 400);
  assert.match(malformedHtml.body, /href="tel:\+12818982719"/);
  assert.match(malformedHtml.body, /href="\/sell"/);

  const malformedJson = await invoke({
    headers: { accept: "application/json", "content-type": "application/json" },
    body: "{"
  });
  assert.equal(malformedJson.statusCode, 400);
  assert.equal(typeof malformedJson.payload.message, "string");
});

test("honeypot native submissions do not deliver or disclose their contents", { concurrency: false }, async () => {
  let fetchCalls = 0;
  const response = await withDelivery({
    apiKey: "synthetic-test-key",
    fetchImpl: async () => {
      fetchCalls += 1;
      return { ok: true };
    }
  }, () => invoke({
    headers: { accept: "text/html", "content-type": "application/x-www-form-urlencoded" },
    body: encoded({ ...validLead, company_url: "https://spam.example/evil" })
  }));

  assert.equal(fetchCalls, 0);
  assert.equal(response.statusCode, 303);
  assert.equal(response.headers.location, "/api/leads?status=received&lang=en");
  assert.doesNotMatch(`${response.body}${response.headers.location}`, /spam|evil/i);
});

test("preferred pickup day and time reach the owner and the visitor", { concurrency: false }, async () => {
  const { cleanPickupDate } = await import("../api/leads.js");
  const now = new Date("2026-10-11T15:00:00Z");
  assert.equal(cleanPickupDate("2026-10-14", now), "2026-10-14");
  assert.equal(cleanPickupDate("2026-10-11", now), "2026-10-11");
  assert.equal(cleanPickupDate("2026-02-30", now), "", "impossible dates are dropped");
  assert.equal(cleanPickupDate("2025-01-01", now), "", "past dates are dropped");
  assert.equal(cleanPickupDate("2030-01-01", now), "", "dates over a year out are dropped");
  assert.equal(cleanPickupDate("<b>", now), "");

  const future = new Date(Date.now() + 3 * 86400 * 1000).toISOString().slice(0, 10);
  const sent = [];
  const response = await withDelivery({
    apiKey: "synthetic-test-key",
    fetchImpl: async (_url, init) => {
      sent.push(JSON.parse(init.body));
      return { ok: true };
    }
  }, () => invoke({
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ ...validLead, submission_key: "test-schedule-001", pickup_date: future, pickup_window: "afternoon" })
  }));
  assert.equal(response.statusCode, 200);
  assert.match(sent[0].text, /Preferred Day: \w+day, \w+ \d+, in the afternoon/);
  assert.match(sent[0].html, /href="tel:2815550144"/, "owner email has a one-tap call button");
  assert.match(sent[1].text, /You Asked For: \w+day, \w+ \d+, in the afternoon/);
  assert.match(sent[1].text, /call you at 281-555-0144 to confirm/, "confirmation never promises a booked time");
  assert.doesNotMatch(sent[1].text, /guarantee|confirmed for/i);
  assert.match(sent[1].text, /Bringing: X-Ray Film/, "visitors see the form's own material name");
});

test("a failed confirmation email never fails the lead", { concurrency: false }, async () => {
  let call = 0;
  const response = await withDelivery({
    apiKey: "synthetic-test-key",
    fetchImpl: async () => {
      call += 1;
      if (call === 2) throw new Error("visitor mailbox rejected");
      return { ok: true };
    }
  }, () => invoke({
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ ...validLead, submission_key: "test-confirm-fail" })
  }));
  assert.equal(response.statusCode, 200);
  assert.equal(call, 2);
});

test("Spanish visitors get a Spanish confirmation", { concurrency: false }, async () => {
  const sent = [];
  await withDelivery({
    apiKey: "synthetic-test-key",
    fetchImpl: async (_url, init) => {
      sent.push(JSON.parse(init.body));
      return { ok: true };
    }
  }, () => invoke({
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ ...validLead, locale: "es", submission_key: "test-es-confirm", pickup_window: "morning" })
  }));
  assert.equal(sent[1].subject, "Recibimos Su Solicitud | AG Refining");
  assert.match(sent[1].text, /^Recibimos Su Solicitud\n\nGracias, Maria\./);
  assert.match(sent[1].text, /Usted Pidió: por la mañana/);
  assert.match(sent[1].text, /Material: Película De Rayos X/);
  assert.match(sent[1].html, /<html lang="es">/);
});

test("delivery health check reports configuration without exposing secrets", { concurrency: false }, async () => {
  const on = await withDelivery({ apiKey: "synthetic-test-key" }, () => invoke({ method: "GET", query: { status: "health" }, headers: { accept: "application/json" } }));
  assert.deepEqual(on.payload, { delivery: true, provider: "resend", missing: [], storage: "not_bound", saved_leads: null, unsent_leads: null, possible_spam: null });
  assert.doesNotMatch(on.body, /synthetic/);
  const off = await withDelivery({ apiKey: undefined }, () => invoke({ method: "GET", query: { status: "health" }, headers: { accept: "text/html" } }));
  assert.deepEqual(off.payload, { delivery: false, provider: "resend", missing: ["RESEND_API_KEY"], storage: "not_bound", saved_leads: null, unsent_leads: null, possible_spam: null });
});

test("AG_LEAD_BCC_EMAIL copies the owner lead email only", { concurrency: false }, async () => {
  const calls = [];
  const previous = process.env.AG_LEAD_BCC_EMAIL;
  process.env.AG_LEAD_BCC_EMAIL = "team@example.com, not-an-email";
  try {
    await withDelivery({
      apiKey: "synthetic-test-key",
      fetchImpl: async (...args) => {
        calls.push(args);
        return { ok: true };
      }
    }, () => invoke({
      headers: { accept: "text/html", "content-type": "application/x-www-form-urlencoded" },
      body: encoded(validLead)
    }));
  } finally {
    if (previous === undefined) delete process.env.AG_LEAD_BCC_EMAIL;
    else process.env.AG_LEAD_BCC_EMAIL = previous;
  }
  const [ownerEmail, confirmation] = calls.map(([, init]) => JSON.parse(init.body));
  assert.deepEqual(ownerEmail.bcc, ["team@example.com"]);
  assert.equal(confirmation.bcc, undefined);
});

test("the short form delivers with only a name, phone and material", { concurrency: false }, async () => {
  const sent = [];
  const response = await withDelivery({
    apiKey: "synthetic-test-key",
    fetchImpl: async (_url, init) => {
      sent.push(JSON.parse(init.body));
      return { ok: true };
    }
  }, () => invoke({
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ ...validLead, submission_key: "test-short-form-001", email: "", location: "", details: "", business: "", quantity: "" })
  }));
  assert.equal(response.statusCode, 200);
  assert.equal(sent.length, 1, "the owner gets the lead; no courtesy email goes out without an address");
  assert.equal("reply_to" in sent[0], false, "no reply-to header when the visitor gave no email");
  assert.doesNotMatch(sent[0].text, /Not provided|Email:|Note:/, "unanswered fields are left out, not padded");
  assert.match(sent[0].text, /^New Request\n/);
  assert.doesNotMatch(sent[0].text, /Status:|Partial Lead/);
  assert.match(sent[0].html, /href="tel:/, "the owner email keeps its one-tap call button");
});

test("an unfinished lead sends one Partial email and never a courtesy email", { concurrency: false }, async () => {
  const sent = [];
  const keys = [];
  const deliver = (body) => withDelivery({
    apiKey: "synthetic-test-key",
    fetchImpl: async (_url, init) => {
      sent.push(JSON.parse(init.body));
      keys.push(init.headers["Idempotency-Key"]);
      return { ok: true };
    }
  }, () => invoke({ headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify(body) }));

  const base = { locale: "en", first_name: "Maria", last_name: "Lopez", phone: "281 555 0144", submission_key: "session-abc", form_started: Date.now() - 5000 };
  const partial = await deliver({ ...base, lead_status: "partial", lead_step: "material" });
  assert.equal(partial.statusCode, 200);
  assert.equal(sent.length, 1);
  assert.equal(keys[0], "session-abc-partial", "one person is one lead: the session id dedupes the notice");
  assert.equal(sent[0].subject, "Partial Lead: Maria Lopez, 281 555 0144");
  assert.match(sent[0].text, /Status: Still Filling In The Form/);
  assert.match(sent[0].text, /Stopped At: What They Are Bringing/);
  assert.match(sent[0].html, /href="tel:2815550144"/);

  const progress = await deliver({ ...base, lead_status: "progress", lead_step: "quantity", material: "silver_coins" });
  assert.equal(progress.statusCode, 200);
  assert.equal(sent.length, 1, "progress updates are logged, not emailed");

  const left = await deliver({ ...base, lead_status: "left", lead_step: "location", material: "silver_coins", quantity: "A few pieces" });
  assert.equal(left.statusCode, 200);
  assert.equal(sent.length, 2);
  assert.equal(keys[1], "session-abc-left");
  assert.equal(sent[1].subject, "Partial Lead Update: Maria Lopez, 281 555 0144");
  assert.match(sent[1].text, /Bringing: Silver Coins/);
  assert.match(sent[1].text, /Amount: A Few Pieces/);

  const complete = await deliver({ ...base, material: "silver_coins", quantity: "A few pieces", location: "Bring it to the shop" });
  assert.equal(complete.statusCode, 200);
  assert.equal(sent.length, 3, "the finished lead sends the normal owner email");
  assert.equal(keys[2], "session-abc");
  assert.match(sent[2].subject, /^New Request: Silver Coins From Maria Lopez$/);
  assert.match(sent[2].text, /^New Request\n/);
  assert.doesNotMatch(sent[2].text, /Status:|Partial Lead/);
  assert.match(sent[2].text, /How They Want To Sell: Bring It To The Shop/);
});

test("an unfinished lead without a usable phone is refused and sends nothing", { concurrency: false }, async () => {
  const sent = [];
  const response = await withDelivery({
    apiKey: "synthetic-test-key",
    fetchImpl: async (_url, init) => { sent.push(JSON.parse(init.body)); return { ok: true }; }
  }, () => invoke({
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ locale: "en", first_name: "Maria", phone: "12", lead_status: "partial", submission_key: "session-bad", form_started: Date.now() - 5000 })
  }));
  assert.equal(response.statusCode, 422);
  assert.equal(sent.length, 0);
});

test("every email shares one quiet layout with Title Case labels and a plain-text twin", { concurrency: false }, async () => {
  const { partialContent, confirmationContent, requestContent } = await import("../api/leads.js");
  const lead = { name: "Maria Lopez", phone: "(281) 555-0144", material: "silver_coins", quantity: "A box or bag", location: "Bring it to the shop", email: "maria@example.com", lead_status: "partial", lead_step: "material", locale: "en", pickup_window: "any", pickup_date: "" };
  for (const email of [requestContent(lead), partialContent(lead), partialContent({ ...lead, lead_status: "left" }), confirmationContent(lead)]) {
    assert.match(email.html, /^<!DOCTYPE html>/);
    assert.match(email.html, /<table role="presentation"/, "table layout for mail clients");
    assert.doesNotMatch(email.html, /<style|class="/, "inline styles only");
    assert.equal((email.html.match(/<a href="tel:[^"]*" style="display:block/g) || []).length, 1, "one button");
    assert.match(email.html, /9125 Airport Blvd\., Suite B-1, Houston, TX 77061/, "quiet footer with the address");
    assert.match(email.html, /\(281\) 898-2719/);
    assert.match(email.text, /9125 Airport Blvd\., Suite B-1, Houston, TX 77061/, "plain text carries the same footer");
    const labels = [...email.text.matchAll(/^([A-Za-z][A-Za-z ]+): /gm)].map((match) => match[1]).filter((label) => !/^Call /.test(label));
    assert.ok(labels.length >= 3);
    for (const label of labels) {
      assert.doesNotMatch(label, /(?:^| )[a-z]/, `"${label}" must be Title Case`);
    }
    assert.doesNotMatch(email.html, /text-transform/, "labels are Title Case text, never an uppercase transform");
    assert.doesNotMatch(email.html, /width:40%/, "labels stack above their values instead of sharing a narrow column");
    assert.match(email.html, /<img src="https:\/\/www\.agrefining\.com\/assets\/v2\/email-header-1200x400\.jpg" width="520" height="173" alt="AG Refining"/, "the header image is an absolute https JPEG with alt text");
    assert.match(email.html, /<td bgcolor="#102a43"[^>]*><img /, "a navy cell stands in when images are off");
    assert.equal((email.html.match(/<img /g) || []).length, 1);
    assert.doesNotMatch(email.html, />(?:Ag|AG Refining)<\/td>/);
    if (email.subject.startsWith("Partial")) {
      const note = "If a full request arrives from the same name and number, use that one.";
      assert.ok(email.html.includes(note) && email.text.includes(note));
    }
  }
});

test("partial lead emails always carry the Bringing row", { concurrency: false }, async () => {
  const { partialContent } = await import("../api/leads.js");
  const base = { name: "Maria Lopez", phone: "(281) 555-0144", quantity: "", location: "", email: "", lead_status: "partial", lead_step: "phone", locale: "en" };
  assert.match(partialContent({ ...base, material: "" }).text, /Bringing: Not Answered Yet/);
  assert.match(partialContent({ ...base, material: "old_trays", lead_status: "left" }).text, /Bringing: Old Trays/);
  assert.match(partialContent({ ...base, material: "silver_coins" }).text, /Bringing: Silver Coins/);
});

test("the Spanish confirmation shows the answers in Spanish", { concurrency: false }, async () => {
  const { confirmationContent } = await import("../api/leads.js");
  const lead = { name: "Maria Lopez", phone: "(281) 555-0144", material: "silver_coins", email: "maria@example.com", locale: "es", pickup_window: "any", pickup_date: "" };
  const cases = [["A few pieces", "Unas Pocas Piezas"], ["A box or bag", "Una Caja O Bolsa"], ["Business volume", "Volumen De Negocio"]];
  for (const [value, spanish] of cases) {
    assert.match(confirmationContent({ ...lead, quantity: value, location: "Bring it to the shop" }).text, new RegExp(`Cantidad: ${spanish}`));
  }
  const email = confirmationContent({ ...lead, quantity: "A few pieces", location: "Dennis comes to me" });
  assert.match(email.text, /Cómo Prefiere Vender: Dennis Viene A Mí/);
  assert.match(confirmationContent({ ...lead, quantity: "A few pieces", location: "Bring it to the shop" }).html, /Llevarlo A La Tienda/);
  assert.doesNotMatch(email.text, /A Few Pieces|Dennis Comes To Me/);
  assert.match(confirmationContent({ ...lead, locale: "en", quantity: "A few pieces", location: "Dennis comes to me" }).text, /Amount: A Few Pieces/);
});

test("the confirmation is written from the visitor's own answers", { concurrency: false }, async () => {
  const { confirmationContent } = await import("../api/leads.js");
  const base = { name: "Maria Lopez", phone: "(713) 555-0144", email: "maria@example.com", locale: "en", pickup_window: "any", pickup_date: "", business: "" };

  const personal = confirmationContent({ ...base, material: "gold", quantity: "A few pieces", location: "Bring it to the shop" });
  assert.equal(personal.subject, "We've Received Your Request | AG Refining");
  assert.match(personal.text, /^We've Received Your Request\n\nThank you, Maria\.\n\nDennis will call you at \(713\) 555-0144\./);
  assert.match(personal.text, /Bringing: Gold\nHow You Want To Sell: Bring It To The Shop\nAmount: A Few Pieces/);
  assert.match(personal.html, /We(?:'|&#0?39;|&apos;)ve Received Your Request/);
  assert.doesNotMatch(personal.html + personal.text, /Before You Visit|What Happens Next|Selling As/);
  assert.equal((personal.text.match(/9125 Airport Blvd/g) || []).length, 1);

  const business = confirmationContent({ ...base, material: "xray_film", quantity: "Business volume", location: "Dennis comes to me", business: "Gulf Medical Imaging" });
  assert.match(business.text, /Thank you, Maria\.\n\nDennis will call you at/);
  assert.match(business.text, /Bringing: X-Ray Film\nHow You Want To Sell: Dennis Comes To Me/);
  assert.match(business.text, /Business Name: Gulf Medical Imaging/);

  const unsure = confirmationContent({ ...base, material: "unknown", quantity: "A box or bag", location: "" });
  assert.match(unsure.text, /Amount: A Box Or Bag/);
  assert.doesNotMatch(unsure.text, /How You Want To Sell|Bring It To The Shop|Dennis Comes To Me/, "no line about a choice the visitor never made");

  for (const email of [personal, business, unsure]) {
    assert.match(email.text, /\(281\) 898-2719/);
    assert.doesNotMatch(`${email.text} ${email.html}`, /same day|within \d|24 hours|guarantee|top dollar|best price|\$\d/i, "no timeframe, price or promise");
    assert.doesNotMatch(email.html, /<script|javascript:/i);
  }

  const escaped = confirmationContent({ ...base, material: "gold", quantity: "", location: "", business: "<b>Acme</b>" });
  assert.doesNotMatch(escaped.html, /<b>Acme<\/b>/);
  assert.match(escaped.html, /&lt;b&gt;Acme&lt;\/b&gt;/);
});

test("the owner's New Request email carries every answer", { concurrency: false }, async () => {
  const { requestContent } = await import("../api/leads.js");
  const email = requestContent({ name: "Maria Lopez", phone: "(713) 555-0144", email: "maria@example.com", material: "dental_material", quantity: "Business volume", location: "Dennis comes to me", business: "Bay Dental Lab", details: "Two jars of crowns.", intent: "pickup", frequency: "unknown", preferred_contact: "phone", pickup_window: "any", pickup_date: "", attribution: { landing_page: "https://www.agrefining.com/sell" } });
  assert.equal(email.subject, "New Request: Dental Material From Maria Lopez");
  for (const line of ["Name: Maria Lopez", "Phone: (713) 555-0144", "Bringing: Dental Material", "Amount: Business Volume", "How They Want To Sell: Dennis Comes To Me", "Selling As: Business", "Business: Bay Dental Lab", "Email: maria@example.com", "Note: Two jars of crowns."]) {
    assert.ok(email.text.includes(line), line);
  }
  assert.match(email.text, /How They Found Us\nLanding Page: /);
  assert.doesNotMatch(email.text + email.html, /Status: Complete/);
  assert.equal((email.html.match(/href="tel:7135550144"/g) || []).length, 2);
  assert.match(email.html, /Maria Lopez[\s\S]*Dental Material[\s\S]*Call Maria[\s\S]*Business Volume/);
  assert.match(requestContent({ name: "Al Roe", phone: "7135550144", material: "gold", quantity: "A few pieces", location: "Bring it to the shop", pickup_window: "any" }).text, /Selling As: Personal/);
});

test("delivery settings can come from the host instead of process.env", { concurrency: false }, async () => {
  const sent = [];
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  globalThis.fetch = async (url, init) => { sent.push({ url, init, body: JSON.parse(init.body) }); return { ok: true }; };
  const run = async (env, body) => {
    const state = { statusCode: 200, payload: undefined };
    const res = { setHeader() { return res; }, status(code) { state.statusCode = code; return res; }, json(value) { state.payload = value; return res; }, send() { return res; }, end() { return res; } };
    await handler({ method: body ? "POST" : "GET", headers: { accept: "application/json", "content-type": "application/json" }, body, query: body ? {} : { status: "health" }, url: "/api/leads" }, res, { env });
    return state;
  };
  try {
    const lead = JSON.stringify({ ...validLead, submission_key: "test-env-arg" });
    const off = await run({}, lead);
    assert.equal(off.statusCode, 503);
    assert.equal(sent.length, 0);

    const resendEnv = { RESEND_API_KEY: "synthetic-resend", AG_LEAD_FROM_EMAIL: "AG Refining <hello@example.org>", AG_LEAD_TO_EMAIL: "owner@example.org", AG_LEAD_BCC_EMAIL: "copy@example.org" };
    assert.deepEqual((await run(resendEnv)).payload, { delivery: true, provider: "resend", missing: [], storage: "not_bound", saved_leads: null, unsent_leads: null, possible_spam: null });
    assert.equal((await run(resendEnv, lead)).statusCode, 200);
    assert.equal(sent.length, 2);
    assert.equal(sent[0].url, "https://api.resend.com/emails");
    assert.equal(sent[0].init.headers.Authorization, "Bearer synthetic-resend");
    assert.equal(sent[0].init.headers["Idempotency-Key"], "test-env-arg");
    assert.deepEqual(sent[0].body.to, ["owner@example.org"]);
    assert.deepEqual(sent[0].body.bcc, ["copy@example.org"]);
    assert.equal(sent[0].body.from, "AG Refining <hello@example.org>");
    assert.equal(sent[0].body.reply_to, "maria@example.com");
    assert.deepEqual(sent[1].body.to, ["maria@example.com"]);
    assert.equal(sent[1].body.reply_to, "owner@example.org");
    assert.equal(sent[1].body.bcc, undefined);

    sent.length = 0;
    const postmarkEnv = { AG_EMAIL_PROVIDER: "postmark", POSTMARK_SERVER_TOKEN: "synthetic-postmark", AG_LEAD_TO_EMAIL: "owner@example.org", AG_LEAD_BCC_EMAIL: "copy@example.org" };
    assert.deepEqual((await run({ AG_EMAIL_PROVIDER: "postmark" })).payload, { delivery: false, provider: "postmark", missing: ["POSTMARK_SERVER_TOKEN"], storage: "not_bound", saved_leads: null, unsent_leads: null, possible_spam: null });
    assert.equal((await run(postmarkEnv, lead)).statusCode, 200);
    assert.equal(sent.length, 2);
    assert.equal(sent[0].url, "https://api.postmarkapp.com/email");
    assert.equal(sent[0].init.headers["X-Postmark-Server-Token"], "synthetic-postmark");
    assert.equal(sent[0].body.To, "owner@example.org");
    assert.equal(sent[0].body.Bcc, "copy@example.org");
    assert.equal(sent[0].body.ReplyTo, "maria@example.com");
    assert.match(sent[0].body.Subject, /^New Request: /);
    assert.ok(sent[0].body.HtmlBody.startsWith("<!DOCTYPE html>") && sent[0].body.TextBody.startsWith("New Request"));
    assert.equal(sent[1].body.To, "maria@example.com");
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey !== undefined) process.env.RESEND_API_KEY = previousKey;
  }
});

test("both private receipt pages show a single call action without customer data", async () => {
  for (const lang of ["en", "es"]) {
    const result = await invoke({ method: "GET", query: { status: "received", lang }, headers: { accept: "text/html" } });
    assert.match(result.body, /class="flow-done-check"/);
    assert.match(result.body, lang === "es" ? /Recibimos Su Solicitud/ : /Received Your Request/);
    assert.match(result.body, lang === "es" ? /Llame al \(281\) 898-2719/ : /Call \(281\) 898-2719/);
    assert.equal((result.body.match(/href="tel:/g) || []).length, 1);
    assert.doesNotMatch(result.body, /Maria|555-0144|maria@example.com|<script/);
  }
});
