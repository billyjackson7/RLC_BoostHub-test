// @ts-check
"use strict";

/**
 * The menu in a window of its own: the same page as inside Rocket League (boot/ingame.js), in a real window. It needs
 * neither BakkesMod nor Rocket League. The window can be resized, maximised and full screen, and comes back where it was.
 * It draws only what can be seen: Chromium stops by itself behind a match, and the page rests (plugins/ingame/ui/window.js).
 */

const fs = require("fs");
const path = require("path");
const { withFrames } = require("./open-frames");

/** the page counts 1080 points high in both places; under 4:3 it needs its width instead */
const HIGH = 1080;
const WIDE = 1440;
/** @param {number} w @param {number} h */
const zoomFor = (w, h) => Math.max(0.3, Math.min(4, h / HIGH, w / WIDE));

const MIN = { width: 960, height: 540 };
const FIRST = { width: 1600, height: 900 };

/**
 * Runs in the page before anything of ours: the classes for the styles, and the controllers. They count only while this
 * window is in front (the player may be driving in Rocket League), and what is held down when it comes to the front does
 * not count until everything is let go: the button that ended the match pressed something here.
 */
const PAGE = `(() => {
  if (window.__rlcMenuWindow) return;
  window.__rlcMenuWindow = true;
  // hidden behind another window, or only believed to be in front (plugins/ingame/ui/own-window.js, "rlc-front")
  const inFront = () => document.hasFocus() && !document.hidden && !(window.__rlcDoubt && window.__rlcDoubt());
  let wait = !inFront();
  window.addEventListener("blur", () => (wait = true));
  const real = navigator.getGamepads.bind(navigator);
  const quiet = (p) => ({ id: p.id, index: p.index, connected: true, mapping: p.mapping, timestamp: p.timestamp, axes: [...p.axes].map(() => 0), buttons: [...p.buttons].map(() => ({ value: 0, pressed: false, touched: false })) });
  navigator.getGamepads = () => {
    const list = [...real()].filter(Boolean);
    const front = inFront();
    if (!front) wait = true;
    if (front && wait) wait = list.some((p) => p.buttons.some((b) => b.pressed));
    return front && !wait ? list : list.map(quiet);
  };
  document.documentElement.classList.add("rlc-ingame", "rlc-window");
})()`;

/**
 * A place that can be seen: a screen may be gone or smaller since. Windows gives a maximised or a snapped window a few
 * points outside of the screen, so a good part of it is enough.
 * @param {any} at what was kept @param {{ workArea: { x: number, y: number, width: number, height: number } }[]} screens the first one is the main one
 */
function fits(at, screens) {
  const main = screens[0].workArea;
  const ok = (/** @type {any} */ v) => Number.isFinite(v);
  const size = at && ok(at.width) && ok(at.height) ? { width: Math.max(MIN.width, Math.round(at.width)), height: Math.max(MIN.height, Math.round(at.height)) } : { ...FIRST };
  if (at && ok(at.x) && ok(at.y)) {
    for (const { workArea: a } of screens) {
      const w = Math.min(at.x + size.width, a.x + a.width) - Math.max(at.x, a.x);
      const top = at.y >= a.y - 12 && at.y < a.y + a.height - 80;
      if (w > 200 && top) return { x: Math.round(at.x), y: Math.round(at.y), width: Math.min(size.width, a.width + 32), height: Math.min(size.height, a.height + 32) };
    }
  }
  const width = Math.min(size.width, main.width);
  const height = Math.min(size.height, main.height);
  return { x: Math.round(main.x + (main.width - width) / 2), y: Math.round(main.y + (main.height - height) / 2), width, height };
}

class MenuWindow {
  /** @param {{ electron: any, scope: (code: string, value?: any) => any, logger: any, dataDir: string, fullScreen?: () => boolean }} o */
  constructor(o) {
    this.electron = o.electron;
    this.scope = o.scope;
    this.log = o.logger;
    this.file = path.join(o.dataDir, "menu-window.json");
    /** the setting "Full screen" (kept by the plugin): asked when the window is made, told when F11 changes it */
    this.fullScreen = o.fullScreen || (() => true);
    /** @type {{ full: ((on: boolean) => void) | null }} */ this.on = { full: null };
    /** @type {any} */ this.win = null;
    /** @type {any} */ this.at = null;
    /** @type {any} */ this.timer = null;
    this.askedAt = 0;
    /** is it surely in front? null: nobody asked @type {boolean | null} */ this.known = null;
    /** only the window, with the base game's page in it as it is (boot/main.js: the menu's plugin is missing) */
    this.plain = false;
  }

  /** the base game makes its window: ours instead */
  attach() {
    const self = this;
    const { BrowserWindow } = this.electron;
    class HubWindow extends withFrames(BrowserWindow, { dir: path.join(path.dirname(this.file), "cache"), log: this.log }) {
      constructor(/** @type {any} */ opts) {
        const kept = self.read();
        const at = fits(kept, self.screens());
        const full = self.fullScreen();
        super({ ...opts, ...at, center: false, minWidth: MIN.width, minHeight: MIN.height, fullscreen: full, backgroundColor: "#070b18" });
        /** full screen ends: the base game maximises the window then, we put it where it was */
        this.ending = false;
        self.at = { ...at, max: !!(kept && kept.max) };
        self.take(this);
        if (!full && self.at.max) super.maximize();
      }
      focus() {
        self.asked();
        super.focus();
      }
      show() {
        self.asked();
        super.show();
      }
      maximize() {
        if (this.ending) return;
        super.maximize();
      }
    }
    // Electron knows its windows by the name of their class: one of another name is in no list (getAllWindows, fromWebContents)
    Object.defineProperty(HubWindow, "name", { value: "BrowserWindow" });
    /** @type {any} */ (globalThis).__rlcHubWindow = HubWindow;
    const src = String(this.scope("createWindow"));
    const next = src.replace("new BrowserWindow(", "new globalThis.__rlcHubWindow(");
    if (next === src) throw new Error("the game's window is made in another way");
    this.scope(`createWindow = (${next})`);
    this.log.info("the menu runs in its own window");
  }

  screens() {
    const { screen } = this.electron;
    const main = screen.getPrimaryDisplay();
    return [main, ...screen.getAllDisplays().filter((/** @type {any} */ d) => d.id !== main.id)];
  }

  /** @returns {any} */
  read() {
    try {
      return JSON.parse(fs.readFileSync(this.file, "utf8"));
    } catch (e) {
      return null;
    }
  }

  /** where the window stands now (its place without full screen and maximised) */
  keep() {
    const w = this.win;
    if (!w || w.isDestroyed() || w.isMinimized()) return;
    const full = w.isFullScreen();
    // (from full screen: the place it had before, Electron only knows the screen's size then)
    const next = full ? this.at : { ...w.getNormalBounds(), max: w.isMaximized() };
    if (JSON.stringify(next) === JSON.stringify(this.kept)) return;
    this.at = this.kept = next;
    try {
      fs.writeFileSync(this.file, JSON.stringify(next));
    } catch (e) {
      this.log.warn("the window's place could not be kept:", /** @type {Error} */ (e).message);
    }
  }
  soon() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.keep(), 500);
  }

  zoom() {
    const w = this.win;
    if (!w || w.isDestroyed() || this.plain) return;
    const [x, y] = w.getContentSize();
    if (x > 0 && y > 0) w.webContents.setZoomFactor(zoomFor(x, y));
  }

  /** @param {any} win */
  take(win) {
    this.win = win;
    const wc = win.webContents;
    for (const ev of ["resize", "maximize", "unmaximize", "enter-full-screen", "leave-full-screen"]) win.on(ev, () => (this.zoom(), this.soon()));
    win.on("move", () => this.soon());
    // (the player came back: nobody asked for it a moment ago)
    win.on("focus", () => Date.now() - this.askedAt > 500 && this.sure());
    win.on("blur", () => (this.known = null));
    win.on("close", () => {
      clearTimeout(this.timer);
      this.keep();
      if (!this.plain) wc.setZoomFactor(1); // Chromium keeps it for the next start, and the old look counts with its own size
    });
    // before the base game's own listener, which maximises
    win.on("leave-full-screen", () => {
      win.ending = true;
      setImmediate(() => {
        win.ending = false;
        if (win.isDestroyed() || win.isFullScreen()) return;
        const { max, ...at } = this.at;
        win.setBounds(at);
        if (max) win.maximize();
      });
    });
    wc.on("dom-ready", () => {
      if (this.plain) return;
      wc.executeJavaScript(PAGE).catch(() => {});
      this.zoom();
    });
    // Alt opened the browser's own menu bar over ours, Ctrl and + took the layout apart, Ctrl+R threw the page away
    if (typeof win.removeMenu === "function") win.removeMenu();
    wc.on("before-input-event", (/** @type {any} */ e, /** @type {any} */ k) => {
      if (k.type !== "keyDown") return;
      if ((k.key === "F11" && !k.isAutoRepeat) || (k.key === "Enter" && k.alt && !k.isAutoRepeat)) {
        e.preventDefault();
        this.setFull(!win.isFullScreen());
      } else if (k.control && k.shift && String(k.key).toLowerCase() === "i") {
        e.preventDefault();
        wc.toggleDevTools(); // for people who write plugins
      }
    });
  }

  /** @param {boolean} on */
  setFull(on) {
    const w = this.win;
    if (!w || w.isDestroyed() || w.isFullScreen() === on) return;
    if (on) this.keep();
    w.setFullScreen(on);
    if (this.on.full) this.on.full(on);
  }

  /**
   * The program asked Windows for the front. Windows may refuse, and Chromium still takes the window for the active one:
   * the page would hear the controller of somebody who drives in Rocket League (seen on 2026-12-27). So it is in doubt until
   * it is known: the player clicks or presses a key, comes back by himself, or keep-rl-open saw it in front (sure).
   */
  asked() {
    this.askedAt = Date.now();
    this.front(false);
  }
  sure() {
    this.front(true);
  }
  /** @param {boolean} sure */
  front(sure) {
    const w = this.win;
    if (!w || w.isDestroyed() || this.plain || this.known === sure) return;
    this.known = sure;
    w.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent("rlc-front", { detail: ${sure} }))`).catch(() => {});
  }

  /** to the front, wherever it was */
  show() {
    const w = this.win;
    if (!w || w.isDestroyed()) return;
    if (w.isMinimized()) w.restore();
    w.show();
    // (Windows lets a program take the focus only in some moments: on top for one it is at least seen, as the base game does it)
    w.setAlwaysOnTop(true);
    w.focus();
    w.setAlwaysOnTop(false);
    this.sure(); // (the player started it a second time: this is where they want to be)
  }

  /** what the player holds right now: "keyboard", "xbox" or "ps" (Windows' file window is nothing for a controller) */
  async mode() {
    const w = this.win;
    if (!w || w.isDestroyed()) return "keyboard";
    const ask = w.webContents.executeJavaScript('(window.RLC && RLC.shell && RLC.shell.mode) || "keyboard"');
    return Promise.race([ask.catch(() => "keyboard"), new Promise((r) => setTimeout(() => r("keyboard"), 1000))]);
  }

  /** one hub at a time, as in the game: a second start brings this one to the front @returns {boolean} false: this is the second one */
  alone() {
    const { app } = this.electron;
    if (!app.requestSingleInstanceLock()) return false;
    app.on("second-instance", () => this.show());
    return true;
  }
}

module.exports = { MenuWindow, PAGE, zoomFor, fits, MIN, FIRST };
