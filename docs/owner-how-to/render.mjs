import { chromium } from "/workspace/agrefining-repo/node_modules/playwright-core/index.mjs";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const p = await b.newPage();
await p.goto("file:///workspace/agrefining-owner/how-to-src/how-to-use.html");
await p.evaluate(() => document.fonts.ready);
await p.pdf({ path: "/workspace/agrefining-owner/how-to-use.pdf", width: "8.5in", height: "11in", printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
await b.close();
