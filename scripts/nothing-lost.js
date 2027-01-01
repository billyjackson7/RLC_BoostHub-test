"use strict";

/**
 * What a player could reach in an older version and cannot any more, by name: settings, actions, pages, screens,
 * services, what plugins listen to, and what our BakkesMod plugin knows. Run it before every release, against the last
 * public version and against the last one that was handed out: whatever it names as gone has to be gone on purpose.
 *
 *   node scripts/nothing-lost.js v0.3.0-beta.39      (any tag, branch or commit; compared with what is committed now)
 *
 * Exit code 1 when something is gone. It only reads git.
 */

const cp = require("child_process");

const KINDS = ["setting", "action", "tab", "screen", "service", "event", "game"];
const SKIP = /lang-|\/assets\/|\/packs\//;

function read(/** @type {string} */ ref) {
  const names = cp
    .execFileSync("git", ["ls-tree", "-r", "--name-only", ref, "--", "core", "bakkesmod/src"], { maxBuffer: 1 << 28 })
    .toString()
    .split("\n")
    .filter((f) => /\.(js|json|cpp|h|inl)$/.test(f) && !SKIP.test(f));
  const out = Object.fromEntries(KINDS.map((k) => [k, new Set()]));
  const all = cp.execFileSync("git", ["cat-file", "--batch"], { input: names.map((n) => `${ref}:${n}`).join("\n"), maxBuffer: 1 << 30 });
  let at = 0;
  for (const name of names) {
    const line = all.indexOf(10, at);
    const size = Number(all.toString("utf8", at, line).split(" ")[2]);
    const text = all.toString("utf8", line + 1, line + 1 + size);
    at = line + 1 + size + 1;
    const plugin = (/core\/plugins\/([^/]+)/.exec(name) || [])[1] || "core";
    const add = (/** @type {string} */ kind, /** @type {RegExp} */ re, /** @type {string} */ before = "") => {
      for (const m of text.matchAll(re)) out[kind].add(before + m.slice(1).find(Boolean));
    };
    if (/plugin\.json$/.test(name)) for (const s of JSON.parse(text).settings || []) out.setting.add(`${plugin}/${s.key}`);
    if (/\.js$/.test(name)) {
      add("action", /actions\.register\(\s*"([^"]+)"/g, plugin + ":");
      add("service", /services?\.(?:register|provide|set)\(\s*"([^"]+)"/g);
      add("tab", /(?:TAB|id)\s*[:=]\s*"([a-z-]+\.[a-z-]+)"/gi);
      add("screen", /(?:ig\.own|screens\.set)\(\s*"([^"]+)"/g);
      add("event", /events\.on\(\s*"([^"]+)"/g, plugin + " listens to ");
    }
    if (/\.(cpp|h|inl)$/.test(name)) add("game", /cmd == "([^"]+)"|registerCvar\("([^"]+)"|registerNotifier\("([^"]+)"|HookEvent\w*(?:<[^>]*>)?\("([^"]+)"/g);
  }
  return out;
}

function main() {
  const ref = process.argv[2];
  if (!ref) return void (console.log("node scripts/nothing-lost.js <tag, branch or commit>"), (process.exitCode = 2));
  const before = read(ref), now = read("HEAD");
  let gone = 0;
  for (const kind of KINDS) {
    const lost = [...before[kind]].filter((x) => !now[kind].has(x));
    gone += lost.length;
    console.log(`${kind}: ${before[kind].size} -> ${now[kind].size}${lost.length ? `, GONE: ${lost.join(", ")}` : ", nothing gone"}`);
  }
  if (gone) process.exitCode = 1;
}
if (require.main === module) main();
module.exports = { read, KINDS };
