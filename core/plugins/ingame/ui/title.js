"use strict";

/**
 * The title one wears, wherever this menu shows it (the first screen, the Ranked page), and the one list of titles: your
 * own of BoostHub first, then all of Rocket League's (issue 164). The titles themselves come from the plugin "titles".
 */

const plain = (/** @type {any} */ s) => String(s == null ? "" : s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");

/**
 * Your own titles in front of Rocket League's, each once. A search goes through both; a group is one of Rocket League's
 * and leaves yours out.
 * @param {{ custom?: any[], earned?: any[], rl?: any[] | null, q?: string, group?: string }} o
 * @returns {any[]} yours have `yours: true`
 */
function mix({ custom, earned, rl, q, group }) {
  const words = plain(q).split(/\s+/).filter(Boolean);
  const seen = new Set();
  const once = (/** @type {any} */ x) => !!x && x.key != null && !seen.has(x.key) && !!seen.add(x.key);
  const fits = (/** @type {any} */ x) => {
    const hay = plain(`${x.display || x.text || ""} ${x.id || ""}`);
    return words.every((w) => hay.includes(w));
  };
  const yours = group && group !== "all" ? [] : [...(custom || []), ...(earned || [])].filter((x) => once(x) && fits(x)).map((x) => ({ ...x, yours: true }));
  return [...yours, ...(rl || []).filter(once)];
}

module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { h, L, t } = ig;
  const T = () => RLC.titles;
  const AGAIN_MS = 30000;

  /** a title in its own colours and with its effect @param {any} x @param {string} [cls] */
  ig.titled = (x, cls) => {
    if (!x) return null;
    const own = T().tone(x) === "own" ? T().look(x) : null;
    return h("span", { class: ["c-t", T().tone(x) === "gold" && "gold", x.fx && x.fx !== "none" && "titles-fx-" + x.fx, cls], style: x.fx && x.fx !== "none" ? null : own }, x.display || x.text || "");
  };
  ig.titleMix = mix;

  let who = "";
  let asked = 0;
  /** @type {any} */ let now = null;
  function ask() {
    asked = Date.now();
    const of = who;
    Promise.resolve(T().call("view")).then(
      (v) => {
        if (of !== who) return; // another career by now
        const me = ((v && v.players) || []).find((/** @type {any} */ p) => p.isUser);
        const x = me ? (v.settings && v.settings.pick === false ? me.auto : T().shown(me)) : null;
        // (an own title's effect is told with the title, not with the player who wears it)
        const own = x && ((v && v.custom) || []).find((/** @type {any} */ c) => c.key === x.key);
        const next = x ? { ...x, ...(own ? { fx: own.fx } : null) } : null;
        if (JSON.stringify(next) === JSON.stringify(now)) return;
        now = next;
        ig.sync();
      },
      () => {}
    );
  }
  /** the title the player wears, null while there is none (or it is not known yet: the screen is drawn again then) */
  ig.worn = () => {
    const c = ig.career();
    if (!T() || !T().call || !c || c.userPlayerId == null) return null;
    const key = `${c.startDate || ""}|${c.userPlayerId}|${c.userTeamId}`;
    if (key !== who) (who = key), (now = null), (asked = 0);
    if (!ig.away && Date.now() - asked > AGAIN_MS) ask();
    return now;
  };
  /** another title was chosen: it shows at once */
  ig.wornChanged = () => (asked = 0);
  /** the title as a line of the first screen; a click opens the list */
  ig.wornLine = (/** @type {string} */ cls) => {
    const x = ig.worn();
    return x ? h("button", { class: [cls, "ig-worn rlc-no-focus"], tabindex: "-1", title: t(L("Dein Titel", "Your title")), onclick: () => ig.openPage("titles.pick") }, ig.titled(x)) : null;
  };
};
module.exports.mix = mix;
