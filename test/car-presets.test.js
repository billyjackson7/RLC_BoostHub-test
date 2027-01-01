"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const model = require("../core/plugins/car-presets/model");
const { SaveStore } = require("../core/kernel/storage");
const { validateManifest } = require("../core/kernel/manifest");
const { tempDir } = require("./fixtures/temp");

const PLUGIN = path.join(__dirname, "..", "core", "plugins", "car-presets");

// ------------------------------------------------------------------ a small item list in the game's format

const LISTS = {
  body: [[23, "Octane"], [4284, "Fennec"]],
  decal: [[100, "Flames", 0], [101, "Octane Stripes", 23], [102, "Fennec Dots", 4284], [103, "FaZe Clan (Away)", 23], [104, "FaZe Clan (Away)", 23], [105, "Plain Stripes", 23]],
  wheels: [[1580, "Zomba"], [376, "OEM"]],
  boost: [[32, "Standard"], [12968, "Dev Boost"]],
  antenna: [[1, "8-Ball"]],
  topper: [[5, "Halo"]],
  finish: [[270, "Matte"], [271, "Pearl"]],
  engine: [[7, "Thunder"]],
  trail: [[3224, "Laser Wave"]],
  goal: [[50, "Fireworks"]],
  anthem: [[9, "Anthem"]],
};
const itemIn = (list, id) => (LISTS[list] || []).find((x) => x[0] === id) || null;
const cat = { slots: model.slotsFrom(null), has: itemIn };

/** the game's locker module, as far as the plugin uses it (the real one encodes into the item mod code) */
function fakeLocker() {
  return {
    SLOTS: model.FALLBACK_SLOTS,
    PAINTS: ["None", "Crimson", "Lime", "Black", "Sky Blue", "Cobalt", "Burnt Sienna", "Forest Green", "Purple", "Pink", "Orange", "Grey", "Titanium White", "Saffron", "Gold", "Rose Gold", "White Gold", "Onyx", "Platinum"],
    MAX_PRESETS: 8,
    items: () => LISTS,
    itemIn,
    encode: (x) => "CODE:" + JSON.stringify(x),
    decode: (c) => (typeof c === "string" && c.startsWith("CODE:") ? JSON.parse(c.slice(5)) : null),
  };
}

// ------------------------------------------------------------------ the model

test("presets are checked: at most 8, names, unknown items and paints", () => {
  const raw = {
    active: 12,
    presets: Array.from({ length: 10 }, (_, i) => ({ name: i === 0 ? "  My   car  " : "", items: {} })),
  };
  raw.presets[0].items = {
    body: { id: 23, paint: 3 },
    wheels: { id: 1580, paint: 99 },
    boost: { id: 999999 }, // not in the game
    finish: { id: 270, paint: 5 }, // finishes take no paint
    nonsense: { id: 1 },
  };
  const d = model.normalise(raw, cat);
  assert.equal(d.presets.length, 8);
  assert.equal(d.active, 7);
  assert.equal(d.presets[0].name, "My car");
  assert.equal(d.presets[1].name, "Auto 2");
  assert.deepEqual(d.presets[0].items, { body: { id: 23, paint: 3 }, wheels: { id: 1580, paint: 18 }, finish: { id: 270, paint: 0 } });
  assert.deepEqual(model.normalise(null, cat), { active: 0, presets: [model.emptyPreset(1)] });
});

test("orange changes and colours are kept only when they mean something", () => {
  const p = model.cleanPreset(
    {
      name: "x",
      items: { wheels: { id: 1580, paint: 2 }, boost: { id: 32 } },
      orange: { wheels: { id: 1580, paint: 2 }, boost: { id: 0 }, trail: { id: 0 }, goal: { id: 50, paint: 10 } },
      colors: { blue: "#2F6FE0", orange: "orange", accent: "#ffffff" },
    },
    0,
    cat
  );
  // same as blue: dropped; "own" on orange only where blue sets something
  assert.deepEqual(p.orange, { boost: { id: 0, paint: 0 }, goal: { id: 50, paint: 10 } });
  assert.deepEqual(p.colors, { blue: "#2f6fe0", accent: "#ffffff" });
  assert.deepEqual(model.sideItems(p, "orange"), { wheels: { id: 1580, paint: 2 }, goal: { id: 50, paint: 10 } });
  assert.deepEqual(model.sideItems(p, "blue"), { wheels: { id: 1580, paint: 2 }, boost: { id: 32, paint: 0 } });
});

test("the old addon's presets are taken over (colours left out)", () => {
  const old = {
    locker: {
      on: true,
      clubKit: false,
      active: 1,
      presets: [
        { name: "Car 1", items: {} },
        { name: "Aqua Octane", items: { decal: { id: 100, paint: 12 }, wheels: { id: 1580, paint: 8 }, boost: { id: 32, paint: 0 } } },
      ],
    },
    colors: [null, 4],
    orange: [null, { wheels: { id: 1580, paint: 9 } }],
  };
  const d = model.importLegacy(old, cat);
  assert.equal(d.active, 1);
  assert.equal(d.presets[1].name, "Aqua Octane");
  assert.deepEqual(d.presets[1].orange, { wheels: { id: 1580, paint: 9 } });
  assert.equal(d.presets[1].colors, null);
  assert.equal(model.importLegacy({}, cat), null);
});

test("a pro's look becomes a preset with both teams", () => {
  const look = {
    id: "001",
    body: "Fennec",
    blue: { carId: 4284, decalId: 102, wheelsId: 1580, boostId: 12968, trailsId: 3224, paintFinishId: 270, customFinishId: 271, bodyPaintId: 3, decalPaintId: 0, wheelsPaintId: 12, boostPaintId: 0, trailsPaintId: 12 },
    orange: { carId: 4284, decalId: 102, wheelsId: 1580, boostId: 32, trailsId: 3224, paintFinishId: 270, customFinishId: 271, bodyPaintId: 3, wheelsPaintId: 12, trailsPaintId: 12 },
  };
  const p = model.proLook(look, "Squishy", cat);
  assert.equal(p.name, "Squishy Fennec");
  assert.deepEqual(p.items, {
    body: { id: 4284, paint: 3 },
    decal: { id: 102, paint: 0 },
    wheels: { id: 1580, paint: 12 },
    boost: { id: 12968, paint: 0 },
    finish: { id: 270, paint: 0 },
    accent: { id: 271, paint: 0 },
    trail: { id: 3224, paint: 12 },
  });
  assert.deepEqual(p.orange, { boost: { id: 32, paint: 0 } });
  assert.equal(model.proKey("Zen."), "zen");
});

// ------------------------------------------------------------------ the car for a match

const own = {
  version: 4,
  blue: { items: { 1: { id: 101, paint: 0 }, 2: { id: 376, paint: 0 }, 16: { id: 77, paint: 0 } }, colors: { primary: [10, 20, 30], secondary: [200, 200, 200] }, wheelTeam: 2 },
  orange: { items: { 2: { id: 376, paint: 0 } }, colors: null, wheelTeam: 0 },
};

test("the preset goes over your own item mod setup", () => {
  const p = model.cleanPreset({ items: { wheels: { id: 1580, paint: 4 }, boost: { id: 32 } } }, 0, cat);
  const lo = model.loadoutFor(p, { cat, own, drivenBody: 23 });
  assert.deepEqual(lo.blue.items, { 1: { id: 101, paint: 0 }, 2: { id: 1580, paint: 4 }, 3: { id: 32, paint: 0 }, 16: { id: 77, paint: 0 } });
  assert.deepEqual(lo.blue.colors, own.blue.colors); // no colours in the preset: yours stay
  assert.equal(lo.blue.wheelTeam, 2);
  assert.deepEqual(lo.orange.items, { 2: { id: 1580, paint: 4 }, 3: { id: 32, paint: 0 } });
});

test("decals follow the body", () => {
  // a decal made for the Fennec is not worn on an Octane...
  const fennecDecal = model.cleanPreset({ items: { decal: { id: 102 } } }, 0, cat);
  assert.equal(model.loadoutFor(fennecDecal, { cat, own: null, drivenBody: 23 }), null);
  // ...unless the preset brings the Fennec body
  const withBody = model.cleanPreset({ items: { body: { id: 4284, paint: 0 }, decal: { id: 102 } } }, 0, cat);
  const lo = model.loadoutFor(withBody, { cat, own, drivenBody: 23 });
  assert.deepEqual(lo.blue.items[0], { id: 4284, paint: 0 });
  assert.deepEqual(lo.blue.items[1], { id: 102, paint: 0 });
  // your own Octane decal does not fit the Fennec body of the preset
  const bodyOnly = model.cleanPreset({ items: { body: { id: 4284 } } }, 0, cat);
  assert.equal(model.loadoutFor(bodyOnly, { cat, own, drivenBody: 23 }).blue.items[1], undefined);
  // the body switched off in the settings: the garage body counts again, so your own Octane decal stays
  const withWheels = model.cleanPreset({ items: { body: { id: 4284 }, decal: { id: 102 }, wheels: { id: 1580 } } }, 0, cat);
  const off = model.loadoutFor(withWheels, { cat, own, drivenBody: 23, useBody: false });
  assert.equal(off.blue.items[0], undefined);
  assert.deepEqual(off.blue.items[1], { id: 101, paint: 0 });
  assert.deepEqual(off.blue.items[2], { id: 1580, paint: 0 });
  assert.equal(model.loadoutFor(withBody, { cat, own, drivenBody: 23, useBody: false }), null, "nothing of it is worn");
  // an unknown garage body: only decals made for every car are sure
  const universal = model.cleanPreset({ items: { decal: { id: 100 } } }, 0, cat);
  assert.deepEqual(model.loadoutFor(universal, { cat, own: null, drivenBody: 0 }).blue.items, { 1: { id: 100, paint: 0 } });
});

test("colours: per team, the accent for both, the club kit over everything", () => {
  const p = model.cleanPreset({ items: {}, colors: { blue: "#ff0000", accent: "#00ff00" } }, 0, cat);
  const lo = model.loadoutFor(p, { cat, own: null, drivenBody: 23 });
  assert.deepEqual(lo.blue.colors, { primary: [255, 0, 0], secondary: [0, 255, 0] });
  // the accent is for both teams, as the garage shows it: orange has no colour of its own here, so the team's goes with it
  const team = (side) => model.hexToRgb(LOOK.TEAM_DEFAULT[side]);
  assert.deepEqual(lo.orange.colors, { primary: team("orange"), secondary: [0, 255, 0] });
  const withOwn = model.loadoutFor(p, { cat, own, drivenBody: 23 });
  assert.deepEqual(withOwn.orange.colors, { primary: team("orange"), secondary: [0, 255, 0] });
  assert.deepEqual(model.TEAM_DEFAULT, LOOK.TEAM_DEFAULT, "the match and the garage know the same team colours");
  // an accent alone was dropped in every match while the garage showed it
  const accent = model.cleanPreset({ items: {}, colors: { accent: "#00ff00" } }, 0, cat);
  assert.deepEqual(model.loadoutFor(accent, { cat, own: null, drivenBody: 23 }).blue.colors, { primary: team("blue"), secondary: [0, 255, 0] });
  assert.deepEqual(model.loadoutFor(accent, { cat, own, drivenBody: 23 }).blue.colors, { primary: [10, 20, 30], secondary: [0, 255, 0] });
  const ownBoth = { ...own, orange: { ...own.orange, colors: { primary: [1, 2, 3], secondary: [4, 5, 6] } } };
  assert.deepEqual(model.loadoutFor(p, { cat, own: ownBoth, drivenBody: 23 }).orange.colors, { primary: [1, 2, 3], secondary: [0, 255, 0] });

  const kit = { decalId: 101, primary: [9, 9, 9], secondary: [8, 8, 8] };
  const k = model.loadoutFor(p, { cat, own: null, kit, drivenBody: 23 });
  assert.deepEqual(k.blue, { items: { 1: { id: 101, paint: 0 } }, colors: { primary: [9, 9, 9], secondary: [8, 8, 8] }, wheelTeam: 0 });
  assert.equal(k.orange, undefined); // the same on both teams: one side in the code
});

test("nothing to put on: no code, your car stays", () => {
  assert.equal(model.loadoutFor(model.emptyPreset(1), { cat, own, drivenBody: 23 }), null);
  assert.equal(model.loadoutFor(model.emptyPreset(1), { cat: null }), null);
});

// ------------------------------------------------------------------ with the game's own locker module, when it is installed

function gameLocker() {
  const asarFile = process.env.RLC_GAME_ASAR || path.join(os.homedir(), "Documents", "RL Career Core", "game", "resources", "app.asar.original");
  if (!fs.existsSync(asarFile)) return null;
  try {
    const asar = require("../installer/asar");
    const a = asar.readArchive(asarFile);
    const dir = tempDir("rlc-cp-game-");
    for (const f of ["setup/locker.js", "data/items.json", "data/presets.json"]) {
      const buf = asar.readFile(a, f);
      if (!buf) return null;
      fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), buf);
    }
    const lk = require(path.join(dir, "setup", "locker.js"));
    return Object.assign(lk, { pros: JSON.parse(fs.readFileSync(path.join(dir, "data", "presets.json"), "utf8")).players });
  } catch (e) {
    return null;
  }
}

test("with the game's locker: the code it makes reads back as the preset", (t) => {
  const lk = gameLocker();
  if (!lk) return t.skip("the game is not installed here");
  const gcat = { slots: model.slotsFrom(lk.SLOTS), has: (l, id) => lk.itemIn(l, id) };
  const items = lk.items();
  const wheels = items.wheels[0][0];
  const boost = items.boost[0][0];
  const body = items.body[0][0];
  const p = model.cleanPreset({ items: { body: { id: body, paint: 1 }, wheels: { id: wheels, paint: 4 } }, orange: { boost: { id: boost } }, colors: { blue: "#2f6fe0", accent: "#f2f2f0" } }, 0, gcat);
  const lo = model.loadoutFor(p, { cat: gcat, own: null, drivenBody: 0 });
  const back = lk.decode(lk.encode(lo));
  assert.deepEqual(back.blue.items[0], { id: body, paint: 1 });
  assert.deepEqual(back.blue.items[2], { id: wheels, paint: 4 });
  assert.deepEqual(back.orange.items[3], { id: boost, paint: 0 });
  assert.deepEqual(back.blue.colors.primary, [47, 111, 224]);
  assert.equal(gcat.slots.length, lk.SLOTS.length + 1);
});

test("with the game's data: every look of every pro is known, a whole car, and reads back from its code", (t) => {
  const lk = gameLocker();
  if (!lk) return t.skip("the game is not installed here");
  const gcat = { slots: model.slotsFrom(lk.SLOTS), has: (l, id) => lk.itemIn(l, id) };
  let n = 0;
  for (const [key, pro] of Object.entries(lk.pros))
    for (const look of pro.presets) {
      const p = model.proLook(look, pro.name, gcat);
      const side = look.blue || look.orange;
      const at = `${key}/${look.id}`;
      assert.equal(p.items.body && p.items.body.id, side.carId, at + ": the body");
      assert.equal(p.items.wheels && p.items.wheels.id, side.wheelsId, at + ": the wheels");
      assert.equal((p.items.decal && p.items.decal.id) || 0, side.decalId || 0, at + ": the decal");
      assert.equal(model.wrapOf(p, look.blue ? "blue" : "orange") === model.NO_DECAL, side.decalId === 0, at + ": none is said");
      const lo = model.loadoutFor(p, { cat: gcat, own: null, drivenBody: 23 });
      const back = lk.decode(lk.encode(lo));
      for (const s of ["blue", "orange"]) assert.deepEqual((back[s] || back.blue).items, (lo[s] || lo.blue).items, at + ": " + s);
      n++;
    }
  assert.ok(n > 100, n + " looks");
});

// ------------------------------------------------------------------ the main part, with a stand-in for the game

function setup(opts = {}) {
  const dir = tempDir("rlc-cp-");
  const lk = fakeLocker();
  const sent = [];
  const values = { ...(opts.settings || {}) };
  const defaults = { wear: true, clubKit: false, body: true, kickoff: true, importOld: true };
  const hooks = {};
  const actions = {};
  const events = {};
  let saves = 0;
  const globalData = {};
  const vars = {
    locker: lk,
    LOCKER_READY: false,
    bmDataFile: (name) => path.join(dir, "rlcareermode", name),
    ownItemModCode: () => (opts.own ? lk.encode(opts.own) : ""),
    drivenBody: () => opts.body || 23,
    rconSend: async (cmds) => {
      sent.push(cmds);
      return true;
    },
    lockerKitFor: (match, data) => (data.clubKit ? { decalId: 100, primary: [1, 1, 1], secondary: [2, 2, 2] } : null),
    presets: {
      players: () => ({
        squishymuffinz: {
          name: "Squishy",
          presets: [{ id: "001", body: "Fennec", blue: { carId: 4284, wheelsId: 1580, wheelsPaintId: 12 }, orange: { carId: 4284, wheelsId: 376 } }],
        },
      }),
    },
    ...(opts.vars || {}),
  };
  const state = opts.state || { mode: "player", teams: [{ id: 10, name: "Team Vitality" }], players: [{ id: 3, name: "Squishy" }], userTeamId: 10 };
  let store = null;
  const ctx = {
    log: { info() {}, warn() {}, error() {}, debug() {} },
    hooks: {
      has: (id) => ["main:exportLocker", "main:lockerBeforeLoad"].includes(id),
      after: (id, fn) => (hooks[id] = { kind: "after", fn }),
      around: (id, fn) => (hooks[id] = { kind: "around", fn }),
    },
    events: { on: (name, fn) => (events[name] = fn) },
    settings: {
      get: (k) => (k in values ? values[k] : defaults[k]),
      set: (k, v) => (values[k] = v),
    },
    store: {
      define: (schema) => (store = new SaveStore("car-presets", schema)),
      has: (s) => store.has(s),
    },
    data: { get: () => globalData, save: () => {} },
    actions: { register: (name, fn) => (actions[name] = fn) },
    game: { state: () => current.state, get: (_scope, name) => vars[name], save: () => saves++ },
  };
  const current = { state };
  require(path.join(PLUGIN, "main.js"))(ctx);

  // the game: exportLocker writes an empty file while its Locker is off, then our hook runs
  const exportLocker = (match) => {
    const file = vars.bmDataFile("locker.txt");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "\n");
    hooks["main:exportLocker"].fn(undefined, [match]);
  };
  const beforeLoad = () => hooks["main:lockerBeforeLoad"].fn(async () => false);
  const lockerTxt = () => fs.readFileSync(vars.bmDataFile("locker.txt"), "utf8").trim();
  return { ctx, actions, events, hooks, vars, current, sent, values, globalData, exportLocker, beforeLoad, lockerTxt, saves: () => saves, lk };
}

test("plugin.json is valid", () => {
  const { manifest, errors } = validateManifest(JSON.parse(fs.readFileSync(path.join(PLUGIN, "plugin.json"), "utf8")));
  assert.deepEqual(errors, []);
  assert.equal(manifest.id, "car-presets");
  assert.ok(manifest.settings.some((s) => s.key === "wear" && s.scope === "save"));
});

test("a team mate's colours: what the preset leaves free stays theirs", () => {
  const theirs = { blue: { items: {}, colors: { primary: [1, 2, 3], secondary: null }, wheelTeam: 0 } };
  const accent = model.cleanPreset({ items: {}, colors: { accent: "#00ff00" } }, 0, cat);
  const lo = model.loadoutFor(accent, { cat, own: theirs, drivenBody: 23 });
  assert.deepEqual([lo.blue.colors, lo.orange], [{ primary: [1, 2, 3], secondary: [0, 255, 0] }, undefined]);
  const blue = model.cleanPreset({ items: {}, colors: { blue: "#ff0000" } }, 0, cat);
  assert.deepEqual(model.loadoutFor(blue, { cat, own: theirs, drivenBody: 23 }).blue.colors, { primary: [255, 0, 0], secondary: [229, 229, 229] });
  // the plugin hands their own car over for that (mates.js), and only a preset with colours asks for it
  const src = fs.readFileSync(path.join(PLUGIN, "main.js"), "utf8");
  assert.match(src, /preset\.colors && livery && Array\.isArray\(livery\.primary\)/);
});

test("no decal: a preset can say it, the code cannot, so it goes beside it", () => {
  const own = { blue: { items: { 1: { id: 101, paint: 0 }, 2: { id: 376, paint: 0 } }, colors: null, wheelTeam: 0 } };
  const lo = (p, more) => model.loadoutFor(model.cleanPreset(p, 0, cat), { cat, own, drivenBody: 23, ...more });
  const wheels = { wheels: { id: 1580, paint: 0 } };
  assert.equal(lo({ items: wheels }).blue.items[1].id, 101, "an empty slot: the player's own decal, as ever");
  assert.equal(lo({ items: wheels }).bare, undefined);
  const none = lo({ items: wheels, wrap: { blue: "none" } });
  assert.deepEqual([none.blue.items[1], none.orange, none.bare], [undefined, undefined, { blue: true, orange: true }]);
  // on one team only, either way round, and with a decal of Rocket League's on the other
  assert.deepEqual(lo({ items: wheels, wrap: { blue: "none", orange: "" } }).bare, { blue: true });
  const orange = lo({ items: { decal: { id: 101 } }, wrap: { orange: "none" } });
  assert.deepEqual([orange.blue.items[1].id, orange.orange.items[1], orange.bare], [101, undefined, { orange: true }]);
  assert.ok(lo({ items: {}, wrap: { blue: "none" } }), "only that is a look too");
  const kit = { decalId: 101, primary: [9, 9, 9], secondary: [8, 8, 8] };
  assert.equal(lo({ items: wheels, wrap: { blue: "none" } }, { kit }).bare, undefined, "the club's look has its own decal");
  // what a version without it makes of the preset: nothing at all
  assert.equal(model.cleanWrap({ blue: "nothing known" }), null);
  // a team mate's car: the decal it was built with goes
  const car = model.crewLivery({ carId: 23, decalId: 101, decalPaintId: 2 }, model.cleanPreset({ items: wheels, wrap: { blue: "none" } }, 0, cat), { cat, side: "blue", wrapFits: () => false });
  assert.deepEqual([car.decalId, car.decalPaintId], [0, 0]);
});

test("a pro who drove without a decal: the player's own does not stay on", () => {
  const side = (decalId) => ({ carId: 23, wheelsId: 1580, ...(decalId === undefined ? {} : { decalId }) });
  const wrap = (blue, orange) => model.proLook({ body: "Octane", blue, orange }, "Zen", cat).wrap;
  assert.deepEqual(wrap(side(0), side(0)), { blue: "none" });
  assert.deepEqual(wrap(side(0), side(101)), { blue: "none", orange: "" });
  assert.deepEqual(wrap(side(101), side(0)), { orange: "none" });
  assert.equal(wrap(side(101), side(101)), undefined);
  assert.equal(wrap(side(), side()), undefined, "not known is not none");
});

test("the equipped preset is written for a career match and put on before the load", async () => {
  const g = setup({ own: { blue: { items: { 2: { id: 376, paint: 0 } }, colors: null, wheelTeam: 0 } } });
  const v = g.actions.save({ active: 1, presets: [{ name: "A", items: {} }, { name: "B", items: { wheels: { id: 1580, paint: 3 }, boost: { id: 32 } } }] });
  assert.equal(v.data.active, 1);
  assert.equal(g.saves(), 1);

  g.exportLocker({ id: 1, homeId: 10 });
  const code = g.lk.decode(g.lockerTxt());
  assert.deepEqual(code.blue.items, { 2: { id: 1580, paint: 3 }, 3: { id: 32, paint: 0 } });
  assert.equal(await g.beforeLoad(), true);
  assert.deepEqual(g.sent, [["rcon_refresh_allowed", "rlcareer_locker"]]);

  // watching a match: nothing is worn, the game's own (empty) file stays, the plugin is not asked
  g.exportLocker({ id: 2, spectating: true });
  assert.equal(g.lockerTxt(), "");
  assert.equal(await g.beforeLoad(), false);
  assert.equal(g.sent.length, 1);

  // switched off for this career
  g.values.wear = false;
  g.exportLocker({ id: 3 });
  assert.equal(g.lockerTxt(), "");
});

test("the club kit, and the game's own Locker coming back", () => {
  const g = setup({ settings: { clubKit: true } });
  g.exportLocker({ id: 1 });
  const code = g.lk.decode(g.lockerTxt());
  assert.deepEqual(code.blue.colors, { primary: [1, 1, 1], secondary: [2, 2, 2] });
  assert.deepEqual(code.blue.items[1], { id: 100, paint: 0 });

  g.vars.LOCKER_READY = true;
  g.exportLocker({ id: 2 });
  assert.equal(g.lockerTxt(), "");
});

test("a career that ran My Car Presets starts with those presets", () => {
  const state = {
    mode: "player",
    teams: [{ id: 10, name: "Team Vitality" }],
    players: [],
    userTeamId: 10,
    hubPlusData: { "car-presets": { locker: { active: 0, presets: [{ name: "Old one", items: { wheels: { id: 1580, paint: 1 } } }] } } },
  };
  const g = setup({ state });
  const v = g.actions.state();
  assert.equal(v.data.presets[0].name, "Old one");
  assert.ok(state.hubPlusData["car-presets"], "the old data is left where it is");
});

test("pros: the career's first, a look added as a preset", () => {
  const g = setup();
  const pros = g.actions.pros();
  assert.deepEqual(pros[0], { key: "squishymuffinz", name: "Squishy", looks: 1, inCareer: true });
  const pro = g.actions.pro({ key: "squishymuffinz" });
  assert.deepEqual(pro.looks[0].preset.orange, { wheels: { id: 376, paint: 0 } });
  const v = g.actions.addPro({ key: "squishymuffinz", id: "001" });
  assert.equal(v.index, 1);
  assert.equal(v.data.presets[1].name, "Squishy Fennec"); // "take this look": it is the one you drive from now on
  assert.equal(v.data.active, 1);
  const r = g.actions.addPro({ key: "squishymuffinz", id: "001", replace: 0 });
  assert.equal(r.index, 0);
  assert.equal(r.data.presets.length, 2);
  assert.equal(g.actions.equip({ index: 1 }).data.active, 1);
});

test("Kick Off wears the chosen preset of the last career", async () => {
  const g = setup();
  g.actions.save({ active: 0, presets: [{ name: "Gold", items: { wheels: { id: 1580, paint: 14 } } }] });
  const ko = g.actions.kickoff();
  assert.equal(ko.club, "Team Vitality");
  assert.equal(ko.use, -1);
  assert.deepEqual(ko.presets.map((p) => p.name), ["Gold"]);

  // a Kick Off match: no save, state.kickoff
  g.current.state = { kickoff: true, mode: "manager", teams: [], players: [] };
  g.exportLocker({ id: 1 });
  assert.equal(g.lockerTxt(), "", "your garage look by default");
  assert.equal(await g.beforeLoad(), false);

  g.actions.kickoffUse({ index: 0 });
  g.exportLocker({ id: 2 });
  assert.deepEqual(g.lk.decode(g.lockerTxt()).blue.items, { 2: { id: 1580, paint: 14 } });
  assert.equal(await g.beforeLoad(), true);
  assert.throws(() => g.actions.save({ presets: [] }), /no career/);
});

// ------------------------------------------------------------------ the editor's car: look.js, decal pictures, store compatibility

const LOOK = require("../core/plugins/car-presets/look");
const PAINT_NAMES = fakeLocker().PAINTS;
const nameIn = (list, id) => {
  const x = itemIn(list === "accent" ? "finish" : list, id);
  return x ? x[1] : "";
};

test("look: the colours come from the club kit, then the preset, then your own, then the team default", () => {
  const preset = { name: "P", items: {}, orange: null, colors: { blue: "#112233", orange: null, accent: "#AABBCC" } };
  const own = { blue: { items: {}, colors: { primary: "#010203", secondary: "#040506" } }, orange: null };

  let l = LOOK.lookOf(preset, { side: "blue", own, paints: PAINT_NAMES });
  assert.equal(l.primary, "#112233");
  assert.equal(l.secondary, "#aabbcc");
  assert.equal(l.ownColours, false);

  // orange has no colour of its own in the preset: your own orange (here: your blue, no orange set) shows
  l = LOOK.lookOf(preset, { side: "orange", own, paints: PAINT_NAMES });
  assert.equal(l.primary, "#010203");

  l = LOOK.lookOf({ name: "E", items: {} }, { side: "orange", own: null });
  assert.equal(l.primary, LOOK.TEAM_DEFAULT.orange);
  assert.equal(l.secondary, LOOK.ACCENT_DEFAULT);
  assert.equal(l.ownColours, true);

  l = LOOK.lookOf({ ...preset, items: { decal: { id: 101, paint: 0 } } }, { side: "blue", clubKit: { primary: "#FF0000", secondary: null } });
  assert.equal(l.primary, "#ff0000");
  assert.equal(l.secondary, LOOK.ACCENT_DEFAULT);
  assert.equal(l.decalId, 0, "the club kit brings its own decal");
});

test("look: items on your own fall back to your item mod setup; rims, finish and body", () => {
  const own = { blue: { items: { wheels: { id: 376, paint: 13 }, finish: { id: 270, paint: 0 }, body: { id: 4284, paint: 0 } } } };
  const preset = { name: "P", items: { decal: { id: 101, paint: 0 }, accent: { id: 271, paint: 0 } } };
  const l = LOOK.lookOf(preset, { side: "blue", own, paints: PAINT_NAMES, name: nameIn });
  assert.equal(l.rim, LOOK.PAINTS.Saffron[0], "own Saffron wheels");
  assert.equal(l.decalId, 101);
  assert.deepEqual(l.finish, LOOK.finishLook("Matte"));
  assert.deepEqual(l.accentFinish, LOOK.finishLook("Pearl"));
  assert.equal(l.bodyId, 4284);
  assert.equal(l.bodyName, "Fennec");

  const noBody = LOOK.lookOf({ name: "Q", items: { body: { id: 23, paint: 0 } } }, { useBody: false, own, name: nameIn });
  assert.equal(noBody.bodyId, 4284, "body switched off: your garage car");
  assert.equal(LOOK.lookOf({ name: "R", items: {} }, {}).rim, LOOK.RIM_DEFAULT);

  // orange changes go over the blue items; an empty orange slot means "your own"
  const p2 = { name: "S", items: { wheels: { id: 1580, paint: 1 }, boost: { id: 32, paint: 0 } }, orange: { wheels: { id: 376, paint: 6 }, boost: null } };
  assert.deepEqual(LOOK.sideItems(p2, "orange"), { wheels: { id: 376, paint: 6 } });
  assert.deepEqual(LOOK.sideItems(p2, "blue"), p2.items);
  assert.deepEqual(LOOK.sideItems(p2, "orange"), model.sideItems(p2, "orange"), "the window and the main part agree");
});

test("look: finishes by name, paint swatches, the few key items", () => {
  assert.ok(LOOK.finishLook("Brushed Metal").metalness > 0.8);
  assert.ok(LOOK.finishLook("Matte").roughness > 0.7);
  assert.ok(LOOK.finishLook("Pearlescent").roughness < 0.3);
  assert.equal(LOOK.paintHex(PAINT_NAMES, 0), null, "unpainted");
  assert.equal(LOOK.paintHex(PAINT_NAMES, 1), LOOK.PAINTS.Crimson[0]);
  assert.equal(LOOK.rgbHex([229, 180, 83]), "#e5b453");
  for (const [hexv, de] of LOOK.SWATCHES) {
    assert.match(hexv, /^#[0-9a-f]{6}$/);
    assert.ok(!de.includes("ß"), "Swiss spelling: " + de);
  }
  for (const [, [hexv, de]] of Object.entries(LOOK.PAINTS)) {
    assert.match(hexv, /^#[0-9a-f]{6}$/);
    assert.ok(!de.includes("ß"), "Swiss spelling: " + de);
  }
  const p = { name: "K", items: { trail: { id: 3224, paint: 0 }, wheels: { id: 1580, paint: 0 }, body: { id: 23, paint: 0 }, decal: { id: 999, paint: 0 } } };
  assert.deepEqual(LOOK.keyItems(p, nameIn, 3), [["body", "Octane"], ["wheels", "Zomba"], ["trail", "Laser Wave"]]);
});

test("decal pictures: the game's list first, through the game's own reader", () => {
  const loads = [];
  const g = setup({
    vars: {
      clubDecal: {},
      decalAssets: () => ({ 101: "Skin_Octane_Club01", 555: "Skin_Unknown" }),
      clubDecalReader: () => ({
        load: (asset) => {
          loads.push(asset);
          return { kind: "octane", asset, images: { diffuse: "data:image/png;base64,AAAA" } };
        },
      }),
    },
  });
  const c = g.actions.catalogue();
  assert.equal(c.ok, true);
  assert.deepEqual(c.art, [101], "555 is not in the item list");
  assert.deepEqual(g.actions.decalArt({ id: 101 }), { kind: "octane", asset: "Skin_Octane_Club01", images: { diffuse: "data:image/png;base64,AAAA" } });
  assert.equal(g.actions.decalArt({ id: 100 }), null, "no picture for an ordinary decal");
  assert.equal(g.actions.decalArt({}), null);
  assert.deepEqual(loads, ["Skin_Octane_Club01"]);

  // a reader that fails, or no reader in this game version: no picture, no error
  const bad = setup({ vars: { clubDecal: {}, decalAssets: () => ({ 101: "skin_octane_x" }), clubDecalReader: () => ({ load: () => { throw new Error("broken package"); } }) } });
  assert.equal(bad.actions.decalArt({ id: 101 }), null);
  const none = setup();
  assert.equal(none.actions.decalArt({ id: 101 }), null);
  assert.deepEqual(none.actions.catalogue().art, []);
});

test("the editor's view: your own setup and the club colours", () => {
  const g = setup({
    own: { blue: { items: { 2: { id: 1580, paint: 3 } }, colors: { primary: [36, 99, 201], secondary: [255, 255, 255] } }, orange: null },
    state: { mode: "player", teams: [{ id: 10, name: "Team Vitality", colors: ["#FFE600", "#000000"] }], players: [], userTeamId: 10 },
  });
  const v = g.actions.state();
  assert.equal(v.career, true);
  assert.deepEqual(v.own.blue.items.wheels, { id: 1580, paint: 3 });
  assert.deepEqual(v.own.blue.colors, { primary: "#2463c9", secondary: "#ffffff" });
  assert.deepEqual(v.own.orange, v.own.blue, "no orange of your own: your blue");
  const { blue, orange, ...club } = v.club; // what each team wears: test/car-presets-club.test.js
  assert.deepEqual(club, { name: "Team Vitality", primary: "#ffe600", secondary: "#000000" });
  assert.deepEqual([blue, orange], Array(2).fill({ primary: "#ffe600", secondary: "#000000", away: false }));
  assert.equal(setup().actions.state().club, null, "a club without colours");
  assert.equal(setup().actions.state().own, null, "no item mod setup");
});

test("Kick Off hands over the whole preset for its car picture", () => {
  const g = setup();
  g.actions.save({ active: 0, presets: [{ name: "Gold", items: { wheels: { id: 1580, paint: 14 } }, colors: { blue: "#112233", orange: null, accent: null } }] });
  const ko = g.actions.kickoff();
  assert.deepEqual(ko.presets[0].preset.items, { wheels: { id: 1580, paint: 14 } });
  assert.equal(ko.presets[0].preset.colors.blue, "#112233");
});

test("store compatibility: a career saved by the earlier version opens unchanged", () => {
  // what version 0.1 of the plugin wrote into a save (the format is still version 1)
  const saved = {
    active: 1,
    presets: [
      { name: "Alt", items: { wheels: { id: 1580, paint: 3 }, boost: { id: 32, paint: 0 } }, orange: null, colors: null },
      { name: "Neu", items: { decal: { id: 101, paint: 0 }, body: { id: 23, paint: 0 } }, orange: { boost: { id: 12968, paint: 0 } }, colors: { blue: "#2463c9", orange: "#e8761e", accent: "#ffffff" } },
    ],
  };
  const state = {
    mode: "player",
    teams: [{ id: 10, name: "Team Vitality" }],
    players: [],
    userTeamId: 10,
    // an old My Car Presets entry must not overwrite presets that are already there
    hubPlusData: { "car-presets": { locker: { active: 0, presets: [{ name: "Legacy", items: {} }] } } },
    rlcCore: { v: 1, settings: {}, plugins: { "car-presets": { v: 1, data: JSON.parse(JSON.stringify(saved)) } } },
  };
  const g = setup({ state });
  const v = g.actions.state();
  // (every preset has got an id: a team mate names one by it)
  const plain = (d) => ({ ...d, presets: d.presets.map(({ id, ...p }) => p) });
  assert.deepEqual(v.data.presets.map((p) => p.id), ["p1", "p2"]);
  assert.deepEqual(plain(v.data), saved);
  assert.equal(state.rlcCore.plugins["car-presets"].v, 1);

  // and it is worn as before
  g.exportLocker({ id: 1, homeId: 10 });
  const code = g.lk.decode(g.lockerTxt());
  assert.deepEqual(code.blue.items[1], { id: 101, paint: 0 });
  assert.deepEqual(code.orange.items[3], { id: 12968, paint: 0 });

  // a save written back keeps exactly the same shape
  const again = g.actions.save(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(plain(again.data), saved);
  assert.deepEqual(Object.keys(state.rlcCore.plugins["car-presets"]).sort(), ["data", "v"]);
});

test("plugin.json: description and features in German and English, Swiss spelling", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(PLUGIN, "plugin.json"), "utf8"));
  assert.equal(typeof raw.description.de, "string");
  assert.equal(typeof raw.description.en, "string");
  assert.ok(raw.features.length >= 5 && raw.features.length <= 9);
  for (const f of [raw.description, ...raw.features]) {
    assert.ok(f.de && f.en);
    assert.ok(!f.de.includes("ß"), f.de);
  }
  assert.deepEqual(raw.renderer, ["look.js", "stand-in.js", "stage.js", "decal-fx.js", "every-car-draw.js", "decal-kit.js", "studio.js", "show-car.js", "decals-ui.js", "gifts-ui.js", "ui.js", "cards.js"]);
});

test("the window part: no sharp s anywhere in the German texts", () => {
  for (const f of ["ui.js", "look.js", "stage.js", "main.js", "kickoff.css"]) {
    const src = fs.readFileSync(path.join(PLUGIN, f), "utf8");
    assert.ok(!src.includes("ß"), f);
  }
});

test("a car without a 3D model stands once on the game's own pages, not side by side", () => {
  // these pages never get the garage's own style (PAGE_CSS): the picture's rules have to be in kickoff.css
  const css = fs.readFileSync(path.join(PLUGIN, "kickoff.css"), "utf8");
  const rule = css.match(/([^{}]*\.cp-mp-img\.cp-bodypic[^{}]*)\{([^}]*)\}/);
  assert.ok(rule, "no rule for the picture");
  assert.match(rule[1], /\.cp-ko-img\.cp-bodypic/);
  assert.match(rule[2], /background-repeat: no-repeat/);
  assert.match(rule[2], /background-size: contain/);
});

// ------------------------------------------------------------------ decals found by name among Rocket League's packages

const DECALS = require("../core/plugins/car-presets/decals");

test("decal packages: found by the decal's name, the Octane's version, the right side", () => {
  assert.deepEqual(DECALS.parseName("FaZe Clan (Away)"), { club: "FaZe Clan", side: "away" });
  assert.deepEqual(DECALS.parseName("Team Vitality 2024"), { club: "Team Vitality", side: null });
  assert.deepEqual(DECALS.parseName("Team Vitality (2025)"), { club: "Team Vitality", side: null });
  assert.deepEqual(DECALS.tokens("Team Vitality"), ["teamvitality", "vitality"]);

  const files = [
    "skin_octane_FazeClan_A_SF.upk",
    "skin_octane_fazeclan_away_SF.upk",
    "skin_octane_fazeclan_away_T_SF.upk", // a thumbnail: never
    "Skin_Octane_FaZeClan_Home_SF.upk",
    "skin_octane_fazeclan_SF.upk",
    "skin_octane_fazeclanx_SF.upk", // another name that only starts the same
    "skin_grain_fazeclan_away_SF.upk",
    "skin_grain_vitality_SF.upk",
    "skin_octane_vitality_SF.upk",
    "skin_autovitality_01_SF.upk",
    "Body_Octane_SF.upk",
  ];
  const idx = DECALS.indexFiles(files);
  assert.deepEqual(DECALS.candidates("FaZe Clan (Away)", 23, idx), ["skin_octane_FazeClan_A", "skin_octane_fazeclan_away"]);
  assert.deepEqual(DECALS.candidates("FaZe Clan (Away)", 4284, idx), ["skin_octane_FazeClan_A", "skin_octane_fazeclan_away"], "a Fennec decal: its Octane twin");
  assert.deepEqual(DECALS.candidates("FaZe Clan (Home)", 23, idx), ["Skin_Octane_FaZeClan_Home", "skin_octane_fazeclan"]);
  assert.deepEqual(DECALS.candidates("FaZe Clan", 23, idx), ["skin_octane_fazeclan", "Skin_Octane_FaZeClan_Home"]);
  assert.deepEqual(DECALS.candidates("Team Vitality (2026)", 0, idx), ["skin_autovitality_01", "skin_octane_vitality"]);
  assert.deepEqual(DECALS.candidates("Flames", 23, idx), []);
  assert.deepEqual(DECALS.candidates("FaZe Clan (Away)", 23, new Map()), []);
  assert.equal(DECALS.octaneTwin("skin_grain_vitality", idx), "skin_octane_vitality");
  assert.equal(DECALS.octaneTwin("skin_octane_vitality", idx), null);
  assert.equal(DECALS.forOctane("skin_autovitality_01"), true);
  assert.equal(DECALS.forOctane("skin_grain_vitality"), false);
});

test("decal pictures without the game's reader: one made from the game's module, results remembered", () => {
  const dir = tempDir("rlc-cp-rl-");
  const cooked = path.join(dir, "TAGame", "CookedPCConsole");
  fs.mkdirSync(cooked, { recursive: true });
  for (const f of ["skin_octane_FazeClan_A_SF.upk", "skin_octane_fazeclan_away_SF.upk", "skin_octane_plain_SF.upk"]) fs.writeFileSync(path.join(cooked, f), "");
  const made = [];
  const loads = [];
  const warns = [];
  const infos = [];
  const gameRequire = (m) => {
    assert.equal(m, "./setup/club-decal");
    return {
      create: (opts) => {
        made.push(opts);
        return {
          load: (asset) => {
            loads.push(asset);
            return /fazeclan/i.test(asset) ? { kind: "season", asset, images: { bg: "data:image/png;base64,QQ==" } } : null;
          },
        };
      },
    };
  };
  const g = setup({
    vars: {
      clubDecal: null, // a game built without its player career: no reader of its own
      clubDecalReader: () => {
        throw new Error("must not be called");
      },
      decalAssets: () => ({}),
      require: gameRequire,
      machine: { rl: { dir: path.join(dir, "Binaries", "Win64") } },
      app: { getPath: () => path.join(dir, "userData") },
    },
  });
  g.ctx.log.warn = (m) => warns.push(m);
  g.ctx.log.info = (m) => infos.push(m);

  const c = g.actions.catalogue();
  assert.deepEqual(c.art, []);
  assert.deepEqual(c.maybe, [103, 104], "both FaZe Clan (Away), not the plain one (no package by that name)");

  // two decals of the same name: each its own package
  assert.equal(g.actions.decalArt({ id: 103 }).asset, "skin_octane_FazeClan_A");
  assert.equal(g.actions.decalArt({ id: 104 }).asset, "skin_octane_fazeclan_away");
  assert.equal(made.length, 1);
  assert.equal(made[0].cookedDir, cooked);
  assert.equal(made[0].cacheDir, path.join(dir, "userData", "decal-cache"));
  assert.deepEqual(g.globalData.art.ids, { 103: "skin_octane_FazeClan_A", 104: "skin_octane_fazeclan_away" });
  assert.deepEqual(g.actions.catalogue().art, [103, 104]);

  // a decal with no package: nothing read, remembered
  assert.equal(g.actions.decalArt({ id: 105 }), null);
  assert.equal(g.globalData.art.ids[105], "");
  const before = loads.length;
  g.actions.decalArt({ id: 103 });
  assert.equal(loads.length, before + 1, "what worked is read straight away");
  assert.deepEqual(warns, []);

  // a package without a decal picture: one line in the log, with the reason
  fs.writeFileSync(path.join(cooked, "skin_octane_flames_SF.upk"), "");
  const g2 = setup({ vars: { clubDecal: null, decalAssets: () => ({}), require: gameRequire, machine: { rl: { dir: path.join(dir, "Binaries", "Win64") } }, app: { getPath: () => dir } } });
  const lines = [];
  g2.ctx.log.info = (m) => lines.push(m);
  assert.equal(g2.actions.decalArt({ id: 100 }), null);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /Flames.*skin_octane_flames: no decal texture/);
  assert.equal(g2.globalData.art.ids[100], "");
  assert.deepEqual(g2.actions.catalogue().maybe, [103, 104]);

  // the game has not found Rocket League: no reader, nothing remembered, said once
  const g3 = setup({ vars: { clubDecal: null, decalAssets: () => ({}), require: gameRequire, machine: null, app: null } });
  const w3 = [];
  g3.ctx.log.warn = (m) => w3.push(m);
  assert.equal(g3.actions.decalArt({ id: 103 }), null);
  assert.equal(g3.actions.decalArt({ id: 104 }), null);
  assert.deepEqual(g3.globalData.art.ids, {});
  assert.equal(w3.length, 1);
  assert.match(w3[0], /decal pictures are off: the game has not found Rocket League/);
  // ... and once it has, the pictures come
  g3.vars.machine = { rl: { dir: path.join(dir, "Binaries", "Win64") } };
  g3.vars.app = { getPath: () => dir };
  assert.equal(g3.actions.decalArt({ id: 103 }).asset, "skin_octane_FazeClan_A");
});

test("car presets: a preset from a design code (decoded): known items in their slots, orange only where it differs, colours", () => {
  const M = require("../core/plugins/car-presets/model");
  const known = { bodies: [23, 4284], decals: [500], wheels: [376], boosts: [63] };
  const cat = {
    slots: [
      { key: "body", index: 0, list: "bodies", paint: true },
      { key: "decal", index: 1, list: "decals", paint: true },
      { key: "wheels", index: 2, list: "wheels", paint: true },
      { key: "boost", index: 3, list: "boosts", paint: false },
    ],
    has: (list, id) => (known[list] || []).includes(id),
  };
  const decoded = {
    blue: { items: { 0: { id: 4284, paint: 0 }, 1: { id: 500, paint: 3 }, 2: { id: 376, paint: 0 }, 3: { id: 63, paint: 0 }, 7: { id: 99999, paint: 0 } }, colors: { primary: [20, 184, 122], secondary: [16, 16, 16] } },
    orange: { items: { 0: { id: 4284, paint: 0 }, 1: { id: 500, paint: 3 }, 2: { id: 376, paint: 5 }, 3: { id: 63, paint: 0 } }, colors: { primary: [255, 120, 0], secondary: [16, 16, 16] } },
  };
  const p = M.fromLoadout(decoded, cat, "Mine");
  assert.equal(p.name, "Mine");
  assert.deepEqual(p.items, { body: { id: 4284, paint: 0 }, decal: { id: 500, paint: 3 }, wheels: { id: 376, paint: 0 }, boost: { id: 63, paint: 0 } });
  assert.deepEqual(p.orange, { wheels: { id: 376, paint: 5 } }, "orange keeps only what differs");
  assert.deepEqual(p.colors, { blue: "#14b87a", orange: "#ff7800", accent: "#101010" });
  assert.equal(M.fromLoadout({ blue: { items: { 0: { id: 7, paint: 0 } } } }, cat, "x"), null, "nothing known: no preset");
  assert.equal(M.fromLoadout(null, cat), null);
});

test("a design taken over from a code is the car you drive", () => {
  const g = setup();
  g.lk.decode = () => ({ blue: { items: { 2: { id: 1580, paint: 3 } }, colors: null } });
  g.actions.save({ active: 0, presets: [{ name: "A", items: {} }] });
  const r = g.actions.importCode({ code: "hAZKC1wAHESq" });
  assert.equal(r.index, 1);
  assert.equal(r.data.active, 1);
});

test("with the game's data: a code of team colours alone reads back, a colour for each team", (t) => {
  const lk = gameLocker();
  if (!lk) return t.skip("the game is not installed here");
  const side = (primary) => ({ items: {}, colors: { primary, secondary: [255, 255, 255] }, wheelTeam: 0 });
  const code = lk.encode({ blue: side([10, 31, 68]), orange: side([250, 225, 0]) });
  assert.match(code, /^[A-Za-z0-9+/=]{8,400}$/, "as the plugin and a friend's hub take it");
  const back = lk.decode(code);
  assert.deepEqual([back.blue.colors.primary, back.orange.colors.primary], [[10, 31, 68], [250, 225, 0]]);
});

test("team colours: a club match in the clubs' colours, everything else as it was", () => {
  const state = {
    mode: "player", userTeamId: 10, userPlayerId: 3, players: [{ id: 3, name: "Me", teamId: 10 }],
    teams: [{ id: 10, name: "Us", colors: ["#ff6a00", "#0a1f44"] }, { id: 11, name: "Them", colors: ["#fae100", "#101010"] }],
    fixtures: [{ id: 1, homeId: 10, awayId: 11 }, { id: 2, homeId: 10, awayId: 11, rlcRanked: {} }],
  };
  const g = setup({ state });
  g.exportLocker({ id: 1 });
  assert.equal(g.lockerTxt(), "", "the default changes nothing");
  g.values.teamColours = "clubs";
  g.exportLocker({ id: 1 });
  const code = g.lk.decode(g.lockerTxt());
  // orange on blue against yellow: our second colour
  assert.deepEqual([code.blue.colors.primary, code.orange.colors.primary], [[10, 31, 68], [250, 225, 0]]);
  g.exportLocker({ id: 2 });
  assert.equal(g.lockerTxt(), "", "ranked stays blue and orange");
  g.values.wear = false;
  g.exportLocker({ id: 1 });
  assert.deepEqual(g.lk.decode(g.lockerTxt()).blue.items, {}, "no preset worn: the colours alone");
  g.vars.LOCKER_READY = true;
  g.exportLocker({ id: 1 });
  assert.equal(g.lockerTxt(), "");
});
