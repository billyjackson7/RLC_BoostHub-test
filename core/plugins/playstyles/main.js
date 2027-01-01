// @ts-check
"use strict";

const S = require("./logic");

/**
 * Playstyles (main process): the manager's choice for each player of his club, and learning new ones.
 *
 * Everything asks the game's own setup/player-bots.playstyleFor(player) for a style: the cards, the attributes, the
 * playstyle coach, BoostHub Brain. So the choice is put in there, once. Which bot then plays is the Bots plugin's part
 * (bot-tuning: it asks chosen(), and says through the service "bot-styles" which bots there are at his strength).
 */
/** @param {any} ctx */
module.exports = function activate(ctx) {
  const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
  const say = (/** @type {any} */ x, /** @type {any} */ v) => ctx.t(x, v);
  const no = (/** @type {string} */ error, /** @type {any} */ text, /** @type {any} */ v) => ({ ok: false, error, message: say(text, v) });
  const svc = (/** @type {string} */ id) => (ctx.services.has(id) ? ctx.services.get(id) : null);

  /** the game's module, and its playstyleFor under ours @type {any} */
  let pb = null;
  /** @type {((p: any, ...rest: any[]) => any) | null} */ let original = null;
  /** @type {any} */ let ours = null;
  function wrap() {
    if (original) return true;
    try {
      const req = ctx.game.get("main", "require");
      pb = typeof req === "function" ? req("./setup/player-bots") : null;
    } catch (e) {
      pb = null;
    }
    if (!pb || typeof pb.playstyleFor !== "function") return false;
    const next = (original = pb.playstyleFor);
    ours = pb.playstyleFor = function (/** @type {any} */ player, /** @type {any[]} */ ...rest) {
      const base = /** @type {any} */ (next).call(this, player, ...rest);
      return original ? S.now(player, base) : base;
    };
    return true;
  }
  const baseOf = (/** @type {any} */ p) => {
    try {
      return wrap() && original ? original.call(pb, p) : null;
    } catch (e) {
      return null;
    }
  };

  const isManager = (/** @type {any} */ state) => !!state && Array.isArray(state.players) && ctx.game.careerType(state) === "manager";
  const squad = (/** @type {any} */ state) => state.players.filter((/** @type {any} */ p) => p && !p.retired && !p.isUser && p.id !== state.userPlayerId && p.teamId === state.userTeamId);
  const tierOf = (/** @type {any} */ state) => (svc("staff") ? Number(svc("staff").tier(state, "playstyle_coach")) || 0 : 0);
  const pupil = (/** @type {any} */ state) => squad(state).find((/** @type {any} */ p) => (S.read(p) || {}).learn) || null;
  const NAMES = /** @type {Record<string, string>} */ ({ bruiser: "Bruiser", relentless: "Relentless", tiki_taka: "Tiki Taka", anticipate: "Anticipate", technical: "Technical", trickster: "Trickster" });
  function lessonOf(/** @type {any} */ state) {
    const p = pupil(state);
    const l = p && /** @type {any} */ (S.read(p)).learn;
    if (!l) return null;
    const tier = tierOf(state);
    const all = S.weeks((baseOf(p) || {}).main, l.style, p.age, tier || 1);
    return { id: p.id, player: p.name, style: l.style, name: NAMES[l.style], left: Math.max(1, Math.ceil(all * (1 - l.done) - 0.01)), done: l.done, paused: !tier };
  }

  ctx.services.provide("playstyles", {
    chosen: S.chosen,
    /** what the playstyle coach is teaching, for his page: { player, style, name, left (weeks), paused } or null */
    lesson: (/** @type {any} */ state) => (isManager(state) ? lessonOf(state) : null),
  });

  // ------------------------------------------------------------------ the player's page

  function view(/** @type {any} */ q) {
    const state = ctx.game.state();
    const p = isManager(state) ? squad(state).find((/** @type {any} */ x) => x.id === Number(q && q.id)) : null;
    const base = p && baseOf(p);
    if (!base) return { ok: false };
    const bots = svc("bot-styles");
    // { why: "v1" | "original" | "preset" | "off" | null, brain, bots: { bruiser: the bot's name | null, ... } }
    const play = bots ? bots.forPlayer(state, p) : { why: "off", bots: {} };
    const can = S.knownBy(p, base);
    const r = S.read(p);
    const tier = tierOf(state);
    return {
      ok: true,
      id: p.id,
      name: p.name,
      main: base.main,
      play: S.chosen(p),
      why: play.why || null,
      brain: !!play.brain,
      byHand: !!p.rlcAttrs,
      tier,
      max: S.MAX,
      lesson: lessonOf(state),
      learning: (r && r.learn && r.learn.style) || null,
      styles: [...can, ...S.KEYS.filter((/** @type {string} */ k) => !can.includes(k))].map((k) => ({ key: k, name: NAMES[k], knows: can.includes(k), bot: (play.bots || {})[k] || null, weeks: can.includes(k) ? 0 : S.weeks(base.main, k, p.age, tier || 1) })),
      full: can.length >= S.MAX,
    };
  }
  /** one change of a player of the own club, saved; the answer is his view again */
  const change = (/** @type {string} */ name, /** @type {(p: any, r: any, q: any, state: any) => any} */ run) =>
    ctx.actions.register(
      name,
      (/** @type {any} */ q) => {
        const state = ctx.game.state();
        const p = isManager(state) ? squad(state).find((/** @type {any} */ x) => x.id === Number(q && q.id)) : null;
        if (!p || !baseOf(p)) return no("player", L("Nur für Spieler deines Clubs.", "Only for players of your club."));
        const r = S.read(p) || { play: null, at: null, knows: [], learn: null };
        const bad = run(p, r, q, state);
        if (bad) return bad;
        S.write(p, r);
        ctx.log.info(`playstyles: ${p.name} ${name} ${q.style || "-"}`);
        ctx.events.emit("playstyles:changed", { id: p.id });
        return view(q);
      },
      { saves: true }
    );
  ctx.actions.register("view", view);
  change("play", (p, r, q) => {
    if (q.style != null && !S.knownBy(p, baseOf(p)).includes(q.style)) return no("style", L("Diesen Spielstil kann er nicht.", "He does not know this playstyle."));
    r.play = q.style == null ? null : q.style;
    r.at = r.play ? p.teamId : null;
  });
  change("learn", (p, r, q, state) => {
    if (q.style == null) return void (r.learn = null);
    const can = S.knownBy(p, baseOf(p));
    const busy = pupil(state);
    if (!S.known(q.style) || can.includes(q.style)) return no("style", L("Diesen Spielstil kann er schon.", "He knows this playstyle already."));
    if (can.length >= S.MAX) return no("full", L("Mehr als drei Spielstile kann niemand.", "Nobody can play more than three playstyles."));
    if (!tierOf(state)) return no("coach", L("Dafür braucht es einen Spielstil-Coach.", "This needs a playstyle coach."));
    if (busy && busy !== p) return no("busy", L("Der Coach arbeitet gerade mit {name}.", "The coach is working with {name} right now."), { name: busy.name });
    // (starting over with another style: what he had begun is gone)
    if (!r.learn || r.learn.style !== q.style) r.learn = { style: q.style, done: 0, on: state.currentDate };
  });

  // ------------------------------------------------------------------ the coach's work, day by day

  ctx.events.on("game:day-advanced", (/** @type {any} */ { state }) => {
    if (!isManager(state)) return;
    for (const p of squad(state)) {
      const l = (S.read(p) || {}).learn;
      if (!l) continue;
      const days = Math.round((Date.parse(state.currentDate) - Date.parse(l.on)) / 864e5);
      // (he was away at another club: that time taught him nothing)
      if (!S.study(p, baseOf(p), tierOf(state), days > 0 && days <= 14 ? days : 0, state.currentDate)) continue;
      ctx.events.emit("playstyles:changed", { id: p.id });
      const mail = {
        title: say(L("{name} kann jetzt {style}", "{name} can play {style} now"), { name: p.name, style: NAMES[l.style] }),
        body: say(L("Der Spielstil-Coach ist mit ihm fertig. Im Profil von {name} wählst du, ob er so spielen soll.", "The playstyle coach is done with him. In {name}'s profile you choose whether he shall play that way."), { name: p.name }),
      };
      // (the coach writes it: it stands among the staff's reports, with his name under it)
      const staff = svc("staff");
      if (staff && typeof staff.mail === "function") staff.mail(state, "playstyle_coach", mail);
      else ctx.career.mail(mail, state);
    }
  });

  if (!wrap()) ctx.log.warn("setup/player-bots was not found: no playstyles to choose from");
  return {
    deactivate() {
      if (pb && pb.playstyleFor === ours) pb.playstyleFor = original;
      original = null; // (somebody wrapped on top of us: ours lets everything through)
    },
  };
};
