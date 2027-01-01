"use strict";

/** The casters' voices (core/plugins/commentator/voice): the pack, reading names, which matches, what is said, the download. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const { tempDir } = require("./fixtures/temp");
const path = require("path");
const crypto = require("crypto");
const DIR = path.join(__dirname, "..", "core", "plugins", "commentator", "voice");
const V = require(path.join(DIR, "voice"));
const W = require(path.join(DIR, "words"));
const { speaker, number } = require(path.join(DIR, "g2p"));
const D = require(path.join(DIR, "dsp"));
const { CASTER } = require("../core/plugins/commentator/lines");
const pack = JSON.parse(fs.readFileSync(path.join(DIR, "lines.json"), "utf8"));

test("the pack fits its words: every line without a name is in it, every sound is a whole file", () => {
  const bin = fs.readFileSync(path.join(DIR, "lines.bin"));
  for (const x of [...pack.lines, ...Object.values(pack.crowd)]) assert.equal(bin.subarray(x.at, x.at + 4).toString(), "OggS", x.key);
  const have = new Set(pack.lines.map((x) => `${x.kind}|${x.text}`));
  for (const kind of new Set([...Object.keys(CASTER), ...Object.keys(W.SPOKEN)])) {
    assert.ok(CASTER[kind], kind);
    if (/^recap/.test(kind)) continue;
    for (const t of [...CASTER[kind].en.filter((x) => !x.includes("{")), ...(W.SPOKEN[kind] || [])]) assert.ok(have.has(`${kind}|${W.aloud(t)}`), `${kind}: "${t}" is not in the pack (node scripts/build-caster-voices.js)`);
  }
  for (const kind of ["goal", "opener", "equalizer", "goAhead", "lateEqualizer", "otWinner", "epicSave", "save"]) assert.ok(pack.lines.filter((x) => x.kind === kind).length >= 3, kind);
  assert.ok(!pack.lines.some((x) => /\b(he|she|him|his|her)\b/i.test(x.text)), "nobody knows who plays");
});

test("reading: numbers, scores, clans' spellings, names nobody has written down", () => {
  const say = speaker([{ goal: "ɡˈOl", for: "fɔɹ", first: "fˈɜɹst", killer: "kˈɪləɹ", two: "tˈu", one: "wˈʌn", all: "ˈɔl", monkey: "mˈʌŋki", moon: "mˈun", save: { DEFAULT: "sˈAv" } }]);
  assert.equal(say("Goal, 2:1!"), "ɡˈOl, tˈu wˈʌn!");
  assert.equal(say("Goals"), "ɡˈOlz");
  assert.equal(say("saved"), "sˈAvd");
  assert.equal(say("FirstKiller"), "fˈɜɹstkˈɪləɹ");
  assert.equal(say("M0nkey M00n"), "mˈʌŋki mˈun");
  assert.match(say("BDS"), /^bˈi/);
  for (const n of ["Xzibrt", "Ðó", "", "...", "a/b", "R3tals", "zzz", "<b>"]) assert.equal(typeof say(n), "string", n);
  assert.equal(number(2027), "twenty twenty seven");
  assert.equal(number(115), "one hundred and fifteen");
});

test("a voice that loses it is higher and moves more, the same length, never too loud", () => {
  const x = Float32Array.from({ length: 24000 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 120 * i) / 24000) + 0.15 * Math.sin((2 * Math.PI * 240 * i) / 24000));
  const mid = (y) => ((p) => 24000 / p[p.length >> 1])([...D.track(y)].filter(Boolean).sort((a, b) => a - b));
  assert.ok(Math.abs(mid(x) - 120) < 4);
  const up = D.lift(x, { pitch: 1.4 });
  assert.equal(up.length, x.length);
  assert.ok(Math.abs(mid(up) - 168) < 12, String(mid(up)));
  for (const h of [0, 1, 2, 3]) assert.ok(D.air(x, h).every((v) => Number.isFinite(v) && Math.abs(v) <= 0.91));
  assert.equal(D.air(new Float32Array(3000), 3).some(Number.isNaN), false, "silence");
});

test("which matches: the RLCS and LANs, never ranked, Kick Off or a trial; all of the career when asked for", () => {
  const major = { kind: "major" };
  assert.ok(V.wanted({ eventId: 1 }, major, "rlcs", true));
  assert.ok(V.wanted({ eventId: 1 }, { kind: "open" }, "rlcs", false));
  assert.ok(!V.wanted({ rlcEvent: { owner: "tournaments" } }, null, "rlcs", false));
  assert.ok(V.wanted({ rlcEvent: { owner: "tournaments" } }, null, "all", false));
  for (const f of [{ rlcRanked: {} }, { rlcSixMans: {} }, { rlcShow: {} }, { kickoff: true }, { rlcTrial: {} }]) for (const m of ["rlcs", "all"]) assert.ok(!V.wanted(f, major, m, true));
  for (const f of [{ rlcRanked: {} }, { rlcSixMans: {} }, { rlcShow: {} }, { eventId: 1 }]) assert.ok(V.wanted(f, null, "every", false), "every match");
  assert.ok(!V.wanted({ kickoff: true }, null, "every", false));
  assert.ok(!V.wanted({ eventId: 1 }, major, "off", true));
});

const PLAN = V.plan({ players: [{ name: "Mate" }, { name: "Me", me: true }, { name: "Foe" }], teams: ["Us", "Them"], stories: [{ kind: "storyLost", vars: { n: 3 } }, { kind: "storyNick", vars: {} }], base: { user: "Me", nick: "The Wall", team: "Us", opp: "Them" }, level: 4 });
test("what is made before a match: the story first, the user before the others, no gap left in a sentence", () => {
  assert.equal(PLAN[0].kind, "storyLost");
  assert.ok(PLAN.findIndex((x) => x.subject === "Me") < PLAN.findIndex((x) => x.subject === "Mate"));
  assert.ok(PLAN.every((x) => !/[{}]|undefined/.test(x.text)));
  assert.equal(new Set(PLAN.map((x) => x.key)).size, PLAN.length);
  assert.ok(PLAN.length < 60);
});

test("what is said: the name when it is there, else a line without one, no sentence twice, silence when nothing fits", () => {
  const base = { pack: pack.lines, rand: () => 0.1, level: 1 };
  const named = V.choose({ kind: "goal", vars: { scorer: "Me", team: "Us" } }, { ...base, made: PLAN, used: new Set() });
  assert.equal(named.subject, "Me");
  const used = new Set();
  const plain = [1, 2, 3].map(() => V.choose({ kind: "lateEqualizer", vars: { scorer: "Me" } }, { ...base, made: [], used }).key);
  assert.equal(new Set(plain).size, 3);
  assert.equal(V.choose({ kind: "recapGoal", vars: {} }, { ...base, made: [], used: new Set() }), null);
  for (const kind of Object.keys(CASTER)) V.choose({ kind, vars: {} }, { ...base, made: PLAN, used: new Set() });
});

test("the download: every file is checked, a wrong one is thrown away, nothing else is ever deleted", async () => {
  const dir = tempDir("rlc-voice-");
  const ctx = { log: { info() {}, warn() {} } };
  try {
    const asked = [];
    const v = V.create(ctx, { dir, get: async (url) => (asked.push(url), { ok: true, body: [Buffer.from("not it")] }) });
    await v.install();
    assert.match(v.status().error, /not the file/);
    assert.equal(v.status().installed, false);
    assert.deepEqual(fs.readdirSync(path.join(dir, "voices")), []);
    assert.ok(asked.every((u) => u.startsWith("https://")));
    assert.equal(v.make([{ key: "a".repeat(20), text: "x", who: "pbp", heat: 0 }]), false, "nothing is made without the voices");
    fs.writeFileSync(path.join(dir, "voices", "mine.txt"), "x");
    v.remove();
    assert.ok(fs.existsSync(path.join(dir, "voices", "mine.txt")));
    assert.equal(v.sound("../../secret"), null);
    assert.equal(Buffer.from(v.sound("goal-0").data, "base64").subarray(0, 4).toString(), "OggS");
    assert.equal(Buffer.from(v.sound("roar").data, "base64").subarray(0, 4).toString(), "OggS");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(new Set(V.FILES.map((f) => f[3])).size, V.FILES.length);
  assert.ok(crypto.getHashes().includes("sha256"));
});
