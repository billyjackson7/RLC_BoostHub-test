"use strict";

/** The player's own song after a goal (issue 198): the cut, the bank for Rocket League, what our plugin is told. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const R = require("../core/plugins/goal-music/rules");
const BANK = require("../core/plugins/car-presets/anthem-bank");
const { COMMANDS } = require("../core/plugins/car-presets/bm-link");
const { loadMain, loadWindow, text } = require("../sdk/testing");
const { validateManifest } = require("../core/kernel/manifest");
const { tempDir } = require("./fixtures/temp");

const DIR = path.join(__dirname, "..", "core", "plugins", "goal-music");
const KEY = "abcdef0123456789abcd";
/** a tone: quiet, from `loud` seconds on loud */
const tone = (secs, loud = 0) => Float32Array.from({ length: secs * R.RATE }, (_, i) => Math.sin(i / 12) * (i >= loud * R.RATE ? 0.5 : 0.02));

test("goal music manifest: valid, can be switched off, no sharp s", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  const { manifest, errors } = validateManifest(raw);
  assert.deepEqual(errors, []);
  assert.equal(manifest.settings.find((s) => s.key === "on").type, "boolean");
  assert.ok(!JSON.stringify(raw).includes("ß") && !fs.readFileSync(path.join(DIR, "ui.js"), "utf8").includes("ß"));
  assert.ok(COMMANDS.includes("goal-music"));
});

test("goal music: the part is cut, faded, as loud as every other song, and silence stays silence", () => {
  const x = R.cut([tone(30)], { start: 10, length: 5, volume: 100 });
  assert.equal(x.length, 5 * R.RATE * 2);
  assert.equal(x[0], 0);
  assert.equal(x[2000], x[2001], "one channel is on both sides");
  const middle = (/** @type {Int16Array} */ y) => Math.sqrt(y.slice(R.RATE, 5 * R.RATE).reduce((a, v) => a + v * v, 0) / (4 * R.RATE)) / 32768;
  assert.ok(Math.abs(middle(x) - 0.2) < 0.01, String(middle(x)));
  assert.ok(Math.abs(x[x.length - 2]) < 20, "it ends softly");
  assert.ok(Math.abs(middle(R.cut([tone(30)], { start: 0, length: 5, volume: 50 })) - 0.1) < 0.01, "half as loud");
  assert.ok(R.cut([new Float32Array(R.RATE * 4)], { start: 0, length: 4, volume: 100 }).every((v) => v === 0));
  // a start too far back, a song shorter than the part
  assert.equal(R.cut([tone(8)], { start: 7, length: 5, volume: 100 }).length, 1 * R.RATE * 2);
  assert.equal(R.cut([tone(4)], { start: 0, length: 15, volume: 100 }).length, 4 * R.RATE * 2);
});

test("goal music: the loudest part is chosen to begin with", () => {
  assert.equal(R.best([tone(40, 20)], 10), 20);
  assert.equal(R.best([tone(5)], 10), 0);
  assert.equal(R.clock(65), "1:05");
});

test("goal music: the bank is whole, and its names are the ones our plugin asks for (selftest testAnthem)", () => {
  const pcm = R.cut([tone(6)], { start: 0, length: 5, volume: 100 });
  const b = BANK.build(Buffer.from(pcm.buffer), { rate: R.RATE, channels: 2, key: KEY });
  assert.equal(b.bankId, 2922346044);
  assert.equal(b.events.goal, "Play_BoostHub_Anthem_abcdef0123456789abcd_Goal");
  let at = 0;
  const parts = [];
  while (at < b.bank.length) {
    parts.push(b.bank.toString("latin1", at, at + 4));
    at += 8 + b.bank.readUInt32LE(at + 4);
  }
  assert.equal(at, b.bank.length);
  assert.deepEqual(parts, ["BKHD", "DIDX", "DATA", "HIRC"]);
});

function start() {
  const dir = tempDir("rlc-goalmusic-");
  const file = path.join(dir, "my_song.mp3");
  fs.writeFileSync(file, "x");
  const main = loadMain(DIR, { language: "en" });
  main.ctx.t = (x) => x.en;
  main.ctx.filesDir = path.join(dir, "songs");
  const sent = [];
  const bm = { on: true, send: (cmd, p) => bm.on && (sent.push([cmd, p]), true) };
  main.services.set("bm-plugin", bm);
  main.services.set("menu-music", { files: () => [{ id: "a", title: "my song", file }] });
  return { main, sent, bm, dir, file };
}

test("goal music: nothing chosen, nothing said; a song goes to our plugin once, with whose goals play it", async () => {
  const { main, sent, bm, file } = start();
  main.emit("game:match-starting", {});
  assert.deepEqual(sent, [], "whoever never uses it: our plugin does not even hear of it");
  assert.ok((await main.invoke("choose", { id: "a" })).ok);
  let v = await main.invoke("view");
  assert.deepEqual([v.song.title, v.song.length, v.song.ready], ["my song", 15, false]);
  assert.equal(Object.values((await main.invoke("read")).bytes)[0], 120, "the file as it is");
  const pcm = R.cut([tone(6)], { start: 0, length: 5, volume: 100 });
  const save = (o) => main.invoke("save", { start: 2, length: 5, volume: 80, pcm: new Uint8Array(pcm.buffer), ...o });
  assert.ok((await save()).ok);
  assert.equal(sent.length, 1);
  const [cmd, p] = sent[0];
  assert.equal(cmd, "goal-music");
  assert.match(p.song.key, /^[0-9a-f]{20}$/);
  assert.equal(p.who, "mine");
  assert.equal(fs.readFileSync(p.song.file).toString("latin1", 0, 4), "BKHD");
  v = await main.invoke("view");
  assert.deepEqual([v.song.start, v.song.length, v.song.volume, v.song.ready], [2, 5, 80, true]);
  main.emit("game:match-starting", {});
  assert.equal(sent.length, 1, "said already");
  // another part: the old bank goes
  const other = R.cut([tone(6)], { start: 0, length: 4, volume: 100 });
  assert.ok((await save({ length: 4, pcm: new Uint8Array(other.buffer) })).ok);
  assert.ok(!fs.existsSync(p.song.file));
  assert.equal(sent.length, 2);
  // our plugin was not there: the next match tells it
  bm.on = false;
  assert.ok((await main.invoke("clear")).ok);
  bm.on = true;
  main.emit("game:match-starting", {});
  assert.deepEqual(sent.at(-1), ["goal-music", { song: null, who: "mine" }]);
  assert.ok(fs.existsSync(file), "the player's file is not touched");
});

test("goal music: songs for goals have a folder of their own; one among the menu's songs is left out there, unless wanted", async () => {
  const root = tempDir("rlc-goalfolder-");
  const menu = loadMain(path.join(DIR, "..", "menu-music"), { language: "en" });
  menu.ctx.filesDir = path.join(root, "data", "rlc-core", "plugins", "menu-music");
  const titles = async () => (await menu.invoke("list")).tracks.map((x) => x.title);
  assert.deepEqual(await titles(), []);
  for (const f of ["one.mp3", "two.mp3", "goal songs/horn.mp3"]) fs.writeFileSync(path.join(root, "music", f), "x");
  const main = loadMain(DIR, { language: "en" });
  main.ctx.t = (x) => x.en;
  main.ctx.filesDir = path.join(root, "data", "rlc-core", "plugins", "goal-music");
  main.services.set("menu-music", menu.services.get("menu-music"));
  menu.services.set("goal-music", main.services.get("goal-music"));
  let v = await main.invoke("view");
  assert.deepEqual(v.songs.map((x) => [x.title, !!x.own]), [["horn", true], ["one", false], ["two", false]]);
  assert.deepEqual(await titles(), ["one", "two"]);
  await main.invoke("choose", { id: v.songs[0].id });
  assert.equal((await main.invoke("view")).song.among, false);
  assert.deepEqual(await titles(), ["one", "two"], "nothing is missing in the menu");
  await main.invoke("choose", { id: "two.mp3" });
  v = await main.invoke("view");
  assert.deepEqual([v.song.among, v.inMenu, await titles()], [true, false, ["one"]]);
  await main.invoke("set", { inMenu: true });
  assert.deepEqual(await titles(), ["one", "two"]);
  await main.invoke("set", { inMenu: false });
  await main.invoke("clear");
  assert.deepEqual(await titles(), ["one", "two"]);
  assert.ok(["one.mp3", "two.mp3", "goal songs/horn.mp3"].every((f) => fs.existsSync(path.join(root, "music", f))), "no file is moved or deleted");
});

test("goal music: broken things are said and change nothing", async () => {
  const { main, sent, file } = start();
  assert.equal((await main.invoke("read")).ok, false);
  assert.equal((await main.invoke("choose", { id: "gone" })).ok, false);
  await main.invoke("choose", { id: "a" });
  assert.equal((await main.invoke("save", { pcm: new Uint8Array(10) })).ok, false);
  fs.rmSync(file);
  assert.equal((await main.invoke("read")).ok, false);
  assert.equal((await main.invoke("view")).song.there, false);
  assert.deepEqual(sent, []);
});

test("goal music page: without a song it offers to choose one, with one its part can be set", async () => {
  for (const song of [null, { title: "my song", start: 65, length: 12, volume: 80, there: true, ready: true }]) {
    const win = loadWindow(DIR, { language: "en", invoke: (a) => (a === "view" ? { ok: true, on: true, who: "mine", song, songs: [], kinds: ["MP3"] } : { ok: false, error: "x" }) });
    try {
      const el = win.render("goal-music.main");
      await new Promise((r) => setTimeout(r, 30));
      const said = text(el);
      for (const x of song ? ["my song", "1:05", "12 seconds", "80 %", "Listen", "Remove"] : ["No song chosen yet", "Choose"]) assert.ok(said.includes(x), `${x} in: ${said}`);
      assert.ok(!/undefined|NaN|\{\w+\}/.test(said), said);
    } finally {
      win.restore();
    }
  }
});
