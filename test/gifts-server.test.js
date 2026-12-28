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
    rpc: async (name, args) => (await as("service_role", `select public.${name}(${Object.keys(args).map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`, Object.values(args))).rows[0].r,
    link: async (f) => "https://files.test/" + f,
    upload: async (f) => "https://files.test/put/" + f,
  };
}

const kinds = { memory: async () => (await load(path.join(__dirname, "../server/local.mjs"))).memoryStore({ base: () => "http://127.0.0.1" }) };
if (process.env.BOOSTHUB_TEST_PG) kinds.postgres = pgStore;

for (const [kind, make] of Object.entries(kinds)) {
  test(`decal codes, server (${kind})`, async (t) => {
    const { createHandler } = await load(path.join(FN, "handler.mjs"));
    const store = await make();
    if (store.pool) t.after(() => store.pool.end());
    const naps = [];
    const handle = createHandler(store, { admin: ADMIN, sleep: async (ms) => void naps.push(ms), log: () => {} });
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
          for (const sql of ["select * from gifts.codes", "select * from gifts.gifts", "select public.gifts_list()", "select public.gifts_ping()", "select public.gifts_mine('x')", "select public.gifts_redeem('x','y')", "select public.gifts_switch('{}', true)"]) await assert.rejects(store.as(role, sql), { code: "42501" }, `${role}: ${sql}`);
        }
        await assert.rejects(store.as("service_role", "select * from gifts.codes"), { code: "42501" }, "the secret key too only through the functions");
        const { rows } = await store.pool.query("select relname, relrowsecurity from pg_class where relnamespace = 'gifts'::regnamespace and relkind = 'r'");
        assert.deepEqual([rows.length, rows.every((x) => x.relrowsecurity)], [4, true]);
      });
  });
}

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
