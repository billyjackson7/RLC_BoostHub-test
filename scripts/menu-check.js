"use strict";

/**
 * Looks at every page of the menu before a release: does something scroll that need not, is a row cut in half, does a text
 * end in "...", does something lie behind the bar at the bottom or beside the screen, is something empty.
 *
 *   node scripts/menu-check.js                      everything: four careers, both designs, three sizes
 *   node scripts/menu-check.js --only hub.squad     pages with this in their name, or a,b,c (quick, while building)
 *   node scripts/menu-check.js --roles full,road --designs standard --sizes 1920x1080 --lang de
 *   node scripts/menu-check.js --shots              a picture of every stop as well (dist/menu-check/shots)
 *   node scripts/menu-check.js --flat               without the pages behind the buttons
 *   node scripts/menu-check.js --save <file.json>   a career of your own as "full"
 *   node scripts/menu-check.js --core <folder>      another version's core folder (what was it like before?)
 *
 * Needs RL Career Hub on this PC: its files are read, never changed. The base game's own engine plays the careers, the
 * hub's own Chromium draws the pages, this repository's core is used as it stands. Nothing of a real install, no save and
 * no Rocket League is touched. The first run makes the careers (half a minute), they stay in dist/menu-check.
 * The list is in dist/menu-check/report.md. Exit code 1: something is wrong that is not in scripts/menu-check/known.json.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { spawn } = require("child_process");
const asar = require("../installer/asar");
const { planPatch, modState } = require("../installer/patch");

const ROOT = path.resolve(__dirname, "..");
const HERE = path.join(__dirname, "menu-check");
const arg = (/** @type {string} */ n, /** @type {any} */ d) => {
  const i = process.argv.indexOf("--" + n);
  return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true;
};
const WORK = path.resolve(arg("work", path.join(ROOT, "dist", "menu-check")));
const ROLES = String(arg("roles", "full,fresh,manager,road")).split(",");
const DESIGNS = String(arg("designs", "standard,broadcast")).split(",");
const SIZES = String(arg("sizes", "1920x1080,2560x1440,1280x720")).split(",").map((s) => ({ w: Number(s.split("x")[0]), h: Number(s.split("x")[1]) }));
const PORT = Number(arg("port", 5320));
/** windows at the same time: one needs about 300 MB, and half of what is free stays free */
const SIDE = Number(arg("side", Math.max(2, Math.min(8, os.cpus().length - 4, Math.floor(os.freemem() / 2 / 3e8)))));
const SLICES = arg("only", "") ? 1 : Math.min(4, Math.max(1, Math.ceil(SIDE / ROLES.length))); // (each window loads the whole menu first)
const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ once: the game's files and the browser

function hubDir() {
  const list = [arg("hub", ""), path.join(process.env.LOCALAPPDATA || "", "Programs", "RL Career Hub"), path.join(process.env.ProgramFiles || "", "RL Career Hub")];
  const dir = list.find((d) => d && typeof d === "string" && fs.existsSync(path.join(d, "resources", "app.asar")));
  if (!dir) throw new Error("RL Career Hub was not found: --hub <folder>");
  return dir;
}

/** the base game, unpacked and with the two lines the installer adds */
function unpack(/** @type {string} */ hub) {
  const from = path.join(hub, "resources", "app.asar");
  const to = path.join(WORK, "game");
  const mark = path.join(WORK, "game.txt");
  const now = `${fs.statSync(from).size} ${fs.statSync(from).mtimeMs}`;
  if (fs.existsSync(mark) && fs.readFileSync(mark, "utf8") === now) return;
  const archive = asar.readArchive(from);
  if (modState(archive) !== "clean") throw new Error("the hub's app.asar is not the original one");
  const changed = planPatch(archive);
  const walk = (/** @type {any} */ node, /** @type {string} */ at) => {
    for (const [name, x] of Object.entries(node.files)) {
      const p = at ? at + "/" + name : name;
      if (/** @type {any} */ (x).files) walk(x, p);
      else {
        const out = path.join(to, p);
        fs.mkdirSync(path.dirname(out), { recursive: true });
        const beside = path.join(from + ".unpacked", p);
        const b = changed.get(p) || asar.readFile(archive, p) || (fs.existsSync(beside) ? fs.readFileSync(beside) : null);
        if (b) fs.writeFileSync(out, b);
      }
    }
  };
  walk(archive.header, "");
  fs.writeFileSync(mark, now);
}

/** the hub's Chromium under another name: it starts our browser.js instead of the hub */
function browser(/** @type {string} */ hub) {
  const to = path.join(WORK, "browser");
  const exe = path.join(to, "menu-check.exe");
  const src = fs.readdirSync(hub).find((f) => /^RL Career Hub\.exe$/i.test(f)) || "RL Career Hub.exe";
  const size = fs.statSync(path.join(hub, src)).size;
  if (!fs.existsSync(exe) || fs.statSync(exe).size !== size) {
    fs.mkdirSync(path.join(to, "locales"), { recursive: true });
    for (const f of fs.readdirSync(hub)) if (/\.(dll|pak|bin|dat|json)$/i.test(f)) fs.copyFileSync(path.join(hub, f), path.join(to, f));
    fs.copyFileSync(path.join(hub, "locales", "en-US.pak"), path.join(to, "locales", "en-US.pak"));
    fs.copyFileSync(path.join(hub, src), exe);
  }
  const app = path.join(to, "resources", "app");
  fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, "package.json"), '{"name":"menu-check","main":"browser.js"}');
  fs.copyFileSync(path.join(HERE, "browser.js"), path.join(app, "browser.js"));
  return exe;
}

// ------------------------------------------------------------------ the hubs

const get = (/** @type {number} */ port, /** @type {string} */ p) => /** @type {Promise<any>} */ (new Promise((done, fail) => {
  http.get({ host: "127.0.0.1", port, path: p }, (r) => {
    let b = "";
    r.on("data", (d) => (b += d));
    r.on("end", () => done(b));
    r.on("aborted", () => fail(new Error("the hub on port " + port + " ended in the middle of an answer")));
  }).on("error", fail);
}));
/** @type {any[]} */ const running = [];
async function hub(/** @type {string} */ role, /** @type {number} */ port) {
  const inst = path.join(WORK, "hubs", role);
  const core = path.join(inst, "core");
  // (a fresh data folder each time; the link to the core goes first, only the link)
  if (fs.existsSync(core)) fs.unlinkSync(core);
  fs.rmSync(inst, { recursive: true, force: true });
  fs.mkdirSync(inst, { recursive: true });
  fs.symlinkSync(path.resolve(arg("core", path.join(ROOT, "core"))), core, "junction");
  const log = fs.openSync(path.join(WORK, `hub-${role}.log`), "w");
  const p = spawn(process.execPath, [path.join(HERE, "hub.js"), WORK, role, String(port)], { stdio: ["ignore", log, log], windowsHide: true });
  running.push(p);
  try { os.setPriority(/** @type {number} */ (p.pid), os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) { /* as it is */ }
  for (let i = 0; i < 240; i++) {
    if (p.exitCode != null) break;
    if (await get(port, "/shim.js").then(() => true, () => false)) {
      const r = JSON.parse(await get(port, "/career"));
      if (r.error) throw new Error(`${role}: ${r.error}`);
      return { role, port, ...r.v };
    }
    await wait(150);
  }
  throw new Error(`the hub for "${role}" did not start: ${path.join(WORK, `hub-${role}.log`)}`);
}

// ------------------------------------------------------------------ what it found

/** a list that goes on for long may scroll; a page that is only a little too high may not */
const LITTLE = 0.3;
function verdict(/** @type {any} */ s) {
  const bad = [];
  for (const x of s.scroll || []) {
    if (x.over <= x.high * LITTLE) bad.push(["scrolls", `${x.id}: ${x.over} too high (place ${x.high})`]);
    if (x.cut) bad.push(["cut", `${x.id}: "${x.cut}"`]);
  }
  for (const k of ["lost", "under", "empty", "broken", "jumps", "focus", "twice", "small", "dots"]) for (const t of s[k] || []) bad.push([k, t]);
  return bad;
}
const NAMES = /** @type {Record<string, string>} */ ({ scrolls: "scrolls a little", cut: "last row cut", lost: "cut off or out of the picture", under: "behind something", empty: "empty", broken: "broken text", jumps: "the list jumps when the page is drawn again", focus: "the selected row is not whole", twice: "the same title twice", small: "too small to read", dots: "text cut with ..." });
const HARD = ["scrolls", "cut", "lost", "under", "empty", "broken", "jumps", "focus"];

function report(/** @type {any[]} */ all) {
  /** @type {Map<string, any>} */ const pages = new Map();
  for (const run of all) for (const s of run.stops) {
    const p = pages.get(s.key) || pages.set(s.key, { key: s.key, title: s.title || "", at: new Set(), long: 0, over: 0, bad: new Map(), skip: "" }).get(s.key);
    if (s.skip) { p.skip = s.skip; continue; }
    p.at.add(`${run.role}/${run.design}`);
    for (const x of s.scroll) (p.over = Math.max(p.over, x.over)), x.over > x.high * LITTLE && p.long++;
    if (arg("talk", false)) for (const x of s.scroll || []) console.log(run.role, run.design, s.key, s.row || "", s.size, JSON.stringify(x));
    for (const [kind, text] of verdict(s)) {
      const k = kind + "|" + text;
      const b = p.bad.get(k) || p.bad.set(k, { kind, text, where: new Set() }).get(k);
      b.where.add(`${run.role}/${run.design}/${s.size}${s.row ? " at " + s.row : ""}`);
    }
  }
  const list = [...pages.values()];
  const has = (/** @type {any} */ p, /** @type {string} */ k) => [...p.bad.values()].some((b) => b.kind === k);
  const state = (/** @type {any} */ p) => (p.skip && !p.at.size ? "not seen: " + p.skip : [has(p, "cut") && "cut", has(p, "scrolls") && "scrolls a little", !has(p, "scrolls") && p.long && "long list"].filter(Boolean).join(", ") || "fits");
  const lines = ["# Every page of the menu", "", `${list.length} pages, ${all.reduce((n, r) => n + r.stops.length, 0)} stops (${[...new Set(all.map((r) => r.role + "/" + r.design))].join(", ")}).`, ""];
  for (const k of Object.keys(NAMES)) lines.push(`- ${NAMES[k]}: ${list.filter((p) => has(p, k)).length} pages`);
  lines.push("", "| Page | State | Too high | Others |", "|---|---|---|---|");
  for (const p of list) lines.push(`| ${p.key}${p.title ? " (" + p.title + ")" : ""} | ${state(p)} | ${p.over || ""} | ${Object.keys(NAMES).filter((k) => !["cut", "scrolls"].includes(k) && has(p, k)).map((k) => NAMES[k]).join(", ")} |`);
  lines.push("", "## What exactly", "");
  for (const p of list) if (p.bad.size) {
    lines.push(`### ${p.key}`);
    for (const b of [...p.bad.values()].sort((x, y) => Object.keys(NAMES).indexOf(x.kind) - Object.keys(NAMES).indexOf(y.kind)).slice(0, 40)) lines.push(`- ${NAMES[b.kind]}: ${b.text.replace(/\|/g, "/")}  (${[...b.where].slice(0, 3).join("; ")}${b.where.size > 3 ? ` and ${b.where.size - 3} more` : ""})`);
    lines.push("");
  }
  const slow = all.flatMap((r) => r.stops.filter((/** @type {any} */ s) => s.ms).map((/** @type {any} */ s) => ({ ms: s.ms, at: `${s.key} (${r.role}/${r.design})` }))).sort((a, b) => b.ms - a.ms);
  if (slow.length) lines.push("## Slowest to draw", "", `Half of the pages take ${slow[slow.length >> 1].ms} ms or less.`, "", ...[...new Map(slow.map((x) => [x.at, x])).values()].slice(0, 12).map((x) => `- ${x.ms} ms: ${x.at}`), "");
  for (const r of all) if (r.errors.length || r.failed) lines.push(`## Errors in ${r.role}/${r.design}`, "", ...(r.failed ? [r.failed] : []), ...r.errors.map((/** @type {string} */ e) => "- " + e), "");
  return { text: lines.join("\n") + "\n", list, has };
}

async function main() {
  const t0 = Date.now();
  const since = () => ((Date.now() - t0) / 1000).toFixed(0) + " s";
  fs.mkdirSync(WORK, { recursive: true });
  const dir = hubDir();
  unpack(dir);
  const exe = browser(dir);
  const save = arg("save", "");
  if (save) (fs.mkdirSync(path.join(WORK, "careers"), { recursive: true }), fs.copyFileSync(save, path.join(WORK, "careers", "full.json")));
  console.log(since(), "files ready");
  const hubs = await Promise.all(ROLES.map((r, i) => hub(r, PORT + i)));
  for (const h of hubs) console.log(since(), `${h.role}: ${h.mode}, ${h.date}`);
  const place = arg("place", "window") === "game" ? "" : "&place=window";
  const all = [];
  const shots = arg("shots", false) ? path.join(WORK, "shots") : "";
  // one design after the other: a hub gives out the files of the one that is chosen
  for (const design of DESIGNS) {
    for (const h of hubs) await get(h.port, "/design?is=" + design);
    const job = { work: WORK, walk: path.join(HERE, "walk.js"), out: path.join(WORK, `out-${design}.json`), log: path.join(WORK, `browser-${design}.log`), shots, lang: arg("lang", "en"), only: arg("only", ""), deep: !arg("flat", false), sizes: SIZES, side: SIDE, jobs: hubs.flatMap((h) => Array.from({ length: SLICES }, (_, i) => ({ role: h.role, design, slice: [i, SLICES], url: `http://127.0.0.1:${h.port}/renderer/index.html?ingame=1${place}` }))) };
    const file = path.join(WORK, `job-${design}.json`);
    fs.rmSync(job.out, { force: true });
    fs.writeFileSync(job.log, "");
    fs.writeFileSync(file, JSON.stringify(job));
    const p = spawn(exe, [], { env: { ...process.env, MENU_CHECK_JOB: file }, stdio: "ignore", windowsHide: true });
    running.push(p);
    try { os.setPriority(/** @type {number} */ (p.pid), os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) { /* as it is */ }
    await new Promise((r) => p.on("exit", r));
    if (!fs.existsSync(job.out)) throw new Error(`the browser ended without an answer: ${job.log}`);
    all.push(...JSON.parse(fs.readFileSync(job.out, "utf8")));
    console.log(since(), design, "done");
  }
  const r = report(all);
  fs.writeFileSync(path.join(WORK, "report.md"), r.text);
  fs.writeFileSync(path.join(WORK, "report.json"), JSON.stringify(all));
  const known = fs.existsSync(path.join(HERE, "known.json")) ? JSON.parse(fs.readFileSync(path.join(HERE, "known.json"), "utf8")) : {};
  const fresh = r.list.flatMap((p) => HARD.filter((k) => r.has(p, k) && !(known[p.key] || {})[k]).map((k) => `${p.key}: ${NAMES[k]}`));
  console.log(r.text.split("\n").slice(2, 6 + Object.keys(NAMES).length).join("\n"));
  for (const x of fresh.slice(0, 60)) console.log("  " + x);
  console.log(since(), fresh.length ? `${fresh.length} to look at` : "nothing new", path.join(WORK, "report.md"));
  return fresh.length || all.some((x) => x.failed) ? 1 : 0;
}

let over = false; // (it may never end as if all was well without having said so)
process.on("exit", (code) => {
  if (!over && !code) (console.error("the check ended before it was through"), (process.exitCode = 2));
});
const end = () => running.forEach((p) => p.exitCode == null && p.kill());
process.on("exit", end);
process.on("SIGINT", () => process.exit(130));
main().then((c) => ((over = true), process.exit(c)), (e) => (console.error(e.stack || e), process.exit(2)));
