"use strict";

/**
 * Watching streams on Twitch (plugin stream-watch): the match (sim.js), who plays what (plan.js), and with the real
 * kernel, Ranked, Road to Pro and the creator hub: real ranks, party rules, the leaderboards, the limit of a day,
 * leaving and coming back, and that nothing of the user's own career moves.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const Lab = require("./fixtures/road-lab");
const Sim = require("../core/plugins/stream-watch/sim");
const Plan = require("../core/plugins/stream-watch/plan");
const SixMans = require("../core/plugins/road-to-pro/sixmans");
const W = require("../core/plugins/ranked/world");
const R = require("../core/plugins/ranked/rating");
const { checkPlugin } = require("../scripts/check-plugin");
const { loadWindow, byKey, text } = require("../sdk/testing");

const DIR = path.join(__dirname, "..", "core", "plugins", "stream-watch");
const PLUGINS = ["career-ui", "creator-hub", "ranked", "road-to-pro", "stream-watch"];
const plain = (v) => JSON.parse(JSON.stringify(v));
const team = (n) => Array.from({ length: n * 2 }, (_, k) => ({ team: k < n ? 0 : 1, key: "k" + k, name: "P" + k }));
const played = (o) => {
  const s = Sim.create({ level: 0.8, edge: 0, players: team(o.size), ...o });
  while (s.phase !== "done" && s.tick < Sim.MOST_TICKS) s.step();
  return s;
};

// ------------------------------------------------------------------ the match

test("match: the same seed gives the same match, step by step, also when it is taken up in the middle", () => {
  const a = played({ seed: 11, size: 2 });
  const b = played({ seed: 11, size: 2 });
  assert.deepEqual(Sim.resultOf(a), Sim.resultOf(b));
  assert.deepEqual([...a.ball], [...b.ball]);
  assert.notDeepEqual(Sim.resultOf(played({ seed: 12, size: 2 })), Sim.resultOf(a));
  // nothing whose last digit depends on the engine is used while a match runs
  const code = fs.readFileSync(path.join(DIR, "sim.js"), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.doesNotMatch(code, /Math\.(sin|cos|tan|atan2?|acos|asin|exp|pow|random|hypot)\(|\*\*/);
  assert.equal((code.match(/Math\.log\(/g) || []).length, 1, "only edgeOf, which the main process works out once");
});

test("match: it is Rocket League: five minutes, a winner, goals that add up, nobody out of the arena", () => {
  let goals = 0;
  for (const size of [1, 2, 3]) {
    for (let i = 0; i < 4; i++) {
      const s = Sim.create({ seed: 100 * size + i, size, level: 0.3 + i * 0.2, edge: 0, players: team(size) });
      while (s.phase !== "done" && s.tick < Sim.MOST_TICKS) {
        s.step();
        if (s.tick % 40) continue;
        for (const c of s.cars) {
          assert.ok(Math.abs(c.x) <= Sim.F.X && Math.abs(c.y) <= Sim.F.Y + Sim.F.GD && c.z > -0.1 && c.z < Sim.F.Z + 0.1, `car ${c.x} ${c.y} ${c.z}`);
          assert.ok(c.boost >= 0 && c.boost <= 100);
          assert.ok(Math.abs(c.fx * c.fx + c.fy * c.fy + c.fz * c.fz - 1) < 1e-6);
        }
        assert.ok(Math.abs(s.ball[0]) < Sim.F.X && s.ball[2] > 0 && s.ball[2] < Sim.F.Z, "the ball stays in");
      }
      const r = Sim.resultOf(s);
      assert.notEqual(r.score[0], r.score[1], "somebody wins");
      assert.equal(r.won, r.score[0] > r.score[1] ? 0 : 1);
      if (!r.ot) assert.equal(s.clock, 0);
      for (const t of [0, 1]) {
        const mine = r.players.filter((p) => p.team === t);
        assert.ok(mine.reduce((n, p) => n + p.goals, 0) <= r.score[t], "own goals nobody touched are nobody's");
        assert.ok(mine.reduce((n, p) => n + p.assists, 0) <= r.score[t]);
        assert.ok(mine.every((p) => p.shots >= p.goals));
      }
      goals += r.score[0] + r.score[1];
    }
  }
  assert.ok(goals / 12 > 2.5 && goals / 12 < 12, `${goals / 12} goals a match`);
});

test("match: the better side wins more often, as often as its chance says", () => {
  const share = (chance, n) => {
    let won = 0;
    for (let i = 0; i < n; i++) won += Sim.resultOf(played({ seed: Sim.hash("c" + i), size: 2, edge: Sim.edgeOf(chance) })).won === 0 ? 1 : 0;
    return won / n;
  };
  const strong = share(0.8, 22);
  assert.ok(strong > 0.62 && strong < 0.96, `80 % gave ${strong}`);
  const weak = share(0.2, 22);
  assert.ok(weak > 0.04 && weak < 0.38, `20 % gave ${weak}`);
});

// ------------------------------------------------------------------ who plays what

test("plan: what the title says is what is played", () => {
  assert.deepEqual(["1v1 against viewers", "Ranked 2v2: one more win", "3v3 with the team", "6Mans Rank B with X", "Road to SSL, day 12", "We watch your replays"].map((s) => {
    const h = Plan.hintOf(s);
    return [h.mode, h.six, h.team, h.talk];
  }), [[1, false, false, false], [2, false, false, false], [3, false, true, false], [3, true, false, false], [0, false, false, false], [0, false, false, true]]);
});

test("plan: parties and 6Mans keep to the rules, whoever is live", () => {
  const titles = ["Ranked until top 1", "2v2 with the team", "3v3 with the team", "1v1 until the next rank", "Ranked 3v3 tonight", "Solo queue until it hurts", "We watch your replays"];
  const pairOk = (a, b) => W.rankGap(a, b, 3) <= W.PARTY.ranks3;
  let six = 0, forced = 0, solo = 0;
  for (let day = 0; day < 250; day++) {
    const rand = (salt) => W.rng(`${day}:${salt}`);
    const r = rand("list");
    const list = Array.from({ length: 12 }, (_, i) => {
      const m = Math.round(1000 + r() * 1200);
      const rank = r() < 0.6 ? SixMans.rankForMmr(m).id : null;
      const en = titles[Math.floor(r() * titles.length)];
      return { id: "x" + i, key: "c:" + i, name: "N" + i, title: { de: en, en }, region: r() < 0.7 ? "eu" : "na", modes: { 1: { mmr: m * 0.65 }, 2: { mmr: m }, 3: { mmr: m - 30 } }, six: rank, mates: [] };
    });
    const by = new Map(list.map((x) => [x.key, x]));
    const { plans } = Plan.choose(list, { rand, collabs: "often", pairOk });
    assert.equal(plans.size, 12);
    for (const [k, p] of plans) {
      const people = p.keys.map((x) => by.get(x));
      assert.equal(p.keys[0], k);
      for (const other of p.keys.slice(1)) assert.equal(plans.get(other).id, p.id, "both streams show the same party");
      if (p.kind === "six") {
        six++;
        assert.ok(people.every((x) => x.six && x.six === people[0].six), "one real rank");
        assert.equal(p.mode, 3);
        assert.match(p.title.text.en, /^6Mans Rank/);
      } else {
        if (people.length === 2 && p.mode === 3) assert.ok(pairOk(people[0].modes[3].mmr, people[1].modes[3].mmr));
        if (people.length === 2 && !pairOk(people[0].modes[3].mmr, people[1].modes[3].mmr)) forced++, assert.equal(p.mode, 2, "far apart: 2v2");
        const said = Plan.hintOf(p.title ? p.title.text.en.replace("{m}", p.title.vars.m) : by.get(k).title.en);
        if (said.mode) assert.equal(said.mode, p.mode, "the title is true");
      }
      if (!p.party) solo++;
      else assert.ok(p.mode >= people.length);
    }
  }
  assert.ok(six > 50 && forced > 20 && solo > 500, [six, forced, solo].join());
  const none = Plan.choose([{ key: "c:1", name: "a", title: { de: "x", en: "2v2 with the team" }, region: "eu", modes: { 2: { mmr: 1500 } }, six: null, mates: [{ key: "p1", name: "b", modes: { 2: { mmr: 1500 } } }] }], { rand: (s) => W.rng(s), collabs: "off", pairOk });
  assert.equal(none.plans.get("c:1").party, false, "the setting off: nobody streams together");
  assert.match(none.plans.get("c:1").title.text.en, /solo queue/);
});

test("party: a Champion II at 1200 with a Supersonic Legend at 2100 searches at 1950 to 2000", () => {
  const n = W.partyMmr([1200, 2100], R.mmrOfTier(R.CHAMP1, 2));
  assert.ok(n >= 1950 && n <= 2000, String(n));
  assert.ok(W.rankGap(1200, 2100, 3) > W.PARTY.ranks3, "and may not queue 3v3 as a pair");
});

// ------------------------------------------------------------------ with the real plugins

/** a Road to Pro career whose pros have followers, so that some of them stream; the clock is the test's own */
async function career(opts = {}) {
  const state = Lab.makeState();
  for (const p of state.players) if (p.id !== 1) p.followers = 60000 + p.id * 500;
  const lab = await Lab.start({ state, plugins: PLUGINS, ...opts });
  lab.watch = (a, q) => lab.kernel.invoke("stream-watch", a, q);
  lab.live = () => lab.kernel.services.get("creator-hub").streams(lab.state()).filter((x) => x.watch);
  lab.rk = () => lab.kernel.services.get("ranked").watch(lab.state());
  lab.sx = () => lab.kernel.services.get("road-to-pro").watch();
  return lab;
}
/** the hub's clock runs on by itself: a match has to take its time before it counts */
function clock(t) {
  const real = Date.now;
  let off = 0;
  Date.now = () => real() + off;
  t.after(() => (Date.now = real));
  return (s) => (off += s * 1000);
}
/** the next day with a stream like that */
function dayWith(lab, fits) {
  for (let i = 0; i < 60; i++) {
    const x = lab.live().find(fits);
    if (x) return x;
    lab.advance();
  }
  return assert.fail("no such stream in 60 days");
}
async function game(lab, x, pass) {
  const s = await lab.watch("start", { id: x.id });
  assert.ok(s.ok, JSON.stringify(s));
  pass(900);
  const f = await lab.watch("finish", { id: x.id, n: s.match.n });
  assert.ok(f.ok, JSON.stringify(f));
  return { s, f };
}
/** all that belongs to the user, as text */
const mine = (lab) => {
  const s = lab.state();
  const d = s.rlcCore.plugins.ranked.data;
  const { ranks, table, results, ...six } = lab.scene().six;
  const u = s.players.find((p) => p.isUser);
  return JSON.stringify([u, s.fixtures, s.inbox.length, s.pendingMatch, d.me, d.pending, six, lab.scene().rankedGamesPlayed, lab.scene().pacing]);
};

test("ranked: three games against others every time, the ladder moves, the user's career does not, then it is over for the day", async (t) => {
  const pass = clock(t);
  const lab = await career();
  t.after(() => lab.stop());
  const x = dayWith(lab, (y) => y.by.kind === "player" && y.watch.kind === "ranked" && !y.watch.party && y.watch.mode === 2);
  const key = x.watch.keys[0];
  const before = mine(lab);
  const start = lab.rk().of(lab.state(), key).modes[2].mmr;
  const met = new Set();
  let sum = 0;
  for (let n = 1; n <= 3; n++) {
    const board = new Map((await lab.ranked("leaderboard", { mode: 2, limit: 200 })).rows.map((r) => [r.key, r.mmr]));
    const { s, f } = await game(lab, x, pass);
    assert.equal(s.match.n, n);
    const others = s.match.people.filter((p) => p.key !== key);
    assert.equal(others.length, 3);
    for (const p of others) {
      assert.ok(!met.has(p.key), "nobody comes twice");
      assert.notEqual(p.id, 1, "never the user");
      if (p.kind !== "a") met.add(p.key), board.has(p.key) && assert.equal(p.mmr, board.get(p.key), "the MMR of the leaderboard");
    }
    const after = new Map((await lab.ranked("leaderboard", { mode: 2, limit: 200 })).rows.map((r) => [r.key, r.mmr]));
    const won = f.result.won === 0;
    for (const p of s.match.people) if (board.has(p.key) && after.has(p.key)) assert.equal(Math.sign(after.get(p.key) - board.get(p.key)), (p.team === 0) === won ? 1 : -1, `${p.name} goes the right way`);
    sum += f.change[key].delta;
    assert.equal(f.info.me.mmr, start + sum);
    assert.equal(f.done, n === 3);
    if (n === 3) assert.equal(f.message, "You can continue watching on the next in-game day");
  }
  const again = await lab.watch("start", { id: x.id });
  assert.equal(again.ok, false);
  assert.equal(again.done, true);
  assert.equal(again.error, "You can continue watching on the next in-game day");
  assert.equal((await lab.watch("info", { id: x.id })).state, "done");
  assert.equal(mine(lab), before, "nothing of the user moved");
  // the next day it goes on
  lab.advance();
  const next = lab.live()[0];
  assert.equal((await lab.watch("info", { id: next.id })).state, "ready");
});

test("ranked: a game that is left costs nothing, stays the same game, and cannot be hurried", async (t) => {
  const pass = clock(t);
  const lab = await career();
  t.after(() => lab.stop());
  const x = dayWith(lab, (y) => y.watch.kind === "ranked");
  const key = x.watch.keys[0];
  const mmr = () => lab.rk().of(lab.state(), key).modes[x.watch.mode].mmr;
  const was = mmr();
  const a = await lab.watch("start", { id: x.id });
  assert.equal((await lab.watch("finish", { id: x.id, n: 1 })).early, true, "not before it has been played");
  await lab.watch("leave", { group: a.info.group, n: 1, step: 6000 });
  const info = await lab.watch("info", { id: x.id });
  assert.equal(info.state, "open");
  assert.equal(info.games.length, 0, "nothing of the day is used up");
  assert.equal(mmr(), was);
  const b = await lab.watch("start", { id: x.id });
  assert.deepEqual([b.match.seed, b.match.step, b.match.n], [a.match.seed, 6000, 1], "the same match, from there on");
  assert.deepEqual(plain(b.match.people), plain(a.match.people));
  await lab.watch("leave", { group: a.info.group, n: 1, step: 10 });
  assert.equal((await lab.watch("start", { id: x.id })).match.step, 6000, "never back");
  // what the window saw is what counts
  const s = Sim.create(a.match);
  while (s.phase !== "done") s.step();
  pass(900);
  const f = await lab.watch("finish", { id: x.id, n: 1 });
  assert.deepEqual(plain(f.result.score), plain(Sim.resultOf(s).score));
  assert.equal((await lab.watch("finish", { id: x.id, n: 1 })).stale, true, "and only once");
  // a match over midnight is gone, and nobody lost by it
  const later = lab.live().find((y) => y.watch.id !== x.watch.id && y.watch.kind === "ranked");
  const c = await lab.watch("start", { id: later.id });
  lab.advance();
  pass(900);
  const g = await lab.watch("finish", { id: later.id, n: c.match.n });
  assert.equal(g.ok, false);
});

test("collab: one party on two streams: the same match, one limit, everybody's own change", async (t) => {
  const pass = clock(t);
  const lab = await career();
  t.after(() => lab.stop());
  const x = dayWith(lab, (y) => y.watch.kind === "ranked" && y.watch.party && y.watch.keys.length === 2 && y.watch.live.length === 1);
  const y = lab.live().find((z) => z.watch.keys[0] === x.watch.live[0]);
  assert.equal(y.watch.id, x.watch.id);
  // the button in the panel leads to the other channel
  const other = (await lab.watch("info", { id: x.id })).mates[0];
  assert.equal(other.live, true);
  assert.equal((other.kind === "c" ? "creator" : "player") + other.id, y.id);
  const a = await lab.watch("start", { id: x.id });
  const b = await lab.watch("start", { id: y.id });
  assert.equal(a.match.seed, b.match.seed);
  const party = a.match.people.filter((p) => p.party);
  assert.deepEqual(party.map((p) => p.key).sort(), [...x.watch.keys].sort());
  assert.ok(party.every((p) => p.team === 0));
  const two = party.map((p) => p.mmr);
  assert.equal(a.match.search, W.partyMmr(two, R.mmrOfTier(R.CHAMP1, x.watch.mode)));
  assert.equal((await lab.watch("info", { id: x.id })).search, a.match.search);
  pass(900);
  const f = await lab.watch("finish", { id: y.id, n: 1 });
  assert.ok(f.ok);
  // the lower one of a party wins more and loses less
  const low = two[0] <= two[1] ? party[0].key : party[1].key;
  const high = party.find((p) => p.key !== low).key;
  assert.ok(f.change[low].delta >= f.change[high].delta, JSON.stringify([two, f.change]));
  assert.equal((await lab.watch("info", { id: x.id })).games.length, 1, "it counts on both streams");
});

test("6Mans: one Bo5 at the real rank, points and wins in the ladder of that rank, nothing of the user's", async (t) => {
  const pass = clock(t);
  const lab = await career();
  t.after(() => lab.stop());
  const x = dayWith(lab, (y) => y.watch.kind === "six");
  const st = lab.state();
  const rank = lab.sx().of(st, x.watch.keys[0]).rank;
  const before = mine(lab);
  const table = plain(lab.scene().six.table || {});
  let f = null, first = null, n = 0;
  do {
    const g = await game(lab, x, pass);
    first ||= g.s.match.people;
    assert.deepEqual(plain(g.s.match.people), plain(first), "the same six for the whole series");
    assert.ok(first.every((p) => p.six === rank && p.points >= 600));
    f = g.f;
    n++;
    if (!f.done) assert.deepEqual(plain(lab.scene().six.table || {}), table, "it counts when the series is over");
  } while (!f.done && n < 9);
  assert.equal(Math.max(...f.series.score), 3);
  assert.ok(n >= 3 && n <= 5);
  assert.equal(new Set(first.map((p) => p.name)).size, 6);
  assert.ok(!first.some((p) => p.id === 1 || p.name === lab.scene().name));
  const won = f.series.won;
  const row = f.change[x.watch.keys[0]];
  assert.equal(row.delta, won ? 26 : -22);
  const rec = lab.scene().six.results[0];
  assert.equal(rec.rank, rank);
  assert.equal(rec.players.length, 6);
  assert.ok(rec.players.every((p) => !p.isUser && p.win === ((p.side === "blue") === won)));
  assert.equal(mine(lab), before, "the user's points, record and day limit are theirs");
  assert.equal((await lab.watch("start", { id: x.id })).done, true, "one series a day");
});

test("6Mans: nobody without a rank there, nobody from another region, no variety streamer", async (t) => {
  const lab = await career();
  t.after(() => lab.stop());
  const st = lab.state();
  const all = lab.kernel.career ? require("../core/data/creators.json").creators : [];
  for (const c of all) {
    const s = lab.sx().of(st, "c:" + c.id.toLowerCase());
    if (!s) continue;
    assert.equal(c.focus, "rl", c.name);
    assert.equal(c.region, "eu", c.name);
    const m = lab.rk().of(st, "c:" + c.id).modes;
    assert.equal(s.rank, SixMans.rankForMmr(Math.max(m[2].mmr, m[3].mmr)).id, `${c.name} plays at the rank of their MMR`);
  }
  assert.equal(lab.sx().of(st, "c:xqc"), null);
  assert.equal(lab.sx().of(st, "c:sunlesskhan"), null, "another region");
});

test("6Mans exists only on the Road to Pro: other careers stream Ranked only", async (t) => {
  const state = Lab.makeState();
  for (const p of state.players) p.followers = 90000;
  const lab = Lab.boot(Lab.fakeGame(state), { plugins: PLUGINS });
  t.after(() => lab.stop());
  let n = 0;
  for (let i = 0; i < 12; i++) {
    for (const x of lab.kernel.services.get("creator-hub").streams(lab.state())) if (x.watch) n++, assert.equal(x.watch.kind, "ranked");
    lab.advance();
  }
  assert.ok(n > 20);
});

test("creators stand on the leaderboard with what they won on stream, and it is theirs when the user meets them", async (t) => {
  const pass = clock(t);
  const lab = await career();
  t.after(() => lab.stop());
  const x = dayWith(lab, (y) => y.by.kind === "creator" && y.watch.kind === "ranked" && !y.watch.party);
  const key = x.watch.keys[0], mode = x.watch.mode;
  const was = lab.rk().of(lab.state(), key).modes[mode].mmr;
  const { f } = await game(lab, x, pass);
  const now = was + f.change[key].delta;
  assert.notEqual(now, was);
  const lb = await lab.ranked("leaderboard", { mode, limit: 200, search: x.by.name });
  const row = lb.rows.find((r) => r.key === key);
  assert.ok(row, "found by name");
  assert.equal(row.mmr, now);
  const p = await lab.ranked("profile", { key });
  assert.equal(p.modes[mode].mmr, now);
  assert.equal(p.modes[mode].games, 1);
  assert.equal(lab.rk().drift(lab.state().rlcCore.plugins.ranked.data, x.by.id, mode), f.change[key].delta);
});

test("the setting: watching without counting moves nothing", async (t) => {
  const pass = clock(t);
  const lab = await career();
  t.after(() => lab.stop());
  lab.kernel.settings.set("stream-watch", "count", false, lab.state());
  const x = dayWith(lab, (y) => y.watch.kind === "ranked");
  const world = lab.state().rlcCore.plugins.ranked.data.world;
  const before = JSON.stringify(world);
  const { f } = await game(lab, x, pass);
  assert.equal(f.change[x.watch.keys[0]].delta, 0);
  assert.equal(JSON.stringify(lab.state().rlcCore.plugins.ranked.data.world), before);
  assert.equal(f.info.counts, false);
  // a friend in the host's career watches too, and the host's leaderboards stay the host's
  lab.kernel.settings.set("stream-watch", "count", true, lab.state());
  const services = lab.kernel.services;
  const [has, get] = [services.has.bind(services), services.get.bind(services)];
  services.has = (n) => n === "together" || has(n);
  services.get = (n) => (n === "together" ? { role: () => "member" } : get(n));
  const y = lab.live().find((z) => z.watch.kind === "ranked" && z.watch.id !== x.watch.id);
  const g = await game(lab, y, pass);
  assert.equal(g.f.change[y.watch.keys[0]].delta, 0);
  assert.deepEqual([g.f.info.counts, g.f.info.guest], [false, true]);
  assert.equal(JSON.stringify(lab.state().rlcCore.plugins.ranked.data.world), before);
});

test("a save keeps an open match: closed and loaded again it goes on where it was", async (t) => {
  const lab = await career();
  const x = dayWith(lab, (y) => y.watch.kind === "ranked");
  const a = await lab.watch("start", { id: x.id });
  await lab.watch("leave", { group: a.info.group, n: 1, step: 4321 });
  const again = Lab.reload(lab, { plugins: PLUGINS });
  t.after(() => again.stop());
  const b = await again.kernel.invoke("stream-watch", "start", { id: x.id });
  assert.deepEqual([b.match.seed, b.match.step], [a.match.seed, 4321]);
});

test("the chat answers to what happens, with names", async (t) => {
  const lab = await career();
  t.after(() => lab.stop());
  for (const trigger of ["goalFor", "goalAgainst", "otWinner", "save", "win", "seriesWin"]) {
    const r = await lab.watch("chat", { id: "x", trigger, name: "Somebody", viewers: 5000, vars: {} });
    assert.ok(r.lines.length >= 1, trigger);
    assert.ok(r.lines.every((l) => l.name && l.text && !/\{\w+\}/.test(l.text)), JSON.stringify(r.lines));
  }
});

// ------------------------------------------------------------------ the window

test("window: the button, the note at the end of the day, and nothing left behind", async () => {
  const seen = [];
  const heard = new Map();
  const had = global.window;
  global.window = { addEventListener: (n, f) => heard.set(f, n), removeEventListener: (n, f) => heard.delete(f) };
  let info = { ok: true, id: "creatorx", group: "c:x", key: "c:x", name: "X", title: "T", viewers: 100, kind: "ranked", mode: 2, party: false, talk: false, me: { key: "c:x", kind: "c", id: "x", name: "X", mmr: 1500, tier: 18, div: 2, delta: 0, w: 0, l: 0 }, mates: [], search: null, games: [], wins: [0, 0], of: 3, state: "ready", counts: true };
  const win = loadWindow(DIR, { language: "en", invoke: async (name) => (seen.push(name), name === "info" ? info : { ok: false }) });
  try {
    const open = (over) => {
      info = { ...info, ...over };
      return win.ctx.streamPlayer({ id: "creatorx", name: "X", preview: () => win.ctx.dom.h("i"), say() {}, go() {} });
    };
    const p = open({});
    await new Promise((r) => setTimeout(r, 5));
    assert.match(text(p.el), /Watch their stream/);
    assert.equal(byKey(p.el, "sw/go").length, 1);
    assert.match(text(p.panel), /Ranked 2v2.*Solo queue.*Game 1\/3/s);
    assert.match(text(p.panel), /1,500 MMR/);
    assert.equal(p.action("social", "keyboard"), false, "Tab is the hub's while nothing runs");
    p.close();
    const o = open({ state: "open" });
    await new Promise((r) => setTimeout(r, 5));
    assert.match(text(o.el), /Keep watching/);
    o.close();
    const d = open({ state: "done", games: [{ won: true }, { won: false }, { won: true }], me: { ...info.me, delta: 9, w: 2, l: 1 } });
    await new Promise((r) => setTimeout(r, 5));
    assert.match(text(d.el), /You can continue watching on the next in-game day/);
    assert.match(text(d.el), /\+9 MMR/);
    assert.equal(byKey(d.el, "sw/go").length, 0);
    d.close();
    assert.ok(seen.every((n) => n === "info"), "nothing is started or saved by looking");
    assert.equal(heard.size, 0, "every key listener is gone");
  } finally {
    global.window = had;
    win.restore();
  }
});

test("plugin: the check has nothing to say, and Russian has the exact words", () => {
  const r = checkPlugin(DIR);
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  const ru = JSON.parse(fs.readFileSync(path.join(DIR, "..", "lang-ru", "ru.json"), "utf8")).core;
  assert.equal(ru["You can continue watching on the next in-game day"], "Продолжить просмотр можно только в следующий игровой день");
  assert.equal(ru["Watch their stream"], "Смотреть стрим");
  for (const f of ["scene.js", "player.js", "ui.js", "sound.js"]) assert.doesNotMatch(fs.readFileSync(path.join(DIR, f), "utf8"), /innerHTML|insertAdjacentHTML/, f);
});
