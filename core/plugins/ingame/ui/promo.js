"use strict";

/**
 * A new rank, after a ranked match: for a moment the old emblem makes room for the new one, big in the middle, as in
 * Rocket League (issue 164). Any press goes on at once. In the performance mode and on a slow PC both emblems simply stand
 * side by side. A new division stays small and a rank that is lost stays quiet: both only in the panel (ui/result.js).
 */

/** what the match did to the rank: "placed", "up", "down", "divUp", "divDown" or "" @param {any} r a result of the ranked plugin */
function kindOf(r) {
  if (!r || !r.placed) return "";
  const a = r.rankAfter || {};
  const b = r.rankBefore || {};
  if (!Number.isFinite(a.i)) return "";
  if (r.placedNow) return "placed";
  if (!Number.isFinite(b.i)) return "";
  if (a.i !== b.i) return a.i > b.i ? "up" : "down";
  const d = (a.div || 0) - (b.div || 0);
  return d > 0 ? "divUp" : d < 0 ? "divDown" : "";
}
/** is it worth the whole screen? */
const isBig = (/** @type {string} */ kind) => kind === "up" || kind === "placed";

const STAY_MS = 4200;

module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { h, L, t } = ig;
  ig.rankMove = kindOf;

  /**
   * The moment over a result, or null when there is none.
   * @param {any} r the result @param {string} name the playlist's name
   * @returns {null | { play: (into: HTMLElement) => void, skip: () => boolean }} skip: true when it was on the screen
   */
  ig.promo = (r, name) => {
    const kind = kindOf(r);
    if (!isBig(kind) || ctx.settings.get("rankMoment") === false) return null;
    const R = RLC.ranked;
    const a = r.rankAfter;
    /** @type {HTMLElement | null} */ let el = null;
    let over = false;
    const skip = () => {
      const was = !!el && !over && el.isConnected;
      over = true;
      if (!was || !el) return false;
      const gone = el;
      gone.classList.add("out");
      setTimeout(() => gone.remove(), ig.lite ? 0 : 260);
      return true;
    };
    return {
      skip,
      play(into) {
        if (over || el || !into.isConnected) return;
        const calm = ig.lite || document.documentElement.classList.contains("ig-slow");
        el = h(
          "div",
          { class: ["r-promo", calm && "calm"], role: "status", onclick: skip },
          h("span", { class: "prm-k" }, t(kind === "placed" ? L("Dein Rang steht", "Your rank is set") : L("Aufstieg", "Rank up"))),
          h("div", { class: "prm-pics" }, h("i", { class: "prm-light" }), h("div", { class: "prm-old" }, R.emblem(kind === "placed" ? -1 : r.rankBefore.i, 300)), calm ? h("span", { class: "prm-to" }, ctx.icon("chevron", 60)) : null, h("div", { class: "prm-new" }, R.emblem(a.i, 300))),
          h("b", { class: "prm-rank" }, R.rankLabel(a.i, a.div)),
          h("span", { class: "prm-sub" }, [name, `${Math.round(Number(r.mmr) || 0).toLocaleString("en-US")} MMR`].filter(Boolean).join(" • ")),
          h("span", { class: "prm-skip" }, ...ig.keys("confirm"), t(L("Weiter", "Continue")))
        );
        into.append(el);
        setTimeout(skip, STAY_MS);
      },
    };
  };
};
module.exports.kindOf = kindOf;
module.exports.isBig = isBig;
