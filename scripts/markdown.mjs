// Turns the <main> markup of a built page into plain Markdown, so AI agents can
// read a page without the header, footer, scripts and styling. Each indexable
// page gets a twin at "<path>.md" (the home page at "/index.md"), advertised
// with <link rel="alternate" type="text/markdown">.
//
// This is a small converter for the markup this site's generator writes. It is
// not a general HTML parser.

const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", rarr: "→", copy: "©" };

function decode(text) {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code) => {
    if (code[0] === "#") {
      const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) ? String.fromCodePoint(point) : match;
    }
    return entities[code.toLowerCase()] ?? match;
  });
}

const attr = (tag, name) => new RegExp(`\\b${name}="([^"]*)"`, "i").exec(tag)?.[1] ?? null;

// Elements dropped with everything inside them.
const dropped = new Set(["script", "style", "svg", "video", "picture", "form", "button", "template", "noscript", "canvas", "iframe", "select", "input", "textarea", "label"]);
const voidTags = new Set(["img", "br", "hr", "source", "meta", "link", "input", "wbr", "track"]);
const blockTags = new Set(["p", "div", "section", "article", "header", "footer", "aside", "main", "figure", "figcaption", "address", "blockquote", "nav", "ul", "ol", "dl", "table", "thead", "tbody", "tr", "details", "small"]);

function inline(markup, siteUrl) {
  let text = markup
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (match, attrs, body) => {
      const label = inline(body, siteUrl).trim();
      const href = attr(attrs, "href");
      if (!label) return "";
      if (!href || href.startsWith("#")) return label;
      const url = href.startsWith("/") ? `${siteUrl}${href}` : href;
      return `[${label}](${url})`;
    })
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (match, tag, body) => {
      const label = inline(body, siteUrl).trim();
      return label ? `**${label}**` : "";
    })
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (match, tag, body) => inline(body, siteUrl))
    .replace(/<[^>]+>/g, " ");
  return decode(text).replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
}

function stripDropped(markup) {
  let html = markup.replace(/<!--[\s\S]*?-->/g, "");
  for (const tag of dropped) {
    html = html.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, "gi"), "");
    html = html.replace(new RegExp(`<${tag}\\b[^>]*\\/?>`, "gi"), "");
  }
  // Decorative or hidden pieces carry no meaning for a reader.
  html = html.replace(/<(\w+)\b[^>]*\baria-hidden="true"[^>]*>[\s\S]*?<\/\1>/gi, "");
  html = html.replace(/<nav class="breadcrumbs"[\s\S]*?<\/nav>/gi, "");
  // On-page contents lists only repeat the headings below them.
  html = html.replace(/<nav aria-label="On this page"[\s\S]*?<\/nav>/gi, "");
  // The live price strip is filled in by script; say what it is instead of printing empty cells.
  html = html.replace(/<section class="spot-bar"[\s\S]*?<\/section>/gi, (strip) => /lang="es"|Precios/.test(strip)
    ? "<p>Los precios spot del oro, la plata, el platino y el paladio se muestran en vivo en la página, en dólares por onza troy. Son precios de referencia del mercado, no ofertas de compra.</p>"
    : "<p>Live gold, silver, platinum and palladium spot prices are shown on the page in US dollars per troy ounce. They are market reference prices, not purchase offers.</p>");
  return html;
}

function tableToMarkdown(table, siteUrl) {
  const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) =>
    [...row.matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(([, , cell]) => inline(cell, siteUrl).replace(/\|/g, "/")));
  const filled = rows.filter((row) => row.length);
  if (!filled.length) return "";
  const width = Math.max(...filled.map((row) => row.length));
  const line = (row) => `| ${Array.from({ length: width }, (_, index) => row[index] ?? "").join(" | ")} |`;
  return [line(filled[0]), `| ${Array.from({ length: width }, () => "---").join(" | ")} |`, ...filled.slice(1).map(line)].join("\n");
}

function listToMarkdown(list, ordered, siteUrl) {
  const items = [...list.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(([, item]) => inline(item, siteUrl)).filter(Boolean);
  return items.map((item, index) => `${ordered ? `${index + 1}.` : "-"} ${item}`).join("\n");
}

/**
 * @param {string} mainMarkup  The inner markup of <main>.
 * @param {string} siteUrl     Origin used to make links absolute.
 * @returns {string}           Markdown body, headings and text only.
 */
export function htmlToMarkdown(mainMarkup, siteUrl) {
  let html = stripDropped(mainMarkup);
  const blocks = [];
  const keep = (text) => `\u0000${blocks.push(text) - 1}\u0000`;

  html = html.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (match, body) => keep(tableToMarkdown(body, siteUrl)));
  html = html.replace(/<(ul|ol)\b[^>]*>((?:(?!<\/?(?:ul|ol)\b)[\s\S])*?)<\/\1>/gi, (match, tag, body) => keep(listToMarkdown(body, tag.toLowerCase() === "ol", siteUrl)));
  html = html.replace(/<dl\b[^>]*>([\s\S]*?)<\/dl>/gi, (match, body) => {
    const terms = [...body.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi)];
    return keep(terms.map(([, term, value]) => `- **${inline(term, siteUrl)}:** ${inline(value, siteUrl)}`).join("\n"));
  });
  html = html.replace(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi, (match, body) => keep(`### ${inline(body, siteUrl)}`));
  html = html.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (match, level, body) => {
    const text = inline(body, siteUrl).replace(/\*\*/g, "");
    return text ? keep(`${"#".repeat(Number(level))} ${text}`) : "";
  });
  html = html.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (match, body) => {
    const text = inline(body, siteUrl);
    return text ? keep(text) : "";
  });
  html = html.replace(/<img\b[^>]*>/gi, (tag) => {
    const alt = attr(tag, "alt");
    return alt ? keep(`_Image: ${decode(alt)}_`) : "";
  });
  // Whatever is left is loose inline content inside block wrappers.
  const parts = html.split(new RegExp(`<\\/?(?:${[...blockTags, ...voidTags].join("|")})\\b[^>]*>`, "gi"));
  const out = [];
  for (const part of parts) {
    for (const piece of part.split(/(\u0000\d+\u0000)/)) {
      const kept = /^\u0000(\d+)\u0000$/.exec(piece);
      if (kept) {
        if (blocks[Number(kept[1])]) out.push(blocks[Number(kept[1])]);
        continue;
      }
      const text = inline(piece, siteUrl);
      if (text) out.push(text);
    }
  }
  // Collapse the same line repeated back to back (a heading echoed by an eyebrow, for example).
  const lines = out.filter((block, index) => block !== out[index - 1]);
  // The page title leads, even where a small label sits above it in the layout.
  const titleAt = lines.findIndex((line) => line.startsWith("# "));
  if (titleAt > 0) lines.unshift(...lines.splice(titleAt, 1));
  return lines.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Published path of a page's Markdown twin: "" becomes "index.md", "a/b" becomes "a/b.md". */
export function markdownPath(path) {
  return path ? `${path}.md` : "index.md";
}
