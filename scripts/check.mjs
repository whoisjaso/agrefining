import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const required = [
  "package.json",
  "vercel.json",
  "src/style.css",
  "src/site.js",
  "src/assay-scene.js",
  "scripts/build.mjs",
  "api/leads.js",
  "assets/ag-mark-path.svg",
  "assets/ag-silver-hero-1600.webp",
  "assets/ag-silver-hero-mobile.webp",
  "assets/ag-assay-monolith-1280.webp",
  "assets/ag-assay-monolith-mobile.webp",
  "assets/material-dental-1280.webp",
  "assets/material-dental-800.webp",
  "assets/material-scrap-silver-1280.webp",
  "assets/material-scrap-silver-800.webp",
  "assets/material-watch-batteries-1280.webp",
  "assets/material-watch-batteries-800.webp",
  "assets/material-xray-film-1280.webp",
  "assets/material-xray-film-800.webp",
  "assets/fonts/newsreader-latin-opsz.woff2",
  "assets/fonts/manrope-latin-wght.woff2"
];
const failures = required.filter((file) => !existsSync(join(root, file))).map((file) => `Missing ${file}`);
const banned = [/\u2014/u, /[\u{1F300}-\u{1FAFF}]/u];
const css = readFileSync(join(root, "src", "style.css"), "utf8");
const clientScript = readFileSync(join(root, "src", "site.js"), "utf8");
const buildScript = readFileSync(join(root, "scripts", "build.mjs"), "utf8");

if (!css.includes("--canvas: #F7F3EA")) failures.push("Lighter-palette canvas token is missing");
if (!css.includes("--navy: var(--ink)")) failures.push("--navy must be retired to a type-only alias of --ink");
if (!css.includes("--gold: #C4A246")) failures.push("Lighter-palette gold token is missing");
if (!css.includes("--champagne: #F4EBD6")) failures.push("Lighter-palette champagne token is missing");
if (!css.includes("--display-weight: 360")) failures.push("Atelier display typography token is missing");
if (/--graphite(?:-soft)?\s*:/.test(css)) failures.push("Legacy graphite tokens remain");
if (/prefers-color-scheme\s*:\s*dark/.test(css)) failures.push("Automatic dark mode remains in the stylesheet");
if (/mesh[^\n{]*drift|gradient-text/i.test(css)) failures.push("Legacy decorative effects remain in the stylesheet");
if (/\.motion-ready\s+\[data-reveal\]\s*\{[^}]*opacity\s*:\s*0\s*;/s.test(css)) {
  failures.push("Reveal motion must not hide editorial content before intersection");
}
if (clientScript.includes("page-leaving")) failures.push("Legacy page-exit animation remains in the client script");
if (buildScript.includes("www.google.com/maps?q=")) failures.push("Homepage still depends on the blank-prone map iframe");

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const ignored = [
  `${sep}.git${sep}`,
  `${sep}node_modules${sep}`,
  `${sep}dist${sep}`,
  `${join(root, ".superpowers", "sdd")}${sep}`,
  `${join(root, "docs", "superpowers", "specs")}${sep}`
];
// Binary files are not text: decoding them as utf8 can produce byte sequences
// that land in the banned emoji ranges and fail the build for no reason.
const binary = [".png", ".webp", ".jpg", ".jpeg", ".gif", ".ico", ".woff", ".woff2", ".ttf", ".otf", ".pdf", ".zip", ".docx", ".mp4", ".webm"];
for (const path of files(root).filter(
  (path) => !ignored.some((part) => path.includes(part)) && !binary.some((ext) => path.toLowerCase().endsWith(ext))
)) {
  const source = readFileSync(path, "utf8");
  if (banned.some((pattern) => pattern.test(source))) failures.push(`Banned character in ${path.replace(root, "")}`);
}
if (failures.length) { console.error(failures.join("\n")); process.exit(1); }
console.log("AG_REFINING_CHECK_OK");
