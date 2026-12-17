// Apply before flattening newlines. A line break can be the only sign of a signature.
const email = /[\p{L}\p{N}._%+'-]+\s*@\s*[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*/gu;
const phone = /(?:\+?\d{1,3}[\s./‐‑–\u2014-]*)?(?:\(\s*\d{2,4}\s*\)[\s./‐‑–\u2014-]*)?\d(?:[\s()./‐‑–\u2014-]*\d){6,}(?:\s*(?:ext\.?|x)\s*\d+)?/gi;
// A street name cannot swallow a second house number. Otherwise the last
// four digits of a phone can start a match like "2719 or visit 9125 Airport Blvd".
const street = /\b\d{1,6}[a-z]?\s+(?:(?!\d{3,}\s)[\p{L}\d.'’-]+\s+){1,6}(?:street|st|road|rd|avenue|ave?|boulevard|blvd|drive|dr|lane|ln|court|ct|circle|cir|way|highway|hwy|parkway|pkwy|place|pl|terrace|ter|trail|trl|loop|square|sq|pass|crossing|crescent|calle|avenida)\b\.?|(?:^|\s)(?:calle|avenida|av\.|paseo|camino|carretera)\s+(?:[\p{L}.'’-]+\s+){1,6}#?\d+[a-z]?/giu;
const locality = /,\s*[\p{L}.'-]+(?:\s+[\p{L}.'-]+){0,3},?\s+[a-z]{2}\s+\d{5}(?:-\d{4})?\b/giu;
const unit = /(?:,\s*|\s+)(?:(?:apt|suite|ste|unit|depto|piso)\b\.?\s*#?|#)\s*[\w-]+\b/gi;
const address = new RegExp("(?:" + street.source + ")" +
  "(?:" + unit.source + ")?(?:" + locality.source + ")?", "giu");
const contact = /\b(?:(?:call|text|email|contact|reach) me(?: at| on)?|my (?:number|email|address) is|llámame(?: al)?|mi (?:teléfono|correo|dirección) es|tel|phone|email|address)\s*[:.,-]*$/iu;
const closing = /(?:^|[\s,!.?])(?:thanks(?: again| so much)?|thank you|sincerely|best regards|regards|cheers|gracias|muchas gracias|saludos|atentamente)\b[\s,!.:–\u2014-]*\p{L}[\p{L}.'’-]*(?:[ \t]+[\p{L}.'’-]+){0,4}[!.]*$/iu;
const signature = /(?:\s+[-–\u2014]\s*|[–\u2014]\s*|(?<=[?!])-\s*|,\s*|\n\s*|(?<=[?!])\s+)(?:\p{Lu}[\p{L}.'’-]*)(?:\s+(?:(?:de|del|la|&|and|y)\s+)?\p{Lu}[\p{L}.'’-]*){0,3}[.!]*$/u;

const shopAddress = /^9125\s+airport\s+(?:blvd|boulevard)\.?(?:,?\s+(?:suite|ste\.?|#)\s*b-?1)?(?:,?\s+houston,?\s+tx\s+77061)?$/i;
const courtesy = /(?:^|\s+)(?:thanks|thank you|gracias|sincerely|saludos|atentamente)(?:,\s*AG Refining)?[.!]*$/i;
const spokenEmail = /\b[\w.+-]+(?:\s+at\s+|\s*(?:\[at\]|\(at\))\s*)[\w-]+(?:(?:\s+dot\s+|\s*(?:\[dot\]|\(dot\))\s*)[\w-]+)+\b/gi;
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
// Older drafts used these markers. They are never valid publication text.
const placeholder = /\[\s*(?:name\s+removed|nombre\s+omitido)\s*\]/i;
export const hasPlaceholder = text => placeholder.test(text);
const introduction = /\b(my name is|my name['’]s|name\s*:|this is|i['’]m|me llamo|soy)[ \t]+/gi;
const markingWords = new Set([
  "on in at inside outside under above below near next part also still barely clearly only not missing there",
  "engraved etched carved written printed stamped inscribed marked shown listed signed scratched visible",
  "faded spelled included found attached embossed imprinted painted the"
].join(" ").split(" "));

// A single word after an ambiguous prefix needs more evidence than title case.
// Explicit name labels and multi-word names do not require a dictionary match.
const givenNames = new Set([
  "aaron adam alex alejandra ana andrew angel anna anthony ashley ben bob brian carlos chris daniel david",
  "dennis diego elena emily eric frank george james jane jason jennifer jessica jim joe john jon jordan",
  "jose josé josh juan laura lisa luis manuel maria maría mark mary michael mike paul pedro peter rachel",
  "richard robert rosa sam sarah sofia steve susan tom william xavier"
].join(" ").split(" "));
const ordinaryWords = new Set([
  "cool nice awesome good weird fine urgent sorry heavy broken great mine beautiful excited expensive",
  "ag american canadian mexican british italian german indian chinese spanish french australian",
  "ready happy ok okay it that this the a an not just interested looking selling buying curious unsure sure",
  "new old real pure solid white yellow rose plated silver gold houston sterling texas platinum palladium",
  "oro plata listo lista feliz tengo quiero"
].join(" ").split(" "));
const firstWord = text => text.match(/^\p{L}+/u)?.[0].toLowerCase();
const capitalized = /^\p{Lu}[\p{L}'’-]+(?:[ \t]+(?!And\b|Can\b|Do\b|Is\b|What\b|Tengo\b|Quiero\b)\p{Lu}[\p{L}'’-]+){0,2}/u;
const explicitName = /^\p{L}[\p{L}'’-]+(?:[ \t]+(?!(?:and|with|from|i|can|do|is|what|y|tengo|quiero|de|con)\b)\p{L}[\p{L}'’-]+){0,2}/iu;

function removeIntroductions(text) {
  text = text.replace(/(^|[.!?]\s+)(\p{Lu}[\p{L}'’-]+ \p{Lu}[\p{L}'’-]+) here(?=$|[,.!])/gu,
    (whole, lead, person) => ordinaryWords.has(firstWord(person)) ? whole : lead + "Name: " + person);
  let result = "", start = 0;
  for (const match of text.matchAll(introduction)) {
    if (match.index < start) continue;
    const index = match.index + match[0].length;
    const rest = text.slice(index);
    const marker = rest.match(placeholder);
    const explicit = /^(my name is|my name['’]s|name\s*:|me llamo)$/i.test(match[1]);
    const first = firstWord(rest);
    if (explicit && markingWords.has(first)) continue;
    const known = givenNames.has(first);
    const person = marker?.index === 0 ? marker[0] :
      rest.match(explicit ? explicitName : capitalized)?.[0] || (known ? rest.match(explicitName)?.[0] : "");
    if (!person || (!explicit && ordinaryWords.has(first))) continue;
    let after = rest.slice(person.length);
    const location = after.match(/^ from \p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+){0,2}/u)?.[0] || "";
    const greeting = /\b(?:hi|hello|hey|hola)(?: Dennis)?[,! ]+$/i.test(text.slice(0, match.index));
    if (!explicit && !known && !person.includes(" ") && !location && !greeting) continue;
    after = after.slice(location.length);
    // Ambiguous contractions need a break or a clear transition to the question.
    if (!explicit && !person.startsWith("[") &&
        !/^(?:$|[,;:!\n–\u2014-]|\.(?:\s|$)|\s+(?:and|y|with a question|con una pregunta)\b)/i.test(after)) continue;
    result += text.slice(start, match.index);
    const separator = after.match(/^[\s,;:.!?–\u2014-]*(?:(?:and|y)\s+)?/i)[0];
    start = index + person.length + location.length + separator.length;
    if (start === text.length) result = result.replace(/(?:\s+(?:and|y))?[,\s]+$/i, "");
    else if (/,\s*$/.test(result) && /^(?:Do|Does|Can|Could|Will|Would|Is|Are|How|What|Where|When|Tengo|Quiero)\b/.test(text.slice(start))) {
      result += text[start].toLowerCase();
      start++;
    } else if (!result.trim() || /[.!?]\s*$/.test(result)) {
      result += text[start].toUpperCase();
      start++;
    }
  }
  return (result + text.slice(start)).replaceAll(new RegExp(placeholder.source, "gi"), " ").trim();
}

function filterContacts(text, answer) {
  // Keep the ZIP and suite out of phone matching, even beside a phone number.
  const replacePhone = answer ? keepShopPhone : " ";
  const phones = part => part.replace(phone, replacePhone).replace(spokenPhone, replacePhone);
  let result = "", start = 0;
  for (const match of text.matchAll(address)) {
    result += phones(text.slice(start, match.index));
    if (shopAddress.test(match[0])) result += match[0];
    else result = result.replace(/\bI live(?: at| in)?\s*$/i, "") + " ";
    start = match.index + match[0].length;
  }
  return result + phones(text.slice(start));
}

// Inspect the sign-off before a retained shop contact line as well as at the end.
function stripSignature(text, contactRemoved) {
  const suffix = text.match(/\s+(?:(?:call|text|reach)(?: me| us)?(?: at)?|llámame al)\s+[\d(+].*$/i)?.[0] || "";
  const body = suffix ? text.slice(0, -suffix.length) : text;
  if (courtesy.test(body)) return text;
  const cleaned = body.replace(closing, match => /^[?!.]/.test(match) ? match[0] : "")
    .replace(signature, match => /agrefining\.com\.?$/i.test(match) ? match : "")
    .replace(/(?:[?!]\s*|\n|,\s*|\s+[-–\u2014]\s*)\p{L}{2,}(?:\s+\p{L}{2,})?$/u, match => {
      if (!contactRemoved && !/[-–\u2014\n]/.test(match)) return match;
      if (ordinaryWords.has(firstWord(match.replace(/^[^\p{L}]+/u, "")))) return match;
      return match.match(/^[?!]/)?.[0] || "";
    });
  return (cleaned + suffix).trim();
}

export function review(value, { answer = false } = {}) {
  const original = typeof value === "string" ? value.trim() : "";
  let text = original.normalize("NFKC").replace(/\p{Cf}/gu, "");
  const ending = text.match(courtesy)?.[0] || "";
  if (ending) text = text.slice(0, -ending.length);
  let removed = false;
  // Repeat for stacked signatures and details exposed by a previous removal.
  for (;;) {
    const before = text;
    text = text.replace(email, m => m.toLowerCase() === "dennis@agrefining.com" ? m : " ")
      .replace(spokenEmail, " ");
    text = filterContacts(text, answer).trim();
    const contactRemoved = text !== before;
    text = removeIntroductions(text)
      .replace(/\b(call|email|text|contact|reach) me at\s+or\s*(?:(?:visit\s*)?[.!]?$|(?=[,!?]|(?:call|email|text|contact|reach|visit)\b))/gi, "")
      .replace(/\b(call|email|text|contact|reach) me at\s+(?=about\b)/gi, "$1 me ")
      .trim();
    if (contactRemoved) {
      text = text.replace(contact, "").replace(/\b(?:is my (?:phone )?number|es mi número|I live(?: at| in)?)\s*[.,]*$/i, "").trim();
    }
    text = stripSignature(text, contactRemoved);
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
