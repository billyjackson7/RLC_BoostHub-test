/**
 * The server for the decal codes: one address, questions and answers as JSON. It knows nothing of who runs it: what it
 * needs comes in as `store` (supabase.mjs there, server/local.mjs here), so it can move without a change in the app.
 *
 *   POST { v: 1, do: "redeem", account, code }     account: the player's public key (P-256, 65 bytes, base64url)
 *        { v: 1, do: "mine", account }             what the account owns
 *        { v: 1, do: "ping" }
 *     -> { v: 1, ok: true, box }                   box: only this account can open it (gift-codes.js), so nobody has to
 *                                                  prove who they are: { fresh, spare, gifts: [{ id, key, size, sha256, url }] }
 *        { v: 1, ok: false, why, wait? }           wrong, used, full, off, ended, slow (wait: seconds), old, bad, trouble
 *
 *   for the owner, with the header x-boosthub-admin (only its SHA-256 is known here):
 *        { do: "admin.upload", file } -> { url }   where the package goes (PUT)
 *        { do: "admin.put", id, file, size, sha256, key }, { do: "admin.add", gift, label, ends, uses, hashes },
 *        { do: "admin.switch", hashes, off }, { do: "admin.list" }
 *
 * Nothing about a question is ever logged: no code, no account, no address.
 *
 * store: { rpc(name, args), link(file) -> url to fetch it, upload(file) -> url to put it }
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
const DAY = /^\d{4}-\d\d-\d\d$/;

/** @param {any} store @param {{ admin?: string, sleep?: (ms: number) => Promise<any>, log?: (text: string) => void }} [o] admin: the SHA-256 of the owner's word */
export function createHandler(store, o = {}) {
  const sleep = o.sleep || ((ms) => new Promise((done) => setTimeout(done, ms)));
  const log = o.log || ((t) => console.error(t));
  const say = (body, status = 200) => new Response(JSON.stringify({ v: 1, ...body }), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  const no = (why, more) => say({ ok: false, why, ...more });

  /** the decals with a link to each; one without a link is theirs all the same and is fetched another time */
  async function boxed(pub, list, more) {
    const gifts = await Promise.all(list.map(async (g) => ({ id: g.id, key: g.key, size: g.size, sha256: g.sha256, url: await store.link(g.file).catch(() => null) })));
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
    const r = await store.rpc("gifts_redeem", { p_hash: await sha256("boosthub-gift-code-1:" + code), p_account: account });
    if (!r.ok) {
      if (r.why === "wrong" || r.why === "slow") await sleep(1000);
      return no(r.why, r.wait ? { wait: Number(r.wait) } : {});
    }
    return boxed(pub, await store.rpc("gifts_mine", { p_account: account, p_gift: r.gift }), { fresh: !!r.fresh, spare: !!r.spare });
  }

  async function owner(q) {
    if (q.do === "admin.list") return say({ ok: true, ...(await store.rpc("gifts_list", {})) });
    if (q.do === "admin.upload" && FILE.test(q.file)) return say({ ok: true, url: await store.upload(q.file) });
    if (q.do === "admin.put" && ID.test(q.id) && FILE.test(q.file) && Number.isInteger(q.size) && HASH.test(q.sha256) && typeof q.key === "string") return say({ ok: true, ...(await store.rpc("gifts_put", { p_id: q.id, p_file: q.file, p_size: q.size, p_sha256: q.sha256, p_key: q.key })) });
    const hashes = Array.isArray(q.hashes) && q.hashes.length && q.hashes.length <= 1000 && q.hashes.every((h) => HASH.test(h));
    if (q.do === "admin.add" && hashes && ID.test(q.gift) && (q.ends == null || DAY.test(q.ends)) && (q.uses == null || (Number.isInteger(q.uses) && q.uses >= 1 && q.uses <= 100000))) return say(await store.rpc("gifts_add", { p_gift: q.gift, p_label: String(q.label || "").slice(0, 60), p_ends: q.ends || null, p_hashes: q.hashes, p_uses: q.uses || 1 }));
    if (q.do === "admin.switch" && hashes && typeof q.off === "boolean") return say({ ok: true, ...(await store.rpc("gifts_switch", { p_hashes: q.hashes, p_off: q.off })) });
    return no("bad");
  }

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
      if (!q.do.startsWith("admin.")) return await player(q);
      // hashes are compared, so the time it takes says nothing about the word
      const word = req.headers.get("x-boosthub-admin") || "";
      if (!o.admin || !HASH.test(o.admin) || (await sha256(word)) !== o.admin) {
        await sleep(1000);
        return say({ ok: false, why: "admin" }, 403);
      }
      return await owner(q);
    } catch (e) {
      log(`gifts: ${q.do.slice(0, 20)}: ${(e && e.message) || e}`);
      return say({ ok: false, why: "trouble" }, 500);
    }
  };
}
