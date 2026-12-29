"use strict";
// Two people in one career together: the host's world (session.js) and the friend's whole hub: the kernel, the plugin
// "together" and the plugins under test, on a small made-up game. The line between them is direct, no network.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { Kernel } = require("../../core/kernel/kernel");
const { Logger } = require("../../core/kernel/logger");
const { GameAdapter } = require("../../core/game/adapter");
const { Host } = require("../../core/plugins/together/session");
const { Parcels } = require("../../core/plugins/together/parcel");
const W = require("../../core/plugins/together/world");
const { tempDir } = require("./temp");

const PLUGINS = path.join(__dirname, "..", "..", "core", "plugins");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const FRIEND = 2;

/** the parts of the game a day and the social plugins touch; every hub has its own */
function game() {
  const box = vm.createContext({ structuredClone });
  vm.runInContext(
    `
    var state = null, saved = 0;
    function saveState() { saved++; }
    function snapshot() { return {}; }
    function playMatch() {}
    var SCHEMA_VERSION = 46;
    function addDays(d, n) { return new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10); }
    function isPlayerCareer(s) { return s.mode === "player"; }
    function playerById(s, id) { return s.players.find((p) => p.id === id) || null; }
    function teamById(s, id) { return s.teams.find((t) => t.id === id) || null; }
    function handleFor(n) { return String(n).toLowerCase().replace(/[^a-z0-9]/g, ""); }
    function lineupFor(s, t) { return t.playerIds.slice(0, 3); }
    function sideLineup(s, f) { return lineupFor(s, teamById(s, s.userTeamId), f); }
    function userSideId(s, f) { return f.homeId === s.userTeamId || f.awayId === s.userTeamId ? s.userTeamId : null; }
    function bumpFollowers(s, p, amount) { var g = Math.round(amount * 20); p.followers += g; return g; }
    function pushInbox(s, m) { s.inbox.unshift({ id: s.nextId++, date: s.currentDate, ...m }); }
    function pushPost(s, rand, x) { s.social.posts.unshift({ id: s.nextId++, date: s.currentDate, likes: 1, reposts: 0, replies: 0, views: 9, ...x }); return s.social.posts[0]; }
    function playerPost(s, rand, p, text, o) { return pushPost(s, rand, { kind: "player", authorId: p.id, name: p.name, handle: handleFor(p.name), followers: p.followers, text: text, ...(o || {}) }); }
    function findPost(s, id) { return s.social.posts.find((p) => p.id === id) || null; }
    function postTweet(s, text) { var me = playerById(s, s.userPlayerId); bumpFollowers(s, me, 5); return { ok: true, id: pushPost(s, null, { kind: "player", authorId: me.id, name: me.name, handle: handleFor(me.name), text: text, mine: true, own: true }).id }; }
    function openUserPostPrompt(s, rand, f, o) { s.social.prompt = { fixtureId: f.id, options: [{ tone: "hype", text: "gg" }] }; }
    function newsResult(s, rand, f) { s.news.unshift({ id: s.nextId++, headline: "result " + f.id }); }
    // everybody who played is talked about: the winners more. The others say something about it
    function socialAfterMatch(s, rand, f) {
      var home = f.homeWins > f.awayWins;
      for (var side of [[f.homeId, home], [f.awayId, !home]]) for (var id of lineupFor(s, teamById(s, side[0]))) {
        var p = playerById(s, id);
        bumpFollowers(s, p, side[1] ? 10 : 2);
        if (!p.isUser) playerPost(s, rand, p, "game line", { ctx: side[1] ? "win" : "loss" });
      }
    }
    function awardEventMvp() {}
    function finishEvent(s, ev, champion) { ev.championId = champion; ev.stage = "done"; ev.standings = [{ teamId: champion, placement: 1 }]; }
    function advance(s) { s.currentDate = addDays(s.currentDate, 1); return { stopped: "day" }; }
  `,
    box
  );
  const run = (/** @type {string} */ c, /** @type {any} */ v) => ((box.__v = v), vm.runInContext(c, box));
  const engine = {};
  for (const k of ["advance", "addDays"]) engine[k] = run(k);
  return { box, run, engine };
}

function career() {
  const clubs = [[10, [1, FRIEND, 7]], [20, [21, 22, 23]], [30, [31, 32, 33]]];
  return {
    schemaVersion: 46, mode: "player", currentDate: "2026-01-20", startDate: "2025-10-01", season: 1, nextId: 1000, userPlayerId: 1, userTeamId: 10, pendingMatch: null,
    wallet: { balance: 500 }, inbox: [], news: [],
    teams: clubs.map(([id, ids]) => ({ id, name: "Club " + id, region: "eu", playerIds: ids, lineup: ids, followers: 9000 })),
    players: clubs.flatMap(([id, ids]) => ids.map((/** @type {number} */ p) => ({ id: p, name: ({ 1: "Hosty", 2: "Ale" })[p] || "Pro" + p, teamId: id, age: 21, rating: 70, wage: 100, contractSeasons: 2, followers: 8000, morale: 70, ...(p === 1 ? { isUser: true } : {}) }))),
    events: [{ id: 501, name: "Open 2", kind: "open", stage: "playoffs" }],
    fixtures: [], social: { posts: [], prompt: null }, rlcCore: { v: 1, settings: {}, plugins: {} },
  };
}

/**
 * @param {{ plugins: string[] }} o the plugins of the friend's hub besides "together"
 */
async function hubs(o) {
  const before = globalThis.__rlcIngameHost;
  globalThis.__rlcIngameHost = {}; // the full menu is on (kernel/menu-place.js)

  // ---- the friend's hub
  const base = tempDir("rlc-together-hubs-");
  const dir = path.join(base, "builtin");
  for (const id of ["together", ...o.plugins]) fs.cpSync(path.join(PLUGINS, id), path.join(dir, id), { recursive: true });
  // files other plugins read; without their plugin.json they are no plugins here
  for (const id of ["coop", "ranked"]) if (!o.plugins.includes(id)) fs.cpSync(path.join(PLUGINS, id), path.join(dir, id), { recursive: true, filter: (f) => path.basename(f) !== "plugin.json" });
  const logger = new Logger({ console: false });
  const bad = /** @type {string[]} */ ([]);
  const kernel = new Kernel({ coreVersion: "9.9.9", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger, pluginDirs: [{ path: dir, source: "builtin" }] });
  const theirs = game();
  new GameAdapter({ kernel, scopes: { main: theirs.run, league: theirs.run }, engine: theirs.engine, logger: logger.child("game") }).attach();

  // ---- the host's side
  const world = career();
  const hosts = game();
  const line = { on: true };
  const toFriend = (/** @type {string} */ type, /** @type {any} */ body) => line.on && (kernel.events.emit("coop:message", { id: "h", type, body: JSON.parse(JSON.stringify(body)) }), true);
  const toHost = (/** @type {string} */ type, /** @type {any} */ body) => {
    if (!line.on) return false;
    if (type.startsWith("p:")) hostLine.got(type, body);
    else host.got("f", type, JSON.parse(JSON.stringify(body)));
    return true;
  };
  const hostLine = new Parcels({ fast: toFriend, sure: async (t, b) => toFriend(t, b), onParcel() {} });
  const host = new Host({ state: () => world, me: () => ({ name: "Hosty" }), later: (fn) => setImmediate(fn), tell: (_id, type, body) => toFriend(type, body), parcel: (_id, kind, data, meta) => hostLine.send(kind, data, meta) });
  host.open(1);
  host.add({ id: "f", name: "Ale", pid: FRIEND });
  kernel.services.provide("coop", "test", { peers: () => [{ id: "h", mine: false, here: true, together: true, pid: 1, name: "Hosty", online: line.on, linked: true }], fast: (/** @type {any} */ _id, /** @type {string} */ t, /** @type {any} */ b) => toHost(t, b), send: async (/** @type {any} */ _id, /** @type {string} */ t, /** @type {any} */ b) => toHost(t, b), seat: () => true, me: () => ({ name: "Ale" }), introduction: () => "" });
  kernel.start();
  for (const id of ["together", ...o.plugins]) if (kernel.plugins.get(id).status !== "active") bad.push(`${id}: ${kernel.plugins.get(id).problems.join("; ")}`);

  // the friend's save, as "together" writes it when they join
  const mine = { schemaVersion: 46, mode: "player", inbox: [], news: [], wallet: { balance: 0 }, social: { posts: [], prompt: null }, pendingMatch: null, rlcCore: { v: 1, settings: {}, plugins: {} } };
  const w = JSON.parse(JSON.stringify(W.worldOf(world)));
  W.settle(mine, w, FRIEND, { mine: false });
  mine.rlcCore.plugins.together = { v: 1, data: { role: "member", link: "h", host: "Hosty", keep: { rev: 0, sign: "", pid: FRIEND } } };
  theirs.run("state = __v", mine);
  kernel.game._checkCareer();
  await wait(80);

  return {
    kernel, world, host, line, bad,
    /** what went wrong on the friend's hub */ errors: () => logger.ring.filter((x) => x.level === "error").map((x) => `${x.scope} ${x.msg}`),
    /** the friend's career */ mine,
    me: () => W.byId(mine.players, FRIEND),
    there: () => W.byId(world.players, FRIEND),
    league: hosts.run,
    ask: (/** @type {string} */ plugin, /** @type {string} */ name, /** @type {any} */ p) => kernel.invoke(plugin, name, p),
    /** what the friend's hub says about their player reaches the host (the plugin says it every third second) */
    say: () => wait(3400),
    /** what changed on the host's side goes to the friend */
    async bring() {
      host.changed();
      await wait(80);
    },
    /** a day passes in the world; before: what happens on it */
    async day(/** @type {(world: any) => void} */ before2 = () => {}) {
      world.currentDate = hosts.run("addDays")(world.currentDate, 1);
      before2(world);
      await this.bring();
    },
    /** a match that the host's hub had: played in the host's Rocket League, or simulated there */
    played(/** @type {any} */ o2) {
      const f = { eventId: 501, stage: "playoffs", bestOf: 3, date: world.currentDate, played: true, homeWins: 2, awayWins: 0, mvpId: null, ...o2 };
      const l = (/** @type {number} */ id, /** @type {number} */ goals) => ({ id, name: "", goals, assists: 1, saves: 3, shots: 4 });
      const ids = (/** @type {number} */ t) => W.byId(world.teams, t).playerIds;
      f.games = [1, 2].map(() => ({ homeGoals: 4, awayGoals: 1, overtime: false, homeLines: ids(f.homeId).map((/** @type {number} */ id) => l(id, id === FRIEND ? 3 : 0)), awayLines: ids(f.awayId).map((/** @type {number} */ id) => l(id, 0)) }));
      world.fixtures.push(f);
      hosts.run("socialAfterMatch(__v[0], Math.random, __v[1])", [world, f]);
      return f;
    },
    stop() {
      host.stop();
      hostLine.stop();
      kernel.stop();
      if (before === undefined) delete globalThis.__rlcIngameHost;
      else globalThis.__rlcIngameHost = before;
    },
  };
}

module.exports = { hubs, wait, FRIEND };
