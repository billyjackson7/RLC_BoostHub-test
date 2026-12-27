"use strict";
// Mutators for fun matches (core/plugins/mutators): the rules, which matches may have them, the match file of a match
// alone, and that nothing of it counts. No Rocket League, no RLBot.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { GameAdapter } = require("../core/game/adapter");
const { validateManifest } = require("../core/kernel/manifest");
const R = require("../core/plugins/mutators/rules");
const P = require("../core/plugins/coop/party");
const M = require("../core/plugins/coop/match");
const { tempDir } = require("./fixtures/temp");

const DIR = path.join(__dirname, "..", "core", "plugins", "mutators");
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
const ALL = Object.fromEntries(R.RULES.map((r) => [r.key, r.options[r.options.length - 1].value]));

test("mutators: only known values that change something are in a set", () => {
  assert.equal(R.clean(null), null);
  assert.equal(R.clean({ gravity: "normal", jumps: false, boost: "normal" }), null, "a normal match");
  assert.equal(R.clean({ gravity: "sideways", evil: 1, jumps: "yes" }), null);
  assert.deepEqual(R.clean({ gravity: "low", jumps: true, evil: 1 }), { gravity: "low", jumps: true });
  assert.deepEqual(R.namesOf({ boost: "unlimited", gravity: "low" }).map((n) => n.en), ["Unlimited boost", "Low gravity"]);
  assert.equal(R.minutesOf({ minutes: "10" }), 10);
  assert.equal(R.minutesOf(null), 0);
});

test("mutators: the game tags fit what our BakkesMod plugin takes into an address, whatever is chosen", () => {
  assert.equal(R.tagsOf({ boost: "unlimited", gravity: "low", minutes: "3" }), "UnlimitedBooster,LowGravity", "the length is no tag");
  assert.equal(R.tagsOf(null), "");
  // coop.cpp safeTags: letters, digits and commas, 128 at most (a "_" makes it refuse the whole match)
  const longest = Object.fromEntries(R.RULES.map((r) => [r.key, r.options.slice().sort((a, b) => (b.tag || "").length - (a.tag || "").length)[0].value]));
  assert.match(R.tagsOf(longest), /^[A-Za-z0-9,]{3,120}$/);
  for (const r of R.RULES) for (const o of r.options) if (r.flat) assert.ok(o.tag && o.enum, `${r.key} ${o.value}: a name for both ways`);
});

test("mutators: off by default, and the settings page offers exactly what the rules know", () => {
  assert.deepEqual(validateManifest(manifest).errors || [], []);
  const by = Object.fromEntries(manifest.settings.map((s) => [s.key, s]));
  assert.equal(by.on.default, false);
  for (const r of R.RULES) {
    const s = by[r.key];
    if (s.type === "boolean") assert.equal(s.default, false, r.key);
    else {
      assert.equal(s.default, "normal", r.key);
      assert.deepEqual(s.options.slice(1), r.options.map((o) => ({ value: o.value, label: o.name })), r.key);
    }
    assert.deepEqual(s.showIf, { key: "on" }, r.key);
  }
});

test("mutators: only Kick Off, showmatches and the user's own tournaments", () => {
  const career = { mode: "player" };
  const set = { gravity: "low" };
  const own = { owner: "tournaments", event: "T1", mutators: set };
  assert.equal(R.kindOf({ kickoff: true }, { id: 1, kickoff: true }), "kickoff");
  assert.equal(R.kindOf(career, { id: 1, kickoff: true, rlcShow: { pid: 9 } }), "show");
  assert.equal(R.kindOf(career, { id: 1, rlcEvent: own }), "cup");
  // never: whatever a fixture carries by mistake
  const never = {
    "a league match": { eventId: 3 },
    "a match without anything": {},
    ranked: { kickoff: true, rlcRanked: { mode: 2 } },
    "6Mans": { kickoff: true, rlcSixMans: { id: 1 } },
    "a trial": { kickoff: true, rlcTrial: { club: "x" } },
    "a Road to Pro cup": { kickoff: true, rlcRoadCup: { eventId: 1 } },
    "the RLCS 1v1": { duelId: 4 },
    "the World Cup": { wcId: 4 },
    "an RLCS part of the circuit": { rlcEvent: { ...own, official: true } },
    "somebody else's cup": { rlcEvent: { owner: "tournaments", event: "T2" } },
    "the EWC": { rlcEvent: { ...own, owner: "ewc" } },
  };
  for (const [what, fx] of Object.entries(never)) {
    assert.equal(R.kindOf(career, { id: 1, rlcMutators: set, ...fx }), null, what);
    if (fx.rlcRanked || fx.rlcSixMans || fx.rlcTrial || fx.rlcRoadCup) assert.equal(R.kindOf({ kickoff: true }, { id: 1, ...fx }), null, what);
  }
  assert.equal(R.kindOf({ kickoff: true }, { id: 1, kickoff: true, rlcMinutes: 2 }), null, "the bot presets' quick test shows a bot as it is");
  assert.equal(R.kindOf(null, null), null);
});

// ---------------------------------------------------------------- the plugin in a fake game

function boot(state) {
  const base = tempDir("rlc-mut-");
  const builtin = path.join(base, "builtin");
  fs.cpSync(DIR, path.join(builtin, "mutators"), { recursive: true });
  // car-presets' link to our BakkesMod plugin
  fs.mkdirSync(path.join(builtin, "bm"), { recursive: true });
  fs.writeFileSync(path.join(builtin, "bm", "plugin.json"), JSON.stringify({ id: "bm", name: "bm", version: "1.0.0", main: "main.js", provides: ["bm-plugin"] }));
  fs.writeFileSync(path.join(builtin, "bm", "main.js"), `module.exports = (ctx) => { globalThis.__bm = []; ctx.services.provide("bm-plugin", { send: (cmd, p) => (globalThis.__bm.push([cmd, p]), true) }); };`);
  const file = path.join(base, "rlbot_match.json");
  fs.writeFileSync(file, JSON.stringify({ map: "Stadium_P", matchLength: "FiveMinutes", cars: [] }));
  const starts = [];
  const mk = (src, extra) => {
    const box = vm.createContext(extra);
    vm.runInContext(src, box);
    return (code, v) => ((box.__v = v), vm.runInContext(code, box));
  };
  const main = mk(
    `var paths = { startMatch: "C:/hub/rlbot/start_match.py" };
     var MATCH_SAFE = new Set();
     function snapshot() { return { career: state }; }
     function saveState() {}
     function playMatch(id) { state.pendingMatch = id; return launchBotMatch(FILE, false); }
     async function launchBotMatch(file, again) {
       started({ script: paths.startMatch, spec: read(file), again: again });
       await null;
       return { ok: true, later: paths.startMatch };
     }`,
    { state, FILE: file, started: (x) => starts.push(x), read: (f) => JSON.parse(fs.readFileSync(f, "utf8")) }
  );
  const league = mk(
    `var moved = [];
     function withIntlStats(s, fx, lineups, fn) { return fn(); }
     function applySeriesResult(s, ids, won) { moved.push("form"); }
     function adjustUserStrength(s) { moved.push("rating"); }
     function settleObjectives(s) { moved.push("goals"); }
     function applyUserResult(s, fx) {
       return withIntlStats(s, fx, [[1, 2], [3]], function () {
         s.players.forEach(function (p) { p.season.goals += 2; p.season.games++; });
         applySeriesResult(s, [1, 2], true); adjustUserStrength(s); settleObjectives(s);
         fx.homeWins++;
         return "counted";
       });
     }`,
    {}
  );
  const logger = new Logger({ console: false });
  const kernel = new Kernel({ coreVersion: "0.1.0", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger, pluginDirs: [{ path: builtin, source: "builtin" }] });
  new GameAdapter({ kernel, scopes: { main, league }, engine: {}, logger: logger.child("game") }).attach();
  kernel.start();
  assert.equal(kernel.plugins.get("mutators").status, "active");
  const set = (o) => Object.entries(o).forEach(([k, v]) => kernel.settings.set("mutators", k, v));
  return { kernel, main, league, starts, set, svc: kernel.services.get("mutators"), bm: () => globalThis.__bm };
}
const season = () => ({ games: 5, goals: 7, assists: 0, saves: 0, shots: 0, mvps: 0, wins: 3, losses: 2 });
const cup = (over) => ({ id: 7, homeId: 1, awayId: 2, games: [], homeWins: 0, awayWins: 0, mode: "mutators", rlcEvent: { owner: "tournaments", event: "T1", mutators: { gravity: "low", jumps: true, minutes: "3" } }, ...over });

test("mutators: Kick Off alone: the match file gets them, our starter runs once, the hub's own is back at once", async () => {
  const state = { kickoff: true, fixtures: [{ id: 5, kickoff: true, games: [], matchLength: "FiveMinutes" }] };
  const g = boot(state);
  await g.main("playMatch(5)");
  assert.equal(g.starts[0].script, "C:/hub/rlbot/start_match.py", "off by default");
  assert.equal(g.starts[0].spec.rlcMutators, undefined);
  g.set({ gravity: "low" });
  assert.equal(g.svc.chosen("kickoff"), null, "chosen, but still switched off");

  g.set({ on: true, boost: "unlimited", minutes: "10", jumps: true });
  const r = await g.main("playMatch(5)");
  const s = g.starts[1];
  assert.match(s.script.replace(/\\/g, "/"), /mutators\/rlbot\/fun_match\.py$/);
  assert.deepEqual(s.spec.rlcMutators, { boost_amount: "UnlimitedBoost", gravity: "Low", jump: "Unlimited" });
  assert.equal(s.spec.rlcRlbotDir, "C:/hub/rlbot");
  assert.equal(s.spec.map, "Stadium_P", "the rest of the file stays");
  assert.equal(r.later, "C:/hub/rlbot/start_match.py", "the hub's starter is back for everybody else");
  assert.deepEqual([state.fixtures[0].matchLength, state.fixtures[0].rlcMinutes], ["TenMinutes", 10]);
  assert.deepEqual(JSON.parse(JSON.stringify(g.bm().at(-1))), ["mutators", { match: 5, jumps: true }]);

  // the series goes on by the rules it began with, whatever is chosen now
  state.fixtures[0].games.push({});
  g.set({ gravity: "high" });
  await g.main("launchBotMatch(FILE, true)");
  assert.equal(g.starts[2].spec.rlcMutators.gravity, "Low");

  // switched off, the next match is a normal one again: file, length and jumps
  g.set({ on: false });
  Object.assign(state.fixtures[0], { games: [] });
  await g.main("playMatch(5)");
  assert.equal(g.starts[3].script, "C:/hub/rlbot/start_match.py");
  assert.equal(g.starts[3].spec.rlcMutators, undefined);
  assert.deepEqual([state.fixtures[0].matchLength, state.fixtures[0].rlcMinutes, state.fixtures[0].rlcMutators], ["FiveMinutes", undefined, undefined]);
  assert.equal(g.bm().at(-1)[1].jumps, false);
  g.kernel.stop();
});

test("mutators: ranked, the league and every other match of a career start as always, with everything switched on", async () => {
  const fixtures = [
    { id: 1, kickoff: true, rlcRanked: { mode: 2 }, games: [] },
    { id: 2, eventId: 4, games: [] },
    { id: 3, kickoff: true, rlcSixMans: { id: 1 }, games: [] },
    { id: 4, games: [], rlcEvent: { owner: "tournaments", event: "T3" } },
    { id: 5, duelId: 1, games: [] },
  ];
  const state = { mode: "player", players: [], fixtures };
  const g = boot(state);
  g.set({ on: true, ...ALL });
  for (const f of fixtures) {
    await g.main(`playMatch(${f.id})`);
    const s = g.starts.at(-1);
    assert.equal(s.script, "C:/hub/rlbot/start_match.py", JSON.stringify(f));
    assert.equal(s.spec.rlcMutators, undefined);
    assert.equal(f.rlcMutators, undefined);
    assert.equal(g.svc.tagsFor(state, f), "");
  }
  assert.equal(g.bm().length, 0, "our plugin hears nothing either");
  g.kernel.stop();
});

test("mutators: a kind of match can be left out", () => {
  const g = boot({ kickoff: true, fixtures: [] });
  g.set({ on: true, gravity: "low", inShow: false });
  assert.deepEqual([g.svc.chosen("kickoff"), g.svc.chosen("show"), g.svc.chosen("cup")], [{ gravity: "low" }, null, { gravity: "low" }]);
  assert.equal(g.svc.chosen("ranked"), null);
  g.kernel.stop();
});

test("mutators: an own tournament's match keeps its rules with everything switched off, for friends as game tags", async () => {
  const fx = cup();
  const state = { mode: "player", players: [], fixtures: [fx] };
  const g = boot(state);
  await g.main("playMatch(7)");
  assert.deepEqual(g.starts[0].spec.rlcMutators, { gravity: "Low", jump: "Unlimited" });
  assert.equal(fx.rlcMinutes, 3, "career-settings plays the length");
  assert.equal(g.svc.tagsFor(state, fx), "LowGravity,UnlimitedJumps");
  g.kernel.stop();
});

test("mutators: such a match moves the bracket and nothing else", () => {
  const players = [1, 2, 3].map((id) => ({ id, season: season() }));
  const state = { mode: "player", players, fixtures: [] };
  const g = boot(state);
  const fx = cup();
  assert.equal(g.league("applyUserResult(__v.state, __v.fx)", { state, fx }), "counted");
  assert.equal(fx.homeWins, 1);
  assert.deepEqual(players.map((p) => p.season), [season(), season(), season()], "nobody's numbers");
  assert.equal(g.league("moved.length"), 0, "no form, no rating progress, no season goals");
  // the next normal match counts as always
  g.league("applyUserResult(__v.state, __v.fx)", { state, fx: { id: 8, homeWins: 0 } });
  assert.deepEqual([players[0].season.goals, g.league("moved.join()")], [9, "form,rating,goals"]);
  g.kernel.stop();
});

// ---------------------------------------------------------------- with friends

test("mutators: the friends' hubs get them by name with the invitation, bounded; a normal match says nothing", () => {
  assert.deepEqual(P.clean("match:prepare", { label: "x", mutators: { gravity: "low", evil: "<b>", deep: { a: 1 }, ["k".repeat(40)]: "x", jumps: true } }), { label: "x", mutators: { gravity: "low", jumps: true } });
  assert.equal(Object.keys(P.clean("match:prepare", { mutators: Object.fromEntries(Array.from({ length: 50 }, (_, i) => ["k" + i, "x"])) }).mutators).length, 12);
  // a word from a newer hub that this one does not know is no mutator here (the names go through the rules)
  assert.deepEqual(R.namesOf({ gravity: "low", wind: "strong" }).map((n) => n.en), ["Low gravity"]);
  assert.deepEqual(P.clean("match:prepare", { label: "x" }), { label: "x" });
  assert.deepEqual(P.clean("match:join", { match: "c1", mode: 2, kind: "career", mutators: { jumps: true } }).mutators, { jumps: true });
  assert.equal("mutators" in P.clean("match:join", { match: "c1", mode: 2, mutators: "UnlimitedJumps" }), false);
});

test("mutators: the lobby opens with the tags; without them, or with something that is no tag, as always", async () => {
  const open = async (over) => {
    const sent = [];
    const told = [];
    let st = { alive: true, coop: null };
    await M.hostMatch({ id: "c1", num: 9, mode: 2, friends: [{ id: "f", name: "F" }], cars: [], ...over }, {
      prepare: async () => ({ ok: true }),
      spawnBots: async () => ({ ok: true }),
      bmSend: (b) => {
        sent.push(b);
        st.coop = { role: "host", match: 9, phase: b.action === "start" ? "playing" : "listening", humans: 2, bots: 0 };
        return true;
      },
      status: () => st,
      tell: (id, type, body) => told.push(body),
      joined: () => new Map([["f", { name: "F" }]]),
      failed: () => new Map(),
      stage() {},
      cancelled: () => false,
      sleep: async () => {},
    });
    return { host: sent[0], told: told[0] };
  };
  const fun = await open({ tags: "LowGravity,UnlimitedJumps", mutators: { gravity: "low", jumps: true } });
  assert.equal(fun.host.tags, "LowGravity,UnlimitedJumps");
  assert.deepEqual(fun.told.mutators, { gravity: "low", jumps: true });
  const plain = await open({});
  assert.equal("tags" in plain.host, false);
  assert.equal("mutators" in plain.told, false);
  assert.equal("tags" in (await open({ tags: "Max1?Listen" })).host, false);
});

// ---------------------------------------------------------------- the starter, with the RLBot of the installed hub

const PY = path.join(os.homedir(), "Documents", "RL Career Core", "game", "resources", "python", "python.exe");
test("mutators: the installed RLBot knows every name we give it", { skip: !fs.existsSync(PY) && "the hub's Python is not on this PC" }, () => {
  const wanted = R.RULES.filter((r) => r.flat).flatMap((r) => r.options.map((o) => [r.flat, o.enum]));
  const code = `import sys, json
sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import fun_match as f, rlbot.flat as flat
for k, n in json.loads(sys.argv[2]):
    ours = f.enums(flat, {k: n})
    m = f.WithMutators(flat, ours).MutatorSettings(match_length=flat.MatchLengthMutator.TenMinutes)
    assert getattr(m, k) == getattr(type(getattr(m, k)), n), (k, n)
    assert m.match_length == flat.MatchLengthMutator.TenMinutes
assert f.enums(flat, {"gravity": "Sideways", "nope": "Low"}) == {}
print("fine")`;
  assert.match(execFileSync(PY, ["-c", code, path.join(DIR, "rlbot"), JSON.stringify(wanted)], { encoding: "utf8" }), /fine\s*$/);
});

// ---------------------------------------------------------------- the window

test("mutators ui: one row more in Kick Off's settings, on and off, with what is chosen; the lines for the other pages", async () => {
  const load = (file, ctx, win) => vm.runInNewContext(`(function (module, ctx, window) { ${fs.readFileSync(path.join(DIR, file), "utf8")}\n})`, {})(win.module, ctx, win);
  const values = { on: false, inKickoff: true };
  const hooks = {};
  const win = { RLC: {}, module: { exports: {} } };
  let drawn = 0;
  const names = [{ de: "Tiefe Schwerkraft", en: "Low gravity" }, { de: "x", en: "<b>" }];
  const ctx = {
    id: "mutators",
    log: { warn: (...a) => assert.fail(a.join(" ")) },
    t: (x, v) => x.en.replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)),
    invoke: async () => ({ kickoff: values.on && values.inKickoff ? names : [], show: [], cup: names.slice(0, 1) }),
    settings: { get: (k) => values[k], set: async (k, v) => void (values[k] = v) },
    game: { has: () => true, render: () => drawn++ },
    hooks: { after: (id, fn) => (hooks[id] = fn) },
    events: { on() {} },
    ui: { toast: assert.fail },
  };
  load("rules.js", ctx, win);
  win.module = { exports: {} };
  load("ui.js", ctx, win);
  win.module.exports(ctx);
  const settle = () => new Promise((r) => setImmediate(r));
  await settle();
  const rows = () => hooks["hub:koSettingRows"]([{ key: "boost" }]);
  assert.deepEqual([rows().length, rows()[1].key, rows()[1].value], [2, "rlcMutators", "Off"]);
  assert.equal(rows()[1].next(1), true);
  await settle();
  await settle();
  assert.equal(values.on, true);
  assert.equal(rows()[1].value, "On");
  assert.match(rows()[1].note, /Low gravity, &lt;b&gt;.*does not count/, "the game puts it on the page as HTML");
  assert.equal(rows()[1].next(-1), false);
  await settle();
  await settle();
  assert.deepEqual([values.on, values.inKickoff, rows()[1].value], [true, false, "Off"], "showmatches and tournaments keep theirs");
  assert.equal(drawn, 2);
  assert.equal(win.RLC.mutators.line("show"), "");
  assert.match(win.RLC.mutators.line("cup", " "), /^ Mutators: Low gravity\./);
  assert.match(win.RLC.mutators.text({ gravity: "low", jumps: true }), /Low gravity, Unlimited jumps/);
  assert.equal(win.RLC.mutators.text(null), "");
});

const HUB = path.join(os.homedir(), "Documents", "RL Career Core", "game", "resources", "rlbot");
test("mutators: the hub's own match starter makes its match with ours in it (nothing is started)", { skip: !(fs.existsSync(PY) && fs.existsSync(path.join(HUB, "start_match.py"))) && "the hub is not on this PC" }, () => {
  const spec = path.join(tempDir("rlc-mut-"), "spec.json");
  const flat = R.flatOf({ boost: "unlimited", gravity: "low", goals: "3" });
  fs.writeFileSync(spec, JSON.stringify({ serverPath: "x.exe", launcher: "NoLaunch", map: "Stadium_P", matchLength: "TenMinutes", cars: [{ type: "human", team: 0 }], rlcRlbotDir: HUB, rlcMutators: flat }));
  const code = `import sys
sys.dont_write_bytecode = True
sys.path[:0] = [sys.argv[2], sys.argv[3]]
import start_match as sm
got = []
sm.start_managed_match = lambda server, config: got.append(config)
import fun_match
fun_match.main()
m = got[0].mutators
print(m.gravity, m.boost_amount, m.max_score, m.match_length, m.jump, got[0].game_map_upk, len(got[0].player_configurations))`;
  const out = execFileSync(PY, ["-c", code, spec, path.join(DIR, "rlbot"), HUB], { encoding: "utf8" });
  assert.match(out, /GravityMutator\.Low BoostAmountMutator\.UnlimitedBoost MaxScoreMutator\.ThreeGoals MatchLengthMutator\.TenMinutes JumpMutator\.Default Stadium_P 1/, out);
});

test("the window can ask what is chosen while a match is still open (after a crash in one it starts like that)", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "../core/plugins/mutators/main.js"), "utf8");
  const at = src.indexOf('ctx.actions.register("chosen"');
  assert.ok(at > 0 && /\{ duringMatch: true \}\);/.test(src.slice(at, src.indexOf("\n", at))));
});
