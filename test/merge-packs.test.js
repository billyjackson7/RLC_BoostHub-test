"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { mergePack } = require("../scripts/merge-packs");

test("merging language packs: both sides' texts stay, a clash is named, what one side took out is out", () => {
  const base = { core: { a: "1", b: "2", gone: "x", kept: "k" } };
  const ours = { core: { a: "1", b: "ours", mine: "m", kept: "k" } };
  const theirs = { game: { g: "1" }, core: { a: "new", b: "theirs", gone: "x", yours: "y", kept: "k" } };
  const r = mergePack(base, ours, theirs);
  assert.deepEqual(r.pack, { game: { g: "1" }, core: { a: "new", b: "ours", mine: "m", yours: "y", kept: "k" } });
  assert.deepEqual(r.both, ["b"]);
});
