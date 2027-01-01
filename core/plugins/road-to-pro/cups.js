"use strict";

/**
 * What a cup is, for the page "Cups & RLCS" (cups-ui.js): its stages and how one is out of them, how closely scouts look,
 * and the bracket of a cup that is being played. Pure functions, the same in the main process, in Node and in the window
 * (cups-ui.js reads ctx.roadCups). The rules themselves are in circuit.js, bracket.js and world.js.
 */

const count = (x) => (Array.isArray(x) ? x.length : Number(x) || 0);

// ------------------------------------------------------------------ scouts

/** what the size of a cup is worth to a scout: community, D, C, B, the RLCS and its finals */
const TIER_EYE = { G: 0, D: 1, C: 2, B: 3, A: 3, S: 3 };
/**
 * How closely scouts look at a cup: 1 a little, 2, 3 very closely. 3v3 is what clubs play, and more money brings more eyes.
 * It is no decoration: a run shown to scouts counts by it (main.js interestOf).
 */
function eye(e) {
  const mode = Number(e && e.mode) || 3;
  const n = (TIER_EYE[e && e.tier] || 0) + (mode === 3 ? 1 : mode === 2 ? 0.5 : 0) + (Number(e && e.prize) >= 100 ? 0.5 : 0);
  return n >= 2 ? 3 : n >= 1 ? 2 : 1;
}
/** what a good run is worth when a club looks at it; one from before the eye was kept counts as it always did */
const shown = (run) => (!run || !(run.wins > 0) ? 1 : [1, 1, 1.4, 1.7][run.eye || (run.mode === 3 ? 2 : 1)]);

// ------------------------------------------------------------------ the stages

const KO = { 64: "Round of 64", 32: "Round of 32", 16: "Round of 16", 8: "Quarterfinals", 4: "Semifinals", 2: "Grand Final" };
/** the phases of a cup outside the RLCS, from its stages: single elimination, with a qualifier half of the field skips it */
function cupPhases(stages = []) {
  const open = stages[0] === "Open Qualifiers" && stages.length >= 4, main = 2 ** (stages.length - Number(open));
  return { teams: open ? main + main / 2 : main, phases: [...(open ? [{ type: "rec", name: "Open Qualifiers", win: 1, loss: 1 }] : []), { type: "ko", byes: open ? main / 2 : 0 }] };
}
/**
 * The stages one after another, and which of them belong together:
 *   stages  { name, in, out, bestOf, skip: how many teams are through to it already }
 *   parts   { name, rule, from, to, groups?, top? }, rule: "one" a single match, "ko", "rec2" / "rec3" by record, "gsl" groups
 *           by record, "groups" everybody plays everybody, "hybrid" the RLCS playoffs
 */
function format(phases, teams, bestOf = 3, bestOfFinals = bestOf) {
  const stages = [], parts = [], final = phases.length - 1;
  let left = teams - phases.slice(1).reduce((n, p) => n + count(p.byes), 0);
  phases.forEach((p, i) => {
    const skip = i ? count(p.byes) : 0, from = stages.length;
    left += skip;
    const add = (name, out, more) => (stages.push({ name, in: left, out, bestOf: i === final && p.type !== "rec" && p.type !== "groups" ? bestOfFinals : bestOf, ...more }), (left = out));
    const part = { name: p.name || "Playoffs", rule: "ko", from };
    if (p.type === "rec") {
      part.rule = p.win === 1 ? "one" : p.groups > 1 && /group/i.test(p.name) ? "gsl" : "rec" + p.loss;
      add(p.name, left / 2, { win: p.win, skip });
    } else if (p.type === "groups") {
      Object.assign(part, { rule: "groups", groups: 4, top: p.top });
      add(p.name, 4 * p.top, { skip });
    } else if (p.type === "hybrid") {
      part.rule = "hybrid";
      add("Playoffs", 4, { skip });
      add("Semifinals", 2);
      add("Grand Final", 1);
    } else for (let first = true; left > (p.to || 1); first = false) add(KO[left] || "Playoffs", left / 2, first ? { skip } : {});
    parts.push({ ...part, to: stages.length - 1 });
  });
  return { teams, stages, parts };
}

// ------------------------------------------------------------------ the bracket

/**
 * A draw as it looks on a page, stage by stage in the order of format():
 *   { type: "ko", matches: [match] }                          (also the one match of a qualifier)
 *   { type: "rec", records: [{ w, l, n, me }], matches }      how many teams stand where; matches: the round that is on
 *   { type: "groups", tables: [[{ name, me, w, l }]] }
 *   { type: "hybrid", at: { up, low1, low2, low, semi, final } } each a list of matches, once for all three stages of it
 * match: { a, b, win: 0 | 1 | null, me, score? } with a and b = { name, me, human }. mine: the user's results by stage,
 * { won, score } in a knockout, { w, l } by record. rounds: the user's own series (entry.rounds), for the scores.
 */
function bracket(draw, rounds = []) {
  if (!draw || draw.v !== 2 || !Array.isArray(draw.phases)) return null;
  const team = new Map(draw.teams.map((x) => [x.key, { name: x.name, me: x.key === "user", human: x.key === "user" || x.human != null }]));
  const played = (draw.log || []).slice();
  if (draw.winner == null && draw.pairs?.length) played.push(draw.pairs.map(([a, b]) => [a, b, null]));
  let at = 0, series = 0;
  const match = ([a, b, w]) => {
    const x = team.get(a), y = team.get(b), me = a === "user" || b === "user";
    const out = { a: x, b: y, win: w == null ? null : w === a ? 0 : 1, me };
    if (me && w != null) {
      const s = /^(\d+)\D+(\d+)$/.exec(String(rounds[series++]?.score || ""));
      // the score is kept from the user's side; in the bracket it stands beside the names
      if (s) out.score = a === "user" ? [Number(s[1]), Number(s[2])] : [Number(s[2]), Number(s[1])];
    }
    return out;
  };
  const stages = [], mine = [];
  const own = (i, list) => {
    const m = list.find((x) => x.me && x.win != null);
    if (m) mine[i] = { won: (m.win === 0) === m.a.me, score: m.score ? (m.a.me ? m.score : [m.score[1], m.score[0]]) : null };
  };
  for (const p of draw.phases) {
    const i = stages.length;
    if (p.type === "ko") {
      let first = true;
      do {
        const list = (played[at] || []).map(match);
        if (!list.length) break;
        at++;
        own(stages.length, list);
        stages.push({ type: "ko", matches: list });
        first = false;
        if (list.some((x) => x.win == null) || list.length === (p.to || 1)) break;
      } while (at < played.length);
      if (first) break;
    } else if (p.type === "rec") {
      const rec = new Map();
      let now = [], all = [];
      while (at < played.length) {
        now = played[at].map(match);
        played[at].forEach(([a, b, w]) => {
          for (const k of [a, b]) {
            if (!rec.has(k)) rec.set(k, [0, 0]);
            if (w != null) rec.get(k)[k === w ? 0 : 1]++;
          }
        });
        all = all.concat(now);
        at++;
        if (now.some((x) => x.win == null) || ![...rec.values()].some(([w, l]) => w < p.win && l < p.loss)) break;
      }
      if (!rec.size) break;
      const me = rec.get("user");
      if (p.win === 1) {
        own(i, all);
        stages.push({ type: "ko", matches: all });
      } else {
        const by = new Map();
        for (const [k, [w, l]] of rec) {
          const id = w + "-" + l, row = by.get(id) || { w, l, n: 0, me: false };
          row.n++;
          row.me = row.me || k === "user";
          by.set(id, row);
        }
        if (me) mine[i] = { w: me[0], l: me[1] };
        stages.push({ type: "rec", win: p.win, loss: p.loss, records: [...by.values()], matches: now.some((x) => x.win == null) ? now.filter((x) => x.me) : [] });
      }
    } else if (p.type === "groups") {
      const first = played[at];
      if (!first) break;
      const tables = [0, 1, 2, 3].map((g) => first.slice(g * 2, g * 2 + 2).flatMap(([a, b]) => [a, b]).map((key) => ({ key, ...team.get(key), w: 0, l: 0 })));
      const row = (k) => tables.flat().find((x) => x.key === k);
      let now = [];
      for (let n = 0; n < 3 && at < played.length; n++, at++) {
        now = played[at].map(match);
        for (const [a, b, w] of played[at]) if (w != null) (row(w).w++, row(w === a ? b : a).l++);
        if (now.some((x) => x.win == null)) {
          at++;
          break;
        }
      }
      tables.forEach((list) => list.sort((a, b) => b.w - a.w || a.l - b.l));
      const me = row("user");
      if (me) mine[i] = { w: me.w, l: me.l };
      stages.push({ type: "groups", top: p.top, tables: tables.map((list) => list.map(({ key, ...x }) => x)), matches: now.some((x) => x.win == null) ? now.filter((x) => x.me) : [] });
    } else if (p.type === "hybrid") {
      const first = played[at];
      if (!first) break;
      const names = first.length === 6 ? [null, "low2", "low", "semi", "final"] : [null, "low", "semi", "final"];
      const pos = {};
      names.forEach((name) => {
        if (at >= played.length) return;
        const list = played[at++].map(match);
        if (name) pos[name] = list;
        else Object.assign(pos, { up: list.slice(0, 2), low1: list.slice(2) });
        own(name === "final" ? i + 2 : name === "semi" ? i + 1 : i, list);
      });
      const x = { type: "hybrid", twelve: first.length === 6, at: pos };
      stages.push(x, x, x);
    }
    // what is not over has no stage after it yet
    if ((played[at - 1] || []).some(([, , w]) => w == null)) break;
  }
  return { stages, mine, winner: draw.winner != null ? team.get(draw.winner) || null : null };
}

module.exports = { eye, shown, cupPhases, format, bracket };
if (typeof ctx === "object" && ctx) ctx.roadCups = module.exports;
