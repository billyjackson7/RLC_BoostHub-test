/**
 * The server for the decal codes: one address, questions and answers as JSON. It knows nothing of who runs it: what it
 * needs comes in as `store` (supabase.mjs there, server/local.mjs here), so it can move without a change in the app.
 *
 *   POST { v: 1, do: "redeem", account, code, again? }   account: the player's public key (P-256, 65 bytes, base64url);
 *                                                  again: the drops they have (ids): another code for one brings one more
 *        { v: 1, do: "mine", account }             what the account owns
 *        { v: 1, do: "ping" }
 *     -> { v: 1, ok: true, box }                   box: only this account can open it (gift-codes.js), so nobody has to
 *                                                  prove who they are: { fresh, spare, gifts: [{ id, key, size, sha256, url, n }] } (n: codes that brought it)
 *        { v: 1, ok: false, why, wait? }           wrong, used, full, off, ended, slow (wait: seconds), old, bad, trouble
 *
 *   for the owner, with the header x-boosthub-admin (only its SHA-256 is known here):
 *        { do: "admin.upload", file } -> { url }   where the package goes (PUT)
 *        { do: "admin.put", id, file, size, sha256, key }, { do: "admin.add", gift, label, ends, uses, hashes },
 *        { do: "admin.switch", hashes, off }, { do: "admin.list" }
 *
 *        { do: "admin.name", list: [{ id, name, kind, about?, cars?, everybody?, picture? }] }   what the bot shows of them
 *
 *   for our Discord bot, with the header x-boosthub-bot (a word of its own, only its SHA-256 is known here): bot.catalog,
 *   bot.picture, bot.make, bot.list, bot.look, bot.switch, as docs/CODES-BOT.md describes them. It makes at most BOT_DAY codes a
 *   day; packages, keys and names it cannot touch.
 *
 * Nothing about a question is ever logged: no code, no account, no address.
 *
 * store: { rpc(name, args), link(file) -> url to fetch it, upload(file) -> url to put it, elsewhere: the packages come from
 * another place than the server, so what players download costs it nothing }
 */

const MAX = 256 * 1024;
const text = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha256 = async (v) => hex(await crypto.subtle.digest("SHA-256", typeof v === "string" ? text.encode(v) : v));
const join = (...list) => {
  const out = new Uint8Array(list.reduce((n, x) => n + x.byteLength, 0));
  let at = 0;
  for (const x of list) out.set(new Uint8Array(x), at), (at += x.byteLength);
  return out;
};
const from64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const to64 = (b) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const EC = { name: "ECDH", namedCurve: "P-256" };
const BOX = text.encode("boosthub-gift-box-1");
/** a box only the owner of this public key can open: the same as boxFor in gift-codes.js */
async function boxFor(pub, value) {
  const to = await crypto.subtle.importKey("raw", pub, EC, false, []);
  const own = await crypto.subtle.generateKey(EC, true, ["deriveBits"]);
  const eph = new Uint8Array(await crypto.subtle.exportKey("raw", own.publicKey));
  const shared = await crypto.subtle.importKey("raw", await crypto.subtle.deriveBits({ name: "ECDH", public: to }, own.privateKey, 256), "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: join(eph, pub), info: BOX }, shared, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return to64(join(eph, iv, await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: BOX }, key, text.encode(JSON.stringify(value)))));
}

const HASH = /^[a-f0-9]{64}$/;
const ID = /^[a-f0-9]{16}$/;
const FILE = /^[a-f0-9-]{16,60}\.bhg$/;
const CODE = /^BHD[2-9A-HJKMNP-Z]{20}$/;
const PICTURE = /^[a-f0-9]{16}-[a-f0-9]{12}\.(jpg|png|webp)$/;
/** the most codes the bot makes in a day, and in one question: for one player, and open ones (for more than one) */
export const BOT_DAY = { one: 200, open: 10 };
const BOT_ONCE = { one: 25, open: 5 };
/** MB a month the free plan sends (docs/DECAL-CODES.md, "What it costs") */
const TRAFFIC = 5000;
/** what the bot shows first; a kind that is not here gets a group of its own */
const GROUPS = { design: ["decals", "Decals"], still: ["decals", "Decals"], drop: ["drops", "Drops"], explosion: ["explosions", "Goal Explosions"] };

const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
/** the letter that shows a typing mistake: the same as in gift-codes.js */
const lastLetter = async (body) => LETTERS[parseInt((await sha256("boosthub-gift-BHD:" + body)).slice(0, 2), 16) % LETTERS.length];
const written = (bare) => "BHD-" + bare.slice(3).match(/.{4}/g).join("-");
const hashOf = (bare) => sha256("boosthub-gift-code-1:" + bare);
async function newCode() {
  let body = "";
  // 248 is 8 x 31: above it some letters would come more often
  while (body.length < 19) for (const b of crypto.getRandomValues(new Uint8Array(24))) if (b < 248 && body.length < 19) body += LETTERS[b % 31];
  return "BHD" + body + (await lastLetter(body));
}
/** every code in a text, each once and in its order, and how many look like one but have a mistake */
async function codesIn(v) {
  const list = new Set();
  let rest = "";
  let at = 0;
  const s = v.replace(/[\u2010-\u2015\u2212]/g, "-").toUpperCase();
  for (const m of s.matchAll(/\bBHD(?:[ \t-]*[2-9A-HJKMNP-Z]){20}(?![A-Z0-9])/g)) {
    const bare = m[0].replace(/[^A-Z0-9]/g, "");
    if ((await lastLetter(bare.slice(3, 22))) !== bare[22]) continue;
    list.add(bare);
    rest += s.slice(at, m.index) + " ";
    at = m.index + m[0].length;
  }
  return { list: [...list], typos: ((rest + s.slice(at)).match(/\bBHD[ \t]*-[ \t]*[A-Z0-9]/g) || []).length };
}
const DAY = /^\d{4}-\d\d-\d\d$/;

/** @param {any} store @param {{ admin?: string, bot?: string, sleep?: (ms: number) => Promise<any>, log?: (text: string) => void, now?: () => number }} [o] admin, bot: the SHA-256 of the owner's word and of the bot's; without them those in gifts.words count */
export function createHandler(store, o = {}) {
  const sleep = o.sleep || ((ms) => new Promise((done) => setTimeout(done, ms)));
  const log = o.log || ((t) => console.error(t));
  const now = o.now || Date.now;
  const say = (body, status = 200) => new Response(JSON.stringify({ v: 1, ...body }), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  const no = (why, more) => say({ ok: false, why, ...more });

  /** the decals with a link to each; one without a link is theirs all the same and is fetched another time */
  async function boxed(pub, list, more) {
    const gifts = await Promise.all(list.map(async (g) => ({ id: g.id, key: g.key, size: g.size, sha256: g.sha256, n: Number(g.n) || 1, url: await store.link(g.file).catch(() => null) })));
    return say({ ok: true, box: await boxFor(pub, { ...more, gifts }) });
  }

  async function player(q) {
    if (q.do === "ping") return say({ ok: true, ...(await store.rpc("gifts_ping", {})) });
    if (q.do !== "redeem" && q.do !== "mine") return no("old");
    const pub = typeof q.account === "string" && /^[\w-]{87}$/.test(q.account) ? from64(q.account) : null;
    // is it a point of the curve? (importKey says so)
    if (!pub || !(await crypto.subtle.importKey("raw", pub, EC, false, []).catch(() => null))) return no("bad");
    const account = await sha256(pub);
    if (q.do === "mine") return boxed(pub, await store.rpc("gifts_mine", { p_account: account, p_gift: null }), {});
    const code = String(q.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!CODE.test(code)) return no("bad");
    const again = Array.isArray(q.again) ? q.again.filter((x) => typeof x === "string" && ID.test(x)).slice(0, 200) : [];
    const r = await store.rpc("gifts_redeem", { p_hash: await sha256("boosthub-gift-code-1:" + code), p_account: account, ...(again.length ? { p_again: again } : {}) });
    if (!r.ok) {
      if (r.why === "wrong" || r.why === "slow") await sleep(1000);
      return no(r.why, r.wait ? { wait: Number(r.wait) } : {});
    }
    return boxed(pub, await store.rpc("gifts_mine", { p_account: account, p_gift: r.gift }), { fresh: !!r.fresh, spare: !!r.spare });
  }

  const named = (x) =>
    x && ID.test(x.id) && typeof x.name === "string" && x.name.length >= 1 && x.name.length <= 60 && typeof x.kind === "string" && /^[a-z]{3,20}$/.test(x.kind) &&
    (x.about == null || (typeof x.about === "string" && x.about.length <= 200)) && (x.cars == null || (Array.isArray(x.cars) && x.cars.length <= 50 && x.cars.every((c) => typeof c === "string" && c.length <= 40))) &&
    (x.everybody == null || typeof x.everybody === "boolean") && (x.picture == null || PICTURE.test(x.picture));

  async function owner(q) {
    if (q.do === "admin.list") return say({ ok: true, ...(await store.rpc("gifts_list", {})) });
    if (q.do === "admin.upload" && (FILE.test(q.file) || PICTURE.test(q.file))) return say({ ok: true, url: await store.upload(q.file) });
    if (q.do === "admin.put" && ID.test(q.id) && FILE.test(q.file) && Number.isInteger(q.size) && HASH.test(q.sha256) && typeof q.key === "string") return say({ ok: true, ...(await store.rpc("gifts_put", { p_id: q.id, p_file: q.file, p_size: q.size, p_sha256: q.sha256, p_key: q.key })) });
    const hashes = Array.isArray(q.hashes) && q.hashes.length && q.hashes.length <= 1000 && q.hashes.every((h) => HASH.test(h));
    if (q.do === "admin.add" && hashes && ID.test(q.gift) && (q.ends == null || DAY.test(q.ends)) && (q.uses == null || (Number.isInteger(q.uses) && q.uses >= 1 && q.uses <= 100000))) return say(await store.rpc("gifts_add", { p_gift: q.gift, p_label: String(q.label || "").slice(0, 60), p_ends: q.ends || null, p_hashes: q.hashes, p_uses: q.uses || 1 }));
    if (q.do === "admin.switch" && hashes && typeof q.off === "boolean") return say({ ok: true, ...(await store.rpc("gifts_switch", { p_hashes: q.hashes, p_off: q.off })) });
    if (q.do === "admin.name" && Array.isArray(q.list) && q.list.length && q.list.length <= 500 && q.list.every(named))
      return say({ ok: true, ...(await store.rpc("gifts_name", { p_list: q.list.map(({ id, name, kind, about = "", cars = [], everybody = false, picture = null }) => ({ id, name, kind, about, cars, everybody, picture })) })) });
    return no("bad");
  }

  async function bot(q) {
    const whole = (n, from, to) => Number.isInteger(n) && n >= from && n <= to;
    const clean = (v, n) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, n);
    const hashes = Array.isArray(q.hashes) && q.hashes.length > 0 && q.hashes.every((h) => HASH.test(h)) ? q.hashes : null;
    const text = typeof q.text === "string" && q.text.length <= 20000 ? q.text : null;

    if (q.do === "bot.catalog") {
      const r = await store.rpc("gifts_catalog", { p_one: BOT_DAY.one, p_open: BOT_DAY.open });
      const groups = new Map();
      const items = r.items.map(({ kind, ...x }) => {
        const [id, name] = Object.hasOwn(GROUPS, kind) ? GROUPS[kind] : [kind, kind[0].toUpperCase() + kind.slice(1)];
        groups.set(id, { id, name, count: (groups.get(id)?.count || 0) + 1 });
        return { ...x, kind, group: id };
      });
      const order = [...new Set(Object.values(GROUPS).map((g) => g[0]))];
      const place = (g) => (order.includes(g.id) ? order.indexOf(g.id) : order.length);
      return say({ ok: true, groups: [...groups.values()].sort((a, b) => place(a) - place(b)), items, left: r.left, once: BOT_ONCE.one, traffic: store.elsewhere ? null : { mb: Number(r.mb), of: TRAFFIC } });
    }
    if (q.do === "bot.picture" && ID.test(q.item)) {
      const file = await store.rpc("gifts_picture", { p_gift: q.item });
      if (!file) return no("item");
      return say({ ok: true, file, url: await store.link(file), type: { jpg: "image/jpeg", png: "image/png", webp: "image/webp" }[file.split(".")[1]] });
    }
    if (q.do === "bot.make") {
      const open = q.players !== 1;
      const by = q.by && /^\d{1,25}$/.test(q.by.id) ? { id: String(q.by.id), name: clean(q.by.name, 40) } : null;
      if (!ID.test(q.item) || !by || !(q.players === "unlimited" || whole(q.players, 1, 100000)) || !whole(q.count, 1, open ? BOT_ONCE.open : BOT_ONCE.one) || !(q.hours == null || whole(q.hours, 1, 8760))) return no("bad");
      const until = q.hours == null ? null : new Date(now() + q.hours * 3600000).toISOString();
      const made = await Promise.all(Array.from({ length: q.count }, newCode));
      const list = await Promise.all(made.map(async (c) => ({ hash: await hashOf(c), tail: c.slice(-4), shown: open ? written(c) : null })));
      const r = await store.rpc("gifts_bot_make", { p_gift: q.item, p_codes: list, p_uses: q.players === "unlimited" ? null : q.players, p_until: until, p_note: clean(q.note, 80), p_by: by.id, p_by_name: by.name, p_one: BOT_DAY.one, p_open: BOT_DAY.open });
      return say(r.ok ? { ...r, codes: made.map(written), players: q.players, until } : r);
    }
    if (q.do === "bot.list" && (q.item == null || ID.test(q.item)) && (q.by == null || /^\d{1,25}$/.test(q.by)) && (q.max == null || whole(q.max, 1, 100)))
      return say({ ok: true, codes: (await store.rpc("gifts_bot_list", { p_live: q.live !== false, p_gift: q.item ?? null, p_by: q.by == null ? null : String(q.by), p_max: q.max ?? 50 })).map(row) });
    if (q.do === "bot.look" && text !== null) {
      const { list, typos } = await codesIn(text);
      const few = await Promise.all(list.slice(0, 200).map(async (c) => ({ hash: await hashOf(c), end: c.slice(-4) })));
      const known = new Map((few.length ? await store.rpc("gifts_look", { p_hashes: few.map((x) => x.hash) }) : []).map((r) => [r.hash, row(r)]));
      return say({ ok: true, codes: few.map((x) => ({ is: "unknown", ...known.get(x.hash), ...x })), typos });
    }
    if (q.do === "bot.switch" && typeof q.off === "boolean" && (hashes || text !== null)) {
      const all = hashes || (await Promise.all((await codesIn(text)).list.map(hashOf)));
      if (!all.length || all.length > 20) return no("bad");
      return say({ ok: true, ...(await store.rpc("gifts_switch", { p_hashes: all, p_off: q.off })) });
    }
    return no("bad");
  }
  /** Postgres writes a time its own way */
  const row = (r) => ({ ...r, until: r.until ? new Date(r.until).toISOString() : null });

  return async function handle(/** @type {Request} */ req) {
    if (req.method !== "POST") return say({ ok: false, why: "bad" }, 405);
    let q;
    try {
      const body = await req.text();
      if (body.length > MAX) return say({ ok: false, why: "bad" }, 413);
      q = JSON.parse(body);
    } catch (e) {
      return say({ ok: false, why: "bad" }, 400);
    }
    if (!q || typeof q !== "object" || typeof q.do !== "string") return say({ ok: false, why: "bad" }, 400);
    if (q.v !== 1) return no("old");
    try {
      const byBot = q.do.startsWith("bot.");
      if (!byBot && !q.do.startsWith("admin.")) return await player(q);
      // hashes are compared, so the time it takes says nothing about the word
      const word = req.headers.get(byBot ? "x-boosthub-bot" : "x-boosthub-admin") || "";
      const right = (byBot ? o.bot : o.admin) || (await store.rpc("gifts_word", { p_who: byBot ? "bot" : "admin" }));
      if (!right || !HASH.test(right) || (await sha256(word)) !== right) {
        await sleep(1000);
        return say({ ok: false, why: "admin" }, 403);
      }
      return await (byBot ? bot(q) : owner(q));
    } catch (e) {
      log(`gifts: ${q.do.slice(0, 20)}: ${(e && e.message) || e}`);
      return say({ ok: false, why: "trouble" }, 500);
    }
  };
}
