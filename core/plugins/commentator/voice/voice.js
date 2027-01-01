"use strict";

/**
 * The casters' voices (main process): which matches have them, which line is said aloud, and the lines with names that are made
 * on this PC before a match (render.js, a process of its own that is gone before the kickoff matters).
 *
 *  - Without any download: the pack (lines.bin, about 200 lines without names), the score calls and the crowd.
 *  - With the voices (about 115 MB, once, only when the player asks for them; every file is checked against its sum): the names
 *    of both teams, and the story behind the match.
 *  - Sound comes from one window only: the first that asks for a line keeps the match (take).
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const W = require("./words");
const { CASTER } = require("../lines");

const HF = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/";
const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
const DICT = "https://raw.githubusercontent.com/hexgrad/misaki/fba1236595f2d2bf21d414ba6e57d25256afada3/misaki/data/";
/** name, where from, bytes, sha256 */
const FILES = [
  ["model_quantized.onnx", HF + "onnx/model_quantized.onnx", 92361116, "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478"],
  ["tokenizer.json", HF + "tokenizer.json", 3497, "77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34"],
  ["am_fenrir.bin", HF + "voices/am_fenrir.bin", 522240, "c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43"],
  ["am_puck.bin", HF + "voices/am_puck.bin", 522240, "fcf73c989033e9233e0b98713eca600c8c74dcc1614b37009d5450ff4a2274a0"],
  ["bm_george.bin", HF + "voices/bm_george.bin", 522240, "c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc"],
  ["bm_fable.bin", HF + "voices/bm_fable.bin", 522240, "f889083196807b4adb15e9204252165f503b8d33d3982e681c52443c49d798f1"],
  ["us_gold.json", DICT + "us_gold.json", 3000469, "dc414872a49a28ae6c141463d502fd945f3b2fde040484fdc47d00cc4612686f"],
  ["us_silver.json", DICT + "us_silver.json", 3099517, "de8f67be911bb6c659187b4a65fd966b6a30e56350e0f790d763210b053ac475"],
  ["ort.node.min.mjs", ORT + "ort.node.min.mjs", 29181, "9bdb8aaab1d0deabe6f38572ad4d6f8b793bad8a5e184f8aa4fcc0d8cace7810"],
  ["ort-wasm-simd-threaded.mjs", ORT + "ort-wasm-simd-threaded.mjs", 24738, "30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3"],
  ["ort-wasm-simd-threaded.wasm", ORT + "ort-wasm-simd-threaded.wasm", 14848852, "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d"],
];
const TOTAL = FILES.reduce((n, f) => n + Number(f[2]), 0);
/** made lines kept on the disk (bytes), oldest out first */
const KEEP = 60 * 1024 * 1024;
/** a line is made in this time or it stays out (seconds for all of a match) */
const SECONDS = 45;

const keyOf = (/** @type {string} */ who, /** @type {number} */ heat, /** @type {string} */ text) => crypto.createHash("sha1").update(`1|${who}|${heat}|${text}`).digest("hex").slice(0, 20);
const fill = (/** @type {string} */ s, /** @type {any} */ v) => s.replace(/\{(\w+)\}/g, (_m, k) => String(v[k]));

/** the RLCS of the career, its own events; a cup of a plugin only when it is a LAN; "every": ranked as well. @param {any} f @param {any} ev @param {string} mode @param {boolean} lan */
function wanted(f, ev, mode, lan) {
  if (mode === "off" || !f || f.kickoff || f.rlcTrial) return false;
  if (mode === "every") return true;
  if (f.rlcRanked || f.rlcSixMans || f.rlcShow) return false;
  if (mode === "all") return true;
  if (lan) return true;
  if (f.rlcRoadCup) return f.rlcRoadCup.official === true;
  if (f.rlcEvent && f.rlcEvent.owner === "tournaments") return false;
  return !!ev || f.eventId != null || f.stage === "league";
}

/**
 * What is made before a match, the most heard first.
 * @param {{ players: { name: string, me?: boolean, say?: string }[], teams: string[], stories: { kind: string, vars: any }[], base: any, level: number }} o
 * @returns {{ key: string, who: "pbp"|"color", kind: string, subject: string, text: string, heat: number }[]}
 */
function plan(o) {
  const out = /** @type {any[]} */ ([]);
  const add = (/** @type {"pbp"|"color"} */ who, /** @type {string} */ kind, /** @type {string} */ subject, /** @type {string} */ text) => {
    const heat = W.heat(kind, o.level);
    const t = W.aloud(text);
    out.push({ key: keyOf(who, heat, t), who, kind, subject, text: t, heat });
  };
  const mine = o.players.find((p) => p.me);
  for (const s of (o.stories || []).slice(0, 2)) {
    const set = /** @type {any} */ (CASTER)[s.kind];
    const v = { ...o.base, ...s.vars, ...(mine && mine.say ? { user: mine.say } : null) };
    const line = set && set.en.find((/** @type {string} */ x) => (x.match(/\{(\w+)\}/g) || []).every((k) => v[k.slice(1, -1)]));
    if (line) add("color", s.kind, "", fill(line, v));
  }
  if (o.base.nick) add("color", "nickGoal", o.base.user, `And that's why they say ${o.base.nick}!`);
  const people = [...o.players].sort((a, b) => Number(!!b.me) - Number(!!a.me));
  W.NAMED.p.forEach(([kind, text], i) => {
    for (const p of people) add("pbp", kind, p.name, text.replace(/\{p\}/g, p.say || p.name));
    if (i < W.NAMED.t.length) for (const x of o.teams) add("pbp", W.NAMED.t[i][0], x, W.NAMED.t[i][1].replace(/\{t\}/g, x));
  });
  return out;
}

/** the kinds a line may be replaced by, when its own has nothing left to say */
const NEXT = { nickGoal: ["afterGoal"], assist: ["afterGoal"], consolation: ["goal"], comebackWin: ["fullTime"], shutout: ["fullTime"], title: ["fullTime"], kickoffBig: ["kickoff"], seriesPoint: ["playoff"] };
/**
 * The voice's version of a line: with the name when it was made, else one without from the pack; null: silence.
 * @param {{ kind: string, vars: any }} line @param {{ made: any[], pack: any[], used: Set<string>, rand: () => number, level: number }} x
 */
function choose(line, x) {
  const v = line.vars || {};
  const who = [v.scorer, v.player, v.user, v.team].filter(Boolean);
  const free = (/** @type {any[]} */ l) => l.filter((c) => !x.used.has(c.key));
  const take = (/** @type {any[]} */ l) => (l.length ? l[Math.floor(x.rand() * l.length) % l.length] : null);
  for (const kind of [line.kind, .../** @type {any} */ (NEXT)[line.kind] || []]) {
    // (a scorer's name beats the club's)
    for (const n of who) {
      const c = take(free(x.made.filter((m) => m.kind === kind && m.subject === n)));
      // now and then without the name all the same, or it is the same sentence every time
      if (c && (x.rand() < 0.8 || !x.pack.some((p) => p.kind === kind))) return x.used.add(c.key), c;
    }
    const story = take(free(x.made.filter((m) => m.kind === kind && !m.subject)));
    if (story) return x.used.add(story.key), story;
    const l = x.pack.filter((p) => p.kind === kind);
    const c = take(free(l)) || (["goal", "save", "epicSave", "kickoff"].includes(kind) ? take(l) : null);
    if (c) return x.used.add(c.key), c;
  }
  return null;
}

/** @param {any} ctx @param {{ dir: string, run?: Function, get?: Function }} o dir: where the voices and the made lines lie */
function create(ctx, o) {
  const HERE = __dirname;
  const voices = path.join(o.dir, "voices"), made = path.join(o.dir, "made");
  /** @type {{ lines: any[], crowd: any } | null} */ let pack = null;
  let bytes = /** @type {Buffer | null} */ (null);
  const read = () => {
    if (!pack) {
      try {
        pack = JSON.parse(fs.readFileSync(path.join(HERE, "lines.json"), "utf8"));
      } catch (e) {
        ctx.log.warn("caster voices: the pack is not there:", e);
        pack = { lines: [], crowd: {} };
      }
    }
    return /** @type {{ lines: any[], crowd: any }} */ (pack);
  };
  const size = (/** @type {any[]} */ f) => {
    try {
      return fs.statSync(path.join(voices, f[0])).size === f[2];
    } catch (e) {
      return false;
    }
  };
  let there = /** @type {boolean | null} */ (null);
  const installed = () => (there === null ? (there = FILES.every(size)) : there);
  /** @type {null | { done: number, error: string }} */ let load = null;
  const status = () => ({ installed: installed(), loading: !!load && !load.error, part: load ? load.done / TOTAL : 0, error: load ? load.error : "", mb: Math.round(TOTAL / 1e6) });

  /** gets the voices: every file into a .part, its sum checked, then in place; one that is there already stays */
  async function install() {
    if ((load && !load.error) || installed()) return;
    const mine = (load = { done: 0, error: "" });
    const get = o.get || fetch;
    try {
      fs.mkdirSync(voices, { recursive: true });
      for (const f of FILES) {
        const [name, url, , sum] = /** @type {[string, string, number, string]} */ (f);
        const before = mine.done;
        if (!size(f)) {
          const r = await get(url, { headers: { "user-agent": "BoostHub" } });
          if (!r.ok || !r.body) throw new Error(`${name}: ${r.status}`);
          const part = path.join(voices, name + ".part");
          const hash = crypto.createHash("sha256");
          const out = await fs.promises.open(part, "w");
          try {
            for await (const c of r.body) {
              const b = Buffer.from(c);
              hash.update(b);
              await out.write(b);
              mine.done += b.length;
              if (mine.done > TOTAL * 1.05) throw new Error(`${name}: bigger than it should be`);
            }
          } finally {
            await out.close();
          }
          if (hash.digest("hex") !== sum) {
            fs.rmSync(part, { force: true });
            throw new Error(`${name}: not the file it should be`);
          }
          fs.renameSync(part, path.join(voices, name));
        }
        mine.done = before + Number(f[2]);
      }
      there = null;
      load = null;
      ctx.log.info("caster voices: installed");
    } catch (e) {
      mine.error = String((e && /** @type {any} */ (e).message) || e);
      ctx.log.warn("caster voices: not loaded:", e);
    }
  }
  function remove() {
    if (load && !load.error) return false;
    // (only our own files, by name)
    for (const f of FILES) for (const x of ["", ".part"]) fs.rmSync(path.join(voices, f[0] + x), { force: true });
    there = null;
    load = null;
    return true;
  }

  /** @type {any} */ let job = null;
  /** what is asked for and not there yet is made now, one process at a time @param {any[]} list */
  function make(list) {
    if (!installed() || !list.length) return false;
    const seen = new Set();
    const jobs = list.filter((x) => !seen.has(x.key) && seen.add(x.key) && !fs.existsSync(path.join(made, x.key + ".wav"))).map((x) => ({ key: x.key, text: x.text, heat: x.heat, mix: /** @type {any} */ (W.CASTERS)[x.who].mix }));
    if (!jobs.length) return false;
    stop();
    tidy();
    fs.mkdirSync(o.dir, { recursive: true });
    const file = path.join(o.dir, "job.json");
    const cores = require("os").cpus().length;
    fs.writeFileSync(file, JSON.stringify({ voices, out: made, threads: cores >= 12 ? 4 : cores >= 8 ? 3 : cores >= 6 ? 2 : 1, seconds: SECONDS, jobs }));
    const run = o.run || require("child_process").spawn;
    const p = run(process.execPath, [path.join(HERE, "render.js"), file], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    job = p;
    let err = "";
    if (p.stdout) p.stdout.resume();
    if (p.stderr) p.stderr.on("data", (/** @type {any} */ b) => (err = (err + b).slice(-800)));
    p.on("error", (/** @type {any} */ e) => ctx.log.warn("caster voices:", e));
    p.on("exit", (/** @type {any} */ code) => {
      if (job === p) job = null;
      if (code) ctx.log.warn(`caster voices: the lines were not all made (${code}): ${err}`);
    });
    return true;
  }
  function stop() {
    if (job) job.kill();
    job = null;
  }
  function tidy() {
    try {
      const all = fs.readdirSync(made).filter((f) => /^[0-9a-f]{20}\.wav$/.test(f)).map((f) => ({ f: path.join(made, f), s: fs.statSync(path.join(made, f)) })).sort((a, b) => b.s.mtimeMs - a.s.mtimeMs);
      let n = 0;
      for (const x of all) if ((n += x.s.size) > KEEP) fs.rmSync(x.f, { force: true });
    } catch (e) {
      /* nothing was made yet */
    }
  }
  /** those of a plan that are ready @param {any[]} list */
  const ready = (list) => list.filter((x) => fs.existsSync(path.join(made, x.key + ".wav")));
  /** a line's sound for the window: { type, data } @param {string} key */
  function sound(key) {
    if (/^[0-9a-f]{20}$/.test(key)) {
      const f = path.join(made, key + ".wav");
      return fs.existsSync(f) ? { type: "audio/wav", data: fs.readFileSync(f).toString("base64") } : null;
    }
    const p = read();
    const at = p.lines.find((x) => x.key === key) || p.crowd[key];
    if (!at) return null;
    if (!bytes) bytes = fs.readFileSync(path.join(HERE, "lines.bin"));
    return { type: "audio/ogg", data: bytes.subarray(at.at, at.at + at.n).toString("base64") };
  }
  return { status, install, remove, make, stop, ready, sound, pack: () => read().lines, scoreKey: (/** @type {number} */ a, /** @type {number} */ b) => `s${a}-${b}`, free: () => ((bytes = null), undefined) };
}
module.exports = { FILES, TOTAL, wanted, plan, choose, create, keyOf };
