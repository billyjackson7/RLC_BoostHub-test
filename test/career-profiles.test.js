"use strict";
// Who one was in another career, for the next one (career-setup/profiles.js, issue 219)
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../core/plugins/career-setup/profiles");
const setup = require("../core/plugins/career-setup/main");

const looks = (n) => ({ active: 0, presets: Array.from({ length: n }, (_, i) => ({ id: "p" + i, name: "Car " + i, items: { body: { id: 23, paint: 0 } } })) });

test("profiles: one for each kind and name, the newest first, what is not said stays", () => {
  let l = P.put([], { kind: "player", name: " Poggerinho ", pronoun: "he", nation: "Spain", age: 19, rating: 74 }, 1);
  l = P.put(l, { kind: "manager", name: "Poggerinho", nation: "Spain" }, 2);
  assert.deepEqual(l.map((p) => p.id), ["manager:poggerinho", "player:poggerinho"], "players and managers apart");
  l = P.put(l, { kind: "player", name: "poggerinho", rating: null, looks: looks(3) }, 3);
  assert.equal(l.length, 2);
  assert.deepEqual([l[0].nation, l[0].age, l[0].rating, l[0].pronoun, l[0].looks.presets.length], ["Spain", 19, 74, "he", 3]);
  assert.deepEqual(P.put(l, { kind: "player", name: "  " }, 4).length, 2, "nobody without a name");
  for (let i = 0; i < 30; i++) l = P.put(l, { kind: "player", name: "x" + i }, 10 + i);
  assert.equal(l.length, P.MAX);
  assert.deepEqual(P.read("nonsense"), []);
  assert.equal(P.worth({ presets: [{ items: {} }] }), false, "an empty garage is nothing to keep");
});

test("profiles: a new career takes the garage along, and its own changes go back to the profile", () => {
  const on = {}, act = {}, stored = {}, saves = new Map(), carried = [];
  let make = null;
  const ctx = {
    log: { info() {}, warn: (...a) => assert.fail(a.join(" ")) },
    actions: { register: (n, f) => (act[n] = f) },
    events: { on: (n, f) => (on[n] = f) },
    data: { get: () => stored, save() {} },
    store: { define: () => ({ get: (s) => saves.get(s) || { id: "" }, set: (s, v) => saves.set(s, v) }) },
    services: { has: (n) => n === "car-looks", get: () => ({ carry: (s, l) => (carried.push([s, l]), l.presets.length) }) },
    hooks: { has: () => true, around: (_n, f) => (make = f) },
  };
  setup(ctx);
  const start = (q, state) => (act.pending(q), make(() => state));
  const one = start({ profile: { kind: "player", name: "Pog", pronoun: "he", nation: "Spain", age: 18, rating: 70 }, carry: "" }, { mode: "player" });
  assert.deepEqual([act.profiles().length, act.profiles()[0].presets, carried.length], [1, 0, 0]);
  on["car-presets:kept"]({ state: one, looks: looks(2) });
  assert.equal(act.profiles()[0].presets, 2);
  const two = start({ profile: { kind: "player", name: "Pog" }, carry: "player:pog" }, { mode: "player" });
  assert.equal(carried[0][0], two);
  assert.deepEqual(carried[0][1], looks(2));
  // a career from before there were profiles: its player becomes one with the first look at the garage
  const old = { mode: "player", userPlayerId: 5, pronoun: "she", players: [{ id: 5, isUser: true, name: "Mina", nation: "Japan" }] };
  on["car-presets:kept"]({ state: old, looks: looks(1) });
  assert.deepEqual(act.profiles().map((p) => [p.name, p.nation, p.presets]), [["Mina", "Japan", 1], ["Pog", "Spain", 2]]);
  // removed is removed
  act.profileForget({ id: "player:mina" });
  on["car-presets:kept"]({ state: old, looks: looks(4) });
  assert.deepEqual(act.profiles().map((p) => p.name), ["Pog"]);
  // without a pick nothing is carried
  start({ profile: { kind: "player", name: "New" }, carry: "" }, { mode: "player" });
  assert.equal(carried.length, 1);
});
