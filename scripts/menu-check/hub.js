"use strict";

/**
 * The hub without Electron, for scripts/menu-check.js: node hub.js <work folder> <career> <port>.
 * The base game's own main process runs here with this repository's core (the work folder has a link to it), and its
 * page is served over HTTP. Nothing leaves the PC and nothing is started: no connection but localhost, no child
 * process, its own data folder. A real install, Rocket League and the saves of the player are never touched.
 */

const path = require("path");
const fs = require("fs");
const http = require("http");
const net = require("net");
const Module = require("module");
const { EventEmitter } = require("events");

const WORK = path.resolve(process.argv[2]);
const ROLE = process.argv[3];
const PORT = Number(process.argv[4]);
const INST = path.join(WORK, "hubs", ROLE);
const APP = path.join(WORK, "game");

Object.assign(process.env, { APPDATA: path.join(INST, "appdata"), LOCALAPPDATA: path.join(INST, "local"), USERPROFILE: path.join(INST, "home"), BOOSTHUB_INGAME: "0", RLC_KEEP_RL_RUNNING: "0", BOOSTHUB_NOLINK: "1" });
for (const dir of ["appdata", "local", "home", "data", "game/resources"]) fs.mkdirSync(path.join(INST, dir), { recursive: true });
Object.defineProperty(process, "resourcesPath", { value: path.join(INST, "game", "resources") });
const log = (/** @type {any[]} */ ...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ------------------------------------------------------------------ nothing goes out

const connect = net.Socket.prototype.connect;
/** @type {any} */ (net.Socket.prototype).connect = function (/** @type {any[]} */ ...a) {
  const o = Array.isArray(a[0]) ? a[0][0] : a[0];
  const host = (o && o.host) || "localhost";
  if (o && (o.path || /^(localhost|127\.|::1)/.test(host))) return /** @type {any} */ (connect).apply(this, a);
  process.nextTick(() => this.destroy(new Error("menu-check: no network")));
  return this;
};
globalThis.fetch = () => Promise.reject(new Error("menu-check: no network"));
const noChild = () => {
  const c = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: { write() {}, end() {} }, kill() {}, unref() {}, pid: 0 });
  process.nextTick(() => c.emit("error", new Error("menu-check: no child process")));
  return c;
};
const exec = (/** @type {any[]} */ ...a) => {
  const done = a.find((x) => typeof x === "function");
  if (done) process.nextTick(() => done(new Error("menu-check: no child process"), "", ""));
  return Object.assign(new EventEmitter(), { kill() {}, stdout: new EventEmitter(), stderr: new EventEmitter(), unref() {} });
};
const never = () => {
  throw new Error("menu-check: no child process");
};
const child = { spawn: noChild, fork: noChild, exec, execFile: exec, execSync: never, execFileSync: never, spawnSync: () => ({ status: 1, error: new Error("menu-check"), stdout: "", stderr: "" }) };

// ------------------------------------------------------------------ a stand-in for Electron

/** anything that is not here: a function that gives nothing @param {string} name @returns {any} */
const any = (name) => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => name : k === "then" ? undefined : any(name + "." + String(k))), apply: () => undefined, construct: () => any(name) });
const handlers = new Map();
const protocols = new Map();
const clients = new Set();
const listeners = new EventEmitter();
listeners.setMaxListeners(0);
const push = (/** @type {string} */ ch, /** @type {any[]} */ args) => clients.forEach((c) => c.write(`data: ${JSON.stringify({ ch, args })}\n\n`));
const app = Object.assign(new EventEmitter(), {
  getPath: (/** @type {string} */ n) => (n === "userData" ? path.join(INST, "data") : path.join(INST, "appdata", n)),
  setPath() {}, getVersion: () => JSON.parse(fs.readFileSync(path.join(APP, "package.json"), "utf8")).version, getAppPath: () => APP, getName: () => "RL Career Hub", isPackaged: true,
  whenReady: () => new Promise(() => {}), isReady: () => true, quit() {}, exit() {}, relaunch() {}, requestSingleInstanceLock: () => true, setAppUserModelId() {},
  commandLine: { appendSwitch() {}, hasSwitch: () => false }, disableHardwareAcceleration() {}, getLocale: () => "en", setName() {},
});
app.setMaxListeners(0);
let bundle = "";
const wc = Object.assign(new EventEmitter(), {
  id: 1, getURL: () => "file:///x/renderer/index.html", send: (/** @type {string} */ ch, /** @type {any[]} */ ...a) => push(ch, a), isDestroyed: () => false, reload() {},
  executeJavaScript: (/** @type {string} */ c) => (c.length > 2e5 && (bundle = c), Promise.resolve()), // (small questions come this way too)
  session: { getPreloads: () => [], setPreloads() {} }, setWindowOpenHandler() {}, insertCSS() {},
});
class BrowserWindow extends EventEmitter {
  constructor() {
    super();
    this.webContents = wc;
    return new Proxy(this, { get: (t, k) => (k in t ? /** @type {any} */ (t)[k] : typeof k === "string" ? () => undefined : undefined) });
  }
  isDestroyed() { return false; }
  isVisible() { return true; }
  static getAllWindows() { return []; }
  static getFocusedWindow() { return null; }
  static fromWebContents() { return null; }
}
const display = { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 };
const on = { on: (/** @type {string} */ c, /** @type {any} */ f) => listeners.on(c, f), once: (/** @type {string} */ c, /** @type {any} */ f) => listeners.once(c, f), removeListener: (/** @type {string} */ c, /** @type {any} */ f) => listeners.removeListener(c, f) };
const electron = {
  app, BrowserWindow,
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (/** @type {string} */ x) => Buffer.from(x), decryptString: (/** @type {any} */ x) => String(x) },
  ipcMain: { handle: (/** @type {string} */ c, /** @type {any} */ f) => handlers.set(c, f), removeHandler: (/** @type {string} */ c) => handlers.delete(c), ...on, _invokeHandlers: handlers },
  protocol: { handle: (/** @type {string} */ s, /** @type {any} */ f) => protocols.set(s, f), registerSchemesAsPrivileged() {}, registerFileProtocol: (/** @type {string} */ s, /** @type {any} */ f) => protocols.set(s, f) },
  shell: { openExternal: async () => {}, openPath: async () => "" },
  dialog: { showErrorBox: (/** @type {any[]} */ ...a) => log("ERROR BOX", ...a), showMessageBox: async () => ({ response: 0 }), showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
  session: { defaultSession: wc.session }, screen: Object.assign(new EventEmitter(), { getPrimaryDisplay: () => display, getAllDisplays: () => [] }),
};
const E = new Proxy(electron, { get: (t, k) => (k in t ? /** @type {any} */ (t)[k] : any("electron." + String(k))) });
const load = /** @type {any} */ (Module)._load;
/** @type {any} */ (Module)._load = function (/** @type {string} */ id, /** @type {any[]} */ ...r) {
  if (id === "electron") return E;
  if (id === "child_process" || id === "node:child_process") return child;
  if (id === "electron-updater") return { autoUpdater: any("updater") };
  return load.call(this, id, ...r);
};
process.on("uncaughtException", (e) => log("UNCAUGHT", e && e.stack));
process.on("unhandledRejection", (e) => log("REJECTED", e && /** @type {any} */ (e).stack));

// ------------------------------------------------------------------ the game and our core

require(path.join(APP, "main.js"));
const core = /** @type {any} */ (globalThis).__rlcCore;
const main = (/** @type {string} */ code, /** @type {any} */ v) => core.game.scopes.main(code, v);
for (const code of ["ensureLanguage()", "realData=loadRealData();!!realData", "loadRosterYears()"]) main(code);
app.emit("web-contents-created", {}, wc);

// ------------------------------------------------------------------ the page over HTTP

const TYPES = /** @type {Record<string, string>} */ ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp", ".json": "application/json", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".ttf": "font/ttf" });
const type = (/** @type {string} */ f) => TYPES[path.extname(f)] || "application/octet-stream";
/** files of the core: the page is not allowed to read file:// */
const links = (/** @type {string} */ s) => s.replace(/file:\/\/\/[^"'`]*?\/core\/(assets|plugins)/g, "/coreX/$1");
const inner = (/** @type {string} */ f) => "(()=>{\n" + fs.readFileSync(f, "utf8") + "\n})();";
const shim = () => fs.readFileSync(path.join(__dirname, "shim.js"), "utf8");
const body = (/** @type {any} */ q) => new Promise((done) => {
  let b = "";
  q.on("data", (/** @type {any} */ d) => (b += d));
  q.on("end", () => done(b ? JSON.parse(b, (_k, v) => (v && v.__b64 != null ? new Uint8Array(Buffer.from(v.__b64, "base64")) : v)) : {}));
});
const from = () => /** @type {any} */ ({ sender: wc, senderFrame: { url: wc.getURL() }, reply: (/** @type {string} */ ch, /** @type {any[]} */ ...a) => push(ch, a), returnValue: undefined });
const careers = require("./careers");

http.createServer(async (q, s) => {
  const u = new URL(q.url || "/", "http://x");
  const p = decodeURIComponent(u.pathname);
  const send = (/** @type {any} */ b, /** @type {string} */ t) => (s.setHeader("content-type", t), s.end(b));
  const json = (/** @type {any} */ v) => send(links(JSON.stringify(v, (_k, x) => (x instanceof Uint8Array ? { __b64: Buffer.from(x).toString("base64") } : x)) || "null"), "application/json");
  const none = () => (s.writeHead(404), void s.end());
  const file = (/** @type {string} */ root, /** @type {string} */ f) => {
    const full = path.join(root, f);
    if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return none();
    const b = fs.readFileSync(full);
    send(/\.(js|css)$/.test(full) && root === APP ? b.toString("utf8").replaceAll("rlcart://", "/rlcart/") : b, type(full));
  };
  try {
    if (p === "/events") {
      s.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      s.write(":\n\n");
      clients.add(s);
      return void q.on("close", () => clients.delete(s));
    }
    if (p === "/ipc") {
      const { ch, a } = await body(q);
      const f = handlers.get(ch);
      if (!f) return json({ error: "no handler " + ch });
      try {
        return json({ v: await f(from(), ...a) });
      } catch (e) {
        return json({ error: /** @type {Error} */ (e).message });
      }
    }
    if (p === "/ipc-send" || p === "/ipc-sync") {
      const { ch, a } = await body(q);
      const e = from();
      listeners.emit(ch, e, ...a);
      return json({ v: e.returnValue });
    }
    if (p === "/career") return json(await careers({ main, core, handlers, role: ROLE, work: WORK, inst: INST, log }).then((v) => ({ v }), (e) => ({ error: e.stack })));
    if (p === "/design") return core.settings.set("ingame", "design", u.searchParams.get("is")), json({ v: true });
    if (p === "/bundle.js") return wc.emit("did-finish-load"), void send(links(String(bundle)), TYPES[".js"]);
    if (p === "/shim.js") return void send(shim().replace("/*PRELOADS*/", () => inner(path.join(APP, "preload.js")) + "\n" + inner(path.join(INST, "core", "boot", "preload.js"))), TYPES[".js"]);
    if (p.startsWith("/coreX/")) return file(path.join(INST, "core"), p.slice(7));
    if (p.startsWith("/rlcart/")) {
      const f = protocols.get("rlcart");
      if (!f) return none();
      const r = await f({ url: "rlcart://" + p.slice(8) + u.search });
      s.writeHead(r.status || 200, { "content-type": r.headers.get("content-type") || "image/png" });
      return void s.end(Buffer.from(await r.arrayBuffer()));
    }
    if (p === "/renderer/index.html") {
      const html = fs.readFileSync(path.join(APP, "renderer", "index.html"), "utf8");
      return void send(html.replace(/<meta http-equiv[^>]*>/, "").replace("<title>", '<script src="/shim.js"></script><title>').replace("</body>", '<script src="/bundle.js"></script></body>'), TYPES[".html"]);
    }
    file(APP, p.startsWith("/renderer/") ? p : "/renderer" + p);
  } catch (e) {
    log("http", p, /** @type {Error} */ (e).stack);
    if (!s.headersSent) s.writeHead(500);
    s.end();
  }
}).listen(PORT, "127.0.0.1", () => log("hub on", PORT));
