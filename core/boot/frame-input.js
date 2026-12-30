// @ts-check
"use strict";

/**
 * The mouse in a frame of another site (TikTok's player in BoosTok) inside Rocket League. The menu there is an off-screen
 * page, and Electron hands its mouse events to the page alone: a frame of another site runs in a process of its own and
 * never got one, so nothing in it could be pressed. While there is such a frame, every press is asked for its target
 * first, and one on the frame goes to the frame itself.
 */

/** in the page: the frame at a point, through every shadow root, as [x, y, width, height] in the page's own measure */
const HIT = `((x, y) => {
  let r = document, e = null;
  for (;;) { const n = r.elementFromPoint(x, y); if (!n || n === e) break; e = n; if (!n.shadowRoot) break; r = n.shadowRoot; }
  if (!e || e.tagName !== "IFRAME") return null;
  const b = e.getBoundingClientRect();
  return [b.x + e.clientLeft, b.y + e.clientTop];
})`;
/** in the page: a turn of the wheel over the frame, told to what is around it (the feed) */
const WHEEL = `((x, y, d) => {
  let r = document, e = null;
  for (;;) { const n = r.elementFromPoint(x, y); if (!n || n === e) break; e = n; if (!n.shadowRoot) break; r = n.shadowRoot; }
  if (!e || e.tagName !== "IFRAME") return false;
  e.dispatchEvent(new WheelEvent("wheel", { deltaY: d, bubbles: true, composed: true, cancelable: true }));
  return true;
})`;

/** an answer, or null when none comes in time: nothing in here may wait for ever, the whole mouse would stand still */
const soon = (/** @type {Promise<any>} */ p, ms = 250) => {
  let late = /** @type {any} */ (0);
  return Promise.race([p, new Promise((ok) => (late = setTimeout(ok, ms, null)))]).finally(() => clearTimeout(late));
};

/** @param {{ wc: any, log: any, sites: string[] }} o wc: the menu's page, its debugger attached */
function createFrameInput({ wc, log, sites }) {
  /** the frames that are there: session → { id, url }, the newest last */
  const frames = new Map();
  const ours = (/** @type {any} */ f) => sites.some((s) => String(f.url).startsWith(s + "/"));
  const newest = () => [...frames].filter(([, f]) => ours(f)).map(([s]) => s).pop();
  let line = Promise.resolve();
  let moving = false;
  let on = false;

  function start() {
    if (on) return;
    on = true;
    wc.debugger.on("message", (/** @type {any} */ _e, /** @type {string} */ method, /** @type {any} */ p) => {
      if (method === "Target.attachedToTarget" && p.targetInfo.type === "iframe") frames.set(p.sessionId, { id: p.targetInfo.targetId, url: p.targetInfo.url });
      // (a new frame comes without an address and gets it a moment later)
      if (method === "Target.targetInfoChanged") for (const f of frames.values()) if (f.id === p.targetInfo.targetId) f.url = p.targetInfo.url;
      if (method === "Target.detachedFromTarget") frames.delete(p.sessionId);
    });
  }
  /** (after every load of the page) */
  function watch() {
    start();
    frames.clear();
    return wc.debugger.sendCommand("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }).catch((/** @type {Error} */ e) => log.warn("ingame: frames:", e.message));
  }

  /** @param {any} e an event for wc.sendInputEvent */
  async function send(e) {
    const zoom = wc.getZoomFactor() || 1;
    const x = e.x / zoom;
    const y = e.y / zoom;
    if (e.type === "mouseWheel") {
      // (up is positive here, down is positive in a page)
      if (await soon(wc.executeJavaScript(`${WHEEL}(${x}, ${y}, ${-e.deltaY})`))) return;
      return void wc.sendInputEvent(e);
    }
    const at = await soon(wc.executeJavaScript(`${HIT}(${x}, ${y})`));
    const session = newest();
    if (!at || !session) return void wc.sendInputEvent(e);
    const type = { mouseMove: "mouseMoved", mouseDown: "mousePressed", mouseUp: "mouseReleased" }[/** @type {"mouseMove"} */ (e.type)];
    const give = () => wc.debugger.sendCommand("Input.dispatchMouseEvent", { type, x: x - at[0], y: y - at[1], button: e.button || "none", clickCount: e.clickCount || 0 }, newest());
    // (the player drops its connection and makes a new one now and then. What it answers is not waited for: a press on a
    // frame that goes away is never answered. They still arrive in the order they were sent)
    give().catch(() => setTimeout(() => newest() && give().catch(() => {}), 60));
  }

  /**
   * True when it is taken care of here. One after the other, else a button comes up before it went down.
   * @param {any} e
   */
  function mouse(e) {
    if (!newest()) return false;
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

  return { watch, mouse, idle: () => line, frames };
}

module.exports = { createFrameInput };
