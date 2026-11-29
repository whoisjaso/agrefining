// Publishes the private owner dashboard to dist/owner (/owner). Imported at the end of scripts/build.mjs.
// Sources are .mjs (so Node tests can import them) and are published as .js. The pricing engine is the
// Buy Desk's own src/desk/pricing.mjs, copied in unchanged so the dashboard and the desk always agree.
import { cpSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const out = join(root, "dist", "owner");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, "src", "owner"), out, { recursive: true });
cpSync(join(root, "src", "desk", "pricing.mjs"), join(out, "pricing.mjs"));
for (const name of readdirSync(out).filter((file) => file.endsWith(".mjs"))) renameSync(join(out, name), join(out, name.replace(/\.mjs$/, ".js")));
for (const name of readdirSync(out).filter((file) => file.endsWith(".js"))) {
  const path = join(out, name);
  writeFileSync(path, readFileSync(path, "utf8")
    .replace(/"\.\.\/desk\/pricing\.mjs"/g, '"./pricing.js"')
    .replace(/"\.\/([\w-]+)\.mjs"/g, '"./$1.js"'));
}
console.log("Built owner dashboard in dist/owner");
