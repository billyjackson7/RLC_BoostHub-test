"use strict";

/**
 * How the bots feel, as the hub sees it (pure): the rules of relay/mood.py on the moments our BakkesMod plugin reports.
 * The process beside a match forgets everything when a game ends; this keeps it for the next game of the series, changes
 * how strong they are then (a point or two), and tells the casters and the result screen.
 */
const TILT = -45, FLOW = 45;
const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(b, v));
const plain = (/** @type {any} */ s) => String(s || "").replace(/^\[[^\]]*\]\s*/, "");

module.exports = function makeMood() {
  /** @type {{ key: string, bots: Map<string, { v: number, my: boolean, demos: number, state: string }>, kick: number[], soon: number, game: number }} */
  let now = { key: "", bots: new Map(), kick: [0, 0], soon: 0, game: 0 };

  /** a bot of the match (or of the next game of its series) is built @param {string} key @param {string} name @param {boolean} my */
  function seen(key, name, my) {
    if (key !== now.key) now = { key, bots: new Map(), kick: [0, 0], soon: 0, game: 0 };
    if (!now.bots.has(name)) now.bots.set(name, { v: 0, my, demos: 0, state: "" });
  }
  const move = (/** @type {any} */ b, /** @type {number} */ by) => void (b.v = clamp(b.v + by, -100, 100));

  /**
   * One moment of the match. @param {any} e bm:match-event
   * @returns {{ name: string, my: boolean, state: "tilt"|"flow", v: number }[]} who tipped over with it
   */
  function feed(e) {
    if (!e || !now.bots.size) return [];
    const at = Number(e.at) || 0;
    if (e.type === "kickoff") (now.game++, (now.kick = [0, 0]), (now.soon = at));
    if (e.type === "goal") {
      const [mine, their] = Array.isArray(e.score) ? e.score.map(Number) : [0, 0];
      const lead = e.my ? mine - their : their - mine;
      const late = !e.ot && Number(e.left) <= 1;
      const soon = now.soon && at - now.soon < 11000;
      const out = e.my ? 1 : 0;
      now.kick[out] = soon ? now.kick[out] + 1 : 0;
      now.kick[1 - out] = 0;
      for (const [name, b] of now.bots) {
        if (b.my === !!e.my) move(b, (plain(e.player) === name ? 26 : 10) + (late && lead <= 0 ? 22 : 0) + (lead >= 2 ? 6 : 0));
        else move(b, -(9 + (late ? 30 : 0) + (now.kick[out] >= 2 ? 16 : 0) + (lead >= 3 ? 8 : 0)));
        if (plain(e.player) === name) b.demos = 0;
      }
      now.soon = at + 6000; // (the next kickoff: a celebration and a countdown later)
    }
    const who = now.bots.get(plain(e.player));
    if ((e.type === "save" || e.type === "epic-save") && who) move(who, e.type === "save" ? 9 : 16);
    if (e.type === "demo") {
      if (who) who.demos = 0;
      const gone = now.bots.get(plain(e.victim));
      if (gone) move(gone, ++gone.demos < 3 ? -4 : -20);
    }
    /** @type {any[]} */ const out = [];
    for (const [name, b] of now.bots) {
      const state = b.v <= TILT ? "tilt" : b.v >= FLOW ? "flow" : "";
      if (state && state !== b.state) out.push({ name, my: b.my, state, v: Math.round(b.v) });
      if (state || Math.abs(b.v) < 25) b.state = state;
    }
    return out;
  }
  /** a game is over: a part of it goes along into the next one */
  const between = () => now.bots.forEach((b) => ((b.v = Math.round(b.v * 0.6)), (b.demos = 0)));
  const of = (/** @type {string} */ name) => (now.bots.get(name) || { v: 0 }).v;
  return {
    seen, feed, between, of,
    /** rating points for the next game */
    points: (/** @type {string} */ name) => Math.round(clamp(of(name) / 40, -2, 2) * 2) / 2,
    /** { name: value } for the process beside the match */
    starts: () => Object.fromEntries([...now.bots].filter(([, b]) => b.v).map(([name, b]) => [name, Math.round(b.v)])),
    key: () => now.key,
    clear: () => void (now = { key: "", bots: new Map(), kick: [0, 0], soon: 0, game: 0 }),
  };
};
Object.assign(module.exports, { TILT, FLOW });
