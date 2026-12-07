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

export function leadRecord(payload, now = Date.now()) {
  const attribution = payload.attribution || {};
  return {
    id: payload.submission_key,
    at: new Date(now).toISOString(),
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
  const meta = (record) => ({ at: record.at, sent: record.emailed ? 1 : 0 });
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
    // Saving the same request twice (a retry) keeps the first time and never clears a sent mark.
    async save(record) {
      if (!kv) return false;
      const before = await read(keyFor(record.id));
      await write(before ? { ...record, at: before.at, emailed: before.emailed, emailed_at: before.emailed_at } : record);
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
      if (!kv) return { saved: 0, unsent: 0 };
      const all = await keys();
      return { saved: all.length, unsent: all.filter((key) => !key.metadata?.sent).length };
    },
    // Newest first.
    async list(limit = 200) {
      if (!kv) return [];
      const all = (await keys()).sort((a, b) => String(b.metadata?.at || "").localeCompare(String(a.metadata?.at || "")));
      const records = await Promise.all(all.slice(0, limit).map((key) => read(key.name)));
      return records.filter(Boolean);
    },
    // Oldest first, so a backlog goes out in the order it came in.
    async unsent(limit = 25) {
      if (!kv) return [];
      const waiting = (await keys()).filter((key) => !key.metadata?.sent)
        .sort((a, b) => String(a.metadata?.at || "").localeCompare(String(b.metadata?.at || "")));
      const records = await Promise.all(waiting.slice(0, limit).map((key) => read(key.name)));
      return records.filter((record) => record && !record.emailed);
    }
  };
}
