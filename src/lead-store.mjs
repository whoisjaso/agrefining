// Where finished requests are kept, so none is lost while email is off or a send fails.
// The store is a Cloudflare KV namespace bound to the Worker as LEADS. A KV binding is an object on
// the Worker's env (never in process.env), so the host has to pass its env to the handler.
// One lead is one key, "lead:<id>". The key's metadata holds the time and whether the owner email
// went out, so the list and the unsent count never have to read every record.
export const LEADS_BINDING = "LEADS";
const PREFIX = "lead:";
const MAX_PAGES = 10;      // 10,000 keys: far more than this shop will hold

const bindingOf = (env) => {
  const kv = env?.[LEADS_BINDING];
  return kv && typeof kv.get === "function" && typeof kv.put === "function" && typeof kv.list === "function" ? kv : null;
};
const keyFor = (id) => `${PREFIX}${String(id || "").replace(/[^\w.-]/g, "_").slice(0, 120)}`;

// The answers worth keeping: everything the visitor gave, minus the spam trap and timing fields.
function answersOf(payload) {
  const { company_url, form_started, lead_status, lead_step, attribution, ...answers } = payload;
  return answers;
}

// status: "complete" (the visitor finished) or "unfinished" (a name and a way to reach them, then
// they stopped). spam: caught by the hidden field or sent too fast; kept, never emailed, and left
// out of the list and the counts unless asked for, so a real person caught by mistake is not lost.
export const UNFINISHED_QUIET_MS = 30 * 60 * 1000;

export function leadRecord(payload, now = Date.now(), { status = "complete", spam = "" } = {}) {
  const attribution = payload.attribution || {};
  return {
    id: payload.submission_key,
    at: new Date(now).toISOString(),
    updated: new Date(now).toISOString(),
    status: status === "unfinished" ? "unfinished" : "complete",
    step: status === "unfinished" ? payload.lead_step || "" : "",
    spam: spam || "",
    language: payload.locale === "es" ? "es" : "en",
    page: attribution.submission_page || attribution.landing_page || "",
    source: attribution,
    answers: answersOf(payload),
    emailed: false,
    emailed_at: null
  };
}

export function leadStore(env) {
  const kv = bindingOf(env);
  const meta = (record) => ({ at: record.at, up: record.updated || record.at, sent: record.emailed ? 1 : 0, st: record.status === "unfinished" ? "u" : "c", spam: record.spam ? 1 : 0 });
  const real = (key) => !key.metadata?.spam;
  const write = (record) => kv.put(keyFor(record.id), JSON.stringify(record), { metadata: meta(record) });

  async function keys() {
    const out = [];
    let cursor;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const result = await kv.list({ prefix: PREFIX, cursor });
      out.push(...(result.keys || []));
      if (result.list_complete !== false || !result.cursor) break;
      cursor = result.cursor;
    }
    return out;
  }
  const read = async (name) => { const raw = await kv.get(name); try { return raw ? JSON.parse(raw) : null; } catch { return null; } };

  return {
    bound: Boolean(kv),
    // One visitor is one record. A retry keeps the first time and its sent mark. An unfinished
    // record that is later finished becomes the finished one (and is owed its own email); a late
    // "unfinished" post never undoes a finished record. A clean post clears a spam flag.
    async save(record) {
      if (!kv) return false;
      const before = await read(keyFor(record.id));
      if (!before) { await write(record); return true; }
      const wasDone = before.status !== "unfinished";
      if (wasDone && record.status === "unfinished") return true;
      if (wasDone && !before.spam && record.spam) return true;
      const sameStage = (before.status || "complete") === record.status && Boolean(before.spam) === Boolean(record.spam);
      await write({ ...record, at: before.at, emailed: sameStage ? before.emailed : false, emailed_at: sameStage ? before.emailed_at : null });
      return true;
    },
    async get(id) { return kv ? read(keyFor(id)) : null; },
    async markSent(id, now = Date.now()) {
      if (!kv) return false;
      const record = await read(keyFor(id));
      if (!record) return false;
      await write({ ...record, emailed: true, emailed_at: new Date(now).toISOString() });
      return true;
    },
    // Counts only: safe to show on the public health check.
    async counts() {
      if (!kv) return { saved: 0, unsent: 0, spam: 0 };
      const all = await keys(), shown = all.filter(real);
      return { saved: shown.length, unsent: shown.filter((key) => !key.metadata?.sent).length, spam: all.length - shown.length };
    },
    // Newest first.
    async list(limit = 200, { spam = false } = {}) {
      if (!kv) return [];
      const all = (await keys()).filter((key) => (spam ? !real(key) : real(key))).sort((a, b) => String(b.metadata?.at || "").localeCompare(String(a.metadata?.at || "")));
      const records = await Promise.all(all.slice(0, limit).map((key) => read(key.name)));
      return records.filter(Boolean);
    },
    // Oldest first, so a backlog goes out in the order it came in. Possible spam is never sent, and
    // an unfinished request waits until it has been quiet for a while, in case they are still typing.
    async unsent(limit = 25, now = Date.now()) {
      if (!kv) return [];
      const quiet = new Date(now - UNFINISHED_QUIET_MS).toISOString();
      const waiting = (await keys()).filter((key) => real(key) && !key.metadata?.sent && (key.metadata?.st !== "u" || String(key.metadata?.up || "") <= quiet))
        .sort((a, b) => String(a.metadata?.at || "").localeCompare(String(b.metadata?.at || "")));
      const records = await Promise.all(waiting.slice(0, limit).map((key) => read(key.name)));
      return records.filter((record) => record && !record.emailed && !record.spam);
    }
  };
}
