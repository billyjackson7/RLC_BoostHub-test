#!/usr/bin/env node
/**
 * The decal codes' server on this PC, for tests: the real handler with everything in memory.
 *
 *   node server/local.mjs [port]     GIFTS_ADMIN: the SHA-256 of the owner's word, as on the real one
 *
 * memoryStore does what the migration's functions do; test/gifts-server.test.js runs the same questions against both
 * (against a real Postgres when BOOSTHUB_TEST_PG says where one is).
 */
import http from "node:http";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { createHandler } from "./supabase/functions/gifts/handler.mjs";

export function memoryStore({ now = Date.now, base = () => "" } = {}) {
  const gifts = new Map();
  const codes = new Map();
  const tries = new Map();
  const files = new Map();
  const links = new Map();
  const day = () => new Date(now()).toISOString().slice(0, 10);
  const count = (who, ms) => {
    const t = tries.get(who);
    const x = t && now() - t.since < ms ? { wrong: t.wrong + 1, since: t.since } : { wrong: 1, since: now() };
    tries.set(who, x);
    return x.wrong;
  };
  const TEN = 600000;
  const fn = {
    gifts_ping: () => ({ gifts: gifts.size }),
    gifts_redeem({ p_hash, p_account }) {
      const t = tries.get(p_account);
      if (t && now() - t.since < TEN && t.wrong >= 5) return { ok: false, why: "slow", wait: Math.ceil((t.since + TEN - now()) / 1000) };
      const c = codes.get(p_hash);
      if (!c) {
        if (count("*", 60000) > 200) return { ok: false, why: "slow", wait: 60 };
        count(p_account, TEN);
        return { ok: false, why: "wrong" };
      }
      if (c.off) return { ok: false, why: "off" };
      if (c.by.has(p_account)) return { ok: true, fresh: false, gift: c.gift };
      if (c.by.size >= c.uses) return { ok: false, why: c.uses === 1 ? "used" : "full" };
      if (c.ends && c.ends < day()) return { ok: false, why: "ended" };
      if ([...codes.values()].some((x) => x.by.has(p_account) && x.gift === c.gift && !x.off)) return { ok: true, spare: true, gift: c.gift };
      c.by.set(p_account, { on: day(), fetched: 0 });
      return { ok: true, fresh: true, gift: c.gift };
    },
    gifts_mine({ p_account, p_gift }) {
      const mine = [...codes.values()].filter((c) => c.by.has(p_account) && !c.off && (!p_gift || c.gift === p_gift));
      for (const c of mine) c.by.get(p_account).fetched++;
      return [...new Set(mine.map((c) => c.gift))].map((g) => gifts.get(g));
    },
    gifts_put: ({ p_id, p_file, p_size, p_sha256, p_key }) => (gifts.set(p_id, { id: p_id, file: p_file, size: p_size, sha256: p_sha256, key: p_key }), { id: p_id }),
    gifts_add({ p_gift, p_label, p_ends, p_hashes, p_uses = 1 }) {
      if (!gifts.has(p_gift)) return { ok: false, why: "gift" };
      const fresh = p_hashes.filter((h) => !codes.has(h));
      for (const h of fresh) codes.set(h, { hash: h, gift: p_gift, label: p_label, made: day(), ends: p_ends, off: false, uses: p_uses, by: new Map() });
      return { ok: true, added: fresh.length };
    },
    gifts_switch({ p_hashes, p_off }) {
      const list = p_hashes.filter((h) => codes.has(h));
      for (const h of list) codes.get(h).off = p_off;
      return { changed: list.length };
    },
    gifts_list: () => ({ gifts: [...gifts.values()].map(({ id, size, sha256 }) => ({ id, size, sha256 })), codes: [...codes.values()].map(({ by, ...c }) => ({ ...c, taken: by.size, used: by.size >= c.uses, used_on: [...by.values()].map((x) => x.on).sort().pop() || null, fetched: Math.max(0, ...[...by.values()].map((x) => x.fetched)) })) }),
  };
  const link = (file, put) => {
    const t = randomBytes(12).toString("hex");
    links.set(t, { file, put });
    return `${base()}/files/${t}`;
  };
  return {
    rpc: async (name, args) => fn[name](args),
    link: async (file) => link(file, false),
    upload: async (file) => link(file, true),
    codes,
    files,
    links,
  };
}

/** @returns {Promise<{ url: string, store: any, close: () => Promise<void> }>} */
export async function serve({ port = 0, store, files = new Map(), links = new Map(), admin, sleep, log } = {}) {
  let base = "";
  const mine = store || memoryStore({ base: () => base });
  const handle = createHandler(mine, { admin, sleep, log });
  const server = http.createServer(async (req, res) => {
    const parts = [];
    for await (const p of req) parts.push(p);
    const body = Buffer.concat(parts);
    const at = /^\/files\/(\w+)$/.exec(req.url || "");
    if (at) {
      const l = (mine.links || links).get(at[1]);
      const box = mine.files || files;
      if (l && l.put && req.method === "PUT") return box.set(l.file, body), res.end("{}");
      const data = l && !l.put && req.method === "GET" ? box.get(l.file) : null;
      res.statusCode = data ? 200 : 404;
      return res.end(data || "");
    }
    const r = await handle(new Request("http://local/", { method: req.method, headers: Object.entries(req.headers).filter(([, v]) => typeof v === "string"), body: req.method === "POST" ? body : undefined }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(await r.text());
  });
  await new Promise((done) => server.listen(port, "127.0.0.1", () => done(null)));
  base = `http://127.0.0.1:${server.address().port}`;
  return { url: base + "/", store: mine, close: () => new Promise((done) => (server.closeAllConnections(), server.close(() => done()))) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = await serve({ port: Number(process.argv[2]) || 8788, admin: process.env.GIFTS_ADMIN });
  console.log(`the decal codes' server for tests: ${s.url}`);
}
