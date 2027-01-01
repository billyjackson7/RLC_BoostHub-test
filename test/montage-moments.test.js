"use strict";
// Finding the best moments of a replay and making an edit of them (core/plugins/montage/moments.js, edit.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../core/plugins/montage/moments");
const E = require("../core/plugins/montage/edit");

/** a flight written down as the editor does it: hits = [{ t, v: the ball's new speed, car: [x, y, z] from the ball, up }] */
function flight(from, start, hits, end) {
  const lines = ["# head"];
  let p = from.slice();
  let v = start.slice();
  let car = [p[0], p[1] - 600, 20];
  let up = [0, 0, 1];
  const left = hits.slice();
  for (let t = 10; t < end; t += 0.04) {
    if (left.length && t >= left[0].t) {
      const h = left.shift();
      v = h.v.slice();
      if (h.car) (car = [p[0] + h.car[0], p[1] + h.car[1], p[2] + h.car[2]]), (up = h.up || [0, 0, 1]);
    }
    lines.push(`${t.toFixed(3)};${p.concat(v).map((x) => x.toFixed(0)).join(",")};Ripple,0,${car.map((x) => x.toFixed(0)).join(",")},0,0,0,${up.join(",")},50;Nexto,1,0,-4800,17,0,0,0,0,0,1,30`);
    p = p.map((x, i) => x + v[i] * 0.04);
    v[2] -= 650 * 0.04;
  }
  return lines.join("\n");
}

test("a double tap: off the wall over the goal, and in from the air", () => {
  const text = flight([0, 3000, 900], [0, 200, 300], [
    { t: 11, v: [0, 2200, 500], car: [0, -130, -40] },
    { t: 11.9, v: [0, -900, 100] }, // the wall, no car near
    { t: 12.5, v: [0, 3000, -900], car: [0, -120, 30] },
  ], 13.6);
  const rows = M.parse(text);
  assert.ok(rows.length > 60);
  const [m] = M.find(rows, []);
  assert.ok(m, "the goal is found without being told");
  assert.equal(m.player, "Ripple");
  assert.equal(m.kinds[0], "double tap");
  assert.ok(m.board > 11.7 && m.board < 12.1);
  assert.ok(m.from < 11 && m.to > m.second);
  assert.equal(m.key.length, 2);
});

test("a flip reset: the wheels on the ball, high up; a touch with the nose is none", () => {
  const go = (up) => M.find(M.parse(flight([0, 3800, 1100], [0, 300, 300], [{ t: 11, v: [0, 500, 500], car: [0, 0, -140], up }, { t: 11.8, v: [0, 2600, -900], car: [0, -130, 0] }], 13)), [])[0];
  assert.ok(go([0, 0, -1]).kinds.includes("flip reset"));
  assert.ok(!go([0, 0, 1]).kinds.includes("flip reset"));
  assert.ok(go([0, 0, -1]).score > go([0, 0, 1]).score);
});

test("a scan of nonsense breaks nothing", () => {
  assert.deepEqual(M.parse("a;b\n\n1;2\n3;1,2,3,4,5,x"), []);
  assert.deepEqual(M.find([], [{ second: 5 }]), []);
});

test("an edit: cut at the key touches, every cut on a beat, and the speed stays believable", () => {
  const beats = Array.from({ length: 80 }, (_, i) => i * 0.45);
  const spec = { name: "x", beats, shots: [{ replay: "C:\\a b\\r.replay", from: 100, to: 105, key: [101.6, 103.9], player: "Ripple", word: "RESET", style: "dive", into: "room" }, { replay: "r", from: 200, to: 203, key: [202.1], word: "BANG" }] };
  const p = E.build(spec);
  assert.equal(p.scenes.length, 5);
  assert.deepEqual(p.scenes.slice(0, 3).map((s) => [s.from, s.to]), [[100, 101.6], [101.6, 103.9], [103.9, 105]], "nothing is lost between the parts");
  assert.equal(p.scenes[0].replay, "C:/a b/r.replay");
  assert.equal(p.scenes[1].layers[0].text, "RESET");
  assert.equal(p.scenes[4].layers[0].text, "BANG");
  assert.equal(p.scenes[2].look.world, 3);
  let at = 0;
  for (const s of p.scenes) {
    assert.ok(s.speed0 > 0.15 && s.speed0 < 2.2, String(s.speed0));
    at += (s.to - s.from) / s.speed0;
    assert.ok(Math.abs(at / 0.45 - Math.round(at / 0.45)) < 0.03, "on a beat: " + at);
  }
  assert.ok(E.build({ shots: [{ replay: "r", from: 1, to: 4 }] }).scenes.length >= 2, "without music and touches too");
  assert.equal(E.build({}).scenes.length, 0);
});

test("goals the game reports on another clock are not taken for goals where the ball is in midfield", () => {
  const rows = M.parse(flight([0, 0, 900], [0, 200, 300], [], 12));
  assert.deepEqual(M.find(rows, [{ second: 11, player: "Wave" }]), []);
});

test("a flip reset without a goal is listed, and says so", () => {
  const [m] = M.find(M.parse(flight([0, 0, 1100], [0, 300, 300], [{ t: 11, v: [0, 500, 500], car: [0, 0, -140], up: [0, 0, -1] }], 12.5)), []);
  assert.equal(m.goal, false);
  assert.deepEqual(m.kinds, ["flip reset"]);
});
