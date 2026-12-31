"use strict";

/**
 * The matches of an event as a tree (pure, for the window): how the game's own bracket page has to draw a format it does
 * not know, the bracket inside a GSL group, and whom a club can meet next.
 *
 * A match says where its clubs come from: a / b = { seed } or { from: id, take: "winner" | "loser" }. That is so in the
 * game's own events and in ours (../historical/stages.js), so everything here works for both.
 */

const list = (x) => (Array.isArray(x) ? x : []);
const refs = (m) => [m.a, m.b].filter((r) => r && r.from);
const startsWith = (ev, prefix) => list(ev && ev.slots).filter((m) => m && m.id && m.id.startsWith(prefix) && !m.bye);

/** how many matches come before each one, and whether it is in the lower bracket @param {any[]} slots */
function placed(slots) {
  const by = new Map(slots.map((m) => [m.id, m]));
  const kept = new Map();
  const of = (id) => {
    if (kept.has(id)) return kept.get(id);
    const m = by.get(id);
    kept.set(id, { depth: 0, low: false, step: 0 });
    const from = refs(m).filter((r) => by.has(r.from)).map((r) => ({ ...of(r.from), lost: r.take === "loser" }));
    const low = m.stage === "lower" || (m.stage !== "final" && m.stage !== "semi" && m.stage !== "quarter" && from.some((f) => f.lost || f.low));
    // (a round of the lower bracket counts from the first one of it)
    const side = from.filter((f) => f.low === low && !(low && f.lost && !f.low));
    const x = { depth: Math.max(-1, ...from.map((f) => f.depth)) + 1, low, step: Math.max(-1, ...side.map((f) => f.step)) + 1 };
    kept.set(id, x);
    return x;
  };
  for (const m of slots) of(m.id);
  return kept;
}

/**
 * The playoffs of any format as the plan of the game's own bracket page: [{ id, col, group, letter, y }]. id without the
 * event's prefix, group in the game's own words (it translates them), y only for order.
 * @param {any} ev @param {any[]} [given] its matches when they are not in the event yet
 */
function planOf(ev, given) {
  const prefix = `E${ev.id}P-`;
  const slots = given || startsWith(ev, prefix);
  if (!slots.length) return [];
  const at = placed(slots);
  const cols = [...new Set(slots.map((m) => at.get(m.id).depth))].sort((a, b) => a - b);
  const most = Math.max(...slots.filter((m) => m.stage === "lower").map((m) => at.get(m.id).step), -1);
  const ups = Math.max(...slots.filter((m) => m.stage === "upper").map((m) => at.get(m.id).step), -1);
  const hybrid = slots.some((m) => m.stage === "quarter") && slots.some((m) => m.stage === "lower");
  const name = (m) => {
    const n = at.get(m.id).step + 1;
    if (m.stage === "final") return "GRAND FINAL";
    if (m.stage === "third") return "THIRD PLACE";
    if (m.stage === "tiebreak") return "TIEBREAK";
    if (m.stage === "quarter") return "QUARTERFINALS";
    // (the last round of the upper bracket is called "semi" where there is a lower one)
    if (m.stage === "semi") return most >= 0 && !hybrid && ups >= 0 && m.a && m.a.from && m.a.take === "winner" && !slots.some((x) => x.stage === "semi" && x !== m) ? "UPPER FINAL" : "SEMIFINALS";
    if (m.stage === "lower") return n === 1 ? "LOWER BRACKET ROUND 1" : n === most + 1 && most > 0 && !hybrid ? "LOWER FINAL" : `LOWER ROUND ${n}`;
    return most >= 0 ? (n === 1 ? "UPPER BRACKET ROUND 1" : `UPPER ROUND ${n}`) : `ROUND ${n}`;
  };
  const rank = (m) => ({ final: 1, third: 3, lower: 2 })[m.stage] || 0;
  const out = [];
  let n = 0;
  for (const c of cols) {
    const own = slots.filter((m) => at.get(m.id).depth === c).sort((a, b) => rank(a) - rank(b));
    own.forEach((m, i) => out.push({ id: m.id.slice(m.id.indexOf("P-") + 2), col: cols.indexOf(c), group: name(m), letter: n < 26 ? String.fromCharCode(65 + n) : String(n + 1), y: ((i + 0.5) / own.length) * 1000, i: n++ }));
  }
  return out;
}

/** the letters of the groups that are brackets, not tables: ["A", "B"] with their prefixes */
function groupsOf(ev) {
  return list(ev && ev.groups)
    .map((g, i) => ({ prefix: String(g.prefix || ""), letter: String.fromCharCode(65 + i), seeds: list(g.seeds) }))
    .filter((g) => g.prefix && startsWith(ev, g.prefix + "-").some((m) => refs(m).length));
}

/**
 * The bracket inside a group: { cols, rows, matches: [{ m, col, row, low, on }] }. on: the winner is through.
 * Upper bracket on top, the lower one below it; a lower match stands next to the one it leads to.
 */
function groupTree(ev, prefix) {
  const slots = startsWith(ev, prefix + "-");
  if (!slots.length) return null;
  const at = placed(slots);
  const goes = new Map();
  for (const m of slots) for (const r of refs(m)) if (r.take === "winner") goes.set(r.from, m.id);
  const row = new Map();
  let base = 0;
  for (const low of [false, true]) {
    const own = slots.filter((m) => at.get(m.id).low === low);
    const steps = [...new Set(own.map((m) => at.get(m.id).step))].sort((a, b) => b - a);
    // from the back: the last round in its order, every one before it next to where its winner goes
    let order = [];
    for (const s of steps) {
      const here = own.filter((m) => at.get(m.id).step === s);
      const next = (m) => { const i = order.indexOf(goes.get(m.id)); return i < 0 ? 99 : i; };
      here.sort((a, b) => next(a) - next(b) || slots.indexOf(a) - slots.indexOf(b));
      order = here.map((m) => m.id);
      here.forEach((m, i) => row.set(m.id, i));
    }
    const first = own.filter((m) => at.get(m.id).step === 0).sort((a, b) => row.get(a.id) - row.get(b.id));
    first.forEach((m, i) => row.set(m.id, base + i));
    for (const m of slots.filter((x) => own.includes(x) && at.get(x.id).step > 0).sort((a, b) => at.get(a.id).step - at.get(b.id).step)) {
      const from = refs(m).filter((r) => r.take === "winner" && row.has(r.from) && at.get(r.from).low === low).map((r) => row.get(r.from));
      row.set(m.id, from.length ? from.reduce((a, b) => a + b, 0) / from.length : base + row.get(m.id));
    }
    base += Math.max(1, first.length) + (low ? 0 : 0.6);
  }
  const cols = Math.max(...slots.map((m) => at.get(m.id).step)) + 1;
  return { cols, rows: base, matches: slots.map((m) => ({ m, col: at.get(m.id).step, row: row.get(m.id), low: at.get(m.id).low, on: !goes.has(m.id) })) };
}

/** the clubs that can still come out of a reference: one when it is decided, two when its match is known, more before that */
function mayBe(slots, ref, seeds, depth = 0) {
  if (!ref) return [];
  if (ref.seed != null) return seeds && seeds[ref.seed] != null ? [seeds[ref.seed]] : [];
  const m = slots.find((x) => x.id === ref.from);
  if (!m) return [];
  if (m.winner != null) return [ref.take === "winner" ? m.winner : m.winner === m.teamA ? m.teamB : m.teamA].filter((x) => x != null);
  if (depth > 2) return [];
  const side = (team, r) => (team != null ? [team] : mayBe(slots, r, seeds, depth + 1));
  return [...new Set([...side(m.teamA, m.a), ...side(m.teamB, m.b)])];
}

/**
 * What comes next for a club in a running event, or null when it is not in it (any more):
 *  { kind: "tree", now: { opp: [ids], bestOf, id }, win: next, lose: next }
 *     next = { to: "match", opp: [ids], bestOf } | { to: "through" } | { to: "title" } | { to: "out" } | { to: "third" }
 *  { kind: "table", left: [{ opp, bestOf }] }    the matches it still has in its group
 */
function ahead(ev, me) {
  if (!ev || me == null || ev.stage === "done") return null;
  const all = list(ev.slots).filter((m) => m && m.id && !m.bye);
  const open = all.find((m) => m.winner == null && (m.teamA === me || m.teamB === me));
  if (!open) return null;
  const prefix = open.id.slice(0, open.id.indexOf("-") + 1);
  const slots = all.filter((m) => m.id.startsWith(prefix));
  const group = list(ev.groups).find((g) => `${g.prefix}-` === prefix);
  const other = (m) => { const mine = m.teamA === me; const id = mine ? m.teamB : m.teamA; return id != null ? [id] : mayBe(slots, mine ? m.b : m.a, null); };
  if (!slots.some((m) => refs(m).length)) {
    // (a Swiss stage draws the next round by the records: nobody knows it before)
    if (!group || /-s\d+m\d+$/.test(open.id)) return null;
    const left = slots.filter((m) => m.winner == null && (m.teamA === me || m.teamB === me)).sort((a, b) => (a.round || 0) - (b.round || 0));
    return { kind: "table", left: left.map((m) => ({ opp: other(m)[0], bestOf: m.bestOf || null, id: m.id })) };
  }
  const after = (take) => {
    const next = slots.find((m) => refs(m).some((r) => r.from === open.id && r.take === take) && !m.resetOf);
    if (next) {
      const ref = next.a && next.a.from === open.id && next.a.take === take ? next.b : next.a;
      return { to: next.stage === "third" ? "third" : "match", opp: mayBe(slots, ref, null).filter((id) => id !== me), bestOf: next.bestOf || null };
    }
    if (take === "loser") return { to: open.stage === "final" && !group ? "second" : "out" };
    return { to: group ? "through" : open.stage === "third" ? "thirdPlace" : "title" };
  };
  return { kind: "tree", now: { opp: other(open), bestOf: open.bestOf || null, id: open.id }, win: after("winner"), lose: after("loser") };
}

/** how far a place in a group table takes: "up" straight into the upper bracket, "low" through, null out */
function zoneOf(ev, i) {
  const st = list(ev && ev.stages);
  const first = st[0];
  if (!first) return null;
  const n = Math.max(1, list(ev.groups).length || first.groups || 1);
  const through = first.each || Math.floor((first.adv || 0) / n);
  if (i >= through) return null;
  const last = st[st.length - 1];
  // the RLCS bracket: the best four may lose once
  const safe = last && last.t === "hybrid" ? 4 / n : through / 2;
  return i < safe ? "up" : "low";
}

module.exports = { planOf, groupsOf, groupTree, ahead, mayBe, zoneOf, placed };
if (typeof ctx === "object" && ctx) ctx.eventTree = module.exports;
