"use strict";
// Invitations, trials and contract offers of Road to Pro: who counts as a starter of a club and where it stands
// (scout-card.js), how a trial goes on, is won early and pays its bonus (trial.js and main.js), what old saves turn into,
// and what the page shows of it (deals-ui.js).

const test = require("node:test");
const assert = require("node:assert/strict");
const Lab = require("./fixtures/road-lab");
const { open } = require("./fixtures/road-window");
const { byKey, text } = require("../sdk/testing/fake-dom");
const Card = require("../core/plugins/road-to-pro/scout-card");
const Trial = require("../core/plugins/road-to-pro/trial");
const { addDays } = require("../core/plugins/road-to-pro/logic");

const copy = (x) => JSON.parse(JSON.stringify(x));
const rating = (p) => Number(p.rating) || 0;
const W = { met: true }, N = { met: false };

// ------------------------------------------------------------------ the club's numbers

const world = () => ({
  userPlayerId: 1,
  players: [
    { id: 1, name: "me", rating: 99 }, { id: 2, name: "ann", rating: 80 }, { id: 3, name: "bo", rating: 82 }, { id: 4, name: "cy", rating: 84 },
    { id: 5, name: "sub", rating: 95 }, { id: 6, name: "old", rating: 97, retired: true }, { id: 90, name: "coach", rating: 99 }, { id: 7, name: "x", rating: 83 }, { id: 8, name: "y", rating: 83 }, { id: 9, name: "z", rating: 83 },
  ],
  teams: [
    { id: 10, name: "Club", region: "eu", playerIds: [2, 3, 4, 5, 6], lineup: [2, 3, 4], manager: { id: 90 } },
    { id: 20, name: "Other", region: "eu", playerIds: [7, 8, 9], lineup: [7, 8, 9] },
  ],
});

test("club card: the average is the three starters' alone, without substitutes, retired players and the coach", () => {
  const state = world(), club = state.teams[0];
  // the reserve is the best player of the club by far, and named last by the game's own line-up
  const auto = () => [2, 3, 4, 5, 90];
  assert.deepEqual(Card.starters(state, club, { auto, rating }).map((p) => p.name), ["ann", "bo", "cy"]);
  const card = Card.card({ clubId: 10, club: "Club", evalOvr: 80.6 }, { state, r: null, members: [], ranks: null, auto, rating });
  assert.equal(card.avg, 82, "80, 82 and 84; with the substitute it would be 85");
  assert.equal(card.ovr, 81);
  assert.deepEqual(card.starters.map((p) => p.ovr), [80, 82, 84]);
});

test("club card: a line-up that is not full is filled from the club, and nothing is ever NaN", () => {
  const state = world(), club = state.teams[0];
  assert.deepEqual(Card.starters(state, club, { auto: () => null, rating }).map((p) => p.id), [2, 3, 4], "the club's own line-up");
  club.lineup = [3];
  assert.deepEqual(Card.starters(state, club, { rating }).map((p) => p.id), [3, 5, 4], "then the best of the club, never somebody retired");
  const none = Card.card({ clubId: 77, club: "Gone" }, { state, r: null, members: [], ranks: null, rating });
  assert.deepEqual([none.avg, none.ovr, none.starters, none.rlcs, none.power], [null, null, [], null, null]);
  assert.equal(Card.average([]), null);
  assert.equal(Card.average([NaN, undefined, 70, 73]), 71.5);
});

test("club card: the rank by OVR goes by the starters, so a strong bench moves nobody up", () => {
  const state = world(), r = { region: "EU", stack: [], world: {} };
  const members = state.players.filter((p) => p.id !== 1 && p.id !== 90 && !p.retired).map((p) => ({ name: p.name, ovr: p.rating, club: state.teams.find((t) => t.playerIds.includes(p.id))?.name, region: "eu" })).filter((m) => m.club);
  const auto = (_s, c) => c.lineup;
  const places = Card.places(r, members, state, { auto, rating });
  assert.deepEqual([places.get(20), places.get(10)], [[1, 1], [2, 2]], "Other starts with 83, Club with 82 although its best three have 87");
  const ranks = { of: { "EU:club": [9, 5, 12, 4, 87] } };
  assert.deepEqual(Card.card({ clubId: 10, club: "Club" }, { state, r, members, ranks, auto, rating, places }).rlcs, [4, 12], "region first, then the world");
  ranks.of["EU:club"] = [9, 5, null, null, 87];
  assert.equal(Card.card({ clubId: 10, club: "Club" }, { state, r, members, ranks, auto, rating, places }).rlcs, null, "no points: unranked");
});

test("club card: a recorded season takes the career's own points", () => {
  const state = { ...world(), splitRanking: { 1: { 20: 12 }, 2: { 10: 5 } } }, r = { region: "EU", rlcs: { past: true }, stack: [], world: {} };
  const of = (id) => Card.card({ clubId: id, club: "?" }, { state, r, members: [], ranks: { of: {} }, rating }).rlcs;
  assert.deepEqual([of(20), of(10)], [[1, 1], [2, 2]]);
  state.splitRanking = {};
  assert.equal(of(20), null);
});

// ------------------------------------------------------------------ the rules of a trial

test("trial: where it stands, from every kind of save", () => {
  const at = (x) => { const n = Trial.look(x); return [n.step, n.wins, n.left, n.passed, n.lost, n.mustWin]; };
  assert.deepEqual(at({}), [0, 0, 4, false, false, false]);
  assert.deepEqual(at({ step: 2, wins: 2, results: [W, W] }), [2, 2, 2, true, false, false]);
  assert.deepEqual(at({ step: 3, wins: 1, results: [W, N, N] }), [3, 1, 1, false, false, true]);
  assert.deepEqual(at({ step: 2, wins: 0, results: [N, N] }), [2, 0, 2, false, false, true]);
  assert.deepEqual(at({ step: 3, wins: 0, results: [N, N, N] }), [3, 0, 1, false, true, false], "three losses cannot be made good");
  assert.deepEqual(Trial.look({ step: 1, results: ["W"] }).results, [true], "version 1");
  assert.equal(Trial.look({ step: 1, results: ["W"] }).wins, 1);
  assert.deepEqual(Trial.look({ step: 2, wins: 0 }).results, [false, false], "no list: clear when none was won");
  assert.deepEqual(Trial.look({ step: 2, wins: 2 }).results, [true, true]);
  assert.deepEqual(Trial.look({ step: 3, wins: 1 }).results, [null, null, null], "nobody knows which one: it is not made up");
  assert.deepEqual(Trial.look({ step: 3, wins: 2, results: [N] }).results, [false, true, true]);
  assert.deepEqual(at({ step: 99, wins: -3, results: "x" }), [4, 0, 0, false, true, false]);
  const old = Trial.adopt({ id: 4, step: 3, wins: 1 });
  assert.deepEqual([old.results.length, old.wins, old.step, Boolean(old.kind)], [3, 1, 3, true]);
  assert.deepEqual(Trial.look(old).results, [null, null, null]);
});

test("trial: the bonus is for wins beyond the second, two at most, and a club pays it once a year", () => {
  assert.equal(Trial.bonusOf({ step: 2, wins: 2, results: [W, W] }, 900), 0);
  assert.equal(Trial.bonusOf({ step: 3, wins: 3, results: [W, W, W] }, 900), 1800);
  assert.equal(Trial.bonusOf({ step: 4, wins: 4, results: [W, W, W, W] }, 900), 3600);
  assert.equal(Trial.bonusOf({ step: 400, wins: 400 }, 900), 3600);
  assert.equal(Trial.mayPay({ 7: "2026-10-01" }, 7, "2027-09-30"), false);
  assert.equal(Trial.mayPay({ 7: "2026-10-01" }, 7, "2027-10-01"), true);
  assert.equal(Trial.mayPay(undefined, 7, "2027-10-01"), true);
  const a = { role: "starter", wage: 900, seasons: 2, evalOvr: 74 };
  assert.deepEqual(Trial.better(a, { role: "squad", wage: 800, seasons: 1, evalOvr: 70 }), a, "playing on never costs anything");
  assert.equal(Trial.better(a, { ...a, evalOvr: 75 }).evalOvr, 75);
});

// ------------------------------------------------------------------ in a career

const kestrel = (lab) => lab.state().teams.find((t) => t.name === "Kestrel");
/** a trial at Kestrel; strong: the player is far above what the club wants */
function put(lab, more = {}) {
  const c = kestrel(lab);
  return (lab.data().trial = { id: 7, clubId: c.id, club: c.name, bar: 50, step: 0, wins: 0, evalOvr: 80, kind: "Stand-in & Tryout", expires: addDays(lab.state().currentDate, 10), ...more });
}
const step = (lab) => lab.act("play", { how: "sim", step: true });

test("trial: two early wins are the contract. It can be taken at once, or the rest is played for a bonus", async () => {
  const lab = await Lab.start();
  put(lab, { step: 1, wins: 1, results: [W], evalOvr: 99, bar: 40 });
  let res;
  do { if (lab.data().trial.step > 1) put(lab, { step: 1, wins: 1, results: [W], evalOvr: 99, bar: 40, id: lab.data().trial.id + 1 }); res = await step(lab); } while (!res.wonStep);
  assert.deepEqual([res.ok, res.clinched, lab.data().offer], [true, true, null], "won, and the choice is the player's");
  const terms = copy(lab.data().trial.terms);
  const v = await lab.view();
  assert.equal(v.trial.now.passed, true);
  assert.equal(v.trial.per, terms.wage * 2);
  assert.equal(v.trial.starter, true);
  assert.match(v.scene.board.next.find((x) => x.id === "trial").title.en, /trial passed/);
  const claimed = await lab.act("claim");
  assert.equal(claimed.ok, true, JSON.stringify(claimed));
  const o = lab.data().offer;
  assert.deepEqual([o.club, o.role, o.wage, o.bonus, lab.data().trial], ["Kestrel", "squad", terms.wage, undefined, null]);
  assert.equal((await lab.act("claim")).ok, false, "once");
  lab.stop();
});

test("trial: playing on brings a starting place and the bonus, losing takes nothing away, and it ends after four", async () => {
  const lab = await Lab.start();
  const terms = { role: "starter", wage: 1000, seasons: 2, evalOvr: 88 };
  // two more tests that are as good as lost: the contract stays what it was
  put(lab, { step: 2, wins: 2, results: [W, W], terms: copy(terms), evalOvr: 45, bar: 99 });
  await lab.act("play", { how: "sim" });
  let o = lab.data().offer;
  assert.ok(o && !lab.data().trial, "the four tests are over");
  assert.deepEqual([o.wage >= 1000, o.seasons, o.evalOvr >= 88], [true, 2, true]);
  assert.equal((await step(lab)).ok, false, "no fifth test");
  lab.data().offer = null;
  // three wins
  put(lab, { step: 4, wins: 3, results: [W, W, W, N], terms: copy(terms) });
  await lab.act("claim");
  o = lab.data().offer;
  assert.deepEqual([o.role, o.bonus], ["starter", 2000]);
  // signing pays it, with a line in the book
  const cash = lab.scene().cash || 0;
  assert.equal((await lab.act("sign")).ok, true);
  assert.equal(lab.scene().cash - cash, 2000);
  assert.match(lab.scene().life.ledger.find((x) => x.amount === 2000).reason, /^Kestrel · signing bonus$/);
  assert.ok(lab.data().bonusPaid[kestrel(lab).id]);
  lab.stop();
});

test("trial: a club that has just paid a bonus does not pay another one", async () => {
  const lab = await Lab.start();
  lab.data().bonusPaid = { [kestrel(lab).id]: lab.state().currentDate };
  put(lab, { step: 3, wins: 3, results: [W, W, W], terms: { role: "starter", wage: 1000, seasons: 2, evalOvr: 80 } });
  assert.deepEqual([(await lab.view()).trial.per, (await lab.view()).trial.bonus], [0, 0]);
  await lab.act("claim");
  assert.equal(lab.data().offer.bonus, undefined);
  lab.stop();
});

test("trial: it ends when it cannot be won any more, and its last day never costs a contract that is won", async () => {
  const lab = await Lab.start();
  put(lab, { step: 2, wins: 0, results: [N, N], evalOvr: 40, bar: 99 });
  let res;
  do { if (lab.data().trial.step > 2) put(lab, { id: 50 + lab.data().trial.id, step: 2, wins: 0, results: [N, N], evalOvr: 40, bar: 99 }); res = await step(lab); } while (res.wonStep);
  assert.deepEqual([res.passed, lab.data().trial, lab.data().offer], [false, null, null], "after the third loss, not after the fourth");
  assert.ok(lab.data().cool[kestrel(lab).id] > lab.state().currentDate);
  assert.ok(lab.state().inbox.some((m) => /not this time/.test(m.title)));
  // not won in time: gone, and the club stays away
  put(lab, { step: 1, wins: 1, results: [W], expires: lab.state().currentDate });
  lab.data().cool = {};
  lab.advance();
  assert.equal(lab.data().trial, null);
  assert.equal(lab.data().offer, null);
  assert.ok(lab.data().cool[kestrel(lab).id]);
  // won, but nobody took the contract: the offer comes by itself
  put(lab, { step: 2, wins: 2, results: [W, W], expires: lab.state().currentDate });
  lab.data().cool = {};
  lab.advance();
  assert.deepEqual([lab.data().trial, lab.data().offer?.club], [null, "Kestrel"]);
  lab.stop();
});

test("trial: an old save goes on, and one that cannot be won any more is closed when it is opened", async () => {
  let lab = await Lab.start();
  const c = kestrel(lab);
  lab.data().trial = { id: 4, clubId: c.id, club: c.name, bar: 80, step: 1, results: ["W"], date: lab.state().currentDate };
  lab = Lab.reload(lab);
  let v = await lab.view();
  assert.deepEqual([v.trial.now.step, v.trial.now.wins, v.trial.now.results], [1, 1, [true]]);
  assert.equal((await step(lab)).ok, true);
  assert.ok(lab.data().offer || lab.data().trial.step === 2);
  put(lab, { step: 3, wins: 0, results: undefined });
  lab.data().offer = null;
  lab = Lab.reload(lab);
  assert.equal(lab.data().trial, null);
  assert.ok(lab.data().cool[c.id]);
  lab.stop();
});

// ------------------------------------------------------------------ the page

const EMOJI = /[\u2190-\u21ff\u2600-\u27bf\u2b00-\u2bff]|[\ud83c-\ud83e][\udc00-\udfff]/;
const BROKEN = /undefined|NaN|\[object|\bnull\b|#0|\u2014\/\u2014/;
const clean = (s) => { assert.ok(!BROKEN.test(s), s); assert.ok(!EMOJI.test(s), s); return s; };

test("offers page: what the club thinks, its starters, both ranks and the buttons", async () => {
  const lab = await Lab.start();
  const c = kestrel(lab), d = lab.data();
  d.invite = { id: 3, clubId: c.id, club: c.name, bar: 80, evalOvr: 81, kind: "Stand-in & Tryout", step: 0, wins: 0, expires: addDays(lab.state().currentDate, 6) };
  for (const lang of ["en", "de"]) {
    const w = await open(lab, lang);
    const s = clean(w.show("career", "offers"));
    for (const x of lang === "en" ? ["Club trial offer", "What OVR they think you are", "Club Starter Avg OVR", "Active starters", "RLCS standing", "Unranked", "OVR power rank", "4 tests", "2 wins needed", "Decline: 30d lock", "true OVR stays hidden"] : ["Welchen OVR sie dir geben", "Ohne Rang", "Startspieler", "Absage: 30 Tage Pause"]) assert.ok(s.includes(x), `${lang}: ${x} in ${s}`);
    const card = w.road.view.invite.card;
    assert.equal(card.starters.length, 3);
    assert.equal(card.avg, Math.round(card.starters.reduce((n, p) => n + p.ovr, 0) / 3));
    for (const p of card.starters) assert.ok(s.includes(p.name));
    assert.ok(s.includes(`#${card.power[0]} EU`));
    w.close();
  }
  const w = await open(lab, "en");
  w.show("career", "offers");
  await w.press("rp/invite/yes");
  assert.ok(d.trial && !d.invite);
  const s = clean(w.show("career", "offers"));
  for (const x of ["Trial with Kestrel", "4 tests left", "0 / 2 wins", "First Team Scrim", "Rotation Test", "Under Pressure Match", "Projected Line-Up", "Next", "Pending", "Play test 1 in Rocket League", "Simulate this test", "Simulate remaining", "Walk away"]) assert.ok(s.includes(x), `${x} in ${s}`);
  w.close();
  lab.stop();
});

test("trial page: won, lost, must win, and the choice after two wins", async () => {
  const lab = await Lab.start();
  const show = async (more) => { put(lab, more); const w = await open(lab, "en"); const s = clean(w.show("career", "offers")); w.close(); return s; };
  let s = await show({ step: 3, wins: 1, results: [W, N, N] });
  assert.ok(s.includes("Must win") && s.includes("Won") && s.includes("Lost") && s.includes("Play test 4"));
  s = await show({ step: 3, wins: 1 });
  assert.ok(s.includes("Played"), "an old save that does not know which test was won");
  s = await show({ step: 2, wins: 2, results: [W, W], terms: { role: "starter", wage: 900, seasons: 2, evalOvr: 80 } });
  for (const x of ["Trial passed", "Claim contract offer now", "Play on for the bonus", "+$1,800 per win", "starting place with 3 wins"]) assert.ok(s.includes(x), `${x} in ${s}`);
  assert.ok(!s.includes("Walk away"));
  const w = await open(lab, "en");
  w.show("career", "offers");
  await w.press("rp/trial/claim");
  assert.equal(lab.data().offer?.club, "Kestrel");
  s = clean(w.show("career", "offers"));
  assert.ok(s.includes("Club contract offer") && s.includes("a week") && s.includes("2 seasons"), s);
  await w.press("rp/offers/compare");
  assert.ok(text(w.dialogs[0].body).includes("Who comes along"), "the table of all offers is one press away");
  w.close();
  lab.stop();
});

test("offers list: of several clubs the best of the RLCS is marked, and what ends within two days", async () => {
  const lab = await Lab.start();
  const w = await open(lab, "en");
  const deal = (rank, expires) => ({ kind: "invite", deal: { expires }, card: { rlcs: rank } });
  const list = w.road.deals.marked([deal([9, 30], 6), deal([4, 12], 2), deal(null, 0), { kind: "other" }, { ...deal([1, 2], 1), kind: "trial" }], (n) => n);
  assert.deepEqual(list.map((x) => Boolean(x.best)), [false, false, false, false, true]);
  assert.deepEqual(list.map((x) => Boolean(x.hot)), [false, true, true, false, false], "a trial says its last day itself");
  assert.equal(Boolean(w.road.deals.marked([deal([1, 1], 9)], (n) => n)[0].best), false, "one club alone is not the best of anything");
  w.close();
  lab.stop();
});
