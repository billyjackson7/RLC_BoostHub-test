"use strict";

/** The clip player (core/plugins/clips/ui.js): a film whose page went while it was loading must stay silent. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "core", "plugins", "clips", "ui.js"), "utf8");

/** the player with a stand-in for the video element */
function make(parts) {
  const from = SOURCE.indexOf("  function player(parts");
  const to = SOURCE.indexOf("  // ----", from);
  assert.ok(from > 0 && to > from, "the player is where the test looks for it");
  const v = { isConnected: false, plays: 0, currentTime: 0, on: {}, addEventListener: (n, f) => (v.on[n] = f), play: () => (v.plays++, Promise.resolve()), pause() {} };
  return new Function("h", SOURCE.slice(from, to) + "\nreturn player;")(() => v)(parts);
}

test("clip player: starts once it is loaded and on the page", () => {
  const v = make([{ src: "a", in: 3 }]);
  v.isConnected = true;
  v.onloadedmetadata();
  assert.equal(v.plays, 1);
  assert.equal(v.currentTime, 3);
});

test("clip player: a film that has loaded after its page is gone does not start", () => {
  const v = make([{ src: "a" }]);
  v.onloadedmetadata();
  assert.equal(v.plays, 0);
});

test("clip player: the next piece of a clip does not start either once the page is gone", () => {
  const v = make([{ src: "a", in: 0, out: 2 }, { src: "b", in: 1, out: 4 }]);
  v.isConnected = true;
  v.onloadedmetadata();
  v.currentTime = 2;
  v.on.timeupdate();
  assert.equal(v.src, "b");
  v.isConnected = false;
  v.onloadedmetadata();
  assert.equal(v.plays, 1);
});
