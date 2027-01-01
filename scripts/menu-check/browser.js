"use strict";

/**
 * The hub's own Chromium for scripts/menu-check.js, started as a program of its own (see there): one window that nobody
 * sees for every job, each goes through the whole menu. Jobs and the answer are files.
 */

const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");

const job = JSON.parse(fs.readFileSync(/** @type {string} */ (process.env.MENU_CHECK_JOB), "utf8"));
app.setPath("userData", path.join(job.work, "profile", String(process.pid)));
app.disableHardwareAcceleration();
app.commandLine.appendSwitch("force-prefers-reduced-motion");
app.commandLine.appendSwitch("mute-audio");
app.commandLine.appendSwitch("disable-3d-apis"); // (shim.js says why)
const walker = fs.readFileSync(job.walk, "utf8");
const t0 = Date.now();
const say = (/** @type {any[]} */ ...a) => fs.appendFileSync(job.log, `${((Date.now() - t0) / 1000).toFixed(1)} ${a.join(" ")}\n`);

/** @param {any} x { url, role, design } */
async function one(x) {
  const w = new BrowserWindow({ show: false, width: 1920, height: 1080, frame: false, useContentSize: true, webPreferences: { offscreen: true, backgroundThrottling: false, partition: `check-${x.role}-${x.design}-${x.slice[0]}` } });
  const wc = w.webContents;
  const name = `${x.role}/${x.design} ${x.slice[0] + 1}/${x.slice[1]}`;
  const errors = /** @type {string[]} */ ([]);
  wc.setFrameRate(job.shots ? 20 : 1); // (nothing waits for a picture, walk.js)
  wc.on("console-message", (/** @type {any} */ e, /** @type {any} */ level, /** @type {any} */ text) => {
    if (level >= 3 && !/Failed to load resource|Content Security/.test(text) && errors.length < 40) errors.push(String(text).slice(0, 220));
  });
  await wc.loadURL("about:blank");
  wc.debugger.attach("1.3");
  let now = "the start";
  /** every step has an end: a page that hangs is named, and the others go on @param {Promise<any>} what @returns {Promise<any>} */
  const inTime = (what) => {
    /** @type {any} */ let late;
    return Promise.race([what, new Promise((_, fail) => (late = setTimeout(() => fail(new Error("hangs at " + now)), 25000)))]).finally(() => clearTimeout(late));
  };
  /** a page that does not answer any more goes round and round: stopped, it says where @returns {Promise<string>} */
  const where = () => new Promise((done) => {
    wc.debugger.on("message", (/** @type {any} */ _e, /** @type {string} */ m, /** @type {any} */ p) => {
      if (m === "Debugger.paused") done("endless loop: " + p.callFrames.slice(0, 9).map((/** @type {any} */ f) => `${f.functionName || "?"} ${(f.url || "").split("/").pop()}:${f.location.lineNumber + 1}:${f.location.columnNumber}`).join(" < "));
    });
    wc.debugger.sendCommand("Debugger.pause").catch(() => {});
    setTimeout(() => done("(it still answers)"), 3000);
  });
  const cdp = (/** @type {string} */ m, /** @type {any} */ p) => inTime(wc.debugger.sendCommand(m, p || {}));
  // every screen shows a picture that is 1080 points high, drawn larger or smaller (core/boot/ingame.js, zoom)
  const size = (/** @type {any} */ s) => cdp("Emulation.setDeviceMetricsOverride", { width: Math.round((s.w * 1080) / s.h), height: 1080, deviceScaleFactor: s.h / 1080, mobile: false });
  const ev = async (/** @type {string} */ code) => {
    const r = await cdp("Runtime.evaluate", { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
    return r.result.value;
  };
  await cdp("Debugger.enable");
  await size(job.sizes[0]);
  await wc.loadURL(x.url);
  await ev(`window.hub && hub.setLanguage && hub.setLanguage(${JSON.stringify(job.lang)}); window.__only = ${JSON.stringify(job.only || "")}; window.__deep = ${job.deep}; window.__slice = ${JSON.stringify(x.slice)};`);
  await ev(walker);
  const s = await ev("return __walk.start()");
  say(name, "starts on", s.front, s.career, s.pages, "pages", process.env.MENU_CHECK_TALK ? JSON.stringify(s.t) : "");
  if (s.pages < 30) throw new Error(`the menu has only ${s.pages} pages: ${s.says}`);
  const stops = [];
  const shot = async (/** @type {string} */ key) => {
    const file = path.join(job.shots, x.design, x.role, key.replace(/[^a-z0-9.+-]+/gi, "_").slice(0, 110) + ".jpg");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await ev("__walk.still()");
    const r = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 82 });
    fs.writeFileSync(file, Buffer.from(r.data, "base64"));
  };
  const slow = /** @type {[number, string][]} */ ([]);
  for (;;) {
    const from = Date.now();
    const at = await ev("return __walk.next()").catch((e) => ({ key: "?", skip: String(e.message).slice(0, 300) }));
    if (!at) break;
    if (Date.now() - from > 1500) slow.push([Date.now() - from, at.key]);
    now = at.key + (at.row ? " at " + at.row : "");
    if (at.skip === ".") continue;
    if (at.skip) {
      stops.push(at);
      if (at.key === "?") {
        say(name, at.skip, /hangs/.test(at.skip) ? await where() : "");
        break;
      }
      continue;
    }
    const sizes = at.row ? job.sizes.slice(0, 1) : job.sizes; // (another row changes one panel: the first size is enough)
    for (const [i, z] of sizes.entries()) {
      if (!(await ev("return __walk.here()"))) break;
      if (i) await size(z), await ev("await __walk.frames(2)");
      stops.push({ ...at, size: `${z.w}x${z.h}`, ...(await ev("return __walk.measure()")) });
      const bad = (/** @type {any[]} */ list) => list.some((z2) => z2.cut || z2.over < z2.high * 0.35);
      if (!i && job.shots && (!at.row || bad(stops[stops.length - 1].scroll))) await shot(at.key + (at.row ? " at " + at.row : ""));
    }
    if (sizes.length > 1) await size(job.sizes[0]), await ev("await __walk.frames(1)");
  }
  const held = await ev("return [...new Set(window.__held)]").catch(() => []);
  say(name, stops.length, "stops", slow.length ? "slow: " + slow.sort((a, b) => b[0] - a[0]).slice(0, 8).map((z) => z.join(" ms ")).join(", ") : "");
  w.destroy();
  return { role: x.role, design: x.design, stops, errors: [...new Set(errors)], held };
}

app.on("window-all-closed", () => {});
app.whenReady().then(async () => {
  const out = [];
  const left = [...job.jobs];
  const next = async () => {
    for (let x; (x = left.shift()); ) out.push(await one(x).catch((e) => (say(x.role, x.design, "FAILED", e.message), { ...x, failed: String(e.message), stops: [], errors: [], held: [] })));
  };
  await Promise.all(Array.from({ length: job.side }, next));
  fs.writeFileSync(job.out, JSON.stringify(out));
  app.exit(0);
});
