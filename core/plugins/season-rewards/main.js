// @ts-check
"use strict";

/**
 * The rewards of the ranked seasons (main process): who has reached what, and handing it out. The decals are plugin
 * boost-pass's (art/ranked), the goal explosions plugin goal-explosions's; this one knows when they are earned. What was
 * earned belongs to the player on this PC, in every career.
 */

const fs = require("fs");
const path = require("path");
const R = require("./rules");

module.exports = function activate(/** @type {any} */ ctx) {
  const service = (/** @type {string} */ name) => (ctx.services.has(name) ? ctx.services.get(name) : null);
  const safe = (/** @type {string} */ what, /** @type {() => any} */ f, /** @type {any} */ or = null) => {
    try {
      return f();
    } catch (e) {
      ctx.log.warn(`${what}:`, e);
      return or;
    }
  };
  const file = () => path.join(ctx.filesDir, "earned.json");
  /** @type {ReturnType<typeof R.clean> | null} */ let had = null;
  function data() {
    if (had) return had;
    let x = null;
    try {
      x = JSON.parse(fs.readFileSync(file(), "utf8"));
    } catch (e) {
      /* nothing earned yet */
    }
    return (had = R.clean(x));
  }
  const keep = () =>
    safe("the season rewards could not be written", () => {
      fs.mkdirSync(path.dirname(file()), { recursive: true });
      fs.writeFileSync(file() + ".new", JSON.stringify(data()));
      fs.renameSync(file() + ".new", file());
    });

  const pass = () => service("boost-pass"), booms = () => service("goal-explosions");
  const has = (/** @type {{ kind: string, id: string }} */ x) => !!safe("a reward", () => (x.kind === "decal" ? pass() && pass().hasDecal(x.id) : booms() && booms().has(x.id)), false);
  const give = (/** @type {{ kind: string, id: string }} */ x, /** @type {string} */ from) => !!safe("a reward", () => (x.kind === "decal" ? pass() && pass().giveDecal(x.id, from) : booms() && booms().give(x.id, from)), false);
  /** everything that was earned is there; said again at each start, so nothing is lost when a plugin was off @returns {any[]} what is new */
  function settle() {
    const out = [];
    for (const [set, g] of Object.entries(data().got)) for (const x of R.gives(Number(set), g.level)) if (!has(x) && give(x, `ranked season ${g.season}`)) out.push({ ...x, set: Number(set) });
    return out;
  }
  /** a season is over with this level: -1 none */
  function earn(/** @type {number} */ season, /** @type {number} */ level) {
    const set = R.setOf(season), was = data().got[set];
    if (!set || !(level >= 0) || (was && was.level >= level)) return [];
    data().got[set] = { level: Math.min(7, Math.floor(level)), at: Date.now(), season };
    keep();
    const fresh = settle();
    ctx.log.info(`ranked season ${season}: ${fresh.length} reward(s) of set ${set}, level ${level}`);
    return fresh;
  }
  const isPlayer = (/** @type {any} */ s) => !!s && !s.kickoff && !s.historical && safe("the career", () => ctx.career.isPlayer(s), false);
  const ranked = (/** @type {any} */ state) => (isPlayer(state) && service("ranked") && typeof service("ranked").seasons === "function" ? safe("the ranked seasons", () => service("ranked").seasons(state)) : null);

  ctx.events.on("ranked:season-over", (/** @type {any} */ e) => {
    if (!e || !isPlayer(e.state)) return;
    const r = ranked(e.state), no = (r && r.past.find((/** @type {any} */ x) => x.n === e.season) || {}).no || e.season;
    const fresh = earn(no, Number(e.level));
    if (fresh.length) ctx.ui.push("got", { set: R.setOf(no), season: no, rank: Math.max(...fresh.map((x) => x.rank)), n: fresh.length, boom: !R.decals(R.setOf(no)) });
    ctx.ui.push("changed", {});
  });
  /** seasons that were over before this was there */
  function before() {
    const state = ctx.game.state(), r = ranked(state);
    if (!r) return;
    let n = 0, last = null;
    for (const x of r.past.slice().reverse()) {
      const fresh = earn(x.no, x.level);
      if (fresh.length) (n += fresh.length), (last = { set: R.setOf(x.no), season: x.no, rank: Math.max(...fresh.map((y) => y.rank)), boom: !R.decals(R.setOf(x.no)) });
    }
    if (last) ctx.ui.push("got", { ...last, n });
  }

  // ------------------------------------------------------------------ the numbers on the car

  let told = "";
  function numbers() {
    const bm = service("bm-plugin"), t = service("titles");
    if (!bm || typeof bm.send !== "function") return;
    const state = ctx.game.state();
    const s = ctx.settings.get("goals") !== false && isPlayer(state) && t && typeof t.stats === "function" ? safe("the goals", () => t.stats(state)) : null;
    const goals = s && Number.isFinite(s.goals) ? Math.max(0, Math.floor(s.goals)) : -1;
    if (told === String(goals) || (told === "" && goals < 0)) return;
    if (bm.send("live-numbers", { goals })) told = String(goals);
  }
  const later = () => setTimeout(() => safe("the numbers", numbers), 1500);
  ctx.events.on("game:career-loaded", () => void (safe("seasons before", before), (told = ""), safe("the numbers", numbers)));
  ctx.events.on("game:match-starting", () => void ((told = ""), safe("the numbers", numbers)));
  ctx.events.on("game:match-finished", () => void later());
  ctx.events.on("ranked:game", () => void later());
  ctx.settings.onChange(() => safe("the numbers", numbers));

  // ------------------------------------------------------------------ for the window

  ctx.actions.register("view", () => {
    const state = ctx.game.state(), r = ranked(state), set = r ? R.setOf(r.now.no) : 0;
    const art = pass() && typeof pass().nameOf === "function" ? pass().nameOf : () => "";
    // the season that is played, no other one: what was earned before lies in the garage
    return {
      ok: true,
      now: r ? { no: r.now.no, set, level: r.now.level } : null,
      items: !set ? [] : R.RANKS.map((_, rank) => ({
        rank,
        decal: R.decals(set) ? { key: R.decalKey(set, rank), name: art(R.decalKey(set, rank)), have: has({ kind: "decal", id: R.decalKey(set, rank) }) } : null,
        boom: R.booms(set) ? { id: R.boomId(set, rank), have: has({ kind: "boom", id: R.boomId(set, rank) }) } : null,
      })),
    };
  }, { duringMatch: true });

  ctx.services.provide("season-rewards", {
    /** what a season gives: { set, decals, booms } or null */
    of: (/** @type {number} */ season) => (R.setOf(season) ? { set: R.setOf(season), decals: R.decals(R.setOf(season)), booms: R.booms(R.setOf(season)) } : null),
    got: () => ({ ...data().got }),
  });
  safe("the season rewards", settle);
  return {};
};
