"use strict";

// How keys and controllers reach the menu inside Rocket League (core/boot/ingame.js, the plugin's side: testMenuKeys in
// bakkesmod/test/selftest.cpp). Issue 224: nothing could be typed in the browser and the controller stayed dead after it.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const I = require("../core/boot/ingame.js");

const button = (/** @type {any} */ down) => ({ value: down ? 1 : 0, pressed: !!down, touched: !!down });
const at = (/** @type {string} */ f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

/** the page's own part, with the controllers the browser knows */
function page(/** @type {any} */ t, /** @type {any[]} */ real, focus = { is: true }) {
  let now = 1000;
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const events = /** @type {string[]} */ ([]);
  const on = /** @type {any} */ ({});
  const window = /** @type {any} */ ({ dispatchEvent: (/** @type {any} */ e) => events.push(e.type), addEventListener: (/** @type {string} */ k, /** @type {Function} */ f) => (on[k] = f) });
  const navigator = { getGamepads: () => real };
  const document = /** @type {any} */ ({ documentElement: { classList: { add() {} } }, activeElement: null, hasFocus: () => focus.is });
  new Function("window", "navigator", "document", "Event", "performance", I.PAGE)(window, navigator, document, class { constructor(/** @type {string} */ type) { /** @type {any} */ (this).type = type; } }, { now: () => now });
  const pads = () => navigator.getGamepads().filter(Boolean);
  /** the numbers of the buttons that are down, over all controllers */
  const down = () => pads().flatMap((p) => p.buttons.map((/** @type {any} */ b, /** @type {number} */ i) => (b.pressed ? i : -1)).filter((/** @type {number} */ i) => i >= 0));
  const pass = (/** @type {number} */ ms) => { for (let i = 0; i < ms; i += 10) { now += 10; t.mock.timers.tick(10); down(); } };
  const pad = (/** @type {any} */ e) => window.__rlcIngame.pad(I.padState(e));
  const game = (/** @type {number} */ b) => pad({ game: true, b, lt: 0, rt: 0, a: [0, 0, 0, 0] });
  return { window, document, events, on, down, pass, pad, game, focus };
}

test("input: a controller only Rocket League knows works in the menu, from its first press on", (t) => {
  const p = page(t, []);
  p.pad({ own: true });
  p.game(0x1000);
  p.pass(40);
  p.game(0); // let go before it was clear that nobody else reads it
  assert.deepEqual(p.down(), []);
  p.pass(100);
  assert.deepEqual(p.down(), [0], "the press was not lost");
  assert.deepEqual(p.events, ["gamepadconnected"], "the menu starts to look at controllers");
  p.pass(100);
  assert.deepEqual(p.down(), []);
  p.game(0x2);
  assert.deepEqual(p.down(), [13], "from now on at once");
  p.pad({});
  assert.deepEqual(p.down(), [], "not in front");
  p.pad({ own: true });
  p.game(0x2000);
  assert.deepEqual(p.down(), [1], "it is still the one");
});

test("input: a controller the page reads itself is never heard twice", (t) => {
  const ds = { id: "DualSense (054c)", index: 0, mapping: "standard", timestamp: 1, axes: [0, 0], buttons: [button(0), button(0)] };
  const p = page(t, [ds]);
  p.pad({ own: true });
  p.pass(20);
  for (const first of ["page", "game"]) {
    if (first === "game") p.game(0x1000), p.pass(30);
    ds.buttons[0] = button(1);
    p.pass(20);
    if (first === "page") p.game(0x1000);
    p.pass(50);
    ds.buttons[0] = button(0);
    p.game(0);
    p.pass(300);
    assert.deepEqual(p.events, [], first + " first");
    assert.deepEqual(p.down(), []);
  }
  // it was asleep and only the game heard it: as soon as the page hears it again it is the page's, without a second press
  p.game(0x1000);
  p.pass(150);
  assert.deepEqual(p.down(), [0]);
  ds.buttons[0] = button(1);
  assert.deepEqual(p.down(), [], "the same press");
  ds.buttons[0] = button(0), p.game(0), p.pass(20);
  ds.buttons[0] = button(1);
  assert.deepEqual(p.down(), [0]);
});

test("input: who is in front is the plugin's word; the page that lost the focus gets it back, and the controller never waits for it", async (t) => {
  const p = page(t, []);
  assert.equal(p.document.hasFocus(), true);
  let lost = "";
  const wait = () => p.window.__rlcIngame.lost().then((/** @type {string} */ w) => (lost = w));
  wait();
  p.pass(600);
  await null;
  assert.equal(lost, "");
  p.focus.is = false;
  assert.equal(p.document.hasFocus(), true, "the menu goes on reading the controller (renderer/input.js)");
  p.pass(310);
  await null;
  assert.equal(lost, "gone");
  // a press on a video: the keys would go to it
  p.focus.is = true;
  let blurred = 0;
  p.document.activeElement = { tagName: "DIV", shadowRoot: { activeElement: { tagName: "IFRAME", blur: () => blurred++ } } };
  wait();
  await null;
  assert.deepEqual([lost, blurred], ["a video had it", 1]);
  assert.match(at("core/renderer/input.js"), /this\.gamepadEnabled && document\.hasFocus\(\)/, "what this is for");
});

test("input: the hub takes the page's focus away and gives it again: to say it once more alone changes nothing", async () => {
  const did = /** @type {string[]} */ ([]);
  const said = /** @type {string[]} */ ([]);
  let asked = 0;
  const wc = {
    isDestroyed: () => false,
    executeJavaScript: async () => (++asked < 3 ? "gone" : null),
    focus: () => did.push("focus"),
    debugger: { isAttached: () => did.length > 0, attach: () => did.push("attach"), sendCommand: async (/** @type {string} */ m, /** @type {any} */ p) => void did.push(m.split(".")[1] + " " + p.enabled) },
  };
  const g = new I.Ingame({ electron: {}, scope: () => "", logger: { info: (/** @type {string} */ x) => said.push(x), warn: (/** @type {string} */ x) => said.push(x) } });
  await g.keepFocus(wc);
  const once = ["setFocusEmulationEnabled false", "setFocusEmulationEnabled true", "focus"];
  assert.deepEqual(did, ["attach", ...once, ...once]);
  assert.equal(said.length, 2);
  assert.match(said[0], /lost the keyboard \(gone\)/);
  assert.match(at("core/boot/ingame.js"), /wc\.focus\(\);\s+void this\.keepFocus\(wc\);/, "with every load of the page");
});

test("input: Enter comes with its character, without it no button is pressed and no line broken", () => {
  const sent = /** @type {any[]} */ ([]);
  const g = new I.Ingame({ electron: {}, scope: () => "", logger: { info() {}, warn() {} } });
  g.win = { isDestroyed: () => false, getContentSize: () => [1920, 1080], webContents: { sendInputEvent: (/** @type {any} */ e) => sent.push([e.type, e.keyCode]) } };
  g.input({ t: "key", k: 13, down: true });
  g.input({ t: "key", k: 13, down: false });
  g.input({ t: "key", k: 27, down: true });
  assert.deepEqual(sent, [["keyDown", "Enter"], ["char", "Enter"], ["keyUp", "Enter"], ["keyDown", "Escape"]]);
});

test("input: core.log names the controllers, who reads them and what came of the keyboard, once per change", async () => {
  const said = /** @type {string[]} */ ([]);
  let who = /** @type {any} */ ({ pads: ["GameSir (unknown buttons)"], heard: true, focus: true });
  const g = new I.Ingame({ electron: {}, scope: () => "", logger: { info: (/** @type {string} */ x) => said.push(x), warn() {} } });
  g.win = { isDestroyed: () => false, getContentSize: () => [1, 1], webContents: { executeJavaScript: async () => who } };
  const e = { t: "devices", xinput: 5, place: 2, mode: 1, other: false, keys: 0, chars: 0 };
  await g.devices(e);
  await g.devices({ ...e });
  await g.devices({ ...e, mode: 2, other: true, keys: 30 });
  await g.devices({ ...e, mode: 2, other: true, keys: 30, made: 4 });
  who = { pads: [], heard: false, focus: false };
  await g.devices({ ...e, xinput: 0, mode: 2, keys: 30, chars: 9 });
  assert.equal(said.length, 4);
  assert.match(said[0], /Xbox 1\+3, others GameSir \(unknown buttons\); read by the plugin, place 3; keyboard: no key yet, the page has the focus/);
  assert.match(said[1], /read by the game's own buttons \(the Xbox one only lies there\); keyboard: keys arrive, but NO characters/);
  assert.match(said[2], /NO characters, the plugin makes them/);
  assert.match(said[3], /Xbox none, others none; read by nobody yet; keyboard: keys and characters arrive, the page has NO focus/);
});

test("input: the plugin keeps Escape from BakkesMod, which would close the menu's window with it", () => {
  const src = at("bakkesmod/src/ingame_game.cpp");
  const input = src.slice(src.indexOf("void RLCareerCore::ingameInput()"), src.indexOf("void RLCareerCore::renderIngame()"));
  // Escape is read by its own rule and taken out of ImGui in the same picture, before anything can return
  const taken = input.indexOf("io.KeysDown[VK_ESCAPE] = false;\n\tif (said".replace("\n", input.includes("\r\n") ? "\r\n" : "\n"));
  assert.ok(taken > 0 && taken < input.search(/\breturn;/), "taken before the first way out");
  assert.match(input, /k == VK_ESCAPE \|\| down == igKeys_\[k\]/);
  assert.match(at("bakkesmod/src/plugin.h"), /IsActiveOverlay\(\) override \{ return menukeys::overlay\(/);
  const render = src.slice(src.indexOf("void RLCareerCore::renderIngame()"));
  assert.doesNotMatch(render.slice(0, render.indexOf("ingameInput();")), /\breturn;/, "every picture of the menu looks at the keys");
});
