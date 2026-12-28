// @ts-check
"use strict";

/**
 * Player attributes (window): the six values of any player, for the cards (squad-cards), the profiles and the menu
 * inside Rocket League (RLC.attributes). Worked out here with the same model as in the main process; only what players
 * trained comes from there (ctx.snapshot()). A rating you have not scouted hides them too.
 */
/** @param {any} ctx */
module.exports = function activate(ctx) {
  // model.js runs first in the window and leaves itself on ctx; in Node (tests) it is required
  const M = ctx.attributesModel || (typeof require === "function" ? require("./model") : null);
  if (!M) {
    ctx.log.error("model.js did not load");
    return;
  }
  const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
  const t = (/** @type {any} */ x, /** @type {any} */ v) => ctx.t(x, v);
  const esc = (/** @type {any} */ v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => (/** @type {any} */ ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }))[c]);
  const call = (/** @type {string} */ name, /** @type {any[]} */ ...a) => {
    try {
      const f = ctx.game.has(name) ? ctx.game.get(name) : null;
      return typeof f === "function" ? f(...a) : undefined;
    } catch (e) {
      return undefined;
    }
  };

  const TITLE = L("Attribute", "Attributes");
  /** short name, name, and what it does */
  const LABEL = /** @type {Record<string, { k: any, name: any, does: any }>} */ ({
    off: { k: L("OFF", "OFF"), name: L("Offensive", "Offence"), does: L("geht früher auf den Ball und schiesst mehr Tore", "goes for the ball sooner and scores more") },
    def: { k: L("DEF", "DEF"), name: L("Defensive", "Defence"), does: L("bleibt eher hinten und hält mehr", "stays back more and saves more") },
    pas: { k: L("PAS", "PAS"), name: L("Passen", "Passing"), does: L("bereitet in simulierten Spielen mehr Tore vor, im Match passt nur das BoostHub Brain öfter", "sets up more goals in simulated games; in a match only BoostHub Brain passes more") },
    com: { k: L("KOM", "COM"), name: L("Kommunikation", "Communication"), does: L("schreibt mehr und hört öfter auf deinen Quick-Chat", "talks more and listens to your quick chat more often") },
    dem: { k: L("DEM", "DEM"), name: L("Demos", "Demolitions"), does: L("räumt öfter Gegner aus dem Weg", "takes opponents out more often") },
    mec: { k: L("MEC", "MEC"), name: L("Mechanik", "Mechanics"), does: L("trifft in simulierten Spielen etwas öfter, im Match dribbelt und fliegt nur das BoostHub Brain öfter", "scores a little more in simulated games; in a match only BoostHub Brain dribbles and flies more") },
  });

  // the league the user is measured against, built again when the day or the number of games changes
  let table = /** @type {{ key: string, table: any } | null} */ (null);
  function leagueTable(/** @type {any} */ c) {
    const list = c.players || [];
    let games = 0;
    for (const p of list) games += (p && p.season && p.season.games) || 0;
    const key = `${c.currentDate}|${list.length}|${games}`;
    if (!table || table.key !== key) table = { key, table: M.leagueTable(list) };
    return table.table;
  }

  /** the six values of a player, or null (nobody, or a rating that is not known) */
  function of(/** @type {any} */ pid) {
    const p = call("playerById", pid);
    if (!p || p.rating == null) return null;
    const c = call("C") || {};
    const user = !!p.isUser || (c.userPlayerId != null && c.userPlayerId === p.id);
    const seen = call("viewOf", pid);
    if (!user && seen && seen.ratingKnown === false) return null;
    const S = ctx.game.snapshot() || {};
    const mine = ctx.snapshot() || {};
    const shape = M.shapeOf(p, { style: user ? null : (S.playstyles || {})[p.id], grown: (mine.grown || {})[p.id], user, table: user ? leagueTable(c) : null });
    return M.valuesOf(p.rating, shape);
  }
  const title = (/** @type {string} */ k, /** @type {number} */ v) => `${t(LABEL[k].name)} ${v}: ${t(LABEL[k].does)}`;

  /** the block of a profile: six bars */
  function blockHtml(/** @type {any} */ pid) {
    const v = of(pid);
    if (!v) return "";
    return (
      `<div class="ev-sechead">${esc(t(TITLE))}</div><div class="at-grid">` +
      M.KEYS.map((/** @type {string} */ k) => `<div class="at-cell" title="${esc(title(k, v[k]))}"><span>${esc(t(LABEL[k].name))}</span><b>${v[k]}</b><i><u style="width:${v[k]}%"></u></i></div>`).join("") +
      `</div>` +
      (((ctx.snapshot() || {}).asOne || []).includes(pid)
        ? `<p class="at-note">${esc(t(L("Sein Team ist eingespielt und wird im Match von einem einzigen Bot gespielt (ChadGPT 3v3): die Attribute wirken dort nicht, in simulierten Spielen schon.", "His team is well-rehearsed and is played by one single bot in a match (ChadGPT 3v3): the attributes do nothing there, in simulated games they do.")))}</p>`
        : "")
    );
  }
  // inside the profiles' own hook, so the values stand above the history
  // (the window's hooks have no has(): a part the game does not know is an error there)
  try {
    ctx.hooks.around(
      "hub:playerModalHtml",
      (/** @type {Function} */ next, /** @type {any} */ p, /** @type {any[]} */ ...more) => {
        const html = next(p, ...more);
        try {
          if (typeof html !== "string" || !p || !Number.isInteger(p.id) || p.id < 0) return html;
          const at = html.lastIndexOf('<div class="btnrow"');
          return at < 0 ? html : html.slice(0, at) + blockHtml(p.id) + html.slice(at);
        } catch (e) {
          ctx.log.warn("attributes:", e);
          return html;
        }
      },
      { priority: -10 }
    );
  } catch (e) {
    ctx.log.warn("game window part not found: hub:playerModalHtml", e);
  }

  if (typeof RLC !== "undefined") /** @type {any} */ (RLC).attributes = { KEYS: M.KEYS, LABEL, TITLE, of, title };
  return {
    deactivate() {
      if (typeof RLC !== "undefined") delete (/** @type {any} */ (RLC).attributes);
    },
  };
};
