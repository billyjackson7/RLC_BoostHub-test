"use strict";

/**
 * The format of a fixed event (pure): what can be chosen, what that means as stages, and whether it fits.
 *
 * A format is the one of hosting a tournament (../tournaments/logic.js), so both pages have the same controls:
 *   { size, format: { type, groupKind, groups, advance, wins, losses, cutTo, playoff, third, reset },
 *     bo: { qualifier, groups, swiss, playoffs, semi, final } }
 * and it is played by the stages of RLCS History (../historical/stages.js). On top of hosting there is the playoff
 * bracket the RLCS plays ("rlcs"): the best four may lose once before the semi-finals, the others may not.
 */

const Logic = require("../tournaments/logic");
const S = require("../historical/stages");

const KINDS = ["open", "major", "lcq", "worlds", "ewc"];
const SIZES = [8, 12, 16, 20, 24, 32];
/** the RLCS bracket knows eight and twelve clubs */
const RLCS_SIZES = [8, 12];
/** how much of a day a round takes, by its series; and how much fits into one (the RLCS itself is at 2.7) */
const LOAD = { 1: 0.5, 3: 0.75, 5: 1, 7: 1.25 };
const DAY = 3;

const copy = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

/** how the game plays its events: two GSL groups of eight, then the RLCS bracket (the EWC: a knockout) */
const BASE = {
  rlcs: { type: "groups", groupKind: "gsl", groups: 2, advance: 4, wins: 3, losses: 3, cutTo: 16, playoff: "rlcs", third: false, reset: false },
  ewc: { type: "groups", groupKind: "gsl", groups: 2, advance: 4, wins: 3, losses: 3, cutTo: 16, playoff: "se", third: true, reset: false },
};
const baseOf = (kind) => copy(kind === "ewc" ? BASE.ewc : BASE.rlcs);
/**
 * The Majors as the RLCS plays them since 2026 (Paris): four groups of four, everybody against everybody, the last of a
 * group goes home. The group winners may lose once in the playoffs of twelve. The game itself draws two GSL groups.
 */
const REAL = { major: { type: "groups", groupKind: "rr", groups: 4, advance: 3, wins: 3, losses: 3, cutTo: 16, playoff: "rlcs", third: false, reset: false } };

/** groups that make sense for a number of clubs: [groups, kind, through per group] */
const GROUPS = { 8: [2, "gsl", 2], 12: [4, "rr", 2], 16: [2, "gsl", 4], 20: [4, "rr", 2], 24: [4, "rr", 2], 32: [8, "gsl", 2] };
/** the same format for another number of clubs @param {any} format @param {number} size */
function fit(format, size) {
  const f = copy(format);
  if (f.type === "groups" && GROUPS[size]) [f.groups, f.groupKind, f.advance] = GROUPS[size];
  return f;
}

/** what of a format counts, as one text: a change of groups means nothing in a knockout */
function shapeOf(format, size) {
  const f = format;
  const key = [f.type, size];
  if (f.type === "groups") key.push(f.groupKind, f.groups, f.advance);
  if (f.type === "swiss" || f.type === "open") key.push(f.wins, f.losses);
  if (f.type === "open") key.push(f.cutTo);
  const last = ["groups", "swiss", "open"].includes(f.type) ? f.playoff : f.type;
  if (last !== f.type) key.push(last);
  if (last === "se") key.push(!!f.third);
  if (last === "de") key.push(!!f.reset);
  return key.join("/");
}
const isBase = (kind, format, size) => shapeOf(format, size) === shapeOf(baseOf(kind), 16);

/** how many clubs come through a Swiss stage of n */
function swissThrough(n, wins, losses) {
  const p = Logic.stagePreview({ type: "swiss", expect: n, wins, losses });
  return p.rounds.reduce((a, r) => a + r.through.reduce((b, x) => b + x.n, 0), 0);
}

/**
 * Checked and complete: { size, format, bo }. A playoff that does not fit the number of clubs becomes a knockout, as
 * hosting does it with its own formats.
 */
function clean(kind, input) {
  const wanted = Object.assign(baseOf(kind), (input && input.format) || {});
  // (free: any number, for the events of a recorded season)
  const size = SIZES.includes(Number(input && input.size)) || (input && input.free) ? Number(input.size) : 16;
  // (hosting knows no "rlcs" and would make a knockout of it)
  const { cfg } = Logic.normalize({ size, teamSize: 3, format: { ...wanted, playoff: wanted.playoff === "de" ? "de" : "se" }, bo: (input && input.bo) || {} });
  const f = cfg.format;
  const format = { type: f.type, groupKind: f.groupKind, groups: f.groups, advance: f.advance, wins: f.wins, losses: f.losses, cutTo: f.cutTo, playoff: wanted.playoff === "rlcs" ? "rlcs" : f.playoff, third: f.third, reset: f.reset };
  if (!["se", "de", "groups", "swiss", "open", "league"].includes(format.type)) format.type = "se";
  if (format.playoff === "rlcs" && !RLCS_SIZES.includes(playoffSize(format, size))) format.playoff = "se";
  return { size, format, bo: cfg.bo };
}

/** how many clubs the playoffs have (0: a format without) */
function playoffSize(f, size) {
  if (f.type === "groups") return f.groups * f.advance;
  if (f.type === "swiss") return swissThrough(size, f.wins, f.losses);
  if (f.type === "open") return swissThrough(cutOf(f, size), f.wins, f.losses);
  return 0;
}
function cutOf(f, size) {
  let cut = 1;
  while (cut * 2 <= Math.min(f.cutTo, Math.floor(size / 2))) cut *= 2;
  return Math.max(cut, 8);
}

/**
 * A format as the stages of stages.js for a field of n, without days:
 * [{ t, adv, bo, late, final, groups?, wins?, losses?, third?, reset?, expect }]
 */
function stagesOf(c, n) {
  const f = c.format;
  const bo = c.bo;
  const playoff = (t, size) => ({ t: t === "rlcs" ? "hybrid" : t, adv: 1, bo: bo.playoffs, late: bo.semi, final: bo.final, expect: size, ...(t === "se" && f.third && size >= 4 ? { third: true } : {}), ...(t === "de" && f.reset ? { reset: "day" } : {}) });
  const swiss = (size) => ({ t: "swiss", adv: Math.max(2, Math.min(size - 1, swissThrough(size, f.wins, f.losses))), bo: bo.swiss, wins: f.wins, losses: f.losses, expect: size });
  if (f.type === "se" || f.type === "de") return [playoff(f.type, n)];
  if (f.type === "league") return [{ t: "rr", adv: 1, bo: bo.groups, groups: 1, expect: n }];
  if (f.type === "groups") {
    const each = Math.min(f.advance, Math.max(1, Math.floor(n / f.groups) - 1));
    const first = { t: f.groupKind, adv: Math.max(2, f.groups * each), bo: bo.groups, groups: f.groups, expect: n };
    return [first, playoff(f.playoff, first.adv)];
  }
  if (f.type === "swiss") {
    const s = swiss(n);
    return [s, playoff(f.playoff, s.adv)];
  }
  const cut = Math.min(cutOf(f, n), Math.max(2, n - 1));
  const s = swiss(cut);
  return [{ t: "se", adv: cut, bo: bo.qualifier, expect: n }, s, playoff(f.playoff, s.adv)];
}

/** the rounds of every stage: the event played once on paper, the better seed always wins */
function roundsOf(stages, n) {
  const ev = { id: 1, stages: copy(stages), at: 0, slots: [], field: Array.from({ length: n }, (_, i) => i) };
  S.run(ev, { today: "", dateOf: () => "", fixture: () => null, create: () => null, internal: () => true, simulate: (m) => ({ winner: Math.min(m.teamA, m.teamB), score: m.teamA < m.teamB ? [1, 0] : [0, 1] }) });
  return ev.stages.map((st) => {
    const own = S.matchesOf(ev, st).filter((m) => !m.bye);
    return own.length ? Math.max(...own.map((m) => m.round)) - Math.min(...own.map((m) => m.round)) + 1 : 0;
  });
}

/** give every stage its days, by how much of the event it takes; how full a day is comes back as `load` */
function schedule(stages, n, days) {
  const rounds = roundsOf(stages, n);
  const heavy = stages.map((st, i) => {
    const late = Math.min(2, rounds[i]);
    return st.late ? (rounds[i] - late) * LOAD[st.bo] + (late > 1 ? LOAD[st.late] : 0) + (late ? LOAD[st.final] : 0) : rounds[i] * LOAD[st.bo];
  });
  const total = heavy.reduce((a, b) => a + b, 0) || 1;
  let at = 0;
  const out = stages.map((st, i) => {
    const from = Math.min(days - 1, Math.floor((at / total) * days + 1e-9));
    at += heavy[i];
    const to = Math.max(from, Math.min(days - 1, Math.ceil((at / total) * days - 1e-9) - 1));
    return { ...st, days: [from, to] };
  });
  // (the real Major: two days of groups, three of playoffs)
  if (days === 5 && out.length === 2 && out[0].t === "rr" && out[0].groups === 4 && out[1].t === "hybrid" && out[1].expect === 12) (out[0].days = [0, 1]), (out[1].days = [2, 4]);
  // (the last round is on the last day)
  out[out.length - 1].days[1] = days - 1;
  return { stages: out, rounds, load: total / Math.max(1, days) };
}

/**
 * Can this be played? { ok, why?, vars?, stages, rounds }
 * o: { days, clubs: [{ id, name, clubs }] the regions with how many clubs they have (an Open is played in each) }
 */
function check(kind, c, o) {
  const s = schedule(stagesOf(c, c.size), c.size, o.days);
  const base = { stages: s.stages, rounds: s.rounds };
  if (kind === "open") {
    const few = (o.clubs || []).filter((r) => r.clubs < c.size).sort((a, b) => a.clubs - b.clubs)[0];
    if (few) return { ok: false, why: "clubs", vars: { region: few.name, n: few.clubs }, ...base };
  }
  if (s.load > DAY + 1e-9) return { ok: false, why: "days", vars: { n: s.rounds.reduce((a, b) => a + b, 0), d: o.days }, ...base };
  return { ok: true, ...base };
}

module.exports = { REAL, KINDS, SIZES, RLCS_SIZES, LOAD, DAY, GROUPS, baseOf, fit, isBase, shapeOf, clean, playoffSize, stagesOf, schedule, check, copy };
