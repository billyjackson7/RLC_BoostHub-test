"use strict";

// Ranked: the form over the season (issue 140): better and worse months, peaks and prodigies, RLCS results in ranked.
// It comes from the world's seed and is never in the save; off is exactly the ladder as it was.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { GameAdapter } = require("../core/game/adapter");
const R = require("../core/plugins/ranked/rating");
const W = require("../core/plugins/ranked/world");
const SF = require("../core/plugins/ranked/season-form");
const { tempDir } = require("./fixtures/temp");

const rollOf = (id) => (k) => (W.hash(`${id}:${k}`) % 1000003) / 1000003;
const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const rnd = W.rng("form pros");
const pros = [...Array(200).keys()].map((i) => ({ id: i + 1, name: "P" + i, rating: Math.round(R.clamp(66 + W.gauss(rnd) * 10, 46, 92)), age: 16 + (i % 12) }));
const infoOf = (more = {}) => (id) => (pros[id - 1] ? { rating: pros[id - 1].rating, age: pros[id - 1].age, form: 0, cond: {}, ...more } : null);
const play = (w, from, n, proInfo = infoOf()) => {
  let day = from;
  for (let i = 0; i < n; i++) W.simulateDay(w, { today: (day = W.addDays(day, 1)), proInfo });
  return day;
};
const seed = (o = {}) => W.seedWorld({ seed: "form", size: "small", today: "2027-01-01", season: 1, pros, top: "real", ...o });

test("season form: the months: the same every time, slow, bounded, and nobody has only good ones", () => {
  const all = [];
  for (let id = 0; id < 200; id++) {
    const memo = {};
    let last = null;
    for (let day = 20000; day < 20720; day += 5) {
      const v = SF.wave(rollOf(id), day, memo);
      assert.equal(v, SF.wave(rollOf(id), day), "the memo changes nothing");
      assert.ok(v >= -1 && v <= 1);
      if (last != null) assert.ok(Math.abs(v - last) < 0.27, "no jump within five days");
      last = v;
      all.push(v);
    }
  }
  assert.ok(Math.abs(avg(all)) < 0.05);
  assert.ok(all.some((v) => v > 0.6) && all.some((v) => v < -0.6));
});

test("season form: peaks: few have one, it begins at 14 to 25, younger is likelier; prodigies longer and higher", () => {
  const many = [...Array(60000).keys()].map((i) => SF.peakOf(rollOf("k" + i))).filter(Boolean);
  assert.ok(many.length > 60000 * 0.08 && many.length < 60000 * 0.16, `${many.length}`);
  assert.ok(many.every((p) => p.from >= 14 && p.from <= 25 && p.years >= 1 && p.years <= 8));
  assert.ok(many.filter((p) => p.from < 18).length > many.filter((p) => p.from >= 20).length);
  const by = (g) => many.filter((p) => p.gift === g);
  const mean = (g, k) => avg(by(g).map((p) => p[k]));
  for (const k of ["years", "height"]) assert.ok(mean("ssl", k) > mean("gc", k) && mean("gc", k) > mean("champion", k) && mean("champion", k) > mean(null, k), k);
  // today's threshold (2,700 in 2v2): a Supersonic Legend at ten breaks it more often than not, a Grand Champion seldom
  const breaks = (g) => by(g).filter((p) => R.stretch(p.reach, 2) > 2700).length / by(g).length;
  assert.ok(breaks("ssl") > 0.4 && breaks("ssl") < 0.7, `${breaks("ssl")}`);
  assert.ok(breaks("gc") < 0.1);
  assert.ok(by("ssl").some((p) => p.from < 15 && p.from + p.years > 20), "some from very young into their twenties");
  // potential of a pro: more or less likely
  const share = (talent) => [...Array(20000).keys()].filter((i) => SF.peakOf(rollOf("t" + i), talent)).length;
  assert.ok(share(94) > share(85) && share(85) > share(70));
});

test("season form: a peak rises, holds, is longer after good seasons and ends; the game is not unlearnt", () => {
  const peak = { gift: null, from: 17, years: 2, height: 80, reach: 0 };
  assert.equal(SF.peakAt(null, 18), 0);
  assert.equal(SF.peakAt(peak, undefined), 0);
  assert.equal(SF.peakAt(peak, 15), 0);
  assert.ok(SF.peakAt(peak, 16.5) > 0 && SF.peakAt(peak, 16.5) < 1);
  assert.equal(SF.peakAt(peak, 18.9), 1);
  assert.ok(SF.peakAt(peak, 19.6) < 1 && SF.peakAt(peak, 19.6, 3) === 1, "three good seasons: nine months more");
  assert.equal(SF.peakAt(peak, 21), 0);
  assert.equal(SF.peakAt(peak, 21.5, 99), 0, "but not for ever");
  const at = (age, level = "normal") => SF.peakSkill(peak, W.randomSkill(2200, age, 23), { age, prime: 23, ceiling: 2200, good: 0, level });
  assert.equal(at(18), 2280);
  assert.equal(at(18, "strong"), 2320);
  assert.equal(at(18, "off"), W.randomSkill(2200, 18, 23));
  assert.equal(at(20.5), 2160, "afterwards near his best");
  assert.equal(at(30), W.randomSkill(2200, 30, 23), "then age counts as ever");
});

test("season form: RLCS results: in their mode, bounded, fading, an underdog gains most", () => {
  const won = [{ mode: 3, kind: "major", place: 1, day: 100 }];
  const lift = (o = {}) => SF.resultsLift(o.results || won, o.mode || 3, o.today || 100, o.skill || 2240, o.level || "normal");
  assert.ok(lift() > 40);
  assert.equal(lift({ mode: 2 }), 0);
  assert.equal(lift({ level: "off" }), 0);
  assert.equal(SF.resultsLift(undefined, 3, 100, 2240, "normal"), 0);
  assert.ok(lift({ skill: 2000 }) > lift() * 1.5);
  assert.ok(Math.abs(lift({ today: 175 }) - lift() / 2) < 0.01, "half after 75 days");
  assert.equal(lift({ today: 400 }), 0);
  assert.equal(lift({ today: 99 }), 0, "not before it was played");
  assert.ok(lift({ results: [{ ...won[0], place: 3 }] }) < lift());
  assert.equal(lift({ results: [{ ...won[0], place: 12 }] }), 0);
  const many = [...Array(8).keys()].map(() => ({ mode: 3, kind: "worlds", place: 1, day: 100 }));
  assert.equal(lift({ results: many, skill: 1900 }), 120);
  assert.equal(lift({ results: many, skill: 1900, level: "strong" }), 170);
});

test("season form: the career's results: finished events of this season, every region once, 2v2 sides, no 1v1, no newcomers", () => {
  const done = { stage: "done", startDate: "2027-02-01", endDate: "2027-02-08" };
  const own = { id: 1, kind: "open", name: "Open 1", ...done, standings: [{ teamId: 10, placement: 1 }, { teamId: 20, placement: 2 }] };
  const state = {
    teams: [{ id: 10, playerIds: [1, 2] }, { id: 20, playerIds: [3] }, { id: 30, playerIds: [4] }],
    duels: { sides: [{ id: 900, playerIds: [3, 4] }] },
    players: [{ id: 1 }, { id: 2, signedDate: "2027-03-01" }, { id: 3 }, { id: 4 }],
    events: [
      own,
      { id: 2, kind: "major", name: "Major", stage: "live", startDate: "2027-03-01", standings: [{ teamId: 10, placement: 1 }] },
      { id: 3, kind: "finals", mode: 2, name: "2v2", ...done, standings: [{ teamId: 900, placement: 1 }] },
      { id: 4, kind: "finals", mode: 1, name: "1v1", ...done, standings: [{ teamId: 10, placement: 1 }] },
      { id: 5, kind: "lcq", name: "LCQ", ...done, standings: [{ teamId: 10, placement: 1 }] },
    ],
    regionEvents: { eu: [own], na: [{ id: 1, kind: "open", name: "NA Open", ...done, standings: [{ teamId: 30, placement: 1 }] }, { id: 7, kind: "open", name: "Old", stage: "done", startDate: "2026-01-01", endDate: "2026-01-05", standings: [{ teamId: 30, placement: 1 }] }] },
  };
  const by = SF.resultsOf(state);
  const day = Math.floor(Date.parse("2027-02-08T12:00:00Z") / 86400000);
  assert.deepEqual(by.get(1), [{ mode: 3, kind: "open", place: 1, day }]);
  assert.equal(by.has(2), false, "he came after it");
  assert.deepEqual(by.get(3).map((r) => [r.mode, r.place]), [[3, 2], [2, 1]]);
  assert.deepEqual(by.get(4).map((r) => [r.mode, r.kind]), [[2, "finals"], [3, "open"]]);
  assert.equal(SF.resultsOf({}).size, 0);
});

test("season form: in the world: off is the ladder as it was, nothing of it is in the save, a reload changes nothing", () => {
  const old = seed();
  const off = seed();
  off.form = "off";
  const on = seed();
  on.form = "normal";
  const full = infoOf({ potential: 95, results: [{ mode: 2, kind: "worlds", place: 1, day: 0 }] });
  play(old, "2027-01-01", 40);
  play(off, "2027-01-01", 40, full);
  const day = play(on, "2027-01-01", 40);
  assert.deepEqual(W.pack(off), W.pack(old));
  assert.notDeepEqual(W.pack(on), W.pack(old));
  assert.deepEqual(Object.keys(W.pack(on)).sort(), Object.keys(W.pack(old)).sort());
  // the same days after a reload as without one
  const again = W.unpack(JSON.parse(JSON.stringify(W.pack(on))));
  assert.equal(again.form, undefined);
  again.form = "normal";
  const skills = (w) => W.activeFor(w, 2, W.addDays(day, 30), infoOf()).map((e) => [e.kind + e.id, e.skill]);
  assert.deepEqual(skills(again), skills(on));
});

test("season form: real players of the user's list, MMRs set by hand and real 1v1 MMRs stay what they are", () => {
  const w = seed();
  W.applyReal(w, { 2: [{ name: "Realone", mmr: 2400 }, { name: "P5", mmr: 2300 }], 1: [{ name: "P6", mmr: 1500 }] }, pros);
  W.setProMmr(w, pros[20], 3, 2000);
  const row = w.rnd.find((r) => W.isReal(w, r[0]));
  const info = { ...infoOf()(6), results: [{ mode: 2, kind: "worlds", place: 1, day: 20820 }] };
  const day = "2027-03-01";
  const skills = (form) => {
    w.form = form;
    w.listed = new Set(["2:6"]);
    return [W.randomToday(w, W.randomOf(row), day), W.proSkill(w, 6, 2, info, day), W.proSkill(w, 7, 1, infoOf()(7), day), W.proSkill(w, 21, 3, infoOf()(21), day)];
  };
  const off = skills("off");
  assert.deepEqual(skills("normal"), off);
  assert.deepEqual(skills("strong"), off);
  // everybody else has a form
  assert.notEqual(W.proSkill(w, 21, 2, infoOf()(21), day), R.stretch(R.skillOfRating(pros[20].rating, 2), 2));
});

test("season form: a world over seasons: the ranks stay spread, results lift the champions, old rank systems and the strong reset work", () => {
  const run = (form, o = {}) => {
    const w = seed({ top: o.top || "real" });
    w.form = form;
    let day = "2027-01-01";
    // the worst three pros of the best sixty win a Major again and again
    const heroes = pros.slice().sort((a, b) => b.rating - a.rating).slice(57, 60).map((p) => p.id);
    const info = (id) => ({ ...infoOf()(id), results: heroes.includes(id) ? [{ mode: 3, kind: "major", place: 1, day: Math.floor(Date.parse(day) / 86400000) - 10 }] : undefined });
    for (let s = 1; s <= 3; s++) {
      for (let i = 0; i < 60; i++) W.simulateDay(w, { today: (day = W.addDays(day, 1)), proInfo: (id) => (pros[id - 1] ? info(id) : null) });
      if (s < 3) W.seasonReset(w, s + 1, {}, { strong: !!o.strong });
    }
    const list = W.ladder(w, 3);
    return { ssl: W.mmrs(w, 2).filter((v) => v >= 1860).length / W.mmrs(w, 2).length, top: W.mmrs(w, 2)[9], heroes: avg(heroes.map((id) => list.findIndex((e) => e.key === "p" + id))) };
  };
  const off = run("off");
  const on = run("normal");
  assert.ok(Math.abs(on.ssl - off.ssl) < 0.05, `SSL ${off.ssl} -> ${on.ssl}`);
  assert.ok(Math.abs(on.top - off.top) < 120, `#10 ${off.top} -> ${on.top}`);
  assert.ok(on.heroes < off.heroes * 0.7, `champions ${off.heroes} -> ${on.heroes}`);
  for (const o of [{ top: "s3" }, { top: "compact" }, { strong: true }]) {
    const x = run("strong", o);
    assert.ok(x.top > 1200 && x.top < 2800 && Number.isFinite(x.heroes), JSON.stringify(o));
  }
});

test("season form: a teenager in his peak is worth his best years to a club, not what he was before it, and no more", () => {
  const w = seed();
  w.form = "normal";
  let seen = 0;
  for (let id = 1; id < 4000; id++) {
    const r = { id, born: Math.floor(Date.parse("2010-06-01") / 86400000), prime: 23, ceiling: 2100 };
    const usual = W.randomSkill(r.ceiling, W.ageOf(r.born, "2027-06-01"), r.prime);
    const now = W.randomToday(w, r, "2027-06-01", true);
    const worth = W.randomWorth(w, r, "2027-06-01");
    assert.ok(worth <= 2100 && worth >= usual - 1e-9);
    if (now > 2100) {
      seen++;
      assert.equal(worth, 2100);
    }
  }
  assert.ok(seen > 20, `${seen}`);
  w.form = "off";
  const r = { id: 5, born: 0, prime: 23, ceiling: 2100 };
  assert.equal(W.randomWorth(w, r, "1988-01-01"), W.randomSkill(2100, W.ageOf(0, "1988-01-01"), 23));
});

// ------------------------------------------------------------------ in the plugin

function boot(state) {
  const sandbox = vm.createContext({ state: JSON.parse(JSON.stringify(state)) });
  const run = (code) => vm.runInContext(code, sandbox);
  run("function isPlayerCareer(s) { return s.mode === 'player'; } function pushInbox(s, m) { s.inbox.push(m); } function effRating(p) { return p.rating; }");
  const base = tempDir("rlc-form-");
  fs.cpSync(path.join(__dirname, "..", "core", "plugins", "ranked"), path.join(base, "builtin", "ranked"), { recursive: true });
  const logger = new Logger({ console: false });
  const kernel = new Kernel({ coreVersion: "0.1.0", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger, pluginDirs: [{ path: path.join(base, "builtin"), source: "builtin" }] });
  new GameAdapter({ kernel, scopes: { main: run, league: run }, engine: {}, logger: logger.child("game") }).attach();
  kernel.start();
  assert.equal(kernel.plugins.get("ranked").status, "active");
  kernel.events.emit("game:career-loaded", { state: sandbox.state, type: "player" });
  return { kernel, state: sandbox.state, form: () => kernel.settings.get("ranked", "seasonForm", sandbox.state), done: () => (kernel.stop(), JSON.parse(JSON.stringify(sandbox.state))) };
}
const career = () => ({
  mode: "player", season: 1, startDate: "2027-01-05", currentDate: "2027-01-10", nextId: 500, userTeamId: 10, userPlayerId: 1, pendingMatch: null,
  inbox: [], news: [], social: { posts: [] }, fixtures: [],
  events: [{ id: 1, kind: "open", name: "Open", stage: "done", startDate: "2027-01-06", endDate: "2027-01-08", standings: [{ teamId: 20, placement: 1 }] }],
  teams: [{ id: 10, name: "A", abbrev: "A", region: "eu", playerIds: [1, 2, 3, 4] }, { id: 20, name: "B", abbrev: "B", region: "eu", playerIds: [5, 6, 7] }],
  players: [...Array(7).keys()].map((i) => ({ id: i + 1, name: "N" + i, teamId: i < 4 ? 10 : 20, rating: 80, age: 20, form: 0, isUser: i === 0, nation: "Sweden", followers: 100, season: {} })),
});

test("season form: a new career has it on; a running one keeps its ladder, with one mail, until its player switches it", () => {
  const a = boot(career());
  assert.equal(a.form(), "normal");
  assert.equal(a.state.inbox.length, 0);
  a.state.currentDate = "2027-01-11";
  a.kernel.events.emit("game:day-advanced", { state: a.state });
  const saved = a.done();
  assert.equal(saved.rlcCore.plugins.ranked.data.world.day, "2027-01-11");
  assert.equal("form" in saved.rlcCore.plugins.ranked.data.world, false);
  // loaded again: still on, no mail
  const b = boot(saved);
  assert.equal(b.form(), "normal");
  assert.equal(b.done().inbox.length, 0);
  // a save from before: no mark, no choice
  const older = JSON.parse(JSON.stringify(saved));
  delete older.rlcCore.plugins.ranked.data.formAsked;
  const c = boot(older);
  assert.equal(c.form(), "off");
  assert.equal(c.state.inbox.length, 1);
  const met = c.done();
  const d = boot(met);
  assert.equal(d.form(), "off");
  assert.equal(d.state.inbox.length, 1, "asked once");
  d.kernel.settings.set("ranked", "seasonForm", "strong", d.state);
  const e = boot(d.done());
  assert.equal(e.form(), "strong", "a choice stays");
  e.done();
});
