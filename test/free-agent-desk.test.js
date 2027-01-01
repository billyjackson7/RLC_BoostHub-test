"use strict";

/** Road to Pro without a club: the free agent's page, "looking for team", the start strength and how the scouts judge */

const test = require("node:test");
const assert = require("node:assert/strict");
const Lab = require("./fixtures/road-lab");
const Window = require("./fixtures/road-window");
const S = require("../core/plugins/road-to-pro/standing");
const Film = require("../core/plugins/road-to-pro/film");
const Lft = require("../core/plugins/road-to-pro/lft");
const { clean } = require("../core/plugins/career-setup/main");

const scene = (o) => ({ since: "2027-01-01", day: "2027-01-10", scouting: 2, hype: 0, hypeForm: 0, six: { rank: "C", totalPlayed: 0 }, rankedGamesPlayed: 0, cupGames: 0, consistency: 1, mmr2: 1650, ...o });
const mid = (r) => Array.from({ length: 60 }, (_, i) => S.evaluateForClub(r, "c" + i).ovr).reduce((a, b) => a + b, 0) / 60;
/** n matches with this share won, spread out */
function play(r, n, rate, more = {}) {
  for (let i = 0; i < n; i++) {
    const won = (i * 7) % 20 < rate * 20;
    S.hypeGame(r, won, 0, Film.add(r, { k: "ranked", won, size: 2, mine: r.mmr2, theirs: r.mmr2, ...more }));
    r.rankedGamesPlayed++;
  }
  return r;
}
const user = (lab) => lab.state().players.find((p) => p.id === lab.state().userPlayerId);

// ---- the scouts

test("scouts: beating stronger sides is worth more, own numbers soften a loss or make it worse; only the last 25 count", () => {
  assert.ok(Film.worth({ w: 1, e: 0.3 }) > Film.worth({ w: 1, e: 0.7 }));
  assert.ok(Film.worth({ w: 0, e: 0.7 }) < Film.worth({ w: 0, e: 0.3 }));
  assert.ok(Film.worth({ w: 0, e: 0.5, b: 0.8 }) > Film.worth({ w: 0, e: 0.5 }) && Film.worth({ w: 0, e: 0.5, b: -0.8 }) < Film.worth({ w: 0, e: 0.5 }));
  assert.ok(Film.own([{ goals: 3, assists: 1, saves: 3, shots: 5, mvp: true }], 2) > 0.6);
  assert.ok(Film.own([{ goals: 0, assists: 0, saves: 0, shots: 0 }], 2) < -0.5);
  assert.equal(Film.own([], 2), null);
  const game = { homeLines: [{ id: 1, goals: 2, assists: 0, saves: 1, shots: 3 }, { id: 7, goals: 0, assists: 1, saves: 0, shots: 1 }], you: { goals: 2, assists: 0 } };
  const line = Film.lineOf(game, 1, 1);
  assert.ok(line.mvp && line.share > 0.7);
  const r = play(scene({}), 40, 0.5);
  assert.equal(r.film.length, 25);
  assert.equal(Film.points(scene({})), 0, "nothing seen: nothing added");
});

test("scouts: a start of 60 that delivers stands about ten points over an unranked start with the same results", () => {
  const run = (hype) => {
    const r = scene({ hype });
    Film.tournament(r, "gc", "CHAMPION");
    return mid(play(r, 20, 0.65));
  };
  const more = run(60) - run(0);
  assert.ok(more >= 6 && more <= 13, String(more));
});

test("scouts: a high start that keeps losing falls clearly, one that wins stays up", () => {
  const start = mid(scene({ hype: 92, mmr2: 1750, rankedGamesPlayed: 3 }));
  assert.ok(start >= 80, String(start));
  const lost = mid(play(scene({ hype: 92, mmr2: 1750 }), 25, 0.1));
  assert.ok(start - lost >= 15 && start - lost <= 30, `${start} -> ${lost}`);
  assert.ok(mid(play(scene({ hype: 92, mmr2: 1950 }), 25, 0.75)) >= start - 3);
  assert.ok(S.isProdigy(scene({ hype: 88 })) && !S.isProdigy(scene({ hype: 80 })) && !S.isProdigy(play(scene({ hype: 88, mmr2: 1700 }), 25, 0.1)));
});

test("scouts: a career from before keeps its numbers until something new is seen", () => {
  const old = { since: "2027-01-01", mmr2: 1600, rankedGamesPlayed: 30, hype: 80, hypeForm: -4 };
  const want = Math.max(-10, Math.min(20, (80 - 4 - 50) * Math.max(0.22, 0.5 - 30 * 0.0035)));
  assert.equal(S.hypeOf(old, 30), want);
  assert.equal(Film.points(old), 0);
  assert.deepEqual(Film.notes(old), []);
});

test("scouts: the notes say why", () => {
  const en = (r, more) => Film.notes(r, more).map((x) => x.text.en.replace(/\{(\w+)\}/g, (_, k) => x.vars[k]));
  const good = play(scene({}), 12, 0.9);
  Film.tournament(good, "ssl", "CHAMPION");
  assert.match(en(good, { watchers: ["Northgate"] }).join(" "), /Won a Ranked tournament in SSL.*Dominating \S+ lobbies.*Northgate/);
  assert.match(en(play(scene({}), 12, 0.1)).join(" "), /Not keeping up in/);
  assert.equal(Film.tournament(scene({}), "gold", "CHAMPION"), null, "a win in gold is no news");
  assert.equal(Film.tournament(scene({}), "ssl", "TOP 32"), null);
});

test("start strength: 0 (unranked) or 50 to 92, never shown at the start, no older field is lost", async () => {
  assert.deepEqual([clean({ rtpHype: "50" }), clean({ rtpHype: 92 }), clean({ rtpHype: 0 }), clean({ rtpHype: 49 }), clean({ rtpHype: 93 })].map((x) => x.rtpHype), [50, 92, 0, undefined, undefined]);
  for (const hype of [0, 50, 92]) {
    const lab = await Lab.start({ start: { hype } });
    assert.equal(lab.scene().hype, hype);
    assert.equal(user(lab).roadBadge.estLabel, "UNRATED");
    assert.equal(user(lab).roadBadge.unlocked, false);
    assert.equal(user(lab).rating, 62, "the start is nowhere in the player himself");
    lab.stop();
  }
});

// ---- signing

test("signing: the club's own estimate counts, also under the start and under the rating before; earned points stay", async () => {
  const sign = async (evalOvr, prepare) => {
    const lab = await Lab.start({ start: { hype: 92 } });
    prepare?.(lab, lab.scene());
    const club = lab.state().teams.find((t) => t.name === "Northgate");
    lab.data().offer = { id: 900, clubId: club.id, club: club.name, role: "starter", wage: 900, seasons: 2, expires: "2099-01-01", evalOvr };
    assert.equal((await lab.act("sign")).ok, true);
    const out = [lab.scene().officialOvr, user(lab).rating, user(lab).roadBadge.unlocked];
    lab.stop();
    return out;
  };
  assert.deepEqual(await sign(74), [74, 74, true]);
  assert.deepEqual(await sign(74, (lab, r) => ((r.wikiUnlocked = true), (r.officialOvr = 88), (r.earnedOvr = 56), (user(lab).rating = 88))), [74, 74, true]);
  assert.deepEqual(await sign(74, (lab) => (user(lab).rating = 79)), [79, 79, true]);
});

// ---- without a club

test("free agent: nobody to have a contract with, until a club has signed; then the page is gone at once", async () => {
  const lab = await Lab.start();
  assert.equal(lab.road.isFreeAgent(lab.state()), true);
  const d = (await lab.view()).desk;
  assert.ok(d && d.region === "EU" && d.est === "UNRATED");
  assert.equal(d.lft.texts.length, 6);
  const club = lab.state().teams.find((t) => t.name === "Kestrel");
  lab.data().offer = { id: 900, clubId: club.id, club: club.name, role: "squad", wage: 900, seasons: 2, expires: "2099-01-01", evalOvr: 72 };
  assert.deepEqual((await lab.view()).desk.open.map((x) => [x.id, x.club]), [["offer", "Kestrel"]]);
  assert.equal((await lab.act("sign")).ok, true);
  assert.equal(lab.road.isFreeAgent(lab.state()), false);
  assert.equal((await lab.view()).desk, null);
  assert.equal((await lab.act("lft", { n: 0 })).ok, false, "with a contract nobody looks for a team");
  lab.stop();
});

test("free agent: a wage from an old save is put right on load", async () => {
  const lab = await Lab.start();
  user(lab).wage = 1200;
  const again = Lab.reload(lab);
  assert.equal(user(again).wage, 0);
  assert.ok((await again.view()).desk);
  again.stop();
});

test("free agent: a save without the new data loads and plays on", async () => {
  const lab = await Lab.start();
  const r = lab.scene();
  for (const k of ["scouting", "film", "deep", "lft", "earnedOvr"]) delete r[k];
  const again = Lab.reload(lab);
  again.advance(2);
  again.road.onRankedMatch(again.state(), { mode: 2, won: true, mates: [] });
  assert.equal(again.scene().film.length, 1);
  assert.equal(again.scene().scouting, undefined, "it keeps the way it was judged");
  assert.ok((await again.view()).desk.seen);
  again.stop();
});

test("looking for team: one post in two weeks, in #lft, with more attention while it is read", async () => {
  const lab = await Lab.start();
  const said = (await lab.view()).desk.lft.texts[2];
  const res = await lab.act("lft", { n: 2 });
  assert.equal(res.ok, true, JSON.stringify(res));
  const r = lab.scene();
  assert.equal(r.lft.text, said, "what the page showed is what was sent");
  assert.ok(r.feed.some((m) => m.channel === "lft" && m.from === r.name));
  assert.equal((await lab.act("lft", { n: 0 })).why, "wait");
  assert.equal((await lab.view()).desk.lft.left, 14);
  lab.advance(13);
  assert.equal((await lab.view()).desk.lft.left, 1);
  assert.equal((await lab.act("lft", {})).ok, false);
  lab.advance(1);
  assert.equal((await lab.view()).desk.lft.until, null);
  assert.equal((await lab.act("lft", {})).ok, true);
  lab.stop();
});

test("looking for team: every sentence is true of the career, no gap is left, it fits a post", () => {
  const base = { since: "2027-01-01", day: "2027-02-01", region: "EU", mmr2: 1980, mmr3: 1900, peakMmr: 2010, stack: [], life: { role: "Anchor" } };
  const all = [
    [{ ...base, age: 14 }, {}, /14/], [{ ...base, age: 19 }, { est: "62–66" }, /EU|split/], [{ ...base, age: 24 }, { club: "Northgate" }, /Northgate/],
    [{ ...base, age: 19, stack: ["mirow"] }, {}, /mirow/], [{ ...base, age: 19, stack: ["mirow", "tessel"], teamName: "Night Shift" }, {}, /Night Shift/],
    [{ ...base, age: 19, archive: [{ title: "Fastcup #12 Season 3", won: true, date: "2027-01-28", tier: "G" }] }, {}, /EU|split/],
  ];
  for (const [r, more, want] of all) {
    const seen = new Set();
    for (let n = 0; n < 6; n++) {
      const list = Lft.parts(r, n, more), text = Lft.write(list);
      seen.add(text);
      assert.doesNotMatch(text, /[{}]|undefined|null|NaN|\s\s/);
      assert.match(text, want);
      assert.ok(text.length <= 260, `${text.length}: ${text}`);
      assert.match(Lft.discord(r, n, more), /lft|look|free agent|duo|trio|my time/);
      for (const x of list) assert.doesNotMatch(x.text.de, /ß/);
    }
    assert.ok(seen.size >= 4, "the next wording is another one");
  }
  const won = Array.from({ length: 6 }, (_, n) => Lft.write(Lft.parts(all[5][0], n)));
  assert.ok(won.some((x) => x.includes("Fastcup #12 Season 3")));
});

test("the hub's page: status, what is open, looking for team; the scouts' notes on the standing", async () => {
  const lab = await Lab.start();
  for (let i = 0; i < 6; i++) lab.road.onRankedMatch(lab.state(), { mode: 2, won: true, mates: [], line: { goals: 3, assists: 1, saves: 2, shots: 4 } });
  const w = await Window.open(lab, "en");
  try {
    const page = w.show("career", "desk");
    for (const x of ["Free agent", "$0 a week", "How well scouts see you", "Open for you", "Looking for team", "Income without a club", "Post LFT"]) assert.ok(page.includes(x), x);
    await w.press("rp/desk/lft");
    assert.ok(lab.scene().lft.until);
    assert.match(w.show("career", "desk"), /Visible until \d+ \w+, in 13 days/);
    assert.match(w.show("career", "standing"), /What they have seen.*Last 6 matches.*6 won/);
  } finally {
    w.close();
    lab.stop();
  }
});
