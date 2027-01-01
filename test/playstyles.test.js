"use strict";

// The manager's choice of a playstyle and learning new ones (plugins playstyles, bot-tuning's pick of the bot).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { tempDir } = require("./fixtures/temp");
const { validateManifest } = require("../core/kernel/manifest");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");

const PLUGINS = path.join(__dirname, "..", "core", "plugins");
const S = require(path.join(PLUGINS, "playstyles", "logic.js"));
const T = require(path.join(PLUGINS, "bot-tuning", "tuning.js"));
const TRICK = { main: "trickster", plus: true, extra: ["technical"] };

test("playstyles: whoever nobody touched has exactly what the game says, the same object", () => {
  for (const p of [{ id: 1, teamId: 1 }, { id: 1, rlcStyle: null }, { id: 1, rlcStyle: "x" }]) assert.equal(S.now(p, TRICK), TRICK);
  assert.equal(S.now({ rlcStyle: { play: "bruiser" } }, null), null, "no style in the game: none here");
  const p = { teamId: 1 };
  S.write(p, S.read(p) || { play: null, knows: [], learn: null });
  assert.deepEqual(p, { teamId: 1 }, "nothing chosen, nothing in the save");
});

test("playstyles: the chosen style counts at the club that chose it, and only one he knows", () => {
  const p = { teamId: 7, rlcStyle: { play: "technical", at: 7 } };
  assert.equal(S.chosen(p), "technical");
  assert.deepEqual(S.now(p, TRICK), { main: "technical", plus: false, extra: ["trickster"], told: true });
  assert.equal(S.chosen({ ...p, teamId: 8 }), null, "sold: he plays as before");
  assert.deepEqual(S.now({ ...p, teamId: 8 }, TRICK), TRICK);
  assert.deepEqual(S.now({ teamId: 7, rlcStyle: { play: "anticipate", at: 7 } }, TRICK), TRICK, "not one of his");
  const learnt = { teamId: 7, rlcStyle: { knows: ["anticipate", "nonsense", "anticipate"] } };
  assert.deepEqual(S.knownBy(learnt, TRICK), ["trickster", "technical", "anticipate"]);
  assert.deepEqual(S.now(learnt, TRICK), { main: "trickster", plus: true, extra: ["technical", "anticipate"] });
});

test("playstyles: learning takes weeks: longer the further away, shorter with a better coach and for the young", () => {
  const w = S.weeks;
  assert.ok(w("trickster", "anticipate", 23, 1) > w("trickster", "technical", 23, 1), "as far as it lies from what he is");
  for (const a of S.KEYS)
    for (const b of S.KEYS) {
      if (a === b) continue;
      assert.equal(w(a, b, 23, 1), w(b, a, 23, 1));
      assert.ok(w(a, b, 23, 1) >= 4 && w(a, b, 23, 1) <= 10, `${a} ${b}`);
      assert.ok(w(a, b, 23, 3) < w(a, b, 23, 1) && w(a, b, 17, 1) <= w(a, b, 23, 1) && w(a, b, 30, 1) >= w(a, b, 23, 1));
      assert.ok(w(a, b, 16, 3) >= 2);
    }
  const p = { age: 23, teamId: 7, rlcStyle: { learn: { style: "technical", done: 0, on: "2027-01-01" } } };
  let days = 0;
  while (!S.study(p, TRICK2, 1, 1, "2027-01-02") && days < 200) days++;
  assert.ok(Math.abs(days + 1 - 7 * w("trickster", "technical", 23, 1)) <= 1, `${days} days`);
  assert.deepEqual(p.rlcStyle, { knows: ["technical"] });
  const q = { age: 23, teamId: 7, rlcStyle: { learn: { style: "technical", done: 0.5, on: "2027-01-01" } } };
  assert.equal(S.study(q, TRICK2, 0, 7, "2027-01-08"), false);
  assert.equal(q.rlcStyle.learn.done, 0.5, "without a coach it waits");
});
const TRICK2 = { main: "trickster", plus: false, extra: [] };

test("playstyles: a chosen style shows in the attributes, whatever else the player is", () => {
  const M = require(path.join(PLUGINS, "attributes", "model.js"));
  const best = { bruiser: "dem", relentless: "off", tiki_taka: "pas", anticipate: "def", technical: "mec", trickster: "mec" };
  for (const name of ["M0nkey M00n", "Vatira", "zen", "bibbaba", "reyyn"])
    for (const base of [TRICK, TRICK2, { main: "tiki_taka", plus: false, extra: [] }, { main: "anticipate", plus: true, extra: ["technical"] }])
      for (const play of S.KEYS) {
        const st = S.now({ teamId: 1, rlcStyle: { play, at: 1, knows: [play] } }, base);
        assert.ok(M.shapeOf({ name }, { style: st })[best[play]] > 1.5, `${name}, ${base.main} told ${play}`);
      }
});

test("playstyles: the bot is one of the style, as weak as needed, a team player first; none that is too weak", () => {
  // the game's ten bots with their own level
  const B = [["ripple-1.1", 112, "bruiser", ["relentless"]], ["ripple-1.0", 101, "bruiser", []], ["galactus", 118.6, "trickster", ["technical"]], ["megabyte", 109.2, "tiki_taka", ["technical"]], ["fury", 98.6, "anticipate", ["technical"]], ["rain", 97.7, "tiki_taka", []], ["chronos", 113.6, "technical", ["trickster", "bruiser"]], ["dice", 101.5, "bruiser", []], ["ducky", 94.4, "relentless", ["anticipate"]], ["seerv6", 99.2, "tiki_taka", []]].map(([id, native, main, extra]) => ({ id, native, style: { main, extra } }));
  const pick = (style, rating, teamOnly) => T.pickStyle(style, rating, B, { teamOnly });
  assert.deepEqual(S.KEYS.map((k) => pick(k, 80, false)), ["ripple-1.0", "ducky", "rain", "fury", "chronos", "galactus"]);
  assert.deepEqual(S.KEYS.map((k) => pick(k, 80, true)), ["ripple-1.0", "ducky", "seerv6", "fury", "chronos", "galactus"]);
  assert.equal(pick("relentless", 97, false), "ripple-1.1", "Ducky is too weak there: a bot that has it as an extra");
  assert.equal(pick("anticipate", 105, false), null);
  assert.equal(T.pickStyle("bruiser", 80, []), null, "nothing installed");
});

const folders = [];
process.once("exit", () => folders.forEach((f) => fs.rmSync(f, { recursive: true, force: true })));
function boot(state, { tier = 1, mode = "manager" } = {}) {
  const base = tempDir("rlc-ps-");
  folders.push(base);
  for (const id of ["playstyles", "attributes"]) fs.cpSync(path.join(PLUGINS, id), path.join(base, "builtin", id), { recursive: true });
  const pb = { playstyleFor: (p) => (p.id === 9 ? null : p.id === 2 ? { main: "technical", plus: true, extra: ["trickster", "bruiser"] } : { ...TRICK2 }) };
  const own = pb.playstyleFor;
  const kernel = new Kernel({ coreVersion: "0.2.0", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger: new Logger({ console: false }), pluginDirs: [{ path: path.join(base, "builtin"), source: "builtin" }] });
  let saves = 0;
  kernel.game = { state: () => state, careerType: (s) => (s ? mode : null), save: () => (saves++, true), scopeGet: (_s, n) => (n === "require" ? (m) => (m === "./setup/player-bots" ? pb : null) : undefined), scopeSet: () => {}, scopes: {}, status: () => ({}) };
  const coach = { tier };
  kernel.services.provide("staff", "test", { tier: (_s, role) => (role === "playstyle_coach" ? coach.tier : 0) });
  kernel.start();
  for (const id of ["playstyles", "attributes"]) assert.equal(kernel.plugins.get(id).status, "active", kernel.plugins.get(id).problems.join("; "));
  return { kernel, pb, own, coach, saves: () => saves, inv: (a, q) => kernel.invoke("playstyles", a, q) };
}
const career = () => ({ mode: "manager", currentDate: "2027-01-01", userTeamId: 7, userPlayerId: 5, inbox: [], teams: [{ id: 7 }, { id: 8 }], players: [
  { id: 1, name: "Al", teamId: 7, age: 23, rating: 80 }, { id: 2, name: "Bo", teamId: 7, age: 23, rating: 80 }, { id: 3, name: "Cy", teamId: 8, age: 23, rating: 80 }, { id: 5, name: "Me", teamId: 7, age: 20, rating: 60, isUser: true }] });

test("playstyles: the manifest; choosing, for the own club only, and everybody who asks the game sees it", async () => {
  assert.deepEqual(validateManifest(JSON.parse(fs.readFileSync(path.join(PLUGINS, "playstyles", "plugin.json"), "utf8"))).errors, []);
  for (const f of fs.readdirSync(path.join(PLUGINS, "playstyles"))) assert.ok(!fs.readFileSync(path.join(PLUGINS, "playstyles", f), "utf8").includes("ß"), f);
  const state = career();
  const g = boot(state);
  const before = JSON.stringify(state.players);
  let v = await g.inv("view", { id: 1 });
  assert.equal(v.why, "off", "no Bots plugin here: no effect, and it says so");
  assert.deepEqual(v.styles.filter((s) => s.knows).map((s) => s.key), ["trickster"]);
  for (const id of [3, 5, 77]) assert.equal((await g.inv("view", { id })).ok, false);
  assert.equal((await g.inv("play", { id: 1, style: "anticipate" })).ok, false, "he does not know it");
  assert.equal((await g.inv("play", { id: 3, style: "trickster" })).ok, false, "not your player");
  assert.equal(JSON.stringify(state.players), before, "looking and failing change nothing");
  const attrs = () => g.kernel.services.get("attributes").shape(state.players[1], state);
  const was = attrs();
  v = await g.inv("play", { id: 2, style: "bruiser" });
  assert.equal(v.play, "bruiser");
  assert.deepEqual(state.players[1].rlcStyle, { play: "bruiser", at: 7 });
  assert.deepEqual(g.pb.playstyleFor(state.players[1]), { main: "bruiser", plus: false, extra: ["technical", "trickster"], told: true });
  assert.ok(attrs().dem > was.dem + 3, "his attributes follow");
  assert.equal((await g.inv("play", { id: 2, style: null })).play, null);
  assert.equal(JSON.stringify(state.players), before, "automatic again: nothing is left");
  g.kernel.stop();
  assert.equal(g.pb.playstyleFor, g.own, "stopped: the game's own again");
});

test("playstyles: one lesson at a time, three styles at most, a mail when he knows it", async () => {
  const state = career();
  const g = boot(state, { tier: 0 });
  assert.equal((await g.inv("learn", { id: 1, style: "technical" })).error, "coach");
  g.coach.tier = 1;
  assert.equal((await g.inv("learn", { id: 2, style: "relentless" })).error, "full");
  assert.equal((await g.inv("learn", { id: 1, style: "trickster" })).error, "style");
  let v = await g.inv("learn", { id: 1, style: "technical" });
  assert.equal(v.learning, "technical");
  assert.equal(v.lesson.left, S.weeks("trickster", "technical", 23, 1));
  state.players.push({ id: 6, name: "Di", teamId: 7, age: 18, rating: 70 });
  assert.equal((await g.inv("learn", { id: 6, style: "bruiser" })).error, "busy");
  const day = (n) => {
    for (let i = 0; i < n; i++) {
      state.currentDate = new Date(Date.parse(state.currentDate) + 864e5).toISOString().slice(0, 10);
      g.kernel.events.emit("game:day-advanced", { state });
    }
  };
  day(14);
  v = await g.inv("view", { id: 1 });
  assert.equal(v.lesson.left, 2);
  g.coach.tier = 0;
  day(30);
  assert.equal((await g.inv("view", { id: 1 })).lesson.paused, true, "nobody teaches him: it waits");
  g.coach.tier = 1;
  day(14);
  assert.deepEqual(state.players[0].rlcStyle, { knows: ["technical"] });
  assert.equal(JSON.stringify(state).match(/Al (kann jetzt|can play) Technical/) ? 1 : 0, 1, "a mail");
  assert.equal((await g.inv("play", { id: 1, style: "technical" })).play, "technical");
  assert.equal(state.players[2].rlcStyle, undefined, "nobody else");
  g.kernel.stop();
});

test("playstyles: a player career has no choice, a career together brings the host's", async () => {
  const state = career();
  const g = boot(state, { mode: "player" });
  assert.equal((await g.inv("view", { id: 1 }).catch(() => ({ ok: false }))).ok, false);
  g.kernel.stop();
  const W = require(path.join(PLUGINS, "together", "world.js"));
  const host = { ...career(), fixtures: [], events: [], season: 1, nextId: 9 };
  host.players[0].rlcStyle = { play: "trickster", at: 7 };
  const member = JSON.parse(JSON.stringify({ ...host, players: career().players }));
  assert.ok(W.settle(member, JSON.parse(JSON.stringify(W.worldOf(host))), 5));
  assert.deepEqual(member.players[0].rlcStyle, { play: "trickster", at: 7 });
});
