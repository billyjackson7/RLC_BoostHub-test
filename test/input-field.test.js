"use strict";

// Up and down lead out of a field of one line (the Wiki's search was a trap for whoever plays with the keys).

const test = require("node:test");
const assert = require("node:assert/strict");
const { Input } = require("../core/renderer/input");

/** presses a key in a field, in the browser's order: the window first, then the field's own listeners @param {any} field @param {string} key @param {any} [more] */
function press(field, key, more = {}) {
  const i = new Input({ logger: { info() {}, warn() {}, error() {} } });
  const went = /** @type {string[]} */ ([]);
  i.onAction((/** @type {string} */ a, /** @type {string} */ source) => (went.push(`${a}:${source}`), true));
  const own = field.own ? [field.own] : [];
  const el = { tagName: "INPUT", type: "text", ...field, addEventListener: (/** @type {string} */ _, /** @type {any} */ f) => own.push(f) };
  const e = /** @type {any} */ ({ isTrusted: true, key, target: el, composedPath: () => [el], defaultPrevented: false, stopPropagation() {}, preventDefault() { this.defaultPrevented = true; }, ...more });
  i.onKey(e);
  for (const f of own) f(e);
  return { went, kept: !e.defaultPrevented };
}

test("field: up and down lead out of a field of one line, everything else stays in it", () => {
  for (const type of ["text", "search", ""]) assert.deepEqual(press({ type }, "ArrowDown"), { went: ["down:keyboard"], kept: false }, type);
  assert.deepEqual(press({}, "ArrowUp").went, ["up:keyboard"]);
  for (const key of ["ArrowLeft", "ArrowRight", "q", "1", "Enter"]) assert.deepEqual(press({}, key), { went: [], kept: true }, key);
});

test("field: up and down stay where they mean something", () => {
  for (const f of [{ tagName: "TEXTAREA" }, { type: "number" }, { type: "date" }, { list: {} }, { tagName: "DIV", isContentEditable: true }]) assert.deepEqual(press(f, "ArrowDown"), { went: [], kept: true }, JSON.stringify(f));
  assert.deepEqual(press({}, "ArrowDown", { shiftKey: true }).went, []);
  assert.deepEqual(press({}, "ArrowDown", { isComposing: true }).went, [], "choosing a character");
  assert.deepEqual(press({ own: (/** @type {any} */ e) => e.preventDefault() }, "ArrowDown").went, [], "the field has used it");
});
