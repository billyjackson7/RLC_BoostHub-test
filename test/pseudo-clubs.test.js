"use strict";
// "Free Agent @freeagent" confirmed with a checkmark that slipz has left the club: a free agent's own side is no club,
// has no account, and nobody says goodbye to it. The club that signs him says welcome instead.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { GameAdapter } = require("../core/game/adapter");
const { isPseudoClub, cleanFeed } = require("../core/game/pseudo-clubs");
const { tempDir } = require("./fixtures/temp");

/** the game's own way of posting about a transfer (engine/league.js), with every chance set to "yes" */
function league(opts = {}) {
  const sandbox = vm.createContext({});
  vm.runInContext(
    `var state = {
      mode: "player", currentDate: "2026-11-15", startDate: "2026-10-01", nextId: 1000, userTeamId: 99, userPlayerId: 3, pendingMatch: null,
      wallet: { balance: 0 }, inbox: [], news: [], fixtures: [], events: [],
      teams: [
        { id: 10, name: "Kestrel", region: "eu", playerIds: [41, 42], lineup: [41, 42], followers: 9000 },
        { id: 15, name: "Magnifico", region: "eu", playerIds: [60, 61, 62], lineup: [60, 61, 62], followers: 7000 },
        { id: 99, name: "Free Agent", region: "eu", playerIds: [3, 70, 71], lineup: [3, 70, 71], followers: 0, rlcFreeAgent: true },
      ],
      players: [
        { id: 3, name: "slipz", teamId: 99, rating: 69, isUser: true, followers: 800, morale: 70 },
        { id: 41, name: "Hyderr", teamId: 10, rating: 70, followers: 3000, morale: 70 }, { id: 42, name: "Gramma", teamId: 10, rating: 70, followers: 3000, morale: 70 },
        { id: 60, name: "Toxiic", teamId: 15, rating: 76, followers: 4000, morale: 70 }, { id: 61, name: "Mikeboy", teamId: 15, rating: 76, followers: 4000, morale: 70 }, { id: 62, name: "Smokez", teamId: 15, rating: 76, followers: 4000, morale: 70 },
        { id: 70, name: "mirow", teamId: 99, rating: 60, followers: 100, morale: 70 }, { id: 71, name: "tessel", teamId: 99, rating: 60, followers: 100, morale: 70 },
        { id: 80, name: "okapi", teamId: -1, rating: 60, followers: 100, morale: 70 },
      ],
      social: { posts: [], archive: [], prompt: null },
    };
    var gameWelcomes = ${opts.welcomes !== false};
    function isPlayerCareer(s) { return s.mode === "player"; }
    function playerById(s, id) { return s.players.find((p) => p.id === id) || null; }
    function teamById(s, id) { return s.teams.find((t) => t.id === id) || null; }
    function handleFor(n) { return String(n).toLowerCase().replace(/[^a-z0-9]/g, ""); }
    function bumpFollowers() { return 0; }
    function adjustMorale() {}
    function findPost(s, id) { return s.social.posts.find((p) => p.id === id) || null; }
    function pushPost(s, rand, item) { s.social.posts.unshift({ id: s.nextId++, date: s.currentDate, likes: 0, reposts: 0, replies: 0, views: 0, ...item }); return s.social.posts[0]; }
    function clubPost(s, rand, club, text) { return pushPost(s, rand, { kind: "club", authorId: -1, clubId: club.id, name: club.name, handle: handleFor(club.name), followers: club.followers || 50000, verified: true, text }); }
    function playerPost(s, rand, p, text, o) { return pushPost(s, rand, { kind: "player", authorId: p.id, name: p.name, handle: handleFor(p.name), text, ...o }); }
    function socialTransfer(s, rand, p, from, to) {
      if (to) { if (gameWelcomes) clubPost(s, rand, to, "Welcome aboard, " + p.name + "!"); playerPost(s, rand, p, "New chapter: " + to.name, { ctx: "signed" }); }
      if (from) clubPost(s, rand, from, "We can confirm " + p.name + " has left the club. All the best.");
    }
    function completeTransfer(s, p, from, to, fee, seasons, wage, rand) {
      if (from) from.playerIds = from.playerIds.filter((x) => x !== p.id);
      if (to) { to.playerIds.push(p.id); p.teamId = to.id; } else p.teamId = -1;
      if (rand) socialTransfer(s, rand, p, from, to);
    }`,
    sandbox
  );
  return { state: () => sandbox.state, run: (code, v) => ((sandbox.__v = v), vm.runInContext(code, sandbox)), move: (pid, from, to) => vm.runInContext(`completeTransfer(state, playerById(state, ${pid}), ${from == null ? "null" : `teamById(state, ${from})`}, ${to == null ? "null" : `teamById(state, ${to})`}, 0, 1, 0, () => 0.1)`, sandbox) };
}
function boot(game, plugins = ["y-social"], more = null) {
  const base = tempDir("rlc-pseudo-"), dir = path.join(base, "builtin");
  fs.mkdirSync(dir, { recursive: true });
  for (const id of plugins) fs.cpSync(path.join(__dirname, "../core/plugins", id), path.join(dir, id), { recursive: true });
  const logger = new Logger({ console: false });
  const kernel = new Kernel({ coreVersion: "0.3.0", gameVersion: "0.2.0-beta.68", dataDir: path.join(base, "data"), logger, pluginDirs: [{ path: dir, source: "builtin" }] });
  new GameAdapter({ kernel, scopes: { main: game.run, league: game.run }, engine: {}, logger: logger.child("game") }).attach();
  if (more) more(kernel);
  kernel.start();
  for (const id of plugins) assert.equal(kernel.plugins.get(id).status, "active", kernel.plugins.get(id).problems.join("; "));
  return kernel;
}
const fake = (p) => p.handle === "freeagent" || p.name === "Free Agent";
const posts = (game) => JSON.parse(JSON.stringify(game.state().social.posts));

test("no club: nothing, a free agent's side, a negative number, the names; real clubs, national teams and duel sides are", () => {
  for (const x of [null, undefined, "", { id: 5, name: "Whatever", rlcFreeAgent: true }, { id: -1, name: "?" }, { id: 7, name: "Free Agent" }, { id: 7, name: "ORGLESS" }, { id: 7, name: "No Club" }, { id: 7, name: "Retired" }, { id: 7, name: "Unattached" }, "FA", "free agent", "Free-Agent"]) assert.equal(isPseudoClub(x), true, JSON.stringify(x));
  for (const x of [{ id: 1, name: "Kestrel" }, { id: 2, name: "FaZe Clan" }, { id: 3, name: "Fade" }, { id: -4, name: "France", national: true }, { id: -5, name: "zen", duelSide: true }, "NRG", "Team Falcons"]) assert.equal(isPseudoClub(x), false, JSON.stringify(x));
});

for (const on of [true, false])
  test(`a free agent signs, Y plugin ${on ? "on" : "off"}: no goodbye from "Free Agent"`, () => {
    const game = league();
    const kernel = boot(game, on ? ["y-social"] : []);
    game.move(3, 99, 10);
    const list = posts(game);
    assert.deepEqual(list.filter(fake), []);
    assert.deepEqual(list.filter((p) => /has left the club/.test(p.text)), []);
    assert.ok(list.some((p) => p.kind === "club" && p.clubId === 10), "the new club has its word");
    kernel.stop();
  });

test("a free agent signs: the new club says welcome even when the game keeps quiet, and the insider knows where he comes from", () => {
  const game = league({ welcomes: false });
  const kernel = boot(game);
  game.move(3, 99, 10);
  const list = posts(game);
  const hello = list.filter((p) => p.kind === "club");
  assert.equal(hello.length, 1);
  assert.equal(hello[0].clubId, 10);
  assert.match(hello[0].textEn, /@slipz/);
  assert.match(hello[0].textEn, /Kestrel/);
  const inside = list.filter((p) => p.handle === "ShiftPulseRL");
  assert.equal(inside.length, 1);
  assert.match(inside[0].textEn, /free agent/i);
  assert.match(inside[0].textEn, /@slipz/);
  assert.match(inside[0].textDe, /Free Agent|vereinslos/i);
  assert.doesNotMatch(inside[0].textEn, /cup/i, "no cups are mentioned that nobody knows of");
  for (const p of list) assert.doesNotMatch(p.text + (p.textDe || ""), /[{}]|ß|undefined/);
  // the next day: a fan's welcome, and nobody of "Free Agent" says goodbye
  game.state().userTeamId = 10;
  game.state().currentDate = "2026-11-16";
  kernel.events.emit("game:day-advanced", { state: game.state() });
  assert.deepEqual(posts(game).filter((p) => fake(p) || /free agent/i.test(p.text) && p.handle !== "ShiftPulseRL"), []);
  kernel.stop();
});

test("a free agent who played cups: the insider says so, with the region", () => {
  const game = league();
  const kernel = boot(game, ["y-social"], (k) => k.services.provide("road-to-pro", "test", { freeCups: () => "EU", isUnknown: () => false }));
  game.move(3, 99, 10);
  assert.match(posts(game).find((p) => p.handle === "ShiftPulseRL").textEn, /EU cups/);
  kernel.stop();
});

test("from one real club to another: goodbye and welcome as before, no insider about a free agent", () => {
  const game = league();
  const kernel = boot(game);
  game.move(60, 15, 10);
  const clubs = posts(game).filter((p) => p.kind === "club");
  assert.deepEqual(clubs.map((p) => p.clubId).sort(), [10, 15]);
  assert.match(clubs.find((p) => p.clubId === 15).text, /Toxiic has left the club/);
  assert.equal(posts(game).filter((p) => p.handle === "ShiftPulseRL").length, 0);
  kernel.stop();
});

test("let go by a real club: only that club has a word; somebody without any team signs: no goodbye from anyone", () => {
  const game = league();
  const kernel = boot(game);
  game.move(61, 15, null);
  let clubs = posts(game).filter((p) => p.kind === "club");
  assert.deepEqual(clubs.map((p) => p.clubId), [15]);
  game.move(80, null, 10);
  game.move(61, null, 15);
  clubs = posts(game).filter((p) => p.kind === "club");
  assert.equal(clubs.filter((p) => /left the club/.test(p.text)).length, 1);
  assert.equal(posts(game).filter((p) => p.handle === "ShiftPulseRL").length, 1, "about others once a day");
  // to the free agent's side: it does not welcome anybody
  game.move(41, 10, 99);
  assert.deepEqual(posts(game).filter(fake), []);
  kernel.stop();
});

test("a teammate who leaves the free agent's side: nobody thanks him for his time at \"Free Agent\"", () => {
  const game = league();
  const kernel = boot(game);
  game.move(70, 99, 10);
  for (let i = 16; i < 20; i++) {
    game.state().currentDate = `2026-11-${i}`;
    kernel.events.emit("game:day-advanced", { state: game.state() });
  }
  for (const p of posts(game)) if (p.handle !== "ShiftPulseRL") assert.doesNotMatch(p.text, /free ?agent/i);
  kernel.stop();
});

test("the core's own post(): a plugin cannot post as \"Free Agent\" either", () => {
  const game = league();
  const kernel = boot(game, []);
  const c = kernel.career;
  assert.equal(c.post({ kind: "club", name: "Free Agent", handle: "freeagent", text: "Hello" }, game.state()), false);
  assert.equal(c.post({ kind: "club", clubId: 10, name: "Kestrel", handle: "kestrel", text: "Hello" }, game.state()), true);
  assert.equal(posts(game).length, 1);
  kernel.stop();
});

test("an old save: the broken posts and what was written under them go when the career opens, everything else stays", () => {
  const game = league();
  const so = game.state().social;
  const bad = { id: 1, kind: "club", clubId: 99, name: "Free Agent", handle: "freeagent", verified: true, date: "2026-11-15", text: "We can confirm slipz has left the club. All the best." };
  so.posts = [bad, { id: 2, kind: "fan", handle: "zoe", text: "?", replyTo: 1 }, { id: 3, kind: "player", authorId: 3, mine: true, handle: "slipz", text: "who is this", replyTo: 1 }, { id: 4, kind: "club", clubId: 15, name: "Magnifico", handle: "magnifico", text: "We can confirm Zed has left the club. All the best." }, { id: 5, kind: "player", authorId: 80, handle: "okapi", club: "Free agent", text: "free agent, dms open" }];
  so.archive = [{ ...bad, id: 6 }, { id: 7, kind: "fan", handle: "max", text: "gg" }];
  const kernel = boot(game);
  kernel.events.emit("game:career-loaded", { state: game.state(), type: "player" });
  assert.deepEqual(posts(game).map((p) => p.id), [3, 4, 5]);
  assert.deepEqual(JSON.parse(JSON.stringify(game.state().social.archive)).map((p) => p.id), [7]);
  assert.equal(cleanFeed(game.state()), 0, "a second time there is nothing to do");
  for (const s of [null, {}, { social: null }, { social: { posts: null } }, { social: { posts: [null] } }]) assert.equal(cleanFeed(s), 0);
  kernel.stop();
});
