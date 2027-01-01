"use strict";

/**
 * Two hubs on one PC for social media in a career together: both with the real together, y-social, creator-hub and
 * creator-career plugins and a small made-up game, linked by a stand-in for co-op that hands the messages over (line.on
 * = false: the link is down). The friend comes in through the real "join": their save is the one the plugin writes.
 *
 * old: "host" | "friend"   that hub is one from before the people's accounts travelled: it neither says nor hears of them
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { Kernel } = require("../../core/kernel/kernel");
const { Logger } = require("../../core/kernel/logger");
const { GameAdapter } = require("../../core/game/adapter");
const { tempDir } = require("./temp");

const PLUGINS = path.join(__dirname, "..", "..", "core", "plugins");
const REAL = ["together", "y-social", "career-ui", "creator-hub", "creator-career"];
const HOST = 3;
const FRIEND = 41;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what = "", ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out: " + what);
    await wait(20);
  }
}

function makeState() {
  const T = (id, name, ids, followers) => ({ id, name, region: "eu", playerIds: ids, lineup: ids.slice(0, 3), followers, budget: 1e6 });
  const P = (id, name, teamId, followers) => ({ id, name, teamId, rating: 75, age: 20, followers, morale: 70, wage: 1000, contractSeasons: 2, season: {} });
  return {
    schemaVersion: 46, mode: "player", season: 1, currentDate: "2026-01-17", startDate: "2025-10-01", nextId: 1000, userTeamId: 10, userPlayerId: HOST, pendingMatch: null,
    wallet: { balance: 0 }, inbox: [], news: [],
    teams: [T(10, "GHT", [3, 41, 42], 9000), T(15, "Magnifico", [60, 61, 62], 7000), T(20, "Emerald", [156, 157, 158], 8000)],
    players: [{ ...P(3, "ikwy", 10, 8000), isUser: true }, P(41, "Ale", 10, 5000), P(42, "Gramma", 10, 3000), P(60, "Toxiic", 15, 4000), P(61, "Mikeboy", 15, 4000), P(62, "Smokez", 15, 4000), P(156, "nachosky", 20, 10000), P(157, "Zen", 20, 90000), P(158, "Rizz", 20, 5000)],
    events: [{ id: 1001, name: "Open 2", kind: "open", standings: [], slots: [] }],
    fixtures: [],
    social: { posts: [], prompt: null },
  };
}

/** the parts of the game this goes through, as it behaves (measured against the real one) */
const GAME = `
  var SCHEMA_VERSION = 46, state = null, saves = {}, lines = 0;
  function addDays(d, n) { return new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10); }
  function isPlayerCareer(s) { return s.mode === "player"; }
  function playerById(s, id) { return s.players.find((p) => p.id === id) || null; }
  function teamById(s, id) { return s.teams.find((t) => t.id === id) || null; }
  function handleFor(n) { return String(n).toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function bumpFollowers(s, p, amount) { const g = Math.round(amount * 20); p.followers += g; return g; }
  function migrateState(s) { if (!s.social) s.social = { posts: [], prompt: null }; return s; }
  function pushPost(s, rand, item) {
    s.social.posts.unshift({ id: s.nextId++, date: s.currentDate, likes: 100, reposts: 0, replies: 0, views: 1000, ...item });
    s.social.posts.length = Math.min(220, s.social.posts.length);
    return s.social.posts[0];
  }
  function playerPost(s, rand, p, text, opts) {
    return pushPost(s, rand, { kind: "player", authorId: p.id, name: p.name, handle: handleFor(p.name), club: "", followers: p.followers, text, ...(opts || {}) });
  }
  function postTweet(s, text) {
    const p = playerById(s, s.userPlayerId);
    // the real one does not go through pushPost, and its numbers grow towards target
    s.social.posts.unshift({ id: s.nextId++, date: s.currentDate, kind: "player", authorId: p.id, name: p.name, handle: handleFor(p.name), club: "", followers: p.followers, text, mine: true, own: true, likes: 0, reposts: 0, replies: 0, views: 0, target: { views: 150, likes: 8, reposts: 1, replies: 1 } });
    return { ok: true, id: s.social.posts[0].id };
  }
  function findPost(s, id) { return s.social.posts.find((p) => p.id === id) || null; }
  function canReplyTo(s, p) { return !!p && !p.mine && !p.answered && p.targetId != null && p.targetId === s.userPlayerId && (p.tone === "callout" || !!p.mention); }
  function replyOptions() { return []; }
  function replyToPost(s, id, text, tone) {
    const post = findPost(s, Number(id));
    if (!canReplyTo(s, post)) return { ok: false, error: "nothing to answer" };
    const me = playerById(s, s.userPlayerId);
    let t = String(text);
    if (!t.toLowerCase().includes("@" + post.handle)) t = "@" + post.handle + " " + t;
    const mine = pushPost(s, null, { kind: "player", authorId: me.id, name: me.name, handle: handleFor(me.name), text: t, mine: true, own: true, replyTo: post.id });
    post.answered = true;
    const author = post.kind === "player" ? playerById(s, post.authorId) : null;
    const back = author && tone === "callout" ? playerPost(s, null, author, "keep my name out of your posts", { targetId: me.id, tone: "callout", replyTo: mine.id }) : null;
    return { ok: true, gain: 1, post: mine, back };
  }
  function lineupFor(s, t) { return t.lineup.slice(); }
  function sideLineup(s) { return teamById(s, s.userTeamId).lineup.slice(); }
  function userSideId(s, f) { return f.homeId === s.userTeamId || f.awayId === s.userTeamId ? s.userTeamId : null; }
  /** everybody who played gains followers, and everybody but the user has something to say */
  function socialAfterMatch(s, rand, f) {
    lines++;
    for (const team of [f.homeId, f.awayId]) for (const id of teamById(s, team).lineup) {
      const p = playerById(s, id);
      p.followers += 500;
      if (id !== s.userPlayerId) playerPost(s, rand, p, "game line", { ctx: team === f.homeId ? "win" : "loss" });
    }
  }
  function openUserPostPrompt() {}
  function processDueFixtures() { return null; }
  function settleToday() { return null; }
  function finishEvent() {}
  function advance(s) { s.currentDate = addDays(s.currentDate, 1); dayOver(s); return { stopped: "day" }; }
  function makeSaveId(name) { return "save-" + Object.keys(saves).length; }
  function writeSave(id, x) { saves[id] = JSON.stringify(x); }
  function saveGame() {}
`;

const COOP = (key) => `"use strict";
module.exports = (ctx) => {
  const x = globalThis.__socialDuo.get(${JSON.stringify(key)});
  x.ctx = ctx;
  ctx.services.provide("coop", { peers: () => x.peers(), fast: (id, type, body) => x.tell(type, body), send: async (id, type, body) => x.tell(type, body), seat: () => true, introduction: () => "", me: () => ({ name: x.name }), startMatch: async () => ({ ok: false }) });
};`;

function boot(key, state, base) {
  const dir = path.join(base, "builtin");
  for (const id of REAL) fs.cpSync(path.join(PLUGINS, id), path.join(dir, id), { recursive: true });
  fs.mkdirSync(path.join(dir, "coop"), { recursive: true });
  fs.copyFileSync(path.join(PLUGINS, "coop", "parcel.js"), path.join(dir, "coop", "parcel.js"));
  fs.writeFileSync(path.join(dir, "coop", "main.js"), COOP(key));
  fs.writeFileSync(path.join(dir, "coop", "plugin.json"), JSON.stringify({ id: "coop", name: "Co-op stand-in", version: "1.0.0", main: "main.js", provides: ["coop"], defaultEnabled: true }));
  const sandbox = vm.createContext({ structuredClone });
  vm.runInContext(GAME, sandbox);
  sandbox.state = state;
  const run = (code, v) => ((sandbox.__v = v), vm.runInContext(code, sandbox));
  const bad = [];
  const logger = new Logger({ console: false, file: path.join(base, "core.log"), level: "debug" });
  const kernel = new Kernel({ coreVersion: "0.3.0", gameVersion: "0.2.0-beta.68", dataDir: path.join(base, "data"), logger, pluginDirs: [{ path: dir, source: "builtin" }] });
  new GameAdapter({ kernel, scopes: { main: run, league: run }, engine: {}, logger: logger.child("game") }).attach();
  sandbox.dayOver = (s) => kernel.events.emit("game:day-advanced", { state: s });
  kernel.start();
  for (const id of [...REAL, "coop"]) {
    const p = kernel.plugins.get(id);
    if (!p || p.status !== "active") throw new Error(`${id}: ${p ? p.problems.join("; ") : "missing"}`);
  }
  // nothing by chance in the feed: what is in there came from a person or from a match
  kernel.settings.set("y-social", "scene", false);
  return { kernel, sandbox, run, bad, state: () => sandbox.state, errors: () => (fs.existsSync(path.join(base, "core.log")) ? fs.readFileSync(path.join(base, "core.log"), "utf8").split("\n").filter((l) => /\bERROR\b/i.test(l)) : []) };
}

/** @param {{ old?: "host" | "friend", settings?: { host?: any, friend?: any } }} [o] */
async function start(o = {}) {
  globalThis.__socialDuo ||= new Map();
  const before = globalThis.__rlcIngameHost;
  globalThis.__rlcIngameHost = {}; // the full menu is on (kernel/menu-place.js)
  const tag = Math.random().toString(36).slice(2);
  const root = tempDir("rlc-socialduo-");
  const line = { on: true, told: /** @type {any[]} */ ([]) };
  /** what a hub of before does not know: its own messages leave it out, and it takes no notice of ours */
  const older = (type, body) => {
    if (/^(c:post|s:post|s:posted|w:posted)$/.test(type)) return null;
    const { feed, reach, ...rest } = body && typeof body === "object" ? body : {};
    return rest;
  };
  const ends = { h: { name: "ikwy" }, f: { name: "Ale" } };
  const link = (me, to, id, side) => {
    ends[me].tell = (type, body) => {
      if (!line.on || !ends[to].ctx) return false;
      let b = JSON.parse(JSON.stringify(body === undefined ? null : body));
      if (o.old) b = older(type, b);
      if (b === null) return true;
      line.told.push([side, type, b]);
      setImmediate(() => line.on && ends[to].ctx.events.emit("coop:message", { id, type, body: b }));
      return true;
    };
  };
  link("h", "f", "h1", "host");
  link("f", "h", "f1", "friend");
  ends.h.peers = () => [{ id: "f1", mine: true, here: true, together: true, pid: FRIEND, name: "Ale", online: line.on, linked: true }];
  ends.f.peers = () => [{ id: "h1", mine: false, together: true, pid: null, name: "ikwy", online: line.on, open: true, you: true, life: true, linked: true }];
  globalThis.__socialDuo.set(tag + "h", ends.h).set(tag + "f", ends.f);
  const host = boot(tag + "h", makeState(), path.join(root, "host"));
  const friend = boot(tag + "f", null, path.join(root, "friend"));
  for (const [hub, set] of [[host, (o.settings || {}).host], [friend, (o.settings || {}).friend]]) for (const [id, all] of Object.entries(set || {})) for (const [k, v] of Object.entries(all)) hub.kernel.settings.set(id, k, v);
  const open = (hub) => hub.kernel.events.emit("game:career-loaded", { state: hub.state(), type: "player" });
  const duo = {
    HOST, FRIEND, host, friend, line, until, wait, open,
    posts: (hub, by) => hub.state().social.posts.filter((p) => by == null || p.authorId === by),
    player: (hub, id) => hub.state().players.find((p) => p.id === id),
    act: (hub, plugin, action, q) => hub.kernel.invoke(plugin, action, q).then((r) => (r === undefined ? null : JSON.parse(JSON.stringify(r)))),
    /** the world's number of the friend's hub is the host's */
    async same() {
      await until(() => friend.state().currentDate === host.state().currentDate && JSON.stringify(friend.state().fixtures.map((f) => [f.id, f.played])) === JSON.stringify(host.state().fixtures.map((f) => [f.id, f.played])), "the same world");
      await wait(60);
    },
    /** a match of the club, played in the host's Rocket League: both are in it */
    async match(id, date = host.state().currentDate) {
      const s = host.state();
      const g = (h, a) => ({ homeGoals: h, awayGoals: a, homeLines: [3, 41, 42].map((p, i) => ({ id: p, name: String(p), goals: i < 2 ? 2 : 0, assists: 1, saves: 1, shots: 3, points: 300 })), awayLines: [60, 61, 62].map((p) => ({ id: p, name: String(p), goals: 0, assists: 0, saves: 1, shots: 1, points: 90 })) });
      const f = { id, eventId: 1001, stage: "group", homeId: 10, awayId: 15, date, bestOf: 3, played: true, homeWins: 2, awayWins: 0, mvpId: 41, games: [g(4, 1), g(4, 2)] };
      s.fixtures.push(f);
      host.run("socialAfterMatch(state, Math.random, __v)", f);
      host.kernel.events.emit("game:match-finished", { state: s, ok: true });
      return f;
    },
    /** the next day for everybody, by the host's calendar */
    async day() {
      const s = host.state();
      s.currentDate = host.sandbox.addDays(s.currentDate, 1);
      host.kernel.events.emit("game:day-advanced", { state: s });
      if (line.on) await duo.same();
    },
    async stop() {
      host.kernel.stop();
      friend.kernel.stop();
      await wait(350);
      globalThis.__socialDuo.delete(tag + "h");
      globalThis.__socialDuo.delete(tag + "f");
      if (before === undefined) delete globalThis.__rlcIngameHost;
      else globalThis.__rlcIngameHost = before;
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
  try {
    open(host);
    const r = await friend.kernel.invoke("together", "join", { id: "h1" });
    if (!r.ok) throw new Error("join: " + JSON.stringify(r));
    friend.sandbox.state = JSON.parse(friend.sandbox.saves[r.save]).state;
    open(friend);
    await until(() => friend.kernel.services.get("together").company(), "together");
    await duo.same();
    return duo;
  } catch (e) {
    await duo.stop();
    throw e;
  }
}

module.exports = { start, wait, until, HOST, FRIEND };
