"use strict";

/** The shelf (core/plugins/free-decals/shelf.js): new decals without an update. What is not signed by us never gets in, what somebody took stays. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const http = require("http");
const Shelf = require("../core/plugins/free-decals/shelf");
const packages = require("../core/plugins/car-presets/gift-package");
const net = require("../core/plugins/car-presets/gift-net");
const wraps = require("../core/plugins/car-presets/wraps");
const png = require("../core/plugins/car-presets/png");
const { asWrap } = require("../core/plugins/car-presets/gifts");
const { tool } = require("../scripts/decal-codes");
const { tempDir } = require("./fixtures/temp");

const quiet = { info() {}, warn() {} };
const plain = (side, c) => {
  const px = new Uint8Array(side * side * 4);
  for (let i = 0; i < px.length; i++) px[i] = c[i % 4];
  return png.encode(side, side, px);
};

/** the owner's side: keys, two still decals, and a web server over the folder that `shelf build` writes */
async function owner(t) {
  const home = tempDir("bh-shelf-home-"), out = path.join(tempDir("bh-shelf-out-"), "shelf"), app = path.join(home, "gifts.json");
  fs.writeFileSync(app, JSON.stringify({ server: "", shelf: "", keys: [] }));
  const said = [];
  const does = tool({ home, app, say: (x) => said.push(x) });
  does.setup();
  for (const [name, c] of [["Green", [10, 200, 10, 255]], ["Red", [200, 10, 10, 255]]]) {
    const f = path.join(home, name + ".png");
    fs.writeFileSync(f, plain(wraps.SIDE, c));
    does.pack(f, null, null, { name, body: "23" });
  }
  const gets = [];
  const web = http.createServer((q, r) => {
    gets.push(q.url);
    const f = path.join(out, path.basename(q.url));
    if (!fs.existsSync(f)) return (r.statusCode = 404), r.end();
    r.end(fs.readFileSync(f));
  });
  await new Promise((done) => web.listen(0, "127.0.0.1", done));
  t.after(() => (web.closeAllConnections(), web.close()));
  const keys = JSON.parse(fs.readFileSync(app, "utf8")).keys;
  const url = `http://127.0.0.1:${web.address().port}`;
  const dir = tempDir("bh-shelf-pc-");
  let clock = 0;
  const player = (o = {}) => Shelf.create({ dir: () => path.join(dir, "shelf"), url, keys, fetchFile: net.fetchFile, open: (f, k) => packages.open(f, k, keys), asWrap, log: quiet, now: () => clock, ...o });
  return { does, said, out, gets, keys, url, dir, player, web, later: (ms) => (clock += ms), home };
}

test("the shelf: a list, a decal taken once, there without internet, and kept when it comes off", async (t) => {
  const w = await owner(t);
  w.does.shelf("add", "Green", "jalon");
  assert.throws(() => w.does.shelf("add", "Green"), /already/);
  w.does.shelf("build", w.out);
  const p = w.player();
  assert.deepEqual(await p.list(), [], "nothing is asked before the page is opened");
  assert.equal(w.gets.length, 0);
  assert.deepEqual(await p.refresh(), { ok: true });
  const [x] = await p.list();
  assert.deepEqual([x.name, x.by, x.have, fs.existsSync(x.thumb)], ["Green", "jalon", false, true]);
  assert.ok(!w.gets.some((u) => u.endsWith(".bhg")), "the decal itself only when it is taken");
  assert.deepEqual(await Promise.all([p.get(x.id), p.get(x.id)]), [{ ok: true, id: x.id }, { ok: true, id: x.id }]);
  assert.equal(w.gets.filter((u) => u.endsWith(".bhg")).length, 1, "two presses fetch it once");
  // off the shelf, a restart, no internet: still in the garage
  w.does.shelf("off", "Green");
  w.does.shelf("add", "Red");
  w.does.shelf("build", w.out);
  const again = w.player();
  await again.refresh(true);
  assert.deepEqual((await again.list()).map((d) => [d.name, d.have]), [["Red", false]]);
  const off = w.player({ fetchFile: async () => { throw new Error("no net"); } });
  assert.deepEqual(await off.refresh(true), { ok: false, why: "net" });
  assert.deepEqual((await off.list()).map((d) => d.name), ["Red"], "the last list is still there");
  const lib = wraps.create({ dir: path.join(w.dir, "decals"), log: quiet, gifts: () => off.taken() });
  assert.deepEqual(lib.list().map((d) => [d.name, d.body, d.from]), [["Green", 23, "design"]]);
  assert.ok(lib.unpacked(lib.list()[0].hash));
  assert.equal((await off.get((await off.list())[0].id)).why, "net");
});

test("the shelf: a foreign or changed list, a changed package and an older list are refused", async (t) => {
  const w = await owner(t);
  w.does.shelf("add", "Green");
  w.does.shelf("build", w.out);
  const old = ["shelf.json", "shelf.sig"].map((f) => fs.readFileSync(path.join(w.out, f)));
  w.does.shelf("add", "Red");
  w.does.shelf("build", w.out);
  const p = w.player();
  await p.refresh();
  assert.equal((await p.list()).length, 2);
  const put = (f, d) => fs.writeFileSync(path.join(w.out, f), d);
  const now = ["shelf.json", "shelf.sig"].map((f) => fs.readFileSync(path.join(w.out, f)));
  put("shelf.json", old[0]), put("shelf.sig", old[1]);
  assert.equal((await p.refresh(true)).why, "bad", "an older one");
  put("shelf.json", Buffer.from(now[0].toString().replace("Red", "Rad"))), put("shelf.sig", now[1]);
  assert.equal((await p.refresh(true)).why, "bad", "one letter changed");
  const other = crypto.generateKeyPairSync("ed25519").privateKey;
  put("shelf.json", now[0]), put("shelf.sig", Shelf.sign(now[0], other));
  assert.equal((await p.refresh(true)).why, "bad", "somebody else's signature");
  assert.equal((await p.list()).length, 2, "the good list stays");
  put("shelf.sig", now[1]);
  const [x] = (await p.list()).filter((d) => d.name === "Red");
  const f = path.join(w.out, fs.readdirSync(w.out).find((n) => n.startsWith(x.id) && n.endsWith(".bhg")));
  const b = fs.readFileSync(f);
  b[b.length - 5] ^= 1;
  fs.writeFileSync(f, b);
  assert.equal((await p.get(x.id)).why, "bad");
  assert.deepEqual(p.taken(), []);
  assert.equal((await p.get("ffffffffffffffff")).why, "gone");
});

test("the shelf: no address, no page; asked again only after a while; the owner's packages and codes stay as they were", async (t) => {
  const w = await owner(t);
  const none = w.player({ url: "" });
  assert.deepEqual([none.on(), (await none.refresh()).why], [false, "off"]);
  assert.equal(w.player({ url: "http://example.com" }).on(), false, "only https");
  w.does.shelf("add", "Green");
  const before = fs.readFileSync(path.join(w.home, "decals.json"), "utf8");
  w.does.shelf("build", w.out);
  assert.equal(fs.readFileSync(path.join(w.home, "decals.json"), "utf8"), before);
  const p = w.player();
  await p.refresh();
  const n = w.gets.length;
  await p.refresh();
  assert.equal(w.gets.length, n);
  w.later(31 * 60000);
  await p.refresh();
  assert.equal(w.gets.length, n + 2);
});
