// Apply before flattening newlines. A line break can be the only sign of a signature.
const email = /[\p{L}\p{N}._%+'-]+\s*@\s*[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*/gu;
const phone = /(?:\+?\d{1,3}[\s./‐‑–\u2014-]*)?(?:\(\s*\d{2,4}\s*\)[\s./‐‑–\u2014-]*)?\d(?:[\s()./‐‑–\u2014-]*\d){6,}(?:\s*(?:ext\.?|x)\s*\d+)?/gi;
const street = /\b\d{1,6}[a-z]?\s+(?:[\p{L}\d.'’-]+\s+){1,6}(?:street|st|road|rd|avenue|ave?|boulevard|blvd|drive|dr|lane|ln|court|ct|circle|cir|way|highway|hwy|parkway|pkwy|place|pl|terrace|ter|trail|trl|loop|square|sq|pass|crossing|crescent|calle|avenida)\b\.?|(?:^|\s)(?:calle|avenida|av\.|paseo|camino|carretera)\s+(?:[\p{L}.'’-]+\s+){1,6}#?\d+[a-z]?/giu;
const locality = /,\s*[\p{L}.'-]+(?:\s+[\p{L}.'-]+){0,3},?\s+[a-z]{2}\s+\d{5}(?:-\d{4})?\b/giu;
const unit = /(?:,\s*|\s+)(?:(?:apt|suite|ste|unit|depto|piso)\b\.?\s*#?|#)\s*[\w-]+\b/gi;
const address = new RegExp("(?:" + street.source + ")" +
  "(?:" + unit.source + ")?(?:" + locality.source + ")?", "giu");
const contact = /\b(?:(?:call|text|email|contact|reach) me(?: at| on)?|my (?:number|email|address) is|llámame(?: al)?|mi (?:teléfono|correo|dirección) es|tel|phone|email|address)\s*[:.,-]*$/iu;
const closing = /(?:^|[\s,!.?])(?:thanks(?: again| so much)?|thank you|sincerely|best regards|regards|cheers|gracias|muchas gracias|saludos|atentamente)\b[\s,!.:–\u2014-]*\p{L}[\p{L}.'’-]*(?:[ \t]+[\p{L}.'’-]+){0,4}[!.]*$/iu;
const signature = /(?:\s+[-–\u2014]\s*|[–\u2014]\s*|(?<=[?!])-\s*|,\s*|\n\s*|(?<=[?!])\s+)(?:\p{Lu}[\p{L}.'’-]*)(?:\s+(?:(?:de|del|la|&|and|y)\s+)?\p{Lu}[\p{L}.'’-]*){0,3}[.!]*$/u;

const shopAddress = /^9125\s+airport\s+(?:blvd|boulevard)\.?(?:,?\s+(?:suite|ste\.?|#)\s*b-?1)?(?:,?\s+houston,?\s+tx\s+77061)?$/i;
const courtesy = /(?:^|\s+)(?:thanks|thank you|gracias|sincerely|saludos|atentamente)[.!]*$/i;
const spokenEmail = /\b[\w.+-]+\s+at\s+[\w-]+(?:\s+dot\s+[\w-]+)+\b/gi;
const digits = new Map();
for (const words of ["zero one two three four five six seven eight nine", "cero uno dos tres cuatro cinco seis siete ocho nueve"]) {
  words.split(" ").forEach((word, i) => digits.set(word, i));
}
digits.set("oh", 0);
const digit = "(?:" + [...digits.keys()].join("|") + ")";
const spokenPhone = new RegExp("\\b(?:" + digit + "[\\s,-]+){6,}" + digit + "\\b", "gi");
function keepShopPhone(match) {
  const number = match.toLowerCase().replace(/[a-z]+/g, word => digits.get(word) ?? "").replace(/\D/g, "");
  return /^1?2818982719$/.test(number) ? match : " ";
}
const introduction = /\b(my name is|this is|i['’]m|me llamo|soy)\s+/gi;
const name = /^\p{Lu}[\p{L}'’-]+(?:[ \t]+(?!And\b|Can\b|Do\b|Is\b|What\b|Tengo\b|Quiero\b)\p{Lu}[\p{L}'’-]+){0,2}(?![\p{L}\d@])/u;

function hideNames(text) {
  let result = "", start = 0;
  for (const match of text.matchAll(introduction)) {
    const index = match.index + match[0].length;
    const person = text.slice(index).match(name)?.[0];
    if (!person || /^(?:AG|Silver|Gold|Houston|Sterling|Texas|Platinum|Palladium)\b/i.test(person)) continue;
    result += text.slice(start, index) + (/^(me llamo|soy)$/i.test(match[1]) ? "[nombre omitido]" : "[name removed]");
    start = index + person.length;
  }
  return result + text.slice(start);
}

function filterContacts(text) {
  // Keep the ZIP and suite out of phone matching, even beside a phone number.
  const phones = part => part.replace(phone, keepShopPhone).replace(spokenPhone, keepShopPhone);
  let result = "", start = 0;
  for (const match of text.matchAll(address)) {
    result += phones(text.slice(start, match.index));
    result += shopAddress.test(match[0]) ? match[0] : " ";
    start = match.index + match[0].length;
  }
  return result + phones(text.slice(start));
}

export function review(value) {
  const original = typeof value === "string" ? value.trim() : "";
  let text = original.normalize("NFKC").replace(/\p{Cf}/gu, "");
  // Set aside a polite ending so it cannot be mistaken for a name.
  const ending = text.match(courtesy)?.[0] || "";
  if (ending) text = text.slice(0, -ending.length);
  let removed = false;
  // Repeat for stacked signatures and details exposed by a previous removal.
  for (;;) {
    const before = text;
    text = text.replace(email, m => m.toLowerCase() === "dennis@agrefining.com" ? m : " ")
      .replace(spokenEmail, " ");
    text = hideNames(filterContacts(text).trim());
    text = text.replace(closing, match => /^[?!.]/.test(match) ? match[0] : "")
      .replace(signature, match => /agrefining\.com\.?$/i.test(match) ? match : "")
      .replace(/(?:[?!]\s*|\n|,\s*|\s+[-–\u2014]\s*)\p{L}{2,}(?:\s+\p{L}{2,})?$/u, match =>
        removed || /[-–\u2014\n]/.test(match) ? (match.match(/^[?!]/)?.[0] || "") : match);
    if (text === before) break;
    removed = true;
    text = text.replace(/(\.)\s+\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)?\.?$/u, "$1")
      .replace(contact, "")
      .replace(/\b(to|at)(?:\s+\1)+\b/gi, "$1")
      .replace(/\b(?:at|to|en|al)\s*(?=[,;.!?]|$)/gi, "")
      .replace(/[,;]\s*(?=[.!?])/g, "")
      .replace(/[\s,;:–\u2014-]+$/, "").trim();
  }
  return { text: (text + ending).trim().replace(/\s+/g, " ").replace(/ +([?.!,])/g, "$1"), removed };
}

export const fingerprint = text => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
