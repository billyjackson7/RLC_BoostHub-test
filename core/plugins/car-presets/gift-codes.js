"use strict";

/**
 * What the codes for special decals are made of: the code itself, the account it is redeemed for, and what only that
 * account can open. Used by the app (gifts.js) and by the owner's script (scripts/decal-codes.js); the server speaks the
 * same with its own words (server/supabase/functions/gifts/handler.mjs). docs/DECAL-CODES.md explains the whole.
 *
 *   A CODE       BHD-XXXX-XXXX-XXXX-XXXX-XXXX: 19 random letters (94 bits) and one that shows a typing mistake
 *   AN ACCOUNT   16 random bytes, made on this PC with the first code. Its key (P-256) comes out of them, and the server
 *                only ever sees the public half. There is no name, no mail address, nothing to sign in to.
 *   ITS WORD     BHR- and 28 letters: the same 16 bytes to write down. With it a gift comes back on another PC.
 *   A BOX        what one account alone can open: [65 bytes a key made for this box][12 iv][sealed][16 tag], AES-256-GCM
 *                with HKDF-SHA256(ECDH, salt = both public keys)
 */

const crypto = require("crypto");
const access = require("../../boot/access");

const CODE = "BHD";
const WORD = "BHR";
const N = BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");
const BOX = Buffer.from("boosthub-gift-box-1");
const BASE = BigInt(access.LETTERS.length);

const sha256 = (/** @type {any} */ b) => crypto.createHash("sha256").update(b).digest();
const groups = (s) => s.match(/.{1,4}/g).join("-");
/** as it was typed or pasted, without what stands between the letters */
const bare = (v) => access.clean(v).replace(/[^A-Z0-9]/g, "");
/** letters that belong to these letters, so a typing mistake is seen here and not at the server */
const check = (kind, body, n) => [...sha256(`boosthub-gift-${kind}:${body}`).subarray(0, n)].map((b) => access.LETTERS[b % access.LETTERS.length]).join("");

/** a new code */
function newCode() {
  const body = access.letters(19);
  return `${CODE}-${groups(body + check(CODE, body, 1))}`;
}
/** what was typed: { kind: "code" | "word", text } | { kind: "typo" } (the right start, but a mistake in it) | { kind: "none" } */
function readText(v) {
  const s = bare(v);
  for (const [kind, start, long, tail] of /** @type {[string, string, number, number][]} */ ([["code", CODE, 20, 1], ["word", WORD, 28, 2]])) {
    if (!s.startsWith(start)) continue;
    const body = s.slice(start.length);
    const main = body.slice(0, long - tail);
    if (body.length !== long || [...body].some((c) => !access.LETTERS.includes(c)) || check(start, main, tail) !== body.slice(long - tail)) return { kind: "typo" };
    return { kind, text: `${start}-${groups(body)}` };
  }
  return { kind: "none" };
}
/** the code or word in a longer text (a message somebody copied whole); "" when there is none */
function inText(v) {
  // a decal or drop, the recovery word, a friend's code (coop/code.js), a code for a version (boot/access.js)
  const m = /\b(?:BHD(?:[\s-]*[A-Z0-9]{4}){5}|BHR(?:[\s-]*[A-Z0-9]{4}){7}|BH-A[A-Z2-7]{3}(?:-[A-Z2-7]{4}){6}-[A-Z2-7]|BH-[A-Z0-9]{1,6}(?:-[A-Z0-9]{4}){4})\b/i.exec(String(v || "").slice(0, 2000));
  return m ? m[0] : "";
}
/** what the server keeps of a code */
const hashOf = (code) => sha256("boosthub-gift-code-1:" + bare(code)).toString("hex");

/** the account's 16 bytes as its word, and back (null: no word) */
function wordOf(secret) {
  let n = BigInt("0x" + secret.toString("hex"));
  let s = "";
  for (let i = 0; i < 26; i++) (s = access.LETTERS[Number(n % BASE)] + s), (n /= BASE);
  return `${WORD}-${groups(s + check(WORD, s, 2))}`;
}
function secretOf(word) {
  const r = readText(word);
  if (r.kind !== "word") return null;
  let n = 0n;
  for (const c of bare(r.text).slice(3, 29)) n = n * BASE + BigInt(access.LETTERS.indexOf(c));
  return n >> 128n ? null : Buffer.from(n.toString(16).padStart(32, "0"), "hex");
}

/** the account behind the 16 bytes: { id, pub, open(box) } */
function account(secret) {
  if (!Buffer.isBuffer(secret) || secret.length !== 16) throw new Error("no account");
  const long = BigInt("0x" + Buffer.from(crypto.hkdfSync("sha256", secret, "", "boosthub-gift-account-1", 48)).toString("hex"));
  const own = crypto.createECDH("prime256v1");
  own.setPrivateKey(Buffer.from(((long % (N - 1n)) + 1n).toString(16).padStart(64, "0"), "hex"));
  const pub = own.getPublicKey();
  return {
    pub: pub.toString("base64url"),
    /** what the server and this PC call it */
    id: accountId(pub),
    /** what is in a box for this account; null: not for it, or damaged */
    open(box) {
      try {
        const b = Buffer.from(String(box), "base64url");
        const eph = b.subarray(0, 65);
        const d = crypto.createDecipheriv("aes-256-gcm", boxKey(own.computeSecret(eph), eph, pub), b.subarray(65, 77), { authTagLength: 16 });
        d.setAAD(BOX);
        d.setAuthTag(b.subarray(b.length - 16));
        return Buffer.concat([d.update(b.subarray(77, b.length - 16)), d.final()]);
      } catch (e) {
        return null;
      }
    },
  };
}
const accountId = (pub) => sha256(pub).toString("hex");
const boxKey = (shared, eph, pub) => Buffer.from(crypto.hkdfSync("sha256", shared, Buffer.concat([eph, pub]), BOX, 32));

/** a box for an account, by its public key */
function boxFor(pub, data) {
  const to = Buffer.from(pub, "base64url");
  const eph = crypto.createECDH("prime256v1");
  eph.generateKeys();
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", boxKey(eph.computeSecret(to), eph.getPublicKey(), to), iv);
  c.setAAD(BOX);
  const out = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([eph.getPublicKey(), iv, out, c.getAuthTag()]).toString("base64url");
}

module.exports = { newCode, readText, inText, hashOf, wordOf, secretOf, account, boxFor };
