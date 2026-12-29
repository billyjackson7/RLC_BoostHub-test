"use strict";

// Transfer market of the other clubs (issues 147, 148): who moves where, their money, new organisations. The game's own
// functions are stood in for here; with the real engine it was measured over whole careers (docs/transfer-market.md).

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { GameAdapter } = require("../core/game/adapter");
const { tempDir } = require("./fixtures/temp");
const M = require("../core/plugins/transfer-market/market");
const books = require("../core/plugins/transfer-market/books");
const orgs = require("../core/plugins/transfer-market/orgs");
const C = require("../core/plugins/editor/clubs");
const { crestSpec } = require("../core/plugins/world-plus/lib/crest");

const PLUGINS = path.join(__dirname, "..", "core", "plugins");

/** a chance generator that is the same every time */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** 14 clubs in eu, na and sam, four players each, 90 free agents; the user manages club 5 (eu) */
function world(over = {}) {
  const state = { mode: "manager", season: 3, startDate: "2026-10-01", currentDate: "2028-10-02", userTeamId: 5, userRegion: "eu", userPlayerId: null, regions: ["eu", "na", "sam"].map((id) => ({ id, name: id })), teams: [], players: [], ranking: {}, splitRanking: {}, events: [], fixtures: [], offersOut: [], offersIn: [], news: [], ...over };
  let pid = 1;
  const player = (teamId, rating, home, age = 21) => {
    const p = { id: pid, name: `P${pid++}`, teamId, rating, potential: rating, age, peakAge: 23, wage: rating * 10, contractSeasons: 2, home, retired: false, followers: 1000 };
    state.players.push(p);
    return p;
  };
  ["eu", "na", "sam"].forEach((region, r) => {
    for (let i = 0; i < 14; i++) {
      const id = r * 14 + i;
      const top = (region === "sam" ? 82 : 90) - i * 1.5;
      const ids = [0, 1, 3, 8].map((d) => player(id, Math.round(top - d), region).id);
      state.teams.push({ id, name: `Club ${id}`, region, abbrev: `C${id}`, colors: ["#111111", "#eeeeee"], playerIds: ids, lineup: ids.slice(0, 3), budget: 400000, wageBudget: 4500, followers: 1000 * (20 - i), manager: { name: "M" } });
      state.ranking[id] = 200 - i * 10;
    }
    for (let i = 0; i < 30; i++) player(-1, 60 + (i % 22), region, 17 + (i % 8));
  });
  return state;
}

/** the game's functions, as they behave */
function game(over = {}) {
  const moves = [];
  const g = {
    moves,
    win: { open: true, kind: "off-season", closesOn: null },
    key: (s) => (g.win.open ? `${s.season}:${g.win.kind}` : null),
    window: () => g.win,
    size: (s, t, strength) => Math.max(40000, (strength - 60) * 15000),
    home: (s, p) => p.home || null,
    value: (s, p) => Math.max(2000, (p.rating - 55) ** 2 * 150),
    wage: (s, p) => p.rating * 10,
    round: (s, v) => Math.round(v / 100) * 100,
    roundWage: (s, v) => Math.round(v / 50) * 50,
    scale: () => 1,
    block: () => null,
    settling: (s, p) => p.signedDate === s.currentDate,
    manages: (s, t) => t.id !== s.userTeamId && !t.rlcClosed,
    score: (p) => p.rating,
    budget: (s, level) => (level - 60) * 15000,
    big: () => false,
    people: () => new Set(),
    own: () => () => false,
    transfer(s, p, from, to, fee, seasons, wage) {
      moves.push({ p, from, to, fee });
      if (from) {
        from.playerIds = from.playerIds.filter((id) => id !== p.id);
        from.budget += fee;
      }
      if (to) {
        to.playerIds.push(p.id);
        to.budget -= fee;
        p.signedDate = s.currentDate;
        p.contractSeasons = seasons;
        p.wage = wage;
      }
      p.teamId = to ? to.id : -1;
    },
    parts: {
      max: 7,
      make: () => null,
      manager: () => ({ name: "New" }),
      crest: () => "custom:crest",
      wageFor: (p) => p.rating * 10,
      transfer: (s, p, from, to, seasons, wage) => g.transfer(s, p, from, to, 0, seasons, wage),
    },
    ...over,
  };
  return g;
}
const next = (s) => (s.currentDate = new Date(Date.parse(s.currentDate) + 864e5).toISOString().slice(0, 10));
/** a whole window, day by day */
function windowOf(state, data, g, rand, days = 24) {
  for (let i = 0; i < days; i++, next(state)) M.day(new M.World(state), data, g, rand);
}

test("transfer market: a move abroad needs a reason, a smaller region gets nobody good", () => {
  const s = world();
  const g = game();
  const w = new M.World(s);
  const club = (region, i) => s.teams.filter((t) => t.region === region)[i];
  const of = (t, n) => w.info(t).squad[n];
  assert.equal(M.wouldGo(w, g, of(club("eu", 9), 0), club("eu", 1)), "home", "inside the region: the game's own rules");
  for (let i = 0; i < 14; i++) for (let k = 0; k < 14; k++) assert.equal(M.wouldGo(w, g, of(club("eu", i), 0), club("sam", k)), null, "a starter of Europe does not go to South America");
  const free = s.players.filter((p) => p.teamId === -1 && p.home === "na" && p.rating >= w.mid("na") - 4);
  assert.ok(free.length > 3);
  for (const p of free) assert.equal(M.wouldGo(w, g, p, club("sam", 13)), null, "nor somebody without a club who is good enough at home");
  const talent = of(club("sam", 5), 0);
  assert.equal(M.wouldGo(w, g, talent, club("eu", 0)), null, "not to sit on the bench at 21");
  talent.age = 18;
  assert.equal(M.wouldGo(w, g, talent, club("eu", 0)), "stronger");
  assert.equal(M.wouldGo(w, g, of(club("eu", 0), 0), club("na", 9)), null, "no reason: weaker, no more wage, he plays");
  const cheap = of(club("eu", 3), 0);
  cheap.wage = 300;
  assert.equal(M.wouldGo(w, g, cheap, club("na", 4)), "wage");
  const abroad = { ...of(club("eu", 3), 0), id: 9999, teamId: club("sam", 0).id, home: "eu" };
  assert.equal(M.wouldGo(w, g, abroad, club("eu", 12)), "home", "back home at any time");
});

test("transfer market: a disappointing club changes more than one that did well", () => {
  const n = { good: 0, bad: 0 };
  const many = { good: 0, bad: 0 };
  for (let seed = 1; seed < 40; seed++) {
    const s = world();
    // club 1 far below its line-up, club 12 far above
    s.ranking[1] = 1;
    s.ranking[12] = 999;
    const w = new M.World(s);
    const how = M.moods(w);
    assert.equal(how.get(1), "bad");
    assert.equal(how.get(12), "good");
    const data = { wants: {}, seen: true };
    M.plan(w, game(), data, "off-season", rng(seed * 7919));
    assert.equal(data.wants[5], undefined, "never for the user's club");
    for (const t of w.clubs) {
      const k = how.get(t.id);
      if (n[k] === undefined) continue;
      many[k]++;
      n[k] += data.wants[t.id] || 0;
    }
  }
  assert.ok(n.bad / many.bad > 2.5 * (n.good / many.good), `${n.bad / many.bad} against ${n.good / many.good}`);
});

test("transfer market: the user's club, the user, co-op friends and players in talks are left alone", () => {
  for (let seed = 1; seed < 12; seed++) {
    const s = world();
    const lives = s.players.find((p) => p.teamId === 6);
    const g = game({ people: () => new Set([lives.id]) });
    const mine = s.teams[5];
    const before = mine.playerIds.slice();
    const budget = mine.budget;
    const friend = s.players.find((p) => p.teamId === 7);
    friend.rlcCoop = "friend";
    const talks = s.players.find((p) => p.teamId === 8);
    s.offersOut = [{ playerId: talks.id, status: "pending" }];
    const scouted = s.players.find((p) => p.teamId === 9);
    s.scouts = { jobs: [{ playerId: scouted.id }] };
    const real = g.transfer;
    g.transfer = (st, p, from, ...rest) => {
      real(st, p, from, ...rest);
      if (from) assert.ok(from.playerIds.length >= 3, `${from.name} is left with ${from.playerIds.length}`);
    };
    windowOf(s, { wants: {}, seen: true }, g, rng(seed));
    assert.ok(g.moves.length > 5, `${g.moves.length} moves`);
    assert.deepEqual(mine.playerIds, before);
    assert.equal(mine.budget, budget);
    for (const p of [friend, talks, scouted, lives]) assert.ok(!g.moves.some((m) => m.p === p), p.name);
  }
});

test("transfer market: a year of windows sends no good player to a smaller region, and brings talents to the big ones", () => {
  let up = 0;
  for (let seed = 1; seed < 25; seed++) {
    const s = world();
    const g = game();
    for (const p of s.players) if (p.home === "sam" && p.id % 2) p.age = 18;
    const mid = new M.World(s).mid("eu");
    const real = g.transfer;
    g.transfer = (st, p, from, to, ...rest) => {
      const was = from ? from.region : p.home;
      if (to && to.region === "sam" && was !== "sam" && p.home !== "sam") assert.ok(p.rating < mid - 3, `${p.rating} from ${was} to sam`);
      if (to && to.region !== "sam" && was === "sam") up++;
      real(st, p, from, to, ...rest);
    };
    windowOf(s, { wants: {}, seen: true }, g, rng(seed * 6133));
  }
  assert.ok(up > 3, `${up} talents`);
});

test("transfer market: a prospect from abroad comes as the fourth man, the starters stay", () => {
  let n = 0;
  for (let seed = 1; seed < 60 && n < 3; seed++) {
    const s = world();
    for (const p of s.players) if (p.home === "sam" && p.teamId >= 0) Object.assign(p, { age: 18, potential: 95 });
    const g = game();
    const real = g.transfer;
    g.transfer = (st, p, from, to, ...rest) => {
      const line = to ? new M.World(st).info(to).line.slice() : [];
      const strong = to && to.region !== "sam" && from && from.region === "sam" && p.rating < line[2].rating - 3;
      real(st, p, from, to, ...rest);
      if (strong) n++, assert.deepEqual(new M.World(st).info(to).line, line);
    };
    windowOf(s, { wants: {}, seen: true }, g, rng(seed * 2741));
    for (const t of s.teams) assert.ok(t.playerIds.length >= 3 && t.playerIds.length <= 6);
  }
  assert.ok(n >= 3, `${n} prospects`);
});

test("transfer market: squads stay whole and nobody spends money he does not have, over many windows", () => {
  const s = world();
  const g = game();
  const data = { wants: {}, seen: true };
  const rand = rng(5);
  for (const t of s.teams) if (t.id % 3 === 0) t.budget = 1500; // some have next to nothing
  for (let y = 0; y < 12; y++) {
    g.win = { open: true, kind: "off-season", closesOn: null };
    windowOf(s, data, g, rand);
    s.season++;
    // (the base game fills a squad up to four)
    for (const t of s.teams) while (t.playerIds.length < 4 && t.id !== 5) g.transfer(s, s.players.find((p) => p.teamId === -1), null, t, 0, 1, 700);
    g.win = { open: true, kind: "pre-season", closesOn: null };
    windowOf(s, data, g, rand, 5);
    for (const t of s.teams) {
      assert.ok(t.playerIds.length >= 3 && t.playerIds.length <= 7, `${t.name}: ${t.playerIds.length}`);
      assert.ok(t.budget >= 0, `${t.name}: ${t.budget}`);
      for (const id of t.playerIds) assert.equal(s.players.find((p) => p.id === id).teamId, t.id);
    }
  }
  assert.ok(g.moves.filter((m) => m.from && m.to).length > 40);
});

test("transfer market: one summer is one decision, and the first window of a career is a gentle one", () => {
  const s = world();
  const g = game();
  const data = { wants: {}, seen: true };
  M.day(new M.World(s), data, g, rng(3));
  assert.equal(data.summer, 3);
  data.wants = {};
  assert.ok(M.quiet(data, g.key(s)), "nothing left: the day costs nothing");
  s.season = 4;
  assert.ok(!M.quiet(data, g.key(s)), "a new window");
  g.win = { open: true, kind: "pre-season", closesOn: "2028-11-05" };
  M.day(new M.World(s), data, g, rng(3));
  assert.deepEqual(data.wants, {}, "decided in the off-season already");
  const count = (seen) => {
    let n = 0;
    for (let seed = 1; seed < 20; seed++) {
      const d = { wants: {}, seen };
      M.plan(new M.World(world()), g, d, "pre-season", rng(seed * 31));
      n += Object.values(d.wants).reduce((a, b) => a + b, 0);
    }
    return n;
  };
  assert.ok(count(false) < count(true) * 0.6);
});

test("transfer market: money above a comfortable balance is used bit by bit, a small club is left alone", () => {
  const s = world();
  const g = game();
  const data = { book: Object.fromEntries(s.teams.map((t) => [t.id, [300000, 0]])) };
  const rich = s.teams[2], poor = s.teams[13];
  rich.budget = 6000000;
  poor.budget = 20000;
  data.book[2] = [6000000, 0];
  data.book[13] = [30000, 0];
  const wages = (t) => t.playerIds.reduce((n, id) => n + s.players.find((p) => p.id === id).wage, 0);
  const before = wages(rich);
  const w = new M.World(s);
  const enough = books.comfort(s, g, rich, w.info(rich).strength);
  const built = books.summer(w, data, g);
  assert.ok(rich.budget < 6000000 && rich.budget > 6000000 - (6000000 - enough) * books.USE - 5000, `${rich.budget}`);
  assert.ok(wages(rich) > before, "better wages");
  assert.ok(built.some((b) => b.team === rich && b.level === 1));
  assert.equal(poor.budget, 20000);
  assert.equal(s.teams[5].budget, 400000, "the user's money is the user's");
  for (let i = 0; i < 40; i++) books.summer(new M.World(s), data, g);
  assert.ok(rich.budget >= enough * 0.99 && rich.budget < enough * 1.3, "it ends at a comfortable balance, not at nothing");
  // what a season brought in is shared with the squad; transfer fees are not income
  const t = s.teams[4];
  data.book[4] = [300000, 0];
  t.budget = 300000 + 100000 + 50000;
  books.fee(data, t, null, 50000);
  books.summer(new M.World(s), data, g);
  assert.ok(Math.abs(data.book[4][0] - (450000 - 100000 * books.SHARE)) < 60000 && t.budget >= 300000);
});

test("transfer market: new organisations buy a team or come in for a club that stops", () => {
  const kinds = new Set();
  for (let seed = 1; seed < 15; seed++) {
    const s = world();
    const g = game();
    const own = s.teams[10];
    g.own = () => (t) => t === own;
    const data = { orgs: {}, book: Object.fromEntries(s.teams.map((t) => [t.id, [t.budget, 0]])) };
    const w = new M.World(s);
    const out = orgs.summer(w, data, g, M.moods(w), rng(seed * 104729));
    for (const c of out) {
      kinds.add(c.kind);
      assert.ok(c.old.rlcClosed && c.old.playerIds.length === 0 && c.old.name === c.from, "the old club keeps its name for old matches");
      assert.ok(c.old !== own && c.old.id !== s.userTeamId);
      assert.equal(c.team.playerIds.length >= 3, true);
      assert.ok(orgs.LIST.some((o) => o.name === c.team.name && o.region === c.team.region));
      assert.ok(c.team.budget > 0 && data.orgs[c.team.id].t === c.size);
      assert.deepEqual(c.team.colors, orgs.LIST.find((o) => o.name === c.team.name).colors || crestSpec(c.team.name).colors, "colours of its own, not everybody's blue and yellow");
      if (c.kind === "bought") {
        assert.equal(c.old.rlcClosed.by, c.team.id);
        assert.ok(s.ranking[c.old.id] > 0 && s.ranking[c.team.id] == null, "the season that is over stays the old club's");
        assert.ok(c.team.playerIds.every((id) => g.moves.some((m) => m.p.id === id && m.from === c.old && m.to === c.team)), "straight from the old club to the new one");
      }
    }
    const points = Object.fromEntries(out.map((c) => [c.old.id, s.ranking[c.old.id]]));
    orgs.newSeason(s, data);
    for (const c of out) assert.deepEqual([s.ranking[c.old.id], s.ranking[c.team.id]], [undefined, c.kind === "bought" ? points[c.old.id] : undefined], "seeded by them in the new one");
    assert.equal(data.ended, undefined);
    for (const r of ["eu", "na", "sam"]) assert.equal(s.teams.filter((t) => C.isOpen(t) && t.region === r).length, 14, "as many clubs as before");
    assert.equal(new Set(s.teams.filter(C.isOpen).map((t) => t.name)).size, 42);
  }
  assert.deepEqual([...kinds].sort(), ["bought", "closed"]);
});

test("transfer market: a big organisation gets no weak team, a small one no stars", () => {
  const s = world();
  const first = orgs.pickOrg(s, "eu", [3, 2]);
  assert.equal(first.size, 3);
  s.teams[0].name = first.name;
  assert.notEqual(orgs.pickOrg(s, "eu", [3]).name, first.name, "nobody twice");
  assert.equal(orgs.pickOrg(s, "xx", [1, 2, 3]), null);
  // switched off in World plus (the legendary teams): they do not come in, and every region still has somebody
  const off = new Set(require("../core/plugins/world-plus/packs/rl-legendary-teams.json").orgs.map((o) => o.name));
  for (const r of Object.keys(M.TIER)) {
    const o = orgs.pickOrg(s, r, [3, 2, 1], off);
    assert.ok(o && !off.has(o.name), r);
  }
  for (let seed = 1; seed < 15; seed++) {
    const x = world();
    const w = new M.World(x);
    const mid = w.mid("eu");
    for (const c of orgs.summer(w, { orgs: {} }, game(), M.moods(w), rng(seed * 31337))) {
      const best = Math.max(...c.team.playerIds.map((id) => x.players.find((p) => p.id === id).rating));
      if (c.size === 3) assert.ok(new M.World(x).info(c.team).strength >= 78);
      if (c.kind === "closed" && c.size === 1) assert.ok(best <= mid + 1);
    }
  }
});

test("transfer market: a known big organisation is not swallowed by a small one, nor a rich club by a poorer one", () => {
  let n = 0;
  for (let seed = 1; seed < 60; seed++) {
    const s = world();
    const big = orgs.LIST.filter((o) => o.size === 3 && o.region === "eu");
    const mid = orgs.LIST.filter((o) => o.size === 2 && o.region === "na");
    s.teams.filter((t) => t.region === "eu" && t.id !== 5).forEach((t, i) => i < big.length && (t.name = big[i].name));
    s.teams.filter((t) => t.region === "na").forEach((t, i) => i < mid.length && (t.name = mid[i].name));
    const rich = s.teams.filter((t) => t.region === "sam" && t.id % 2);
    for (const t of rich) t.budget = 5e6;
    for (const t of s.teams) if (!rich.includes(t)) t.budget = 60000;
    const g = game();
    const w = new M.World(s);
    for (const c of orgs.summer(w, { orgs: {} }, g, M.moods(w), rng(seed * 7907))) {
      n++;
      assert.ok(c.size > orgs.sizeOf({ name: c.from }), `${c.team.name} (${c.size}) for ${c.from}`);
      if (c.kind === "bought") assert.ok(!rich.some((t) => t.name === c.from), `${c.from} is richer`);
    }
  }
  assert.ok(n > 40, `${n}`);
});

test("transfer market: the players' list in order, nobody lost, the array itself stays", () => {
  const s = world();
  s.players[3].retired = true;
  const list = s.players;
  const ids = list.map((p) => p.id).sort((a, b) => a - b);
  M.order(new M.World(s));
  assert.equal(s.players, list);
  assert.deepEqual(list.map((p) => p.id).sort((a, b) => a - b), ids);
  assert.ok(list.slice(0, 4).every((p) => p.teamId === s.userTeamId), "the user's club first");
  const at = (f) => list.map((p, i) => (f(p) ? i : -1)).filter((i) => i >= 0);
  assert.ok(Math.max(...at((p) => p.teamId >= 0 && !p.retired)) < Math.min(...at((p) => p.teamId === -1)), "free agents behind the clubs' players");
  assert.equal(list.at(-1).retired, true);
});

test("transfer market: the list of organisations is sound", () => {
  const names = orgs.LIST.map((o) => o.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
  for (const o of orgs.LIST) {
    assert.ok(o.name.length >= 2 && o.name.length <= 32 && M.TIER[o.region] && [1, 2, 3].includes(o.size), o.name);
    assert.ok(!o.logo, "no logos");
    if (o.colors) assert.ok(o.colors.length === 2 && o.colors.every((c) => /^#[0-9a-f]{6}$/i.test(c)), o.name);
  }
  for (const r of Object.keys(M.TIER)) assert.ok(orgs.LIST.filter((o) => o.region === r).length >= 8, r);
});

// ------------------------------------------------------------------ hung into the game

/** a kernel with the plugin and a stand-in for the game's league.js */
function hub(state, o = {}) {
  const calls = [];
  const mails = [];
  const box = {
    state,
    transferWindow: () => ({ open: true, kind: "off-season", closesOn: null }),
    windowKey: (s) => `${s.season}:off-season`,
    completeTransfer: (s, p, from, to, fee) => (calls.push([p.id, from && from.id, to && to.id]), game().transfer(s, p, from, to, fee, 1, p.wage)),
    aiManages: (s, t) => t.id !== s.userTeamId,
    playerValue: () => 5000,
    wageFor: (p) => p.rating * 10,
    homeOf: (s, p) => p.home,
    residencyBlock: () => null,
    roundFee: (s, v) => Math.round(v),
    roundWage: (s, v) => Math.round(v),
    clubSize: () => 100000,
    justSigned: () => false,
    freeAgentScore: (p) => p.rating,
    teamWages: (s, t) => 100 * t.playerIds.length,
    processWages: (s) => (s.currentDate.endsWith("-01") ? 0 : null),
    budgetForBaseline: () => 100000,
    realMoney: () => true,
    maybeAiTransfer: () => calls.push("own"),
    resolveTransferRequests: (s) => box.residencyBlock(s, s.teams[30], s.players[0]),
    bestFreeAgent: (s) => s.players.find((p) => p.teamId === -1),
    startNextSeason: (s) => ((s.season += 1), "line"),
    pushNews: () => null,
    newsTransfer: () => null,
    advance: () => null,
    pushInbox: (s, m) => (mails.push(m), (s.inbox = s.inbox || []).push(m)),
    isPlayerCareer: (s) => s.mode === "player",
    generateLeague: () => world(),
  };
  const scope = (code, value) => {
    const set = /^(\w+) = __v$/.exec(code);
    if (set) return (box[set[1]] = value);
    const get = /: (\w+)$/.exec(code);
    return get ? box[get[1]] : undefined;
  };
  const kernel = new Kernel({ coreVersion: "0.3.0", gameVersion: "0.2.0-beta.61", dataDir: o.dataDir || tempDir("rlc-market-"), logger: new Logger({ console: false }), pluginDirs: [{ path: PLUGINS, source: "builtin" }] });
  kernel.plugins.state.load().enabled = Object.fromEntries(require("fs").readdirSync(PLUGINS).map((id) => [id, id === "transfer-market" && !o.without]));
  new GameAdapter({ kernel, scopes: { league: scope, main: (code) => (/state/.test(code) ? box.state : undefined) }, engine: { generateLeague: box.generateLeague, advance: box.advance }, logger: new Logger({ console: false }).child("game") }).attach();
  kernel.start();
  if (o.together) kernel.services.provide("together", "test", { role: () => o.together, people: () => new Set() });
  const open = (s) => ((box.state = s), kernel.events.emit("game:career-loaded", { state: s }), s);
  if (o.without) return { kernel, box, calls, mails, open };
  assert.equal(kernel.plugins.records.get("transfer-market").status, "active", JSON.stringify(kernel.plugins.records.get("transfer-market").problems));
  return { kernel, box, calls, mails, open };
}
/** a career somebody begins now */
const begin = (h) => h.open(h.box.generateLeague({}));
const reload = (s) => JSON.parse(JSON.stringify(s));
/** how many moves the lively market makes in twenty days */
function lively(h, seed = 9) {
  h.box.state.season++; // a window of its own
  const n = h.calls.length;
  const rand = rng(seed);
  for (let i = 0; i < 20; i++, next(h.box.state)) h.box.maybeAiTransfer(h.box.state, rand);
  return h.calls.length - n - 20;
}

test("transfer market: in the game, lively and as before", () => {
  const h = hub(null);
  const { kernel, box, calls } = h;
  const s = begin(h);
  const rand = rng(9);
  for (let i = 0; i < 20; i++, next(s)) box.maybeAiTransfer(s, rand);
  assert.equal(calls.filter((c) => c === "own").length, 20, "the game's own market goes on");
  assert.ok(calls.length > 25, "and ours on top");
  // the game's AI sends a European starter to South America: not any more, but its import rule for the user stays
  assert.ok(box.resolveTransferRequests(s), "blocked");
  s.teams[20].budget = s.teams[5].budget = -9000;
  s.teams[20].wageBudget = 0;
  s.currentDate = "2028-10-31";
  box.processWages(s);
  assert.equal(s.teams[20].budget, -9000, "not pay day");
  s.currentDate = "2028-11-01";
  box.processWages(s);
  assert.deepEqual([s.teams[20].budget, s.teams[20].wageBudget], [0, 100 * s.teams[20].playerIds.length], "the owner pays");
  assert.equal(s.teams[5].budget, -9000, "the user's club is the user's");
  assert.equal(box.residencyBlock(s, s.teams[30], s.players[0]), null, "asked by the user's side: the game's answer");
  assert.equal(box.bestFreeAgent(s, s.teams[5]).teamId, -1, "the user's own club: the game's pick");
  assert.ok(box.bestFreeAgent(s, s.teams[41]).rating <= 82 - 13 * 1.5 + 8, "a small club gets somebody of its level");
  assert.equal(box.startNextSeason(s, rand), "line");
  assert.ok(s.rlcCore.plugins["transfer-market"].data.book[1], "the books are open");
  const gone = Object.assign(s.teams[13], { rlcClosed: { region: "eu" }, region: null, budget: 500 });
  box.startNextSeason(s, rand);
  assert.equal(gone.budget, 0, "a club that ended has no money");
  assert.ok(box.residencyBlock(s, gone, s.players[0]), "and signs nobody");
  assert.equal(box.aiManages(s, gone), false);

  kernel.settings.set("transfer-market", "mode", "before", s);
  const n = calls.length;
  for (let i = 0; i < 20; i++, next(s)) box.maybeAiTransfer(s, rand);
  assert.equal(calls.length, n + 20, "as before: the game's own market and nothing else");
  assert.equal(box.resolveTransferRequests(s), null);
  kernel.stop();
});

test("transfer market: a new career is lively, without a mail", () => {
  const h = hub(null);
  const s = begin(h);
  assert.equal(h.kernel.settings.get("transfer-market", "mode", s), "lively");
  assert.equal(h.kernel.settings.get("transfer-market", "orgs", s), true);
  assert.ok(lively(h) > 5);
  const again = h.open(reload(s));
  assert.ok(lively(h) > 5, "loaded again");
  assert.equal(h.kernel.settings.get("transfer-market", "mode", again), "lively");
  assert.deepEqual(h.mails, []);
  h.kernel.stop();
});

test("transfer market: a running career stays as it was and hears of it once, however often it loads", () => {
  const dataDir = tempDir("rlc-market-");
  let h = hub(null, { dataDir });
  const s = h.open(world());
  const before = JSON.stringify([s.teams, s.players]);
  assert.equal(h.mails.length, 1);
  assert.ok(/Transfer market of the other clubs/.test(h.mails[0].body) && h.mails[0].body.length < 300);
  assert.equal(h.kernel.settings.get("transfer-market", "mode", s), "before", "the page shows what counts");
  assert.equal(lively(h), 0);
  assert.equal(h.box.startNextSeason(s, rng(2)), "line");
  assert.equal(JSON.stringify([s.teams, s.players]), before, "nobody and nothing was touched");
  // twice the same save without playing on, then saved and loaded, in this start of the hub and in the next one
  h.open(s);
  h.open(reload(s));
  h.kernel.stop();
  h = hub(null, { dataDir });
  const later = h.open(reload(s));
  assert.equal(h.mails.length, 0);
  assert.equal(later.inbox.length, 1, "one mail in the save");
  assert.equal(lively(h), 0);
  // the player wants it: from now on, also after loading
  h.kernel.settings.set("transfer-market", "mode", "lively", later);
  h.kernel.settings.set("transfer-market", "orgs", false, later);
  assert.ok(lively(h) > 5);
  const chosen = h.open(reload(later));
  assert.equal(h.kernel.settings.get("transfer-market", "mode", chosen), "lively");
  assert.equal(h.kernel.settings.get("transfer-market", "orgs", chosen), false);
  assert.ok(lively(h) > 5);
  assert.equal(h.mails.length, 0);
  h.kernel.stop();
});

test("transfer market: a choice made before the plugin saw the career counts, and one in a new career too", () => {
  const h = hub(null);
  for (const mode of ["lively", "before"]) {
    const s = h.open({ ...world(), rlcCore: { v: 1, settings: { "transfer-market": { mode } }, plugins: {} } });
    assert.equal(h.kernel.settings.get("transfer-market", "mode", s), mode);
    assert.equal(lively(h) > 0, mode === "lively");
  }
  assert.deepEqual(h.mails, [], "who has chosen needs no mail");
  const s = begin(h);
  h.kernel.settings.set("transfer-market", "mode", "before", s);
  const again = h.open(reload(s));
  assert.equal(lively(h), 0);
  assert.equal(h.kernel.settings.get("transfer-market", "mode", again), "before");
  assert.deepEqual(h.mails, []);
  h.kernel.stop();
});

test("transfer market: a BoostHub without the plugin reads the save, and back again nothing is asked twice", () => {
  const now = hub(null);
  const fresh = reload(begin(now));
  const running = reload(now.open(world()));
  now.kernel.stop();
  const old = hub(null, { without: true });
  const seen = [fresh, running].map((s) => {
    const x = old.open(reload(s));
    for (let i = 0; i < 5; i++, next(x)) old.box.maybeAiTransfer(x, rng(1));
    return reload(x);
  });
  assert.deepEqual(seen.map((s) => s.rlcCore), [fresh.rlcCore, running.rlcCore], "it keeps what it does not know");
  assert.deepEqual(old.mails, []);
  old.kernel.stop();
  const back = hub(null);
  back.open(seen[0]);
  assert.ok(lively(back) > 5, "the new career is still lively");
  back.open(seen[1]);
  assert.equal(lively(back), 0, "the running one still as before");
  assert.deepEqual(back.mails, []);
  back.kernel.stop();
});

test("transfer market: in a career together the host's career decides, a friend's hub asks nobody", () => {
  const friend = hub(null, { together: "member" });
  const s = friend.open(world({ mode: "player" }));
  assert.equal(lively(friend), 0);
  assert.ok(!(s.rlcCore && s.rlcCore.plugins && s.rlcCore.plugins["transfer-market"]));
  assert.deepEqual(friend.mails, []);
  friend.kernel.stop();
  // its save says so before the link is up
  const early = hub(null, { together: null });
  early.kernel.services.provide("together", "test", { role: () => null, people: () => new Set() });
  early.open(world({ mode: "player", rlcCore: { v: 1, settings: {}, plugins: { together: { v: 1, data: { role: "member" } } } } }));
  assert.deepEqual([lively(early), early.mails.length], [0, 0]);
  early.kernel.stop();
  const host = hub(null, { together: "host" });
  host.open(world({ mode: "player" }));
  assert.deepEqual([lively(host), host.mails.length], [0, 1], "a running career of the host");
  begin(host);
  assert.ok(lively(host) > 5, "a new one");
  host.kernel.stop();
});

test("transfer market: RLCS History keeps its recorded rosters", () => {
  const { kernel, box, calls } = hub(world({ historical: { key: "2022" } }));
  for (let i = 0; i < 20; i++, next(box.state)) box.maybeAiTransfer(box.state, rng(4));
  assert.deepEqual(new Set(calls), new Set(["own"]));
  assert.ok(!(box.state.rlcCore && box.state.rlcCore.plugins && box.state.rlcCore.plugins["transfer-market"]), "nothing in its save");
  kernel.stop();
});
