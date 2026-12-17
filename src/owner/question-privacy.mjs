// Apply before flattening newlines. A line break can be the only sign of a signature.
const email = /[\p{L}\p{N}._%+'-]+\s*@\s*[\p{L}\p{N}-]+(?:\s*\.\s*[\p{L}\p{N}-]+)*/gu;
const phone = /(?:\+?\d{1,3}[\s./‐‑–\u2014-]*)?(?:\(\s*\d{2,4}\s*\)[\s./‐‑–\u2014-]*)?\d(?:[\s()./‐‑–\u2014-]*\d){6,}(?:\s*(?:ext\.?|x)\s*\d+)?/gi;
const street = /\b\d{1,6}[a-z]?\s+(?:[\p{L}\d.'’-]+\s+){1,6}(?:street|st|road|rd|avenue|ave?|boulevard|blvd|drive|dr|lane|ln|court|ct|circle|cir|way|highway|hwy|parkway|pkwy|place|pl|terrace|ter|trail|trl|loop|square|sq|pass|crossing|crescent|calle|avenida)\b\.?|(?:^|\s)(?:calle|avenida|av\.|paseo|camino|carretera)\s+(?:[\p{L}.'’-]+\s+){1,6}#?\d+[a-z]?/giu;
const locality = /,\s*[\p{L}.'-]+(?:\s+[\p{L}.'-]+){0,3},?\s+[a-z]{2}\s+\d{5}(?:-\d{4})?\b/giu;
const unit = /(?:,\s*|\s+)(?:(?:apt|suite|ste|unit|depto|piso)\b\.?\s*#?|#)\s*[\w-]+\b/gi;
const address = new RegExp("(?:" + street.source + ")" +
  "(?:" + unit.source + ")?(?:" + locality.source + ")?", "giu");
const contact = /\b(?:(?:call|text|email|contact|reach) me(?: at| on)?|my (?:number|email|address) is|llámame(?: al)?|mi (?:teléfono|correo|dirección) es|tel|phone|email|address)\s*[:.,-]*$/iu;
const closing = /(?:^|[\s,!.?])(?:thanks(?: again| so much)?|thank you|sincerely|best regards|regards|cheers|gracias|muchas gracias|saludos|atentamente)\b[\s,!.:–\u2014-]*[\p{L}.'’-]+(?:[ \t]+[\p{L}.'’-]+){0,4}[!.]*$/iu;
const signature = /(?:\s+[-–\u2014]\s*|[–\u2014]\s*|(?<=[?!])-\s*|,\s*|\n\s*|(?<=[?!])\s+)(?:\p{Lu}[\p{L}.'’-]*)(?:\s+(?:(?:de|del|la|&|and|y)\s+)?\p{Lu}[\p{L}.'’-]*){0,3}[.!]*$/u;

export function review(value) {
  const original = typeof value === "string" ? value.trim() : "";
  let text = original.normalize("NFKC").replace(/\p{Cf}/gu, "");
  let removed = false;
  // Repeat for stacked signatures and details exposed by a previous removal.
  for (;;) {
    const before = text;
    text = text.replace(closing, match => /^[?!\.]/.test(match) ? match[0] : "")
      .replace(signature, "")
      .replace(/(?:[?!]\s*|\n|,\s*|\s+[-–\u2014]\s*)\p{L}{2,}(?:\s+\p{L}{2,})?$/u, match =>
        removed || /[-–\u2014\n]/.test(match) ? (match.match(/^[?!]/)?.[0] || "") : match)
      .replace(email, " ").replace(phone, " ").replace(address, " ").trim();
    if (text === before) break;
    removed = true;
    text = text.replace(/(\.)\s+\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)?\.?$/u, "$1")
      .replace(contact, "")
      .replace(/[\s,;:–\u2014-]+$/, "").trim();
  }
  return { text: text.replace(/\s+/g, " ").replace(/ +([?.!,])/g, "$1"), removed };
}

export const fingerprint = text => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
