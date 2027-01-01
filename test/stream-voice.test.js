"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("events");
const fs = require("fs");
const path = require("path");
const { loadMain } = require("../sdk/testing");
const { tempDir } = require("./fixtures/temp");
const W = require("../core/plugins/creator-hub/voice/words");
const { createTalk, draw, mend, topicsIn, question, catchword, short } = require("../core/plugins/creator-hub/voice/talk");
const { createEar } = require("../core/plugins/creator-hub/voice/ear");
const T = require("../core/plugins/creator-hub/texts");

const GERMAN = /[äöüÄÖÜß]|\b(nicht|und|ist|das|ich|wir|ein|eine|mit|auch|dein|schon|kein|jetzt)\b/i;

/** a night of talking without a microphone: time moves when it is told to */
function room(o = {}) {
  let seed = o.seed || 5;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const cast = [{ name: "modi99", role: "mod", badges: ["mod"] }, { name: "turbogoblin", role: "hype", badges: [] }, { name: "stichler", role: "troll", badges: [] }];
  const s = { t: 1e6, out: [], felt: [], used: new Set(), polls: 0 };
  const chat = o.chat || "de";
  let n = 0;
  s.talk = createTalk({
    now: () => s.t,
    rand,
    spoken: () => o.spoken || chat,
    chat: () => chat,
    name: () => "ikwy",
    viewers: () => o.viewers ?? 400,
    level: () => o.level || "high",
    life: { put: (who, line, kind, wait) => s.out.push({ who: who.name, line, at: s.t + wait }), anyone: (not) => (rand() < 0.4 ? cast.find((c) => !not.includes(c.name)) : null) || { name: "fan" + ++n, badges: [] }, regulars: () => cast, crowd: (k) => Math.max(0, Math.round((o.crowd ?? 2) * k)), feel: (name, by) => s.felt.push([name, by]) },
    players: () => o.players || [],
    vars: () => ({ mate: "Nova", foe: "Vex", opp: "Karmine", score: "1:2" }),
    pick: (pack, vars) => (chat === "fr" ? draw(pack.fr, vars, rand, s.used) : T.pick({ it: pack }, "it", chat, rand, { vars, used: s.used })),
    poll: () => (s.polls++, o.polls !== false),
    bet: () => true,
  });
  s.say = (text, more = {}) => ((s.t += more.after ?? 20000), (s.out.length = 0), s.talk.hear({ text, conf: 0.8, by: "key", ...more }));
  s.lines = () => s.out.map((x) => x.line);
  return s;
}

test("voice words: both languages, a lot of them, no sharp s, no German in the English lines, the places are ones that exist", () => {
  const l = W.lines();
  assert.ok(W.TOPICS.length >= 95 && l.de.length >= 1300 && l.en.length >= 1300 && l.fr.length >= 1300);
  for (const L of ["de", "en", "fr"]) assert.ok(W.TOPICS.reduce((a, x) => a + x.words[L].length, 0) > 4000, L);
  const known = new Set(["name", "mate", "foe", "opp", "score", "word", "n", "a", "b", "who"]);
  for (const L of ["de", "en", "fr"]) for (const x of l[L]) {
    assert.ok(x.length <= 110 && !/ß/.test(x), x);
    for (const m of x.matchAll(/\{(\w+)\}/g)) assert.ok(known.has(m[1]), x);
  }
  for (const x of l.en) assert.ok(!GERMAN.test(x), x);
  const LT = require("../core/plugins/creator-hub/life-texts");
  const ids = new Set();
  for (const x of W.TOPICS) {
    assert.ok(!ids.has(x.id), x.id);
    ids.add(x.id);
    assert.ok(x.de.length >= 6 && x.en.length >= 6 && x.fr.length >= 6 && x.words.de.length && x.words.en.length && x.words.fr.length, x.id);
    assert.ok(LT.EMOTES[x.mood] && LT.EMOJI[x.mood], `${x.id} has a mood that exists`);
    // (somebody can always answer: also when the word cannot be repeated and no match runs)
    for (const L of ["de", "en", "fr"]) assert.ok(x[L].some((y) => !/\{(?!name)/.test(y)), x.id);
  }
});
test("voice words: a word belongs to one topic only", () => {
  for (const L of ["de", "en", "fr"]) {
    const seen = new Map();
    for (const x of W.TOPICS) for (const w of x.words[L]) (assert.ok(!seen.has(w), `${L} ${w}: ${seen.get(w)} and ${x.id}`), seen.set(w, x.id));
  }
});

test("words are picked out of a sentence, the longest wins, what the recognition mishears is put right", () => {
  const first = (s, L = "de") => (topicsIn(mend(s, L), L)[0] || { topic: { id: "" } }).topic.id;
  assert.equal(first("nicht schlecht"), "nice");
  assert.equal(first("ich bin so schlecht heute"), "imbad");
  assert.equal(first("danke für den Sabbat"), "thanksub");
  assert.equal(first("ich habe keinen Brust"), "noboost");
  assert.equal(first("Jiji"), "gg");
  assert.equal(first("ließ kurz"), "letsgo");
  assert.equal(first("Leute ich brauche eine Pause"), "brb");
  assert.equal(first("so what a safe that was", "en"), "whatasave");
  assert.equal(first("der Vorhang ist grau"), "");
  assert.equal(topicsIn("ja ich hab hunger", "de")[0].topic.id, "hungry", "a yes beside it is nothing");
  assert.equal(short("mein kleiner bruder"), "bruder");
  assert.equal(short("ich brauche eine pause"), "", "a sentence is not repeated");
  assert.equal(catchword("gestern war ich im kino und der film war langweilig"), "langweilig");
});
test("the kind of a question comes from its words", () => {
  assert.deepEqual(question("soll ich octane oder fennec", "de"), { id: "choice", a: "octane", b: "fennec" });
  assert.equal(question("soll ich noch eins spielen", "de").id, "yesno");
  assert.equal(question("wer geht zum ball", "de").id, "who");
  assert.equal(question("warum ist der himmel blau", "de").id, "open");
  assert.equal(question("should i play one more", "en").id, "yesno");
  assert.equal(question("what a save", "en"), null);
  assert.equal(question("was für ein tor", "de"), null);
  assert.equal(question("ich hab hunger", "de"), null);
});

test("the chat answers with the topic's words, a few people, a moment later; the same thing again right away gets none", () => {
  const s = room();
  assert.equal(s.say("ich hab hunger"), "hungry");
  assert.ok(s.out.length >= 2 && s.out.every((x) => x.at > s.t + 500));
  assert.equal(new Set(s.out.map((x) => x.who)).size, s.out.length);
  assert.equal(s.say("ich hab hunger", { after: 4000 }), "", "just said");
  assert.equal(s.say("ich hab hunger", { after: 20000 }), "hungry");
  assert.equal(s.say("danke chat"), "thanks");
  assert.ok(s.felt.some(([, by]) => by > 0), "the regulars like that");
});
test("every topic really answers, in both languages, with nothing left to fill in", () => {
  for (const L of ["de", "en", "fr"]) for (const x of W.TOPICS) {
    const s = room({ chat: L, crowd: 6 });
    let got = "";
    for (let i = 0; i < 12 && got !== x.id; i++) got = s.say(x.words[L].slice().sort((a, b) => b.length - a.length)[0].replace("*", ""), { after: 60000 });
    assert.ok(got === x.id || got === "question", `${L} ${x.id}: ${got}`);
    assert.ok(s.out.length && s.lines().every((l) => l && !/[{}]/.test(l)), x.id);
  }
});
test("French: words, questions, the apostrophe stays, the chat writes French", () => {
  const first = (s) => (topicsIn(mend(s, "fr"), "fr")[0] || { topic: { id: "" } }).topic.id;
  assert.equal(first("j'ai trop faim les gars"), "hungry");
  assert.equal(first("putain de merde"), "swear");
  assert.equal(first("j'ai plus de boost"), "noboost");
  assert.equal(first("quel but"), "whatagoal");
  assert.equal(first("allez une dernière"), "lastgame");
  assert.equal(topicsIn(mend("demain y a l'école", "fr"), "fr")[0].word, "l'école");
  assert.equal(short("l'école"), "école");
  assert.equal(question("est ce que je relance", "fr").id, "yesno");
  assert.deepEqual(question("octane ou fennec", "fr"), { id: "choice", a: "octane", b: "fennec" });
  assert.equal(question("quel but", "fr"), null);
  const s = room({ chat: "fr" });
  assert.equal(s.say("j'ai faim"), "hungry");
  const all = new Set(W.TOPICS.find((x) => x.id === "hungry").fr);
  assert.ok(s.lines().every((l) => all.has(l) || /Nova/.test(l)), s.lines().join(" | "));
});
test("English is taught with its apostrophes, a word everybody says all the time gets few answers", () => {
  const g = W.grammar("en");
  assert.ok(g.includes("i'm so bad") && g.includes("let's go") && g.includes("we're back") && !g.includes("im so bad"));
  let n = 0;
  for (let i = 0; i < 60; i++) if (room({ seed: i + 1 }).say("gut")) n++;
  assert.ok(n > 3 && n < 45, String(n));
});
test("noise is not an answer: unsure and short is left alone, also when nobody spoke", () => {
  const s = room();
  assert.equal(s.say("ja", { conf: 0.05, by: "free" }), "");
  assert.equal(s.say("", { conf: 0.9 }), "");
  assert.equal(s.out.length, 0);
});
test("said again and again it is counted", () => {
  let counted = false;
  for (let seed = 1; seed < 9 && !counted; seed++) {
    const s = room({ seed });
    for (let i = 0; i < 5; i++) {
      s.say("digga");
      counted = counted || s.lines().some((l) => /digga/i.test(l) && /[345]/.test(l));
    }
  }
  assert.ok(counted);
});
test("what he announces is remembered: the goal comes, or it does not; the last game was not the last", () => {
  const has = (pack, line) => pack.de.some((x) => line.toLowerCase().includes(x.replace(/\{\w+\}.*/, "").toLowerCase().slice(0, 12)));
  const s = room();
  s.talk.start();
  s.say("den mach ich jetzt");
  s.out.length = 0;
  s.t += 12000;
  s.talk.event({ type: "goal", my: true, you: true });
  assert.ok(s.lines().some((l) => has(W.PROMISE.score.kept, l)), s.lines().join(" | "));
  s.say("das verlieren wir");
  s.out.length = 0;
  s.talk.end(true);
  assert.ok(s.lines().some((l) => has(W.PROMISE.doubt.kept, l)), s.lines().join(" | "));
  s.say("letztes spiel");
  s.out.length = 0;
  s.t += 90000;
  s.talk.start();
  assert.ok(s.lines().some((l) => has(W.PROMISE.last.broken, l)), s.lines().join(" | "));
  // too long ago is forgotten
  const u = room();
  u.talk.start();
  u.say("den mach ich jetzt");
  u.out.length = 0;
  u.t += 61000;
  u.talk.event({ type: "goal", my: true, you: true });
  assert.equal(u.out.length, 0);
});
test("the chat asks him something and the one who asked reacts to the answer; not in a match, not when he never speaks", () => {
  const silent = room();
  for (let i = 0; i < 400; i++) ((silent.t += 3000), silent.talk.beat());
  assert.equal(silent.out.length, 0);
  const s = room();
  s.say("hallo chat");
  s.out.length = 0;
  let who = null;
  for (let i = 0; i < 60 && !who; i++) ((s.t += 3000), s.talk.beat(), (who = s.talk.waits()));
  assert.ok(who && s.lines()[0].startsWith("@ikwy"), s.lines().join());
  assert.equal(s.say("ja klar", { after: 5000 }), "answer");
  assert.equal(s.out[0].who, who.who);
  assert.equal(s.talk.waits(), null);
});
test("a name out of the chat is heard, a player of the match too; a poll starts when he says so", () => {
  const s = room({ players: ["Vatira"] });
  assert.equal(s.say("schöne grüsse an turbogoblin"), "name");
  assert.equal(s.out[0].who, "turbogoblin");
  assert.equal(s.say("vatira steht wieder da"), "player");
  assert.equal(s.say("macht eine umfrage"), "poll");
  assert.equal(s.polls, 1);
  assert.notEqual(room({ polls: false }).say("macht eine umfrage"), "poll", "before Affiliate there is none");
});
test("somebody in a bad way is met with kindness, whatever else is going on", () => {
  const s = room();
  for (const x of ["ich hab hunger", "ich will sterben"]) s.say(x, { after: 6000 });
  assert.ok(s.out.length && s.lines().every((l) => !/skill|ff|😂/.test(l)));
});
test("he speaks German, the chat writes English: the topics are the same, his words are not repeated", () => {
  const s = room({ chat: "en", spoken: "de" });
  for (let i = 0; i < 4; i++) {
    assert.equal(s.say("meine katze sitzt da"), "pet");
    assert.ok(s.lines().every((l) => !/katze/i.test(l) && !GERMAN.test(l)), s.lines().join(" | "));
  }
});

test("the helper: starts once with its words, says what it heard, ends with the stream; a missing language is no loop", () => {
  const dir = tempDir("voice-");
  /** @type {any[]} */ const made = [];
  const spawn = (cmd, args) => {
    const c = Object.assign(new EventEmitter(), { stdout: Object.assign(new EventEmitter(), { setEncoding() {} }), stderr: Object.assign(new EventEmitter(), { setEncoding() {} }), killed: false, kill() { this.killed = true; }, args, cmd });
    made.push(c);
    return c;
  };
  const got = [];
  const ear = createEar({ dir, spawn, heard: (h) => got.push(h), log: { info() {}, warn() {} } });
  ear.names(["turbo_goblin", "x", "123"]);
  ear.start("de", ["was für ein tor"]);
  ear.start("de", ["was für ein tor"]);
  assert.equal(made.length, 1);
  assert.equal(fs.readFileSync(path.join(dir, "words.txt"), "utf8"), "was für ein tor");
  assert.equal(fs.readFileSync(path.join(dir, "names.txt"), "utf8"), "turbo goblin");
  made[0].stdout.emit("data", '{"t":"ready","lang":"de-DE"}\r\n{"t":"heard","text":"was f');
  made[0].stdout.emit("data", 'ür ein tor","conf":0.9,"by":"key","level":40,"alt":"x"}\r\nnoise\r\n');
  assert.deepEqual(got, [{ text: "was für ein tor", alt: ["x"], conf: 0.9, by: "key", level: 40 }]);
  assert.equal(ear.view().state, "on");
  assert.equal(ear.view().heard, "was für ein tor");
  ear.stop();
  assert.ok(made[0].killed);
  assert.deepEqual([ear.view().state, ear.view().heard], ["off", ""]);
  ear.start("en", ["hi"]);
  made[1].stdout.emit("data", '{"t":"none","have":"de-DE"}\n');
  made[1].emit("exit", 3);
  assert.equal(ear.view().state, "none");
  assert.equal(made.length, 2);
  ear.stop();
});
test("under the tests no microphone is ever opened", () => {
  const ear = createEar({ dir: tempDir("voice-"), heard() {} });
  ear.start("de", ["hallo"]);
  assert.equal(ear.view().state, "test");
  ear.stop();
});
test("the microphone is off by default, and what it hears is never written to the log or the save", () => {
  const dir = path.join(__dirname, "..", "core", "plugins", "creator-hub");
  const s = JSON.parse(fs.readFileSync(path.join(dir, "plugin.json"), "utf8")).settings.find((x) => x.key === "voiceChat");
  assert.equal(s.default, false);
  const src = fs.readFileSync(path.join(dir, "voice", "ear.js"), "utf8") + fs.readFileSync(path.join(dir, "voice", "listen.ps1"), "utf8");
  assert.ok(!/log\.\w+\([^)]*\b(text|heard|last)\b/.test(src));
  assert.ok(!/SetOutputToWave|\.WriteToWave|Net\.|Http|Invoke-Web/i.test(src));
});

test("on the stream: the switch, what is typed gets the new answers, and it ends with the stream", async () => {
  const main = loadMain(path.join(__dirname, "..", "core", "plugins", "creator-hub"));
  const state = main.newCareer({ currentDate: "2026-03-10" });
  state.fixtures = [];
  state.players = state.players || [];
  main.settings.set("voiceChat", false, state);
  assert.equal((await main.invoke("tw.live", { title: "x" })).ok, true);
  const api = main.instance;
  api.beat();
  assert.equal(api.ear.view().state, "off");
  const on = await main.invoke("tw.voice", { on: true });
  assert.ok(on.ok && on.live.voice.on);
  assert.equal(api.ear.view().state, "test", "asked for, but no microphone under the tests");
  assert.equal((await main.invoke("tw.say", { text: "I am so hungry" })).ok, true);
  assert.ok(api.lifeNow().waiting() > 0);
  assert.equal((await main.invoke("tw.end", {})).ok, true);
  api.beat();
  assert.equal(api.ear.view().state, "off");
  api.deactivate();
});
