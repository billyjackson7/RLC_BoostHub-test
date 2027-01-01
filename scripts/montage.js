#!/usr/bin/env node
// @ts-check
"use strict";

/**
 * The montage editor from a command line, for scripts and AI agents. Rocket League has to run with BakkesMod and the
 * montage plugin. Every command prints one JSON object: { ok, ... } or { ok: false, error }.
 *
 *   node scripts/montage.js status                       how things stand (open, replay, goals, film)
 *   node scripts/montage.js clip [seconds]               keeps the running match or free play as a replay
 *   node scripts/montage.js find <replay>                its best moments: aerials, flip resets, double taps, hard shots
 *   node scripts/montage.js beats <music>                the seconds where the music hits
 *   node scripts/montage.js edit <spec.json>             makes a project out of a few words (docs/MONTAGE-AGENT.md)
 *   node scripts/montage.js film <project.json>          opens the project and films it, waits, prints the mp4
 *   node scripts/montage.js picture <project.json> <second> <file.png>   one picture of the film, to look at
 *   node scripts/montage.js make <replay> [--music file] [--shots 4] [--name x] [--wide]   all of it in one go
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const M = require("../core/plugins/montage/moments");
const E = require("../core/plugins/montage/edit");

const DATA = process.env.MONTAGE_DATA || path.join(process.env.APPDATA || "", "bakkesmod", "bakkesmod", "data", "boosthubmontage");
const HOME = process.env.MONTAGE_HOME || path.join(os.homedir(), "Documents", "BoostHub Montage");
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const read = (/** @type {string} */ f) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8"));
  } catch (e) {
    return null;
  }
};
const slashes = (/** @type {string} */ f) => path.resolve(f).replace(/\\/g, "/");

/** orders for the editor: a file it looks at several times a second, whole or not at all @param {string[]} lines */
async function order(...lines) {
  if (!fs.existsSync(DATA)) throw new Error("the montage plugin is not installed: " + DATA);
  const to = path.join(DATA, "do.txt");
  for (let i = 0; fs.existsSync(to); i++) {
    if (i > 40) throw new Error("Rocket League does not answer: is it open, with BakkesMod and the montage plugin?");
    await sleep(100);
  }
  fs.writeFileSync(to + ".tmp", lines.join("\n") + "\n");
  fs.renameSync(to + ".tmp", to);
  for (let i = 0; fs.existsSync(to); i++) {
    if (i > 40) {
      fs.rmSync(to, { force: true });
      throw new Error("Rocket League does not answer: is it open, with BakkesMod and the montage plugin?");
    }
    await sleep(100);
  }
}
/** @param {string} what @param {number} seconds @param {() => any} look */
async function until(what, seconds, look) {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    const x = look();
    if (x) return x;
    if (Date.now() > end) throw new Error("took too long: " + what);
    await sleep(400);
  }
}
const newer = (/** @type {string} */ f, /** @type {number} */ than) => {
  try {
    return fs.statSync(path.join(DATA, f)).mtimeMs >= than;
  } catch (e) {
    return false;
  }
};

async function find(/** @type {string} */ replay) {
  if (!fs.existsSync(replay)) throw new Error("no such replay: " + replay);
  const keep = path.join(HOME, "Moments", path.basename(replay) + ".csv");
  if (!fs.existsSync(keep)) {
    const began = Date.now() - 1000;
    fs.rmSync(path.join(DATA, "scan.csv"), { force: true });
    await order("montage_open", `montage_scan "${slashes(replay)}" 3`);
    await until("looking through the replay", 900, () => newer("scan.csv", began));
    fs.mkdirSync(path.dirname(keep), { recursive: true });
    fs.copyFileSync(path.join(DATA, "scan.csv"), keep);
  }
  const s = read("state.json");
  const rows = M.parse(fs.readFileSync(keep, "utf8"));
  const goals = s && s.replay && slashes(s.replay).toLowerCase() === slashes(replay).toLowerCase() ? s.goals : [];
  return { replay: slashes(replay), seconds: rows.length ? rows[rows.length - 1].t : 0, moments: M.find(rows, goals) };
}
async function beats(/** @type {string} */ music) {
  if (!fs.existsSync(music)) throw new Error("no such file: " + music);
  const began = Date.now() - 500;
  await order(`montage_beats "${slashes(music)}"`);
  const b = await until("listening to the music", 120, () => (newer("beats.json", began) ? read("beats.json") : null));
  if (b.why) throw new Error(b.why);
  return b;
}
function save(/** @type {any} */ project) {
  const f = path.join(HOME, "Projects", String(project.name).replace(/[\\/:*?"<>|]/g, "-") + ".json");
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(project, null, 1));
  return f;
}
async function edit(/** @type {any} */ spec) {
  if (spec.music && !spec.beats) spec.beats = (await beats(spec.music)).beats;
  if (spec.music) spec.music = slashes(spec.music);
  for (const s of spec.shots || []) s.replay = slashes(s.replay);
  const p = E.build(spec);
  if (!p.scenes.length) throw new Error("no scenes: every shot needs replay, from and to");
  return { project: save(p), scenes: p.scenes.length, seconds: Math.round(E.lengthOf(p) * 10) / 10 };
}
async function film(/** @type {string} */ project) {
  await order("montage_open", `montage_project "${slashes(project)}"`);
  await until("opening the project", 90, () => ((s) => s && s.ready && s.scenes > 0)(read("state.json")));
  await sleep(1500);
  await order("montage_film");
  await until("the film begins", 60, () => (read("state.json") || { film: {} }).film.making);
  const s = await until("filming", 1800, () => ((x) => x && !x.film.making && x)(read("state.json")));
  if (s.bad) throw new Error(s.said);
  return { film: s.film.file };
}
async function picture(/** @type {string} */ project, /** @type {number} */ second, /** @type {string} */ file) {
  const s = read("state.json");
  const name = JSON.parse(fs.readFileSync(project, "utf8")).name;
  if (!s || s.project !== name || !s.open) await order("montage_open", `montage_project "${slashes(project)}"`), await sleep(1200);
  await order(`montage_at ${second}`);
  await sleep(700);
  await until("going there", 90, () => ((x) => x && x.ready && Math.abs(x.at - second) < 0.2)(read("state.json")));
  await sleep(400);
  fs.rmSync(file, { force: true });
  await order(`montage_shot "${slashes(file)}"`);
  await until("the picture", 10, () => fs.existsSync(file) && fs.statSync(file).size > 1000);
  return { picture: slashes(file) };
}
const STYLES = ["red", "dive", "room", "space", "worm", "sunset", "inferno", "rain"];
async function make(/** @type {string} */ replay, /** @type {any} */ o) {
  const f = await find(replay);
  const best = f.moments.slice(0, Number(o.shots) || 4).sort((a, b) => a.second - b.second);
  if (!best.length) throw new Error("no goal found in this replay");
  const words = (/** @type {any} */ m) => (m.kinds.includes("double tap") ? "DOUBLE TAP" : m.kinds.includes("flip reset") ? "RESET" : m.kinds.includes("air dribble") ? "AIR DRIBBLE" : m.kinds.includes("aerial") ? "AERIAL" : "BANG");
  const spec = { name: o.name || path.basename(replay, ".replay"), tall: !o.wide, music: o.music, shots: best.map((m, i) => ({ replay, from: m.from, to: m.to, key: m.key, player: m.player, word: words(m), style: STYLES[i % STYLES.length] })) };
  const p = await edit(spec);
  return { ...p, moments: best, ...(await film(p.project)) };
}

async function main(/** @type {string[]} */ argv) {
  const plain = [];
  const o = /** @type {any} */ ({});
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) o[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
    else plain.push(argv[i]);
  }
  const [what, a, b, c] = plain;
  switch (what) {
    case "status": {
      const s = read("state.json");
      if (!s) throw new Error("nothing known yet: is Rocket League open, with the montage plugin?");
      return s;
    }
    case "clip": {
      const dir = path.join(HOME, "Clips");
      const had = new Set(fs.existsSync(dir) ? fs.readdirSync(dir) : []);
      await order(`montage_clip ${Number(a) || 20}`);
      const name = await until("keeping the clip", 15, () => (fs.existsSync(dir) ? fs.readdirSync(dir) : []).find((x) => /\.replay\.json$/.test(x) && !had.has(x)));
      return { replay: slashes(path.join(dir, name.replace(/\.json$/, ""))) };
    }
    case "find": return find(a);
    case "beats": return beats(a);
    case "edit": return edit(JSON.parse(fs.readFileSync(a, "utf8")));
    case "film": return film(a);
    case "picture": return picture(a, Number(b) || 0, c);
    case "make": return make(a, o);
    default: throw new Error("commands: status, clip, find, beats, edit, film, picture, make (see the top of scripts/montage.js)");
  }
}

if (require.main === module)
  main(process.argv.slice(2)).then(
    (r) => console.log(JSON.stringify({ ok: true, ...r }, null, 1)),
    (e) => (console.log(JSON.stringify({ ok: false, error: e.message })), (process.exitCode = 1))
  );
module.exports = { main };
