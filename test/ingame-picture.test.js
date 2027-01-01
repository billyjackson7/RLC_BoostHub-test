"use strict";
// The picture behind the menu inside Rocket League, and everything else of ours that is drawn into the game's picture:
// what must not come back. (What can be measured is in the plugin's own tests: bakkesmod/test/selftest.cpp.)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "../bakkesmod");
/** a source file without its comments */
const code = (/** @type {string} */ f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

test("nothing of ours hands the graphics card's state to Windows in the middle of a picture", () => {
  // Windows then writes its own functions back, and whoever looks at the game's drawing misses the rest of that picture:
  // the car in the menu, the goal explosion and the cut-outs of the montage editor flickered with a moving decal
  for (const dir of ["src", "montage"])
    for (const f of fs.readdirSync(path.join(ROOT, dir)).filter((n) => /\.(cpp|h|inl|inc)$/.test(n)))
      assert.ok(!/SwapDeviceContextState\s*\(/.test(code(`${dir}/${f}`)), `${dir}/${f}: keep the state with goalfx::Kept (src/goalfx_kept.h) instead`);
});

test("the car in the menu stands on the arena's own ground", () => {
  const draws = code("src/showroom_ui.cpp"), holds = code("src/showroom.cpp");
  // the scene is done once the background is dimmed: no platform, and no depth asked for it
  const scene = /\bif \(scene\) \{[^}]*return;\s*\}/.exec(draws), platform = draws.indexOf("igMask_.ready(");
  assert.ok(scene && platform > scene.index && !scene[0].includes("ready("), "the platform is the editor's showroom alone");
  assert.ok(!/igScene_\s*\?\s*kLift|stageLift|stiffWheels|hangingWheels/.test(holds), "nothing lifts the car or stills its springs");
});

test("the camera follows when a page's data names another place than before it was there", () => {
  // Ranked's rewards know only after loading whether decals or goal explosions are shown: the camera stayed where it was,
  // and the explosion went off behind its back
  const frame = fs.readFileSync(path.join(__dirname, "../core/plugins/ingame/ui/frame.js"), "utf8").replace(/\r\n/g, "\n");
  const aim = /let aimed = "";\n[\s\S]*?\n  function aim\(changed\) \{[\s\S]*?\n  \}\n/.exec(frame);
  assert.ok(aim, "frame.js: aim");
  const shots = [], page = { shot: () => page.at, at: "ranked", mid: 0 }, screens = new Map([["a", page], ["b", { shot: "garage" }]]), state = { front: "a" };
  const run = new Function("screens", "state", "ig", aim[0] + "return aim;")(screens, state, { shot: (/** @type {string} */ n) => shots.push(n) });
  run();
  run(true);
  assert.deepEqual(shots, ["ranked"], "new data, the same place: a camera the page has moved itself stays");
  page.at = "goal";
  run(true);
  run(true);
  assert.deepEqual(shots, ["ranked", "goal"]);
  state.front = "b";
  run();
  assert.deepEqual(shots, ["ranked", "goal", "garage"]);
  assert.match(frame, /function redraw\(\) \{[\s\S]*?\n    aim\(true\);/, "new data: asked again");
});
