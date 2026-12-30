"use strict";
// The mouse in TikTok's player inside Rocket League (boot/frame-input.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const { createFrameInput } = require("../core/boot/frame-input");
const PLAYER = "https://www.tiktok.com/player/v1/1";

function rig(hit) {
  const o = /** @type {any} */ ({ never: false, page: [], frame: [], inside: [], heard: 0, deaf: false, log: [] });
  let hear = () => {};
  const main = { url: "file:///index.html" };
  const child = { url: "", executeJavaScript: async (s) => (/__bhHeard/.test(s) ? o.heard : (o.inside.push(s.slice(-10)), "BUTTON")) };
  main.framesInSubtree = [main];
  const wc = {
    mainFrame: main,
    getZoomFactor: () => 2,
    executeJavaScript: async (s) => hit(s),
    sendInputEvent: (e) => o.page.push(e.type),
    debugger: {
      on: (_n, f) => (hear = f),
      sendCommand: (m, p, s) => {
        if (m === "Input.dispatchMouseEvent") {
          o.frame.push([p.type, p.x, p.y, s]);
          if (p.type === "mousePressed" && !o.deaf) o.heard++;
        }
        return o.never ? new Promise(() => {}) : Promise.resolve();
      },
    },
  };
  o.f = createFrameInput({ wc, log: { warn() {}, info: (x) => o.log.push(x) }, sites: ["https://www.tiktok.com"] });
  o.attach = (url, id) => hear(null, "Target.attachedToTarget", { sessionId: id, targetInfo: { type: "iframe", targetId: "t" + id, url } });
  o.named = (id, url) => hear(null, "Target.targetInfoChanged", { targetInfo: { type: "iframe", targetId: "t" + id, url } });
  o.detach = (id) => hear(null, "Target.detachedFromTarget", { sessionId: id });
  o.there = () => ((child.url = PLAYER), (main.framesInSubtree = [main, child]));
  o.press = async (x, y) => {
    for (const type of ["mouseMove", "mouseDown", "mouseUp"]) assert.equal(o.f.mouse({ type, button: "left", clickCount: 1, x, y }), true);
    await o.f.idle();
  };
  return o;
}

test("without a video nothing changes; a frame of another site does not count", async () => {
  const r = rig(() => [0, 0, 100, 100]);
  await r.f.watch();
  assert.equal(r.f.mouse({ type: "mouseDown", x: 1, y: 1 }), false);
  r.attach("https://www.tiktok.com.evil.example/x", "e");
  assert.equal(r.f.mouse({ type: "mouseDown", x: 1, y: 1 }), false);
});

test("a press on the video goes to the video, in its own measure and in order; one beside it to the page", async () => {
  let over = true;
  const r = rig(() => (over ? [40, 10, 400, 700] : null));
  await r.f.watch();
  r.attach("", "s1"); // as it really comes: without an address first
  assert.equal(r.f.mouse({ type: "mouseMove", x: 1, y: 1 }), false);
  r.named("s1", PLAYER);
  await r.press(200, 100);
  assert.deepEqual(r.frame, [["mouseMoved", 60, 40, "s1"], ["mousePressed", 60, 40, "s1"], ["mouseReleased", 60, 40, "s1"]]);
  assert.deepEqual(r.page, ["mouseMove"], "the page only hears that the mouse moves");
  r.page.length = 0;
  over = false;
  r.f.mouse({ type: "mouseDown", button: "left", x: 1, y: 1 });
  await r.f.idle();
  assert.deepEqual(r.page, ["mouseDown"]);
  r.detach("s1");
  assert.equal(r.f.mouse({ type: "mouseDown", x: 1, y: 1 }), false, "the video is gone");
});

test("a press that does not arrive is made from inside the frame, one that arrives is not made twice", async () => {
  const r = rig(() => [40, 10, 400, 700]);
  await r.f.watch();
  r.there();
  r.attach(PLAYER, "s1");
  await r.press(200, 100);
  await new Promise((ok) => setTimeout(ok, 260));
  assert.deepEqual(r.inside, []);
  assert.match(r.log[0], /arrived$/);
  r.deaf = true;
  await r.press(200, 100);
  await new Promise((ok) => setTimeout(ok, 260));
  assert.deepEqual(r.inside, ["})(60, 40)"]);
  // the debugger lost the frame: still pressed
  r.detach("s1");
  await r.press(200, 100);
  await new Promise((ok) => setTimeout(ok, 260));
  assert.equal(r.inside.length, 2);
  assert.match(r.log[2], /has no such frame.*BUTTON/);
});

test("the wheel over the video turns the feed", async () => {
  const told = [];
  const r = rig((s) => (told.push(s.slice(-14)), true));
  await r.f.watch();
  r.attach(PLAYER, "s1");
  r.f.mouse({ type: "mouseWheel", deltaX: 0, deltaY: -120, x: 20, y: 20 });
  await r.f.idle();
  assert.match(told[0], /\(10, 10, 120\)$/);
  assert.deepEqual(r.page, []);
});

test("nobody answers: the mouse goes on, and a busy page does not lose the press", async () => {
  let busy = false;
  const r = rig(() => (busy ? new Promise(() => {}) : [0, 0, 400, 700]));
  await r.f.watch();
  r.attach(PLAYER, "s1");
  r.never = true;
  await r.press(2, 2);
  busy = true;
  await r.press(2, 2);
  assert.equal(r.frame.length, 6);
  assert.ok(!r.page.includes("mouseDown"));
});
