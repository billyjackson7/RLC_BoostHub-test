"use strict";

/** Free play while a ranked match is searched, from the hub's own windows (core/plugins/ranked/drive.js). */

const test = require("node:test");
const assert = require("node:assert/strict");
const makeDrive = require("../core/plugins/ranked/drive");

/** a Rocket League that goes through `plan`: [ms from the start, where]; where "" is no answer */
function rig(o = {}) {
  let now = 0;
  const did = [];
  let plan = o.plan || [[0, "menu"]];
  const io = {
    status: () => {
      const at = plan.filter(([t]) => t <= now).pop();
      return at && at[1] ? { alive: true, where: at[1] } : { alive: false };
    },
    running: async () => (o.running === undefined ? true : o.running),
    open: () => did.push("open"),
    closed: () => !!o.closed,
    opening: () => now < (o.openFor || 0),
    front: () => did.push("front"),
    send: async (cmd) => (did.push(cmd === makeDrive.FREE ? "free play" : cmd), (plan = [...plan, [now + 3000, o.loads === false ? "menu" : "freeplay"]])),
    sleep: async (ms) => void (now += ms),
    log: { info() {}, warn() {} },
  };
  return { d: makeDrive(io), did, now: () => now };
}

test("an open game goes to free play and is waited for; one that drives already only comes to the front", async () => {
  const a = rig();
  assert.deepEqual(await a.d.go(() => true), { ok: true });
  assert.deepEqual(a.did, ["front", "free play"]);
  assert.ok(a.now() >= 3000, "not there before it has loaded");
  const b = rig({ plan: [[0, "freeplay"]] });
  assert.deepEqual(await b.d.go(() => true), { ok: true });
  assert.deepEqual(b.did, ["front"]);
  const c = rig({ plan: [[0, "training"]] });
  await c.d.go(() => true);
  assert.deepEqual(c.did, ["front"], "a training pack is training too");
});

test("a closed game is opened first, and nothing is asked of it while the hub still opens it", async () => {
  const a = rig({ running: false, plan: [[0, ""], [20000, "menu"]], openFor: 30000 });
  assert.deepEqual(await a.d.go(() => true), { ok: true });
  assert.deepEqual(a.did, ["open", "free play"]);
  assert.ok(a.now() >= 33000);
});

test("called off on the way: no free play, whether the game was open or not", async () => {
  let on = true;
  const a = rig({ running: false, plan: [[0, ""], [20000, "menu"]] });
  const p = a.d.go(() => on && a.now() < 9000);
  assert.deepEqual(await p, { ok: false, why: "over" });
  assert.deepEqual(a.did, ["open"]);
  on = false;
  const b = rig();
  assert.deepEqual(await b.d.go(() => on), { ok: false, why: "over" });
  assert.deepEqual(b.did, []);
});

test("it never waits for good: no answer, a game that does not open, a load that never ends, an online match", async () => {
  assert.equal((await rig({ plan: [] }).d.go(() => true)).why, "silent");
  const shut = rig({ running: false, plan: [], closed: true });
  assert.equal((await shut.d.go(() => true)).why, "closed");
  assert.ok(shut.now() < 20000, "said soon when nobody opens it");
  const slow = rig({ loads: false });
  assert.equal((await slow.d.go(() => true)).why, "silent");
  const online = rig({ plan: [[0, "online"]] });
  assert.equal((await online.d.go(() => true)).why, "elsewhere");
  assert.deepEqual(online.did, [], "nobody is thrown out of an online match");
});

test("pressed twice it is one way there", async () => {
  const a = rig();
  const [x, y] = [a.d.go(() => true), a.d.go(() => true)];
  assert.equal(a.d.busy(), true);
  assert.equal(x, y);
  await x;
  assert.equal(a.d.busy(), false);
  assert.equal(a.did.filter((d) => d === "free play").length, 1);
});
