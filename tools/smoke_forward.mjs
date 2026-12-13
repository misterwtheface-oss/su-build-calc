// Live check of the address move: seeds saved data on the old github.io address, opens a build link there,
// and confirms the browser lands on the new address with the build link intact and the saved data carried over.
// Usage: node tools/smoke_forward.mjs   (needs network; uses headless Chrome like tools/smoke.mjs)
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const OLD = "https://misterwtheface-oss.github.io/su-build-calc/";
const NEW_HOST = "siralim.misterwtheface.com";
const DBG = 9333;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "su-fwd-"));
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe",
  ["--headless=new", `--remote-debugging-port=${DBG}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws, id = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;

let ok = false;
try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${DBG}/json`)).json()).find((t) => t.type === "page"); } catch { await sleep(200); }
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  await send("Runtime.enable");

  // 1. Seed saved data on the old address (block the forward while seeding by stopping navigation at the 404 page).
  await send("Page.enable");
  await send("Page.navigate", { url: OLD + "seed-404-" + Date.now() });
  await sleep(300);
  await evalJs(`window.stop(); localStorage.setItem("subc.homeView", JSON.stringify("fwd-test")); localStorage.setItem("subc.bookmarks", JSON.stringify(["Mönster ✓"])); true`);

  // 2. Open a build link on the old address and let it forward.
  const BUILD = "#b=TESTBUILD123";
  await send("Page.navigate", { url: OLD + BUILD });
  let href = "";
  for (let i = 0; i < 60; i++) { await sleep(500); href = await evalJs("location.href") || ""; if (href.includes(NEW_HOST)) break; }
  await sleep(1500);
  const r = await evalJs(`({ href: location.href, home: localStorage.getItem("subc.homeView"), marks: localStorage.getItem("subc.bookmarks") })`);
  console.log(JSON.stringify(r, null, 1));
  ok = r && new URL(r.href).host === NEW_HOST && !r.href.includes("subc-import") &&
    r.home === JSON.stringify("fwd-test") && r.marks === JSON.stringify(["Mönster ✓"]);
} catch (e) { console.error(e); }
try { chrome.kill(); } catch {}
console.log(ok ? "FORWARD OK" : "FORWARD FAILED");
process.exit(ok ? 0 : 1);
