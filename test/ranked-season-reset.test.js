"use strict";

// Ranked: the resets at a new season (setting "seasonReset"). Soft, the usual one, has to stay what it was in beta.30.
// Strong (issue 126) is a choice: in 2v2 and 3v3 nobody starts above about 1660; what hangs on the ladder (how strong
// the bots play, everybody's place, Road to Pro's scene) must not notice that the whole top is pulled together.
// docs/ranked-season-reset.md has the sources and the numbers.

const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../core/plugins/ranked/rating");
const W = require("../core/plugins/ranked/world");
const Lab = require("./fixtures/road-lab");

const rnd = W.rng("season pros");
const pros = [...Array(300).keys()].map((i) => ({ id: i + 1, name: "P" + i, rating: Math.round(R.clamp(60 + W.gauss(rnd) * 11, 46, 92)) }));
const proInfo = (id) => (pros[id - 1] ? { rating: pros[id - 1].rating, form: 0, cond: {} } : null);
/** the soft reset as v0.3.0-beta.30 has it */
function beta30(mmr, mode, top) {
  if (top === "real" && mode !== 1) return R.stretch(beta30(R.unstretch(mmr, mode, top), mode), mode, top);
  const a = mode === 1 ? 1110 : 1435;
  return mmr <= a ? Math.round(mmr) : Math.round(a + (mmr - a) * 0.8);
}

test("season reset, soft: the usual one is beta.30's, for everybody, and leaves nothing else behind", () => {
  for (const top of ["real", "compact"]) {
    for (const mode of R.MODES) for (let v = 0; v <= 3200; v++) assert.equal(R.softReset(v, mode, top), beta30(v, mode, top), `${mode} ${top} ${v}`);
    const w = W.seedWorld({ seed: "soft", size: "small", today: "2027-01-01", season: 1, pros, top });
    const rows = () => [...Object.values(w.pros).map((r) => [r, 0]), ...w.rnd.map((r) => [r, W.RND_HEAD])];
    const was = rows().map(([r, off]) => R.MODES.map((m) => W.modeOf(r, off, m)));
    assert.deepEqual(W.seasonReset(w, 2, {}), {});
    rows().forEach(([r, off], i) =>
      R.MODES.forEach((m, k) => {
        const [a, b] = [was[i][k], W.modeOf(r, off, m)];
        if (!a) return assert.equal(b, null);
        const mmr = beta30(a.mmr, m, top);
        assert.deepEqual(b, { mmr, u: Math.max(a.u, 0.6), peak: a.peak, prev: mmr, games: 0 });
      })
    );
    assert.equal(w.usual, undefined);
    assert.equal("usual" in W.pack(w), false);
    assert.equal(W.usualOf(w, 2), null);
  }
  const u = W.newUser();
  Object.assign(W.userMode(u, 2), { mmr: 1900, placed: 10 });
  W.userSeasonEnd(u, 1, {}, 10, {}, true, "real");
  assert.equal(u.modes[2].mmr, beta30(1900, 2, "real"));
  assert.equal("was" in u.modes[2], false);
});

test("season reset, strong: everybody's peak stays, and an older save gets the last season's best back (issue 173)", () => {
  const w = W.seedWorld({ seed: "peaks", size: "small", today: "2027-01-01", season: 1, pros, top: "real" });
  const board = (world) => new Map(W.ladder(world, 2).map((e) => [e.key, e]));
  const was = board(w);
  W.seasonReset(w, 2, {}, { strong: true });
  const now = board(w);
  for (const [key, e] of was) assert.equal(now.get(key).peak, Math.max(e.peak, now.get(key).mmr), key);
  assert.ok([...now.values()].some((e) => e.peak > e.mmr + 300));
  const again = W.unpack(JSON.parse(JSON.stringify(W.pack(w))));
  for (const [key, e] of board(again)) assert.equal(e.peak, now.get(key).peak, "and over the save");
  // as the version before left it: every peak at the MMR after the reset
  for (const r of Object.values(w.pros)) for (const m of R.MODES) if (W.modeOf(r, 0, m)) W.setMode(r, 0, m, { ...W.modeOf(r, 0, m), peak: 0 });
  for (const r of w.rnd) for (const m of R.MODES) if (W.modeOf(r, W.RND_HEAD, m)) W.setMode(r, W.RND_HEAD, m, { ...W.modeOf(r, W.RND_HEAD, m), peak: 0 });
  const old = JSON.parse(JSON.stringify(W.pack(w)));
  delete old.best;
  const back = board(W.unpack(old));
  for (const [key, mmr] of w.hall[1][2]) assert.equal(back.get(key).peak, Math.max(mmr, back.get(key).mmr), key);
  assert.equal(W.pack(W.unpack(old)).best, 1, "once");
});

test("season reset, strong: the rule per playlist, read from the rank table", () => {
  for (const mode of [2, 3]) {
    assert.equal(R.resetCap(mode), 1660);
    assert.equal(R.rankOf(R.resetCap(mode), mode).i, R.GC1 + 1, "Grand Champion II");
    for (const v of [1800, 1860, 1900, 2100, 2400, 2700]) assert.equal(R.strongReset(v, mode), 1660, `${v}`);
    // below the cap exactly the old rule, below Grand Champion nothing
    for (const v of [300, 900, 1200, 1435]) assert.equal(R.strongReset(v, mode), v);
    for (const v of [1436, 1500, 1600, 1700, 1715]) assert.equal(R.strongReset(v, mode), Math.round(1435 + (v - 1435) * 0.8));
    let last = 0;
    for (let v = 0; v <= 3000; v += 7) {
      const now = R.strongReset(v, mode);
      assert.ok(now >= last && now <= v, `${v}: nobody overtakes, nobody gains`);
      last = now;
    }
  }
  // 1v1: no number is known, the rule stays
  assert.equal(R.strongReset(1800, 1), 1662);
  assert.equal(R.strongReset(1000, 1), 1000);
  assert.equal(R.placementGain(1800, 1), 0);
  // the rank systems of earlier years have no strong reset
  for (const v of [1000, 1700, 1950, 2400]) assert.equal(R.strongReset(v, 2, "s10"), R.softReset(v, 2, "s10"));
  assert.equal(R.strongReset(1950, 2, "compact"), 1660);
  assert.equal(R.placementGain(2400, 2, "s10"), 0);
  // the placements of the others: more for the better one, nothing for whoever is no better than the rest at the cap
  assert.equal(R.placementGain(R.resetFrom(2), 2), 0);
  assert.ok(R.placementGain(2400, 2) > R.placementGain(2000, 2) && R.placementGain(2000, 2) > R.placementGain(1800, 2));
  assert.ok(R.placementGain(2700, 2) < 180);
});

let day = "2027-01-01";
const days = (w, n) => {
  for (let i = 0; i < n; i++) W.simulateDay(w, { today: (day = W.addDays(day, 1)), proInfo });
};
const at = (w, mode, n) => W.mmrs(w, mode)[n - 1];
const placeOf = (w, mode, mmr) => R.position(mmr, W.mmrs(w, mode), mode, { dense: W.denseOf(w), top: w.top, usual: W.usualOf(w, mode) || undefined });
const strength = (w, mode, mmr) => R.botRatingFor(mmr, mode, { mmr: at(w, mode, 5), rating: 90, usual: W.usualOf(w, mode) }, w.top);

test("season reset, strong: a world over two seasons: the top starts together, in order, and climbs back", () => {
  const w = W.seedWorld({ seed: "reset", size: "small", today: day, season: 1, pros, top: "real" });
  days(w, 60);
  assert.equal(W.usualOf(w, 2), null, "before the first reset every MMR is what it says");
  const old = W.ladder(w, 2);
  const mmrOf = (mode) => new Map(W.ladder(w, mode).map((e) => [e.key, e.mmr]));
  const [solo, duos] = [mmrOf(1), mmrOf(2)];
  const people = [900, 1300, 1500, 1600, 1700];
  const before = people.map((v) => ({ bots: strength(w, 2, v), place: placeOf(w, 2, v) }));
  const end = [10, 50, 100].map((n) => [at(w, 2, n), at(w, 3, n)]);
  W.seasonReset(w, 2, {}, { strong: true });

  // the hall keeps the season that is over
  assert.deepEqual(w.hall[1][2][0], [old[0].key, old[0].mmr]);
  // everybody: 1v1 by the rule as it was, 2v2 at the cap plus his placement matches
  for (const [k, v] of mmrOf(1)) assert.equal(v, R.softReset(solo.get(k), 1));
  for (const [k, v] of mmrOf(2)) {
    const was = duos.get(k);
    if (was < R.resetFrom(2)) assert.equal(v, R.strongReset(was, 2));
    else assert.ok(v >= 1640 && v <= 1850, `${was} -> ${v}`);
  }
  assert.ok(at(w, 2, 1) < 1860 && at(w, 3, 1) < 1868, "no Supersonic Legend on the first day");
  // the order holds: who led is in front
  const top = new Set(old.slice(0, 100).map((e) => e.key));
  assert.ok(W.ladder(w, 2).slice(0, 100).filter((e) => top.has(e.key)).length >= 75);
  // nobody below the cap meets stronger bots or gets another place because the top came down
  people.forEach((v, i) => {
    const now = R.strongReset(v, 2);
    // (a small world has few places between 1,500 and 1,750, so it is less exact there; the usual size: within 0.2)
    assert.ok(Math.abs(strength(w, 2, now) - before[i].bots) <= 2.5, `bots of ${v}: ${before[i].bots} -> ${strength(w, 2, now)}`);
    const p = placeOf(w, 2, now) / before[i].place;
    assert.ok(p > 0.75 && p < 1.35, `place of ${v}: ${before[i].place} -> ${placeOf(w, 2, now)}`);
  });
  // the save: the ladder before the reset goes with it
  const back = W.unpack(JSON.parse(JSON.stringify(W.pack(w))));
  assert.deepEqual(back.usual, w.usual);
  assert.ok(JSON.stringify(w.usual).length < 400);
  // a newcomer stands where his level is today, not above everybody
  const fresh = W.todayOf(w, 2, 2300);
  assert.ok(fresh > 1700 && fresh <= at(w, 2, 1), `${fresh}`);
  assert.ok(Math.abs(W.usualOf(w, 2)(fresh) - 2300) < 60);

  // two weeks later on the way, at the season's end as high as the last one
  const start = at(w, 2, 50);
  days(w, 14);
  const mid = at(w, 2, 50);
  assert.ok(mid > start + 60 && mid < end[1][0], `#50: ${start} -> ${mid}`);
  days(w, 76);
  [10, 50, 100].forEach((n, i) => {
    assert.ok(Math.abs(at(w, 2, n) - end[i][0]) < 150, `2v2 #${n}: ${end[i][0]} -> ${at(w, 2, n)}`);
    assert.ok(Math.abs(at(w, 3, n) - end[i][1]) < 80, `3v3 #${n}: ${end[i][1]} -> ${at(w, 3, n)}`);
  });
});

test("season reset, strong: seasons of a week do not wear the ladder down; without a reset nothing moves", () => {
  const w = W.seedWorld({ seed: "short", size: "small", today: day, season: 1, pros, top: "real" });
  days(w, 20);
  const was = strength(w, 2, 1300);
  for (let s = 2; s <= 7; s++) {
    W.seasonReset(w, s, {}, { strong: true });
    days(w, 7);
  }
  assert.ok(Math.abs(strength(w, 2, 1300) - was) < 3, `the bots of a Champion: ${was} -> ${strength(w, 2, 1300)}`);
  const keep = W.seedWorld({ seed: "keep", size: "small", today: day, season: 1, pros, top: "real" });
  const list = W.mmrs(keep, 2);
  W.seasonReset(keep, 2, {}, { reset: false });
  assert.deepEqual(W.mmrs(keep, 2), list);
  assert.equal(keep.usual, undefined);
  // a co-op friend starts like you: at the cap, his placement matches still to play
  const id = Number(W.ladder(keep, 2).find((e) => e.kind === "p").id);
  W.seasonReset(keep, 3, {}, { strong: true, people: new Set([id]) });
  const friend = W.statsOf(keep, "p" + id, 2);
  assert.deepEqual([friend.mmr, friend.games], [1660, 0]);
});

const ranked = (lab) => lab.state().rlcCore.plugins.ranked.data;

test("season reset, strong: a career over the season's end: you at 1660 with new placements, the old seasons as they were", async () => {
  const lab = await Lab.start({ date: "2026-12-01" });
  try {
    lab.advance(1);
    const svc = lab.kernel.services.get("ranked");
    lab.kernel.settings.set("ranked", "seasonReset", "strong");
    svc.setUserMmr(1, 1300);
    svc.setUserMmr(2, 1950);
    svc.setUserMmr(3, 1650);
    const played = [{ s: 0, m: { 2: [2001, 2050, 21, 90, 40, 30] }, rewards: [], level: 6 }];
    ranked(lab).me.seasons = JSON.parse(JSON.stringify(played));
    lab.advance(1);
    assert.equal(lab.scene().mmr2, 1950);
    assert.equal(lab.scene().mmrNow, undefined, "outside of a reset there is one number");
    lab.advance(11); // 14 December 2026: the next season
    const me = ranked(lab).me;
    assert.equal(ranked(lab).season.n, 2);
    assert.deepEqual([1, 2, 3].map((m) => me.modes[m].mmr), [R.softReset(1300, 1), 1660, R.strongReset(1650, 3)]);
    assert.deepEqual([1, 2, 3].map((m) => me.modes[m].placed), [0, 0, 0], "placement matches again");
    assert.equal(me.modes[2].peak >= 1950, true, "the career's best stays");
    assert.deepEqual(me.seasons[0].m[2].slice(0, 1), [1950], "the season ends with the MMR it had");
    assert.deepEqual(JSON.parse(JSON.stringify(me.seasons[1])), played[0], "a season from before is not touched");
    assert.ok(lab.state().inbox.some((m) => /strong reset|starken Reset/.test(m.body || m.text || "")), "the mail says how the new one starts");
    // the scene takes you for what you are, the page shows Ranked's number
    const r = lab.scene();
    assert.ok(r.mmr2 >= 1940 && r.mmr2 <= 2010, `scene: ${r.mmr2}`);
    const v = await lab.view();
    assert.equal(v.scene.mmr2, 1660);
    assert.equal(r.peak2 >= 1950 && r.peak2 < 2010, true, "no peak nobody ever had");
    // the placements, simulated on the Ranked page
    for (let i = 0; i < 40 && ranked(lab).me.modes[2].placed < 10; i++) {
      await lab.ranked("queue", { mode: 2 });
      const p = await lab.ranked("play", { how: "sim" });
      if (p.error) lab.advance(1); // five simulated games a day
    }
    const m = ranked(lab).me.modes[2];
    assert.ok(m.placed >= 10, `placed ${m.placed}`);
    assert.ok(m.mmr > 1450 && m.mmr < 1900, `after ten placements: ${m.mmr}`);
    const s = svc.standing().find((x) => x.mode === 2);
    assert.ok(s.pos > 1, `no #1 of the world by being early: #${s.pos}`);
  } finally {
    lab.stop();
  }
});

test("season reset: the setting counts from the next season on, each way, and nothing is recalculated", async () => {
  const lab = await Lab.start({ date: "2026-12-10" });
  try {
    lab.advance(1);
    const svc = lab.kernel.services.get("ranked"), set = (v) => lab.kernel.settings.set("ranked", "seasonReset", v);
    const day = (d) => {
      lab.state().currentDate = d;
      lab.advance(1);
    };
    const now = () => ranked(lab).me.modes[2].mmr;
    const def = lab.kernel.settings.describe(lab.state()).find((o) => o.owner === "ranked").settings.find((x) => x.key === "seasonReset");
    assert.deepEqual([def.default, def.options.map((o) => o.value)], ["soft", ["soft", "strong", "none"]]);
    svc.setUserMmr(2, 1950);
    day("2026-12-13"); // soft: nobody chose anything
    assert.deepEqual([ranked(lab).season.n, now(), ranked(lab).world.usual], [2, beta30(1950, 2, "real"), undefined]);
    // the choice alone moves nothing
    const before = JSON.stringify(ranked(lab).world);
    set("strong");
    assert.equal(now(), beta30(1950, 2, "real"));
    assert.equal(JSON.stringify(ranked(lab).world), before);
    svc.setUserMmr(2, 1950);
    day("2027-03-31");
    assert.deepEqual([ranked(lab).season.n, now()], [3, 1660]);
    assert.ok(ranked(lab).world.usual);
    // back to soft in the middle of the climb: the save loads, the climb goes on, the next season is the old one
    set("soft");
    const again = Lab.reload(lab);
    assert.ok(ranked(again).world.usual);
    again.advance(6);
    again.kernel.services.get("ranked").setUserMmr(2, 1900);
    for (let i = 0; i < 6; i++) again.advance(1, 14); // to the end of June, the world plays along
    again.state().currentDate = "2027-06-30";
    again.advance(1);
    assert.equal(ranked(again).season.n, 4);
    assert.equal(ranked(again).me.modes[2].mmr, beta30(1900, 2, "real"));
    assert.equal(ranked(again).world.usual, undefined, "a season later nothing of the strong reset is left");
    // and none
    again.kernel.settings.set("ranked", "seasonReset", "none");
    again.kernel.services.get("ranked").setUserMmr(2, 1900);
    again.state().currentDate = "2027-09-30";
    again.advance(1);
    assert.deepEqual([ranked(again).season.n, ranked(again).me.modes[2].mmr], [5, 1900]);
    assert.deepEqual([...ranked(again).me.seasons].map((x) => x.s), [4, 3, 2, 1]);
    again.stop();
  } finally {
    lab.stop();
  }
});
