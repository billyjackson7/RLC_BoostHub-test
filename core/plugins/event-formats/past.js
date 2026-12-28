"use strict";

/**
 * The events of a recorded season (RLCS History) for the same page: they keep the format of their time until the player
 * changes it. Majors and the World Championship can be changed in everything; the others only in their series lengths,
 * because their fields come out of the open qualifiers and leagues of that time.
 *
 * The kinds are the types of ../historical/view.js ("open", "league", "major" ...), a rule is the one of main.js with
 * size null for "as many as then".
 */

const F = require("./formats");
const P = require("./places");
const season = require("../historical/season");
const { typeOf } = require("../historical/view");

const list = (x) => (Array.isArray(x) ? x : []);
const isWorld = (e) => !e.region || e.region === "world";
const daysOf = (plan) => Math.max(1, Math.round((Date.parse(plan.end) - Date.parse(plan.start)) / 864e5) + 1);

/** the events of a kind in this season: yours and the international ones */
const eventsOf = (state, kind) => list(state.events).filter((e) => e && e.key && typeOf(e) === kind);
const kindsOf = (state) => [...new Set(list(state.events).filter((e) => e && e.key).map(typeOf))];
/** can everything be changed, or only the series lengths */
const whole = (plan) => !!(plan && plan.slots && plan.region === "world");
/** the first event of a kind that is still to come, else the last one: it stands for all of them */
function planOf(state, kind) {
  const evs = eventsOf(state, kind);
  const ev = evs.find((e) => e.stage === "pending") || evs[evs.length - 1];
  return ev ? season.planOf(state, ev) : null;
}

/** the places of an event of its time (what somebody wins on top is in the biggest region's) */
const slotsIn = (plan) => Object.fromEntries(Object.entries(plan.slots || {}).filter(([r]) => r !== "*").map(([r, s]) => [r, s.take]));
const sizeOf = (plan) => (plan.slots ? P.sum(slotsIn(plan)) : 0);

/** the series lengths of an event of its time, by the names of the page */
function lengthsOf(plan) {
  const st = list(plan && plan.stages);
  const last = st[st.length - 1] || { bo: 5 };
  const of = (t) => (st.slice(0, -1).find((s) => t.includes(s.t)) || (t.includes(last.t) ? last : null) || { bo: 5 }).bo;
  return { qualifier: st.length > 1 && ["de", "se"].includes(st[0].t) ? st[0].bo : 5, groups: of(["rr", "gsl"]), swiss: of(["swiss"]), playoffs: last.bo, semi: last.late || last.bo, final: last.final || last.late || last.bo };
}
/** which lengths a set of stages has at all */
const lengthKeys = (stages) => [...new Set(stages.flatMap((s, i) => (i === stages.length - 1 && !["rr", "swiss"].includes(s.t) ? ["playoffs", "semi", "final"] : ["de", "se", "page", "hybrid"].includes(s.t) ? ["qualifier"] : s.t === "swiss" ? ["swiss"] : ["groups"])))];

/** the stages of their time with other lengths */
function relength(stages, bo) {
  return stages.map((s, i) => {
    const key = i === stages.length - 1 && !["rr", "swiss"].includes(s.t) ? "playoffs" : ["de", "se", "page", "hybrid"].includes(s.t) ? "qualifier" : s.t === "swiss" ? "swiss" : "groups";
    const { late, final, all, sets, ...rest } = s;
    return { ...rest, bo: bo[key], ...(key === "playoffs" ? { late: bo.semi, final: bo.final } : {}) };
  });
}

/** other places: every region keeps the ones its qualifier gives */
function replace(slots, want) {
  const out = {};
  for (const [r, s] of Object.entries(slots)) out[r] = r === "*" ? s : { ...s, take: want[r] };
  return out;
}

/**
 * An event with the player's rule, ready to be drawn: { plan, lengths } or null.
 * @param {any} plan @param {any} rule
 */
function edited(plan, rule) {
  if (!rule) return null;
  const bo = rule.bo || lengthsOf(plan);
  let out = plan;
  if (whole(plan)) {
    const size = rule.size || sizeOf(plan);
    const regions = Object.keys(slotsIn(plan));
    const least = (r) => ((plan.slots[r].and && plan.slots[r].and.take) || 0) + 1;
    if (rule.size || rule.places) {
      const from = (rule.places && rule.places.slots) || slotsIn(plan);
      let want = P.valid(from, regions, size) || P.spread({ ...slotsIn(plan), ...from }, regions, size);
      // (a region with its own qualifier needs a place for the ranking too)
      if (regions.some((r) => want[r] < least(r)) && P.sum(Object.fromEntries(regions.map((r) => [r, least(r)]))) > size) want = slotsIn(plan);
      out = { ...out, slots: replace(plan.slots, want) };
    }
    if (rule.format) {
      const c = F.clean("major", { size, free: true, format: rule.format, bo });
      out = { ...out, stages: F.schedule(F.stagesOf(c, size), size, daysOf(plan)).stages.map(({ expect, ...s }) => s) };
    }
  }
  if (rule.bo && !(rule.format && whole(plan))) out = { ...out, stages: relength(out.stages, bo) };
  return out === plan ? null : { plan: out, lengths: !!rule.bo };
}

module.exports = { kindsOf, eventsOf, planOf, whole, slotsIn, sizeOf, lengthsOf, lengthKeys, edited, daysOf, isWorld, typeOf };
