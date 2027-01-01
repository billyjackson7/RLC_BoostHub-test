"use strict";
// Players out of a national youth program (lifestyle-plus) have names of their own, no running number (issue 217)
const test = require("node:test");
const assert = require("node:assert/strict");
const { youthName } = require("../core/plugins/lifestyle-plus/model");

test("youth players: no numbers, nobody twice, also not a name that is in the career already", () => {
  let n = 7;
  const rand = () => ((n = (n * 16807) % 2147483647) - 1) / 2147483646;
  const used = new Set(["luma", "sora"]);
  const got = Array.from({ length: 400 }, () => youthName(rand, used));
  assert.ok(got.every((x) => /^[A-Z][a-z]+$/.test(x)), got.filter((x) => !/^[A-Z][a-z]+$/.test(x)).join());
  assert.equal(new Set(got.map((x) => x.toLowerCase())).size, 400);
  assert.ok(!got.includes("Luma") && !got.includes("Sora"));
});
