"use strict";

/**
 * The menu in its own window: it rests while nobody looks at it, and it takes the player to Rocket League. And in both
 * places: the menu comes back on the page it was left on when it changed its place or its design.
 */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { L, t } = ig;

  // ------------------------------------------------------------------ back on the same page (boot/menu.js, main.js)

  /** what was selected with keys or a controller is selected again, once the page has drawn it @param {string} key */
  function select(key) {
    let n = 0;
    const look = setInterval(() => {
      const el = key && !ctx.input.pointer && ig.root.querySelector(`.ig-screen:not(.out) [data-focus-key="${CSS.escape(key)}"]`);
      if (el) ctx.focus.mark(el, true);
      if (el || !key || ++n > 25) clearInterval(look);
    }, 120);
  }
  ctx
    .invoke("return")
    .then((/** @type {any} */ at) => {
      if (!at) return;
      if (!at.save) {
        ig.start("auto");
        if (at.tab && (RLC.shell.tabs.get(at.tab) || {}).section === "settings") ig.openPage(at.tab, at.part || "", true);
        return;
      }
      const t0 = Date.now();
      const wait = setInterval(() => {
        if (Date.now() - t0 > 30000) return clearInterval(wait);
        if (!ig.career()) return;
        clearInterval(wait);
        if (at.tab && RLC.shell.tabs.has(at.tab)) ig.openPage(at.tab, at.part || "", true);
        else if (at.level) ig.home(at.level);
        select(at.focus);
      }, 200);
    })
    .catch(() => {});

  // ------------------------------------------------------------------ nobody touches it

  /**
   * The decorations that never end (the shine on a button) are drawn as often as the screen can, 240 times a second on many.
   * They rest while nobody presses anything, and always on a weak PC (css/slow.css). In Rocket League as well: one small arrow
   * that moved for ever made the hub draw the whole page 22 times a second, which was up to a whole core where the pictures
   * go through the processor (2026-12-29).
   */
  const REST_MS = 8000;
  let touched = performance.now();
  let weak = false;
  const rest = () => {
    const de = document.documentElement.classList;
    if (ig.place === "window") de.toggle("ig-slow", weak); // (in the game boot/ingame.js says it)
    de.toggle("ig-rest", performance.now() - touched > REST_MS); // (a name of its own: "ig-slow" means pictures instead of videos)
  };
  const touch = () => {
    touched = performance.now();
    if (document.documentElement.classList.contains("ig-rest")) rest();
  };
  for (const e of ["pointermove", "pointerdown", "wheel", "keydown"]) window.addEventListener(e, touch, { capture: true, passive: true });
  RLC.ui.onAction(() => (touch(), false), { first: true });
  setInterval(rest, 1000);
  if (ig.place === "window") ctx.invoke("state").then((/** @type {any} */ s) => ((weak = !!(s && s.weak)), rest()), () => {});

  if (ig.place !== "window") return;

  /** what keep-rl-open says about Rocket League @type {any} */ let rl = null;

  // ------------------------------------------------------------------ nobody looks

  /**
   * Behind a match, minimised, or a match of ours runs and the player is in Rocket League (the window may stand on a second
   * screen): the page rests as it does in the game (frame.js, "rlc-shown").
   */
  let shown = true;
  /** the program asked for the front, and nobody knows yet whether Windows gave it (boot/menu-window.js asked) */
  let doubt = false;
  window.addEventListener("rlc-front", (/** @type {any} */ e) => (doubt = !e.detail));
  for (const e of ["keydown", "pointerdown", "wheel"]) window.addEventListener(e, (x) => x.isTrusted && (doubt = false), { capture: true, passive: true });
  // (with Rocket League closed, or nobody who could say, there is nothing the controller could be meant for)
  /** @type {any} */ (window).__rlcDoubt = () => doubt && !!rl && rl.state !== "closed";
  const inFront = () => document.hasFocus() && !(/** @type {any} */ (window).__rlcDoubt());
  const look = () => {
    const c = ig.career();
    const now = !document.hidden && (inFront() || !(c && c.pendingMatch != null));
    if (now === shown) return;
    shown = now;
    window.dispatchEvent(new CustomEvent("rlc-shown", { detail: now }));
  };
  document.addEventListener("visibilitychange", look);
  window.addEventListener("focus", look);
  window.addEventListener("blur", () => setTimeout(look, 0));
  setInterval(look, 2000);

  // ------------------------------------------------------------------ Rocket League

  // training's free play is up: there the player wants to be
  RLC.events.on("training:freeplay", (/** @type {any} */ m) => m && m.stage === "up" && ctx.invoke("rocketLeague").catch(() => {}));

  // is it open? For the button at the top right (frame.js); the plugin "keep-rl-open" says it
  const heard = (/** @type {any} */ v) => {
    if (v && typeof v.state === "string") rl = v;
  };
  RLC.events.on("keep-rl-open:rl", heard);
  RLC.invoke("keep-rl-open", "rl").then(heard, () => {});
  const NOW = {
    closed: L("Rocket League ist zu. Hier öffnest du es.", "Rocket League is closed. Open it here."),
    starting: L("Rocket League wird geöffnet", "Rocket League is opening"),
    open: L("Rocket League ist offen. Hier holst du es nach vorne.", "Rocket League is open. Bring it to the front here."),
  };
  // (the words of the plugin itself: without the account it runs at 60 pictures a second and with the standard camera)
  const GUEST = L("Rocket League läuft nicht angemeldet: höchstens 60 Bilder pro Sekunde und die Standard-Kamera, es fühlt sich langsam an. Klicken, um es angemeldet neu zu öffnen.", "Rocket League is not signed in: at most 60 pictures a second and the standard camera, it feels slow. Click to open it again, signed in.");
  /** { open, say, run } for the button, null while nobody knows */
  ig.rocketLeagueNow = () =>
    !rl ? null : rl.guest ? { open: false, say: GUEST, run: () => RLC.invoke("keep-rl-open", "open").catch(() => {}) } : { open: rl.state !== "closed", say: NOW[/** @type {keyof typeof NOW} */ (rl.state)] || NOW.open, run: () => ig.rocketLeague() };

  const MISSING = {
    rl: L("Rocket League wurde auf diesem PC nicht gefunden. Die Einrichtung zeigt, wie BoostHub es findet.", "Rocket League was not found on this PC. The setup shows how BoostHub finds it."),
    bakkesmod: L("BoostHub öffnet Rocket League zusammen mit BakkesMod, und das fehlt noch. Die Einrichtung zeigt, wie du es bekommst.", "BoostHub opens Rocket League together with BakkesMod, and that is still missing. The setup shows how to get it."),
    off: L("Das Plugin, das Rocket League öffnet, ist aus: «Rocket League offen lassen». Du findest es unter Plugins.", "The plugin that opens Rocket League is off: \"Keep Rocket League open\". You find it under Plugins."),
  };
  /** what the main side said about Rocket League: true when it comes; else says what is missing and leads there @param {any} r */
  ig.rocketLeagueSaid = async (r) => {
    if (r && r.ok) {
      if (r.opening) ctx.ui.toast(t(L("Rocket League wird geöffnet", "Rocket League is opening")));
      return true;
    }
    const why = r && MISSING[/** @type {keyof typeof MISSING} */ (r.why)] ? r.why : "";
    if (!why) return ctx.ui.toast(t(L("Rocket League antwortet gerade nicht", "Rocket League does not answer right now")), "error"), false;
    const go = await ctx.ui.choice({
      title: L("Dafür braucht es Rocket League", "This needs Rocket League"),
      text: MISSING[/** @type {keyof typeof MISSING} */ (why)],
      options: [{ label: why === "off" ? L("Zu den Plugins", "To the plugins") : L("Zur Einrichtung", "To the setup"), value: true, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: false }],
    });
    if (go) why === "off" ? ig.openPage("core.plugins") : RLC.ingame.setup(false);
    return false;
  };
};
