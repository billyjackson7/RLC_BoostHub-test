"use strict";

/**
 * A special decal as one file (.bhg), signed by us and sealed. It carries shader text that our plugin compiles inside
 * Rocket League, so the app opens nothing that was not signed with a key it knows (gifts.json).
 *
 *   "BHGIFT1\n" | uint32 length of the list | 64 bytes signature | the list, sealed | the files, sealed
 *
 * The signature (Ed25519) is over the head and the sealed list. The list says of every file how long it is and its
 * SHA-256, so it covers the files too, and one can be read without the others: a list of decals needs the small
 * picture, not 20 MB of maps.
 *
 *   the list: { v: 1, id: 16 hex, kind: "design" | "still" | "drop", name, body, hash: 20 hex (wraps.js), made,
 *               files: [{ name, size, sha256, at, long }] }        at, long: where it lies behind the list, packed (brotli)
 *   kind "drop" is no decal but a drop of ours (drop.json: { v: 1, kind: "animated" | "static" }, plugin free-decals)
 *   a design has the files of its folder (decal-designs.js), a still one picture.png; both may have thumb.png, share.webp
 */

const fs = require("fs");
const zlib = require("zlib");
const crypto = require("crypto");
const { seal, unseal } = require("../../boot/access");

const MAGIC = Buffer.from("BHGIFT1\n", "latin1");
const HEAD = MAGIC.length + 4 + 64;
const LIST_MAX = 64 * 1024;
const FILE_MAX = 64 * 1024 * 1024;
const NAME = /^[\w-]{1,40}\.\w{1,8}$/;
const ID = /^[a-f0-9]{16}$/;

const sha256 = (b) => crypto.createHash("sha256").update(b).digest("hex");
const signed = (long, list) => {
  const n = Buffer.alloc(4);
  n.writeUInt32LE(long, 0);
  return Buffer.concat([MAGIC, n, list]);
};
const DER = Buffer.from("302a300506032b6570032100", "hex"); // what stands before the 32 bytes of an Ed25519 key
const publicKey = (raw) => crypto.createPublicKey({ key: Buffer.concat([DER, Buffer.from(raw, "base64")]), format: "der", type: "spki" });

/** the package of what: { id, kind, name, body, hash, made }, files: { name: Buffer }; key: 32 bytes, sign: our private key */
function build(what, files, key, sign) {
  const parts = [];
  let at = 0;
  const list = Object.entries(files).map(([name, data]) => {
    if (!NAME.test(name)) throw new Error("a file's name: " + name);
    const small = zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_LGWIN]: 24, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } });
    const part = seal(key, small, `gift:${what.id}:${name}`);
    parts.push(part);
    at += part.length;
    return { name, size: data.length, sha256: sha256(data), at: at - part.length, long: part.length };
  });
  const text = seal(key, Buffer.from(JSON.stringify({ v: 1, ...what, files: list }), "utf8"), "gift-list");
  const body = signed(text.length, text);
  return Buffer.concat([body.subarray(0, MAGIC.length + 4), crypto.sign(null, body, sign), text, ...parts]);
}

/**
 * Opens a package: { id, kind, name, body, hash, files, read(name) -> Buffer }. Throws when it is not signed by one of
 * `keys` (32 bytes as base64), when the key does not fit, or when anything in it is not as it was signed.
 */
function open(file, key, keys) {
  const fd = fs.openSync(file, "r");
  const take = (from, n) => {
    const b = Buffer.alloc(n);
    if (fs.readSync(fd, b, 0, n, from) !== n) throw new Error("the package is cut off");
    return b;
  };
  let list;
  let start;
  try {
    const head = take(0, HEAD);
    const n = head.readUInt32LE(MAGIC.length);
    if (!head.subarray(0, MAGIC.length).equals(MAGIC) || n > LIST_MAX) throw new Error("not a decal package");
    const text = take(HEAD, n);
    if (!keys.some((k) => crypto.verify(null, signed(n, text), publicKey(k), head.subarray(HEAD - 64)))) throw new Error("the package is not signed by BoostHub");
    const plain = unseal(key, text, "gift-list");
    if (!plain) throw new Error("the key does not fit the package");
    list = JSON.parse(plain.toString("utf8"));
    start = HEAD + n;
  } finally {
    fs.closeSync(fd);
  }
  if (list.v !== 1 || !ID.test(list.id) || !["design", "still", "drop"].includes(list.kind)) throw new Error("the package needs a newer BoostHub");
  const has = (name) => list.files.find((f) => f.name === name) || null;
  return {
    ...list,
    has: (name) => !!has(name),
    sizeOf: (name) => (has(name) ? has(name).size : -1),
    read(name) {
      const f = has(name);
      if (!f || f.size > FILE_MAX) throw new Error(`the package has no ${name}`);
      const h = fs.openSync(file, "r");
      const b = Buffer.alloc(f.long);
      try {
        fs.readSync(h, b, 0, f.long, start + f.at);
      } finally {
        fs.closeSync(h);
      }
      const small = unseal(key, b, `gift:${list.id}:${name}`);
      const data = small && zlib.brotliDecompressSync(small, { maxOutputLength: f.size + 1 });
      if (!data || data.length !== f.size || sha256(data) !== f.sha256) throw new Error(`${name} is damaged`);
      return data;
    },
  };
}

module.exports = { build, open, sha256, ID };
