import { emailShell, emailPlain, PHONE_DISPLAY, PHONE_HREF } from "../src/email-layout.mjs";
import { questions } from "../src/questions.mjs";
import {
  REVIEW_FORM_ENUMS,
  escapeHtml,
  materialLabel,
  normalizeLocale,
  renderReviewForm
} from "../src/review-form.mjs";
import { emailConfig, sendEmail } from "../src/email-provider.mjs";
import { leadStore, leadRecord } from "../src/lead-store.mjs";
import { verify as ownerSession, readCookie } from "./owner.js";

const MAX_BODY_BYTES = 32_000;
const MATERIALS = new Set(REVIEW_FORM_ENUMS.materials);
const FREQUENCIES = new Set(REVIEW_FORM_ENUMS.frequencies);
const CONTACT_METHODS = new Set(REVIEW_FORM_ENUMS.contactMethods);
const PICKUP_WINDOWS = new Set(REVIEW_FORM_ENUMS.pickupWindows);

const RESPONSE_COPY = {
  en: {
    validationMessage: "Please review the highlighted fields.",
    validationHeading: "Please review the highlighted fields.",
    validationIntro: "Correct the fields below, then send the request again.",
    fields: {
      name: "Enter your name.",
      email: "Enter a valid email.",
      phone: "Enter a valid phone number.",
      material: "Choose the closest material type.",
      location: "Enter the pickup city or address.",
      details: "Add a little more detail about the material."
    },
    deliverySetup: "Online delivery is being set up. Call AG Refining or email these details instead.",
    deliveryFailure: "The request could not be delivered. Call AG Refining or email these details instead.",
    deliveryHeading: "Keep your request moving.",
    emailDetails: "Email these details",
    call: `Call ${PHONE_DISPLAY}`,
    returnToForm: "Return to the pickup form",
    successHeading: "We've Received Your Request",
    successMessage: "Dennis will contact you the way you requested.",
    receiptLabel: "Request receipt",
    oversized: "The request is too large. Please call AG Refining.",
    malformed: "The request could not be read. Please review the form.",
    method: "Use the pickup request form.",
    requestHeading: "Use the pickup request form.",
    skip: "Skip to content",
    siteLabel: "AG Refining",
    emailSubject: "AG Refining pickup request",
    notProvided: "Not provided"
  },
  es: {
    validationMessage: "Revise los campos indicados.",
    validationHeading: "Revise los campos indicados.",
    validationIntro: "Corrija los campos siguientes y vuelva a enviar la solicitud.",
    fields: {
      name: "Escriba su nombre.",
      email: "Escriba un correo electrónico válido.",
      phone: "Escriba un número de teléfono válido.",
      material: "Seleccione el tipo de material más cercano.",
      location: "Escriba la ciudad o dirección de recogida.",
      details: "Añada un poco más de información sobre el material."
    },
    deliverySetup: "El envío en línea se está configurando. Llame a AG Refining o envíe estos datos por correo.",
    deliveryFailure: "No se pudo entregar la solicitud. Llame a AG Refining o envíe estos datos por correo.",
    deliveryHeading: "Mantenga su solicitud en marcha.",
    emailDetails: "Enviar estos datos por correo",
    call: `Llame al ${PHONE_DISPLAY}`,
    returnToForm: "Volver al formulario de recogida",
    successHeading: "Recibimos Su Solicitud",
    successMessage: "Dennis se comunicará con usted por el medio que eligió.",
    receiptLabel: "Comprobante de solicitud",
    oversized: "La solicitud es demasiado grande. Llame a AG Refining.",
    malformed: "No se pudo leer la solicitud. Revise el formulario.",
    method: "Use el formulario de solicitud de recogida.",
    requestHeading: "Use el formulario de solicitud de recogida.",
    skip: "Saltar al contenido",
    siteLabel: "AG Refining",
    emailSubject: "Solicitud de recogida de AG Refining",
    notProvided: "No indicado"
  }
};

function text(value, max = 1000) {
  return String(value || "").trim().slice(0, max);
}

function cleanAttribution(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => /^[a-z_]+$/i.test(key))
      .slice(0, 12)
      .map(([key, item]) => [key, text(item, 1000)])
  );
}

function readBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  const raw = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : req.body;
  if (typeof raw !== "string") return {};
  const contentType = String(req.headers?.["content-type"] || "").split(";", 1)[0].trim().toLowerCase();
  if (contentType === "application/x-www-form-urlencoded") {
    return Object.fromEntries(new URLSearchParams(raw));
  }
  if (contentType === "application/json") return JSON.parse(raw);
  throw new SyntaxError("Unsupported request body");
}

function responseFormat(req) {
  const accept = String(req.headers?.accept || "").toLowerCase();
  const contentType = String(req.headers?.["content-type"] || "").toLowerCase();
  if (accept.includes("application/json") || contentType.includes("application/json")) return "json";
  return "html";
}

function queryValue(req, name) {
  const direct = req.query?.[name];
  if (Array.isArray(direct)) return direct[0] || "";
  if (direct !== undefined && direct !== null) return String(direct);
  try {
    return new URL(req.url || "/api/leads", "https://agrefining.invalid").searchParams.get(name) || "";
  } catch {
    return "";
  }
}

function formPath(locale) {
  return locale === "es" ? "/vender" : "/sell";
}

function validate(payload) {
  const fields = {};
  const copy = RESPONSE_COPY[payload.locale].fields;
  if (payload.name.length < 2) fields.name = copy.name;
  // Email is optional on the short form; when given it must be valid.
  if (payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) fields.email = copy.email;
  if (payload.phone.replace(/\D/g, "").length < 7) fields.phone = copy.phone;
  if (!MATERIALS.has(payload.material)) fields.material = copy.material;
  return fields;
}

// Accept only a real calendar date (YYYY-MM-DD) from today up to a year out.
export function cleanPickupDate(value, now = new Date()) {
  const raw = text(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const date = new Date(`${raw}T12:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) return "";
  const today = new Date(now.getTime() - 36 * 3600 * 1000).toISOString().slice(0, 10);
  const limit = new Date(now.getTime() + 366 * 86400 * 1000).toISOString().slice(0, 10);
  return raw >= today && raw <= limit ? raw : "";
}

export function pickupSummary(payload, locale = "en") {
  if (!payload.pickup_date && payload.pickup_window === "any") return "";
  const date = payload.pickup_date
    ? new Date(`${payload.pickup_date}T12:00:00Z`).toLocaleDateString(locale === "es" ? "es-US" : "en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })
    : "";
  const phrases = locale === "es"
    ? { morning: "por la mañana", midday: "al mediodía", afternoon: "por la tarde" }
    : { morning: "in the morning", midday: "around midday", afternoon: "in the afternoon" };
  const window = phrases[payload.pickup_window] || "";
  return [date, window].filter(Boolean).join(", ");
}

function label(value) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// Answers arrive as plain phrases ("A box or bag"); in an email every value reads as Title Case.
const titled = (value) => String(value || "").replace(/(^|[\s/(-])([a-záéíóúñ])/g, (_, lead, letter) => `${lead}${letter.toUpperCase()}`);
const telHref = (phone) => `tel:${String(phone || "").replace(/[^\d+]/g, "")}`;
const firstNameOf = (name) => String(name || "").trim().split(/\s+/)[0] || "Them";
// Only the rows the visitor actually answered. Empty and default values are left out.
const filled = (rows) => rows.filter(([, value]) => value);

// The step flow treats dental and industrial material, and "Business volume", as a business sale.
// A business name settles it either way.
const BUSINESS_MATERIALS = new Set(["dental_material", "xray_film", "industrial_silver", "silver_flake", "laboratory_silver", "silver_solder", "silver_oxide_batteries"]);
const sellsAsBusiness = (payload) => Boolean(payload.business)
  || /business volume/i.test(payload.quantity || "")
  || BUSINESS_MATERIALS.has(payload.material);

// The owner's "New Request" email: every answer, one tap to call back.
const receivedLabel = (iso) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function requestContent(payload) {
  // The form's own name for the material ("X-Ray Film"), not the raw value.
  const bringing = titled(materialLabel(payload.material)) || label(payload.material);
  const parts = {
    lang: "en",
    preheader: `${payload.name}, ${payload.phone}`,
    heading: "New Request",
    contact: { name: payload.name, bringing },
    button: { label: `Call ${firstNameOf(payload.name)}`, href: telHref(payload.phone), plain: payload.phone },
    note: payload.received_at ? "This request was saved while email was off." : "",
    rows: filled([
      ["Received", payload.received_at ? receivedLabel(payload.received_at) : ""],
      ["Amount", titled(payload.quantity)],
      ["How They Want To Sell", titled(payload.location)],
      ["Selling As", sellsAsBusiness(payload) ? "Business" : "Personal"],
      ["Business", payload.business],
      ["Email", payload.email],
      ["Request", payload.intent === "quote" ? "Quote" : ""],
      ["Frequency", payload.frequency === "recurring" ? "Recurring" : ""],
      ["Preferred Day", pickupSummary(payload)],
      ["Preferred Contact", payload.preferred_contact === "email" ? "Email" : ""],
      ["Note", payload.details]
    ]),
    secondary: Object.entries(payload.attribution || {}).map(([key, value]) => [label(key), value])
  };
  return { subject: `New Request: ${bringing} From ${payload.name}`, text: emailPlain(parts), html: emailShell(parts) };
}

// Every line here is something the site already says. No price, no timeframe, no promise.
const CONFIRMATION_COPY = {
  en: {
    subject: "We've Received Your Request | AG Refining",
    heading: "We've Received Your Request",
    thanks: (name) => `Thank you, ${name}.`,
    nextCall: (phone, pickup) => `Dennis will call you at ${phone}${pickup ? " to confirm the details and a time" : ""}.`,
    call: `Call ${PHONE_DISPLAY}`,
    requested: "You Asked For",
    material: "Bringing",
    amount: "Amount",
    business: "Business Name",
    location: "How You Want To Sell"
  },
  es: {
    subject: "Recibimos Su Solicitud | AG Refining",
    heading: "Recibimos Su Solicitud",
    thanks: (name) => `Gracias, ${name}.`,
    nextCall: (phone, pickup) => `Dennis le llamará al ${phone}${pickup ? " para confirmar los detalles y la hora" : ""}.`,
    call: `Llame al ${PHONE_DISPLAY}`,
    requested: "Usted Pidió",
    material: "Material",
    amount: "Cantidad",
    business: "Nombre Del Negocio",
    location: "Cómo Prefiere Vender"
  }
};

// The form posts its answers as the English phrases; the Spanish confirmation shows them in Spanish.
const SPANISH_ANSWERS = {
  "a few pieces": "Unas Pocas Piezas",
  "a box or bag": "Una Caja O Bolsa",
  "business volume": "Volumen De Negocio",
  "bring it to the shop": "Llevarlo A La Tienda",
  "dennis comes to me": "Dennis Viene A Mí"
};
const answerLabel = (value, locale) => (locale === "es" && SPANISH_ANSWERS[String(value || "").trim().toLowerCase()]) || titled(value);

export function confirmationScreen(payload) {
  const locale = normalizeLocale(payload.locale);
  const copy = CONFIRMATION_COPY[locale];
  return {
    heading: copy.heading,
    thanks: copy.thanks(firstNameOf(payload.name)),
    steps: [copy.nextCall(payload.phone, pickupSummary(payload, locale))],
    call: copy.call
  };
}

export function confirmationContent(payload) {
  const locale = normalizeLocale(payload.locale);
  const copy = CONFIRMATION_COPY[locale];
  const { heading, thanks, steps, call } = confirmationScreen(payload);
  const parts = {
    lang: locale,
    preheader: steps[0],
    heading,
    lines: [thanks, ...steps],
    button: { label: call, href: `tel:${PHONE_HREF}`, plain: PHONE_DISPLAY },
    rows: filled([
      [copy.material, titled(materialLabel(payload.material, locale))],
      [copy.requested, pickupSummary(payload, locale)],
      [copy.location, answerLabel(payload.location, locale)],
      [copy.business, payload.business],
      [copy.amount, answerLabel(payload.quantity, locale)]
    ]).slice(0, 3)
  };
  return { subject: copy.subject, text: emailPlain(parts), html: emailShell(parts) };
}

// Courtesy confirmation to the visitor. Never blocks or fails the lead itself.
async function sendConfirmation(env, payload) {
  // No address, no courtesy email. The owner still gets the lead.
  if (!payload.email) return;
  try {
    const content = confirmationContent(payload);
    await sendEmail(env, {
      to: payload.email,
      replyTo: emailConfig(env).owner,
      subject: content.subject,
      text: content.text,
      html: content.html,
      idempotencyKey: `${payload.submission_key}-confirmation`
    });
  } catch {
    // The owner already has the lead; a missed courtesy email is not a failed request.
  }
}

const LEAD_STAGES = new Set(["partial", "progress", "left", "complete"]);
const STEP_LABELS = {
  name: "Name",
  first_name: "First Name",
  last_name: "Last Name",
  phone: "Phone",
  material: "What They Are Bringing",
  quantity: "How Much",
  business: "Business Name",
  location: "How They Want To Sell",
  email: "Email"
};

// The host keeps function logs: search "LEAD_PROGRESS" to see how far each session got, and
// "LEAD_UNDELIVERED" for a finished request whose email could not be sent.
function logLead(tag, payload) {
  console.log(`${tag} ${JSON.stringify({
    session: payload.submission_key,
    status: payload.lead_status,
    step: payload.lead_step,
    name: payload.name,
    phone: payload.phone,
    material: payload.material,
    quantity: payload.quantity,
    location: payload.location
  })}`);
}

export function partialContent(payload) {
  const left = payload.lead_status === "left";
  // A saved request sent later, from the backlog: labeled Unfinished, with when it came in.
  const saved = Boolean(payload.received_at);
  const reach = payload.phone || payload.email;
  const heading = saved ? "Unfinished Request" : left ? "Partial Lead Update" : "Partial Lead";
  const parts = {
    lang: "en",
    preheader: `${payload.name}, ${reach}`,
    heading,
    contact: {
      name: payload.name,
      bringing: MATERIALS.has(payload.material) ? label(payload.material) : titled(String(payload.material || "").replaceAll("_", " ")) || "Not Answered Yet"
    },
    lines: saved ? [`Started on ${receivedLabel(payload.received_at)} and saved while email was off.`] : [],
    button: payload.phone
      ? { label: `Call ${firstNameOf(payload.name)}`, href: telHref(payload.phone), plain: payload.phone }
      : { label: `Email ${firstNameOf(payload.name)}`, href: `mailto:${payload.email}`, plain: payload.email },
    rows: [
      ["Status", saved ? "Unfinished" : left ? "Left Before Finishing" : "Still Filling In The Form"],
      ["Stopped At", STEP_LABELS[payload.lead_step] || payload.lead_step || "Phone"],
      ...filled([
        ["Amount", titled(payload.quantity)],
        ["How They Want To Sell", titled(payload.location)],
        ["Email", payload.phone && payload.email]
      ])
    ],
    note: "If a full request arrives from the same name and number, use that one."
  };
  return { subject: `${heading}: ${payload.name}, ${reach}`, text: emailPlain(parts), html: emailShell(parts) };
}

// One "Partial Lead" email when a valid phone first arrives, and at most one "Partial lead update"
// if the visitor leaves later without finishing. Same sender, recipient and copy list as full leads.
async function sendPartial(env, payload) {
  const config = emailConfig(env);
  const content = partialContent(payload);
  return sendEmail(env, {
    to: config.owner,
    bcc: config.bcc,
    subject: content.subject,
    text: content.text,
    html: content.html,
    idempotencyKey: `${payload.submission_key}-${payload.lead_status}`
  });
}

// A finished request: the owner's "New Request" first, then the visitor's confirmation.
async function deliverLead(env, payload) {
  const config = emailConfig(env);
  const content = requestContent(payload);
  const delivery = await sendEmail(env, {
    to: config.owner,
    bcc: config.bcc,
    replyTo: payload.email,
    subject: content.subject,
    text: content.text,
    html: content.html,
    idempotencyKey: payload.submission_key
  });
  if (delivery.configured) await sendConfirmation(env, payload);
  return delivery;
}

// The sent mark is what stops a repeat, so one failed write gets a second try.
async function markSentSurely(store, id) {
  try { return await store.markSent(id); } catch { return store.markSent(id); }
}

// Saved requests that never reached the owner by email go out once, oldest first, and are marked
// sent so they never repeat. The customer is not emailed again here.
const FLUSH_ON_LEAD = 10;
const FLUSH_ON_BUTTON = 50;
export async function flushUnsent(env, store, { limit = FLUSH_ON_BUTTON, skip = "" } = {}) {
  const config = emailConfig(env);
  if (!store.bound || !config.configured) return { configured: config.configured, sent: 0 };
  let sent = 0;
  for (const record of await store.unsent(limit)) {
    if (record.id === skip) continue;
    try {
      const unfinished = record.status === "unfinished";
      const content = unfinished
        ? partialContent({ ...record.answers, lead_status: "left", lead_step: record.step, received_at: record.at })
        : requestContent({ ...record.answers, attribution: record.source, received_at: record.at });
      const delivery = await sendEmail(env, {
        to: config.owner,
        bcc: config.bcc,
        replyTo: record.answers.email,
        subject: content.subject,
        text: content.text,
        html: content.html,
        // The finished request's key is the one its first email used, so a request whose sent
        // mark was lost is not delivered twice.
        idempotencyKey: unfinished ? `${record.id}-unfinished` : record.id
      });
      if (!delivery.configured) break;
      await markSentSurely(store, record.id);
      sent += 1;
    } catch {
      break;      // the provider is refusing; leave the rest saved for the next try
    }
  }
  return { configured: true, sent };
}

// The owner's Leads screen. Same cookie as /api/owner; nothing here answers without it.
function leadView(record) {
  const a = record.answers || {};
  return {
    id: record.id,
    at: record.at,
    language: record.language,
    name: a.name || "",
    phone: a.phone || "",
    email: a.email || "",
    business: a.business || "",
    bringing: titled(materialLabel(a.material)) || label(a.material),
    amount: titled(a.quantity),
    how: titled(a.location),
    note: a.details || "",
    page: record.page || "",
    emailed: Boolean(record.emailed),
    unfinished: record.status === "unfinished",
    spam: Boolean(record.spam)
  };
}
async function ownerLeads(req, res, env) {
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (!ownerSession(readCookie(req.headers?.cookie), env)) return res.status(401).json({ ok: false });
  const store = leadStore(env);
  if (!store.bound) return res.status(200).json({ ok: true, storage: false, delivery: emailConfig(env).configured, leads: [], unsent: 0 });
  try {
    let flushed = null;
    if (req.method === "POST") {
      let action = "";
      try { action = text(readBody(req).action, 20); } catch { action = ""; }
      if (action !== "flush") return res.status(400).json({ ok: false });
      flushed = (await flushUnsent(env, store)).sent;
    }
    // Possible spam is left out unless the owner asks to see it (?spam=1).
    const wantSpam = queryValue(req, "spam") === "1";
    const leads = (await store.list(200, { spam: wantSpam })).map(leadView);
    const counts = await store.counts();
    return res.status(200).json({
      ok: true,
      storage: true,
      delivery: emailConfig(env).configured,
      leads,
      unsent: counts.unsent,
      spam: counts.spam,
      ...(flushed === null ? {} : { flushed })
    });
  } catch {
    return res.status(502).json({ ok: false });
  }
}

function renderLeadPage({ locale, state, heading, message, content = "" }) {
  const language = normalizeLocale(locale);
  const copy = RESPONSE_COPY[language];
  return `<!doctype html>
<html lang="${language}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <meta name="theme-color" content="#f1ede4">
    <meta name="robots" content="noindex,nofollow">
    <title>${escapeHtml(heading)} | AG Refining</title>
    <link rel="icon" href="/assets/ag-mark-path.svg" type="image/svg+xml">
    <link rel="stylesheet" href="/style.css?v=20261217-confirmation">
  </head>
  <body data-design="silver-atelier" class="lead-result-page">
    <a class="skip" href="#main">${copy.skip}</a>
    <main id="main" class="lead-result${state === "success" ? " portal" : ""}" data-lead-result="${escapeHtml(state)}">
      ${state === "success" ? `<div class="portal-backdrop" aria-hidden="true"></div>
      <a class="portal-close" href="${formPath(language)}" aria-label="${copy.returnToForm}">${language === "es" ? "Cerrar" : "Close"}<span aria-hidden="true"></span></a>
      <div class="portal-body"><div class="portal-card flow-done">
        <span class="flow-done-check" aria-hidden="true"></span>
        <h1>${escapeHtml(heading)}</h1>
        <p>${language === "es" ? "Gracias." : "Thank you."}</p>
        <p>${escapeHtml(message)}</p>
        <a class="button button-primary" href="tel:${PHONE_HREF}">${copy.call}</a>
      </div></div>` : `<div class="shell lead-result-shell">
        <a class="brand" href="${formPath(language)}" aria-label="${copy.siteLabel}"><img src="/assets/ag-mark-path.svg" alt="" width="48" height="48"><span class="brand-word"><strong>AG</strong> Refining</span></a>
        <p class="eyebrow">${copy.receiptLabel}</p>
        <h1>${escapeHtml(heading)}</h1>
        <p class="lead-result-message">${escapeHtml(message)}</p>
        ${content}
      </div>`}
    </main>
  </body>
</html>`;
}

function sendHtml(res, status, html) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.status(status).send(html);
}

function actionLinks(locale, { includeEmail = "" } = {}) {
  const copy = RESPONSE_COPY[locale];
  const emailAction = includeEmail
    ? `<a class="button button-secondary" href="${escapeHtml(includeEmail)}">${copy.emailDetails}</a>`
    : "";
  return `<div class="lead-result-actions"><a class="button button-primary" href="tel:${PHONE_HREF}">${copy.call}</a>${emailAction}<a class="text-link" href="${formPath(locale)}">${copy.returnToForm}</a></div>`;
}

function fallbackMailto(payload, recipient) {
  const copy = RESPONSE_COPY[payload.locale];
  const labels = payload.locale === "es"
    ? ["Nombre", "Empresa", "Teléfono", "Correo electrónico", "Material", "Cantidad", "Ubicación", "Frecuencia", "Recogida preferida", "Detalles"]
    : ["Name", "Business", "Phone", "Email", "Material", "Amount", "Location", "Frequency", "Preferred pickup", "Details"];
  const values = [
    payload.name,
    payload.business || copy.notProvided,
    payload.phone,
    payload.email,
    payload.material,
    payload.quantity || copy.notProvided,
    payload.location,
    payload.frequency,
    pickupSummary(payload, payload.locale) || copy.notProvided,
    payload.details
  ];
  const body = labels.map((name, index) => `${name}: ${values[index]}`).join("\n");
  return `mailto:${recipient}?subject=${encodeURIComponent(copy.emailSubject)}&body=${encodeURIComponent(body)}`;
}

function requestErrorResponse(res, format, locale, status, message) {
  if (format === "json") return res.status(status).json({ message });
  const copy = RESPONSE_COPY[locale];
  return sendHtml(res, status, renderLeadPage({
    locale,
    state: "request-error",
    heading: copy.requestHeading,
    message,
    content: actionLinks(locale)
  }));
}

function receiptResponse(res, format, locale, confirmation) {
  if (format === "json") return res.status(200).json(confirmation ? { ok: true, confirmation } : { ok: true });
  res.setHeader("Location", `/api/leads?status=received&lang=${locale}`);
  return res.status(303).end();
}

// The third argument lets a host pass its own settings object (a Cloudflare Worker's env); Vercel
// and a Worker with nodejs_compat both fill process.env, which is the default.
export default async function handler(req, res, { env = process.env } = {}) {
  res.setHeader("Cache-Control", "no-store");
  const format = responseFormat(req);
  const view = queryValue(req, "view");
  if (view === "questions" || view === "owner-questions") {
    const owner = view === "owner-questions";
    let authenticated = false;
    try { authenticated = owner && ownerSession(readCookie(req.headers?.cookie), env); } catch { /* invalid cookie */ }
    return questions(req, res, env, owner, authenticated, readBody, queryValue(req, "list"), queryValue(req, "offset"));
  }
  const queryLocale = normalizeLocale(queryValue(req, "lang"));

  if (req.method === "GET" && queryValue(req, "status") === "health") {
    // Names only, never values: enough to see from outside what is left to set.
    // Lead storage is reported as a state and two counts. No names, numbers or answers.
    const { configured, provider, missing } = emailConfig(env);
    const store = leadStore(env);
    let storage = store.bound ? "ready" : "not_bound";
    let counts = { saved: null, unsent: null, spam: null };
    if (store.bound) {
      try { counts = await store.counts(); } catch { storage = "error"; }
    }
    return res.status(200).json({ delivery: configured, provider, missing, storage, saved_leads: counts.saved, unsent_leads: counts.unsent, possible_spam: counts.spam });
  }

  if (req.method === "GET" && format === "html" && queryValue(req, "status") === "received") {
    const copy = RESPONSE_COPY[queryLocale];
    return sendHtml(res, 200, renderLeadPage({
      locale: queryLocale,
      state: "success",
      heading: copy.successHeading,
      message: copy.successMessage
    }));
  }

  if (queryValue(req, "view") === "owner" && ["GET", "POST"].includes(req.method)) return ownerLeads(req, res, env);

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, GET");
    return requestErrorResponse(res, format, queryLocale, 405, RESPONSE_COPY[queryLocale].method);
  }

  const contentLength = Number(req.headers?.["content-length"] || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return requestErrorResponse(res, format, queryLocale, 413, RESPONSE_COPY[queryLocale].oversized);
  }

  let body;
  try {
    body = readBody(req);
  } catch {
    return requestErrorResponse(res, format, queryLocale, 400, RESPONSE_COPY[queryLocale].malformed);
  }

  const locale = normalizeLocale(text(body.locale, 2));
  const copy = RESPONSE_COPY[locale];
  const frequency = text(body.frequency, 30);
  const preferredContact = text(body.preferred_contact, 20);
  const formStarted = Number(body.form_started || 0);
  // The one-field flow posts first and last name separately; older clients post "name".
  const firstName = text(body.first_name, 60);
  const lastName = text(body.last_name, 60);
  const stage = LEAD_STAGES.has(text(body.lead_status, 20)) ? text(body.lead_status, 20) : "complete";
  const payload = {
    name: text(body.name, 120) || [firstName, lastName].filter(Boolean).join(" "),
    lead_status: stage,
    lead_step: text(body.lead_step, 40),
    business: text(body.business, 180),
    phone: text(body.phone, 80),
    email: text(body.email, 254).toLowerCase(),
    intent: ["pickup", "quote"].includes(text(body.intent, 20)) ? text(body.intent, 20) : "pickup",
    material: text(body.material, 60),
    quantity: text(body.quantity, 120),
    location: text(body.location, 180),
    frequency: FREQUENCIES.has(frequency) ? frequency : "unknown",
    preferred_contact: CONTACT_METHODS.has(preferredContact) ? preferredContact : "phone",
    details: text(body.details, 4000),
    pickup_date: cleanPickupDate(body.pickup_date),
    pickup_window: PICKUP_WINDOWS.has(text(body.pickup_window, 20)) ? text(body.pickup_window, 20) : "any",
    company_url: text(body.company_url, 300),
    form_started: formStarted,
    submission_key: text(body.submission_key, 100) || `lead-${Date.now()}`,
    locale,
    attribution: cleanAttribution(body.attribution)
  };

  const hasTimingSignal = Number.isFinite(formStarted) && formStarted > 0;
  const tooFast = hasTimingSignal && Date.now() - formStarted < 700;
  const store = leadStore(env);
  const reachable = payload.phone.replace(/\D/g, "").length >= 7 || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email);
  const keep = async (options) => {
    try { return await store.save(leadRecord(payload, Date.now(), options)); } catch { return false; }
  };

  // The hidden field was filled or the form came back too fast. Never emailed, but kept and flagged,
  // so a real person caught by mistake still shows for the owner under Possible Spam.
  if (payload.company_url || tooFast) {
    if (payload.name && reachable) await keep({ status: stage === "complete" ? "complete" : "unfinished", spam: payload.company_url ? "hidden_field" : "too_fast" });
    return receiptResponse(res, format, locale);
  }

  // Unfinished leads from the step flow. One person is one lead: the browser's session id
  // (submission_key) is the idempotency key, so a repeat of the same stage never sends twice.
  if (stage !== "complete") {
    if (payload.name.length < 1 || !reachable) {
      return res.status(422).json({ ok: false });
    }
    logLead("LEAD_PROGRESS", payload);
    // A name and a way to reach them is a lead, finished or not: saved as Unfinished, and the same
    // record is updated if they go on (or finish) later.
    const kept = await keep({ status: "unfinished" });
    if (stage === "progress") return res.status(200).json({ ok: true });
    try {
      const partial = await sendPartial(env, payload);
      if (partial.configured && kept) await markSentSurely(store, payload.submission_key);
    } catch {
      // A missed partial notice never blocks the visitor; the function log above still has it.
    }
    return res.status(200).json({ ok: true });
  }

  const fields = validate(payload);
  if (Object.keys(fields).length) {
    if (format === "json") return res.status(422).json({ message: copy.validationMessage, fields });
    const retryValues = { ...payload, attribution: undefined, company_url: undefined };
    const content = `<p><a class="text-link" href="${formPath(locale)}">${copy.returnToForm}</a></p>${renderReviewForm({
      locale,
      values: retryValues,
      fieldErrors: fields
    })}`;
    return sendHtml(res, 422, renderLeadPage({
      locale,
      state: "validation",
      heading: copy.validationHeading,
      message: copy.validationIntro,
      content
    }));
  }

  // Save first, so the request exists whatever happens to the email.
  const saved = await keep({ status: "complete" });
  const done = () => receiptResponse(res, format, locale, confirmationScreen(payload));

  let configured = false;
  let failed = false;
  try {
    configured = (await deliverLead(env, payload)).configured;
  } catch {
    failed = true;
  }

  if (configured && !failed) {
    if (saved) {
      try {
        await markSentSurely(store, payload.submission_key);
        // Email works now: anything saved while it was off goes to the owner once.
        await flushUnsent(env, store, { limit: FLUSH_ON_LEAD, skip: payload.submission_key });
      } catch {
        // The visitor's request is sent; a missed mark or backlog pass is retried on the next lead.
      }
    }
    return done();
  }

  // No email, but the request is saved where the owner sees it: that is a received request.
  logLead("LEAD_UNDELIVERED", payload);
  if (saved) return done();

  // Neither email nor storage took it. Say so and hand the visitor the phone and an email link.
  const status = failed ? 502 : 503;
  const message = failed ? copy.deliveryFailure : copy.deliverySetup;
  if (format === "json") return res.status(status).json({ message, fallback_email: emailConfig(env).owner });
  const mailto = fallbackMailto(payload, emailConfig(env).owner);
  return sendHtml(res, status, renderLeadPage({
    locale,
    state: "delivery-failure",
    heading: copy.deliveryHeading,
    message,
    content: actionLinks(locale, { includeEmail: mailto })
  }));
}
