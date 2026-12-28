"use strict";
// RLCS History: the ranks and the MMR of the time (issues 121 and 129): core/plugins/ranked/eras.js and ranks.js, a
// career that plays through the changes of the rank system, saves from before, and what the season titles say.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { GameAdapter } = require("../core/game/adapter");
const { tempDir } = require("./fixtures/temp");
const K = require("../core/plugins/ranked/ranks");
const E = require("../core/plugins/ranked/eras");
const R = require("../core/plugins/ranked/rating");
const W = require("../core/plugins/ranked/world");
const T = require("../core/plugins/titles/rewards");
const S = require("../core/plugins/titles/seasons");

const DIR = path.join(__dirname, "..", "core", "plugins", "ranked");
const names = (top, mode, list) => {
  R.useSystem(top);
  const out = list.map((m) => R.rankName(R.rankOf(m, mode), "en"));
  R.useSystem(null);
  return out;
};
test.afterEach(() => R.useSystem(null));

// ------------------------------------------------------------------ the table

test("ranks by date: every day has its system, today's ranks since April 2021", () => {
  const on = (d, now) => (E.systemOn(d, now) || { id: null }).id;
  for (const [day, id] of [["2015-01-01", "s1"], ["2016-04-10", "s2"], ["2016-06-19", "s2"], ["2016-06-20", "s3"], ["2017-03-22", "s4"], ["2017-12-01", "s6"], ["2019-06-01", "s10"], ["2020-04-01", "s13"], ["2020-09-23", "f1"], ["2021-04-07", null], ["2026-12-28", null]]) assert.equal(on(day), id, day);
  assert.equal(on("2016-06-20", "2016-10-10"), "s3");
  assert.equal(on("2016-06-20", "2016-10-11"), "s3b", "the limits of October 2016");
  const line = E.SYSTEMS.filter((s) => s.from);
  line.forEach((s, i) => i && assert.equal(s.from, line[i - 1].until, `no gap before ${s.id}`));
  E.SEASONS.forEach((d, i) => i && assert.ok(d > E.SEASONS[i - 1], d));
});

test("ranks by date: limits, scales and rewards of every system fit together", () => {
  for (const s of E.SYSTEMS) {
    s.ranks.forEach((r, i) => assert.ok(K.RANKS[r] && (!i || (r > s.ranks[i - 1] && K.RANKS[r].like >= K.RANKS[s.ranks[i - 1]].like)), `${s.id}: ${r}`));
    for (const mode of R.MODES) {
      assert.equal(s.limits[mode].length, s.ranks.length, `${s.id} ${mode}`);
      s.limits[mode].forEach((x, i) => assert.ok(i ? x > s.limits[mode][i - 1] : x === 0, `${s.id} ${mode}: ${x}`));
      s.map[mode].forEach((x, i) => assert.ok(!i || (x[0] > s.map[mode][i - 1][0] && x[1] > s.map[mode][i - 1][1]), `${s.id} ${mode}: ${x}`));
      R.useSystem(s.id);
      let last = -1;
      for (let m = 0; m < 2600; m += 7) {
        const r = R.rankOf(m, mode);
        assert.ok(s.ranks.includes(r.i) && r.i >= last && m >= r.lo && (r.hi == null || m < r.hi) && r.div <= s.divs);
        last = r.i;
      }
      // the start of every rank is in it
      for (const i of s.ranks) assert.equal(R.rankOf(R.mmrOfTier(i, mode), mode).i, i, `${s.id} ${mode} ${K.nameOf(i)}`);
      R.useSystem(null);
    }
    assert.equal(s.rewards.length, s.titles.length);
    for (const r of [...s.rewards, ...s.picks]) assert.ok(s.ranks.includes(r), `${s.id}: ${r}`);
  }
});

test("ranks by date: the ranks people had then", () => {
  assert.deepEqual(names("s2", 2, [0, 150, 320, 720, 820, 920, 1020, 1120, 1230, 1330, 1500]), ["Prospect I", "Prospect II", "Prospect Elite", "Challenger Elite", "Rising Star", "Shooting Star", "All-Star", "Superstar", "Champion", "Super Champion", "Grand Champion"]);
  assert.deepEqual(names("s6", 2, [0, 940, 1200, 1500, 1515, 2300]), ["Bronze I", "Diamond I", "Champion I", "Champion III", "Grand Champion", "Grand Champion"]);
  assert.deepEqual(names("f1", 2, [1515, 1876]), ["Grand Champion I", "Supersonic Legend"]);
  // no Supersonic Legend before the game was free, and only words that stood in Rocket League
  for (const s of E.SYSTEMS) assert.equal(s.ranks.includes(R.SSL), s.id === "f1", s.id);
  R.useSystem("s2");
  assert.equal(R.rankName(R.rankOf(1140, 2), "de", true), "Superstar · Div II");
  assert.equal(R.rankShort(R.rankOf(720, 2)), "CHE DIV1");
  // a rank of today (a creator's) is the same strength
  assert.ok(R.mmrOfTier(R.SSL, 2) > 1422);
});

test("ranks by date: from one system to the next everybody keeps their place", () => {
  const pros = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, rating: 48 + (i % 44), name: `Pro ${i}` }));
  const w = W.seedWorld({ seed: "eras", size: "small", today: "2016-04-10", season: 2, pros, top: "s2" });
  for (const id of ["s3", "s3b", "s4", "s6", "s10", "s13", "f1", "real", "s2"]) {
    const before = Object.fromEntries(R.MODES.map((m) => [m, W.ladder(w, m).map((e) => [e.key, e.mmr])]));
    const was = w.top;
    assert.equal(typeof W.setTop(w, id), "function");
    assert.equal(W.unpack(W.pack(w)).top, id, "in the save");
    for (const m of R.MODES) {
      const now = new Map(W.ladder(w, m).map((e) => [e.key, e.mmr]));
      const list = before[m].map(([k]) => now.get(k));
      for (let i = 1; i < list.length; i++) assert.ok(list[i] <= list[i - 1], `${was} -> ${id}, ${m}: nobody passes anybody`);
      if (E.sameScale(was, id)) assert.deepEqual(list, before[m].map((x) => x[1]), "only the limits moved");
      // seeded again on the new scale the world would look the same
      assert.ok(before[m].every(([, v], i) => Math.abs(R.unstretch(v, m, was) - R.unstretch(list[i], m, id)) <= 4), `${was} -> ${id}, ${m}`);
    }
  }
  // days in an old system stay on its scale
  for (let i = 0; i < 20; i++) W.simulateDay(w, { today: W.addDays("2016-04-10", i), proInfo: (pid) => ({ rating: 48 + ((pid - 1) % 44), form: 0 }) });
  assert.ok(W.ladder(w, 2)[0].mmr > 1600 && W.ladder(w, 2)[0].mmr < 2150, String(W.ladder(w, 2)[0].mmr));
});

test("ranks by date: season rewards and their titles", () => {
  R.useSystem("s2");
  assert.deepEqual([0, 1, 2, 3, 4].map((l) => K.nameOf(W.rewardTier(l))), ["Prospect I", "Challenger I", "Rising Star", "Champion", "Grand Champion"]);
  assert.equal(W.rewardTop(), 4);
  assert.deepEqual([23, 26, 27, 34, 35, 36, 37].map(W.rewardGroup), [0, 0, 1, 2, 3, 3, 4]);
  R.useSystem(null);
  assert.deepEqual([0, 5, 20, 21].map(W.rewardGroup), [0, 1, 6, 7]);
  assert.deepEqual([E.titleLevel("s2", 4), E.titleLevel("s2", 1), E.titleLevel("s6", 6), E.titleLevel("s2", -1), E.titleLevel("real", 7)], [6, 2, 6, -1, 7]);
  assert.deepEqual([E.levelLike(21, "s2"), E.levelLike(12, "s2"), E.levelLike(undefined, "s2")], [4, 2, -1]);
  // the words of the time
  const then = E.seasonThen(3, true, "2017-01-01");
  assert.deepEqual(T.seasonTitles(3, 7, { 2: 40 }, then).filter((t) => t.text).map((t) => t.text), ["SEASON 3 CHAMPION", "SEASON 3 GRAND CHAMPION", "SEASON 3 TOP 100 2V2"]);
  assert.deepEqual(T.seasonTitles(16, 7, {}, E.seasonThen(16, true, "2021-02-01")).filter((t) => t.text).pop().text, "S2 SUPERSONIC LEGEND");
  // saves from before: a Supersonic Legend of 2016 is a Grand Champion, today's careers read as ever
  const text = S.add("", 1, 7, {});
  assert.deepEqual(S.expand(text, (n) => E.seasonThen(n, false, "2016-12-01")).filter((t) => t.text).map((t) => t.text), ["S1 CHAMPION", "S1 GRAND CHAMPION"]);
  assert.deepEqual(S.expand(text).filter((t) => t.text).map((t) => t.text), ["S1 CHAMPION", "S1 GRAND CHAMPION", "S1 SUPERSONIC LEGEND"]);
  const card = E.rewardCard("s3", { sample: null, rows: T.seasonRewards(3, 5, {}, then) });
  assert.deepEqual(card.rows.filter((r) => r.level != null).map((r) => [K.nameOf(r.tier), r.need.en, r.got]), [["Challenger I", "10 wins as Challenger", true], ["Rising Star", "10 wins as Rising Star", true], ["Champion", "10 wins as Champion", true], ["Grand Champion", "10 wins as Grand Champion", false]]);
});

test("ranks by date: nobody in a lobby of 2016 wears a stat tracker or a title of today's ranks", () => {
  const D = require("../core/plugins/titles/dates");
  const cat = require("../core/plugins/titles/logic").indexCatalog(require("../core/plugins/titles/rl-titles.json"));
  for (const day of ["2016-04-10", "2017-05-01", "2020-01-01"]) {
    const pools = T.lobbyPools(D.catalogOn(cat, day));
    assert.equal(pools.trackers, false, day);
    assert.equal(pools.plain.includes("XP_EliteChallenger"), day > "2018-09", `${day}: the level titles past 75`);
    for (const r of E.systemOn(day).ranks) for (let i = 0; i < 60; i++) {
      const x = T.lobbyTitle(`n${i}`, K.RANKS[r].like, pools, "en", null);
      if (x) assert.ok(!x.text && !/^(?!XP_).*(SSL_|Super[Ss]onic|TRACKER)/.test(x.id), `${day}: ${x.id} ${x.text}`);
    }
  }
  assert.equal(T.lobbyPools(cat).trackers, true);
});

test("ranks by date: the season reset of today stops at today's ladder, the kept ladder moves with the scale", () => {
  const pros = Array.from({ length: 80 }, (_, i) => ({ id: i + 1, rating: 48 + (i % 44), name: `Pro ${i}` }));
  const seed = (top) => W.seedWorld({ seed: "reset", size: "small", today: "2016-04-10", season: 2, pros, top });
  const places = (w, m) => [1, 10, 100].map((n) => W.ladder(w, m)[n - 1].mmr);
  // in an old system the best stay well above everybody: no 1660 there
  const old = seed("s6");
  R.useSystem("s6");
  const was = places(old, 2);
  W.seasonReset(old, 3, {}, { strong: true }); // (chosen or not: earlier years only know the soft one)
  assert.equal(old.usual, undefined);
  const now = places(old, 2);
  assert.ok(now[0] > 1660 && now[0] < was[0] && now[0] > now[1] && now[1] > now[2], `${was} -> ${now}`);
  assert.ok(E.systemOf("s6").ranks.includes(R.rankOf(now[2], 2).i));
  // a new system after it: the ladder from before the reset (the measure for every place) is on the same scale
  // (a strong reset of today's ladder leaves one: here it is put in by hand)
  old.usual = { 2: places(old, 2), 3: places(old, 3) };
  const before = JSON.parse(JSON.stringify(old.usual));
  W.setTop(old, "s10");
  R.useSystem("s10");
  for (const m of [2, 3]) old.usual[m].forEach((v, i) => assert.ok(Math.abs(R.unstretch(v, m, "s10") - R.unstretch(before[m][i], m, "s6")) <= 4, `${m}: ${before[m][i]} -> ${v}`));
  assert.deepEqual(W.unpack(W.pack(old)).usual, old.usual);
  // today: the cap, read from today's table, also while a career of the past is the one in use
  const cap = R.resetCap(2, "real");
  R.useSystem(null);
  assert.equal(R.resetCap(2, "real"), cap);
  assert.ok(cap > R.BOUNDS.team[R.GC1 + 1] && cap < R.BOUNDS.team[R.GC1 + 2]);
  for (const s of E.SYSTEMS) assert.equal(R.resetCap(2, s.id), Infinity, s.id);
});

test("ranks by date: the cups of Road to Pro keep today's rank caps", () => {
  // Road to Pro has a table of its own (its pages count without ranked) and never runs in RLCS History
  const { capsOf, rankInfo } = require("../core/plugins/road-to-pro/ranks");
  const today = [];
  for (const id of [null, "s2", "s6", "f1"]) {
    R.useSystem(id);
    today.push(JSON.stringify(R.MODES.map((mode) => ["D1–C1", "C2–GC2", "≤ GC1", "≥ GC1", "≤ C3"].map((f) => capsOf(f, mode)))));
    for (const mode of R.MODES) R.TIERS.forEach((x) => assert.equal(rankInfo(Math.max(1, R.bounds(mode)[x.i]), mode).tier, x.i, `${mode} ${x.i}`));
  }
  assert.equal(new Set(today).size, 1);
  assert.deepEqual(capsOf("C2–GC2", 2), { lo: R.BOUNDS.team[16], hi: R.BOUNDS.team[20] - 1 });
});

// ------------------------------------------------------------------ a career

function game(state) {
  const box = vm.createContext({});
  vm.runInContext(
    `var state = null;
    function isPlayerCareer(s) { return s.mode === "player"; }
    function emptyStats() { return { games: 0, goals: 0, assists: 0, saves: 0, shots: 0, mvps: 0, wins: 0, losses: 0 }; }
    function playerById(s, id) { return s.players.find(function (p) { return p.id === id; }) || null; }
    function teamById(s, id) { return s.teams.find(function (t) { return t.id === id; }) || null; }
    function effRating(p) { return p.rating; }
    function handleFor(n) { return String(n).toLowerCase(); }
    function bumpFollowers() { return 0; }
    function pushInbox(s, m) { s.inbox.push(m); }
    function pushNews(s, n) { s.news.push(n); }
    function pushPost(s, rand, item) { return item; }
    function transferWindow() { return { open: false }; }
    function aiManages(s, t) { return t.id !== s.userTeamId; }
    function usedNamesSet(s) { return new Set(s.players.map(function (p) { return p.name; })); }
    function saveState() {}`,
    box
  );
  const run = (code, v) => ((box.__v = v), vm.runInContext(code, box));
  run("state = JSON.parse(__v)", JSON.stringify(state));
  return { run, state: () => box.state };
}
function career(date, historical = { version: 2 }, mode = "player") {
  const teams = Array.from({ length: 12 }, (_, t) => ({ id: 10 + t, name: `Club ${t}`, abbrev: `C${t}`, region: t % 2 ? "na" : "eu", playerIds: [] }));
  const players = Array.from({ length: 40 }, (_, k) => ({ id: k + 1, name: k ? `Pro ${k}` : "Me", teamId: 10 + (k % 12), rating: k ? 52 + (k % 40) : 80, isUser: !k && mode === "player", age: 20, form: 0, nation: "Sweden", season: { games: 0, goals: 0, assists: 0, saves: 0, shots: 0, mvps: 0 } }));
  for (const p of players) teams[p.teamId - 10].playerIds.push(p.id);
  return { mode, season: 1, startDate: date, currentDate: date, nextId: 500, userTeamId: 10, userPlayerId: mode === "player" ? 1 : null, pendingMatch: null, inbox: [], news: [], social: { posts: [] }, fixtures: [], teams, players, ...(historical ? { historical } : {}) };
}
function boot(t, g) {
  const base = tempDir("rlc-eras-");
  fs.mkdirSync(path.join(base, "builtin", "ranked"), { recursive: true });
  for (const f of fs.readdirSync(DIR)) fs.copyFileSync(path.join(DIR, f), path.join(base, "builtin", "ranked", f));
  const logger = new Logger({ console: false });
  const kernel = new Kernel({ coreVersion: "0.3.0", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger, pluginDirs: [{ path: path.join(base, "builtin"), source: "builtin" }] });
  new GameAdapter({ kernel, scopes: { main: g.run, league: g.run }, engine: {}, logger: logger.child("game") }).attach();
  kernel.start();
  assert.equal(kernel.plugins.get("ranked").status, "active", kernel.plugins.get("ranked").problems.join("; "));
  for (const [k, v] of Object.entries({ worldSize: "small", placements: 1, quickSims: 30 })) kernel.settings.set("ranked", k, v);
  kernel.events.emit("game:career-loaded", { state: g.state(), type: g.state().mode });
  t.after(() => {
    kernel.stop();
    fs.rmSync(base, { recursive: true, force: true });
  });
  const inv = (a, q) => kernel.invoke("ranked", a, q);
  const day = (date) => {
    g.run(`state.currentDate = '${date}'`);
    kernel.events.emit("game:day-advanced", { state: g.state() });
  };
  const play = async (mode, n = 1) => {
    let r = null;
    for (let i = 0; i < n; i++) {
      const q = await inv("queue", { mode });
      assert.ok(q.ok, JSON.stringify(q));
      r = await inv("play", { how: "sim" });
      assert.ok(r.ok, JSON.stringify(r));
    }
    return r;
  };
  return { kernel, inv, day, play, data: () => g.state().rlcCore.plugins.ranked.data };
}

test("a career from 2016 to 2022: the ranks, the numbers and the seasons of the time", async (t) => {
  const g = game(career("2016-04-10"));
  const { kernel, inv, day, play, data } = boot(t, g);
  let v = await inv("view");
  assert.deepEqual([v.ranked.n, v.ranked.no, v.ranked.end], [2, 2, "2016-06-20"], "Rocket League was in Season 2");
  assert.deepEqual(v.startRanks.picks.map((i) => K.nameOf(i)), ["Challenger Elite", "Shooting Star", "Superstar"]);
  assert.ok((await inv("start", { tier: 34 })).ok);
  const at = [];
  /** everything a page shows of a rank belongs to the system of the day */
  const check = async (id) => {
    const sys = id ? E.systemOf(id) : null;
    const ranks = sys ? sys.ranks : [...Array(22).keys()];
    const r = await play(2, 2);
    for (const x of [r.rankBefore.i, r.rankAfter.i, ...r.mates.map((e) => e.i), ...r.opps.map((e) => e.i)]) assert.ok(ranks.includes(x), `${id}: ${x} on the result`);
    v = await inv("view");
    const m = v.modes[2];
    assert.ok(ranks.includes(m.tier) && (m.nextTier === undefined || m.next == null || ranks.includes(m.nextTier)), `${id}: ${m.tier}, then ${m.nextTier}`);
    const lb = await inv("leaderboard", { mode: 2 });
    for (const row of lb.rows) assert.ok(ranks.includes(row.tier) && (!row.peakRank || ranks.includes(row.peakRank.tier)), `${id}: ${row.tier} on the leaderboard`);
    const p = await inv("profile", { key: lb.rows[0].key });
    assert.ok(ranks.includes(p.modes[2].tier));
    const svc = kernel.services.get("ranked").of(5, 3);
    assert.ok(ranks.includes(svc.tier) && svc.rank.en === K.nameOf(svc.tier));
    for (const s of v.seasons) for (const x of Object.values(s.m)) assert.ok(x[2] === -1 || K.RANKS[x[2]], "the history keeps its ranks");
    at.push([v.ranked.no, m.pos, m.mmr, lb.rows[0].mmr]);
    return { v, lb };
  };
  await check("s2");
  day("2016-06-19");
  assert.equal((await inv("view")).ranked.n, 2);
  day("2016-06-20");
  assert.equal((await inv("view")).ranked.n, 3);
  await check("s3");
  // the limits of October 2016 come in the middle of the season: everybody's MMR stays
  const w = data().world.P[7].slice(0, 3);
  g.run("state.currentDate = '2016-10-11'");
  await inv("view");
  assert.equal(data().world.top, "s3b");
  assert.equal(data().world.P[7].slice(0, 3), w);
  await check("s3b");
  // the career jumps from one RLCS season to the next: the season of that day begins
  day("2017-04-01");
  const s4 = await check("s4");
  assert.deepEqual([s4.v.ranked.n, s4.v.ranked.end, s4.v.seasons[0].s, s4.v.seasons[0].no], [4, "2017-07-05", 3, 3]);
  assert.ok(s4.v.seasons[0].m[2][2] >= 23, "the season before was played for the old ranks");
  day("2018-01-01");
  assert.equal((await check("s6")).v.ranked.n, 6, "Season 5 went by unseen");
  day("2019-03-01");
  await check("s10");
  day("2020-01-01");
  await check("s13");
  day("2020-10-01");
  const free = await check("f1");
  assert.deepEqual([free.v.ranked.n, free.v.ranked.no], [15, 1], "the free game counted from 1 again");
  day("2021-08-11");
  const now = await check(null);
  assert.deepEqual([now.v.ranked.no, data().world.top, now.v.startRanks], [4, "real", null]);
  assert.ok(now.lb.rows[0].tier === R.SSL);
  assert.ok(at.every((x) => x[1] >= 1), JSON.stringify(at));
  // the mails name the seasons as Rocket League did
  assert.ok(g.state().inbox.some((m) => /Season 14|season 14|Saison 14|Season 13|season 13/.test(JSON.stringify(m))));
  // and the save has not grown by it
  assert.ok(data().me.seasons.length <= W.LIMITS.seasons);
});

test("a save from before with today's ranks in 2016 gets the ones of the time, and keeps its seasons", async (t) => {
  // played with v0.3.0-beta.30: no system in the world, seasons counted from 1, four a year
  const g = game(career("2016-04-10", null));
  const old = boot(t, g);
  await old.inv("start", { tier: R.GC1 });
  await old.play(2, 3);
  old.day("2016-07-01");
  await old.play(2, 3);
  const was = await old.inv("view");
  assert.deepEqual([was.ranked.n, old.data().world.top], [2, "real"]);
  const place = was.modes[2].pos;
  g.run("state.historical = { version: 2 }; state.rlcCore.plugins.ranked.data.me.reward = { level: 6, wins: 3 }");
  const { inv, day, play, data } = boot(t, g);
  const v = await inv("view");
  assert.equal(data().world.top, "s3");
  assert.equal(v.ranked.n, 2, "its own count goes on");
  assert.equal(v.ranked.end, "2017-03-22", "to the day Rocket League's season ended");
  assert.deepEqual([v.ranked.reward.level, v.ranked.reward.wins, K.nameOf(v.ranked.reward.tier)], [4, 3, "Grand Champion"]);
  assert.ok(E.systemOf("s3").ranks.includes(v.modes[2].tier));
  assert.ok(Math.abs(v.modes[2].pos - place) <= Math.max(5, place * 0.05), `#${place} -> #${v.modes[2].pos}`);
  assert.equal(v.seasons[0].s, 1);
  assert.ok(v.seasons[0].m[2][2] <= R.SSL, "what it had won stays readable");
  day("2017-03-22");
  assert.equal((await inv("view")).ranked.n, 3);
  assert.equal(data().world.top, "s4");
  await play(2, 1);
  // in its first season still: Rocket League's own numbers
  const g2 = game(career("2016-04-10", null));
  const first = boot(t, g2);
  await first.inv("view");
  g2.run("state.historical = { version: 2 }");
  assert.equal((await boot(t, g2).inv("view")).ranked.n, 2);
});

test("a manager's leaderboards show the ranks of the time too; seasons off: they come on their day", async (t) => {
  const g = game(career("2016-05-01", { version: 2 }, "manager"));
  const { kernel, inv, day, data } = boot(t, g);
  assert.ok((await inv("leaderboard", { mode: 3 })).rows.every((r) => r.tier >= 23 && r.tier <= 37));
  kernel.settings.set("ranked", "seasonCycle", "off");
  day("2017-03-22");
  assert.equal(data().world.top, "s4");
  assert.ok((await inv("leaderboard", { mode: 3 })).rows.every((r) => r.tier < 18 || r.tier === 37));
});

test("a career of today is not touched, also when one of the past was open before it", async (t) => {
  const past = boot(t, game(career("2016-04-10")));
  await past.inv("view");
  const g = game(career("2016-04-10", null)); // (the date alone changes nothing: only RLCS History plays in the past)
  const { inv, data } = boot(t, g);
  const v = await inv("view");
  assert.deepEqual([v.ranked.n, v.ranked.no, v.ranked.end, v.startRanks, data().world.top], [1, 1, "2016-07-01", null, "real"]);
  await inv("start", { tier: R.GC1 });
  assert.ok((await inv("leaderboard", { mode: 2 })).rows.every((r) => r.tier <= R.SSL));
  assert.equal(data().season.real, undefined);
});
