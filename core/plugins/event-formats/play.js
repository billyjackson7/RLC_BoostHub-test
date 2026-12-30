"use strict";

/**
 * An event with a format of its own, played out in a career of today: its field, its matches as fixtures of the game,
 * its order at the end. The stages are those of RLCS History (../historical/stages.js), so every page and plugin that
 * knows a recorded season knows these events too.
 *
 * Such an event has the game's fields and: fmt (what was drawn: { size, format, own }), stages, at (which one runs) and,
 * once it is over, order (its clubs, best first; until the game has made its standings).
 */

const F = require("./formats");
const S = require("../historical/stages");
const E = require("../ewc/engine");

const { addDays, daysBetween } = E.dates;
const later = (a, b) => (a > b ? a : b);
const list = (x) => (Array.isArray(x) ? x : []);
const daysOf = (ev) => Math.max(1, daysBetween(ev.startDate, ev.endDate) + 1);

/** draw an event: its stages for the clubs that are in its field. c: from formats.clean(); own: series lengths of its own */
function draw(ev, c, own) {
  const plan = F.schedule(F.stagesOf(c, ev.field.length), ev.field.length, daysOf(ev));
  Object.assign(ev, { fmt: { size: c.size, format: F.copy(c.format), ...(own ? { bo: F.copy(c.bo) } : {}) }, stages: plan.stages.map(({ expect, ...st }) => st), at: 0, groups: [], slots: [], stage: "groups" });
  for (const k of ["groupCount", "groupSize", "qualifierCount", "playoffSeeds"]) delete ev[k];
}

/** what the game's pages ask an event for: where it stands and its groups */
function mark(ev) {
  const st = ev.stages[ev.at];
  if (ev.stage !== "done") ev.stage = ev.at > 0 && ev.at === ev.stages.length - 1 && S.isBracket(st) ? "playoffs" : ev.stages.length === 1 && S.isBracket(st) ? "playoffs" : "groups";
  ev.groups = ev.stages.flatMap((s) => (S.isBracket(s) ? [] : list(s.parts).map((p) => ({ prefix: p.prefix.slice(0, -1), seeds: p.seeds }))));
}

/** the clubs in their final order; who went out together stands by strength */
function orderOf(ev, strength) {
  const order = S.finalOrder(ev).flatMap((t) => (t.length > 1 ? [...t].sort((a, b) => strength(b) - strength(a) || a - b) : t));
  for (const id of ev.field) if (!order.includes(id)) order.push(id);
  return order;
}

/** the place every club shares with the ones that went out at the same time: { club: place } */
function tiersOf(ev) {
  const out = {};
  let at = 1;
  for (const t of S.finalOrder(ev)) {
    for (const id of t) out[id] = at;
    at += t.length;
  }
  for (const id of ev.field) if (out[id] == null) out[id] = at;
  return out;
}

/** the bracket needs neither the seeds of its groups nor who waited, once it is over */
function slim(ev) {
  for (const st of ev.stages) {
    delete st.waiting;
    delete st.gone;
    delete st.out;
    for (const p of list(st.parts)) delete p.slots, delete p.out;
  }
}

/**
 * Bring an event up to date with the fixtures and make the next ones. True when it is over.
 * o.fixture(id), o.made(fixture), o.strength(teamId), o.won(slot): a match that has just been decided,
 * o.mark(slot): what the fixtures of a plugin's event carry instead of the event's id
 */
function progress(state, ev, o) {
  const open = o.won ? ev.slots.filter((m) => m.winner == null && m.fixtureId != null) : [];
  const over = S.run(ev, {
    today: state.currentDate,
    dateOf: (day) => later(addDays(ev.startDate, day), state.currentDate),
    fixture: o.fixture,
    create: (m, date) => o.made(E.makeFixture(state, ev, m, { ...(o.mark ? o.mark(m) : { eventId: ev.id }), date, round: m.round || 0 })),
    internal: () => false,
    simulate: () => null,
  });
  mark(ev);
  if (over) {
    ev.order = orderOf(ev, o.strength);
    ev.tiers = tiersOf(ev);
    slim(ev);
  }
  for (const m of open) if (m.winner != null) o.won(m);
  return over;
}

/** the whole event at once, without fixtures: another region's Open. decide(match) -> { winner, winsW, winsL } */
function atOnce(ev, decide, strength) {
  S.run(ev, {
    today: "9999-12-31",
    dateOf: (day) => addDays(ev.startDate, day),
    fixture: () => null,
    create: () => null,
    internal: () => true,
    simulate: (m) => {
      const r = decide(m);
      return { winner: r.winner, score: r.winner === m.teamA ? [r.winsW, r.winsL] : [r.winsL, r.winsW] };
    },
  });
  mark(ev);
  const order = orderOf(ev, strength);
  slim(ev);
  for (const st of ev.stages) delete st.parts;
  for (const m of ev.slots) for (const k of ["a", "b", "day", "internal"]) delete m[k];
  return order;
}

/** what an event will look like before it is drawn: { size, groups: how many, each, swiss, slots: the playoffs without clubs } */
function shapeOf(c) {
  const ev = { id: 0, field: Array.from({ length: c.size }, (_, i) => i), startDate: "2000-01-01", endDate: "2000-01-05", slots: [] };
  draw(ev, c, false);
  S.run(ev, { today: "9999-12-31", dateOf: () => "", fixture: () => null, create: () => null, internal: () => true, simulate: (m) => ({ winner: Math.min(m.teamA, m.teamB), score: [1, 0] }) });
  const first = ev.stages[0];
  const last = ev.stages[ev.stages.length - 1];
  const ref = (x) => (x && x.from ? { from: x.from, take: x.take } : x && x.seed != null ? { seed: x.seed } : null);
  return {
    size: c.size,
    groups: S.isBracket(first) && first.t !== "gsl" ? 0 : list(first.parts).length,
    swiss: first.t === "swiss",
    slots: S.isBracket(last) ? S.matchesOf(ev, last).filter((m) => !m.bye).map((m) => ({ id: m.id, stage: m.stage, a: ref(m.a), b: ref(m.b), bestOf: m.bestOf, round: m.round, teamA: null, teamB: null, winner: null })) : [],
  };
}

/** the career's series lengths changed: the stages that are still to come follow, unless the event has its own */
function relength(ev, c) {
  if (!ev.fmt || ev.fmt.bo || ev.stage === "done") return;
  const now = F.stagesOf(c, ev.field.length);
  ev.stages.forEach((st, i) => {
    if (!now[i]) return;
    for (const k of ["bo", "late", "final"]) if (now[i][k] != null) st[k] = now[i][k];
  });
}

/** the day a match is on: known before its fixture is there */
const dateOf = (state, ev, m) => later(addDays(ev.startDate, m.day || 0), state.currentDate);

/** is a club out of an event that is still played */
function gone(ev, id) {
  for (let i = 0; i <= ev.at; i++) {
    const st = ev.stages[i];
    if (!st || !st.parts) break;
    if (st.out) {
      if (!st.out.includes(id)) return true;
      continue;
    }
    if (S.isBracket(st)) return E.eliminated({ slots: S.matchesOf(ev, st) }, id);
    if (st.t === "swiss") return list(st.parts).some((p) => S.tableOf(ev, st, p).some((r) => r.teamId === id && r.status === "out"));
  }
  return false;
}

/** a drawn event goes back to undrawn (the club moved to another region) */
function undraw(ev) {
  for (const k of ["fmt", "stages", "at", "order", "tiers", "bo"]) delete ev[k];
}

module.exports = { shapeOf, draw, progress, atOnce, relength, dateOf, undraw, gone, daysOf, mark };
