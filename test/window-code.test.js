// @ts-check
"use strict";
// One plugin's broken window code must not take the whole core UI down: it is left out of the window script.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { windowCodeError } = require("../core/boot/window.js");
const { tempDir } = require("./fixtures/temp");

test("window code check: a redeclared name or a syntax error is caught, good code passes", () => {
  assert.equal(windowCodeError([{ name: "ok.js", code: "const a = 1; ctx.log.info(a);" }]), "");
  assert.match(windowCodeError([{ name: "dup.js", code: "const a = 1;\nconst a = 2;" }]), /^dup\.js: .*already been declared/);
  assert.match(windowCodeError([{ name: "ok.js", code: "1" }, { name: "bad.js", code: "function (" }]), /^bad\.js: /);
});

test("window code check: every built-in plugin's window code compiles", () => {
  const dir = path.join(__dirname, "..", "core", "plugins");
  for (const id of fs.readdirSync(dir)) {
    const pj = path.join(dir, id, "plugin.json");
    if (!fs.existsSync(pj)) continue;
    const m = JSON.parse(fs.readFileSync(pj, "utf8"));
    const files = (m.renderer || []).map((/** @type {string} */ f) => ({ name: `${id}/${f}`, code: fs.readFileSync(path.join(dir, id, f), "utf8") }));
    assert.equal(windowCodeError(files), "", `plugin ${id}`);
  }
});

test("window code check: no plain require in a plugin's window files (the game window has none; share through ctx)", () => {
  const root = path.join(__dirname, "..", "core", "plugins");
  const bad = [];
  for (const id of fs.readdirSync(root)) {
    const pj = path.join(root, id, "plugin.json");
    if (!fs.existsSync(pj)) continue;
    const m = JSON.parse(fs.readFileSync(pj, "utf8"));
    for (const f of m.renderer || []) {
      const code = fs.readFileSync(path.join(root, id, f), "utf8");
      code.split("\n").forEach((line, i) => {
        if (/^\s*(\/\/|\*)/.test(line)) return;
        // allowed: guarded for Node (tests), e.g. `typeof require === "function" ? require("./x") : null`
        if (/\brequire\(/.test(line) && !/typeof require/.test(line) && !/typeof require/.test(code.split("\n").slice(Math.max(0, i - 2), i).join("\n"))) bad.push(`${id}/${f}:${i + 1}: ${line.trim()}`);
      });
    }
  }
  assert.deepStrictEqual(bad, []);
});

test("window: a plugin whose folder is gone while it runs is left out, the others stay", () => {
  const { WindowLink } = require("../core/boot/window.js");
  const os = require("os");
  const dir = tempDir("rlc-win-");
  fs.writeFileSync(path.join(dir, "ui.js"), "module.exports = () => 'it-is-here';");
  fs.writeFileSync(path.join(dir, "s.css"), ".here {}");
  const rec = (/** @type {string} */ id, /** @type {string} */ d) => ({ id, dir: d, manifest: { name: id, version: "1.0.0", careers: [], renderer: ["ui.js"], styles: ["s.css"], drillStyles: ["s.css"] } });
  /** @type {string[]} */
  const said = [];
  const link = Object.assign(Object.create(WindowLink.prototype), {
    kernel: { plugins: { active: () => [rec("gone", path.join(dir, "nope")), rec("here", dir)] }, settings: { get: () => false, describe: () => [] }, version: "1", gameVersion: "1" },
    log: { warn: (/** @type {string} */ m) => said.push(m), error: (/** @type {string} */ m) => said.push(m), info() {} },
    coreDir: path.join(__dirname, "..", "core"),
    language: () => "en",
    logos: [],
    globals: ["S"],
  });
  const code = link.bundle();
  assert.match(code, /it-is-here/);
  assert.match(link.earlyStyle().css, /\.here \{\}/);
  assert.equal(link.drillStyle(), ".here {}");
  assert.ok(said.length >= 1 && said.every((m) => /"gone": left out/.test(m)), said.join("\n"));
});

test("window: a field that is drawn anew while somebody types keeps the caret (the next letter came first)", () => {
  const { keepFocus } = require("../core/renderer/dom.js");
  const field = (value, at) => ({
    value, selectionStart: at, selectionEnd: at, focused: false,
    matches: () => true, closest() { return this; }, getAttribute: () => "find", focus() { this.focused = true; this.selectionStart = this.selectionEnd = 0; },
    setSelectionRange(a, b) { [this.selectionStart, this.selectionEnd] = [a, b]; },
  });
  let now = field("br", 2);
  const root = { get activeElement() { return now; } };
  const el = { getRootNode: () => root, contains: (x) => x === now, querySelectorAll: () => [now] };
  keepFocus(el, () => (now = field("br", 0)));
  assert.deepEqual([now.focused, now.selectionStart, now.selectionEnd], [true, 2, 2]);
  // a shorter text meanwhile: never past its end; a button has no caret
  keepFocus(el, () => (now = field("b", 0)));
  assert.equal(now.selectionStart, 1);
  now = { ...field("", 0), selectionStart: undefined };
  keepFocus(el, () => (now = { ...field("", 0), setSelectionRange: () => assert.fail("no caret here") }));
});
