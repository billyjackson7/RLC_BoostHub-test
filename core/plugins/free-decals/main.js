// @ts-check
"use strict";

/**
 * Our own decals: whole designs that come with BoostHub (car-presets/decal-designs.js says what such a folder holds), so
 * nothing has to sign or open them. The garage lists them among the player's own decals: worn, given to team mates and
 * seen by friends like those, but not painted on.
 *
 * designs\  made for one car (Apex). paints\  drawn around the car (scripts/car-paints) and painted on the Octane and
 * the Fennec on the player's own PC (car-presets/car-paint.js). Some of the paints are earned (rewards.js): a locked one
 * is not in the garage, but a friend who wears it is seen with it.
 *
 * A plugin of its own because of its size: an update of the garage does not fetch the pictures again.
 */

const fs = require("fs");
const path = require("path");
const R = require("./rewards");
const Shelf = require("./shelf");
const packages = require("../car-presets/gift-package");
const net = require("../car-presets/gift-net");
const { asWrap } = require("../car-presets/gifts");

module.exports = function activate(/** @type {any} */ ctx) {
  const decals = ctx.services.has("car-decals") ? ctx.services.get("car-decals") : null;
  if (!decals || typeof decals.designs !== "function") return void ctx.log.warn("the garage is not there: no free decals");
  const home = path.join(__dirname, "paints");
  const t = (/** @type {any} */ x, /** @type {any} */ v) => (typeof ctx.t === "function" ? ctx.t(x, v) : x.en);
  const safe = (/** @type {string} */ what, /** @type {() => any} */ f) => {
    try {
      return f();
    } catch (e) {
      ctx.log.warn(`${what}:`, e);
      return null;
    }
  };

  // ------------------------------------------------------------------ what was earned: of this PC, not of a career

  const file = () => path.join(ctx.filesDir, "rewards.json");
  /** @type {any} */ let had = null;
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
  function keep() {
    safe("the earned decals could not be written", () => {
      fs.mkdirSync(path.dirname(file()), { recursive: true });
      fs.writeFileSync(file() + ".new", JSON.stringify(data()));
      fs.renameSync(file() + ".new", file());
    });
  }
  const nameOf = (/** @type {string} */ key) => {
    const [dir, still] = [key.replace(R.STILL, ""), key.endsWith(R.STILL)];
    return (safe("a design's name", () => JSON.parse(fs.readFileSync(path.join(home, dir, "paint.json"), "utf8")).name) || dir) + (still ? " Static" : "");
  };

  const off = [decals.designs(path.join(__dirname, "designs"))];
  if (typeof decals.paints === "function") off.push(decals.paints(home, { locked: (/** @type {string} */ key) => !R.open(data(), key) }));

  /** one more of a theme's task; a design that comes with it is told @param {any} state @param {"series" | "titles" | "ranked"} what */
  function count(state, what) {
    const got = R.add(data(), what);
    keep();
    for (const key of got) {
      const name = nameOf(key);
      ctx.log.info(`a decal was earned: ${key}`);
      if (state && !state.kickoff) safe("the mail about a decal", () => ctx.career.mail({ title: t({ de: "Neuer Aufkleber: {name}", en: "New decal: {name}" }, { name }), body: t({ de: "Verdient! Du findest ihn in der Garage bei deinen eigenen Aufklebern, für Octane und Fennec.", en: "Earned! You find it in the garage among your own decals, for the Octane and the Fennec." }) }, state));
      ctx.ui.push("earned", { key, name });
    }
    if (got.length && typeof decals.told === "function") decals.told();
  }

  // ------------------------------------------------------------------ what counts

  /** the fixtures that were started in Rocket League by this hub */
  const started = new Map();
  const counts = (/** @type {any} */ f) => !f.rlcRanked && !f.rlcSixMans && !f.rlcTrial && !f.rlcShow && !f.spectating && !f.kickoff;
  function sideOf(/** @type {any} */ state, /** @type {any} */ f) {
    const fn = ctx.game.get("league", "userSideId");
    const s = typeof fn === "function" ? safe("the user's side", () => fn(state, f)) : null;
    const sides = [f.homeId, f.awayId];
    if (s != null && sides.includes(s)) return s;
    if (sides.includes(state.userTeamId)) return state.userTeamId;
    return sides.find((id) => f.lineups && Array.isArray(f.lineups[id]) && f.lineups[id].includes(state.userPlayerId)) ?? null;
  }
  ctx.events.on("game:match-starting", (/** @type {any} */ { state, args }) =>
    safe("a match starts", () => {
      const [id, watch] = Array.isArray(args) ? args : [];
      const f = (state.fixtures || []).find((/** @type {any} */ x) => x && x.id === (id ?? state.pendingMatch));
      if (f && watch !== true && counts(f)) started.set(f.id, f);
    })
  );
  ctx.events.on("game:match-finished", (/** @type {any} */ { state }) =>
    safe("a match is over", () => {
      for (const [id, was] of [...started]) {
        const f = (state.fixtures || []).find((/** @type {any} */ x) => x && x.id === id) || was;
        const team = sideOf(state, f);
        const r = R.result(f, team);
        if (!r.over) continue;
        started.delete(id);
        if (team == null || !r.real || !r.won) continue;
        count(state, "series");
        if (r.final && !f.rlcRoadCup) count(state, "titles"); // (Road to Pro says itself who won a cup)
      }
    })
  );
  ctx.events.on("road-to-pro:cup", (/** @type {any} */ { state, place }) => Number(place) === 1 && count(state, "titles"));
  ctx.events.on("ranked:game", (/** @type {any} */ x) => x && x.how === "rl" && x.won && count(ctx.game.state(), "ranked"));
  ctx.events.on("game:career-loaded", () => started.clear());

  // ------------------------------------------------------------------ for the window

  const pics = new Map();
  const thumb = (/** @type {string} */ key) => {
    if (!pics.has(key)) pics.set(key, safe("a design's picture", () => "data:image/png;base64," + fs.readFileSync(path.join(home, key.replace(R.STILL, ""), "thumb.png")).toString("base64")));
    return pics.get(key);
  };
  ctx.actions.register("view", () => {
    const d = data();
    return {
      themes: R.THEMES.map((x) => ({ id: x.id, icon: x.icon, title: t(x.title), task: t(x.task), n: d[x.count], steps: x.steps.map((s) => ({ key: s.key, name: nameOf(s.key), at: s.at, open: R.open(d, s.key), thumb: thumb(s.key), said: t(x.unit, { n: Math.min(d[x.count], s.at), at: s.at }) })) })),
      free: R.FREE.map((key) => ({ key, name: nameOf(key), thumb: thumb(key) })),
    };
  }, { duringMatch: true });

  // ------------------------------------------------------------------ our own drops: they come with a code (car-presets/gifts.js)

  const both = { duringMatch: true };
  const one = (/** @type {string} */ key) => ({ key, name: nameOf(key), thumb: thumb(key), anim: R.POOLS.animated.includes(key), open: R.open(data(), key) });
  /** every code of a drop is one drop: how many of them were opened */
  const opened = (/** @type {string} */ id) => (data().boxes[id] ? data().times[id] || 1 : 0);
  const waiting = () => (typeof decals.boxes === "function" ? safe("the drops with a code", () => decals.boxes()) || [] : [])
    .map((/** @type {any} */ b) => ({ ...b, left: Math.max(1, Number(b.n) || 1) - opened(b.id) }))
    .filter((/** @type {any} */ b) => b.left > 0);
  /** { waiting: [{ id, name, kind, left }], pools: { animated, static: [{ key, name, thumb, anim, open }] } } */
  const boxes = () => ({ waiting: waiting(), pools: Object.fromEntries(Object.entries(R.POOLS).map(([k, list]) => [k, list.map(one)])) });
  ctx.actions.register("boxes", boxes, both);
  /** { id } -> { ok, kind, got, past } | { ok: false, why: "gone" | "all" }. What came out is written down before anybody sees it */
  ctx.actions.register("openBox", (/** @type {any} */ p) => {
    const box = waiting().find((/** @type {any} */ b) => b.id === String(p && p.id));
    if (!box) return { ok: false, why: "gone" };
    const d = data();
    const key = R.draw(d, box.kind, Math.random);
    if (!key) return { ok: false, why: "all" }; // it waits for the next designs
    const pool = R.POOLS[/** @type {"animated" | "static"} */ (box.kind)];
    const past = Array.from({ length: 44 }, () => one(pool[Math.floor(Math.random() * pool.length)]));
    d.times[box.id] = opened(box.id) + 1;
    d.boxes[box.id] = key;
    d.won.push(key);
    keep();
    ctx.log.info(`a drop of ours: ${key}`);
    if (typeof decals.told === "function") decals.told();
    return { ok: true, id: box.id, kind: box.kind, name: box.name, got: one(key), past };
  }, both);

  // ------------------------------------------------------------------ new decals without an update (shelf.js)

  const conf = net.config();
  const shelf = Shelf.create({ dir: () => path.join(ctx.filesDir, "shelf"), url: conf.shelf || "", keys: conf.keys || [], fetchFile: net.fetchFile, open: (f, k) => packages.open(f, k, conf.keys || []), asWrap, log: ctx.log });
  if (typeof decals.more === "function") off.push(decals.more(() => shelf.taken()));
  const online = () => ctx.settings.get("shelf") !== false;
  const pic = (/** @type {string | null} */ f) => (f ? safe("a decal's picture", () => "data:image/png;base64," + fs.readFileSync(f).toString("base64")) : null);
  /** the player has it already, by a code */
  const byCode = (/** @type {string} */ id) => !!safe("the garage's decals", () => decals.list().some((/** @type {any} */ d) => d.id === id));
  /** { on, online, why, list }; look: ask the internet for the newest list */
  ctx.actions.register("shelf", async (/** @type {any} */ p) => {
    if (!shelf.on()) return { on: false, online: false, list: [] };
    const r = online() ? await shelf.refresh(!!(p && p.look)) : { ok: true, why: "" };
    return { on: true, online: online(), why: r.ok ? "" : r.why, list: (await shelf.list()).map((x) => ({ ...x, have: x.have || byCode(x.id), thumb: pic(x.thumb) })) };
  }, both);
  ctx.actions.register("shelfGet", async (/** @type {any} */ p) => {
    const r = online() ? await shelf.get(String((p && p.id) || "")) : { ok: false, why: "off" };
    if (r.ok && typeof decals.again === "function") decals.again(), decals.told();
    return r;
  }, both);
  if (ctx.ui && typeof ctx.ui.snapshot === "function") ctx.ui.snapshot(() => ({ shelf: shelf.on() }));
  return { deactivate: () => off.forEach((f) => f()) };
};
