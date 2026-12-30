"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { loadMain } = require("../sdk/testing");
const { tempDir } = require("./fixtures/temp");
const { createLife } = require("../core/plugins/creator-hub/life");
const LT = require("../core/plugins/creator-hub/life-texts");
const T = require("../core/plugins/creator-hub/texts");
const P = require("../core/plugins/creator-hub/pics");

const DIR = path.join(__dirname, "..", "core", "plugins", "creator-hub");

/** an evening without waiting: time moves when it is told to */
function stage(o = {}) {
  let seed = o.seed || 7;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const s = { t: 1e6, lines: [], sys: [], grants: [], notices: [], viewers: o.viewers ?? 800, level: o.level || "normal", lang: o.lang || "de", folk: o.folk || {}, mem: o.mem || {} };
  const cast = o.cast || [{ name: "modi", role: "mod", badges: ["mod", "sub"] }, { name: "hypi", role: "hype", badges: ["vip", "sub"] }, { name: "besser", role: "backseat", badges: ["sub"] }, { name: "troll99", role: "troll", badges: [] }, { name: "leise", role: "lurker", badges: [] }];
  s.life = createLife({ now: () => s.t, rand, lang: () => s.lang, name: () => "ikwy", viewers: () => s.viewers, level: () => s.level, emotes: () => o.emotes !== false, cast: () => cast, used: new Set(), folk: s.folk, mem: s.mem, say: (l) => s.lines.push({ ...l, at: s.t }), sys: (text, kind) => s.sys.push({ text, kind, at: s.t }), grant: (g) => s.grants.push(g), notice: (n) => s.notices.push(n) });
  s.go = (ms, where) => {
    for (const end = s.t + ms; s.t < end; ) {
      s.t += 1000;
      s.life.pump();
      if (s.t % 3000 === 0) s.life.beat(where);
    }
  };
  return s;
}
const goal = (o) => ({ type: "goal", my: true, player: "Nova", left: 200, score: [1, 0], ...o });

test("stream life texts: both languages everywhere, no sharp s, every reaction has a mood, every talk two people at least", () => {
  for (const [id, x] of Object.entries(LT.REACT)) {
    assert.ok(x.de.length >= 4 && x.en.length >= 4, id);
    assert.ok(Object.values(LT.MOOD).some((m) => m.includes(id)), `${id} has a mood`);
  }
  assert.ok(LT.all().every((t) => !/ß/.test(t)));
  for (const x of LT.TALKS) {
    assert.equal(x.de.length, x.en.length);
    for (const l of [...x.de, ...x.en]) assert.match(l, /^[012]:\S/);
    assert.ok(new Set(x.de.map((l) => l[0])).size >= 2);
  }
  for (const m of Object.keys(LT.MOOD)) assert.ok(LT.EMOTES[m].length && LT.EMOJI[m].length);
  const have = new Set(Object.keys(JSON.parse(fs.readFileSync(path.join(DIR, "..", "..", "assets", "emotes", "7tv", "emotes.json"), "utf8")).emotes));
  for (const e of Object.values(LT.EMOTES).flat()) assert.ok(have.has(e), `${e} is an emote we have`);
});

test("the chat answers to what you do yourself: your goal, the assist, a save on the line, the demolition, in their time", () => {
  const s = stage({ viewers: 3000 });
  s.life.start({ opp: "Karmine" });
  s.life.event(goal({ you: true, player: "Me" }));
  assert.equal(s.lines.length, 0, "nobody types in no time");
  s.go(9000, "match");
  assert.ok(s.lines.some((l) => l.kind === "youScored"));
  assert.ok(new Set(s.lines.map((l) => l.at)).size > 1, "one after the other, not all at once");
  const kinds = () => new Set(s.lines.map((l) => l.kind));
  s.life.event(goal({ player: "Zen", assister: "Me", assisterYou: true, score: [2, 0] }));
  s.life.event({ type: "epic-save", my: true, you: true, player: "Me" });
  s.life.event({ type: "demo", my: true, you: true, player: "Me" });
  s.life.event({ type: "flip-reset" });
  s.life.event({ type: "post" });
  s.life.event(goal({ my: false, player: "Vatira", score: [2, 1] }));
  s.life.event(goal({ my: false, player: "", og: true, score: [2, 2] }));
  s.go(12000, "match");
  for (const k of ["yourAssist", "yourEpicSave", "yourDemo", "flipReset", "post", "foeScored", "ownGoal"]) assert.ok(kinds().has(k), k);
  assert.ok(s.lines.filter((l) => l.kind === "foeScored").every((l) => !/\{/.test(l.text)), "no open places");
  // nobody comes from the same goal twice, and a line is not said twice
  const said = s.lines.filter((l) => !["emote", "wave"].includes(l.kind) && !l.text.startsWith("*")).map((l) => T.lineKey(l.text));
  assert.equal(new Set(said).size, said.length);
});

test("the same move again and again is not news each time; a tiny stream stays quiet", () => {
  const s = stage({ viewers: 3000 });
  s.life.start({});
  for (let i = 0; i < 20; i++) (s.life.event({ type: "aerial" }), s.go(1000, "match"));
  assert.ok(s.lines.filter((l) => l.kind === "aerial").length <= 6);
  const small = stage({ viewers: 3, level: "off" });
  small.life.start({});
  for (let i = 0; i < 10; i++) (small.life.event(goal({ you: true, score: [i, 0] })), small.go(5000, "match"));
  assert.ok(small.lines.length <= 12, String(small.lines.length));
  assert.equal(small.sys.length, 0, "off: nothing happens by itself");
});

test("free play and the menu are part of the stream", () => {
  const s = stage({ viewers: 2000 });
  s.life.event({ type: "big-shot", kph: 131, practice: true });
  s.go(8000, "freeplay");
  assert.ok(s.lines.some((l) => l.kind === "warmup") && s.lines.some((l) => l.kind === "practiceGood"));
  const m = stage({ viewers: 2000 });
  m.go(200000, "menu");
  assert.ok(m.lines.some((l) => l.kind === "menuIdle"));
});

test("a wish for channel points: Rocket League decides it, done or not", () => {
  const s = stage({ viewers: 2000 });
  assert.equal(s.life.ask("goal"), false, "only in a match");
  s.life.start({});
  assert.equal(s.life.ask("goal"), true);
  assert.equal(s.notices.length, 1, "it shows in the match");
  assert.deepEqual([s.life.view().ask.n, s.life.view().ask.done], [1, 0]);
  assert.equal(s.life.ask("save"), false, "one at a time");
  s.life.event(goal({ my: true, player: "Zen" }));
  assert.ok(s.life.view().ask, "somebody else's goal is none");
  s.life.event(goal({ you: true, score: [2, 0] }));
  assert.equal(s.life.view().ask, null);
  assert.ok(s.sys.some((x) => /^Geschafft/.test(x.text)) && s.grants.some((g) => g.bits > 0));
  // the time runs out
  s.life.ask("demo");
  s.go(80000, "match");
  assert.ok(s.sys.some((x) => /^Nicht geschafft/.test(x.text)));
  // no goal against: told by the end, or by the goal
  s.life.ask("clean");
  s.life.end({ my: 3, their: 0 });
  assert.ok(s.sys.filter((x) => /^Geschafft/.test(x.text)).length === 2);
  s.life.start({});
  assert.equal(s.life.ask("clean"), true);
  s.life.event(goal({ my: false, player: "Zen", score: [0, 1] }));
  assert.equal(s.life.view().ask, null);
});

test("the regulars bet, are right or wrong, and the career keeps it; the next stream remembers", () => {
  let s = null;
  for (let seed = 1; seed < 40 && !(s && s.life.view().bet); seed++) ((s = stage({ viewers: 900, seed })), s.life.start({ opp: "KC", chance: 0.6 }));
  assert.ok(s.life.view().bet.yes > 0);
  s.life.end({ my: 1, their: 4 });
  s.go(8000, "menu");
  assert.ok(s.sys.concat(s.lines).some((x) => /Wette vorbei: Nein/.test(x.text)));
  const bets = Object.values(s.folk).reduce((n, p) => n + p.r + p.w, 0);
  assert.ok(bets >= 3);
  assert.deepEqual([s.mem.last.my, s.mem.last.their], [1, 4]);
  assert.ok(JSON.stringify(s.folk).length < 1500, "small in the save");
  // the same people another day
  const y = Object.fromEntries(Object.entries(s.folk).map(([k, v]) => [k, v.y]));
  for (const p of Object.values(s.folk)) p.s = 5;
  const next = stage({ viewers: 900, folk: s.folk, mem: s.mem, seed: 5 });
  next.go(6000, "menu");
  assert.ok(Object.values(next.folk).every((p) => p.s === 6), "counted once a stream");
  for (const [k, v] of Object.entries(y)) assert.equal(next.folk[k].y, v, "writes as before");
  let told = false;
  for (let i = 0; i < 6 && !told; i++) told = next.life.happen(false) === "memory" || next.lines.some((l) => /1:4/.test(l.text));
  next.go(300000, "menu");
  assert.ok(next.lines.some((l) => next.folk[l.name] && l.text.length));
});

test("an hour of stream: things happen, talks go to and fro, never a flood, nothing left open", () => {
  for (const lang of ["de", "en"]) {
    const s = stage({ viewers: 1500, lang, level: "wild", seed: 3 });
    for (let m = 0; m < 6; m++) {
      s.go(60000, "menu");
      s.life.start({ opp: "KC" });
      for (let i = 0; i < 5; i++) (s.life.event(goal({ you: i % 2 === 0, my: i !== 3, player: i === 3 ? "Zen" : "Nova", score: [i, 0] })), s.go(60000, "match"));
      s.life.end({ my: 4, their: 1 });
      s.life.moment("win", { score: "4:1" });
    }
    const kinds = new Set(s.sys.map((x) => x.kind));
    for (const k of ["sub", "bits", "poll"]) assert.ok(kinds.has(k), `${lang}: ${k}`);
    assert.ok(s.lines.some((l) => /^@/.test(l.text)), "they answer each other");
    for (const l of s.lines) assert.ok(!/[{}]|undefined|NaN/.test(l.text), l.text);
    for (const l of s.sys) assert.ok(!/[{}]|undefined|NaN/.test(l.text), l.text);
    // (an emote combo is fast on purpose)
    const per = new Map();
    for (const l of s.lines) if (l.kind !== "emote") per.set(Math.floor(l.at / 10000), (per.get(Math.floor(l.at / 10000)) || 0) + 1);
    assert.ok(Math.max(...per.values()) <= 26, `${lang}: ${Math.max(...per.values())} lines in ten seconds`);
    assert.ok(s.life.waiting() < 80);
  }
});

test("the hype train starts with enough going on, climbs, and arrives", () => {
  const s = stage({ viewers: 5000 });
  for (let i = 0; i < 4; i++) s.life.moment("comeback");
  assert.equal(s.life.view().train.level, 1);
  for (let i = 0; i < 12; i++) s.life.moment("comeback");
  assert.ok(s.life.view().train.level >= 3 && s.life.view().train.part <= 1);
  s.level = "off";
  s.go(130000, "match");
  assert.equal(s.life.view().train, null);
  assert.ok(s.sys.some((x) => /Hype Train ist angekommen/.test(x.text)));
});

test("the streamer writes, the chat answers what fits, without an AI", () => {
  const s = stage({ viewers: 2000 });
  const words = (id) => LT.SAID.find((x) => x.id === id).de.map((x) => x.toLowerCase().replace("{name}", "ikwy"));
  for (const [text, id] of [["Danke Chat!", "thanks"], ["hallo zusammen", "hello"], ["wird das was?", "question"], ["bin gleich wieder da", "break"], ["xyz", "any"]]) {
    s.lines.length = 0;
    assert.ok(s.life.answer(text) >= 1, text);
    s.go(12000, "match");
    assert.ok(s.lines.some((l) => words(id).some((w) => l.text.toLowerCase().includes(w.slice(0, 5)))), `${text}: ${s.lines.map((l) => l.text).join(" | ")}`);
  }
});

test("a troll in timeout writes nothing for a minute", () => {
  let s = null;
  for (let seed = 1; seed < 60; seed++) {
    s = stage({ viewers: 900, seed });
    for (let i = 0; i < 12 && !s.life.muted(); i++) s.life.happen(false);
    if (s.life.muted()) break;
  }
  assert.equal(s.life.muted(), "troll99");
  const from = s.t;
  s.go(50000, "match");
  assert.ok(!s.lines.some((l) => l.name === "troll99" && l.at > from + 15000));
  s.go(20000, "match");
  assert.equal(s.life.muted(), "");
});

test("pictures for Rocket League: names, lines, drawn once and only what is new", async () => {
  assert.equal(P.nameOf("🔥"), "e_1f525");
  assert.equal(P.nameOf("❤️"), P.nameOf("❤"));
  const have = new Set(["KEKW", "e_1f525"]);
  assert.equal(P.drawn("what KEKW a goal🔥🔥 😂 kekw", have), "what :KEKW: a goal :e_1f525: :e_1f525: kekw");
  assert.ok(P.emojisIn(LT.all()).length > 20);
  const root = tempDir("rlc-pics-");
  const src = path.join(root, "KEKW.svg");
  fs.writeFileSync(src, "<svg xmlns='http://www.w3.org/2000/svg'/>");
  let jobs = [];
  const { pathToFileURL } = require("url");
  const make = () => P.makePics({ folder: () => root, emotes: () => [{ n: "KEKW", u: pathToFileURL(src).href }, { n: "Gone", u: pathToFileURL(path.join(root, "no.svg")).href }], emojis: ["🔥", "🫠"], draw: async (j) => ((jobs = j), j.map((x) => (x.emoji === "🫠" ? null : "data:image/png;base64,AAAA"))), log: { info() {}, warn(...a) { throw new Error(a.join(" ")); } } });
  const p = make();
  assert.equal(p.ready(), false, "nobody waits for it");
  await p.settled();
  assert.equal(p.ready(), true);
  assert.equal(jobs.length, 3);
  assert.equal(p.line("KEKW 🔥 🫠 Gone"), ":KEKW: :e_1f525: Gone", "what could not be drawn is no picture");
  assert.ok(fs.existsSync(path.join(root, "chat", "KEKW.png")));
  jobs = [];
  const again = make();
  again.ready();
  await again.settled();
  assert.deepEqual(jobs.map((j) => j.emoji), ["🫠"], "the rest is there already");
});

test("main: moments of the match, actions in the hub and the streamer's words reach the chat; the stream's end closes it", async () => {
  const main = loadMain(DIR);
  const state = main.newCareer({ currentDate: "2026-03-10" });
  state.fixtures = [];
  state.players = state.players || [];
  const sent = [];
  main.services.set("bm-plugin", { state: () => ({ alive: true, streamPics: true }), send: (cmd, p) => (sent.push({ cmd, p }), true) });
  assert.equal((await main.invoke("tw.live", { title: "x" })).ok, true);
  const api = main.instance;
  api.channels(state).twitch.live.viewers = 4000;
  api.onScore({ start: true, my: 0, their: 0 });
  api.onMoment({ type: "goal", my: true, you: true, player: "Me", left: 100, score: [1, 0] });
  main.emit("action:done", { plugin: "drops", action: "open", payload: { id: 1 }, result: { ok: true, grade: "black-market", item: { name: "Interstellar" } } });
  assert.ok(api.lifeNow().waiting() > 0);
  const r = await main.invoke("tw.say", { text: "danke chat", since: 0 });
  assert.equal(r.ok, true, "without an AI too");
  assert.ok(r.live.chat.some((l) => l.kind === "streamer" && l.text === "danke chat"));
  assert.equal(r.live.quick.length, LT.QUICK.length);
  const poll = await main.invoke("tw.do", { what: "poll" });
  assert.ok(poll.ok && poll.live.poll.a.length >= 2);
  assert.equal((await main.invoke("tw.do", { what: "poll" })).ok, false, "one at a time");
  assert.ok((await main.invoke("tw.do", { what: "ask" })).ok);
  api.onScore({ my: 1, their: 0 });
  api.onScore({ my: 1, their: 0, ended: true });
  assert.deepEqual([api.channels(state).twitch.mem.last.my, api.channels(state).twitch.mem.last.their], [1, 0]);
  assert.ok(Object.keys(api.channels(state).twitch.folk).length >= 1);
  assert.ok(JSON.parse(JSON.stringify(api.channels(state).twitch.folk)), "goes into the save");
  assert.equal((await main.invoke("tw.end", {})).ok, true);
  assert.equal(api.lifeNow(), null);
  assert.equal((await main.invoke("tw.do", { what: "poll" })).ok, false);
  api.deactivate();
});

test("the core tells what the user did, once it worked", async () => {
  const { Kernel } = require("../core/kernel/kernel");
  const { Logger } = require("../core/kernel/logger");
  const dir = tempDir("rlc-did-");
  fs.mkdirSync(path.join(dir, "p", "one"), { recursive: true });
  fs.writeFileSync(path.join(dir, "p", "one", "plugin.json"), JSON.stringify({ id: "one", name: "one", version: "1.0.0", author: "t", core: ">=0.1.0", main: "main.js" }));
  fs.writeFileSync(path.join(dir, "p", "one", "main.js"), `module.exports = (ctx) => { ctx.actions.register("buy", (p) => ({ ok: p.ok })); ctx.actions.register("view", () => 1); };`);
  const kernel = new Kernel({ coreVersion: "0.3.0", gameVersion: "0.2.0", dataDir: path.join(dir, "data"), logger: new Logger({ console: false }), pluginDirs: [{ path: path.join(dir, "p"), source: "builtin" }] });
  kernel.start();
  const got = [];
  kernel.events.on("action:done", (e) => got.push([e.plugin, e.action, e.payload.ok]));
  await kernel.invoke("one", "buy", { ok: true });
  await kernel.invoke("one", "buy", { ok: false });
  await kernel.invoke("one", "view", {});
  assert.deepEqual(got, [["one", "buy", true]]);
  kernel.stop();
});
