"use strict";
// A private match with friends (core/plugins/coop/private.js): the sides, the start, and that nothing of the career hears of it.

const test = require("node:test");
const assert = require("node:assert/strict");
const { makePrivate, planOf, count } = require("../core/plugins/coop/private");

test("private match: against each other or together, bots only where wanted, what does not fit is refused", () => {
  assert.deepEqual(planOf({ against: ["a"] }, ["a"]), { mode: 1, seconds: 300, fill: false, rules: false, blue: [], orange: ["a"] });
  assert.deepEqual(planOf({ mode: 2, minutes: 10, against: ["b", "c"] }, ["a", "b", "c"]), { mode: 2, seconds: 600, fill: false, rules: false, blue: ["a"], orange: ["b", "c"] });
  // together against bots
  assert.equal(planOf({ against: [] }, ["a"]).error, "nobody");
  assert.deepEqual([planOf({ against: [], fill: true }, ["a"]).mode, planOf({ against: [], fill: true, mode: 3 }, ["a"]).mode], [2, 3]);
  assert.equal(planOf({ against: ["a", "b"], mode: 1 }, ["a", "b"]).error, "sides");
  assert.equal(planOf({ against: ["a", "b", "c", "d"] }, ["a", "b", "c", "d"]).error, "sides");
  assert.equal(planOf({ against: ["a"] }, []).error, "alone");
  assert.equal(planOf({ against: ["a"], out: ["a"] }, ["a"]).error, "alone");
  assert.deepEqual(planOf({ against: ["a", "b"], out: ["b"], minutes: 4 }, ["a", "b"]).orange, ["a"]);
  assert.equal(planOf(null, ["a"]).error, "nobody");
  assert.deepEqual(count(count(null, { with: false, won: true }), { with: true, won: false }), { you: 1, them: 0, won: 0, lost: 1 });
});

function stage(o = {}) {
  const s = { userPlayerId: 1, pendingMatch: null, players: [{ id: 1, name: "ikwy", rating: 80, isUser: true }, { id: 7, name: "Jalon", rating: 78, rlcCoop: "f1", teamId: 10 }, ...Array.from({ length: 9 }, (_, i) => ({ id: 20 + i, name: "P" + i, rating: 70 + i, teamId: 10 }))], teams: [{ id: 10, name: "KC" }], fixtures: [] };
  const on = new Map();
  const x = { s, told: [], started: [], cancelled: [], pushed: [], saved: 0, book: {}, emitted: [], friends: [{ id: "f1", pid: 7, name: "Jalon", online: true, game: "off", direct: true }] };
  const ctx = {
    t: (l, v) => l.en.replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)),
    services: { has: () => !!o.mutators, get: () => ({ chosen: () => ({ boost: "unlimited" }), tagsOf: () => "UnlimitedBooster", names: () => ["Unlimited boost"] }) },
    game: { get: (scope, name) => ({ botCarFor: (p, team) => ({ pid: p.id, name: p.name, team }), difficultyOf: () => ({ id: "pro" }), botSystemOf: () => ({ id: "players" }) })[name] },
    events: { on: (n, f) => on.set(n, f), emit: (n) => x.emitted.push(n) },
    ui: { push: (n, b) => x.pushed.push([n, b]) },
  };
  x.fire = (n, e) => on.get(n)(e);
  x.api = makePrivate({ ctx, log: { info() {}, warn() {} }, safe: (w, f) => f(), state: () => s, isCareer: () => o.career !== false, partyFriends: () => x.friends, busy: () => !!o.busy, guest: () => !!o.guest, tell: (id, type, body) => x.told.push([id, type, body]), startMatch: async (m) => (x.started.push(m), o.fails ? { ok: false, why: "lobby" } : { ok: true }), cancelMatch: (id) => (x.cancelled.push(id), x.started.length > 0), setPhase() {}, whoIs: (id) => "pub-" + id, data: () => x.book, save: () => x.saved++, changed() {}, pollMs: 3, prepareMs: o.prepareMs || 400 });
  return x;
}
const soon = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 3)); return f(); };

test("private match: 1v1 for fun: the friend's game is waited for, no bots, the career stays as it is, the book is kept", async () => {
  const x = stage();
  const before = JSON.stringify(x.s);
  assert.deepEqual(x.api.start({ against: ["f1"], minutes: 3 }), { ok: true });
  assert.equal(x.api.start({ against: ["f1"] }).error, "busy", "one at a time");
  assert.deepEqual(x.told[0].slice(0, 2), ["f1", "match:prepare"]);
  assert.ok(await soon(() => x.api.view().run.waits.length));
  assert.equal(x.started.length, 0, "not before his Rocket League is open");
  x.friends[0].game = "ready";
  assert.ok(await soon(() => x.started.length));
  const m = x.started[0];
  assert.deepEqual([m.mode, m.seconds, m.kind, m.cars.length, m.friends[0].team], [1, 180, "career", 0, 1]);
  assert.equal("fixture" in m, false);
  assert.ok(x.emitted.includes("forfeits:over"), "nobody gives up here");
  assert.ok(await soon(() => x.api.view().run.stage === "playing"));
  x.fire("coop:result", { match: "somebody else's", score: [9, 0] });
  assert.ok(x.api.view().run);
  x.fire("coop:result", { match: m.id, score: [2, 3] });
  assert.equal(x.api.view().run, null);
  assert.deepEqual(x.api.view().book("f1"), { you: 0, them: 1, won: 0, lost: 0 });
  assert.deepEqual(x.told.at(-1), ["f1", "match:over", { match: m.id, why: "fun 3:2" }], "his goals first");
  assert.equal(JSON.stringify(x.s), before, "nothing of it is in the career");
  assert.equal(x.saved, 1);
  // once more, the same way
  assert.deepEqual(x.api.again(), { ok: true });
  assert.ok(await soon(() => x.started.length === 2));
  assert.notEqual(x.started[1].id, m.id);
});

test("private match: together against bots with mutators; bots are players of the career, nobody twice", async () => {
  const x = stage({ mutators: true });
  x.friends[0].game = "ready";
  x.api.start({ against: [], fill: true, mode: 3, rules: true });
  assert.ok(await soon(() => x.started.length));
  const m = x.started[0];
  assert.deepEqual([m.cars.filter((c) => c.team === 0).length, m.cars.filter((c) => c.team === 1).length], [1, 3]);
  assert.equal(new Set(m.cars.map((c) => c.pid)).size, 4);
  assert.ok(!m.cars.some((c) => c.pid === 1 || c.pid === 7));
  assert.equal(m.tags, "UnlimitedBooster");
  x.fire("coop:result", { match: m.id, score: [4, 1] });
  assert.deepEqual(x.api.view().book("f1"), { you: 0, them: 0, won: 1, lost: 0 });
});

test("private match: a game that never opens, a lobby that fails, a cancel: it ends with a reason and can start again", async () => {
  const x = stage({ prepareMs: 20 });
  x.api.start({ against: ["f1"] });
  assert.ok(await soon(() => x.api.view().error));
  assert.deepEqual([x.api.view().run, x.api.view().error, x.told.at(-1)[1]], [null, "game", "match:over"]);
  const y = stage({ fails: true });
  y.friends[0].game = "ready";
  y.api.start({ against: ["f1"] });
  assert.ok(await soon(() => y.api.view().error === "lobby"));
  const z = stage();
  z.api.start({ against: ["f1"] });
  z.api.stop();
  assert.equal(z.api.view().run, null);
  assert.equal(z.told.at(-1)[2].why, "cancelled");
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(z.started.length, 0);
  assert.equal(z.api.view().error, null);
  assert.equal(stage({ career: false }).api.start({}).error, "career");
  assert.equal(stage({ guest: true }).api.start({ against: ["f1"] }).error, "guest", "in somebody else's party: theirs to start");
  assert.equal(stage({ busy: true }).api.start({ against: ["f1"] }).error, "busy");
});
