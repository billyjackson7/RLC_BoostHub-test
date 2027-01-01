"use strict";
// Issue 230 (Kill-You): which clubs write at which MMR, where the pros stand on the ladder, and who is better alone.

const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../core/plugins/ranked/rating");
const W = require("../core/plugins/ranked/world");
const SR = require("../core/plugins/ranked/solo-results");
const L = require("../core/plugins/road-to-pro/logic");

const TODAY = "2026-12-20";
const pros = Array.from({ length: 300 }, (_, i) => ({ id: i + 1, name: `p${i + 1}`, rating: 50 + (i % 46) }));
const seed = (more = {}) => W.seedWorld({ seed: "s230", size: "small", today: TODAY, season: 1, pros, top: "real", ...more });
const ratings = new Map(pros.map((p) => [p.id, p.rating]));
const at = (w, id, mode) => W.statsOf(w, "p" + id, mode).mmr;
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const meanOf = (w, mode, lo, hi) => avg(pros.filter((p) => p.rating >= lo && p.rating < hi).map((p) => at(w, p.id, mode)));
/** a world as it was before: the old line from a rating to the MMR */
function before() {
  const w = seed();
  for (const p of pros) for (const mode of [2, 3]) {
    const m = W.statsOf(w, "p" + p.id, mode), down = R.proSkill(p.rating, mode) - R.skillOfRating(p.rating, mode);
    const mmr = W.toWorld(w, mode, W.fromWorld(w, mode, m.mmr) - down);
    W.setMode(w.pros[p.id], 0, mode, { ...m, mmr, peak: mmr, prev: mmr });
  }
  w.flat = false;
  return w;
}

test("pros on the ladder: a player rated about 70 stands above 2,000 in 2v2, the best where they always were", () => {
  const w = seed();
  const mid = meanOf(w, 2, 68, 74);
  assert.ok(mid > 2000 && mid < 2150, `68 to 73: ${Math.round(mid)}`);
  assert.ok(meanOf(before(), 2, 68, 74) < 1960, "before");
  for (const r of [80, 85, 92, 95]) for (const mode of R.MODES) assert.equal(R.proSkill(r, mode), R.skillOfRating(r, mode));
  for (let r = 46; r < 99; r++) for (const mode of R.MODES) assert.ok(R.proSkill(r + 1, mode) > R.proSkill(r, mode), "a better rating is always the higher MMR");
  for (const r of [50, 65, 79]) assert.equal(R.proSkill(r, 1), R.skillOfRating(r, 1), "1v1 stays");
});

test("pros on the ladder: a running career changes only when its ranked season ends, and only once", () => {
  const old = before();
  const saved = W.unpack(JSON.parse(JSON.stringify(W.pack(old))));
  assert.equal(saved.flat, false, "an older save");
  const was = pros.map((p) => at(saved, p.id, 2));
  // days go by: nobody is pulled to the new level
  for (let d = 0; d < 20; d++) W.simulateDay(saved, { today: W.addDays(TODAY, d), proInfo: (id) => ({ rating: ratings.get(id), form: 0, cond: {} }) });
  assert.ok(Math.abs(avg(pros.map((p) => at(saved, p.id, 2))) - avg(was)) < 25, "the ladder stays where it was");
  // a save without the ratings at hand (a script, an old caller) is left alone
  const none = W.unpack(W.pack(old));
  W.seasonReset(none, 2, {}, {});
  assert.equal(none.flat, false);
  // the season ends without a reset: only the step itself is left to see
  const w = W.unpack(W.pack(old));
  const b = new Map(pros.map((p) => [p.id, [1, 2, 3].map((m) => at(w, p.id, m))]));
  const rnd = JSON.stringify(w.rnd.map((r) => r[15]));
  W.seasonReset(w, 2, {}, { reset: false, ratings });
  assert.equal(w.flat, true);
  for (const p of pros) {
    const [one, two] = b.get(p.id);
    assert.equal(at(w, p.id, 1), one, "1v1 stays");
    if (p.rating >= 80) assert.equal(at(w, p.id, 2), two, "the best stay");
    else assert.ok(at(w, p.id, 2) > two);
  }
  assert.equal(JSON.stringify(w.rnd.map((r) => r[15])), rnd, "unknown players stay");
  const after = pros.map((p) => at(w, p.id, 2));
  const again = W.unpack(JSON.parse(JSON.stringify(W.pack(w))));
  assert.equal(again.flat, true, "the save knows it");
  W.seasonReset(again, 3, {}, { reset: false, ratings });
  assert.deepEqual(pros.map((p) => at(again, p.id, 2)), after, "never twice");
});

test("pros on the ladder: what was set in the editor stays, an old rank system is never touched", () => {
  const w = before();
  W.setProMmr(w, { id: 11, rating: 60 }, 2, 1900);
  const level = () => W.proSkill(w, 11, 2, { rating: 60, cond: {} }, TODAY);
  const was = level();
  W.raisePros(w, ratings);
  assert.equal(at(w, 11, 2), 1900);
  assert.ok(Math.abs(level() - was) <= 2, "and his level holds him there");
  const then = W.seedWorld({ seed: "h", size: "small", today: "2018-01-10", season: 1, pros, top: "s6" });
  assert.equal(then.flat, false);
  R.useSystem("s6");
  W.seasonReset(then, 2, {}, { ratings });
  R.useSystem(null);
  assert.equal(then.flat, false);
});

test("modes: Mawkzy is at the very top in 1v1 and not in 2v2, by real finals only", () => {
  const list = [...pros.map((p) => ({ ...p, nation: "Germany" })), { id: 901, name: "Mawkzy", nation: "France", rating: 68 }, { id: 902, name: "Plain", nation: "France", rating: 68 }, { id: 903, name: "diaz", nation: "Spain", rating: 70 }];
  const state = { currentDate: TODAY, players: list, fixtures: [], seasonHistory: [] };
  const solo = W.soloFromCareer(state);
  assert.deepEqual(Object.keys(solo), ["901"], "nobody else, not even somebody of the same name from elsewhere");
  const w = W.seedWorld({ seed: "m", size: "normal", today: TODAY, season: 1, pros: list, top: "real", solo });
  for (let d = 1; d <= 30; d++) W.simulateDay(w, { today: W.addDays(TODAY, d), proInfo: (id) => ({ rating: list.find((p) => p.id === id).rating, form: 0, cond: {} }) });
  const place = (id, mode) => W.ladder(w, mode).findIndex((e) => e.key === "p" + id) + 1;
  assert.ok(place(901, 1) <= 10, `1v1: #${place(901, 1)}`);
  assert.ok(place(901, 2) > 150, `2v2: #${place(901, 2)}`);
  assert.ok(Math.abs(W.proSkill(w, 901, 2, { rating: 68, cond: {} }, TODAY) - W.proSkill(w, 902, 2, { rating: 68, cond: {} }, TODAY)) < 1, "without a source every mode is the same");
});

test("modes: the results fade, do not add up with the game's own title and do not count before they happened", () => {
  const nass = { name: "nass", nation: "Morocco", rating: 89 };
  assert.equal(SR.soloLevel(nass, "2026-12-01"), 1790);
  assert.ok(SR.soloLevel(nass, "2032-09-19") < 1650, "six years later");
  assert.equal(SR.soloLevel(nass, "2024-05-01", true), 0, "RLCS History: still to come");
  assert.equal(SR.soloLevel({ name: "zen" }, TODAY), 0);
  const titled = { id: 5, ...nass, titles: [{ k: "solo_champion", id: "RLCS_2026_1v1_World_Champion" }] };
  assert.deepEqual(W.soloFromCareer({ currentDate: TODAY, players: [titled] }), W.soloFromCareer({ currentDate: TODAY, players: [{ id: 5, ...nass }] }));
  for (const x of SR.RESULTS) assert.ok(x.nation && SR.LEVEL[x.as] && /^20\d\d-\d\d-\d\d$/.test(x.date), x.name);
});

test("clubs: who writes is about as good as the club's own players", () => {
  const club = (...r) => avg(r.map((x) => R.proSkill(x, 2)));
  const me = (mmr2) => R.unstretch(mmr2, 2, "real");
  const fit = (mmr2, c, o) => L.clubFit({ me: me(mmr2), club: c }, o);
  const small = club(73, 67, 65), top = club(88, 88, 88);
  assert.equal(fit(2000, small), 0, "the last of Europe's 16 clubs: 2,000 is not enough any more");
  assert.ok(fit(2110, small) > 0.9, "2,100 is");
  assert.equal(fit(2200, top), 0, "Team Vitality does not write to somebody at 2,200");
  assert.equal(fit(2500, top), 1);
  assert.ok(fit(1950, club(56, 56, 56)) === 1, "a small region has its own level");
  // results count for what is missing
  assert.ok(fit(2000, small, { proven: 2 }) > 0 && fit(1900, small, { proven: 4 }) > 0);
  assert.equal(fit(1700, small, { proven: 5, six: "S" }), 0, "but not for everything");
  assert.ok(fit(2000, small, { pace: "fast" }) > 0);
  assert.ok(fit(1950, small, { hype: 80 }) > 0 && fit(1950, small, { hype: 80, hypeForm: -15 }) === 0);
  assert.equal(L.clubFit(null), 1, "without ranked the rating alone decides, as before");
});

test("clubs: with the real plugins nobody writes at 1,700, and at 2,400 somebody does", async () => {
  const Lab = require("./fixtures/road-lab");
  /** sixty days in Road to Pro at one MMR, with matches the scouts have seen: did a club write? */
  const asked = async (mmr) => {
    const lab = await Lab.start({});
    try {
      const rk = lab.kernel.services.get("ranked");
      for (let d = 0; d < 60; d++) {
        const r = lab.scene();
        rk.setUserMmr(2, mmr, lab.state());
        rk.setUserMmr(3, 1500, lab.state());
        r.rankedGamesPlayed = 40 + d * 4;
        r.standing.level = Math.max(2, r.standing.level);
        lab.advance(1);
        if (lab.data().invite) return lab.data().invite.club;
      }
      return null;
    } finally {
      lab.stop();
    }
  };
  const [low, high] = [await asked(1700), await asked(2400)];
  assert.equal(low, null, "1,700: no club yet");
  assert.ok(high, "2,400: a club");
});
