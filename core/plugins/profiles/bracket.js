"use strict";

/**
 * The matches of an event, ready to be drawn (pure, for the wiki): every stage as groups, a Swiss table or a bracket with
 * a place for each match. It takes what the game, the event formats, the cups and the recorded RLCS keep, all in one shape:
 *
 *   match  { id, a, b, ra, rb, winner, score: [x, y] | null, bestOf, round, side, fx }
 *          a / b: club ids; ra / rb: where a club comes from, { seed } or { from: id, take: "winner" | "loser" }
 *          side: what the game calls the match ("upper", "lower", "quarter", "semi", "final", "third", "group", "r16" ...)
 */

const list = (x) => (Array.isArray(x) ? x : []);
const from = (r) => (r && r.from ? r : null);

/** where the clubs of a bracket came from, read off the results when nothing says it (the recorded seasons, finished cups) */
function linked(matches) {
  if (matches.some((m) => from(m.ra) || from(m.rb))) return matches;
  const order = matches.map((m, i) => ({ m, i })).sort((x, y) => (x.m.round || 0) - (y.m.round || 0) || String(x.m.date || "").localeCompare(String(y.m.date || "")) || x.i - y.i);
  const last = new Map();
  const out = new Map();
  for (const { m } of order) {
    const ref = (id) => {
      const was = id == null ? null : last.get(id);
      return was ? { from: was.id, take: was.winner === id ? "winner" : "loser" } : null;
    };
    out.set(m.id, { ...m, ra: ref(m.a), rb: ref(m.b) });
    for (const id of [m.a, m.b]) if (id != null) last.set(id, m);
  }
  return matches.map((m) => out.get(m.id));
}

/** a match lost is not a way into a match for the winner: what is drawn hangs on who won */
function layout(given) {
  const matches = linked(list(given));
  const by = new Map(matches.map((m) => [m.id, m]));
  const refs = (m) => [from(m.ra), from(m.rb)].filter((r) => r && by.has(r.from));
  const depth = new Map();
  const depthOf = (id) => {
    if (depth.has(id)) return depth.get(id);
    depth.set(id, 0); // (a circle would be a fault of the data, not a reason to hang)
    const d = Math.max(-1, ...refs(by.get(id)).map((r) => depthOf(r.from))) + 1;
    depth.set(id, d);
    return d;
  };
  for (const m of matches) depthOf(m.id);

  // the lower bracket: who plays there has lost before
  const low = new Map();
  const lowOf = (m) => {
    if (low.has(m.id)) return low.get(m.id);
    low.set(m.id, false);
    const v = m.side === "lower" || (!["final", "semi", "quarter", "third", "upper"].includes(m.side) && refs(m).some((r) => r.take === "loser" || lowOf(by.get(r.from))));
    low.set(m.id, v);
    return v;
  };
  for (const m of matches) lowOf(m);
  /** is anybody from the lower bracket on the way to this match: such a half stands under the one without */
  const mixedWith = new Map();
  const mixedOf = (id) => {
    if (mixedWith.has(id)) return mixedWith.get(id);
    mixedWith.set(id, 0);
    const v = low.get(id) ? 2 : Math.min(1, Math.max(0, ...refs(by.get(id)).filter((r) => r.take === "winner").map((r) => mixedOf(r.from))));
    mixedWith.set(id, v);
    return v;
  };
  // a bracket in which somebody can lose and go on names its two halves
  const halves = matches.some((m) => low.get(m.id));

  // every winner goes to one match: a tree from the last match back, the upper half above the lower one
  const kids = new Map(matches.map((m) => [m.id, refs(m).filter((r) => r.take === "winner").map((r) => r.from)]));
  const has = new Set([...kids.values()].flat());
  const row = new Map();
  let next = 0;
  const seen = new Set();
  const place = (id) => {
    if (seen.has(id)) return row.get(id) || 0;
    seen.add(id);
    const own = (kids.get(id) || []).filter((k) => !seen.has(k));
    own.sort((x, y) => mixedOf(x) - mixedOf(y));
    const at = own.map(place);
    const r = at.length ? at.reduce((a, b) => a + b, 0) / at.length : next++;
    row.set(id, r);
    return r;
  };
  const roots = matches.filter((m) => !has.has(m.id));
  const rank = (m) => (m.side === "third" ? 2 : low.get(m.id) ? 1 : 0);
  roots.sort((x, y) => rank(x) - rank(y) || matches.indexOf(x) - matches.indexOf(y));
  for (const r of roots) place(r.id);

  const cols = Math.max(-1, ...depth.values()) + 1;
  apart(matches, depth, row);
  const rows = Math.max(-1, ...row.values()) + 1;
  const out = matches.map((m) => ({
    ...m,
    col: m.side === "third" ? cols - 1 : depth.get(m.id),
    row: row.get(m.id),
    low: !!low.get(m.id),
    in: kids.get(m.id),
  }));
  name(out, cols, halves);
  return { cols, rows, halves, matches: out };
}

/** two matches of one round never lie on each other */
function apart(matches, depth, row) {
  const byCol = new Map();
  for (const m of matches) byCol.set(depth.get(m.id), [...(byCol.get(depth.get(m.id)) || []), m.id]);
  for (const ids of byCol.values()) {
    ids.sort((a, b) => row.get(a) - row.get(b));
    for (let i = 1; i < ids.length; i++) if (row.get(ids[i]) < row.get(ids[i - 1]) + 1) row.set(ids[i], row.get(ids[i - 1]) + 1);
  }
}

/** what each round is called: a key for the words of the page and its number */
function name(matches, cols, halves) {
  const steps = (lower) => [...new Set(matches.filter((m) => m.low === lower && !["final", "third"].includes(m.side)).map((m) => m.col))].sort((a, b) => a - b);
  const up = steps(false);
  const down = steps(true);
  const left = (m) => matches.filter((x) => x.col === m.col && x.low === m.low && x.side !== "third").length;
  const open = matches.filter((m) => !m.low && m.side !== "third" && !matches.some((x) => list(x.in).includes(m.id)));
  const single = !halves && open.length === 1;
  for (const m of matches) {
    const n = (m.low ? down : up).indexOf(m.col) + 1;
    if (m.side === "third") m.name = ["third"];
    else if (m.side === "final" || (single && m === open[0])) m.name = ["final"];
    else if (m.low) m.name = n === down.length && n > 1 && left(m) === 1 ? ["lowfinal"] : ["low", n];
    else if (m.side === "quarter") m.name = ["quarter"];
    else if (halves && m.side !== "semi") m.name = n === up.length && n > 1 && left(m) === 1 ? ["upfinal"] : ["up", n];
    else if (halves && left(m) === 1) m.name = ["upfinal"];
    else if (m.side === "semi" || (single && m.col === cols - 2)) m.name = ["semi"];
    else if (single && m.col === cols - 3) m.name = ["quarter"];
    else m.name = ["round", n];
  }
}

/** a table of the clubs in these matches, best first: { id, w, l, gw, gl } @param {any[]} matches @param {any[]} [seeds] */
function table(matches, seeds) {
  const by = new Map();
  const row = (id) => by.get(id) || (by.set(id, { id, w: 0, l: 0, gw: 0, gl: 0 }), by.get(id));
  for (const id of list(seeds)) if (id != null && id >= 0) row(id);
  for (const m of matches) {
    if (m.a == null || m.b == null) continue;
    const a = row(m.a);
    const b = row(m.b);
    if (m.winner == null) continue;
    (m.winner === m.a ? a : b).w++;
    (m.winner === m.a ? b : a).l++;
    if (!m.score) continue;
    a.gw += m.score[0];
    a.gl += m.score[1];
    b.gw += m.score[1];
    b.gl += m.score[0];
  }
  const order = new Map([...by.keys()].map((id, i) => [id, i]));
  return [...by.values()].sort((x, y) => y.w - x.w || x.l - y.l || y.gw - y.gl - (x.gw - x.gl) || order.get(x.id) - order.get(y.id));
}

/** is this stage a bracket: somebody's next match depends on the one before @param {any[]} matches */
const isTree = (matches) => matches.some((m) => from(m.ra) || from(m.rb)) || matches.some((m) => m.side && m.side !== "group");

/**
 * One stage.
 * @param {{ kind?: string, name?: string | null, matches: any[], groups?: { name: string, matches: any[], seeds?: any[] }[] }} s
 */
function stage(s) {
  if (s.groups) {
    return {
      kind: "groups", name: s.name || "groups", done: s.groups.every((g) => g.matches.every((m) => m.winner != null)),
      groups: s.groups.map((g) => {
        const tree = g.matches.some((m) => from(m.ra) || from(m.rb));
        return { name: g.name, table: table(g.matches, g.seeds), ...(tree ? { tree: layout(g.matches) } : { rounds: rounds(g.matches) }) };
      }),
    };
  }
  const done = s.matches.every((m) => m.winner != null);
  if (s.kind === "swiss" || (!s.kind && !isTree(s.matches))) return { kind: "swiss", name: s.name || "swiss", done, table: table(s.matches), rounds: rounds(s.matches) };
  return { kind: "tree", name: s.name || "playoffs", done, tree: layout(s.matches) };
}
function rounds(matches) {
  const all = [...new Set(matches.map((m) => m.round || 0))].sort((a, b) => a - b);
  return all.map((r) => matches.filter((m) => (m.round || 0) === r));
}

module.exports = { layout, table, stage, rounds, linked };
