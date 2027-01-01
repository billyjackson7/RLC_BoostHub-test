"use strict";

/** Road to Pro: the name one starts with. Titles: a career with earned titles only. The career setup hands both on. */

const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../core/plugins/road-to-pro/standing");
const { clean } = require("../core/plugins/career-setup/main");

const player = (o) => ({ since: "2027-01-01", mmr2: 1600, rankedGamesPlayed: 6, ...o });
const mid = (r) => Array.from({ length: 40 }, (_, i) => S.evaluateForClub(r, "c" + i).ovr).reduce((a, b) => a + b, 0) / 40;

test("a big name lifts the scouts' estimate, an unknown is judged as before", () => {
  const none = mid(player({ hype: 0 }));
  assert.ok(Math.abs(mid(player({})) - none) < 1e-9);
  assert.ok(mid(player({ hype: 62 })) - none > 3);
  const star = mid(player({ hype: 88 }));
  assert.ok(star - none > 12 && star <= 96);
  // with every game seen the name counts less
  assert.ok(S.hypeOf({ hype: 88 }, 5) > S.hypeOf({ hype: 88 }, 80));
});

test("the wonder that keeps losing falls, and more so where a wonder should win; winning helps a little", () => {
  const run = (hype, mmr2, won) => {
    const r = player({ hype, mmr2, hypeForm: 0 });
    for (let i = 0; i < 25; i++) S.hypeGame(r, won);
    return r.hypeForm;
  };
  assert.ok(run(88, 1700, false) < -15);
  assert.ok(run(88, 1700, false) < run(88, 2100, false));
  assert.ok(run(62, 1500, true) > 4 && run(62, 1500, true) <= 6);
  assert.equal(S.hypeGame(player({ hype: 0 }), false), undefined);
  assert.match(S.hypeWord({ hype: 88, hypeForm: -15 }).en, /over/);
  assert.equal(S.hypeWord({ hype: 0 }), null);
});

test("the setup takes only what there is", () => {
  assert.deepEqual(clean({ rtpHype: "88", titlesLock: "true", creatorPath: true }), { rtpHype: 88, titlesLock: true, creatorPath: true });
  assert.deepEqual(clean({ rtpHype: 99, titlesLock: "x" }), { titlesLock: false });
});
