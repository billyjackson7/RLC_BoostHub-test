"use strict";

/** The scene's memory (core/plugins/legend): records with one holder, the nickname, the fans' signs, LAN types, the old post. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const S = require("../core/plugins/legend/scan");
const F = require("../core/plugins/legend/facts");
const N = require("../core/plugins/legend/story");
const T = require("../core/plugins/legend/texts");
const { loadMain, loadWindow, text } = require("../sdk/testing");
const { validateManifest } = require("../core/kernel/manifest");
const DIR = path.join(__dirname, "..", "core", "plugins", "legend");

const day = (n) => new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);
const people = (t) => [0, 1, 2].map((i) => ({ id: t * 10 + i, name: `P${t}${i}`, teamId: t, age: t === 1 && i === 0 ? 15 : 20 + t, rating: 88 - t, followers: 30000 }));
/** a series: won by home, goals per game [home, away], the scorer is the first of the side */
function series(id, date, home, away, games, o = {}) {
  const line = (t, g) => people(t).map((p, i) => ({ id: p.id, name: p.name, goals: i ? 0 : g, assists: i === 1 ? g : 0, saves: 2, shots: g + 1, points: 200 + (i ? 0 : g * 100) }));
  const g = games.map(([h, a, ot]) => ({ homeGoals: h, awayGoals: a, overtime: !!ot, homeLines: line(home, h), awayLines: line(away, a) }));
  return { id, date, homeId: home, awayId: away, played: true, bestOf: o.bo || 5, stage: o.stage || "group", round: 0, eventId: o.ev || 1, games: g, homeWins: games.filter((x) => x[0] > x[1]).length, awayWins: games.filter((x) => x[0] < x[1]).length };
}
const career = (o = {}) => ({
  season: 1, currentDate: day(90), startDate: day(0), userTeamId: 1, userPlayerId: 10, userRegion: "eu",
  teams: [1, 2, 3].map((id) => ({ id, name: "Club " + id, region: "eu", playerIds: people(id).map((p) => p.id) })),
  players: [1, 2, 3].flatMap(people).map((p) => (p.id === 10 ? { ...p, isUser: true, rating: 78, followers: 400 } : p)),
  events: [{ id: 1, kind: "open", name: "Open 1", stage: "done", startDate: day(0), endDate: day(20) }, { id: 2, kind: "major", name: "Paris Major", stage: "done", startDate: day(30), endDate: day(34), championId: 1, field: [1, 2, 3] }],
  regionEvents: {}, fixtures: [], ...o,
});
function read(state) {
  const idx = S.empty();
  const log = [], broken = [];
  S.update(idx, state, (id, v, who, x) => ((r) => r && broken.push(r))(F.claim(idx.facts, id, v, who, x)), (m) => log.unshift(m));
  return { idx, log, broken };
}
const said = (idx, id) => ((y) => y.t.en.replace(/\{(\w+)\}/g, (_, k) => y.v[k]))(F.say(id, idx.facts[id]));

test("manifest, texts: valid, no sharp s, every blank in a sentence is filled", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  assert.deepEqual(validateManifest(raw).errors, []);
  assert.ok(Object.keys(F.FACTS).length >= 45);
  for (const f of fs.readdirSync(DIR)) assert.ok(!fs.readFileSync(path.join(DIR, f), "utf8").includes("ß"), f);
  for (const [id, x] of Object.entries(F.FACTS)) {
    const blanks = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
    assert.equal(blanks(x.t.de), blanks(x.t.en), id);
    assert.match(x.t.en, /^[A-Z].*\.$/, id);
  }
  for (const list of Object.values(T).flat()) if (list.de) assert.equal((list.de.match(/\{\w+\}/g) || []).sort().join(), (list.en.match(/\{\w+\}/g) || []).sort().join(), list.en);
});

test("the index: a title, its winners, a reverse sweep and a whole series are read once, the running day not yet", () => {
  const s = career();
  s.fixtures = [
    series(1, day(5), 1, 2, [[3, 1], [2, 1], [1, 0]]),
    series(2, day(31), 1, 2, [[0, 1], [0, 1], [0, 2], [3, 1], [2, 1], [4, 1], [2, 1, true]], { bo: 7, ev: 2, stage: "semi" }),
    series(3, day(34), 1, 3, [[2, 0], [3, 0], [1, 0], [5, 0]], { bo: 7, ev: 2, stage: "final" }),
    series(4, day(90), 2, 1, [[1, 0], [1, 0], [1, 0]]),
  ];
  const { idx, log } = read(s);
  assert.equal(log.length, 3, "today is not over");
  assert.equal(idx.p[10].m, 1);
  assert.equal(said(idx, "p.youngmajor"), "Youngest Major champion in history (age 15).");
  assert.equal(idx.facts["t.reverse"].id, 1);
  assert.match(said(idx, "t.clean"), /^Won a series against Club 3 without conceding/);
  assert.deepEqual([log[1].back, log[1].ot, log[0].fin, log[0].lan], [3, true, true, true]);
  const before = JSON.stringify(idx);
  assert.equal(S.update(idx, s, () => assert.fail("nothing is new")), 0);
  assert.equal(JSON.stringify(idx), before);
  s.currentDate = day(91);
  let n = 0;
  assert.equal(S.update(idx, s, () => n++), 1);
  assert.ok(n > 0);
});

test("a record has one holder: only a better one takes it, and it says who had it", () => {
  const book = {};
  const who = (id) => ({ kind: "p", id, name: "P" + id });
  assert.deepEqual(F.claim(book, "p.youngmajor", 19, who(1), { date: "2027-01-01" }), { id: "p.youngmajor", old: null });
  assert.equal(F.claim(book, "p.youngmajor", 19, who(2), {}), null, "as young is not younger");
  assert.equal(F.claim(book, "p.youngmajor", 16, who(2), {}).old.id, 1);
  assert.equal(F.claim(book, "p.majors", 1, who(1), {}), null, "one Major is no record");
  F.claim(book, "p.majors", 2, who(1), {});
  assert.equal(F.claim(book, "p.majors", 3, who(1), {}).old, null, "their own record: nobody lost it");
  F.claim(book, "p.first100", 1, who(1), {});
  assert.equal(F.claim(book, "p.first100", 1, who(2), {}), null, "the first stays the first");
  assert.equal(F.held(book, "p", 1).length, 2);
  assert.equal(F.held(book, "p", 1)[0].id, "p.majors", "the loudest first");
});

test("the nickname: earned, kept, and the bridesmaid only goes with a title", () => {
  const m = (o) => ({ w: true, k: 0, g: 3, s: 5, back: 0, down: 0, ...o });
  const many = (n, o) => Array.from({ length: n }, () => m(o));
  assert.equal(N.nameFor(many(5, { ot: true }), 0, ""), "", "too early");
  assert.equal(N.nameFor([...many(6, { ot: true }), ...many(6, { w: false })], 0, ""), "overtime");
  assert.equal(N.nameFor([...many(10, { k: 4 }), ...many(5, { w: false })], 0, ""), "enforcer");
  assert.equal(N.nameFor(many(12, { ot: true }), 3, ""), "bridesmaid", "three lost finals are louder than anything");
  assert.equal(N.nameFor(many(12, { ot: true }), 1, "bridesmaid"), "bridesmaid");
  assert.notEqual(N.nameFor(many(12, { ot: true }), 0, "bridesmaid"), "bridesmaid", "a cup ends it");
  const mixed = [...many(10, { w: false }), ...many(5, {})];
  assert.equal(N.nameFor(mixed, 0, "enforcer"), "enforcer", "it does not go after one evening");
  assert.equal(N.nameFor([...mixed, ...mixed], 0, "enforcer"), "");
  const signs = N.signs({ name: "ikwy", list: [m({ back: 3 })], lostFinals: 0, nick: "Mr. Overtime", traitor: true });
  assert.deepEqual(signs.slice(0, 3).map((x) => x.text), ["🐍 TRAITOR 🐍", "NEVER DOUBT IKWY", "MR. OVERTIME"]);
});

test("LAN types are measured against what is normal at a LAN, and need enough games", () => {
  const p = (on, lan) => ({ g: [50, 30], s: [on * 50, lan * 30] });
  const idx = { p: Object.fromEntries([...Array.from({ length: 9 }, () => p(300, 270)), p(300, 330), p(300, 200)].map((x, i) => [i, x])) };
  const base = F.lanBase(idx);
  assert.equal(F.lanType(idx.p[0], base).type, "same", "a little less on stage is normal");
  assert.equal(F.lanType(idx.p[9], base).type, "lan");
  assert.equal(F.lanType(idx.p[10], base).type, "online");
  assert.equal(F.lanType({ g: [10, 30], s: [1, 1] }, base), null);
});

test("in the career: an old save is read in silence, the doubter's post comes back with the title", async () => {
  const main = loadMain(DIR, { language: "en" });
  const s = main.newCareer(career({ currentDate: day(1), fixtures: [], events: [] }));
  main.ctx.career.rand = (k) => ((n) => () => S.dice(`${k}:${n++}`))(0);
  let i = 1;
  for (; i < 200 && !main.ctx.store.get(s).doubt; i++) (s.currentDate = day(i)), main.emit("game:day-advanced", { state: s });
  const d = main.ctx.store.get(s);
  assert.deepEqual(main.logs.filter((x) => x.level !== "info"), []);
  assert.ok(d.doubt, "somebody writes the newcomer off");
  const posts = () => main.career.post;
  const count = posts().length;
  s.currentDate = day(i + 70);
  s.fixtures = [series(9, day(i + 69), 1, 2, [[1, 0], [1, 0], [1, 0], [1, 0]], { bo: 7, ev: 7, stage: "final" })];
  s.events = [{ id: 7, kind: "major", name: "Paris Major", stage: "done", startDate: day(i + 66), endDate: day(i + 69), championId: 1, field: [1, 2] }];
  main.emit("game:day-advanced", { state: s });
  assert.equal(d.doubt.back, s.currentDate);
  assert.ok(posts().length > count);
  const svc = main.services.get("legend");
  assert.ok(svc.trivia(s, "p", 10).length >= 1);
  assert.ok(svc.signs(s).some((x) => /CHAMPION/.test(x.text)));
  const v = await main.invoke("view");
  assert.ok(v.book.length >= 2 && v.mine.length, JSON.stringify([v.book, v.mine]));
  assert.doesNotMatch(JSON.stringify(v), /\{\w+\}|undefined|NaN/);
});

test("the page is drawn in both menus, also in a career without anything yet", async () => {
  for (const fixtures of [[], [series(3, day(34), 1, 3, [[2, 0], [3, 0], [1, 0], [5, 0]], { bo: 7, ev: 2, stage: "final" })]]) {
    const main = loadMain(DIR, { language: "en" });
    const s = main.newCareer(career({ fixtures, events: fixtures.length ? career().events : [] }));
    main.emit("game:day-advanced", { state: s });
    const win = loadWindow(DIR, { ingame: true, language: "en", snapshot: main.snapshot(s), invoke: (a, p) => main.invoke(a, p) });
    try {
      for (const part of ["me", "book"]) assert.ok(text(await win.ingame.render("legend.main", part)).length > 40, part);
      const old = win.render("legend.main");
      await new Promise((r) => setTimeout(r, 20));
      assert.ok(text(old).includes("Trivia"), text(old).slice(-300) + JSON.stringify([main.logs, win.logs]));
    } finally {
      win.restore();
    }
  }
});

test("the week before a Major: the field once, a story a day, nothing for an Open", () => {
  const H = require("../core/plugins/legend/hype");
  const events = [{ id: 1, kind: "open", stage: "pending", startDate: day(3) }, { id: 2, kind: "major", name: "Paris Major", stage: "pending", startDate: day(9) }];
  assert.equal(H.next(events, day(1)), null, "eight days are too early");
  assert.equal(H.next(events, day(2)).left, 7);
  const field = [1, 2, 3, 4].map((id) => ({ id, name: "Club " + id, power: id }));
  const week = [7, 6, 5, 4, 3, 2, 1, 0].map((left) => H.plan({ left, field, mine: true, name: "ikwy", nick: "", curse: null, record: { name: "zen", line: "x" } }));
  assert.ok(week.every((x) => x.length >= 1 && x.length <= 2));
  assert.equal(week.flat().filter((x) => x.card === "teams").length, 1);
  for (const x of week.flat()) for (const m of x.text.en.match(/\{(\w+)\}/g) || []) assert.ok(m === "{ev}" || m.slice(1, -1) in x.vars, x.text.en);
});

test("the desk: the weather follows the mood and the last series, names cannot break the picture", () => {
  const S = require("../core/plugins/legend/scene");
  assert.equal(S.weather(90, []), "sun");
  assert.equal(S.weather(60, [true, true, true]), "sun");
  assert.equal(S.weather(60, [false, false, false]), "rain");
  assert.equal(S.weather(15, []), "storm");
  assert.equal(S.weather(undefined, null), "clouds");
  const svg = S.draw({ name: '<b>"x', nick: "A&B", kind: "rain", titles: 9, sponsors: [{ brand: "<i>", category: "energy" }, { brand: "B", category: "audio" }, { brand: "C", category: "auto" }], signs: ["GO <x>", "HI"] });
  assert.ok(!/<b>|<i>|<x>/.test(svg) && svg.includes("+3") && svg.includes("A&amp;B"));
});
