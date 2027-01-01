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
  const names = new Map();
  const owned = new Map(); // "account gift" -> n
  const words = new Map();
  const over = (c) => (c.ends && c.ends < day()) || (c.until && Date.parse(c.until) <= now());
  const full = (c) => c.uses !== null && c.by.size >= c.uses;
  const is = (c) => (c.off ? "off" : full(c) ? "used" : over(c) ? "ended" : "free");
  const last = (c) => [...c.by.values()].map((x) => x.on).sort().pop() || null;
  const nameOf = (id) => (names.get(id) || { name: id }).name;
  const asRow = (c) => ({ hash: c.hash, code: c.shown || null, end: c.tail || null, item: c.gift, name: nameOf(c.gift), players: c.uses ?? "unlimited", taken: c.by.size, used_on: last(c), made: c.made, until: c.until || (c.ends ? new Date(Date.parse(c.ends) + 86400000).toISOString() : null), note: c.note || "", by: c.person || null, is: is(c) });
  const left = (one, open) => {
    const mine = [...codes.values()].filter((c) => c.bot && c.made === day());
    return { one: Math.max(0, one - mine.filter((c) => c.uses === 1).length), open: Math.max(0, open - mine.filter((c) => c.uses !== 1).length) };
  };
  const tidy = () => {
    const long = new Date(now() - 45 * 86400000).toISOString();
    for (const c of codes.values()) {
      if (c.off || !((c.ends && c.ends < long.slice(0, 10)) || (c.until && c.until < long) || (full(c) && last(c) < long.slice(0, 10)))) continue;
      for (const a of c.by.keys()) owned.set(`${a} ${c.gift}`, (owned.get(`${a} ${c.gift}`) || 0) + 1);
      codes.delete(c.hash);
    }
  };
  const fn = {
    gifts_ping: () => ({ gifts: gifts.size }),
    gifts_redeem({ p_hash, p_account, p_again = [] }) {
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
      if (full(c)) return { ok: false, why: c.uses === 1 ? "used" : "full" };
      if (over(c)) return { ok: false, why: "ended" };
      if (!p_again.includes(c.gift) && (owned.has(`${p_account} ${c.gift}`) || [...codes.values()].some((x) => x.by.has(p_account) && x.gift === c.gift && !x.off))) return { ok: true, spare: true, gift: c.gift };
      c.by.set(p_account, { on: day(), fetched: 0 });
      return { ok: true, fresh: true, gift: c.gift };
    },
    gifts_mine({ p_account, p_gift }) {
      const mine = [...codes.values()].filter((c) => c.by.has(p_account) && !c.off && (!p_gift || c.gift === p_gift));
      for (const c of mine) c.by.get(p_account).fetched++;
      const old = (g) => owned.get(`${p_account} ${g}`) || 0;
      return [...gifts.keys()].map((g) => ({ ...gifts.get(g), n: mine.filter((c) => c.gift === g).length + (p_gift && p_gift !== g ? 0 : old(g)) })).filter((g) => g.n);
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
    gifts_name({ p_list }) {
      const list = p_list.filter((x) => gifts.has(x.id));
      for (const x of list) names.set(x.id, { ...x, picture: x.picture || (names.get(x.id) || {}).picture || null });
      return { named: list.length };
    },
    gifts_word: ({ p_who }) => words.get(p_who) || null,
    gifts_catalog: ({ p_one, p_open }) => ({
      left: left(p_one, p_open),
      mb: Math.ceil([...codes.values()].flatMap((c) => [...c.by.values()].filter((x) => x.on >= day().slice(0, 8) + "01").map((x) => gifts.get(c.gift).size * Math.max(1, x.fetched))).reduce((a, b) => a + b, 0) / 1e6),
      items: [...gifts.values()]
        .map((g) => {
          const mine = [...codes.values()].filter((c) => c.gift === g.id);
          const n = names.get(g.id) || { name: g.id, kind: "design" };
          const good = mine.filter((c) => is(c) === "free");
          const gone = [...owned].filter(([k]) => k.endsWith(" " + g.id)).reduce((a, [, x]) => a + x, 0);
          return { id: g.id, kind: n.kind, name: n.name, about: n.about || "", cars: n.cars || [], everybody: !!n.everybody, picture: n.picture || null, size: g.size, players: mine.reduce((a, c) => a + c.by.size, 0) + gone, free: good.filter((c) => c.uses === 1).length, many: good.filter((c) => c.uses !== 1).length };
        })
        .sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1)),
    }),
    gifts_picture: ({ p_gift }) => (names.get(p_gift) || {}).picture || null,
    gifts_look: ({ p_hashes }) => p_hashes.filter((h) => codes.has(h)).map((h) => asRow(codes.get(h))),
    gifts_bot_make({ p_gift, p_codes, p_uses, p_until, p_note, p_by, p_by_name, p_one, p_open }) {
      if (!gifts.has(p_gift)) return { ok: false, why: "item" };
      const can = left(p_one, p_open);
      if (p_codes.length > (p_uses === 1 ? can.one : can.open)) return { ok: false, why: "enough", left: can };
      for (const x of p_codes) codes.set(x.hash, { hash: x.hash, gift: p_gift, label: "neve", made: day(), ends: null, until: p_until, off: false, uses: p_uses, by: new Map(), bot: true, at: now(), shown: x.shown, tail: x.tail, note: p_note, person: { id: p_by, name: p_by_name } });
      tidy();
      return { ok: true, item: { id: p_gift, name: nameOf(p_gift) }, left: left(p_one, p_open) };
    },
    gifts_bot_list: ({ p_live, p_gift, p_by, p_max }) => [...codes.values()].filter((c) => c.bot && (!p_gift || c.gift === p_gift) && (!p_by || c.person.id === p_by) && (!p_live || is(c) === "free")).sort((a, b) => b.at - a.at || (a.hash < b.hash ? -1 : 1)).slice(0, p_max).map(asRow),
    gifts_list: () => ({ gifts: [...gifts.values()].map(({ id, size, sha256 }) => ({ id, size, sha256 })), codes: [...codes.values()].map(({ by, ...c }) => ({ ...c, taken: by.size, used: full({ ...c, by }), used_on: [...by.values()].map((x) => x.on).sort().pop() || null, fetched: Math.max(0, ...[...by.values()].map((x) => x.fetched)) })) }),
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
    words,
    files,
    links,
  };
}

/** @returns {Promise<{ url: string, store: any, close: () => Promise<void> }>} */
export async function serve({ port = 0, store, files = new Map(), links = new Map(), admin, bot, sleep, log } = {}) {
  let base = "";
  const mine = store || memoryStore({ base: () => base });
  const handle = createHandler(mine, { admin, bot, sleep, log });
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
  const s = await serve({ port: Number(process.argv[2]) || 8788, admin: process.env.GIFTS_ADMIN, bot: process.env.GIFTS_BOT });
  console.log(`the decal codes' server for tests: ${s.url}`);
}
