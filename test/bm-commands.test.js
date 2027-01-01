"use strict";

// Every command a plugin sends to Rocket League has to be one the core lets through and one our BakkesMod plugin
// knows. The goals on the decals (live-numbers) were missing in the first list, and a stand-in hid it in the tests.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const { COMMANDS } = require("../core/plugins/car-presets/bm-link");

/** the commands written out in the core: bm.send("name", …), link.send(dir, "name", …) */
function sent() {
  const out = new Map();
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".js"))
        for (const m of fs.readFileSync(p, "utf8").matchAll(/(?:bm|link|bakkes)\w*\??\.send\??\.?\(\s*(?:[\w.]+\s*,\s*)?"([a-z-]+)"/g)) out.set(m[1], path.relative(ROOT, p));
    }
  };
  walk(path.join(ROOT, "core"));
  return out;
}

test("every command sent to Rocket League is allowed by the link and known to our plugin", () => {
  const dll = new Set([...fs.readFileSync(path.join(ROOT, "bakkesmod", "src", "plugin.cpp"), "utf8").matchAll(/cmd == "([a-z-]+)"/g)].map((m) => m[1]));
  const all = sent();
  assert.ok(all.size > 25, "the commands are found in the code: " + all.size);
  assert.ok(all.has("live-numbers"));
  for (const [cmd, file] of all) {
    assert.ok(COMMANDS.includes(cmd), `${cmd} (${file}) is missing in COMMANDS of bm-link.js`);
    assert.ok(dll.has(cmd), `${cmd} (${file}) is not in bakkesmod/src/plugin.cpp`);
  }
  assert.equal(new Set(COMMANDS).size, COMMANDS.length, "no command twice");
});
