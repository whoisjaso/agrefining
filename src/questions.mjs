import { createHash, randomUUID } from "node:crypto";

// Separate namespace inside LEADS. One record per question. Only a published
// projection can cross the public boundary, including during KV propagation.
const prefix = "question:";
const windowMs = 15 * 60 * 1000;
const recent = new Map();
const clean = value => typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";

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

async function list(kv, owner) {
  const keys = [];
  let cursor;
  do {
    const page = await kv.list({ prefix, cursor });
    for (const key of page.keys) {
      if (key.metadata?.status === (owner ? "pending" : "published")) keys.push(key);
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  keys.sort((a,b) => b.metadata.at - a.metadata.at);
  const rows = await Promise.all(keys.slice(0, 30).map(async key => JSON.parse(await kv.get(key.name))));
  const questions = rows.flatMap(row => {
    if (owner && row?.status === "pending") return [{ id: row.id, question: row.question }];
    if (!owner && row?.status === "published") return [{ question: row.question, answer: row.answer }];
    return [];
  });
  return owner ? { questions, more: keys.length > 30 } : { questions };
}

export async function questions(req, res, env, owner, authenticated, readBody) {
  const fail = code => res.status(code).json({ ok: false });
  const ok = (data = {}) => res.status(200).json({ ok: true, ...data });
  if (owner && !authenticated) return fail(401);
  const kv = env.LEADS;
  if (!kv?.list || !kv.get || !kv.put) return fail(503);
  try {
    if (req.method === "GET") return ok(await list(kv, owner));
    if (req.method !== "POST") return fail(405);
    if (!/^application\/json(?:;|$)/i.test(req.headers?.["content-type"] || "")) return fail(415);
    if (Number(req.headers["content-length"]) > 8192) return fail(413);
    let body;
    try { body = readBody(req); } catch { return fail(400); }
    if (!body || typeof body !== "object") return fail(400);
    const question = clean(body.question);
    const save = async row => {
      await kv.put(prefix + row.id, JSON.stringify(row), { metadata: { status: row.status, at: Date.now() } });
      return ok();
    };
    if (!owner && body.company_url) return ok();
    if (owner) {
      const { id, action } = body;
      if (typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) return fail(400);
      const prior = JSON.parse(await kv.get(prefix + id));
      if (prior?.status !== "pending") return fail(409);
      if (action === "dismiss") return await save({ id, status: "dismissed" });
      const answer = clean(body.answer);
      if (action !== "publish" || !answer || answer.length > 1200 || !question || question.length > 300) return fail(400);
      return await save({ id, question, answer, status: "published" });
    }
    if (question.length < 5 || question.length > 300) return fail(400);
    if (!await allowed(kv, req)) return fail(429);
    return await save({ id: randomUUID(), question, status: "pending" });
  } catch {
    return fail(503);
  }
}
