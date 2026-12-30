"use strict";
// The mouse in TikTok's player inside Rocket League (boot/frame-input.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const { createFrameInput } = require("../core/boot/frame-input");

function rig(hit) {
  const out = /** @type {any} */ ({ never: false });
  const page = [];
  const frame = [];
  let hear = () => {};
  const wc = {
    getZoomFactor: () => 2,
    executeJavaScript: async (/** @type {string} */ s) => hit(s),
    sendInputEvent: (e) => page.push(e.type),
    debugger: { on: (_n, f) => (hear = f), sendCommand: (m, p, s) => (m === "Input.dispatchMouseEvent" && frame.push([p.type, p.x, p.y, s]), out.never ? new Promise(() => {}) : Promise.resolve()) },
  };
  const f = createFrameInput({ wc, log: { warn() {} }, sites: ["https://www.tiktok.com"] });
  const attach = (url, id) => hear(null, "Target.attachedToTarget", { sessionId: id, targetInfo: { type: "iframe", targetId: "t" + id, url } });
  const named = (id, url) => hear(null, "Target.targetInfoChanged", { targetInfo: { type: "iframe", targetId: "t" + id, url } });
  return Object.assign(out, { f, page, frame, attach, named, detach: (id) => hear(null, "Target.detachedFromTarget", { sessionId: id }) });
}

test("without a video nothing changes; a frame of another site does not count", async () => {
  const r = rig(() => [0, 0]);
  await r.f.watch();
  assert.equal(r.f.mouse({ type: "mouseDown", x: 1, y: 1 }), false);
  r.attach("https://www.tiktok.com.evil.example/x", "e");
  assert.equal(r.f.mouse({ type: "mouseDown", x: 1, y: 1 }), false);
});

test("a press on the video goes to the video, in its own measure and in order; one beside it to the page", async () => {
  let over = true;
  const r = rig(() => (over ? [40, 10] : null));
  await r.f.watch();
  r.attach("", "s1"); // as it really comes: without an address first
  assert.equal(r.f.mouse({ type: "mouseMove", x: 1, y: 1 }), false);
  r.named("s1", "https://www.tiktok.com/player/v1/1");
  for (const type of ["mouseMove", "mouseDown", "mouseUp"]) assert.equal(r.f.mouse({ type, button: "left", clickCount: 1, x: 200, y: 100 }), true);
  await r.f.idle();
  assert.deepEqual(r.frame, [["mouseMoved", 60, 40, "s1"], ["mousePressed", 60, 40, "s1"], ["mouseReleased", 60, 40, "s1"]]);
  assert.deepEqual(r.page, []);
  over = false;
  r.f.mouse({ type: "mouseDown", button: "left", x: 1, y: 1 });
  await r.f.idle();
  assert.deepEqual(r.page, ["mouseDown"]);
  r.detach("s1");
  assert.equal(r.f.mouse({ type: "mouseDown", x: 1, y: 1 }), false, "the video is gone");
});

test("the wheel over the video turns the feed", async () => {
  const told = [];
  const r = rig((s) => (told.push(s.slice(-14)), true));
  await r.f.watch();
  r.attach("https://www.tiktok.com/player/v1/1", "s1");
  r.f.mouse({ type: "mouseWheel", deltaX: 0, deltaY: -120, x: 20, y: 20 });
  await r.f.idle();
  assert.match(told[0], /\(10, 10, 120\)$/);
  assert.deepEqual(r.page, []);
});

test("a press nobody answers does not stop the mouse", async () => {
  const r = rig(() => [0, 0]);
  await r.f.watch();
  r.attach("https://www.tiktok.com/player/v1/1", "s1");
  r.never = true;
  for (let i = 0; i < 3; i++) r.f.mouse({ type: "mouseDown", button: "left", x: 2, y: 2 });
  await r.f.idle();
  assert.equal(r.frame.length, 3);
});
