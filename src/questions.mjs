import { createHash, randomUUID } from "node:crypto";
import { review, fingerprint, hasPlaceholder } from "./owner/question-privacy.mjs";

// Separate namespace inside LEADS. One record per question. Only a published
// projection can cross the public boundary, including during KV propagation.
const prefix = "question:";
const windowMs = 15 * 60 * 1000;
const recent = new Map();

async function allowed(kv, req) {
  const headers = req.headers || {};
  const ip = headers["cf-connecting-ip"] || String(headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress || "unknown";
  const now = Date.now();
  const key = "ask-limit:" + createHash("sha256").update(ip + ":" + Math.floor(now / windowMs)).digest("hex");
  // Reserve locally before awaiting the eventually consistent cross-worker counter.
  for (const [k, entry] of recent) if (entry.until < now) recent.delete(k);
  const entry = recent.get(key) || { count: 0, until: now + windowMs };
  if (entry.count >= 3) return false;
  entry.count++;
  recent.set(key, entry);
  // Distinct expiring slots avoid KV's one-write-per-second limit per key.
  const reserved = entry.count;
  let slot = reserved;
  while (slot <= 3 && await kv.get(key + ":" + slot)) slot++;
  if (slot > 3) return false;
  entry.count = Math.max(entry.count, slot);
  await kv.put(key + ":" + slot, "1", { expirationTtl: 1800 });
  return true;
}

async function keysFor(kv, status) {
  const keys = [];
  let cursor;
  do {
    const page = await kv.list({ prefix, cursor });
    keys.push(...page.keys.filter(key => key.metadata?.status === status));
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return keys.sort((a,b) => b.metadata.at - a.metadata.at);
}

const digest = text => createHash("sha256").update(fingerprint(text)).digest("hex");

// Old entries have no digest. Check them too, including entries beyond the public page.
async function duplicate(kv, id, hash) {
  for (const key of await keysFor(kv, "published")) {
    if (key.name === prefix + id) continue;
    if (key.metadata.hash) {
      if (key.metadata.hash === hash) return true;
    } else {
      const row = JSON.parse(await kv.get(key.name));
      if (row?.status === "published" && digest(review(row.question).text) === hash) return true;
    }
  }
  return false;
}

async function list(kv, owner, tab, offset) {
  const status = owner && tab !== "published" ? "pending" : "published";
  const keys = await keysFor(kv, status);
  const start = owner && Number.isSafeInteger(+offset) && +offset > 0 ? +offset : 0;
  const rows = await Promise.all(keys.slice(start, start + 30).map(async key => JSON.parse(await kv.get(key.name))));
  const seen = new Set();
  const questions = rows.flatMap(row => {
    if (row?.status !== status) return [];
    const q = review(row.question), a = review(row.answer, { answer:true });
    const fields = { question: q.text, answer: a.text };
    if (owner) return [{ id: row.id, ...fields, removed: !!row.removed || q.removed || a.removed }];
    const key = fingerprint(q.text);
    if (!key || !a.text || hasPlaceholder(q.text) || hasPlaceholder(a.text) || seen.has(key)) return [];
    seen.add(key);
    return [fields];
  });
  return owner ? { questions, more: keys.length > start + 30 } : { questions };
}

// Only serialize competing writes within this worker. KV has no cross-worker transaction.
const publishing = new Set();

export async function questions(req, res, env, owner, authenticated, readBody, tab, offset) {
  const fail = code => res.status(code).json({ ok: false });
  const ok = (data = {}) => res.status(200).json({ ok: true, ...data });
  if (owner && !authenticated) return fail(401);
  const kv = env.LEADS;
  if (!kv?.list || !kv.get || !kv.put) return fail(503);
  try {
    if (req.method === "GET") return ok(await list(kv, owner, tab, offset));
    if (req.method !== "POST") return fail(405);
    if (!/^application\/json(?:;|$)/i.test(req.headers?.["content-type"] || "")) return fail(415);
    if (Number(req.headers["content-length"]) > 8192) return fail(413);
    let body;
    try { body = readBody(req); } catch { return fail(400); }
    if (!body || typeof body !== "object") return fail(400);
    const question = typeof body.question === "string" ? body.question.trim() : "";
    const save = async (row, hash) => {
      await kv.put(prefix + row.id, JSON.stringify(row), { metadata: { status: row.status, at: Date.now(), ...(hash && { hash }) } });
      return ok();
    };
    if (!owner && body.company_url) return ok();
    if (owner) {
      const { id, action } = body;
      if (typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) return fail(400);
      const prior = JSON.parse(await kv.get(prefix + id));
      const published = action === "edit" || action === "unpublish";
      if (prior?.status !== (published ? "published" : "pending")) return fail(409);
      if (action === "dismiss") return await save({ id, status: "dismissed" });
      if (action === "unpublish") return await save({ ...prior, status: "pending" });
      if (!["publish", "edit"].includes(action) || question.length > 300 || body.answer?.length > 1200) return fail(400);
      const q = review(question), a = review(body.answer, { answer:true });
      if (q.removed || a.removed || hasPlaceholder(q.text) || hasPlaceholder(a.text)) {
        return res.status(422).json({ ok:false, question:q.text, answer:a.text });
      }
      if (!fingerprint(q.text) || !a.text || q.text.length > 300 || a.text.length > 1200) return fail(400);
      const hash = digest(q.text);
      const row = { id, question:q.text, answer:a.text, status:"published" };
      if (action === "edit" && q.text === review(prior.question).text) return await save(row, hash);
      if (publishing.has(hash)) return fail(409);
      publishing.add(hash);
      try {
        if (await duplicate(kv, id, hash)) return res.status(409).json({ ok:false, duplicate:true });
        return await save(row, hash);
      } finally {
        publishing.delete(hash);
      }
    }
    if (question.length < 5 || question.length > 300) return fail(400);
    const draft = review(question);
    if (!fingerprint(draft.text)) return res.status(400).json({ ok:false, empty:true });
    if (!await allowed(kv, req)) return fail(429);
    return await save({ id: randomUUID(), question: draft.text, removed: draft.removed, status: "pending" });
  } catch {
    return fail(503);
  }
}
