// @ts-check
"use strict";

/**
 * A well-rehearsed 3v3 team as one mind (issue 131, an idea of Mr Figg's): ChadGPT 3v3 by Cosmic Skye, one neural
 * network that drives all three cars. The owner of BoostHub asked its author and may build it in.
 *
 * Nothing of it ships with BoostHub (272 MB, and AGPL-3.0 beside our own licence): the player fetches it from the
 * author's own release, this file knows the address and the checksum, and takes it off the PC again on wish. It runs as
 * a program of its own on RLBot v5, behind the hub's relay (the delay that sets its strength) and ours (names, chat,
 * kickoff, stand-ins).
 *
 *   BOT                       what it is, where it is from
 *   install(o), remove(dir)   the download, checked, unpacked, tried once; and gone again
 *   rehearsed(state, ids)     have these three played together for long? (the career's own results)
 *   strengthFor(theta, ms)    the delay it plays a team of this strength with on a PC this fast, or null (not its team)
 *   tomlFor(o)                one car's bot.toml: the three share the agent, one has the command, so it starts once
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const BOT = {
  id: "chadgpt",
  name: "ChadGPT 3v3",
  by: "Cosmic Skye",
  license: "AGPL-3.0",
  link: "https://github.com/thecosmicskye/ChadGPT",
  /** the author's release of 2026-09-29; the file behind this address may only ever be this one */
  url: "https://github.com/thecosmicskye/ChadGPT/releases/download/release/ChadGPT-windows.zip",
  bytes: 285398724,
  sha256: "d57e86400d892b4dd72f8c4f2e9095a4685800aba1c625387dda26a0d1e77d20",
  /** on the disk, unpacked */
  unpacked: 631317572,
  /** in the archive */
  exe: ["ChadGPT", "ChadGPT", "ChadGPT.exe"],
  root: "ChadGPT",
  /** what it remembers of its matches (recurrent memory); without the file it starts from the author's warm one */
  memory: ["ChadGPT", "ChadGPT", "_internal", "memory", "recurrent.npy"],
};
const DONE = "boosthub-source.json"; // written last: with it the bot is there

/**
 * How strong it is, on the hub's scale (theta, the log goal rate of data/bot-ladders.json: stock Nexto 1.70). It learned
 * to play with answers that take no time and is very touchy about it, so that depends on the PC first: by what one of
 * its decisions takes in a match, in ms. Then, what it loses by the ticks it sees the ball and the other side late.
 * Measured against Nexto in 3v3, in the bot lab (scripts/bot-lab/hive.py) and with the real programs, some 30 to 80
 * minutes each and so within about 0.3 to 0.5; the numbers are in docs/research/chadgpt-3v3.md.
 * @type {[number, number][]}
 */
const BY_MS = [
  [8, 2.1],
  [15, 1.6],
  [20, 1.1],
  [25, 0.5],
  [33, -1.6],
];
/** @type {[number, number][]}  [ticks, theta lost] */
const BY_DELAY = [
  [0, 0],
  [10, 0.45],
  [20, 0.7],
  [30, 1.8],
];
/** a team weaker than this (about Champion I on the presets' scale) is none for it */
const FLOOR = 0.7;
/** a team may be this much stronger than the bot at its best and still get it (theta: about half a rank) */
const ABOVE = 0.15;
/** Majors and World Championships the same three must have played together */
const EVENTS = 2;
const BIG = new Set(["major", "worlds"]);

/** its threads sleep between two decisions instead of spinning (Intel's OpenMP) */
const ENV = { KMP_BLOCKTIME: "0", OMP_WAIT_POLICY: "PASSIVE" };
/** the most a decision may take, in its own test: with the game beside it, it gets no faster */
const TOO_SLOW_MS = 20;
/** in a match: past this it is no top team any more, a little later it falls apart */
const LATE_MS = 23;
/** what a decision took in the first matches */
const MATCH_MS = 15;
/** answers a second (one car's) below which it missed decisions */
const ANSWERS_MIN = 40;

const num = (v) => typeof v === "number" && Number.isFinite(v);
const list = (v) => (Array.isArray(v) ? v : []);

// ------------------------------------------------------------------ played together

/** who of a side played, from the box scores of a series: every line of every game */
function sideOf(fx, home) {
  const ids = new Set();
  for (const g of list(fx.games)) for (const l of list(g && g[home ? "homeLines" : "awayLines"])) if (l && l.id != null) ids.add(l.id);
  return ids;
}

/** a finished season's trios (it never changes) @type {WeakMap<object, Map<string, Set<any>>>} */
const memo = new WeakMap();
/** the season being played, as of its last result @type {WeakMap<object, { at: string, trios: Map<string, Set<any>> }>} */
const season = new WeakMap();
/** the trios that played the big events of a season: key -> the events */
function triosOf(from) {
  const big = new Set(list(from.events).filter((e) => e && BIG.has(e.kind) && !e.mode).map((e) => e.id));
  /** @type {Map<string, Set<any>>} */
  const out = new Map();
  if (big.size)
    for (const fx of list(from.fixtures)) {
      if (!fx || !fx.played || !big.has(fx.eventId)) continue;
      for (const home of [true, false]) {
        const ids = sideOf(fx, home);
        if (ids.size !== 3) continue; // a substitution in the series: not these three
        const key = keyOf([...ids]);
        if (!out.has(key)) out.set(key, new Set());
        /** @type {Set<any>} */ (out.get(key)).add(fx.eventId);
      }
    }
  return out;
}
const keyOf = (ids) => ids.map(String).sort().join("|");

/**
 * How many Majors and World Championships these three have played together, whatever the club. One new player makes a
 * new trio, and that starts at nothing; a trio that comes back together knows each other still.
 */
function bigEvents(state, ids) {
  if (!state || !Array.isArray(ids) || ids.length !== 3) return 0;
  const key = keyOf(ids);
  let n = 0;
  for (const h of list(state.seasonHistory)) {
    if (!h || h.season == null || h.season === state.season) continue;
    let trios = memo.get(h);
    if (!trios) memo.set(h, (trios = triosOf(h)));
    n += (trios.get(key) || new Set()).size;
  }
  // the season being played is asked for once a club and again at every refresh of the window: worked out once a result
  const at = [state.season, state.currentDate, list(state.fixtures).reduce((k, f) => k + (f && f.played ? 1 : 0), 0)].join("|");
  let now = season.get(state);
  if (!now || now.at !== at) season.set(state, (now = { at, trios: triosOf(state) }));
  return n + (now.trios.get(key) || new Set()).size;
}
const rehearsed = (state, ids) => bigEvents(state, ids) >= EVENTS;

// ------------------------------------------------------------------ strength

/** y at x on a line of points [[x, y], ...], x rising; level past the ends */
function along(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    if (x <= x1) return y0 + ((x - x0) * (y1 - y0)) / (x1 - x0);
  }
  return points[points.length - 1][1];
}
/**
 * What a decision will take in a match, before there was one, from its own test: with Rocket League beside it the slowest
 * tenth took 14 to 16 ms, whether the test before had said 6, 9 or 16 (28 December 2026). The match's own number
 * replaces it.
 */
const expected = (ms) => (num(ms) && ms > 0 ? Math.min(TOO_SLOW_MS, Math.max(MATCH_MS, ms)) : TOO_SLOW_MS);
/** the strongest it plays where a decision takes `ms` in a match */
const nativeAt = (ms) => along(BY_MS, num(ms) && ms > 0 ? ms : TOO_SLOW_MS);

/** the delay for a team of strength `theta`; null: not a team for it, the usual bots play it closer to what it is */
function strengthFor(theta, ms) {
  const native = nativeAt(ms);
  if (!num(theta) || theta < FLOOR || theta > native + ABOVE || native < FLOOR) return null;
  const lose = Math.max(0, native - theta);
  return { delay: Math.round(along(BY_DELAY.map(([d, l]) => [l, d]), lose)), theta: Math.min(theta, native) };
}

// ------------------------------------------------------------------ the download

/** the file at `url` into `file`, hashed on its way; rejects unless size and checksum are the ones we know */
function download(url, file, o) {
  const get = o.get || require("https").get;
  return new Promise((resolve, reject) => {
    const go = (/** @type {string} */ u, /** @type {number} */ hops) => {
      if (!/^https:\/\//.test(u)) return reject(new Error("only https"));
      const req = get(u, { headers: { "User-Agent": "RLC-BoostHub", Accept: "application/octet-stream" }, timeout: 30000 }, (/** @type {any} */ res) => {
        const code = res.statusCode || 0;
        if (code >= 300 && code < 400 && res.headers.location) {
          res.resume();
          return hops > 5 ? reject(new Error("too many redirects")) : go(new URL(res.headers.location, u).toString(), hops + 1);
        }
        if (code !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${code}`));
        }
        const hash = crypto.createHash("sha256");
        const out = fs.createWriteStream(file);
        let n = 0;
        const fail = (/** @type {any} */ e) => {
          res.destroy();
          out.destroy();
          reject(e instanceof Error ? e : new Error(String(e)));
        };
        res.on("data", (/** @type {Buffer} */ c) => {
          n += c.length;
          if (n > o.bytes) return fail(new Error("the file is not the one we know (too large)"));
          hash.update(c);
          if (o.onProgress) o.onProgress(n);
          if (!out.write(c)) {
            res.pause();
            out.once("drain", () => res.resume());
          }
        });
        res.on("error", fail);
        res.on("aborted", () => fail(new Error("connection lost")));
        out.on("error", fail);
        res.on("end", () =>
          out.end(() => {
            if (n !== o.bytes) return reject(new Error(`the file is not the one we know (${n} bytes instead of ${o.bytes})`));
            const sum = hash.digest("hex");
            if (sum !== o.sha256) return reject(new Error("the file is not the one we know (checksum)"));
            resolve(n);
          })
        );
      });
      req.on("timeout", () => req.destroy(new Error("no answer (timeout)")));
      req.on("error", (/** @type {any} */ e) => reject(new Error(`no connection: ${(e && e.message) || e}`)));
    };
    go(url, 0);
  });
}

/** a program's output once it has ended; rejects on an error, a bad exit or after `ms` */
function run(exe, args, o = {}) {
  const spawn = o.spawn || require("child_process").spawn;
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { windowsHide: true, cwd: o.cwd, env: { ...process.env, ...o.env }, stdio: ["ignore", "pipe", "pipe"] });
    let text = "";
    const take = (/** @type {any} */ d) => (text = (text + String(d)).slice(-4000));
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("no answer"));
    }, o.ms || 60000);
    child.on("error", (/** @type {any} */ e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("exit", (/** @type {any} */ code) => {
      clearTimeout(timer);
      if (code === 0) resolve(text);
      else reject(new Error(`ended with ${code}: ${text.split(/\r?\n/).filter(Boolean).slice(-2).join(" | ")}`));
    });
  });
}

/** Python's zipfile keeps every name inside the folder (no "..", no drive letters) */
const UNZIP = "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);z.extractall(sys.argv[2])";

const exeOf = (dir) => path.join(dir, ...BOT.exe);
/** is it here: unpacked as a whole and tried */
function ready(dir) {
  try {
    return !!dir && fs.existsSync(path.join(dir, DONE)) && fs.existsSync(exeOf(dir));
  } catch (e) {
    return false;
  }
}
/** what installing it found out: { ms: one decision of the team on this PC, threads } */
function noted(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, DONE), "utf8"));
  } catch (e) {
    return null;
  }
}

/** the bot's own offline test (no game needed): the milliseconds of one decision of the team */
async function check(dir, threads, o = {}) {
  const text = await run(exeOf(dir), ["--check", "--device", "cpu", "--threads", String(threads)], { ms: 120000, env: ENV, ...o });
  // "timed {'bf16': 14.04, 'fp32': 16.98}": medians of a few; the bot takes the faster one
  const timed = /timed \{([^}]*)\}/.exec(text);
  const all = timed ? [...timed[1].matchAll(/:\s*([\d.]+)/g)].map((m) => Number(m[1])).filter((v) => v > 0) : [];
  const one = Number((/one team decision ([\d.]+) ms/.exec(text) || [])[1]);
  const ms = all.length ? Math.min(...all) : one;
  if (!(ms > 0) || !/\bOK\b/.test(text)) throw new Error("its own test failed");
  return ms;
}

/**
 * What it needs on this PC: one thread or two, whichever answers sooner. Two cost 0.6 of a core for the whole team
 * instead of 0.5, and how soon it answers is how well it plays (BY_MS).
 */
async function measure(dir, o = {}) {
  const one = await check(dir, 1, o);
  const two = await check(dir, 2, o);
  return two < one ? { ms: two, threads: 2 } : { ms: one, threads: 1 };
}

/**
 * Fetches and unpacks it into `dir`, all or nothing. stage(name, share) tells how far it is: "files" (0..1), "unpack",
 * "test".
 * @param {{ dir: string, python: string, stage?: (s: string, share?: number) => void, get?: any, spawn?: any }} o
 */
async function install(o) {
  const say = o.stage || (() => {});
  const zip = `${o.dir}.zip.part`;
  const tmp = `${o.dir}.part`;
  const clean = () => {
    for (const f of [zip, tmp]) fs.rmSync(f, { recursive: true, force: true });
  };
  clean();
  try {
    fs.mkdirSync(path.dirname(o.dir), { recursive: true });
    say("files", 0);
    await download(BOT.url, zip, { bytes: BOT.bytes, sha256: BOT.sha256, get: o.get, onProgress: (/** @type {number} */ n) => say("files", n / BOT.bytes) });
    say("unpack");
    await run(o.python, ["-I", "-c", UNZIP, zip, tmp], { ms: 10 * 60000, spawn: o.spawn });
    if (!fs.existsSync(exeOf(tmp))) throw new Error("the archive holds something else than expected");
    say("test");
    const m = await measure(tmp, { spawn: o.spawn });
    fs.rmSync(zip, { force: true });
    fs.writeFileSync(path.join(tmp, DONE), JSON.stringify({ name: BOT.name, by: BOT.by, license: BOT.license, from: BOT.url, sha256: BOT.sha256, ...m, at: new Date().toISOString() }, null, 1));
    fs.rmSync(o.dir, { recursive: true, force: true });
    fs.renameSync(tmp, o.dir);
    return m;
  } catch (e) {
    clean();
    throw e;
  }
}

/** its test again on this PC; what it takes now is written down */
async function recheck(dir, o = {}) {
  const m = await measure(dir, o);
  fs.writeFileSync(path.join(dir, DONE), JSON.stringify({ ...noted(dir), ...m, at: new Date().toISOString() }, null, 1));
  return m;
}

function remove(dir) {
  for (const f of [dir, `${dir}.part`, `${dir}.zip.part`]) fs.rmSync(f, { recursive: true, force: true });
}

/** it starts every match from the author's warm memory: what it kept of a delayed match would make it another bot */
function forget(dir) {
  try {
    fs.rmSync(path.join(dir, ...BOT.memory), { force: true });
  } catch (e) {
    /* still held by the last match: it goes on from there */
  }
}

/**
 * What a match's report (relay/bots_relay.py) says about it: a word for the log when it is not to play again, or null.
 * Slow is only what it did itself: windows in which the game ran at its speed and it still answered too seldom.
 */
function judge(r) {
  if (!r || typeof r !== "object") return null;
  if (r.failed) return `it ${r.failed}`;
  const good = list(r.rates).filter((x) => Array.isArray(x) && x[0] >= 100 && x[1] >= 100);
  const slow = good.filter((x) => x[2] < ANSWERS_MIN).length;
  return good.length && (slow * 2 > good.length || r.ms > LATE_MS) ? "too slow on this PC" : null;
}

// ------------------------------------------------------------------ the match

const q = (s) => JSON.stringify(String(s));

/**
 * One car's bot.toml. The agent is the same for the three, so RLBotServer gives all of them to the one program that comes
 * with that id. Only one of them may have the command (`command` "" for the others: "must be started manually"): it
 * groups the cars of a hivemind by name too, and three players have three names, so it started the program three times.
 */
function tomlFor(o) {
  return [
    "#:schema https://rlbot.org/schemas/agent.json",
    `# GENERATED by BoostHub (bot-tuning, ${BOT.name}): rewritten every match.`,
    "[settings]",
    `name = ${q(o.name)}`,
    o.loadout ? `loadout_file = ${q(String(o.loadout).replace(/\\/g, "/"))}` : null,
    `root_dir = ${q(String(o.root).replace(/\\/g, "/"))}`,
    `run_command = ${q(o.command)}`,
    `agent_id = ${q(o.agentId)}`,
    "hivemind = true",
    "",
    "[details]",
    `description = ${q(`${BOT.name} by ${BOT.by} (${BOT.license}): one mind for the three of them.`)}`,
    `source_link = ${q(BOT.link)}`,
    `language = "Python (PyTorch)"`,
    "",
  ]
    .filter((l) => l !== null)
    .join("\n");
}

/** the hub's relay spec that starts it `delay` ticks late (rlbot/calibrate/relay.py; it knows bots with several cars) */
const relaySpec = (dir, delay, threads) => ({
  name: BOT.name,
  cmd: `ChadGPT\\ChadGPT.exe --device cpu --threads ${Number(threads) || 1}`,
  cwd: path.join(dir, BOT.root),
  delay: Math.max(0, Math.min(60, Math.round(Number(delay) || 0))),
});

module.exports = { BOT, BY_MS, BY_DELAY, ABOVE, EVENTS, FLOOR, nativeAt, expected, bigEvents, rehearsed, strengthFor, download, install, remove, ready, noted, check, recheck, judge, forget, ENV, TOO_SLOW_MS, LATE_MS, ANSWERS_MIN, exeOf, tomlFor, relaySpec, run };
