"use strict";

/**
 * With the classic menu (boot/menu.js): the ways to the other one, inside Rocket League and in its own window (the same as the
 * setting, but it asks and restarts the hub at once). It is a button in the game's main menu (the window opens there), an entry in the menu behind the
 * picture, and a button on the access card (RLC.ingameMenu): whoever had gone back to the window did not find the way
 * again (Super Shad, 2026-12-24). No button in the top bar: the game's own sound button lies over that place. The way
 * back to the window is in that menu: its settings and its game menu (ui/home.js, toPlace). The career together has its pages only in the new menu: its entry leads there.
 */
module.exports = function activate(ctx) {
  if (document.documentElement.classList.contains("rlc-ingame")) return; // the menu, in both of its places
  const L = (de, en) => ({ de, en });

  const NEEDS = {
    plugin: L("Dafür muss das Plugin «Auto-Presets» an sein: Es bringt BoostHubs Teil in BakkesMod.", "This needs the \"Car presets\" plugin: it puts BoostHub's part into BakkesMod."),
    bakkesmod: L("Dafür brauchst du BakkesMod. Unter Einstellungen → Setup siehst du, wie du es bekommst.", "This needs BakkesMod. Settings → Setup shows how to get it."),
  };

  /** asks, stores the choice and restarts the hub; true when it switches */
  async function toGame() {
    const s = await ctx.invoke("state").catch(() => null);
    if (s && s.needs) {
      ctx.ui.toast(NEEDS[/** @type {keyof typeof NEEDS} */ (s.needs)], "error");
      return false;
    }
    const ok = await ctx.ui.choice({
      title: L("Zum Menü in Rocket League wechseln?", "Switch to the menu in Rocket League?"),
      text: L("Der Hub startet kurz neu, öffnet Rocket League und zeigt sich dort. Zurück geht es jederzeit in den Einstellungen im Spiel.", "The hub restarts for a moment, opens Rocket League and shows there. The settings in the game bring you back at any time."),
      options: [{ label: L("Wechseln", "Switch"), value: true, kind: "primary" }, { label: L("Hier bleiben", "Stay here"), value: false }],
    });
    if (!ok) return false;
    const r = await ctx.invoke("place", { to: "ingame" });
    if (r && r.ok === false) ctx.ui.toast(NEEDS[/** @type {keyof typeof NEEDS} */ (r.why)] || L("Nicht während eines Matches", "Not during a match"), "error");
    return !!(r && r.ok);
  }

  /** the new menu in its own window, on a page @param {string} [level] a place of its first screen */
  async function toWindow(level = "", title = L("Zum neuen Menü wechseln?", "Switch to the new menu?"), text = L("Der Hub startet kurz neu und zeigt das neue Menü in einem eigenen Fenster. Zurück geht es im Spielmenü oder in den Einstellungen.", "The hub restarts for a moment and shows the new menu in a window of its own. Its game menu and its settings bring you back.")) {
    const ok = await ctx.ui.choice({ title, text, options: [{ label: L("Wechseln", "Switch"), value: true, kind: "primary" }, { label: L("Hier bleiben", "Stay here"), value: false }] });
    if (!ok) return false;
    const r = await ctx.invoke("place", { to: "window", level });
    if (r && r.ok === false) ctx.ui.toast(L("Nicht während eines Matches", "Not during a match"), "error");
    return !!(r && r.ok);
  }
  const win = (/** @type {any[]} */ ...a) => void toWindow(...a).catch((e) => ctx.ui.toast(e.message, "error"));

  const go = () => void toGame().catch((e) => ctx.ui.toast(e.message, "error"));
  const TITLE = L("Menü in Rocket League", "Menu in Rocket League");
  ctx.ui.addMenuItem({ id: "ingame.switch", title: TITLE, icon: "globe", order: 25, run: go });
  ctx.ui.addMenuItem({ id: "ingame.window", title: L("Neues Menü im eigenen Fenster", "New menu in its own window"), icon: "globe", order: 26, run: () => win() });
  ctx.ui.addMenuItem({
    id: "ingame.together",
    title: L("Karriere mit Freunden", "Career with friends"),
    icon: "users",
    order: 27,
    run: () => win("", L("Karriere mit Freunden", "Career with friends"), L("Das gemeinsame Vereinsheim gibt es im neuen Menü. Der Hub startet dafür kurz neu und zeigt es in einem eigenen Fenster.", "The clubhouse you share is in the new menu. The hub restarts for a moment and shows it in a window of its own.")),
  });
  // the game's main menu has no top bar: there the button stands first in the row under the three cards
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  try {
    ctx.hooks.around("hub:langButtonHtml", (next, ...args) => `<button class="btn ghost" data-rlc-ingame-switch="1" data-focus-key="ingame/switch-menu">${esc(ctx.t(TITLE))}</button>${next(...args) || ""}`);
  } catch (e) {
    ctx.log.warn("main menu: the language button was not found, no button to the menu in Rocket League there");
  }
  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest ? e.target.closest("[data-rlc-ingame-switch]") : null;
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    go();
  });
  /** for the access card of the settings (core/renderer/access-card.js) */
  RLC.ingameMenu = { title: TITLE, toGame: go };
};
