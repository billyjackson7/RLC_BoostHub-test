"use strict";
// What a plugin provides has to stand in its plugin.json: the core refuses it otherwise and the plugin does not start at all.
// Its own tests run with a stand-in for the core and do not notice (2026-12-31: the garage would have been gone).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const DIR = path.join(__dirname, "../core/plugins");

test("every service a plugin provides is named in its plugin.json", () => {
  let n = 0;
  for (const id of fs.readdirSync(DIR)) {
    const file = path.join(DIR, id, "plugin.json");
    if (!fs.existsSync(file)) continue;
    const json = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    const said = json.provides || [];
    // (files of the window have services of their own there)
    const window = new Set([].concat(json.renderer || []));
    for (const f of fs.readdirSync(path.join(DIR, id)).filter((x) => x.endsWith(".js") && !window.has(x)))
      for (const m of fs.readFileSync(path.join(DIR, id, f), "utf8").matchAll(/ctx\.services\.provide\(\s*"([^"]+)"/g)) {
        n++;
        assert.ok(said.includes(m[1]), `${id}/${f} provides "${m[1]}", plugin.json does not say so`);
      }
  }
  assert.ok(n > 20, "found " + n);
});
