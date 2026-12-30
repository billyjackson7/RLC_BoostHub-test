// @ts-check
"use strict";

/**
 * The mouse in a frame of another site (TikTok's player in BoosTok) inside Rocket League. The menu there is an off-screen
 * page, and Electron hands its mouse events to the page alone: a frame of another site runs in a process of its own and
 * never got one, so nothing in it could be pressed. While there is such a frame, every press is asked for its target
 * first, and one on the frame goes to the frame itself. Whether it arrived is looked at: if not, it is pressed from
 * inside the frame, and the log says so.
 */

/**
 * In the page: the frame at a point, through every shadow root and past the see-through shield of the keyboard and the
 * controller (renderer/main.js): [x, y, width, height] in the page's own measure, null when something else is there.
 */
const FIND = `(x, y) => {
  let r = document, last = null;
  for (;;) {
    const e = r.elementsFromPoint(x, y).find((n) => n.id !== "rlc-mouse-shield");
    if (!e || e === last) return null;
    if (e.tagName === "IFRAME") return e;
    if (!e.shadowRoot) return null;
    last = e; r = e.shadowRoot;
  }
}`;
const HIT = `((x, y) => {
  const e = (${FIND})(x, y);
  if (!e) return null;
  const b = e.getBoundingClientRect();
  return [b.x + e.clientLeft, b.y + e.clientTop, b.width, b.height];
})`;
/** in the page: a turn of the wheel over the frame, told to what is around it (the feed) */
const WHEEL = `((x, y, d) => {
  const e = (${FIND})(x, y);
  if (!e) return false;
  e.dispatchEvent(new WheelEvent("wheel", { deltaY: d, bubbles: true, composed: true, cancelable: true }));
  return true;
})`;
/** in the frame: how many presses it has heard so far */
const HEARD = `(() => {
  if (window.__bhHeard == null) { window.__bhHeard = 0; addEventListener("pointerdown", () => window.__bhHeard++, true); }
  return window.__bhHeard;
})()`;
/** in the frame: press what is at this place */
const PRESS = `((x, y) => {
  let r = document, e = null;
  for (;;) { const n = r.elementFromPoint(x, y); if (!n || n === e) break; e = n; if (!n.shadowRoot) break; r = n.shadowRoot; }
  if (!e) return "";
  for (const k of ["pointerdown", "mousedown", "pointerup", "mouseup"]) e.dispatchEvent(new (/^p/.test(k) ? PointerEvent : MouseEvent)(k, { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y }));
  e.click ? e.click() : e.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, cancelable: true }));
  return e.tagName;
})`;

const LATE = Symbol("late");
/** an answer, or LATE when none comes in time: nothing in here may wait for ever, the whole mouse would stand still */
const soon = (/** @type {Promise<any>} */ p, ms = 250) => {
  let late = /** @type {any} */ (0);
  return Promise.race([Promise.resolve(p).catch(() => LATE), new Promise((ok) => (late = setTimeout(ok, ms, LATE)))]).finally(() => clearTimeout(late));
};
const pause = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms));

/** @param {{ wc: any, log: any, sites: string[] }} o wc: the menu's page, its debugger attached */
function createFrameInput({ wc, log, sites }) {
  /** the frames the debugger knows: session → { id, url }, the newest last */
  const sessions = new Map();
  const ours = (/** @type {any} */ f) => sites.some((s) => String(f && f.url).startsWith(s + "/"));
  const session = () => [...sessions].filter(([, f]) => ours(f)).map(([s]) => s).pop();
  /** the frame itself, as Electron has it: also there when the debugger does not know it */
  const frame = () => {
    try {
      return wc.mainFrame.framesInSubtree.filter((/** @type {any} */ f) => f !== wc.mainFrame && ours(f)).pop() || null;
    } catch (e) {
      return null; // it is just going away
    }
  };
  let line = Promise.resolve();
  let moving = false;
  let on = false;
  /** where the frame was the last time the page answered */
  let place = /** @type {number[] | null} */ (null);
  /** the press that is down: { x, y, heard } in the frame's measure */
  let down = /** @type {any} */ (null);
  let said = 0;
  const say = (/** @type {string} */ x) => void (said++ < 12 && log.info("ingame: press on a video: " + x));

  function start() {
    if (on) return;
    on = true;
    wc.debugger.on("message", (/** @type {any} */ _e, /** @type {string} */ method, /** @type {any} */ p) => {
      if (method === "Target.attachedToTarget" && p.targetInfo.type === "iframe") sessions.set(p.sessionId, { id: p.targetInfo.targetId, url: p.targetInfo.url });
      // (a new frame comes without an address and gets it a moment later)
      if (method === "Target.targetInfoChanged") for (const f of sessions.values()) if (f.id === p.targetInfo.targetId) f.url = p.targetInfo.url;
      if (method === "Target.detachedFromTarget") sessions.delete(p.sessionId);
    });
  }
  /** (after every load of the page) */
  function watch() {
    start();
    sessions.clear();
    return wc.debugger.sendCommand("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }).catch((/** @type {Error} */ e) => log.warn("ingame: frames:", e.message));
  }

  /** @param {any} e an event for wc.sendInputEvent */
  async function send(e) {
    const zoom = wc.getZoomFactor() || 1;
    const x = e.x / zoom;
    const y = e.y / zoom;
    if (e.type === "mouseWheel") {
      // (up is positive here, down is positive in a page)
      if ((await soon(wc.executeJavaScript(`${WHEEL}(${x}, ${y}, ${-e.deltaY})`))) === true) return;
      return void wc.sendInputEvent(e);
    }
    let at = await soon(wc.executeJavaScript(`${HIT}(${x}, ${y})`));
    // the page is busy: where the frame was a moment ago
    if (at === LATE) at = place && x >= place[0] && y >= place[1] && x <= place[0] + place[2] && y <= place[1] + place[3] ? place : null;
    else if (at) place = at;
    if (!at) {
      down = null;
      return void wc.sendInputEvent(e);
    }
    // the page hears of it too: a mouse that moves is what lifts the shield again
    if (e.type === "mouseMove") wc.sendInputEvent(e);
    const px = x - at[0];
    const py = y - at[1];
    const f = e.type === "mouseMove" ? null : frame();
    if (e.type === "mouseDown") down = { x: px, y: py, heard: f ? await soon(f.executeJavaScript(HEARD)) : LATE };
    const type = { mouseMove: "mouseMoved", mouseDown: "mousePressed", mouseUp: "mouseReleased" }[/** @type {"mouseMove"} */ (e.type)];
    const to = session();
    // What it answers is not waited for: a press on a frame that goes away is never answered. They arrive in their order
    if (to) wc.debugger.sendCommand("Input.dispatchMouseEvent", { type, x: px, y: py, button: e.button || "none", clickCount: e.clickCount || 0 }, to).catch(() => {});
    if (e.type === "mouseUp" && down) {
      const was = down;
      down = null;
      void check(f, was, !!to);
    }
  }

  /** did the frame hear it? Else it is pressed from inside */
  async function check(/** @type {any} */ f, /** @type {any} */ was, /** @type {boolean} */ sent) {
    if (!f) return say(sent ? "sent, the frame is gone already" : "no frame to send it to");
    await pause(180);
    const now = await soon(f.executeJavaScript(HEARD), 1500);
    if (typeof now === "number" && typeof was.heard === "number" && now > was.heard) return say("arrived");
    if (now === LATE) return say("no answer from the frame");
    const what = await soon(f.executeJavaScript(`${PRESS}(${was.x}, ${was.y})`, true), 1500);
    say(`did not arrive (${sent ? "sent" : "the debugger has no such frame"}): pressed from inside, ${typeof what === "string" ? what || "nothing there" : "no answer"}`);
  }

  /**
   * True when it is taken care of here. One after the other, else a button comes up before it went down.
   * @param {any} e
   */
  function mouse(e) {
    if (!session() && !frame()) return false;
    if (e.type === "mouseMove") {
      if (moving) return true; // (the page is slower than the mouse: the next one counts)
      moving = true;
    }
    line = line
      .then(() => send(e))
      .catch((err) => log.warn("ingame: mouse in a frame:", err.message))
      .then(() => void (e.type === "mouseMove" && (moving = false)));
    return true;
  }

  return { watch, mouse, idle: () => line, sessions };
}

module.exports = { createFrameInput };
