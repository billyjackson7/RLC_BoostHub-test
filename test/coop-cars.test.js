"use strict";

/** Everybody's car in a match together (core/plugins/coop/cars.js): two and three hubs, their lines in memory. */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const CARS = require("../core/plugins/coop/cars");

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await wait(20);
  }
  return !!fn();
}
const H = (s) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 20);
const CODE = "hAZKC1wAHESqxGiAADgRAZ4PhAAAAQAAAAA=";
const look = (hash, body = 23) => ({ code: CODE, wrap: { blue: { hash, body }, orange: { hash, body } } });

/** hubs that hear each other; fast: there is a direct link */
function world(names, fast = true) {
  const hubs = {};
  for (const n of names) {
    const hub = { name: n, pics: new Map(), shown: [], host: null, members: new Set(), look: null, heard: [] };
    const post = (id, type, body) => setImmediate(() => hubs[id] && (hubs[id].heard.push(type), hubs[id].cars.got(n, type, JSON.parse(JSON.stringify(body)), { hostId: hubs[id].host, isMember: hubs[id].members.has(n) })));
    hub.cars = CARS.create({
      tell: post,
      fast: (id, type, body) => fast && (post(id, type, body), true),
      sure: async (id, type, body) => (post(id, type, body), true),
      mine: () => hub.look,
      small: (h) => hub.pics.get(h) || null,
      have: (h) => (hub.pics.has(h) ? `C:/${n}/${h}.png` : null),
      take: async (h, data) => (hub.pics.set(h, data), `C:/${n}/${h}.png`),
      show: (list, o) => hub.shown.push({ list, ...o }),
      log: { info() {}, warn() {} },
    });
    hubs[n] = hub;
  }
  return hubs;
}
const party = (host, ...friends) => {
  for (const f of friends) (f.host = host.name), host.members.add(f.name);
};
const last = (hub) => hub.shown[hub.shown.length - 1];

for (const fast of [true, false])
  test(`host and friend see each other's decals, ${fast ? "over the link" : "over the relays only"}`, async () => {
    const { ann, bob } = world(["ann", "bob"], fast);
    party(ann, bob);
    const [a, b] = [H("a"), H("b")];
    const picA = crypto.randomBytes(90000);
    const picB = crypto.randomBytes(70001);
    ann.pics.set(a, picA);
    bob.pics.set(b, picB);
    bob.look = look(b, 4284);
    bob.cars.sayMine("ann");
    assert.ok(await until(() => ann.pics.has(b)), "the host fetched the friend's picture before the match");
    assert.deepEqual(ann.pics.get(b), picB);
    ann.cars.prepare(["bob"], [look(a)]);
    assert.ok(await until(() => bob.pics.has(a)), "the friend has the host's before the match");
    assert.deepEqual(bob.pics.get(a), picA);

    ann.cars.match("m1", [{ name: "Ann", look: look(a) }, { id: "bob", name: "Bob_77" }, { name: "zen", also: "zen", look: look(a) }]);
    // the host's game puts the friend's whole preset on; its own car and the bots go their own way
    assert.deepEqual(last(ann).list.map((x) => [x.name, x.code === CODE, x.wrap.blue.file]), [["Bob_77", true, `C:/ann/${b}.png`]]);
    assert.equal(last(ann).host, true);
    assert.ok(await until(() => bob.shown.length));
    assert.deepEqual(last(bob).list.map((x) => x.name).sort(), ["Ann", "Bob_77", "zen"]);
    assert.equal(last(bob).host, false);
    assert.equal(last(bob).list.find((x) => x.name === "Ann").wrap.blue.file, `C:/bob/${a}.png`);
  });

test("three of them: a friend's decal reaches the other friend through the host", async () => {
  const { ann, bob, cat } = world(["ann", "bob", "cat"]);
  party(ann, bob, cat);
  const c = H("c");
  cat.pics.set(c, crypto.randomBytes(5000));
  cat.look = look(c);
  ann.cars.match("m2", [{ name: "Ann" }, { id: "bob", name: "Bob" }, { id: "cat", name: "Cat" }]);
  cat.cars.sayMine("ann");
  assert.ok(await until(() => bob.pics.has(c)));
  assert.ok(await until(() => last(bob) && last(bob).list.some((x) => x.name === "Cat" && x.wrap)));
});

test("many decals at once all arrive, and one that got lost is asked for again", async () => {
  const { ann, bob } = world(["ann", "bob"]);
  party(ann, bob);
  const hashes = Array.from({ length: 8 }, (_, i) => H("many" + i));
  for (const h of hashes.slice(1)) ann.pics.set(h, crypto.randomBytes(3000));
  ann.pics.set(hashes[0], crypto.randomBytes(3000));
  ann.cars.match("m9", [{ name: "Ann", look: look(hashes[0]) }, { id: "bob", name: "Bob" }, ...hashes.slice(1).map((h, i) => ({ name: "Bot" + i, look: look(h) }))]);
  assert.ok(await until(() => hashes.every((h) => bob.pics.has(h)), 8000), "eight different ones");
});

test("the accent finish on a decal goes along; whatever else stands there does not", async () => {
  const yes = CARS.cleanLook({ code: CODE, wrap: { blue: { hash: H("a"), body: 23, finish: true }, orange: { hash: H("a"), body: 23, finish: "1", file: "x" } } });
  assert.deepEqual(yes.wrap, { blue: { hash: H("a"), body: 23, finish: true }, orange: { hash: H("a"), body: 23 } });
  const { ann, bob } = world(["ann", "bob"]);
  party(ann, bob);
  ann.pics.set(H("a"), crypto.randomBytes(1000));
  const mine = look(H("a"));
  mine.wrap.blue.finish = true;
  ann.cars.prepare(["bob"], [mine]);
  assert.ok(await until(() => bob.pics.has(H("a"))));
  ann.cars.match("m1", [{ name: "Ann", look: mine }, { id: "bob", name: "Bob" }]);
  assert.ok(await until(() => bob.shown.length));
  const got = last(bob).list.find((x) => x.name === "Ann").wrap;
  assert.equal(got.blue.finish, true);
  assert.equal(got.orange.finish, undefined);
});

test("a changed car goes out again, the same one does not, and leaving forgets it", async () => {
  const { ann, bob } = world(["ann", "bob"]);
  party(ann, bob);
  bob.look = { code: CODE, wrap: null };
  bob.cars.sayMine("ann");
  bob.cars.sayMine("ann");
  await wait(20);
  assert.equal(ann.heard.filter((t) => t === "car:mine").length, 1);
  bob.look = { code: CODE.replace("h", "g"), wrap: null };
  bob.cars.sayMine("ann");
  await wait(20);
  assert.equal(ann.heard.filter((t) => t === "car:mine").length, 2);
  ann.cars.forget("bob");
  ann.cars.match("m3", [{ name: "Ann" }, { id: "bob", name: "Bob" }]);
  assert.equal(last(ann).list[0].code, undefined);
});

test("what does not fit is dropped: strangers, made-up hashes, pictures nobody asked for", async () => {
  const { ann, bob } = world(["ann", "bob"]);
  // not in a party with each other: nothing is heard
  bob.look = look(H("x"));
  bob.cars.sayMine("ann");
  await wait(20);
  ann.cars.match("m", [{ name: "Ann" }, { id: "bob", name: "Bob" }]);
  assert.ok(!last(ann).list[0].code);
  assert.equal(CARS.cleanLook({ code: "<script>", wrap: null }), null);
  assert.equal(CARS.cleanLook({ code: CODE, wrap: { blue: { hash: "../../x", body: 23 } } }).wrap, null);
  assert.equal(CARS.cleanLook(null), null);
  // "no decal" goes along, anything but true or false does not
  assert.deepEqual(CARS.cleanLook({ code: CODE, wrap: null, bare: { blue: true } }), { code: CODE, wrap: null, bare: { blue: true, orange: false } });
  for (const bare of [null, "blue", { blue: 1 }, { green: true }, {}]) assert.deepEqual(CARS.cleanLook({ code: CODE, wrap: null, bare }), { code: CODE, wrap: null });
  party(ann, bob);
  const secret = H("secret");
  ann.cars.got("bob", "car:want", { hash: "../" + secret }, { hostId: null, isMember: true });
  const before = ann.pics.size;
  const { Parcels } = require("../core/plugins/together/parcel");
  const p = new Parcels({ fast: (t, b) => (ann.cars.got("bob", "car:p", { t, b }, { hostId: null, isMember: true }), true), sure: async () => true, onParcel() {} });
  p.send("decal", Buffer.from("nobody asked"), { hash: secret });
  await wait(300);
  clearInterval(p.timer);
  assert.equal(ann.pics.size, before);
});
