// Copies the files the live app serves into one folder for Cloudflare Pages (deploy-site workflow).
// Docs, tools, archive, the Android shell and source data stay out. Fails if index.html, sw.js or
// precache-list.json names a local file that is not staged.
// Usage: node tools/stage-site.mjs <outDir>
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = process.argv[2];
if (!out) { console.error("usage: node tools/stage-site.mjs <outDir>"); process.exit(2); }

const FILES = [
  "index.html", "styles.css", "data.js", "effects.js", "buildio.js", "app.js", "native-bridge.js",
  "sw.js", "manifest.webmanifest", "precache-list.json", "fusion.json", "effects-code.json",
];
const DIRS = ["assets"];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of FILES) cpSync(f, join(out, f));
for (const d of DIRS) cpSync(d, join(out, d), { recursive: true });

// Cloudflare Pages headers: the service worker and its asset list must never be served stale.
writeFileSync(join(out, "_headers"), [
  "/sw.js", "  Cache-Control: no-cache",
  "/precache-list.json", "  Cache-Control: no-cache",
  "",
].join("\n"));

// Every local path the shell references must be in the stage.
const strip = (u) => u.split(/[?#]/)[0];
const refs = new Set();
const html = readFileSync("index.html", "utf8");
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  if (!/^(https?:|data:|#|mailto:)/.test(m[1])) refs.add(strip(m[1]));
}
for (const u of JSON.parse(readFileSync("precache-list.json", "utf8")).urls) refs.add(strip(u));
const missing = [...refs].filter((r) => r && !existsSync(join(out, r)));
if (missing.length) {
  console.error(`stage-site: ${missing.length} referenced file(s) not staged:\n  ${missing.slice(0, 20).join("\n  ")}`);
  process.exit(1);
}
console.log(`stage-site: ${FILES.length} files + ${DIRS.join(", ")} -> ${out} (${refs.size} references checked)`);
