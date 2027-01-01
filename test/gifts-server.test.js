"use strict";
// The server for the decal codes: a code works once, also in the same moment, nobody else can read an answer, wrong
// tries are slowed down. The same questions go to the store in memory and, when BOOSTHUB_TEST_PG names one, to a real
// Postgres with the migration in it (docs/DECAL-CODES.md, "Testing"):
//   BOOSTHUB_TEST_PG=postgres://postgres@127.0.0.1:5433/postgres  BOOSTHUB_TEST_PG_MODULE=<path of the npm package pg>

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { pathToFileURL } = require("url");
const codes = require("../core/plugins/car-presets/gift-codes");

const FN = path.join(__dirname, "../server/supabase/functions/gifts");
const load = (f) => import(pathToFileURL(f).href);
const GIFT = "00000000000000aa";
const OTHER = "00000000000000bb";
const WORD = "the owner's word for tests";
const ADMIN = crypto.createHash("sha256").update(WORD).digest("hex");
const BOTS = "the bot's word for tests";
const BOT = crypto.createHash("sha256").update(BOTS).digest("hex");
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const person = () => codes.account(crypto.randomBytes(16));

/** a store on a real Postgres: every question on a connection of its own, as PostgREST does it */
async function pgStore() {
  const { Pool } = require(process.env.BOOSTHUB_TEST_PG_MODULE || "pg");
  const pool = new Pool({ connectionString: process.env.BOOSTHUB_TEST_PG, max: 12 });
  await pool.query("drop schema if exists gifts cascade; drop schema if exists storage cascade");
  const { rows } = await pool.query("select oid::regprocedure::text as f from pg_proc where proname like 'gifts\\_%'");
  for (const r of rows) await pool.query(`drop function ${r.f}`);
  // what a Supabase project has before the first migration, its generous defaults included
  await pool.query(`do $$ begin create role anon; create role authenticated; create role service_role bypassrls; exception when duplicate_object then null; end $$;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint)`);
  const dir = path.join(__dirname, "../server/supabase/migrations");
  for (const f of fs.readdirSync(dir).sort()) await pool.query(fs.readFileSync(path.join(dir, f), "utf8"));
  const as = async (role, sql, args) => {
    const c = await pool.connect();
    try {
      await c.query(`set role ${role}`);
      return await c.query(sql, args);
    } finally {
      await c.query("reset role");
      c.release();
    }
  };
  return {
    as,
    pool,
    rpc: async (name, args) => (await as("service_role", `select public.${name}(${Object.keys(args).map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`, Object.values(args).map((v) => (Array.isArray(v) && v[0] && typeof v[0] === "object" ? JSON.stringify(v) : v)))).rows[0].r,
    link: async (f) => "https://files.test/" + f,
    upload: async (f) => "https://files.test/put/" + f,
  };
}

/** a code of the store, changed behind the server's back: as if days had gone by @param {any} o what of the code; used: the day it was used on */
async function age(store, code, { used, until }) {
  const h = codes.hashOf(code);
  if (store.pool) {
    if (until) await store.pool.query("update gifts.codes set until = $2 where hash = $1", [h, until]);
    if (used) await store.pool.query("update gifts.uses set used_on = $2 where hash = $1", [h, used]);
    return;
  }
  const c = store.codes.get(h);
  if (until) c.until = until;
  if (used) for (const u of c.by.values()) u.on = used;
}

const kinds = { memory: async () => (await load(path.join(__dirname, "../server/local.mjs"))).memoryStore({ base: () => "http://127.0.0.1" }) };
if (process.env.BOOSTHUB_TEST_PG) kinds.postgres = pgStore;

for (const [kind, make] of Object.entries(kinds)) {
  test(`decal codes, server (${kind})`, async (t) => {
    const { createHandler } = await load(path.join(FN, "handler.mjs"));
    const store = await make();
    if (store.pool) t.after(() => store.pool.end());
    const naps = [];
    const handle = createHandler(store, { admin: ADMIN, bot: BOT, sleep: async (ms) => void naps.push(ms), log: () => {} });
    const ask = async (body, headers) => {
      const r = await handle(new Request("http://x/", { method: "POST", body: typeof body === "string" ? body : JSON.stringify({ v: 1, ...body }), headers }));
      return { status: r.status, ...(await r.json()) };
    };
    const admin = (body) => ask(body, { "x-boosthub-admin": WORD });
    const make2 = async (n, o = {}) => {
      const list = Array.from({ length: n }, codes.newCode);
      const r = await admin({ do: "admin.add", gift: GIFT, label: "testers", hashes: list.map(codes.hashOf), ...o });
      assert.deepEqual([r.ok, r.added], [true, n]);
      return list;
    };
    const redeem = async (who, code) => {
      const r = await ask({ do: "redeem", account: who.pub, code });
      return r.ok ? { ...r, ...JSON.parse(who.open(r.box)) } : r;
    };
    for (const id of [GIFT, OTHER]) assert.equal((await admin({ do: "admin.put", id, file: `${id}-abc.bhg`, size: 10, sha256: "0".repeat(64), key: "a2V5" })).ok, true);

    await t.test("only the owner makes codes", async () => {
      for (const h of [undefined, { "x-boosthub-admin": "" }, { "x-boosthub-admin": "guess" }, { "x-boosthub-admin": ADMIN }]) {
        const r = await ask({ do: "admin.list" }, h);
        assert.deepEqual([r.status, r.ok, r.why], [403, false, "admin"]);
      }
      const shut = createHandler(store, { sleep: async () => {}, log: () => {} });
      assert.equal((await shut(new Request("http://x/", { method: "POST", body: '{"v":1,"do":"admin.list"}', headers: { "x-boosthub-admin": "" } }))).status, 403, "without a word set nobody is the owner");
      assert.equal((await admin({ do: "admin.add", gift: "00000000000000cc", hashes: [codes.hashOf(codes.newCode())] })).why, "gift");
      for (const bad of [{ do: "admin.add", gift: GIFT, hashes: ["x"] }, { do: "admin.add", gift: GIFT, hashes: [] }, { do: "admin.put", id: "x" }, { do: "admin.upload", file: "../x.bhg" }, { do: "admin.nothing" }]) assert.equal((await admin(bad)).why, "bad");
    });

    await t.test("a code works once, for one account; its own answer can be asked for again", async () => {
      const [code] = await make2(1);
      const [a, b] = [person(), person()];
      const first = await redeem(a, code);
      assert.deepEqual([first.ok, first.fresh, first.gifts.map((g) => g.id), first.gifts[0].key], [true, true, [GIFT], "a2V5"]);
      assert.ok(first.gifts[0].url);
      assert.equal((await redeem(b, code)).why, "used");
      const again = await redeem(a, code.toLowerCase().replace(/-/g, " "));
      assert.deepEqual([again.ok, again.fresh, again.gifts.length], [true, false, 1]);
      // nobody else reads the answer
      const r = await ask({ do: "mine", account: a.pub });
      assert.equal(b.open(r.box), null);
      assert.equal(JSON.parse(a.open(r.box)).gifts.length, 1);
      assert.deepEqual(JSON.parse(b.open((await ask({ do: "mine", account: b.pub })).box)).gifts, []);
      const row = (await admin({ do: "admin.list" })).codes.find((c) => c.hash === codes.hashOf(code));
      assert.deepEqual([row.used, row.label, row.off, row.fetched], [true, "testers", false, 3]);
      assert.ok(!JSON.stringify(await admin({ do: "admin.list" })).includes(a.id), "the list says nothing of who");
    });

    const bot = (body, word = BOTS) => ask(body, { "x-boosthub-bot": word });
    const by = { id: "123456789012345678", name: "slipz" };
    const order = async (o) => bot({ do: "bot.make", item: GIFT, count: 1, players: 1, by, ...o });
    const look = async (c) => (await bot({ do: "bot.look", text: c })).codes[0];

    await t.test("the bot's word opens only the bot's questions", async () => {
      for (const [body, word] of [[{ do: "bot.catalog" }, "guess"], [{ do: "bot.catalog" }, WORD], [{ do: "admin.list" }, BOTS]]) assert.equal((await bot(body, word)).why, "admin");
      assert.equal((await admin({ do: "bot.catalog" })).why, "admin", "the owner's header is not the bot's");
      // no secret set: the words in the database count, and without one nobody gets in
      const bare = createHandler(store, { sleep: async () => {}, log: () => {} });
      const knock = async () => (await bare(new Request("http://x/", { method: "POST", body: '{"v":1,"do":"bot.catalog"}', headers: { "x-boosthub-bot": BOTS } }))).status;
      assert.equal(await knock(), 403);
      if (store.pool) await store.pool.query("insert into gifts.words values ('bot', $1)", [BOT]);
      else store.words.set("bot", BOT);
      assert.equal(await knock(), 200);
    });

    await t.test("the bot leafs through what there is: groups, cars, pictures, no keys", async () => {
      const pic = `${GIFT}-0123456789ab.jpg`;
      const list = [{ id: GIFT, name: "Vortex", kind: "design", cars: ["Octane"], everybody: true, picture: pic }, { id: OTHER, name: "Boom", kind: "explosion", about: "Goes off" }, { id: "00000000000000cc", name: "Nobody", kind: "design" }];
      assert.equal((await admin({ do: "admin.name", list })).named, 2);
      const r = await bot({ do: "bot.catalog" });
      assert.deepEqual(r.groups, [{ id: "decals", name: "Decals", count: 1 }, { id: "explosions", name: "Goal Explosions", count: 1 }]);
      const v = r.items.find((x) => x.id === GIFT);
      assert.deepEqual([v.name, v.group, v.cars, v.everybody, v.picture, v.size], ["Vortex", "decals", ["Octane"], true, pic, 10]);
      assert.deepEqual([r.items.find((x) => x.id === OTHER).about, r.items.find((x) => x.id === OTHER).cars, r.once, r.traffic.of], ["Goes off", [], 25, 5000]);
      assert.ok(!JSON.stringify(r).includes("a2V5"), "no keys");
      const p = await bot({ do: "bot.picture", item: GIFT });
      assert.deepEqual([p.file, p.type, typeof p.url], [pic, "image/jpeg", "string"]);
      assert.equal((await bot({ do: "bot.picture", item: OTHER })).why, "item");
      // named again without a picture: it keeps the one it has; a kind nobody knows yet gets a group of its own
      await admin({ do: "admin.name", list: [{ id: GIFT, name: "Vortex", kind: "design", cars: ["Octane"] }, { id: OTHER, name: "Boom", kind: "banner" }] });
      const again = await bot({ do: "bot.catalog" });
      assert.deepEqual([again.items.find((x) => x.id === GIFT).picture, again.items.find((x) => x.id === GIFT).everybody, again.groups[1]], [pic, false, { id: "banner", name: "Banner", count: 1 }]);
      for (const bad of [{ picture: "../x.jpg" }, { cars: "Octane" }, { kind: "A B" }, { about: "x".repeat(201) }]) assert.equal((await admin({ do: "admin.name", list: [{ id: GIFT, name: "V", kind: "design", ...bad }] })).why, "bad");
      assert.ok((await admin({ do: "admin.upload", file: pic })).url);
    });

    await t.test("codes for one player: made by the server, good for BoostHub, known by their ending only", async () => {
      const r = await order({ count: 10, note: "bug\nreport" });
      assert.deepEqual([r.ok, r.codes.length, new Set(r.codes).size, r.item, r.players, r.until, r.left], [true, 10, 10, { id: GIFT, name: "Vortex" }, 1, null, { one: 190, open: 10 }]);
      for (const c of r.codes) assert.deepEqual(codes.readText(c), { kind: "code", text: c }, "BoostHub takes it for a real one");
      const row = await look(r.codes[0]);
      assert.deepEqual([row.is, row.name, row.code, row.end, row.note, row.by], ["free", "Vortex", null, r.codes[0].slice(-4), "bug report", by]);
      assert.equal((await redeem(person(), r.codes[0])).fresh, true);
      assert.equal((await redeem(person(), r.codes[0])).why, "used");
      assert.equal((await look(r.codes[0])).is, "used");
      const all = await bot({ do: "bot.list" });
      assert.equal(all.codes.length, 9, "only those that still work");
      assert.equal((await bot({ do: "bot.list", live: false })).codes.length, 10);
      for (const c of r.codes) assert.ok(!JSON.stringify(all).includes(c), "the code itself is nowhere");
    });

    await t.test("a code for everybody, with and without an end", async () => {
      const open = await order({ players: "unlimited" });
      assert.deepEqual([open.players, open.until, open.left.open], ["unlimited", null, 9]);
      const all = await Promise.all(Array.from({ length: 30 }, () => redeem(person(), open.codes[0])));
      assert.ok(all.every((x) => x.fresh));
      const a = person();
      assert.deepEqual([(await redeem(a, open.codes[0])).fresh, (await redeem(a, open.codes[0])).fresh], [true, false], "each player once");
      const timed = await order({ players: "unlimited", hours: 24 });
      assert.ok(Math.abs(Date.parse(timed.until) - Date.now() - 86400000) < 60000);
      assert.equal((await redeem(person(), timed.codes[0])).fresh, true);
      const row = (await bot({ do: "bot.list", item: GIFT, by: by.id })).codes.find((c) => c.code === open.codes[0]);
      assert.deepEqual([row.taken, row.players, row.is], [31, "unlimited", "free"], "an open one can be shown again");
      assert.equal((await look(timed.codes[0])).until, timed.until);
      await age(store, timed.codes[0], { until: new Date(Date.now() - 60000).toISOString() });
      assert.deepEqual([(await redeem(person(), timed.codes[0])).why, (await look(timed.codes[0])).is], ["ended", "ended"]);
      const few = await order({ players: 2, hours: 1 });
      const three = await Promise.all([1, 2, 3].map(() => redeem(person(), few.codes[0])));
      assert.deepEqual([three.filter((x) => x.ok).length, three.find((x) => !x.ok).why], [2, "full"]);
      assert.equal((await admin({ do: "admin.list" })).codes.find((c) => c.hash === codes.hashOf(open.codes[0])).used, false);
      assert.ok(!JSON.stringify(await bot({ do: "bot.list", live: false })).includes(a.id), "nothing of who used it");
      assert.ok((await bot({ do: "bot.catalog" })).items.find((x) => x.id === GIFT).players >= 34);
    });

    await t.test("a whole message is looked through and switched", async () => {
      const [x, y] = (await order({ count: 2 })).codes;
      const typo = y.slice(0, -1) + (y.endsWith("A") ? "B" : "A");
      const r = await bot({ do: "bot.look", text: `**Vortex**\n1. ${x}\n2. ~~${y.toLowerCase()}~~ given to bob\n3. ${typo}\n4. ${codes.newCode()}\n${x}` });
      assert.deepEqual([r.codes.map((c) => c.is), r.codes.map((c) => c.end).slice(0, 2), r.typos], [["free", "free", "unknown"], [x.slice(-4), y.slice(-4)], 1]);
      assert.equal((await bot({ do: "bot.switch", text: `off with ${x}`, off: true })).changed, 1);
      assert.deepEqual([(await redeem(person(), x)).why, (await look(x)).is], ["off", "off"]);
      assert.equal((await bot({ do: "bot.switch", hashes: [codes.hashOf(x)], off: false })).changed, 1);
      assert.equal((await redeem(person(), x)).ok, true);
      assert.deepEqual([(await bot({ do: "bot.look", text: "hello" })).codes, (await bot({ do: "bot.switch", text: "hello", off: true })).why], [[], "bad"]);
    });

    await t.test("what is no order, and the limits of a day", async () => {
      for (const bad of [{ count: 0 }, { count: 26 }, { count: 6, players: "unlimited" }, { players: 0 }, { players: null }, { players: "all" }, { hours: 0 }, { hours: 9000 }, { hours: "24" }, { by: null }, { by: { id: "x", name: "y" } }, { item: "x" }]) assert.equal((await order(bad)).why, "bad", JSON.stringify(bad));
      assert.equal((await order({ item: "00000000000000cc" })).why, "item");
      const left = (await bot({ do: "bot.catalog" })).left;
      assert.equal((await order({ players: 5, count: 5 })).ok, true);
      const no = await order({ players: 5, count: 5 });
      assert.deepEqual([no.why, no.left], ["enough", { one: left.one, open: left.open - 5 }]);
      // two at once do not both take the last ones
      let rest = left.one;
      for (; rest > 25; rest -= 25) assert.equal((await order({ count: 25 })).ok, true);
      const both = await Promise.all([order({ count: rest }), order({ count: rest })]);
      assert.deepEqual(both.map((r) => r.ok).sort(), [false, true]);
      assert.deepEqual((await bot({ do: "bot.catalog" })).left, { one: 0, open: left.open - 5 });
    });

    await t.test("ten people in the same moment: one gets it", async () => {
      for (const code of await make2(5)) {
        const all = await Promise.all(Array.from({ length: 10 }, () => redeem(person(), code)));
        assert.deepEqual([all.filter((r) => r.ok).length, all.filter((r) => r.why === "used").length], [1, 9]);
      }
    });

    await t.test("a code for many: once per player, never more than its places, also in the same moment", async () => {
      const [code] = await make2(1, { uses: 7 });
      const a = person();
      const row = async () => (await admin({ do: "admin.list" })).codes.find((c) => c.hash === codes.hashOf(code));
      const twice = await Promise.all([redeem(a, code), redeem(a, code), redeem(a, code)]);
      assert.deepEqual([twice.every((r) => r.ok), twice.filter((r) => r.fresh).length], [true, 1]);
      assert.deepEqual([(await row()).taken, (await row()).used], [1, false], "the same player takes one place");
      const all = await Promise.all(Array.from({ length: 30 }, () => redeem(person(), code)));
      assert.deepEqual([all.filter((r) => r.ok).length, all.filter((r) => r.why === "full").length], [6, 24]);
      assert.deepEqual([(await row()).taken, (await row()).uses, (await row()).used], [7, 7, true]);
      assert.equal((await redeem(a, code)).ok, true, "who has it can still ask again");
      const [ended] = await make2(1, { uses: 5, ends: day(-1) });
      assert.equal((await redeem(person(), ended)).why, "ended");
      for (const uses of [0, -1, 1.5, "7", 100001]) assert.equal((await admin({ do: "admin.add", gift: GIFT, hashes: [codes.hashOf(codes.newCode())], uses })).why, "bad");
    });

    await t.test("two codes for the same decal and account: the second stays good", async () => {
      const [x, y] = await make2(2);
      const a = person();
      const both = await Promise.all([redeem(a, x), redeem(a, y)]);
      assert.deepEqual(both.map((r) => [r.ok, r.gifts.length]), [[true, 1], [true, 1]]);
      assert.equal(both.filter((r) => r.fresh).length, 1);
      assert.equal(both.filter((r) => r.spare).length, 1);
      assert.equal((await redeem(person(), both[0].spare ? x : y)).fresh, true);
    });

    await t.test("off, ended, back on, and a new code after one that was switched off", async () => {
      const [x, next] = await make2(2);
      const a = person();
      const turn = async (code, off) => assert.equal((await admin({ do: "admin.switch", hashes: [codes.hashOf(code)], off })).changed, 1);
      await turn(x, true);
      assert.equal((await redeem(a, x)).why, "off");
      await turn(x, false);
      assert.equal((await redeem(a, x)).ok, true);
      await turn(x, true);
      assert.deepEqual(JSON.parse(a.open((await ask({ do: "mine", account: a.pub })).box)).gifts, []);
      assert.equal((await redeem(a, next)).fresh, true);
      const [old] = await make2(1, { ends: day(-2) });
      const [soon] = await make2(1, { ends: day(2) });
      assert.equal((await redeem(a, old)).why, "ended");
      assert.equal((await redeem(person(), soon)).ok, true);
    });

    await t.test("wrong tries: slowed down, then a break; what is no code is not even looked up", async () => {
      const a = person();
      const [good] = await make2(1);
      naps.length = 0;
      for (let i = 0; i < 5; i++) assert.equal((await redeem(a, codes.newCode())).why, "wrong");
      const r = await redeem(a, good);
      assert.equal(r.why, "slow");
      assert.ok(r.wait > 500 && r.wait <= 600);
      assert.equal(naps.length, 6);
      assert.equal((await redeem(person(), good)).ok, true, "nobody else waits for that");
      assert.equal((await redeem(person(), "BHD-AAAA")).why, "bad");
      for (const account of ["", "x".repeat(87), Buffer.alloc(65, 4).toString("base64url"), null]) assert.equal((await ask({ do: "redeem", account, code: good })).why, "bad");
      assert.equal((await ask("{")).status, 400);
      assert.equal((await ask(JSON.stringify({ v: 2, do: "redeem" }))).why, "old");
      assert.equal((await ask("x".repeat(300000))).status, 413);
      assert.equal((await ask({ do: "ping" })).gifts, 2);
    });

    if (store.as)
      await t.test("the public roles reach nothing", async () => {
        for (const role of ["anon", "authenticated"]) {
          for (const sql of ["select * from gifts.codes", "select * from gifts.gifts", "select public.gifts_list()", "select public.gifts_ping()", "select public.gifts_mine('x')", "select public.gifts_redeem('x','y')", "select public.gifts_switch('{}', true)", "select public.gifts_word('admin')", "select public.gifts_catalog(1,1)", "select gifts.tidy()"]) await assert.rejects(store.as(role, sql), { code: "42501" }, `${role}: ${sql}`);
        }
        await assert.rejects(store.as("service_role", "select * from gifts.codes"), { code: "42501" }, "the secret key too only through the functions");
        const { rows } = await store.pool.query("select relname, relrowsecurity from pg_class where relnamespace = 'gifts'::regnamespace and relkind = 'r'");
        assert.deepEqual([rows.length, rows.every((x) => x.relrowsecurity)], [7, true]);
      });
  });
}

for (const [kind, make] of Object.entries(kinds))
  test(`another code of the same drop counts, the same code does not; one that cannot count loses none (${kind})`, async (t) => {
    const { createHandler } = await load(path.join(FN, "handler.mjs"));
    const store = await make();
    if (store.pool) t.after(() => store.pool.end());
    const handle = createHandler(store, { admin: ADMIN, sleep: async () => {}, log: (x) => assert.fail(x) });
    const ask = async (body, headers) => (await handle(new Request("http://x/", { method: "POST", body: JSON.stringify({ v: 1, ...body }), headers }))).json();
    const admin = (body) => ask(body, { "x-boosthub-admin": WORD });
    for (const id of [GIFT, OTHER]) assert.equal((await admin({ do: "admin.put", id, file: `${id}${id}.bhg`, size: 5, sha256: "a".repeat(64), key: "k" })).ok, true);
    const add = async (gift, n, uses) => {
      const list = Array.from({ length: n }, codes.newCode);
      assert.equal((await admin({ do: "admin.add", gift, label: "t", uses, hashes: list.map(codes.hashOf) })).ok, true);
      return list;
    };
    const [a, b, c] = await add(GIFT, 3);
    const [many] = await add(GIFT, 1, 100);
    const [d, e] = await add(OTHER, 2);
    const me = person();
    const redeem = async (code, again, who = me) => {
      const r = await ask({ do: "redeem", account: who.pub, code, ...(again ? { again } : {}) });
      if (!r.ok) return r.why;
      const x = JSON.parse(who.open(r.box).toString("utf8"));
      return [x.fresh ? "fresh" : x.spare ? "spare" : "again", x.gifts[0].n];
    };
    assert.deepEqual(await redeem(a), ["fresh", 1]);
    assert.deepEqual(await redeem(b), ["spare", 1], "a BoostHub that cannot count: as before, the code stays good");
    assert.deepEqual(await redeem(b, [GIFT]), ["fresh", 2]);
    assert.deepEqual(await redeem(b, [GIFT]), ["again", 2], "the same code");
    assert.deepEqual(await redeem(a, [GIFT]), ["again", 2]);
    assert.equal(await redeem(b, [GIFT], person()), "used", "nobody else either");
    assert.deepEqual(await redeem(many, [GIFT]), ["fresh", 3]);
    assert.deepEqual(await redeem(many, [GIFT]), ["again", 3], "a code for many, once for each");
    // a decal: once is enough
    assert.deepEqual(await redeem(d, [GIFT]), ["fresh", 1]);
    assert.deepEqual(await redeem(e, [GIFT]), ["spare", 1]);
    // two presses in the same moment
    const both = await Promise.all([redeem(c, [GIFT]), redeem(c, [GIFT])]);
    assert.deepEqual(both.map((x) => x[0]).sort(), ["again", "fresh"]);
    for (const bad of ["x", [1, null, "zz"], {}]) assert.deepEqual(await redeem(c, bad), ["again", 4]);
  });

for (const [kind, make] of Object.entries(kinds))
  test(`used up codes go after 45 days, and nobody loses anything by it (${kind})`, async (t) => {
    const { createHandler } = await load(path.join(FN, "handler.mjs"));
    const store = await make();
    if (store.pool) t.after(() => store.pool.end());
    const handle = createHandler(store, { admin: ADMIN, bot: BOT, sleep: async () => {}, log: (x) => assert.fail(x) });
    const ask = async (body) => (await handle(new Request("http://x/", { method: "POST", body: JSON.stringify({ v: 1, ...body }), headers: { "x-boosthub-admin": WORD, "x-boosthub-bot": BOTS } }))).json();
    for (const id of [GIFT, OTHER]) await ask({ do: "admin.put", id, file: `${id}${id}.bhg`, size: 5, sha256: "a".repeat(64), key: "k" });
    const make1 = async (o) => (await ask({ do: "bot.make", item: GIFT, count: 1, players: 1, by: { id: "1", name: "x" }, ...o })).codes;
    const me = person();
    const redeem = async (code, again) => {
      const r = await ask({ do: "redeem", account: me.pub, code, ...(again ? { again } : {}) });
      return r.ok ? JSON.parse(me.open(r.box).toString("utf8")) : r;
    };
    const mine = async () => Object.fromEntries(JSON.parse(me.open((await ask({ do: "mine", account: me.pub })).box).toString("utf8")).gifts.map((g) => [g.id, g.n]));
    const [a, b, c, fresh, unused] = await make1({ count: 5 });
    const [open] = await make1({ item: OTHER, players: "unlimited", hours: 5 });
    for (const x of [a, b, c, fresh]) assert.equal((await redeem(x, [GIFT])).fresh, true);
    assert.equal((await redeem(open)).fresh, true);
    assert.deepEqual(await mine(), { [GIFT]: 4, [OTHER]: 1 });
    for (const x of [a, b, c, open]) await age(store, x, { used: day(-50) });
    await age(store, open, { until: new Date(Date.now() - 50 * 86400000).toISOString() });
    await ask({ do: "bot.switch", text: c, off: true });
    await make1({}); // making new ones clears the old ones away
    const is = Object.fromEntries((await ask({ do: "bot.look", text: [a, b, c, fresh, unused, open].join("\n") })).codes.map((x) => [x.hash, x.is]));
    assert.deepEqual([a, b, c, fresh, unused, open].map((x) => is[codes.hashOf(x)]), ["unknown", "unknown", "off", "used", "free", "unknown"]);
    assert.deepEqual(await mine(), { [GIFT]: 3, [OTHER]: 1 }, "all but the one that was taken back");
    assert.equal((await ask({ do: "bot.catalog" })).items.find((x) => x.id === GIFT).players, 4);
    const [next] = await make1({ item: OTHER });
    assert.deepEqual([(await redeem(next)).spare, (await redeem(unused, [GIFT])).gifts[0].n], [true, 4], "a decal they have already: the code stays good; a drop counts on");
  });

test("packages at another address: asked for once, and from the server when they are not there", async () => {
  const { supabaseStore } = await load(path.join(FN, "supabase.mjs"));
  const seen = [];
  const get = async (url, o) => (seen.push(`${o.method} ${url}`), { ok: !url.includes("missing"), json: async () => ({ signedURL: "/signed" }) });
  const s = supabaseStore({ url: "https://p.test", key: "k", get, files: "https://other.test/x/" });
  assert.equal(s.elsewhere, true);
  assert.deepEqual([await s.link("a.bhg"), await s.link("a.bhg"), await s.link("p.jpg")], ["https://other.test/x/a.bhg", "https://other.test/x/a.bhg", "https://p.test/storage/v1/signed"]);
  assert.equal(await supabaseStore({ url: "https://p.test", key: "k", files: "https://missing.test", get: async (u, o) => (u.includes("missing") ? { ok: false } : get(u, o)) }).link("a.bhg"), "https://p.test/storage/v1/signed");
  assert.equal(seen.filter((x) => x.startsWith("HEAD")).length, 1);
});

test("the Supabase side: which address is asked, and a secret key that is no token stays out of the second header", async () => {
  const { supabaseStore } = await load(path.join(FN, "supabase.mjs"));
  const seen = [];
  const get = async (url, o) => (seen.push([url, o.headers.authorization, o.body]), { ok: true, json: async () => ({ signedURL: "/object/sign/gifts/f?token=1", url: "/object/upload/sign/gifts/f?token=2" }) });
  const s = supabaseStore({ url: "https://p.test", key: "sb_secret_x", get });
  await s.rpc("gifts_ping", {});
  assert.equal(await s.link("f"), "https://p.test/storage/v1/object/sign/gifts/f?token=1");
  assert.equal(await s.upload("f"), "https://p.test/storage/v1/object/upload/sign/gifts/f?token=2");
  assert.deepEqual(seen, [["https://p.test/rest/v1/rpc/gifts_ping", undefined, "{}"], ["https://p.test/storage/v1/object/sign/gifts/f", undefined, '{"expiresIn":600}'], ["https://p.test/storage/v1/object/upload/sign/gifts/f", undefined, "{}"]]);
  await supabaseStore({ url: "https://p.test", key: "eyJ.x.y", get }).rpc("gifts_ping", {});
  assert.equal(seen.at(-1)[1], "Bearer eyJ.x.y");
  await assert.rejects(supabaseStore({ url: "https://p.test", key: "k", get: async () => ({ ok: false, status: 540 }) }).rpc("x", {}), /540/);
});
