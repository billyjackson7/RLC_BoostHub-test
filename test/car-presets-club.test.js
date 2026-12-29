"use strict";

/**
 * Club colours (core/plugins/car-presets/kit.js, issue 162): the car never reads as the other side's, and every place
 * that shows or sends it says the same: the garage, free play, the match, the friends, the team mates.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { SaveStore } = require("../core/kernel/storage");
const { tempDir } = require("./fixtures/temp");
const model = require("../core/plugins/car-presets/model");
const mates = require("../core/plugins/car-presets/mates");
const LOOK = require("../core/plugins/car-presets/look");
const KIT = require("../core/plugins/car-presets/kit");

const PLUGIN = path.join(__dirname, "..", "core", "plugins", "car-presets");
const LISTS = { body: [[23, "Octane"]], decal: [[100, "Club", 23]], wheels: [[376, "OEM"]] };
const ORANGE = "#f08a24";
const BLUE = "#2463c9";
const NAVY = "#12305f";
const WHITE = "#ffffff";
const GREEN = "#2e8b57";

/** the main part with a stand-in for the game and for the BakkesMod link (what it is handed is what goes out) */
function setup(o = {}) {
  const dir = tempDir("rlc-club-");
  const colours = o.colours || [ORANGE, NAVY];
  const values = { wear: true, clubKit: true, body: true, wearFree: true, clubAway: "auto", ...(o.settings || {}) };
  const fixture = { id: 5, homeId: 10, awayId: 20, ...(o.fixture || {}) };
  const state = {
    mode: "player", userTeamId: 10, userPlayerId: 1, pendingMatch: o.pending === undefined ? 5 : o.pending, players: [],
    teams: [{ id: 10, name: "Us", colors: colours }, { id: 20, name: "Them", colors: o.theirs || [GREEN, WHITE] }], fixtures: [fixture],
  };
  const locker = {
    SLOTS: [{ slot: 0, key: "body", paint: true }, { slot: 1, key: "decal", paint: true }, { slot: 2, key: "wheels", paint: true }],
    items: () => LISTS,
    itemIn: (list, id) => (LISTS[list] || []).find((x) => x[0] === id) || null,
    encode: (lo) => "C" + Buffer.from(JSON.stringify(lo)).toString("base64"),
    decode: (code) => (code ? JSON.parse(Buffer.from(code.slice(1), "base64").toString()) : null),
  };
  const rgb = (h) => model.hexToRgb(h);
  const vars = {
    locker, LOCKER_READY: false,
    bmDataFile: (name) => path.join(dir, name),
    ownItemModCode: () => "",
    drivenBody: () => 23,
    lockerKitFor: o.lockerKitFor || (() => ({ decalId: 100, primary: rgb(colours[0]), secondary: rgb(colours[1] || WHITE) })),
  };
  const hooks = {};
  const actions = {};
  let api = null;
  const sent = [];
  const file = require.resolve(path.join(PLUGIN, "bm.js"));
  const mainFile = require.resolve(path.join(PLUGIN, "main.js"));
  const real = require.cache[file];
  const fake = (_ctx, given) => ((api = given), { find: () => null, publish() {}, matchLook: (code) => sent.push(code), sendBoard() {}, beforeMatch: () => true, busy: () => false, ownBody: () => 0, crewLook() {}, dispose() {}, lists: (x) => x, unpaintable: () => [], absent: () => [], thumbOf: () => null });
  require.cache[file] = /** @type {any} */ ({ id: file, filename: file, loaded: true, exports: fake });
  delete require.cache[mainFile];
  let store = null;
  try {
    require(mainFile)({
      log: { info() {}, warn: (...a) => assert.fail(a.join(" ")), error() {} },
      hooks: { has: (id) => ["main:exportLocker", "main:lockerBeforeLoad", "main:botCarFor"].includes(id), after: (id, fn) => (hooks[id] = fn), around() {} },
      events: { on() {} },
      settings: { get: (k) => values[k], set: (k, v) => (values[k] = v) },
      store: { define: (schema) => (store = new SaveStore("car-presets", schema)), has: (s) => store.has(s) },
      data: { get: () => ({}), save() {} },
      actions: { register: (name, fn) => (actions[name] = fn) },
      game: { state: () => state, get: (_s, name) => (name === "userSideId" ? (_st, fx) => (fx.homeId === 10 || fx.awayId === 10 ? 10 : null) : vars[name]), save() {} },
      filesDir: dir,
    });
  } finally {
    if (real) require.cache[file] = real;
    else delete require.cache[file];
    delete require.cache[mainFile];
  }
  const hex = (code) => {
    const lo = locker.decode(code);
    const side = (s) => s && s.colors && [model.rgbToHex(s.colors.primary), model.rgbToHex(s.colors.secondary)];
    return lo && { blue: side(lo.blue), orange: side(lo.orange || lo.blue) };
  };
  return {
    state, values, actions, fixture, hooks, vars,
    api: () => api,
    /** the colours of each place: the match's code, the friends', free play's, the garage's (blue) */
    match: () => (hooks["main:exportLocker"](undefined, [fixture]), fs.existsSync(vars.bmDataFile("locker.txt")) ? hex(fs.readFileSync(vars.bmDataFile("locker.txt"), "utf8").trim()) : null),
    sent,
    friends: () => hex(api.matchNow().code),
    free: () => hex(api.freeCode().code),
    garage: (p) => {
      const v = actions.state(p);
      const at = (side) => {
        const l = LOOK.lookOf(v.data.presets[0], { side, own: v.own, clubKit: v.clubKit && v.club ? v.club : null });
        return [l.primary, l.secondary];
      };
      return { blue: at("blue"), orange: at("orange") };
    },
    hex,
  };
}

test("an orange club on the blue team: the away colours, in every place that shows the car", () => {
  const g = setup();
  const want = { blue: [NAVY, ORANGE], orange: [ORANGE, NAVY] };
  assert.deepEqual(g.match(), want, "the match");
  assert.deepEqual(g.hex(g.sent[0]), want, "our plugin in Rocket League");
  assert.deepEqual(g.friends(), want, "the friends");
  assert.deepEqual(g.free(), want, "free play");
  assert.deepEqual(g.garage(), want, "the garage");
  assert.deepEqual(g.garage({ fixture: 5 }), want, "the match preview");
});

test("a colour reads as one of Rocket League's teams, or as neither", () => {
  const all = (list) => list.map((c) => KIT.readsAs(c));
  assert.deepEqual(all([ORANGE, "#c41e2a", "#8a3b1c", "#7a1430", "#f0a020"]), Array(5).fill("orange"), "orange, red, brown, burgundy, amber");
  assert.deepEqual(all([BLUE, NAVY, "#5ec8f2", "#3b2a6b"]), Array(4).fill("blue"));
  assert.deepEqual(all([WHITE, "#161616", "#8b8d91", GREEN, "#8d4fc4", "#f07ab5", "#d9c08c", "#f3d33b"]), Array(8).fill(""));
  assert.equal(KIT.clean("#ABC"), "#aabbcc");
  assert.equal(KIT.clean("blue"), null);
});

test("the main colours stay where they fit; an away colour only on the side that needs it", () => {
  const two = (primary, secondary, o) => {
    const s = KIT.sides({ primary, secondary }, o);
    return [s.blue.primary, s.orange.primary];
  };
  assert.deepEqual(two(GREEN, WHITE), [GREEN, GREEN]);
  assert.deepEqual(two(NAVY, WHITE), [NAVY, WHITE], "a blue club on orange");
  assert.deepEqual(two(ORANGE, "#c41e2a"), [BLUE, ORANGE], "neither fits: the side's own colour");
  assert.equal(KIT.onSide({ primary: ORANGE, secondary: "#c41e2a" }, "blue").secondary, ORANGE, "with the club's as the accent");
  assert.deepEqual(two(GREEN, WHITE, { opp: "#2f8c58" }), [WHITE, GREEN], "too close to the opponents (they are orange)");
  assert.deepEqual(two(BLUE, ORANGE, { opp: "#2463c9" }), ["#57b5f0", ORANGE], "Rocket League's own blue is the opponents': a lighter one");
  assert.deepEqual(two(ORANGE, NAVY, { mode: "main" }), [ORANGE, ORANGE], "the setting: always the main colours");
  assert.deepEqual(two(GREEN, WHITE, { mode: "away" }), [WHITE, WHITE], "the setting: rather the second");
  assert.deepEqual(two(GREEN, ORANGE, { mode: "away" }), [GREEN, ORANGE], "but not to look like the others");
  // whatever the colours: never the other side's, never the opponents'
  for (const a of LOOK.SWATCHES) for (const b of LOOK.SWATCHES) for (const opp of LOOK.SWATCHES) {
    const x = KIT.onSide({ primary: a[0], secondary: b[0] }, "blue", { opp: opp[0] });
    assert.ok(KIT.readsAs(x.primary) !== "orange" && KIT.apart(x.primary, opp[0]) >= 25, [a[1], b[1], opp[1], x.primary].join(" "));
  }
});

test("against a club in the same colours: away in the match, for the friends and on its preview; the garage stays as it is", () => {
  const g = setup({ colours: [GREEN, WHITE], theirs: ["#2f8c58", NAVY], fixture: { homeId: 20, awayId: 10 } });
  assert.deepEqual(g.match().blue, [WHITE, GREEN]);
  assert.deepEqual(g.friends().blue, [WHITE, GREEN]);
  assert.deepEqual(g.garage({ fixture: 5 }).blue, [WHITE, GREEN]);
  assert.deepEqual(g.garage().blue, [GREEN, WHITE]);
});

test("ranked: the club the fixture only names for the books does not count as the opponent", () => {
  const g = setup({ colours: [GREEN, WHITE], theirs: [GREEN, NAVY], fixture: { rlcRanked: { mode: 2 } } });
  assert.deepEqual(g.match().blue, [GREEN, WHITE]);
});

test("the settings: main colours as before, the switch off, a match the game has no kit for, one without a fixture", () => {
  assert.deepEqual(setup({ settings: { clubAway: "main" } }).match(), { blue: [ORANGE, NAVY], orange: [ORANGE, NAVY] });
  const off = setup({ settings: { clubKit: false } });
  assert.equal(off.match(), null);
  assert.equal(off.friends(), null);
  const none = setup({ lockerKitFor: () => null });
  assert.equal(none.match(), null);
  assert.equal(none.friends(), null, "the friends see the same");
  // ranked or a drill together: no fixture, so the friends saw club colours the host's own car did not have
  const drill = setup({ pending: null });
  drill.api().wearTogether(null);
  assert.deepEqual(drill.hex(drill.sent[0]), drill.friends());
  assert.deepEqual(drill.friends().blue, [NAVY, ORANGE]);
});

test("a career from before the setting: automatic, and the plain switch works", () => {
  const g = setup({ settings: { clubAway: undefined } });
  assert.deepEqual(g.match().blue, [NAVY, ORANGE]);
  const m = JSON.parse(fs.readFileSync(path.join(PLUGIN, "plugin.json"), "utf8")).settings.find((s) => s.key === "clubAway");
  assert.deepEqual([m.default, m.options.map((o) => o.value)], ["auto", KIT.MODES]);
});

test("the team mates in the club's colours change along; a pro's own look and the opponents stay", () => {
  const rgb = model.hexToRgb;
  const side = (a, b, away) => ({ primary: rgb(a), secondary: rgb(b), away });
  let kit = { ...side(ORANGE, NAVY, false), blue: side(NAVY, ORANGE, true), orange: side(ORANGE, NAVY, false) };
  const state = { userTeamId: 10, userPlayerId: 1, pendingMatch: null, fixtures: [], players: [], teams: [] };
  let hook = null;
  mates(
    { game: { state: () => state, get: () => null }, settings: { get: () => true }, hooks: { has: () => true, after: (_id, fn) => (hook = fn) }, log: { info() {}, warn: (...a) => assert.fail(a.join(" ")) } },
    { isCareer: () => true, dataOf: () => ({ presets: [], active: 0 }), cat: () => null, wrapFits: () => false, send() {}, crewCode: () => ({}), kitNow: () => kit }
  );
  const build = (primary, teamId = 10, team = 0) => {
    const livery = { primary: rgb(primary), secondary: rgb(NAVY), teamColorId: 3, decalId: 7 };
    const car = hook({ type: "rlbot", name: "x", livery }, [{ id: 2, name: "x", teamId }, team, 0, { id: teamId }]);
    assert.deepEqual(livery.primary, rgb(primary), "the game's own object is left alone");
    return car.livery;
  };
  assert.deepEqual(build(ORANGE), { primary: rgb(NAVY), secondary: rgb(ORANGE), decalId: 7 });
  assert.deepEqual(build(GREEN).primary, rgb(GREEN));
  assert.deepEqual(build(ORANGE, 20, 1).primary, rgb(ORANGE));
  kit = { ...side(ORANGE, NAVY, false), blue: side(ORANGE, NAVY, false) };
  assert.equal(build(ORANGE).teamColorId, 3, "no clash: untouched");
  kit = null;
  assert.equal(build(ORANGE).teamColorId, 3, "club colours off: untouched");
});

test("the window: the colour sheet has each team's colours, the match preview is blue at home and away", () => {
  const club = KIT.sides({ primary: ORANGE, secondary: NAVY });
  const sheet = LOOK.colourSheet({}, { clubKit: club, side: "orange" });
  assert.deepEqual([sheet.blue.hex, sheet.orange.hex, sheet.accent.hex], [NAVY, ORANGE, NAVY]);
  assert.equal(LOOK.colourSheet({}, { clubKit: club, side: "blue" }).accent.hex, ORANGE);
  const src = fs.readFileSync(path.join(PLUGIN, "ui.js"), "utf8");
  assert.doesNotMatch(src, /awayId === c\.userTeamId \? "orange"/);
  assert.match(src, /invoke\("state", \{ fixture:/);
});

test("the live preview on the real car wears the club's colours too: a picked brown was on it and gone in the match", () => {
  const brown = { name: "A", items: {}, colors: { blue: "#8a3b1c", accent: "#d9c08c" }, wrap: { blue: "none" } };
  const g = setup();
  assert.deepEqual(g.api().inKit(brown, "blue"), { name: "A", items: {}, colors: { blue: NAVY, orange: ORANGE, accent: ORANGE } });
  assert.equal(g.api().inKit(brown, "orange").colors.accent, NAVY);
  assert.equal(setup({ settings: { clubKit: false } }).api().inKit(brown, "blue"), brown);
  assert.match(fs.readFileSync(path.join(PLUGIN, "bm.js"), "utf8"), /preset = api\.inKit\(preset/);
});
