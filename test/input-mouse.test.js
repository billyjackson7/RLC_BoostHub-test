"use strict";

// The mouse takes over from the controller: in the hub's window by its movement, inside Rocket League (where the page's
// mouse events carry none) by the way it went.
const test = require("node:test");
const assert = require("node:assert/strict");
const { Input } = require("../core/renderer/input");

/** a running Input and what moves its mouse */
function input() {
  const heard = {};
  const was = { window: Object.getOwnPropertyDescriptor(global, "window"), navigator: Object.getOwnPropertyDescriptor(global, "navigator") };
  Object.defineProperty(global, "window", { value: { addEventListener: (type, fn) => (heard[type] = fn) }, configurable: true });
  Object.defineProperty(global, "navigator", { value: { getGamepads: () => [] }, configurable: true });
  const i = new Input({ logger: { info() {}, warn() {}, error() {} } });
  i.start();
  for (const [k, d] of Object.entries(was)) d ? Object.defineProperty(global, k, d) : delete global[k];
  const pad = () => (i.setMode("ps"), i.setPointer(false));
  pad();
  return { i, pad, move: (clientX, clientY, movementX = 0, movementY = 0) => (heard.mousemove({ clientX, clientY, movementX, movementY }), i.pointer) };
}

test("mouse: without a movement of its own it is the way since the last time that counts", () => {
  const { i, pad, move } = input();
  assert.equal(move(500, 300), false, "the first one says nothing yet");
  assert.equal(move(500, 300), false, "the page changed under a mouse that lies still");
  assert.equal(move(501, 301), false, "a table that shakes");
  assert.equal(move(510, 301), true);
  assert.equal(i.mode, "keyboard");
  pad();
  assert.equal(move(510, 301), false, "the controller keeps it");
});

test("mouse: movement and way are the same thing said twice, not twice as far", () => {
  const { move } = input();
  move(500, 300);
  assert.equal(move(502, 300, 2, 0), false, "two pixels stay two pixels");
  assert.equal(move(505, 300, 3, 0), true);
});
