"use strict";

// Ranked profile pictures and player banners (core/plugins/ranked/profiles.js): what they replace comes back.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const makeProfiles = require("../core/plugins/ranked/profiles");
const { tempDir } = require("./fixtures/temp");

const ASSETS = path.join(__dirname, "..", "core", "assets");

function boot(t, o = {}) {
  const root = tempDir("rlc-profiles-");
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, "photos"), keep = path.join(root, "keep");
  fs.mkdirSync(dir);
  const make = () =>
    makeProfiles({
      photos: () => dir, keep: () => keep, assets: ASSETS, log: { warn() {} },
      image: (file) => (fs.existsSync(file) ? Buffer.from("picture " + path.basename(file)) : null),
      banners: async (specs) => specs.map((s) => Buffer.from(`banner ${s.name} ${s.look ? s.look.style : "standard"}`)),
      ...o,
    });
  return { dir, make, has: (f) => (fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), "utf8") : null), put: (f, x) => fs.writeFileSync(path.join(dir, f), x) };
}

test("ranked profiles: a picture and a banner for everybody, the faces come back for the next match", async (t) => {
  const b = boot(t);
  b.put("zen.png", "face of Zen");
  b.put("_banner_zen.png", "blue banner");
  b.put("vatira.png", "face of Vatira");
  const p = b.make();
  assert.equal(await p.wear([{ name: "Zen" }, { name: "[GG] grinder_7" }, { name: "Vatira", own: true }]), 2);
  assert.match(b.has("zen.png"), /^picture av-\d+\.jpg$/);
  assert.match(b.has("_banner_zen.png"), /^banner Zen /);
  assert.match(b.has("gggrinder7.png"), /^picture /, "by the name in the game, the clan tag with it");
  assert.equal(b.has("vatira.png"), "face of Vatira", "a picture the user chose stays");
  assert.match(b.has("_banner_vatira.png"), /^banner /);
  assert.ok(p.restore());
  assert.equal(b.has("zen.png"), "face of Zen");
  assert.equal(b.has("_banner_zen.png"), "blue banner");
  assert.deepEqual(fs.readdirSync(b.dir).sort(), ["_banner_zen.png", "vatira.png", "zen.png"], "nothing of ours stays");
  assert.equal(p.restore(), false, "once");
});

test("ranked profiles: from ranked match to ranked match, and after a hub that ended in one", async (t) => {
  const b = boot(t);
  b.put("zen.png", "face of Zen");
  const p = b.make();
  await p.wear([{ name: "Zen" }]);
  const zen = b.has("zen.png");
  await p.wear([{ name: "Zen" }, { name: "nass" }]);
  assert.equal(b.has("zen.png"), zen, "the same picture in every match");
  // the hub is gone without a word: the next one puts the face back
  assert.ok(b.make().restore());
  assert.deepEqual(fs.readdirSync(b.dir), ["zen.png"]);
  assert.equal(b.has("zen.png"), "face of Zen");
});

test("ranked profiles: banners that are done late do not land in the next match", async (t) => {
  let done = () => {};
  const b = boot(t, { banners: () => new Promise((r) => (done = () => r([Buffer.from("late")]))) });
  const p = b.make();
  const first = p.wear([{ name: "Zen" }]);
  p.restore(); // a match of the club starts
  done();
  await first;
  assert.deepEqual(fs.readdirSync(b.dir), []);
});

test("ranked profiles: never the same picture twice in a match", async (t) => {
  const b = boot(t);
  const same = ["JiiYee", "Blaze.no"]; // one picture by their names alone
  await b.make().wear([...same, "Zen", "nass"].map((name) => ({ name })));
  assert.equal(new Set(["jiiyee", "blazeno", "zen", "nass"].map((k) => b.has(k + ".png"))).size, 4);
});

test("ranked profiles: no folder, nobody, no drawing: nothing happens", async (t) => {
  const b = boot(t, { banners: async () => [], image: () => null });
  assert.equal(await b.make().wear([{ name: "Zen" }, { name: "★" }, null]), 0);
  assert.equal(await makeProfiles({ photos: () => null, keep: () => b.dir, assets: ASSETS, log: { warn() {} } }).wear([{ name: "Zen" }]), 0);
  assert.deepEqual(fs.readdirSync(b.dir), []);
});

test("ranked profiles: a banner by the name alone, every style in use, some keep the standard one", () => {
  const { bannerOf, STYLES } = makeProfiles;
  assert.deepEqual(bannerOf("Zen"), bannerOf("zen"));
  const all = Array.from({ length: 2000 }, (_, i) => bannerOf("player" + i));
  const plain = all.filter((x) => !x).length;
  assert.ok(plain > 140 && plain < 260, String(plain));
  assert.equal(new Set(all.filter(Boolean).map((x) => x.style)).size, STYLES.length);
});

test("ranked profiles: RL Career Hub's plugin is loaded anew only when somebody comes with another picture", (t) => {
  const p = boot(t).make();
  const as = (kind, ...names) => names.map((name) => ({ name, kind }));
  assert.equal(p.seen(100, as("face", "Zen", "nass")), false, "a match of the club: the first in this Rocket League");
  assert.equal(p.seen(100, as("profile", "grinder")), false, "ranked against nobody known");
  assert.equal(p.seen(100, as("profile", "Zen")), true, "ranked against somebody whose face it has");
  assert.equal(p.seen(100, as("profile", "Zen")), false, "again: nothing new");
  assert.equal(p.seen(100, as("face", "nass")), false, "forgotten when it was loaded anew");
  assert.equal(p.seen(100, as("face", "Zen")), true, "back in the club's match");
  assert.equal(p.seen(200, as("profile", "Zen")), false, "another Rocket League has nothing loaded");
  assert.equal(p.seen(0, as("face", "Zen")), false, "closed: it opens for this match");
  assert.equal(p.seen(300, as("profile", "zen")), true, "the one that opened for it");
});

test("ranked profiles: a title on the banner can be read", () => {
  const { titleOf } = makeProfiles;
  assert.equal(titleOf(null), null);
  assert.equal(titleOf({ text: "" }), null);
  assert.deepEqual(titleOf({ text: "S16 Grand Champion", color: "FF2A1A", glow: "ff2a1a" }), { text: "S16 GRAND CHAMPION", color: "#ff2a1a", glow: "#05070d" }, "red on red: a dark edge");
  assert.deepEqual(titleOf({ text: "x", color: "aef7ff", glow: "43afff" }), { text: "X", color: "#aef7ff", glow: "#43afff" });
  assert.deepEqual(titleOf({ text: "x", color: "red" }), { text: "X", color: "#ffffff", glow: "#05070d" });
});

test("ranked profiles: banners are never drawn smaller than the screen shows them", () => {
  const { zoomOf } = makeProfiles;
  const shown = (h) => (h * 0.3535) / 378; // how wide RL Career Hub draws them, in layouts
  for (const h of [720, 1080, 1440, 1600, 2160]) for (const file of [1, 0.5, 0.88, 3]) assert.ok(zoomOf(file, h) >= shown(h), `${h} high, the file says ${file}: ${zoomOf(file, h)}`);
  assert.equal(zoomOf(1, 0), 2, "nothing known (no file, an older plugin): twice the layout");
  assert.equal(zoomOf(0.5, 1080), 2, "a small score line does not make the banner small");
  assert.equal(zoomOf(2.6, 1080), 2.6, "a bigger interface does make it bigger");
  assert.equal(zoomOf(undefined, "x"), 2);
  assert.ok(zoomOf(1, 4320) <= 4);
});

test("pictures in every other match: a name with other letters, a picture of one's own, a drawn portrait (issue 210)", (t) => {
  const { keysOf, plainOf } = makeProfiles;
  // as our plugin writes the names into Rocket League
  assert.deepEqual(["Aztrø", "Kérian", "Łukasz", "Straße", "suco"].map(plainOf), ["Aztro", "Kerian", "Lukasz", "Strasse", "suco"]);
  assert.deepEqual(keysOf("Aztrø"), ["aztr", "aztro"]);
  assert.deepEqual(keysOf("suco"), ["suco"]);
  const b = boot(t);
  b.put("aztr.png", "face of Aztro");
  b.put("zen.png", "face of Zen");
  const p = b.make();
  const people = [
    { keys: keysOf("Aztrø"), png: null }, // the game has his face, under the name without the letter
    { keys: keysOf("suco"), png: Buffer.from("own picture") }, // the game has none
    { keys: keysOf("Zen"), png: Buffer.from("chosen") }, // chosen instead of the game's
    { keys: keysOf("nobody"), png: null },
  ];
  assert.equal(p.faces(people), 3);
  assert.equal(b.has("aztro.png"), "face of Aztro");
  assert.equal(b.has("suco.png"), "own picture");
  assert.equal(b.has("zen.png"), "chosen");
  assert.equal(b.has("nobody.png"), null);
  // the next match without them: everything as RL Career Hub had it
  assert.equal(p.faces([]), 0);
  assert.deepEqual(fs.readdirSync(b.dir).sort(), ["aztr.png", "zen.png"]);
  assert.equal(b.has("zen.png"), "face of Zen");
  // somebody else is really called like that: each keeps the own picture
  b.put("aztro.png", "face of the other one");
  p.faces([{ keys: keysOf("Aztrø"), png: null }, { keys: keysOf("Aztro"), png: null }]);
  assert.equal(b.has("aztro.png"), "face of the other one");
});

test("ranked profiles: whoever has a picture chosen by the user shows it in ranked too", async (t) => {
  const b = boot(t);
  const p = b.make();
  await p.wear([{ name: "suco", own: true, png: Buffer.from("own picture") }]);
  assert.equal(b.has("suco.png"), "own picture");
  p.restore();
  assert.equal(b.has("suco.png"), null);
});
