"use strict";
// Every rank with every division, in every playlist: what an MMR is called (core/plugins/ranked/rating.js).

const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../core/plugins/ranked/rating");

const LADDER = ["Bronze", "Silver", "Gold", "Platinum", "Diamond", "Champion", "Grand Champion"].flatMap((name) => ["I", "II", "III"].map((n) => `${name} ${n}`));
const DIV = ["", "I", "II", "III", "IV"];

for (const mode of R.MODES) {
  test(`${R.MODE_KEYS[mode]}: Bronze I Div I up to Supersonic Legend, no step missing or out of order`, () => {
    const seen = [];
    let last = "";
    for (let mmr = 0; mmr <= 2400; mmr++) {
      const r = R.mmrToRank(mmr, mode);
      const name = R.rankName(r, "en", true);
      if (name !== last) seen.push(name);
      last = name;
      assert.ok(mmr >= r.lo && (r.hi == null || mmr < r.hi), `${mmr} lies in ${name}`);
    }
    const want = [...LADDER.flatMap((rank) => [1, 2, 3, 4].map((d) => `${rank} · Div ${DIV[d]}`)), "Supersonic Legend"];
    assert.deepEqual(seen, want);
  });

  test(`${R.MODE_KEYS[mode]}: the bounds of every rank: one MMR less is Div IV of the rank below`, () => {
    for (const t of R.TIERS) {
      const lo = R.BOUNDS[mode === 1 ? "solo" : "team"][t.i];
      const at = R.mmrToRank(lo, mode);
      assert.equal(at.i, t.i);
      assert.equal(at.div, t.t === "ssl" ? 0 : 1);
      if (t.i) assert.deepEqual([R.mmrToRank(lo - 1, mode).i, R.mmrToRank(lo - 1, mode).div], [t.i - 1, 4]);
    }
  });
}

test("a peak is never a bare number: long, compact, German", () => {
  assert.equal(R.formatPeakRank(1795, 2), "1,795 · Grand Champion III · Div III");
  assert.equal(R.formatPeakRank(1795, 3, { compact: true }), "1,795 · GC3 DIV3");
  assert.equal(R.formatPeakRank(1795, 1), "1,795 · Supersonic Legend", "1v1 has bounds of its own");
  assert.equal(R.formatPeakRank(1900, 2, { compact: true }), "1,900 · SSL");
  assert.equal(R.formatPeakRank(0, 2), "0 · Bronze I · Div I");
  assert.match(R.formatPeakRank(300, 2, { lang: "de" }), /^300 · Silber I · Div/);
  for (const none of [null, undefined, "", NaN, "x"]) assert.equal(R.formatPeakRank(none, 2), "–");
});
