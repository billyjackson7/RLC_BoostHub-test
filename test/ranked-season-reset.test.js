"use strict";

// Ranked: a new season like Rocket League's (issue 126). In 2v2 and 3v3 nobody starts above about 1660, 1v1 as before;
// what hangs on the ladder (how strong the bots play, everybody's place, Road to Pro's scene) must not notice that the
// whole top is pulled together. docs/ranked-season-reset.md has the sources and the numbers.

const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../core/plugins/ranked/rating");
const W = require("../core/plugins/ranked/world");
const Lab = require("./fixtures/road-lab");

test("season reset: the rule per playlist, read from the rank table", () => {
  for (const mode of [2, 3]) {
    assert.equal(R.resetCap(mode), 1660);
    assert.equal(R.rankOf(R.resetCap(mode), mode).i, R.GC1 + 1, "Grand Champion II");
    for (const v of [1800, 1860, 1900, 2100, 2400, 2700]) assert.equal(R.softReset(v, mode), 1660, `${v}`);
    // below the cap exactly the old rule, below Grand Champion nothing
    for (const v of [300, 900, 1200, 1435]) assert.equal(R.softReset(v, mode), v);
    for (const v of [1436, 1500, 1600, 1700, 1715]) assert.equal(R.softReset(v, mode), Math.round(1435 + (v - 1435) * 0.8));
    let last = 0;
    for (let v = 0; v <= 3000; v += 7) {
      const now = R.softReset(v, mode);
      assert.ok(now >= last && now <= v, `${v}: nobody overtakes, nobody gains`);
      last = now;
    }
  }
  // 1v1: no number is known, the rule stays
  assert.equal(R.softReset(1800, 1), 1662);
  assert.equal(R.softReset(1000, 1), 1000);
  assert.equal(R.placementGain(1800, 1), 0);
  // a world with the rank system of an earlier year: the old rule on the compact scale, no 1660
  for (const v of [1000, 1700, 1950, 2400]) {
    const flat = R.unstretch(v, 2, "earlier");
    assert.equal(R.softReset(v, 2, "earlier"), Math.round(R.stretch(flat <= 1435 ? flat : 1435 + (flat - 1435) * 0.8, 2, "earlier")));
  }
  assert.equal(R.softReset(1950, 2, "compact"), 1660);
  assert.equal(R.placementGain(2400, 2, "earlier"), 0);
  // the placements of the others: more for the better one, nothing for whoever is no better than the rest at the cap
  assert.equal(R.placementGain(R.resetFrom(2), 2), 0);
  assert.ok(R.placementGain(2400, 2) > R.placementGain(2000, 2) && R.placementGain(2000, 2) > R.placementGain(1800, 2));
  assert.ok(R.placementGain(2700, 2) < 180);
});

const rnd = W.rng("season pros");
const pros = [...Array(300).keys()].map((i) => ({ id: i + 1, name: "P" + i, rating: Math.round(R.clamp(60 + W.gauss(rnd) * 11, 46, 92)) }));
const proInfo = (id) => (pros[id - 1] ? { rating: pros[id - 1].rating, form: 0, cond: {} } : null);
let day = "2027-01-01";
const days = (w, n) => {
  for (let i = 0; i < n; i++) W.simulateDay(w, { today: (day = W.addDays(day, 1)), proInfo });
};
const at = (w, mode, n) => W.mmrs(w, mode)[n - 1];
const placeOf = (w, mode, mmr) => R.position(mmr, W.mmrs(w, mode), mode, { dense: W.denseOf(w), top: w.top, usual: W.usualOf(w, mode) || undefined });
const strength = (w, mode, mmr) => R.botRatingFor(mmr, mode, { mmr: at(w, mode, 5), rating: 90, usual: W.usualOf(w, mode) }, w.top);

test("season reset: a world over two seasons: the top starts together, in order, and climbs back", () => {
  const w = W.seedWorld({ seed: "reset", size: "small", today: day, season: 1, pros, top: "real" });
  days(w, 60);
  assert.equal(W.usualOf(w, 2), null, "before the first reset every MMR is what it says");
  const old = W.ladder(w, 2);
  const mmrOf = (mode) => new Map(W.ladder(w, mode).map((e) => [e.key, e.mmr]));
  const [solo, duos] = [mmrOf(1), mmrOf(2)];
  const people = [900, 1300, 1500, 1600, 1700];
  const before = people.map((v) => ({ bots: strength(w, 2, v), place: placeOf(w, 2, v) }));
  const end = [10, 50, 100].map((n) => [at(w, 2, n), at(w, 3, n)]);
  W.seasonReset(w, 2, {});

  // the hall keeps the season that is over
  assert.deepEqual(w.hall[1][2][0], [old[0].key, old[0].mmr]);
  // everybody: 1v1 by the rule as it was, 2v2 at the cap plus his placement matches
  for (const [k, v] of mmrOf(1)) assert.equal(v, R.softReset(solo.get(k), 1));
  for (const [k, v] of mmrOf(2)) {
    const was = duos.get(k);
    if (was < R.resetFrom(2)) assert.equal(v, R.softReset(was, 2));
    else assert.ok(v >= 1640 && v <= 1850, `${was} -> ${v}`);
  }
  assert.ok(at(w, 2, 1) < 1860 && at(w, 3, 1) < 1868, "no Supersonic Legend on the first day");
  // the order holds: who led is in front
  const top = new Set(old.slice(0, 100).map((e) => e.key));
  assert.ok(W.ladder(w, 2).slice(0, 100).filter((e) => top.has(e.key)).length >= 75);
  // nobody below the cap meets stronger bots or gets another place because the top came down
  people.forEach((v, i) => {
    const now = R.softReset(v, 2);
    assert.ok(Math.abs(strength(w, 2, now) - before[i].bots) <= 1.5, `bots of ${v}: ${before[i].bots} -> ${strength(w, 2, now)}`);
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

test("season reset: seasons of a week do not wear the ladder down; without a reset nothing moves", () => {
  const w = W.seedWorld({ seed: "short", size: "small", today: day, season: 1, pros, top: "real" });
  days(w, 20);
  const was = strength(w, 2, 1300);
  for (let s = 2; s <= 7; s++) {
    W.seasonReset(w, s, {});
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
  W.seasonReset(keep, 3, {}, { people: new Set([id]) });
  const friend = W.statsOf(keep, "p" + id, 2);
  assert.deepEqual([friend.mmr, friend.games], [1660, 0]);
});

const ranked = (lab) => lab.state().rlcCore.plugins.ranked.data;

test("season reset: a career over the season's end: you at 1660 with new placements, the old seasons as they were", async () => {
  const lab = await Lab.start({ date: "2026-12-01" });
  try {
    lab.advance(1);
    const svc = lab.kernel.services.get("ranked");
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
    assert.deepEqual([1, 2, 3].map((m) => me.modes[m].mmr), [R.softReset(1300, 1), 1660, R.softReset(1650, 3)]);
    assert.deepEqual([1, 2, 3].map((m) => me.modes[m].placed), [0, 0, 0], "placement matches again");
    assert.equal(me.modes[2].peak >= 1950, true, "the career's best stays");
    assert.deepEqual(me.seasons[0].m[2].slice(0, 1), [1950], "the season ends with the MMR it had");
    assert.deepEqual(JSON.parse(JSON.stringify(me.seasons[1])), played[0], "a season from before is not touched");
    assert.ok(lab.state().inbox.some((m) => /at most|höchstens/.test(m.body || m.text || "")), "the mail says how the new one starts");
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
