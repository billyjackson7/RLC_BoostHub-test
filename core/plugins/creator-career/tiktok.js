// @ts-check
"use strict";

/**
 * Real TikToks about Rocket League in BoosTok, shown by TikTok's official player (https://developers.tiktok.com/doc/embed-player):
 * nothing is downloaded, copied or cut, the views count for whoever made them. Off until the player switches it on, because
 * then TikTok sees that somebody watches.
 *
 * Which ones: a list we keep by hand (tiktok.json, the newest from the repository once a day), and what the player adds
 * himself with a link.
 */
const NOW = "https://raw.githubusercontent.com/imikwy/RLC_BoostHub/main/core/plugins/creator-career/tiktok.json";
const DAY = 864e5;
const MAX = 400;

const isId = (/** @type {any} */ x) => typeof x === "string" && /^\d{15,21}$/.test(x);
/** a list from a file or the net: only ids and names, everything else is left out @param {any} j */
function clean(j) {
  const out = [];
  const seen = new Set();
  for (const x of j && Array.isArray(j.videos) ? j.videos : []) {
    const id = String((x && x.id) || "");
    if (!isId(id) || seen.has(id) || out.length >= MAX) continue;
    seen.add(id);
    out.push({ id, by: String((x && x.by) || "").replace(/[^\w.]+/g, "").slice(0, 30) });
  }
  return out;
}
/** a link somebody pasted, or null @param {any} text */
function read(text) {
  const m = /tiktok\.com\/(?:@([\w.]{1,30})\/)?(?:video|player\/v1|embed(?:\/v2)?)\/(\d{15,21})/i.exec(String(text || ""));
  return m ? { id: m[2], by: m[1] || "" } : null;
}

/** @param {any} ctx @param {{ fetch?: Function, now?: () => number }} [io] */
function create(ctx, io = {}) {
  const now = io.now || Date.now;
  const shipped = clean(require("./tiktok.json"));
  const data = () => {
    const d = ctx.data.get();
    if (!d.tiktok || typeof d.tiktok !== "object") d.tiktok = { mine: [], hidden: [], net: null, at: 0 };
    return d.tiktok;
  };
  let asking = false;
  async function fresh() {
    const d = data();
    if (asking || now() - (d.at || 0) < DAY) return;
    asking = true;
    try {
      const get = io.fetch || fetch;
      const r = await get(NOW, { signal: AbortSignal.timeout(8000) });
      const list = r.ok ? clean(await r.json()) : [];
      if (list.length) d.net = list;
      d.at = now();
      ctx.data.save();
    } catch (e) {
      d.at = now() - DAY + 36e5; // no internet: again in an hour
    }
    asking = false;
  }
  function view() {
    const on = ctx.settings.get("tiktok") === true;
    if (!on) return { on, list: [] };
    void fresh();
    const d = data();
    const hidden = new Set(d.hidden);
    const mine = clean({ videos: d.mine });
    const own = new Set(mine.map((x) => x.id));
    return { on, list: [...mine.map((x) => ({ ...x, mine: true })), ...(d.net ? clean({ videos: d.net }) : shipped).filter((x) => !own.has(x.id))].filter((x) => !hidden.has(x.id)) };
  }
  return {
    view,
    set: (/** @type {boolean} */ on) => (ctx.settings.set("tiktok", on), true),
    /** @returns {boolean} false: no link of a TikTok */
    add(/** @type {any} */ link) {
      const x = read(link);
      if (!x) return false;
      const d = data();
      d.mine = [x, ...d.mine.filter((/** @type {any} */ y) => y.id !== x.id)].slice(0, 100);
      d.hidden = d.hidden.filter((/** @type {string} */ id) => id !== x.id);
      ctx.data.save();
      return true;
    },
    hide(/** @type {any} */ id) {
      if (!isId(id)) return false;
      const d = data();
      d.mine = d.mine.filter((/** @type {any} */ y) => y.id !== id);
      d.hidden = [id, ...d.hidden.filter((/** @type {string} */ y) => y !== id)].slice(0, 500);
      ctx.data.save();
      return true;
    },
    fresh,
  };
}

module.exports = { create, clean, read, isId, NOW };
