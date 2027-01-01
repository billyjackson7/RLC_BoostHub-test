"use strict";

/**
 * Co-op (core/plugins/coop): the crypto (BIP-340 test vectors), the code, the WebSocket client, the relay pool and a
 * pairing's channel, against a fake relay on 127.0.0.1. Nothing here reaches a real relay or the internet.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const crypto = require("crypto");

const C = require("../core/plugins/coop/crypto");
const CODE = require("../core/plugins/coop/code");
const WS = require("../core/plugins/coop/ws");
const R = require("../core/plugins/coop/relays");
const { Channel } = require("../core/plugins/coop/channel");
const { fakeRelay } = require("./fixtures/coop-relay");
const { tempDir } = require("./fixtures/temp");

const hexb = (s) => Buffer.from(s, "hex");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await wait(15);
  }
  return fn();
}

// ------------------------------------------------------------------ crypto

test("BIP-340: the official test vectors (signing and verifying)", () => {
  const V = [
    ["0000000000000000000000000000000000000000000000000000000000000003", "F9308A019258C31049344F85F89D5229B531C845836F99B08601F113BCE036F9", "0000000000000000000000000000000000000000000000000000000000000000", "0000000000000000000000000000000000000000000000000000000000000000", "E907831F80848D1069A5371B402410364BDF1C5F8307B0084C55F1CE2DCA821525F66A4A85EA8B71E482A74F382D2CE5EBEEE8FDB2172F477DF4900D310536C0"],
    ["B7E151628AED2A6ABF7158809CF4F3C762E7160F38B4DA56A784D9045190CFEF", "DFF1D77F2A671C5F36183726DB2341BE58FEAE1DA2DECED843240F7B502BA659", "0000000000000000000000000000000000000000000000000000000000000001", "243F6A8885A308D313198A2E03707344A4093822299F31D0082EFA98EC4E6C89", "6896BD60EEAE296DB48A229FF71DFE071BDE413E6D43F917DC8DCF8C78DE33418906D11AC976ABCCB20B091292BFF4EA897EFCB639EA871CFA95F6DE339E4B0A"],
  ];
  for (const [sk, pk, aux, msg, sig] of V) {
    assert.equal(C.hex(C.publicKey(hexb(sk))).toUpperCase(), pk);
    assert.equal(C.hex(C.sign(hexb(msg), hexb(sk), hexb(aux))).toUpperCase(), sig);
    assert.equal(C.verify(hexb(msg), hexb(pk), hexb(sig)), true);
  }
  // a changed message, key or signature fails
  const [sk, pk, aux, msg, sig] = V[1];
  const bad = Buffer.from(hexb(sig));
  bad[40] ^= 1;
  assert.equal(C.verify(hexb(msg), hexb(pk), bad), false);
  assert.equal(C.verify(Buffer.alloc(32, 1), hexb(pk), hexb(sig)), false);
  assert.equal(C.verify(hexb(msg), hexb(V[0][1]), hexb(sig)), false);
  // fresh keys sign and verify
  const s = C.newSecret();
  const m = crypto.randomBytes(32);
  assert.equal(C.verify(m, C.publicKey(s), C.sign(m, s)), true);
  void sk;
  void aux;
});

test("sealing: AES-256-GCM, a changed byte, another key or other bound data are refused", () => {
  const k = C.deriveKey(Buffer.alloc(16, 7), "relay");
  const box = C.seal(k, "hallo", "topic:1");
  assert.equal(C.open(k, box, "topic:1").toString(), "hallo");
  assert.equal(C.open(k, box, "topic:2"), null);
  assert.equal(C.open(C.deriveKey(Buffer.alloc(16, 8), "relay"), box, "topic:1"), null);
  const b = Buffer.from(box);
  b[b.length - 1] ^= 1;
  assert.equal(C.open(k, b, "topic:1"), null);
  assert.notDeepEqual(C.deriveKey(Buffer.alloc(16, 7), "relay"), C.deriveKey(Buffer.alloc(16, 7), "link"), "one key per purpose");
});

// ------------------------------------------------------------------ code

test("the code: short, round trip, forgiving typing, typos caught", () => {
  const { code, secret } = CODE.create();
  assert.match(code, /^BH-([A-Z2-7]{4}-){7}[A-Z2-7]$/);
  assert.deepEqual(CODE.decode(code).secret, secret);
  assert.deepEqual(CODE.decode(code.toLowerCase().replace(/-/g, " ")).secret, secret, "case and spaces");
  assert.deepEqual(CODE.decode(code.slice(3)).secret, secret, "without the BH- prefix");
  const look = code.slice(3).replace(/O/g, "0").replace(/I/g, "1").replace(/B/g, "8");
  assert.deepEqual(CODE.decode(look).secret, secret, "0/O, 1/I, 8/B");
  // one wrong letter: the check is one byte, so about one in 256 slips through. Counted over many codes, not on one
  let caught = 0;
  for (let i = 0; i < 2000; i++) {
    const chars = CODE.create().code.split("");
    const at = code.lastIndexOf("-") - 2;
    chars[at] = chars[at] === "A" ? "C" : "A";
    if (CODE.decode(chars.join("")).error) caught++;
  }
  assert.ok(caught > 1960, `${caught} of 2000 caught`);
  assert.equal(CODE.decode("").error, "empty");
  assert.equal(CODE.decode("BH-ABCD").error, "length");
  const d = CODE.derive(secret);
  assert.equal(d.topic.length, 32);
  assert.notEqual(d.topic, CODE.derive(crypto.randomBytes(16)).topic);
});

// ------------------------------------------------------------------ a fake relay

/** NIP-01 on 127.0.0.1: REQ (with kinds, #d, since, authors), EVENT (checked, replaceable kept, ephemeral passed on), CLOSE */
test("WebSocket: the handshake constant gives RFC 6455's own example answer", () => {
  const accept = crypto.createHash("sha1").update("dGhlIHNhbXBsZSBub25jZQ==" + WS.GUID).digest("base64");
  assert.equal(accept, "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
});

test("WebSocket client: open, a long text both ways, close", async () => {
  const relay = await fakeRelay();
  const s = WS.connect(relay.url);
  await new Promise((r) => s.on("open", r));
  const sid = "x1";
  const got = [];
  s.on("message", (t) => got.push(JSON.parse(t)));
  s.send(JSON.stringify(["REQ", sid, { kinds: [1] }]));
  const key = C.newSecret();
  const e = R.event(key, 1, [], "x".repeat(70000));
  s.send(JSON.stringify(["EVENT", e]));
  await until(() => got.some((m) => m[0] === "EVENT"));
  const back = got.find((m) => m[0] === "EVENT");
  assert.equal(back[2].content.length, 70000, "a 64-bit length frame");
  assert.ok(got.some((m) => m[0] === "OK" && m[2] === true), "the relay accepted our signature");
  const closed = new Promise((r) => s.on("close", r));
  s.close();
  await closed;
  await relay.close();
});

test("relay pool: events to every relay, each delivered once, a relay that drops comes back", async () => {
  const a = await fakeRelay();
  const b = await fakeRelay();
  const p1 = new R.Pool({ relays: [a.url, b.url], retryMs: 50 }).start();
  const p2 = new R.Pool({ relays: [a.url, b.url], retryMs: 50 }).start();
  await until(() => p1.connected === 2 && p2.connected === 2);
  const got = [];
  p2.on("event", (e) => got.push(e));
  p2.subscribe([{ kinds: [20078], "#d": ["t1"] }]);
  await wait(50);
  const e = R.event(C.newSecret(), 20078, [["d", "t1"]], "hi");
  assert.equal(p1.publish(e), 2);
  await until(() => got.length);
  await wait(100);
  assert.equal(got.length, 1, "two relays, one event");
  // relay a drops everyone: the pools dial again and the subscription comes back
  a.dropAll();
  await until(() => p1.connected === 1 && p2.connected === 1);
  await until(() => p1.connected === 2 && p2.connected === 2, 4000);
  b.dropAll();
  await until(() => p2.connected === 1 && p1.connected === 1);
  p1.publish(R.event(C.newSecret(), 20078, [["d", "t1"]], "again"));
  await until(() => got.length === 2);
  assert.equal(got[1].content, "again", "through the relay that came back");
  // a forged event is never handed on
  const f = R.event(C.newSecret(), 20078, [["d", "t1"]], "forged");
  f.content = "changed";
  p2.onMessage(a.url, JSON.stringify(["EVENT", [...p2.subs.keys()][0], f]));
  assert.equal(got.length, 2);
  p1.stop();
  p2.stop();
  await a.close();
  await b.close();
});

// a timeout: a promise that never settles fails the test instead of hanging the whole run
test("channel: one code binds host and friend, states and messages sealed, offline detected, a stranger ignored", { timeout: 20000 }, async () => {
  const relay = await fakeRelay();
  const { secret } = CODE.create();
  let clock = 1_800_000_000_000;
  const now = () => clock;
  const mk = (role, peer) => {
    const pool = new R.Pool({ relays: [relay.url], retryMs: 50 }).start();
    return { pool, ch: new Channel({ pool, secret, key: C.newSecret(), role, peer, now, resendMs: 100 }).start() };
  };

  // the friend enters the code while the host is offline (not started yet): its state waits on the relay
  const friend = mk("friend");
  await until(() => friend.pool.connected);
  await wait(50);
  friend.ch.setState({ online: true, name: "quindub" });
  await wait(100);
  assert.equal(relay.stored.size, 1, "the friend's state is kept by the relay");
  // the host comes online later: it gets the kept state (listening from the start, before its pool connects; the
  // test used to start the host first and listen only after the friend's state had already arrived, and hung)
  const host = mk("host");
  const hostSaw = new Promise((r) => host.ch.once("state", r));
  await until(() => host.pool.connected);
  host.ch.setState({ online: true, name: "ikwy", career: "Team Vitality" });
  const fs = await hostSaw;
  assert.equal(fs.name, "quindub");
  await until(() => friend.ch.theirs);
  assert.equal(friend.ch.theirs.name, "ikwy");
  assert.equal(host.ch.peer, friend.ch.me, "the host bound the friend's key");
  assert.equal(friend.ch.peer, host.ch.me, "and the friend the host's");
  assert.equal(friend.ch.online, true);

  // a message, acked
  const got = new Promise((r) => friend.ch.once("message", (type, body) => r({ type, body })));
  const delivered = await host.ch.send("party.invite", { mode: 2 });
  assert.equal(delivered, true);
  assert.deepEqual(await got, { type: "party.invite", body: { mode: 2 } });

  // the relay saw only ciphertext
  for (const e of relay.stored.values()) {
    assert.doesNotMatch(e.content, /quindub|ikwy|Vitality/);
    assert.equal(e.kind, 30078);
  }

  // a stranger with another code: its events cannot be opened and are dropped
  const other = new Channel({ pool: host.pool, secret: CODE.create().secret, key: C.newSecret(), role: "friend", now }).start();
  other.d.topic = host.ch.d.topic; // even on the same topic
  let strange = 0;
  // (only what the stranger says: on a busy PC a late state of the friend can still come in now)
  host.ch.on("state", (st) => st && st.name === "stranger" && strange++);
  other.setState({ online: true, name: "stranger" });
  await wait(150);
  assert.equal(strange, 0);
  other.stop(false);

  // offline: no heartbeat for longer than OFFLINE_MS
  const off = new Promise((r) => friend.ch.on("online", (on) => !on && r()));
  host.ch.stop(false);
  clock += 5 * 60 * 1000;
  friend.ch.checkOnline();
  await off;
  assert.equal(friend.ch.online, false);
  // the relays are away, but the other PC still answers on the direct link: here (nobody drops out of a series for that)
  friend.ch.direct = () => true;
  assert.equal(friend.ch.online, true);
  friend.ch.theirs = { ...friend.ch.theirs, online: false };
  assert.equal(friend.ch.online, false, "who said goodbye is gone");

  friend.ch.stop(false);
  host.pool.stop();
  friend.pool.stop();
  await relay.close();
});

// ------------------------------------------------------------------ the direct link

const dgram = require("dgram");
/** the tests that use IPv6 addresses need it on this machine (some containers have none); the link itself then takes IPv4 */
const NO_IPV6 = Object.values(require("os").networkInterfaces())
  .flat()
  .some((a) => a && (a.family === "IPv6" || a.family === 6))
  ? false
  : "this machine has no IPv6";
const NET = require("../core/plugins/coop/net");
const { Link } = require("../core/plugins/coop/link");

test("STUN: the mapped address out of a binding response (XOR and plain)", () => {
  const { tx } = NET.stunRequest();
  const b = Buffer.alloc(32);
  b.writeUInt16BE(0x0101, 0);
  b.writeUInt16BE(12, 2);
  b.writeUInt32BE(0x2112a442, 4);
  tx.copy(b, 8);
  b.writeUInt16BE(0x0020, 20);
  b.writeUInt16BE(8, 22);
  b[25] = 0x01;
  b.writeUInt16BE(7790 ^ 0x2112, 26);
  const ip = [84, 12, 3, 4];
  const c = [0x21, 0x12, 0xa4, 0x42];
  for (let k = 0; k < 4; k++) b[28 + k] = ip[k] ^ c[k];
  assert.equal(NET.parseStun(b, tx), "84.12.3.4:7790");
  assert.equal(NET.parseStun(b, Buffer.alloc(12)), null, "another transaction");
  assert.deepEqual(NET.parseAddr("[2001:db8::1]:7790"), { ip: "2001:db8::1", port: 7790, v6: true });
  assert.equal(NET.fmtAddr("::ffff:10.0.0.2", 7790), "10.0.0.2:7790");
});

test("UPnP: the WAN connection's control URL out of a router's description", async () => {
  const xml = `<root><device><serviceList><service><serviceType>urn:schemas-upnp-org:service:Layer3Forwarding:1</serviceType><controlURL>/l3f</controlURL></service></serviceList>
  <deviceList><device><serviceList><service><serviceType>urn:schemas-upnp-org:service:WANIPConnection:1</serviceType><controlURL>/upnp/control/WANIPConn1</controlURL></service></serviceList></device></deviceList></device></root>`;
  const srv = http.createServer((req, res) => res.end(xml));
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const loc = `http://127.0.0.1:${srv.address().port}/desc.xml`;
  const ctl = await NET.igdControl(loc);
  assert.deepEqual(ctl, { url: `http://127.0.0.1:${srv.address().port}/upnp/control/WANIPConn1`, type: "urn:schemas-upnp-org:service:WANIPConnection:1" });
  await new Promise((r) => srv.close(r));
});

function freePort() {
  return new Promise((r) => {
    const s = dgram.createSocket("udp4");
    s.bind(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
}

test("link: a PC without IPv6 gets a link over IPv4, and reaches one that has both", async () => {
  const real = dgram.createSocket;
  // what Node says there: the socket for both families cannot be bound
  dgram.createSocket = /** @type {any} */ ((/** @type {any} */ o, /** @type {any[]} */ ...r) => {
    const s = real.call(dgram, (o && o.type) === "udp6" ? "udp4" : o, ...r);
    if (o && o.type === "udp6") s.bind = () => (setImmediate(() => s.emit("error", Object.assign(new Error("bind EAFNOSUPPORT ::"), { code: "EAFNOSUPPORT" }))), s);
    return s;
  });
  const a = new Link({ port: 0 });
  const b = new Link({ port: 0 });
  try {
    const ap = await a.start();
    dgram.createSocket = real;
    const bp = await b.start();
    assert.equal(a.v4, true);
    const key = Buffer.alloc(32, 7), id = "a1b2c3d4e5f6";
    const up = Promise.all([new Promise((r) => a.once("up", r)), new Promise((r) => b.once("up", r))]);
    // an address it cannot reach does not get in the way
    a.connect(id, key, "host", ["[2001:db8::1]:7790", `127.0.0.1:${bp}`]);
    b.connect(id, key, "friend", [`127.0.0.1:${ap}`]);
    await up;
    assert.ok(a.linked(id) && b.linked(id));
  } finally {
    dgram.createSocket = real;
    a.stop();
    b.stop();
  }
});

test("link: a friend with the same address at home as we have: the hub does not link to itself", async () => {
  const id = "0a0b0c0d0e0f";
  const key = C.deriveKey(crypto.randomBytes(16), "link");
  const said = [];
  const host = new Link({ port: await freePort() });
  const friend = new Link({ port: await freePort() });
  host.on("up", () => said.push("up"));
  try {
    await host.start();
    await friend.start();
    const [hp, fp] = [host.port, friend.port];
    host.connect(id, key, "host", [`127.0.0.1:${hp}`]); // "the friend's" address is our own
    await new Promise((r) => setTimeout(r, 1200));
    assert.equal(host.linked(id), false);
    assert.deepEqual(said, []);
    // and the friend is still found once a path to them is known
    host.connect(id, key, "host", [`127.0.0.1:${hp}`, `127.0.0.1:${fp}`]);
    friend.connect(id, key, "friend", [`127.0.0.1:${hp}`]);
    await until(() => host.linked(id) && friend.linked(id));
    assert.equal(host.peers.get(id).addr.port, fp);
  } finally {
    host.stop();
    friend.stop();
  }
});

test("link: hole punching on 127.0.0.1, then the game tunnel both ways (a fake LAN server echoes)", async () => {
  // the host's "Rocket League": a LAN server that answers every packet
  const server = dgram.createSocket("udp4");
  await new Promise((r) => server.bind(0, "127.0.0.1", r));
  server.on("message", (m, r) => server.send(Buffer.concat([Buffer.from("echo:"), m]), r.port, r.address));
  const joinPort = await freePort();

  const id = crypto.randomBytes(6).toString("hex");
  const key = C.deriveKey(crypto.randomBytes(16), "link");
  const host = new Link({ port: 0, gamePort: server.address().port });
  const friend = new Link({ port: 0, gamePort: joinPort });
  const hp = await host.start();
  const fp = await friend.start();
  const ups = [];
  host.on("up", (i) => ups.push("host:" + i));
  friend.on("up", (i) => ups.push("friend:" + i));
  host.connect(id, key, "host", [`127.0.0.1:${fp}`, "192.0.2.1:9"]);
  friend.connect(id, key, "friend", [`127.0.0.1:${hp}`]);
  await until(() => host.linked(id) && friend.linked(id));
  assert.ok(ups.includes("host:" + id) && ups.includes("friend:" + id));

  // the friend's "Rocket League" joins 127.0.0.1:<joinPort>
  assert.equal(await friend.openJoin(id), true);
  const client = dgram.createSocket("udp4");
  await new Promise((r) => client.bind(0, "127.0.0.1", r));
  const back = [];
  client.on("message", (m) => back.push(m.toString()));
  for (let i = 0; i < 5; i++) client.send(Buffer.from("pkt" + i), joinPort, "127.0.0.1");
  await until(() => back.length === 5);
  assert.deepEqual(back.sort(), ["echo:pkt0", "echo:pkt1", "echo:pkt2", "echo:pkt3", "echo:pkt4"]);

  // a side with another key never links; game data from a stranger never reaches the game
  const stranger = new Link({ port: 0, gamePort: await freePort() });
  await stranger.start();
  stranger.connect(id, C.deriveKey(crypto.randomBytes(16), "link"), "friend", [`127.0.0.1:${hp}`]);
  await wait(400);
  assert.equal(stranger.linked(id), false);
  let leaked = 0;
  server.on("message", (m) => m.toString().startsWith("evil") && leaked++);
  const raw = Buffer.concat([Buffer.from("BH"), Buffer.from([3]), Buffer.from(id, "hex"), Buffer.from("evil")]);
  const evil = dgram.createSocket("udp4");
  await new Promise((r) => evil.bind(0, "127.0.0.1", r));
  evil.send(raw, hp, "127.0.0.1");
  await wait(200);
  assert.equal(leaked, 0);

  for (const s of [client, evil, server]) s.close();
  stranger.stop();
  host.stop();
  friend.stop();
});

// ------------------------------------------------------------------ two hubs, end to end

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { GameAdapter } = require("../core/game/adapter");
const { validateManifest } = require("../core/kernel/manifest");

function fakeGame(state) {
  const sandbox = vm.createContext({});
  vm.runInContext(
    `var state = null;
     function isPlayerCareer(s) { return s.mode === "player"; }
     function saveState() { return true; }
     function usedNamesSet(s) { return new Set(s.players.map(function (p) { return p.name; })); }
     function makePlayer(rand, used, o) { return { id: o.id, name: "Made Up", teamId: o.teamId, rating: o.rating, age: o.age, nation: o.nation, wage: 9000, season: {}, career: {} }; }
     function advance(s, rand, how) { s.advanced = (s.advanced || 0) + 1; return { stopped: "day" }; }
     function xpBar(s) { var p = s.players.find(function (x) { return x.id === s.userPlayerId; }); return { rating: p.rating, of: 100, max: 90 }; }`,
    sandbox
  );
  const run = (code, v) => {
    sandbox.__v = v;
    return vm.runInContext(code, sandbox);
  };
  run("state = JSON.parse(__v)", JSON.stringify(state));
  return { run, state: () => sandbox.state };
}
function career(name, rating) {
  return { mode: "player", currentDate: "2026-02-25", userTeamId: 10, userPlayerId: 1, leagueName: "RLCS", teams: [{ id: 10, name: name + " Team" }], players: [{ id: 1, name, teamId: 10, rating, age: 22 }], inbox: [], news: [] };
}
function hub(game, relayUrl, again) {
  // again: the base folder of a hub that ran before (its data kept: a restart)
  const base = again || tempDir("rlc-coop-");
  const builtin = path.join(base, "builtin", "coop");
  fs.mkdirSync(builtin, { recursive: true });
  const dir = path.join(__dirname, "..", "core", "plugins", "coop");
  fs.cpSync(dir, builtin, { recursive: true });
  // the training plugin's pure rules, which the co-op plugin reads for a friend's training (no plugin of its own here)
  fs.mkdirSync(path.join(base, "builtin", "training"), { recursive: true });
  fs.copyFileSync(path.join(__dirname, "..", "core", "plugins", "training", "model.js"), path.join(base, "builtin", "training", "model.js"));
  const logger = new Logger({ console: false });
  const kernel = new Kernel({ coreVersion: "0.2.0-beta.99", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger, pluginDirs: [{ path: path.join(base, "builtin"), source: "builtin" }] });
  new GameAdapter({ kernel, scopes: { main: game.run, league: game.run }, engine: {}, logger: logger.child("game") }).attach();
  kernel.start();
  const p = kernel.plugins.get("coop");
  assert.equal(p.status, "active", p.problems.join("; "));
  kernel.settings.set("coop", "relays", relayUrl);
  kernel.settings.set("coop", "stun", false);
  kernel.settings.set("coop", "upnp", false);
  kernel.settings.set("coop", "localhost", true);
  kernel.settings.set("coop", "port", 0);
  kernel.events.emit("game:career-loaded", { state: game.state(), type: "player" });
  kernel.__base = base;
  return kernel;
}
const inv = (k, name, q) => k.invoke("coop", name, q).then((r) => JSON.parse(JSON.stringify(r)));

test("co-op manifest: valid, German with ss", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "core", "plugins", "coop", "plugin.json"), "utf8"));
  const { errors } = validateManifest(raw);
  assert.deepEqual(errors, []);
  for (const f of ["plugin.json", "ui.js", "main.js"]) assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "..", "core", "plugins", "coop", f), "utf8"), /ß/, f);
});

test("co-op end to end: invite, the friend enters the code, both online, the friend joins the host's team, the link comes up, the host ends it", async () => {
  const relay = await fakeRelay();
  const hostGame = fakeGame(career("ikwy", 74));
  const friendGame = fakeGame(career("quindub", 71));
  const host = hub(hostGame, relay.url);
  const friend = hub(friendGame, relay.url);
  try {
    const bad = await inv(friend, "redeem", { code: "BH-AAAA" });
    assert.equal(bad.ok, false);
    const r = await inv(host, "invite");
    assert.equal(r.ok, true);
    assert.match(r.code, /^BH-/);
    let hv = await inv(host, "view");
    assert.equal(hv.hosting.length, 1);
    assert.equal(hv.hosting[0].code, r.code, "shown again until the friend used it");
    assert.equal((await inv(host, "redeem", { code: r.code })).error, "own");

    const j = await inv(friend, "redeem", { code: r.code.toLowerCase() });
    assert.equal(j.ok, true);
    // both see each other
    let fv;
    const end = Date.now() + 8000;
    while (Date.now() < end) {
      hv = await inv(host, "view");
      fv = await inv(friend, "view");
      if (hv.hosting[0].online && fv.joined[0].online && fv.joined[0].host && fv.joined[0].host.you && hv.hosting[0].linked && fv.joined[0].linked) break;
      await wait(50);
    }
    assert.equal(hv.hosting[0].friend.name, "quindub");
    assert.equal(hv.hosting[0].code, null, "the code is used: not shown any more");
    assert.equal(hv.hosting[0].online, true);
    assert.equal(fv.joined[0].online, true);
    assert.equal(fv.joined[0].host.name, "ikwy");
    assert.equal(fv.joined[0].host.career, "ikwy Team");
    assert.equal(fv.joined[0].host.careerOpen, true);
    assert.equal(fv.joined[0].host.you.name, "quindub", "the friend plays as their own name");
    assert.equal(hv.hosting[0].linked, true, "the direct link is up");
    assert.equal(fv.joined[0].linked, true);
    // the friend is a real player of the host's career, on the host's team, with their own name and rating
    const mate = hostGame.state().players.find((p) => p.rlcCoop);
    assert.equal(mate.wage, 100, "a newcomer earns what others of their strength earn, not the star's wage the game makes them with");
    assert.ok(mate);
    assert.equal(mate.name, "quindub");
    assert.equal(mate.teamId, 10);
    assert.equal(mate.rating, 71);
    assert.equal(friendGame.state().players.length, 1, "the friend's own career is not touched");

    // ranked together: the host invites, the friend's hub shows it, the friend joins; their game state comes back
    const svc = host.services.get("coop");
    assert.ok(Number(svc.version) >= 2);
    const partyNews = [];
    host.events.on("coop:party", (ev) => partyNews.push(ev));
    assert.equal(svc.friends().length, 1);
    assert.equal(svc.friends()[0].playerId, mate.id);
    assert.equal(svc.invite(999, 2).ok, false, "only a co-op friend");
    const sent = svc.invite(mate.id, 2);
    assert.equal(sent.ok, true);
    assert.equal(sent.name, "quindub");
    let e3 = Date.now() + 8000;
    while (Date.now() < e3 && !(await inv(friend, "view")).invites.length) await wait(50);
    fv = await inv(friend, "view");
    assert.equal(fv.invites.length, 1);
    assert.equal(fv.invites[0].host, "ikwy");
    assert.equal(fv.invites[0].mode, 2);
    assert.equal((await inv(friend, "answer", { id: fv.invites[0].id, yes: true })).ok, true);
    e3 = Date.now() + 8000;
    while (Date.now() < e3 && !partyNews.some((x) => x.kind === "join")) await wait(50);
    const joinEv = partyNews.find((x) => x.kind === "join");
    assert.ok(joinEv, "the host hears the yes");
    assert.equal(joinEv.playerId, mate.id);
    assert.equal(svc.friendOfPlayer(mate.id).inParty, true);
    // under node --test the friend's hub never opens Rocket League: its game says "failed" (test), and the host sees it
    e3 = Date.now() + 8000;
    while (Date.now() < e3 && svc.friendOfPlayer(mate.id).game !== "failed") await wait(50);
    assert.equal(svc.friendOfPlayer(mate.id).game, "failed");
    fv = await inv(friend, "view");
    assert.equal(fv.party.host, "ikwy");
    assert.equal(fv.invites.length, 0);
    e3 = Date.now() + 8000;
    while (Date.now() < e3 && !((await inv(friend, "view")).party.mates || []).some((m) => m.host)) await wait(50);
    fv = await inv(friend, "view");
    assert.deepEqual(fv.party.mates.map((m) => [m.name, !!m.host, !!m.you]), [["ikwy", true, false], ["quindub", false, true]]);
    // the friend leaves: the host hears it
    assert.equal((await inv(friend, "partyLeave")).ok, true);
    e3 = Date.now() + 8000;
    while (Date.now() < e3 && !partyNews.some((x) => x.kind === "leave")) await wait(50);
    assert.ok(partyNews.some((x) => x.kind === "leave" && x.playerId === mate.id));
    assert.equal(svc.friendOfPlayer(mate.id).inParty, false);

    // the host ends it: the friend's hub forgets the pairing, the player stays as an ordinary one
    assert.equal((await inv(host, "revoke", { id: r.id })).ok, true);
    const e2 = Date.now() + 8000;
    while (Date.now() < e2 && (await inv(friend, "view")).joined.length) await wait(50);
    assert.equal((await inv(friend, "view")).joined.length, 0);
    assert.equal(hostGame.state().players.find((p) => p.id === mate.id).rlcCoop, undefined);
  } finally {
    host.stop();
    friend.stop();
    await wait(400);
    await relay.close();
  }
});

test("co-op: days that pass quickly: the friend ends up with the club, overall and wage of the last one (issue 100)", async () => {
  const relay = await fakeRelay();
  const hostGame = fakeGame(career("ikwy", 74));
  const host = hub(hostGame, relay.url);
  const friend = hub(fakeGame(career("quindub", 71)), relay.url);
  const later = async (fn) => {
    const end = Date.now() + 8000;
    while (Date.now() < end && !(await fn())) await wait(50);
    return fn();
  };
  const path = async () => (await inv(friend, "view")).joined[0].path;
  try {
    const r = await inv(host, "invite");
    await inv(friend, "redeem", { code: r.code });
    assert.ok(await later(path), "their path is there");
    const s = hostGame.state(), mate = s.players.find((p) => p.rlcCoop);
    await wait(1200); // (the one that goes out as they come online)
    // two days in a moment: the first may go at once, the second must not get lost
    for (const [day, rating] of [["2026-02-26", 72], ["2026-02-27", 73]]) {
      s.currentDate = day;
      mate.rating = rating;
      host.events.emit("game:day-advanced", { state: s });
    }
    await later(async () => (await path()).player.rating === 73);
    const p = await path();
    assert.deepEqual([p.date, p.player.rating], ["2026-02-27", 73]);
  } finally {
    host.stop();
    friend.stop();
    await wait(400);
    await relay.close();
  }
});

test("co-op: a friend paired twice is one player in the career; ended and paired again they get it back; an old second one can go", async () => {
  const relay = await fakeRelay();
  const aGame = fakeGame(career("Darkau", 77));
  const bGame = fakeGame(career("Kill-You", 71));
  const a = hub(aGame, relay.url);
  const b = hub(bGame, relay.url);
  const friends = () => [...aGame.state().players].filter((p) => p.name === "Kill-You" && !p.retired);
  const until2 = async (f) => { for (const end = Date.now() + 8000; Date.now() < end; await wait(40)) if (await f()) return true; return false; };
  try {
    // a's code, which b enters: b has a player at once
    const first = await inv(a, "invite");
    assert.equal((await inv(b, "redeem", { code: first.code })).ok, true);
    assert.ok(await until2(() => friends().length === 1));
    const pid = friends()[0].id;
    // and b's code, which a enters: the same person, the same player
    const second = await inv(b, "invite");
    assert.equal((await inv(a, "redeem", { code: second.code })).ok, true);
    assert.ok(await until2(async () => (await inv(a, "view")).joined.some((m) => m.online && m.host && m.host.name === "Kill-You")));
    assert.equal((await inv(a, "view")).mates.length, 1, "once in every list");
    assert.equal((await inv(a, "setupFriends")).list.length, 1);
    const svc = a.services.get("coop");
    assert.deepEqual(svc.friends({ make: true }).map((f) => f.playerId), [pid], "one friend, not two");
    assert.deepEqual(friends().map((p) => p.id), [pid]);
    assert.equal(svc.double(pid), null, "nothing to take away");

    // ended: with all pairings. A player like any other, until they are paired again
    assert.equal((await inv(a, "revoke", { id: first.id })).ok, true);
    assert.deepEqual([(await inv(a, "view")).mates.length, (await inv(a, "view")).joined.length], [0, 0]);
    assert.equal(friends()[0].rlcCoop, undefined);
    const third = await inv(a, "invite");
    assert.ok(await until2(async () => !(await inv(b, "view")).mates.length));
    assert.equal((await inv(b, "redeem", { code: third.code })).ok, true);
    assert.ok(await until2(() => friends()[0].rlcCoop));
    await wait(300);
    assert.deepEqual(friends().map((p) => p.id), [pid], "paired again: the same player");

    // a career from before has two of them: only the one they do not live with may go
    const s = aGame.state();
    s.players.push({ ...JSON.parse(JSON.stringify(friends()[0])), id: 900, rating: 67 });
    assert.equal(svc.double(pid).ok, false, "the one they play with stays");
    assert.equal(svc.double(900).ok, true);
    assert.ok(s.players.find((p) => p.id === 900).rlcCoop, "asked only");
    assert.equal(svc.double(900, true).ok, true);
    assert.equal(s.players.find((p) => p.id === 900).rlcCoop, undefined);
    assert.equal(svc.friends()[0].playerId, pid);
  } finally {
    a.stop();
    b.stop();
    await wait(400);
    await relay.close();
  }
});

test("co-op: other plugins hear of the friend's party only when it changes, not on every relay or link status (beta.52 redrew the Ranked page all the time)", async () => {
  const relay = await fakeRelay();
  const hostGame = fakeGame(career("ikwy", 74));
  const friendGame = fakeGame(career("quindub", 71));
  const host = hub(hostGame, relay.url);
  const friend = hub(friendGame, relay.url);
  const heard = { host: 0, friend: 0 };
  host.events.on("coop:friend-party", () => heard.host++, { owner: "test" });
  friend.events.on("coop:friend-party", () => heard.friend++, { owner: "test" });
  try {
    const r = await inv(host, "invite");
    assert.equal((await inv(friend, "redeem", { code: r.code })).ok, true);
    for (let k = 0; k < 400 && !(await inv(host, "view")).hosting[0].online; k++) await new Promise((res) => setTimeout(res, 20));
    assert.ok((await inv(host, "view")).hosting[0].online, "both online");
    await new Promise((res) => setTimeout(res, 400));
    assert.equal(heard.host, 0, "the host is in nobody's party: nothing to hear, however often the status changes");
    assert.equal(heard.friend, 0, "the friend is in no party yet");
  } finally {
    host.stop();
    friend.stop();
    await relay.close();
  }
});

test("link: each side first picked another of the other's addresses (IPv6 one way, IPv4 the other): they meet on one path and the game data goes through", { skip: NO_IPV6 }, async () => {
  const server = dgram.createSocket("udp4");
  await new Promise((r) => server.bind(0, "127.0.0.1", r));
  server.on("message", (m, r) => server.send(Buffer.concat([Buffer.from("echo:"), m]), r.port, r.address));
  const joinPort = await freePort();
  const id = crypto.randomBytes(6).toString("hex");
  const key = C.deriveKey(crypto.randomBytes(16), "link");
  const host = new Link({ port: 0, gamePort: server.address().port });
  const friend = new Link({ port: 0, gamePort: joinPort });
  const hp = await host.start();
  const fp = await friend.start();
  // the host knows the friend only by IPv4, the friend the host only by IPv6: each hears the other first on a different path
  let client = null;
  try {
  host.connect(id, key, "host", [`127.0.0.1:${fp}`]);
  friend.connect(id, key, "friend", [`[::1]:${hp}`]);
  await until(() => host.linked(id) && friend.linked(id), 4000);
  await wait(2500); // a ping each way: both settle on the path the other uses
  assert.equal(await friend.openJoin(id), true);
  client = dgram.createSocket("udp4");
  await new Promise((r) => client.bind(0, "127.0.0.1", r));
  const back = [];
  client.on("message", (m) => back.push(m.toString()));
  for (let i = 0; i < 3; i++) client.send(Buffer.from("pkt" + i), joinPort, "127.0.0.1");
  await until(() => back.length === 3, 3000);
  assert.deepEqual(back.sort(), ["echo:pkt0", "echo:pkt1", "echo:pkt2"], "the game's packets reach the host's game and come back");
  } finally {
    if (client) client.close();
    server.close();
    host.stop();
    friend.stop();
  }
});

test("link: a friend paired with two hosts: joining the second host's match frees the port the first one's tunnel held", async () => {
  const joinPort = await freePort();
  const friend = new Link({ port: 0, gamePort: joinPort });
  await friend.start();
  try {
    const a = crypto.randomBytes(6).toString("hex");
    const b = crypto.randomBytes(6).toString("hex");
    friend.connect(a, C.deriveKey(crypto.randomBytes(16), "link"), "friend", []);
    friend.connect(b, C.deriveKey(crypto.randomBytes(16), "link"), "friend", []);
    assert.equal(await friend.openJoin(a), true);
    assert.equal(await friend.openJoin(b), true, "the second host's tunnel gets the port");
    assert.equal(friend.peers.get(a).game, null);
    assert.ok(friend.peers.get(b).game);
  } finally {
    friend.stop();
  }
});

test("co-op: a friend hears why the career open at the host's is none they can live in (it said \"not open\" for all of it)", async () => {
  const relay = await fakeRelay();
  const hostGame = fakeGame(career("ikwy", 74));
  const friendGame = fakeGame(career("quindub", 71));
  friendGame.run("state = JSON.parse(__v)", "null"); // no career, and no name for co-op yet
  const host = hub(hostGame, relay.url);
  const friend = hub(friendGame, relay.url);
  const peer = () => friend.services.get("coop").peers()[0] || {};
  const says = async (what, fn) => {
    for (let k = 0; k < 400 && !fn(peer()); k++) await wait(20);
    assert.ok(fn(peer()), `${what}: ${JSON.stringify(peer())}`);
  };
  const open = (change) => {
    const s = JSON.parse(JSON.stringify(hostGame.state()));
    change(s);
    hostGame.run("state = JSON.parse(__v)", JSON.stringify(s));
    host.events.emit("game:career-loaded", { state: hostGame.state(), type: s.mode === "player" ? "player" : "manager" });
  };
  try {
    const code = (await inv(host, "careerCode")).code;
    assert.equal((await inv(friend, "redeem", { code })).ok, true);
    await says("nothing in the way but our name", (p) => p.online && p.open && p.why === "" && !p.you);
    assert.equal(friend.services.get("coop").me().name, "");
    assert.equal((await inv(friend, "setName", { name: "Bob" })).ok, true);
    await says("with a name we have a player", (p) => p.why === "" && p.you);

    const mine = JSON.stringify(hostGame.state());
    // a manager has a player of his own and no mode in the save; 0 is a real player's id in the game
    open((s) => delete s.mode);
    await says("a manager career", (p) => p.open && p.why === "manager");
    assert.equal((await inv(host, "view")).manager, true);
    assert.equal((await inv(host, "careerCode")).ok, true, "the code stays: friends help out in the party");
    open((s) => ((s.mode = "player"), (s.teams[0].rlcFreeAgent = true)));
    await says("Road to Pro", (p) => p.open && p.why === "road");
    open((s) => (delete s.teams[0].rlcFreeAgent, delete s.rlcCore));
    await says("another career than the code's", (p) => p.open && p.why === "other");
    open((s) => (Object.assign(s, JSON.parse(mine))));
    await says("the right one again", (p) => p.open && p.why === "" && p.you);
    assert.equal((await inv(host, "view")).manager, false);
  } finally {
    host.stop();
    friend.stop();
    await relay.close();
  }
});

test("co-op both ways: the one who entered the code invites the one who made it, into their own career; one party at a time; either side ends the pairing", async () => {
  const relay = await fakeRelay();
  const aGame = fakeGame(career("ikwy", 74));
  const bGame = fakeGame(career("quindub", 71));
  const a = hub(aGame, relay.url); // makes the code
  const b = hub(bGame, relay.url); // enters it
  try {
    const r = await inv(a, "invite");
    assert.equal((await inv(b, "redeem", { code: r.code })).ok, true);
    let bv;
    for (let k = 0; k < 400; k++) {
      bv = await inv(b, "view");
      const av = await inv(a, "view");
      if (bv.mates[0] && bv.mates[0].online && bv.mates[0].name === "ikwy" && av.mates[0] && av.mates[0].name === "quindub") break;
      await wait(20);
    }
    assert.equal(bv.mates.length, 1);
    assert.equal(bv.mates[0].mine, false, "b entered the code");
    assert.equal(bv.mates[0].playerId, null, "no player in b's career before an invite");
    assert.equal(bGame.state().players.length, 1);
    const aPlayer = aGame.state().players.find((p) => p.rlcCoop);
    assert.ok(aPlayer, "a's own career has b at once, as before");

    // a has b in a party already; b (who only entered a code) invites a into b's career party
    const aSvc = a.services.get("coop");
    assert.equal(aSvc.invite(aPlayer.id, 2).ok, true);
    let e = Date.now() + 8000;
    while (Date.now() < e && !(await inv(b, "view")).invites.length) await wait(50);
    const bInv = (await inv(b, "view")).invites[0];
    assert.equal((await inv(b, "answer", { id: bInv.id, yes: true })).ok, true);
    e = Date.now() + 8000;
    while (Date.now() < e && !(await inv(a, "view")).mates[0].inParty) await wait(50);
    assert.equal((await inv(a, "view")).mates[0].inParty, true, "b is in a's party");

    const sent = await inv(b, "partyInvite", { id: bv.mates[0].id });
    assert.equal(sent.ok, false, "b cannot invite the host of the party b is in");
    assert.equal(sent.error, "theirParty");
    assert.equal((await inv(b, "partyLeave")).ok, true);
    e = Date.now() + 8000;
    while (Date.now() < e && (await inv(a, "view")).mates[0].inParty) await wait(50);

    const ok = await inv(b, "partyInvite", { id: bv.mates[0].id });
    assert.equal(ok.ok, true, JSON.stringify(ok));
    const made = bGame.state().players.find((p) => p.rlcCoop);
    assert.ok(made, "a has a player in b's career now (the first invite made it)");
    assert.equal(made.name, "ikwy");
    assert.equal(made.teamId, 10);
    assert.equal(made.rating, 74);
    const bSvc = b.services.get("coop");
    assert.equal(bSvc.friends().length, 1);
    assert.equal(bSvc.friends()[0].playerId, made.id);

    e = Date.now() + 8000;
    while (Date.now() < e && !(await inv(a, "view")).invites.length) await wait(50);
    const aInv = (await inv(a, "view")).invites[0];
    assert.ok(aInv, "a gets b's invite");
    assert.equal(aInv.host, "quindub");
    assert.equal(aInv.kind, "career");
    const news = [];
    b.events.on("coop:party", (ev) => news.push(ev));
    assert.equal((await inv(a, "answer", { id: aInv.id, yes: true })).ok, true);
    e = Date.now() + 8000;
    while (Date.now() < e && !news.some((x) => x.kind === "join")) await wait(50);
    assert.ok(news.some((x) => x.kind === "join" && x.playerId === made.id), "b, the host now, hears a's yes");
    const av = await inv(a, "view");
    assert.equal(av.party.host, "quindub", "a is in b's party");
    assert.equal(bSvc.friendOfPlayer(made.id).inParty, true);
    // b's view of a: a's path in b's career goes to a
    e = Date.now() + 8000;
    while (Date.now() < e && !(await inv(a, "view")).mates[0].you) await wait(50);
    assert.equal((await inv(a, "view")).mates[0].you.name, "ikwy", "a sees they play as themselves in b's career");

    // b (who entered the code) ends the pairing: a forgets it too
    assert.equal((await inv(b, "leave", { id: bv.mates[0].id })).ok, true);
    e = Date.now() + 8000;
    while (Date.now() < e && (await inv(a, "view")).mates.length) await wait(50);
    assert.equal((await inv(a, "view")).mates.length, 0);
    assert.equal((await inv(a, "view")).party, null, "out of b's party too");
  } finally {
    a.stop();
    b.stop();
    await wait(400);
    await relay.close();
  }
});

test("co-op: the friend hears the host's own ranked MMR for their leaderboards, and every change of it; the last known stays when the host goes", async () => {
  const relay = await fakeRelay();
  const a = hub(fakeGame(career("Kirby", 92)), relay.url); // makes the code, the host
  const b = hub(fakeGame(career("ale", 90)), relay.url); // the guest, in a career of their own
  const until2 = async (fn) => {
    const end = Date.now() + 8000;
    while (Date.now() < end && !fn()) await wait(30);
    return fn();
  };
  try {
    let mmr = 1932;
    a.services.get("coop").useMyRanks(() => ({ region: "eu", org: "AFK", modes: { 3: { mmr, peak: 1950, games: 40 } } }));
    const r = await inv(a, "invite");
    assert.equal((await inv(b, "redeem", { code: r.code })).ok, true);
    const guest = b.services.get("coop");
    const row = () => guest.friendRanks()[0];
    assert.ok(await until2(row), "the guest knows the host's ranks");
    assert.deepEqual(JSON.parse(JSON.stringify({ ...row(), id: "x" })), { id: "x", name: "Kirby", online: true, region: "eu", org: "AFK", modes: { 3: { mmr: 1932, peak: 1950, games: 40 } } });
    // the guest is a player of the host's career: on that ladder already, not a second time
    assert.ok(a.services.get("coop").friends().length === 1);
    assert.deepEqual([...a.services.get("coop").friendRanks()], []);
    // a match later
    mmr = 1941;
    a.services.get("coop").ranksChanged();
    assert.ok(await until2(() => row() && row().modes[3].mmr === 1941), "the new MMR arrives");
    a.stop();
    await until2(() => !row().online);
    assert.equal(row().online, false);
    assert.equal(row().modes[3].mmr, 1941, "offline: as last known");
  } finally {
    a.stop();
    b.stop();
    await wait(400);
    await relay.close();
  }
});

test("co-op: a friend's ranks are read with fixed fields and bounds only", () => {
  const P = require("../core/plugins/coop/party");
  assert.equal(P.cleanRanks(undefined), null);
  assert.equal(P.cleanRanks("x"), null);
  assert.deepEqual(P.cleanRanks({ region: "eu<script>", org: 5, modes: { 1: { mmr: 99999, games: -4 }, 2: { mmr: "no" }, 3: { mmr: 1500, peak: 1200 }, 9: { mmr: 5 } }, more: 1 }), { region: "eu<s", org: "5", modes: { 1: { mmr: 5000, peak: 5000, games: 0 }, 3: { mmr: 1500, peak: 1500, games: 0 } } });
});

test("link: the side that entered the code hosts the match (game roles per match): the other one's game reaches its server", async () => {
  const server = dgram.createSocket("udp4");
  await new Promise((r) => server.bind(0, "127.0.0.1", r));
  server.on("message", (m, r) => server.send(Buffer.concat([Buffer.from("echo:"), m]), r.port, r.address));
  const joinPort = await freePort();
  const id = crypto.randomBytes(6).toString("hex");
  const key = C.deriveKey(crypto.randomBytes(16), "link");
  // the pairing: "maker" made the code (link role host), "taker" entered it; this match the taker hosts
  const maker = new Link({ port: 0, gamePort: joinPort });
  const taker = new Link({ port: 0, gamePort: server.address().port });
  let client = null;
  try {
    const mp = await maker.start();
    const tp = await taker.start();
    maker.connect(id, key, "host", [`127.0.0.1:${tp}`]);
    taker.connect(id, key, "friend", [`127.0.0.1:${mp}`]);
    await until(() => maker.linked(id) && taker.linked(id));
    assert.equal(taker.openHost(id), true);
    assert.equal(await maker.openJoin(id), true);
    client = dgram.createSocket("udp4");
    await new Promise((r) => client.bind(0, "127.0.0.1", r));
    const back = [];
    client.on("message", (m) => back.push(m.toString()));
    for (let i = 0; i < 3; i++) client.send(Buffer.from("pkt" + i), joinPort, "127.0.0.1");
    await until(() => back.length === 3, 3000);
    assert.deepEqual(back.sort(), ["echo:pkt0", "echo:pkt1", "echo:pkt2"]);
  } finally {
    if (client) client.close();
    server.close();
    maker.stop();
    taker.stop();
  }
});

test("link: the other side's state again and again (every heartbeat, both address families) does not make the friend swap paths", { skip: NO_IPV6 }, async () => {
  const id = crypto.randomBytes(6).toString("hex");
  const key = C.deriveKey(crypto.randomBytes(16), "link");
  const swaps = [];
  const host = new Link({ port: 0, gamePort: await freePort() });
  const friend = new Link({ port: 0, gamePort: await freePort(), log: { info: (m) => /now via/.test(m) && swaps.push(m), warn() {}, debug() {} } });
  try {
    const hp = await host.start();
    const fp = await friend.start();
    friend.connect(id, key, "friend", [`127.0.0.1:${hp}`]);
    host.connect(id, key, "host", [`127.0.0.1:${fp}`, `[::1]:${fp}`]);
    await until(() => host.linked(id) && friend.linked(id), 4000);
    // the friend's state comes in again and again: before, each one was a hello to every address
    for (let i = 0; i < 15; i++) {
      host.connect(id, key, "host", [`127.0.0.1:${fp}`, `[::1]:${fp}`]);
      friend.connect(id, key, "friend", [`127.0.0.1:${hp}`, `[::1]:${hp}`]);
      await wait(200);
    }
    assert.ok(swaps.length <= 1, `at most one move, not a swap every heartbeat (${swaps.length})`);
    assert.ok(host.linked(id) && friend.linked(id));
  } finally {
    host.stop();
    friend.stop();
  }
});

test("link: a party message over the link arrives sealed and fast; a stranger's or a too big one does not", async () => {
  const id = crypto.randomBytes(6).toString("hex");
  const key = C.deriveKey(crypto.randomBytes(16), "link");
  const a = new Link({ port: 0, gamePort: await freePort() });
  const b = new Link({ port: 0, gamePort: await freePort() });
  try {
    const ap = await a.start();
    const bp = await b.start();
    a.connect(id, key, "host", [`127.0.0.1:${bp}`]);
    b.connect(id, key, "friend", [`127.0.0.1:${ap}`]);
    await until(() => a.linked(id) && b.linked(id));
    const got = [];
    b.on("message", (pid, type, body) => got.push([pid, type, body]));
    const t0 = Date.now();
    assert.equal(a.sendMsg(id, "party:invite", { mode: 2, host: "ikwy", _m: "m1" }), true);
    await until(() => got.length === 1, 2000);
    assert.ok(Date.now() - t0 < 1000, "in a moment");
    assert.deepEqual(got[0], [id, "party:invite", { mode: 2, host: "ikwy", _m: "m1" }]);
    assert.equal(a.sendMsg(id, "career:you", { big: "x".repeat(4000) }), false, "too big for one packet: the relays carry it");
    assert.equal(a.sendMsg("000000000000", "party:invite", {}), false, "no such pairing");
  } finally {
    a.stop();
    b.stop();
  }
});

test("link: the friend's hub starts again and has a new address: the host's messages reach it there", async () => {
  const id = crypto.randomBytes(6).toString("hex");
  const key = C.deriveKey(crypto.randomBytes(16), "link");
  const a = new Link({ port: 0, gamePort: await freePort() });
  const b = new Link({ port: 0, gamePort: await freePort() });
  const again = new Link({ port: 0, gamePort: await freePort() });
  try {
    const ap = await a.start();
    const bp = await b.start();
    a.connect(id, key, "host", [`127.0.0.1:${bp}`]);
    b.connect(id, key, "friend", [`127.0.0.1:${ap}`]);
    await until(() => a.linked(id) && b.linked(id));
    b.stop();
    await new Promise((r) => setTimeout(r, 3300)); // sooner than the host calls the link gone
    assert.equal(a.linked(id), true);
    const got = [];
    again.on("message", (_id, type) => got.push(type));
    await again.start();
    again.connect(id, key, "friend", [`127.0.0.1:${ap}`]);
    await until(() => again.linked(id));
    a.sendMsg(id, "party:invite", { mode: 2 });
    await until(() => got.length === 1, 2000);
    assert.deepEqual(got, ["party:invite"]);
  } finally {
    a.stop();
    b.stop();
    again.stop();
  }
});

test("coop: title lines travel clean (match:titles, the title of match:joined)", () => {
  const P = require("../core/plugins/coop/party");
  const t = P.clean("match:titles", { match: "m1", lines: ["jyzz\tRLCS_2026_Regional_Champion\tRLCS 2026 Regional Champion", "no-tab", "@you\tA\tB\textra", "bad key!\tX\tY", 5] });
  assert.deepEqual(t.lines, ["jyzz\tRLCS_2026_Regional_Champion\tRLCS 2026 Regional Champion", "@you\tA\tB"]);
  assert.deepEqual(P.clean("match:titles", { match: "m1" }).lines, []);
  assert.equal(P.clean("match:joined", { match: "m1", name: "ikwy", title: "ID\tMy title" }).title, "ID\tMy title");
  assert.equal(P.clean("match:joined", { match: "m1", name: "ikwy" }).title, null);
  assert.equal(P.clean("match:joined", { match: "m1", name: "ikwy", title: "\tno id" }).title, null);
});

test("coop: the link in its own thread: two links pair, a message and game packets go through", async () => {
  const { LinkThread } = require("../core/plugins/coop/link-thread");
  const dgram = require("dgram");
  const log = { info() {}, warn() {} };
  const server = dgram.createSocket("udp4");
  await new Promise((r) => server.bind(0, "127.0.0.1", r));
  server.on("message", (d, r) => server.send(d, r.port, r.address)); // the host's game: an echo
  const gamePort = server.address().port;
  // the friend's game port: one the system says is free (not gamePort + 1: Windows hands out ports in order, and
  // that was the host link's own port, so the friend's tunnel sent to itself)
  const spare = dgram.createSocket("udp4");
  await new Promise((r) => spare.bind(0, "127.0.0.1", r));
  const friendPort = spare.address().port;
  await new Promise((r) => spare.close(r));
  const h = new LinkThread({ port: 0, gamePort, log, stunServers: [] });
  const f = new LinkThread({ port: 0, gamePort: friendPort, log, stunServers: [] });
  const keep = setInterval(() => {}, 100);
  try {
    const ph = await h.start();
    const pf = await f.start();
    const key = require("crypto").randomBytes(32);
    const got = [];
    f.on("message", (id, type, body) => got.push([id, type, body]));
    h.connect("dddddddddddd", key, "host", [`127.0.0.1:${pf}`]);
    f.connect("dddddddddddd", key, "friend", [`127.0.0.1:${ph}`]);
    for (let i = 0; i < 40 && !(h.linked("dddddddddddd") && f.linked("dddddddddddd")); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(h.linked("dddddddddddd") && f.linked("dddddddddddd"), "linked both ways");
    assert.equal(h.sendMsg("dddddddddddd", "party:test", { n: 1 }), true);
    for (let i = 0; i < 20 && !got.length; i++) await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(got[0], ["dddddddddddd", "party:test", { n: 1 }]);
    h.openHost("dddddddddddd");
    assert.equal(await f.openJoin("dddddddddddd"), true);
    const client = dgram.createSocket("udp4");
    await new Promise((r) => client.bind(0, "127.0.0.1", r));
    const back = new Promise((r) => client.once("message", (d) => r(d.toString())));
    client.send(Buffer.from("kickoff"), friendPort, "127.0.0.1");
    assert.equal(await back, "kickoff", "a game packet there and back through both links");
    client.close();
  } finally {
    clearInterval(keep);
    h.stop();
    f.stop();
    server.close();
  }
});

test("co-op career party comes back: after the friend's restart and after the host's, the friend is in again at once; leaving on purpose ends that", async () => {
  const relay = await fakeRelay();
  const aGame = fakeGame(career("ikwy", 74));
  const bGame = fakeGame(career("zen", 70));
  let a = hub(aGame, relay.url);
  let b = hub(bGame, relay.url);
  const until2 = async (fn, ms = 15000) => {
    const end = Date.now() + ms;
    for (;;) {
      if (await fn()) return true;
      if (Date.now() > end) return false;
      await wait(50);
    }
  };
  try {
    const r = await inv(a, "invite");
    assert.equal((await inv(b, "redeem", { code: r.code })).ok, true);
    assert.ok(await until2(async () => (await inv(a, "view")).mates.some((m) => m.online && m.name === "zen")));
    const id = (await inv(a, "view")).mates[0].id;
    // a career party: a invites, b says yes
    assert.equal((await inv(a, "partyInvite", { id })).ok, true);
    assert.ok(await until2(async () => (await inv(b, "view")).invites.length > 0));
    const bInv = (await inv(b, "view")).invites[0];
    assert.equal(bInv.kind, "career");
    assert.equal((await inv(b, "answer", { id: bInv.id, yes: true })).ok, true);
    assert.ok(await until2(async () => (await inv(a, "view")).mates[0].inParty), "b in a's party");

    // ranked's party of the day ends (it calls remove "closed"): a career party is not ranked's to close
    const aSvc = a.services.get("coop");
    const bPid = (await inv(a, "view")).mates[0].playerId;
    const joins = [];
    a.events.on("coop:party", (ev) => joins.push(ev));
    assert.equal(aSvc.remove(bPid, "closed"), false);
    assert.equal((await inv(a, "view")).mates[0].inParty, true, "still in the career party after ranked's day end");
    // ranked invites the party friend again the next day: in at once (the party is one)
    const again = aSvc.invite(bPid, 3);
    assert.equal(again.ok, true);
    assert.ok(joins.some((x) => x.kind === "join" && x.playerId === bPid && x.for === "ranked"));

    // b's hub restarts (its data kept): b is invited back and takes it at once, no click
    b.stop();
    await wait(300);
    b = hub(bGame, relay.url, b.__base);
    assert.ok(await until2(async () => {
      const bv = await inv(b, "view");
      return !!(bv.party && bv.party.host === "ikwy");
    }, 30000), "b is back in a's career party after b's restart");
    assert.ok(await until2(async () => (await inv(a, "view")).mates[0].inParty), "a sees b in the party again");

    // a's hub restarts (the career is loaded again): the party comes back too
    a.stop();
    await wait(300);
    a = hub(aGame, relay.url, a.__base);
    assert.ok(await until2(async () => (await inv(a, "view")).mates.some((m) => m.inParty), 30000), "after a's restart b is in a's party again");
    assert.ok(await until2(async () => {
      const bv = await inv(b, "view");
      return !!(bv.party && bv.party.host === "ikwy");
    }), "b sees itself in a's party");

    // b leaves on purpose: that ends it; after another restart of b nobody invites b back
    assert.equal((await inv(b, "partyLeave")).ok, true);
    assert.ok(await until2(async () => !(await inv(a, "view")).mates[0].inParty));
    b.stop();
    await wait(300);
    b = hub(bGame, relay.url, b.__base);
    await wait(9000);
    assert.equal((await inv(b, "view")).party, null, "b left on purpose: not back");
    assert.equal((await inv(a, "view")).mates[0].inParty, false);
  } finally {
    a.stop();
    b.stop();
    await wait(400);
    await relay.close();
  }
});

test("co-op career for every player: the calendar waits for a friend who is not ready, 'continue anyway' goes on; a friend's free play trains their player", async () => {
  const relay = await fakeRelay();
  const aGame = fakeGame(career("ikwy", 74));
  const bGame = fakeGame(career("zen", 70));
  const a = hub(aGame, relay.url);
  const b = hub(bGame, relay.url);
  const until2 = async (fn, ms = 15000) => {
    const end = Date.now() + ms;
    for (;;) {
      if (await fn()) return true;
      if (Date.now() > end) return false;
      await wait(50);
    }
  };
  try {
    const r = await inv(a, "invite");
    assert.equal((await inv(b, "redeem", { code: r.code })).ok, true);
    assert.ok(await until2(async () => (await inv(a, "view")).mates.some((m) => m.online && m.name === "zen")));
    const id = (await inv(a, "view")).mates[0].id;
    assert.equal((await inv(a, "partyInvite", { id })).ok, true);
    assert.ok(await until2(async () => (await inv(b, "view")).invites.length > 0));
    assert.equal((await inv(b, "answer", { id: (await inv(b, "view")).invites[0].id, yes: true })).ok, true);
    assert.ok(await until2(async () => (await inv(a, "view")).mates[0].inParty));
    const advance = () => aGame.run("advance(state, null, 'day')");

    // ready (b's game is closed): the calendar goes on
    assert.equal(advance().stopped, "day");
    // b is not ready yet: a's calendar waits, with the reason the game knows; b hears that a wants to go on
    const bPushes = [];
    b.events.on("ui:push", (x) => bPushes.push(x));
    assert.equal((await inv(b, "setReady", { ready: false })).ok, true);
    assert.ok(await until2(async () => (await inv(a, "view")).mates[0].ready === "away"), "a sees b not ready");
    const held = advance();
    assert.equal(held.stopped, "drill");
    assert.equal(held.coop, true);
    assert.deepEqual(held.waiting, [{ name: "zen", why: "away" }]);
    assert.equal(aGame.state().advanced, 1, "the day did not move");
    // continue anyway
    assert.equal((await inv(a, "advanceAnyway")).ok, true);
    assert.equal(advance().stopped, "day");
    assert.equal(aGame.state().advanced, 2);
    // b ready again: no waiting
    await inv(b, "setReady", { ready: true });
    assert.ok(await until2(async () => (await inv(a, "view")).mates[0].ready === "ready"));

    // b trains in free play: a block of 5 minutes with the ball, sent to a, onto b's player in a's career
    const bPid = (await inv(a, "view")).mates[0].playerId;
    const player = () => aGame.state().players.find((p) => p.id === bPid);
    const before = player().rating;
    const bSvc = b.services.get("coop");
    for (let k = 0; k < 5; k++) await bSvc.send(id, "train:block", { minutes: 5, touches: 40, ok: true });
    assert.ok(await until2(async () => {
      const me = (await inv(b, "view")).me;
      return !!(me && me.train && me.train.day >= 150);
    }), "b hears what its training gave");
    assert.equal(player().rating, before + 1, "150 XP at 100 a point: one rating point");
    // a mechanics lesson there counts like free play: nothing for nine clean runs, a block for the tenth
    const day = async () => (await inv(b, "view")).me.train.day;
    for (let k = 0; k < 9; k++) bSvc.friendLesson({ lesson: "half-1", clean: true });
    assert.equal(bSvc.friendLesson({ lesson: "half-1", clean: false }), null);
    await wait(150);
    assert.equal(await day(), 150);
    assert.equal(bSvc.friendLesson({ lesson: "half-1", clean: true }).set, true);
    assert.ok(await until2(async () => (await day()) === 180), "30 more");
    // the daily limit (180): the next block gives nothing any more
    for (let k = 0; k < 1; k++) await bSvc.send(id, "train:block", { minutes: 5, touches: 40, ok: true });
    assert.ok(await until2(async () => {
      const me = (await inv(b, "view")).me;
      return !!(me && me.train && me.train.day === 180 && me.train.capped);
    }), "capped at the day's limit");
    assert.equal(player().rating, before + 1);
  } finally {
    a.stop();
    b.stop();
    await wait(400);
    await relay.close();
  }
});

test("co-op: ranked together, the day is over, the RLCS match: the host is asked about the friend, invites, and nobody starts with a bot (res)", async () => {
  const relay = await fakeRelay();
  const c = career("res", 74);
  c.teams.push({ id: 11, name: "Rivals" });
  c.players.push({ id: 5, name: "Mate", teamId: 10, rating: 70 }, { id: 20, name: "Opp", teamId: 11, rating: 70 }, { id: 21, name: "Opp2", teamId: 11, rating: 70 }, { id: 22, name: "Opp3", teamId: 11, rating: 70 });
  const aGame = fakeGame(c);
  aGame.run(`var started = 0, fx = { id: 500, homeId: 10, awayId: 11, bestOf: 3, games: [] };
    function sideLineup(s, f) { return [1, 5, 2].filter(function (id) { return s.players.some(function (p) { return p.id === id; }); }); }
    function lineupFor(s, t, f) { return [20, 21, 22]; }
    var engine = { userSideId: function () { return 10; }, teamById: function (s, id) { return s.teams.find(function (t) { return t.id === id; }); }, playerById: function (s, id) { return s.players.find(function (p) { return p.id === id; }); }, sideLineup: function (s, f) { return sideLineup(s, f); }, lineupFor: function (s, t, f) { return lineupFor(s, t, f); }, fixtureById: function () { return fx; } };
    function sendStatus() {}
    function pauseUnfinishedMatch(m) { state.pendingMatch = null; }
    function readMatchResult() { return null; }
    function startNextSeriesGame() {}
    async function playMatchRlbot(id, f) { started++; }`);
  const a = hub(aGame, relay.url);
  const b = hub(fakeGame(career("jalon", 70)), relay.url);
  const until2 = async (fn, ms = 15000) => {
    for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await fn()) return true;
    return false;
  };
  try {
    const r = await inv(a, "invite");
    await inv(b, "redeem", { code: r.code });
    assert.ok(await until2(async () => (await inv(a, "view")).mates.some((m) => m.online && m.name === "jalon")));
    const mate = async () => (await inv(a, "view")).mates[0];
    const S = a.services.get("coop");
    S.invite((await mate()).playerId, 2);
    const yes = async () => {
      assert.ok(await until2(async () => (await inv(b, "view")).invites.length > 0));
      await inv(b, "answer", { id: (await inv(b, "view")).invites[0].id, yes: true });
    };
    await yes();
    assert.ok(await until2(async () => (await mate()).inParty));
    assert.equal(S.remove((await mate()).playerId, "closed"), true, "ranked's day is over");
    assert.equal((await mate()).inParty, false);
    aGame.run("state.pendingMatch = 500; playMatchRlbot(500, fx); 1");
    assert.ok(await until2(() => inv(a, "matchQuestion")), "the host is asked");
    const q = await inv(a, "matchQuestion");
    assert.deepEqual([q.kind, q.names, aGame.run("started")], ["away", ["jalon"], 0]);
    assert.deepEqual(await inv(a, "matchAnswer", { key: q.key, pick: "with" }), { ok: true });
    await yes();
    assert.ok(await until2(async () => (await mate()).inParty));
    // his Rocket League is not on this PC: the host waits for him by name, no bot
    assert.ok(await until2(async () => ((await inv(a, "matchWait")) || { names: [] }).names.includes("jalon")));
    assert.equal(aGame.run("started"), 0);
    aGame.run("state.pendingMatch = null; 1");
    assert.ok(await until2(async () => (await inv(a, "matchWait")) == null));
  } finally {
    a.stop();
    b.stop();
    await wait(400);
    await relay.close();
  }
});

test("co-op: a private match for fun (issue 212): the friend is asked, the host sees whom it waits for, a cancel reaches the friend, the career stays as it was", async () => {
  const relay = await fakeRelay();
  const aGame = fakeGame(career("ikwy", 74));
  const a = hub(aGame, relay.url);
  const b = hub(fakeGame(career("jalon", 70)), relay.url);
  const until2 = async (fn, ms = 15000) => {
    for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await fn()) return true;
    return false;
  };
  try {
    assert.equal((await inv(a, "privateStart", { against: [] })).error, "alone");
    const r = await inv(a, "invite");
    await inv(b, "redeem", { code: r.code });
    assert.ok(await until2(async () => (await inv(a, "view")).mates.some((m) => m.online && m.name === "jalon")));
    const id = (await inv(a, "view")).mates[0].id;
    await inv(a, "partyInvite", { id });
    assert.ok(await until2(async () => (await inv(b, "view")).invites.length > 0));
    await inv(b, "answer", { id: (await inv(b, "view")).invites[0].id, yes: true });
    assert.ok(await until2(async () => (await inv(a, "view")).mates[0].inParty));
    // in the friend's party the host starts it
    assert.equal((await inv(b, "privateStart", { against: ["x"] })).error, "guest");
    const before = JSON.stringify(aGame.state().fixtures || null) + aGame.state().currentDate;
    assert.deepEqual(await inv(a, "privateStart", { against: [id], minutes: 3 }), { ok: true });
    assert.equal((await inv(a, "privateStart", { against: [id] })).error, "busy");
    // his Rocket League is not there on this PC: the host waits for him by name
    assert.ok(await until2(async () => ((await inv(a, "view")).priv.run || { waits: [] }).waits.includes("jalon")));
    assert.equal((await inv(a, "view")).priv.run.mode, 1);
    assert.deepEqual(await inv(a, "privateStop"), { ok: true });
    assert.equal((await inv(a, "view")).priv.run, null);
    assert.equal((await inv(a, "view")).hostParty.phase, "idle");
    assert.equal((await inv(a, "view")).mates[0].inParty, true, "the party goes on");
    assert.equal(JSON.stringify(aGame.state().fixtures || null) + aGame.state().currentDate, before);
  } finally {
    a.stop();
    b.stop();
    await wait(400);
    await relay.close();
  }
});

test("coop: the host's scoreboard travels clean (match:board)", () => {
  const P = require("../core/plugins/coop/party");
  const b = P.clean("match:board", {
    match: "c618",
    board: { design: "<script>", match: 618, blue: { name: "Team Vitality", tag: "VITALITY", color: "#fae100", logo: "../x.png" }, orange: { name: "Karmine Corp", logo: "Karmine_Corp.png" }, series: { game: 99, bestOf: 5, blue: 1, orange: 1 }, event: "Open 3" },
    logos: [{ name: "Karmine_Corp.png", file: "Karmine Corp.png" }, {}, {}, {}, { name: "too", file: "many" }],
  });
  assert.equal(b.board.design, "minimal");
  assert.equal(b.board.blue.tag, "VITAL");
  assert.equal(b.board.blue.logo, undefined);
  assert.equal(b.board.orange.logo, "Karmine_Corp.png");
  assert.equal(b.board.series.game, 15);
  assert.equal(b.logos.length, 4);
  assert.deepEqual(b.people, [], "an older host sends no MMR");
  const people = P.clean("match:board", { match: "c1", board: { blue: { name: "Blue" } }, people: [{ name: "nova", show: "[GG] nova", mmr: "1650", i: 99 }, "x", { name: "" }] }).people;
  assert.deepEqual(people, [{ name: "nova", show: "[GG] nova", mmr: 1650, i: 63 }]);
  assert.equal(P.clean("match:board", { match: "c1", board: { design: "pro" } }), null);
  assert.equal(P.clean("match:board", { match: "c1" }), null);
});

test("coop: without a career (the main menu) a Co-op button opens the same view as a dialog; a career party takes five friends", () => {
  const fs = require("fs");
  const path = require("path");
  const ui = fs.readFileSync(path.join(__dirname, "..", "core", "plugins", "coop", "ui.js"), "utf8");
  assert.match(ui, /hub:langButtonHtml/, "the button sits in the main menu's row, in front of the flag");
  assert.match(ui, /data-rlc-coop-menu/);
  assert.match(ui, /ui\.overlay\(\{[\s\S]{0,200}render: \(body\) => draw\(body, dlgApi\)/, "the dialog draws the Co-op tab's own view");
  assert.match(ui, /if \(ui\.openSide && ui\.openSide\(TAB\)\) return;\s*if \(!ui\.sideOpen\) openDialog\(\);/, "a notification opens the dialog where there is no side panel");
  assert.match(ui, /else if \(menuDlg\) menuDlg\.update\(\);/, "news redraws the open dialog");
  const main = fs.readFileSync(path.join(__dirname, "..", "core", "plugins", "coop", "main.js"), "utf8");
  assert.match(main, /const CAREER_PARTY = 5;/);
  assert.doesNotMatch(main, /members\.size >= 2/, "no cap of two friends left");
});

test("coop: its window styles never use the car presets' cp- names (plugin styles reach every page: .cp-live blew up the garage's dot)", () => {
  const fs = require("fs");
  const path = require("path");
  for (const f of ["ui.js", "start.css"]) {
    const src = fs.readFileSync(path.join(__dirname, "..", "core", "plugins", "coop", f), "utf8");
    assert.doesNotMatch(src, /(^|[^\w-])\.?cp-[a-z]/m, `${f}: a cp- class`);
  }
});

test("link: stopped while its port is still opening, it leaves no socket behind", async () => {
  const open = () => process._getActiveHandles().filter((h) => h && h.constructor && h.constructor.name === "Socket" && h.type === "udp6").length;
  const before = open();
  const link = new Link({ port: 0 });
  const started = link.start();
  link.stop(); // the hub closes (or co-op is switched off) before the port is there
  await started;
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(link.sock, null);
  // nothing of it may keep the process alive
  assert.equal(open(), before);
});

test("co-op: a hub that crashed is gone soon when its link is down too, a slow relay alone is forgiven", () => {
  const { Channel, OFFLINE_MS } = require("../core/plugins/coop/channel");
  let now = 1e6;
  let up = true;
  const ch = new Channel({ pool: {}, secret: Buffer.alloc(16, 1), key: Buffer.alloc(32, 2), role: "friend", now: () => now });
  ch.direct = () => up;
  ch.theirs = { online: true, at: now, beat: 90000 };
  assert.equal(ch.online, true);
  now += 10000;
  assert.equal(ch.online, true, "the link is up");
  up = false;
  now += 40000;
  assert.equal(ch.online, true, "only the link: the next state may still come");
  now += 60000;
  assert.equal(ch.online, false, "no link and no state: not four minutes");
  ch.theirs = { online: true, at: now, beat: 90000 };
  assert.equal(ch.online, true, "a new state: there again");
  // never linked: only the relays speak, and they may be late
  const far = new Channel({ pool: {}, secret: Buffer.alloc(16, 1), key: Buffer.alloc(32, 2), role: "friend", now: () => now });
  far.theirs = { online: true, at: now, beat: 90000 };
  now += 150000;
  assert.equal(far.online, true);
  // an older version does not say when its next state is due
  ch.theirs = { online: true, at: now - 150000 };
  assert.equal(ch.online, true);
  now += OFFLINE_MS;
  assert.equal(ch.online, false);
});

test("co-op: no relay at all is our own internet, not a friend who is away", async (t) => {
  const pool = new R.Pool({ relays: ["ws://127.0.0.1:1", "ws://127.0.0.1:2"], retryMs: 30 });
  t.after(() => pool.stop());
  assert.equal(pool.down, false, "nothing tried yet");
  pool.start();
  assert.equal(pool.down, false, "still trying");
  for (let i = 0; i < 100 && !pool.down; i++) await new Promise((r) => setTimeout(r, 30));
  assert.equal(pool.down, true);
});

test("link: the hub goes before other programs only while a game together runs", () => {
  const { Link, AHEAD_MS } = require("../core/plugins/coop/link");
  let now = 1e12;
  const said = [];
  const link = new Link({ port: 0, now: () => now, goAhead: (on) => said.push(on) });
  link.peers.set("a", { id: "a", role: "host", punch: [], until: 0, addr: null, heard: 0, q: null });
  link.tick();
  assert.deepEqual(said, [], "linked friends alone change nothing");
  link.openHost("a");
  link.tick();
  link.tick();
  assert.deepEqual(said, [true], "from the start of the match on, said once");
  now += AHEAD_MS - 1000;
  link.peers.get("a").flow = now; // the game's packets come
  now += AHEAD_MS - 1000;
  link.tick();
  assert.deepEqual(said, [true]);
  now += 2000;
  link.tick();
  assert.deepEqual(said, [true, false], "as before a minute after the last packet");
  link.openHost("a");
  link.tick();
  link.stop();
  assert.deepEqual(said, [true, false, true, false]);
});

test("coop link: the quiet wait before a kickoff is no stutter, a short hitch and a slow stretch are said", () => {
  const { newQuality, inbound } = require("../core/plugins/coop/link");
  // Rocket League with nothing to say: one packet every 200 ms
  let t = 1000;
  const wait = newQuality(t);
  for (let i = 0; i < 100; i++) inbound(wait, (t += 200));
  assert.equal(wait.gaps, 1); // the first one could still be a stutter
  assert.equal(wait.waited, 98);
  // a match: 60 a second, with hitches of 60 ms and one real stutter
  const play = newQuality(t);
  for (let i = 0; i < 600; i++) inbound(play, (t += i === 300 ? 250 : i % 100 === 50 ? 60 : 17));
  assert.equal(play.gaps, 1);
  assert.equal(play.longest, 250);
  assert.equal(play.uneven, 6);
  assert.equal(play.waited, 0);
  // the host's game slows down for a while: the worst five seconds are kept
  for (let i = 0; i < 200; i++) inbound(play, (t += 40));
  for (let i = 0; i < 600; i++) inbound(play, (t += 17));
  assert.ok(play.least >= 24 && play.least <= 30, String(play.least));
  // our own game's packets are counted beside the friend's
  inbound(play.own, 1000), inbound(play.own, 1070);
  assert.equal(play.own.uneven, 1);
  assert.equal(play.uneven, 6);
});

test("coop link: the first 90 seconds from the kickoff on, piece by piece, for both games", () => {
  const { Link } = require("../core/plugins/coop/link");
  let now = 1e12;
  const said = [];
  const link = new Link({ port: 0, now: () => now, goAhead() {}, log: { info: (m) => /from the kickoff on, every/.test(m) && said.push(m), warn() {}, debug() {} } });
  assert.equal(link.kickoff("aabbccddeeff"), false, "nobody there");
  const from = { ip: "192.0.2.1", port: 7790 };
  link.peers.set("aabbccddeeff", { id: "aabbccddeeff", role: "friend", punch: [], until: 0, addr: from, heard: now, pingAt: now + 1e6, q: null });
  const p = link.peers.get("aabbccddeeff");
  const data = Buffer.concat([Buffer.from("BH"), Buffer.from([3]), Buffer.from("aabbccddeeff", "hex"), Buffer.from("x")]);
  assert.equal(link.kickoff("aabbccddeeff"), true);
  const at = now;
  // the friend's game: 50 a second, from 10 s to 20 s only one packet every 200 ms; ours: 50 a second all the time
  for (let ms = 20; ms < 90000; ms += 20) {
    now = at + ms;
    if (ms < 10000 || ms >= 20000 || ms % 200 === 0) link.onPacket(data, { address: from.ip, port: from.port });
    link.ownPacket(p);
  }
  link.tick();
  assert.equal(said.length, 0, "not before the 90 seconds are over");
  now = at + 90000;
  link.tick();
  link.tick();
  assert.equal(said.length, 1, "said once");
  const [theirs, own] = said[0].split(": the friend's game ")[1].split("; our own game ").map((s) => s.split(" "));
  assert.equal(theirs.length, 18);
  assert.deepEqual(theirs.slice(1, 5), ["50/20", "5/200", "5/200", "50/200"], "the packet that ends the pause is the next piece's first");
  assert.ok(own.every((x) => x === "50/20"), own.join(" "));
  assert.ok(!said[0].includes(from.ip), "no address in it");
  // a silence is seen in every piece it reaches into
  link.kickoff("aabbccddeeff");
  const again = now;
  now = again + 12000;
  link.ownPacket(p);
  now = again + 90000;
  link.tick();
  assert.match(said[1], /our own game 0\/12000 0\/12000 0\/12000 0\/0 /);
});

test("coop link: what ran in each piece of the first 90 seconds (issue 103): size, round trip, messages, this PC, lost packets", () => {
  const { Link, T } = require("../core/plugins/coop/link");
  let now = 1e12;
  const said = [];
  const link = new Link({ port: 0, now: () => now, goAhead() {}, log: { info: (m) => said.push(m), warn() {}, debug() {} } });
  link.out = () => {};
  link.sock = /** @type {any} */ ({});
  const id = "aabbccddeeff";
  const from = { ip: "192.0.2.1", port: 7790 };
  const key = Buffer.alloc(32, 7);
  link.peers.set(id, { id, id6: Buffer.from(id, "hex"), key, role: "friend", punch: [], until: 0, addr: from, heard: now, pingAt: now + 1e6, q: null });
  const p = link.peers.get(id);
  const at = now;
  link.tick();
  link.kickoff(id, "joining");
  const data = Buffer.concat([Buffer.from("BH"), Buffer.from([T.DATA]), p.id6, Buffer.alloc(200)]);
  const pong = (ping) => link.onPacket(link.sealed(p, T.PONG, { at: now, ping: now - ping }), { address: from.ip, port: from.port });
  for (let ms = 100; ms < 90000; ms += 100) {
    now = at + ms;
    // our own game answers from 5 s on: what comes before that reaches no game
    if (ms === 5000) (p.game = { send() {}, close() {} }), (p.gameFrom = { ip: "127.0.0.1", port: 1 });
    link.onPacket(data, { address: from.ip, port: from.port });
    link.ownPacket(p, 50);
    if (ms === 6000) pong(70), pong(310);
    if (ms === 11000) for (let i = 0; i < 50; i++) link.sendMsg(id, "car:p", { d: "x".repeat(900) });
    // an address nobody proved: dropped, and until now without a word
    if (ms === 21000) link.onPacket(data, { address: "192.0.2.9", port: 1 });
    // this thread did not get the CPU for 2 s
    if (ms % 300 === 0 && !(ms > 30000 && ms < 32000)) link.tick();
  }
  now = at + 90000;
  link.tick();
  const lines = said.filter((m) => /joining/.test(m));
  assert.equal(lines.length, 2, "its own line, once");
  const line = lines[1];
  const list = (name) => line.split(name + " ")[1].split(";")[0].trim().split(" ");
  assert.equal(list("the friend's game KB/s").length, 18);
  assert.equal(list("the friend's game KB/s")[2], "2.0");
  assert.equal(list("our own game KB/s")[2], "0.5");
  assert.deepEqual(list("worst round trip ms").slice(0, 3), ["?", "310", "?"]);
  const msgs = list("hub messages KB/s").map(Number);
  assert.ok(msgs[2] > 8 && msgs[1] === 0 && msgs[3] === 0, msgs.join(" "));
  const late = list("this link late by ms").map(Number);
  assert.ok(late[6] >= 1500 && late[3] < 100, late.join(" "));
  assert.deepEqual(list("game packets not passed on").slice(0, 6), ["49", "0", "0", "0", "1", "0"]);
  assert.ok(!line.includes("192.0.2."), "no address in it");
});
