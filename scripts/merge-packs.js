"use strict";

/**
 * Settles merge conflicts in the language packs (core/plugins/lang-<code>/<code>.json) without losing a line: both sides'
 * new and changed texts are kept. Run it while `git merge` waits with conflicts:
 *
 *   node scripts/merge-packs.js
 *
 * A text both sides changed differently stays as on the current branch and is listed. A text only one side took out is
 * taken out, unless the other side changed it. The packs are written, not added: look, then `git add` them.
 */
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });

/** three versions of one flat map into one @returns {{ out: Record<string, any>, both: string[] }} */
function mergeMap(base, ours, theirs) {
  const out = {};
  const both = [];
  // (the side with more texts gives the order, so that the difference stays small)
  const [first, then] = Object.keys(theirs).length > Object.keys(ours).length ? [theirs, ours] : [ours, theirs];
  for (const k of new Set([...Object.keys(first), ...Object.keys(then)])) {
    const b = base[k], o = ours[k], t = theirs[k];
    let v = o;
    if (o === b) v = t;
    else if (t !== b && t !== o) {
      both.push(k);
      v = o === undefined ? t : o;
    }
    if (v !== undefined) out[k] = v;
  }
  return { out, both };
}

function mergePack(base, ours, theirs) {
  const pack = { ...ours };
  const both = [];
  for (const part of ["game", "core"]) {
    const m = mergeMap(base[part] || {}, ours[part] || {}, theirs[part] || {});
    pack[part] = m.out;
    both.push(...m.both);
  }
  return { pack, both };
}

function main() {
  const files = git("diff", "--name-only", "--diff-filter=U").split("\n").filter((f) => /lang-(\w+)\/\1\.json$/.test(f));
  if (!files.length) return console.log("no language pack is in conflict");
  for (const f of files) {
    const [base, ours, theirs] = [1, 2, 3].map((n) => JSON.parse(git("show", `:${n}:${f}`)));
    const { pack, both } = mergePack(base, ours, theirs);
    fs.writeFileSync(path.join(ROOT, f), JSON.stringify(pack, null, 1) + "\n");
    const n = (/** @type {any} */ p) => Object.keys(p.core || {}).length;
    console.log(`${f}: ours ${n(ours)}, theirs ${n(theirs)}, together ${n(pack)}`);
    for (const k of both) console.log(`  changed on both sides, ours kept: ${JSON.stringify(k).slice(0, 100)}`);
  }
}

module.exports = { mergeMap, mergePack };
if (require.main === module) main();
