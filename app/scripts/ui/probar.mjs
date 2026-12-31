// Use the app like a person would (dev only, no dependencies): a headless Edge that stays
// open between calls, driven with real mouse and keyboard events on what is on screen.
// It opens the mock (?mock=1), never anybody's songs. Written for docs/agentes/probador.md.
//
//   node scripts/ui/probar.mjs abrir [width height] [url]
//   node scripts/ui/probar.mjs '{"click":"House"}' '{"wait":500}' '{"shot":"C:/…/a.png"}'
//   node scripts/ui/probar.mjs cerrar
//
// Steps: {click:"visible text or name", n:2 (the 2nd match), double, right} · {at:[x,y]} ·
// {drag:[x,y], to:[x,y]} · {scroll:[x,y], by:300} · {key:"Escape", ctrl, shift} ·
// {type:"text"} · {look:true} (what is on screen) · {shot:path} · {go:url} · {wait:ms}
// CELU=1 (on every call) for a phone screen, with the url http://localhost:1432/?mock=phone&t=x
// PUERTO=9444 to use another browser at the same time.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const port = Number(process.env.PUERTO ?? 9333);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = process.argv.slice(2);
const page = async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page");

if (args[0] === "abrir") {
  const edge = spawn("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", [
    "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${join(tmpdir(), `sl-probar-${port}-${Date.now()}`)}`,
    "--disable-extensions", "--disable-sync", "--disable-gpu", "--no-first-run", "--mute-audio", "--autoplay-policy=no-user-gesture-required",
    // Headless has no mouse, so the PC's (hover: hover) styles wouldn't show.
    ...(process.env.CELU ? [] : ["--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4"]),
    `--window-size=${args[1] ?? 1440},${args[2] ?? 900}`, "about:blank",
  ], { detached: true, stdio: "ignore" });
  edge.unref();
  for (let i = 0; i < 50 && !(await page().catch(() => null)); i++) await sleep(200);
}

const ws = new WebSocket((await page()).webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
const logs = [];
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id) { pending.get(m.id)?.(m.result ?? m); pending.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown") logs.push(m.params.exceptionDetails.exception?.description);
});
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async (fn, ...a) => (await send("Runtime.evaluate", { expression: `(${fn})(...${JSON.stringify(a)})`, returnByValue: true, awaitPromise: true })).result?.value;
await send("Runtime.enable");
await send("Page.enable");
// A phone size can't be a window: it's emulated, on every call (it goes with the connection).
if (process.env.CELU) await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

// ---- what is on screen ----
const FIND = (what, n) => {
  const norm = (s) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const w = norm(what);
  const names = (e) => [e.innerText, e.getAttribute("aria-label"), e.placeholder, e.title].map(norm).filter(Boolean);
  const all = [...document.querySelectorAll("button,a,input,select,textarea,summary,label,[role=button],[role=tab],[role=menuitem],[role=option],[role=gridcell],[tabindex]")].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
  });
  const hits = [(x) => x === w, (x) => x.startsWith(w), (x) => x.includes(w)].map((t) => all.filter((e) => names(e).some(t))).find((h) => h.length) ?? [];
  const e = hits[(n ?? 1) - 1];
  if (!e) return { error: `«${what}» no está en pantalla${hits.length ? ` (hay ${hits.length})` : ""}` };
  const seen = e.getBoundingClientRect();
  const outside = seen.bottom < 0 || seen.top > innerHeight;
  e.scrollIntoView({ block: "nearest", inline: "nearest" });
  const r = e.getBoundingClientRect();
  const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
  const top = document.elementFromPoint(x, y);
  return { x, y, matches: hits.length, disabled: !!e.disabled, scrolled: outside, covered: top && !e.contains(top) && !top.contains(e) ? norm(top.innerText || top.className?.toString()).slice(0, 60) : null };
};
const LOOK = () => {
  const root = [...document.querySelectorAll("[role=dialog]")].pop() ?? document.body;
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const controls = [...root.querySelectorAll("button,a,input,select,textarea,[role=tab]")].filter(seen).filter((e) => !e.matches("[data-cell]")).map((e) => {
    const text = (e.innerText || "").replace(/\s+/g, " ").trim();
    const name = text || `(${e.getAttribute("aria-label") ?? e.placeholder ?? e.title ?? "SIN NOMBRE"})`;
    return name + (e.disabled ? " [apagado]" : "") + (e.getAttribute("aria-pressed") === "true" || e.getAttribute("aria-selected") === "true" ? " [elegido]" : "");
  });
  return `${root === document.body ? "PANTALLA" : "VENTANA ABIERTA"} (${controls.length} controles): ${controls.join(" | ")}\nTEXTO: ${root.innerText.replace(/\s*\n\s*/g, " / ").slice(0, 1800)}`;
};
const TOAST = () => document.querySelector(".toast")?.innerText.replace(/\s*\n\s*/g, " / ") ?? null;

const mouse = (type, [x, y], more = {}) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, ...more });
const click = async (p, s = {}) => {
  const button = s.right ? "right" : "left";
  await mouse("mouseMoved", p, { button: "none", buttons: 0 });
  for (let i = 1; i <= (s.double ? 2 : 1); i++) {
    await mouse("mousePressed", p, { button, clickCount: i });
    await mouse("mouseReleased", p, { button, clickCount: i });
  }
};

async function step(s) {
  if (s.click) {
    const f = await run(FIND, s.click, s.n);
    if (f.error) return `NO PUDE: ${f.error}`;
    await sleep(60);
    await click([f.x, f.y], s);
    await sleep(350);
    return `clic en «${s.click}»${f.matches > 1 ? ` (${s.n ?? 1} de ${f.matches})` : ""}${f.scrolled ? " (hubo que bajar para verlo)" : ""}${f.disabled ? " — ESTÁ APAGADO" : ""}${f.covered ? ` — LO TAPA «${f.covered}»` : ""}`;
  }
  if (s.at) return await click(s.at, s), await sleep(300), `clic en ${s.at}`;
  if (s.drag) {
    await mouse("mouseMoved", s.drag, { button: "none", buttons: 0 });
    await mouse("mousePressed", s.drag);
    for (let k = 1; k <= 10; k++) { await mouse("mouseMoved", s.drag.map((v, i) => v + ((s.to[i] - v) * k) / 10)); await sleep(20); }
    await mouse("mouseReleased", s.to);
    return await sleep(250), `arrastré de ${s.drag} a ${s.to}`;
  }
  if (s.scroll) return await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: s.scroll[0], y: s.scroll[1], deltaX: 0, deltaY: s.by ?? 300 }), await sleep(300), `rueda ${s.by ?? 300}`;
  if (s.key) {
    const code = { Enter: 13, Escape: 27, Tab: 9, Delete: 46, Backspace: 8, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, " ": 32 }[s.key] ?? s.key.toUpperCase().charCodeAt(0);
    const k = { key: s.key, code: s.key === " " ? "Space" : s.key.length === 1 ? `Key${s.key.toUpperCase()}` : s.key, windowsVirtualKeyCode: code, modifiers: (s.ctrl ? 2 : 0) | (s.shift ? 8 : 0) };
    await send("Input.dispatchKeyEvent", { type: "keyDown", ...k, ...(s.key === "Enter" ? { text: "\r" } : s.key.length === 1 && !s.ctrl ? { text: s.key } : {}) });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...k });
    const focus = await run(() => { const e = document.activeElement; return (e?.innerText || e?.getAttribute("aria-label") || e?.tagName || "").trim().slice(0, 50); });
    return await sleep(200), `tecla ${s.key}; foco en «${focus}»`;
  }
  if (s.type) return await send("Input.insertText", { text: s.type }), await sleep(200), `escribí «${s.type}»`;
  if (s.go) return await send("Page.navigate", { url: s.go }), await sleep(2500), `abrí ${s.go}`;
  if (s.look) return await run(LOOK);
  if (s.shot) {
    mkdirSync(dirname(s.shot), { recursive: true });
    return writeFileSync(s.shot, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64")), `captura ${s.shot}`;
  }
  if (s.wait) return await sleep(s.wait), `esperé ${s.wait}`;
  return `paso desconocido: ${JSON.stringify(s)}`;
}

if (args[0] === "cerrar") {
  await send("Browser.close");
  console.log("cerrado");
  await sleep(200);
  process.exit(0);
}
if (args[0] === "abrir") {
  const [w, h] = [Number(args[1] ?? 1440), Number(args[2] ?? 900)];
  const { windowId } = await send("Browser.getWindowForTarget");
  if (w >= 500) await send("Browser.setContentsSize", { windowId, width: w, height: h });
  console.log(await step({ go: args[3] ?? `http://localhost:1432/?mock=${process.env.CELU ? "phone&t=x" : "1"}` }), await run(() => `${innerWidth}×${innerHeight}`));
} else {
  let toast = await run(TOAST);
  for (const a of args) {
    console.log(await step(JSON.parse(a)));
    const now = await run(TOAST);
    if (now && now !== toast) console.log(`  aviso: ${now}`);
    toast = now;
  }
}
if (logs.length) console.log("ERRORES DE LA APP:\n" + [...new Set(logs)].slice(0, 5).join("\n"));
ws.close();
await sleep(100);
process.exit(0);
