"use strict";

/** The colours of the two teams (issue 162): core/plugins/car-presets/team-colours.js, and who gets them in a match. */

const test = require("node:test");
const assert = require("node:assert/strict");
const TC = require("../core/plugins/car-presets/team-colours");
const board = require("../core/plugins/car-presets/board");
const model = require("../core/plugins/car-presets/model");
const mates = require("../core/plugins/car-presets/mates");
const LOOK = require("../core/plugins/car-presets/look");
const CARS = require("../core/plugins/coop/cars");

const BLUE = "#2463c9";
const ORANGE = "#e8761e";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("two clubs that differ drive in their main colours, whoever is at home", () => {
  for (const home of ["blue", "orange"]) {
    const p = TC.pair({ blue: ["#0a1f44", "#ffffff"], orange: ["#fae100", "#101010"], home });
    assert.deepEqual(p, { blue: { primary: "#0a1f44", secondary: "#ffffff" }, orange: { primary: "#fae100", secondary: "#101010" } });
  }
});

test("two clubs that look alike: the away club takes its second colour, on either side", () => {
  const red = ["#d01020", "#ffffff"];
  const alsoRed = ["#c8102e", "#101010"];
  assert.equal(TC.pair({ blue: alsoRed, orange: red, home: "orange" }).orange.primary, "#d01020");
  assert.equal(TC.pair({ blue: alsoRed, orange: red, home: "orange" }).blue.primary, "#101010");
  assert.equal(TC.pair({ blue: red, orange: alsoRed, home: "blue" }).orange.primary, "#101010");
});

test("red against green is alike for many colour-blind people", () => {
  assert.ok(TC.distance("#c03020", "#4a7a20") < TC.APART);
  const p = TC.pair({ blue: ["#4a7a20", "#ffffff"], orange: ["#c03020", "#101010"], home: "blue" });
  assert.ok(TC.distance(p.blue.primary, p.orange.primary) >= TC.APART);
});

test("whatever the clubs' colours are, the teams are told apart, and no team drives in the other one's colour", () => {
  const some = ["#ff0000", "#c8102e", "#7b4a1e", "#0a1f44", "#101010", "#ffffff", "#fae100", "#00a651", "#7a2fd0", "#ff5fa2", "#29a9e0", ORANGE, BLUE, "#888888"];
  for (const a of some) for (const b of some) for (const home of ["blue", "orange"]) for (const second of [[], ["#ffffff"], ["#101010"]]) {
    const p = TC.pair({ blue: [a, ...second], orange: [b, ...second], home });
    const at = `${a} ${b} ${home} ${second}`;
    assert.ok(TC.distance(p.blue.primary, p.orange.primary) >= TC.APART, at);
    assert.notEqual(p.blue.primary, ORANGE, at);
    assert.notEqual(p.orange.primary, BLUE, at);
    assert.notEqual(p.blue.primary, p.blue.secondary, at);
    assert.notEqual(p.orange.primary, p.orange.secondary, at);
  }
});

test("clubs without colours, or with broken ones, drive in Rocket League's", () => {
  for (const bad of [undefined, null, [], ["red"], [5]]) {
    const p = TC.pair({ blue: bad, orange: bad, home: "blue" });
    assert.deepEqual([p.blue.primary, p.orange.primary], [BLUE, ORANGE]);
  }
});

test("the club's colours on your car never say the other team (the reports: orange and brown on blue)", () => {
  assert.deepEqual(TC.kitSide(["#ff6a00", "#101010"], "blue"), { primary: BLUE, secondary: "#ff6a00" });
  assert.deepEqual(TC.kitSide(["#7b4a1e"], "blue"), { primary: BLUE, secondary: "#7b4a1e" });
  assert.deepEqual(TC.kitSide(["#ff6a00", "#101010"], "orange"), { primary: "#ff6a00", secondary: "#101010" });
  assert.deepEqual(TC.kitSide(["#ff6a00", "#0a1f44"], "blue"), { primary: "#0a1f44", secondary: "#ff6a00" }, "the second one fits");
  assert.equal(TC.kitSide(["#0a1f44"], "orange").primary, ORANGE);
  assert.equal(TC.kitSide(["#101010"], "blue").primary, BLUE, "black says nothing");
});

test("the garage shows the club's colours of the team it shows", () => {
  const kit = { primary: "#ff6a00", secondary: "#101010", ...TC.kitSides(["#ff6a00", "#101010"]) };
  assert.equal(LOOK.lookOf(null, { side: "blue", clubKit: kit }).primary, BLUE);
  assert.equal(LOOK.lookOf(null, { side: "orange", clubKit: kit }).primary, "#ff6a00");
  assert.equal(LOOK.colourSheet(null, { clubKit: kit }).orange.hex, "#ff6a00");
  assert.equal(LOOK.colourSheet(null, { clubKit: kit }).blue.hex, BLUE);
});

// ------------------------------------------------------------------ which matches

const state = () => ({
  userTeamId: 1, userPlayerId: 7,
  teams: [{ id: 1, name: "Us", colors: ["#d01020", "#ffffff"] }, { id: 2, name: "Them", colors: ["#c8102e", "#101010"] }, { id: 3, name: "Free agents" }],
  fixtures: [{ id: 10, homeId: 1, awayId: 2 }, { id: 11, homeId: 2, awayId: 1 }, { id: 12, homeId: 1, awayId: 2, rlcRanked: {} }, { id: 13, homeId: 1, awayId: 2, rlcSixMans: {} }, { id: 14, homeId: 1, awayId: 2, rlcShow: {} }, { id: 15, homeId: 3, awayId: 2, rlcTrial: { clubId: 1 } }, { id: 16, homeId: 3, awayId: 2, rlcRoadCup: { myClubId: 1, realClubId: 2 } }, { id: 17, homeId: 3, awayId: 2, rlcRoadCup: { myClubId: 1, realClubId: 2, oppSolo: true } }],
});

test("club against club only; your club is on blue, at home or away", () => {
  const s = state();
  assert.deepEqual(board.clubColours(s, 10), { blue: s.teams[0].colors, orange: s.teams[1].colors, home: "blue" });
  assert.deepEqual(board.clubColours(s, 11), { blue: s.teams[0].colors, orange: s.teams[1].colors, home: "orange" });
  for (const id of [12, 13, 14, 17, 99, undefined]) assert.equal(board.clubColours(s, id), null, String(id));
  for (const id of [15, 16]) assert.equal(board.clubColours(s, id).blue, s.teams[0].colors, String(id));
});

test("a match on orange: the colours go with the side, not with the player", () => {
  const s = state();
  const p = TC.pair(board.clubColours(s, 10, { userSideId: () => 2 }));
  assert.equal(p.blue.primary, "#101010", "the away club is blue here and takes its second colour");
  assert.equal(p.orange.primary, "#d01020");
});

test("the scoreboard shows the colours the cars drive in", () => {
  const s = state();
  const pair = TC.pair(board.clubColours(s, 10));
  const p = board.painted(board.profile(s, 10, { setting: "auto" }), pair);
  assert.deepEqual([p.blue.color, p.orange.color, p.orange.color2], ["#d01020", "#101010", "#ffffff"], "no red accent against a red team");
  assert.equal(board.painted(board.profile(s, 10, { setting: "auto" }), null).orange.color, "#c8102e", "as it was");
});

// ------------------------------------------------------------------ the cars

test("the teams' colours go over every other colour of a car, its parts stay", () => {
  const cat = { slots: model.slotsFrom(null), has: (list, id) => [id, "x"] };
  const paint = TC.paintOf(TC.pair({ blue: ["#0a1f44"], orange: ["#fae100"], home: "blue" }));
  const lo = model.loadoutFor(model.cleanPreset({ items: { wheels: { id: 5 } }, colors: { blue: "#ff0000" } }, 0, cat), { cat, own: null, paint });
  assert.deepEqual(lo.blue.colors, { primary: [10, 31, 68], secondary: [255, 255, 255] });
  assert.deepEqual(lo.orange.colors.primary, [250, 225, 0]);
  assert.equal(lo.blue.items[2].id, 5);
});

test("in the clubs' colours the plugin gets every bot of both teams, else only the presets", async () => {
  let on = false;
  let hook = null;
  const sent = [];
  const s = state();
  const ctx = { game: { state: () => s, get: () => null }, settings: { get: () => false }, hooks: { has: () => true, after: (_id, fn) => (hook = fn) }, log: { info() {}, warn: (...a) => assert.fail(a.join(" ")) } };
  const m = mates(ctx, { isCareer: () => true, dataOf: () => ({ presets: [] }), cat: () => null, painted: () => on, paintLook: (l) => ({ ...l, code: "PAINTED:" + l.name }), send: (p) => sent.push(p.list) });
  hook({ type: "rlbot", name: "zen" }, [{ id: 8, name: "zen", teamId: 1 }, 0]);
  hook({ type: "psyonix", name: "Foe" }, [{ id: 20, name: "Foe", teamId: 2 }, 1]);
  assert.deepEqual(m.looks(), []);
  on = true;
  m.repaint();
  await wait(320);
  assert.deepEqual(sent[0].map((x) => [x.name, x.code]), [["zen", "PAINTED:zen"], ["Foe", "PAINTED:Foe"]]);
  on = false;
  m.repaint();
  await wait(320);
  assert.deepEqual(sent[1], [], "the next match without them: nothing is left");
});

test("co-op: the host paints the friends' cars too, also a friend without a preset", () => {
  const CODE = "hAZKC1wAHESqxGiAADgRAZ4PhAAAAQAAAAA=";
  const told = [];
  const shown = [];
  const cars = CARS.create({ tell: (id, type, body) => told.push([id, type, body]), fast: () => false, sure: async () => true, mine: () => null, small: () => null, have: () => null, take: async () => null, show: (list) => shown.push(list), paint: (l) => ({ ...(l || { wrap: null }), code: CODE }), log: { info() {}, warn() {} } });
  cars.match("m1", [{ name: "Host", look: null }, { id: "f1", name: "Friend" }]);
  assert.equal(shown.at(-1)[0].code, CODE);
  assert.deepEqual(told.find((x) => x[1] === "car:all")[2].list.map((x) => [x.name, x.look.code]), [["Host", CODE], ["Friend", CODE]]);
});

test("the setting: Rocket League's own colours are the default", () => {
  const s = require("../core/plugins/car-presets/plugin.json").settings.find((x) => x.key === "teamColours");
  assert.equal(s.default, "game");
  assert.deepEqual(s.options.map((o) => o.value), ["game", "clubs"]);
});
