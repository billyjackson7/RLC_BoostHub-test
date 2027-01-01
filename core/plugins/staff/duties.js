// @ts-check
"use strict";

/**
 * What the staff does by itself when the manager lets it: the media trainer takes or recommends media offers, the financial
 * director moves money between transfers and wages, the assistant coach picks who trains. Pure functions; main.js asks the
 * game. The ideas and rules come from the add-on "Staff Rework" by Billy (MIT, THIRD_PARTY_NOTICES.md).
 */

const MEDIA = ["manual", "recommend", "accept"];
const FINANCE = ["off", "shortfall", "transfers", "wages"];
const TRAIN = ["varied", "repeat", "random"];
/** the kickoffs a team can learn, in the order the coach offers them */
const KICKOFFS = ["delay", "fake", "directional", "spanish", "wall"];

const list = (/** @type {any} */ x) => (Array.isArray(x) ? x : []);
const isDate = (/** @type {any} */ d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d);
const day = (/** @type {string} */ d) => d.slice(0, 10);
function addDays(/** @type {string} */ date, /** @type {number} */ n) {
  const d = new Date(day(date) + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const isWeekend = (/** @type {string} */ d) => [0, 6].includes(new Date(d + "T00:00:00Z").getUTCDay());

/** the days a media offer takes a player away, starting today: a campaign its weekends, everything else every day @param {any} offer @param {string} today */
function awayFor(offer, today) {
  const days = offer && offer.kind === "campaign" ? Number(offer.weeks) * 7 : Number(offer && offer.days);
  if (!isDate(today) || !Number.isInteger(days) || days < 1 || days > 400) return null;
  return { from: day(today), until: addDays(today, days - 1), weekends: offer.kind === "campaign" };
}

/**
 * Everything one player of the club has to be there for: { name, from, until }. An event counts when the club is in it, and
 * also when that is not known yet (an Open that is not drawn, a Major one can still reach): better one job too few than a
 * final without him.
 * @param {any} state @param {any} player
 * @param {any[]} calendar the events of every plugin (EWC, cups, the season's circuit)
 */
function datesOf(state, player, calendar) {
  const me = state.userTeamId;
  const team = list(state.teams).find((t) => t && t.id === me) || {};
  /** @type {{ name: string, from: string, until: string }[]} */
  const out = [];
  const put = (/** @type {any} */ name, /** @type {any} */ from, /** @type {any} */ until) => {
    if (isDate(from)) out.push({ name: String(name || ""), from: day(from), until: isDate(until) ? day(until) : day(from) });
  };
  const over = (/** @type {any} */ e) => !e || e.skipped || ["done", "skipped", "free"].includes(e.stage);
  for (const f of list(state.fixtures)) {
    if (!f || f.played || (f.homeId !== me && f.awayId !== me)) continue;
    const foe = list(state.teams).find((t) => t && t.id === (f.homeId === me ? f.awayId : f.homeId));
    put(foe ? foe.name : "", f.date, f.date);
  }
  for (const e of list(state.events)) {
    if (over(e)) continue;
    const field = list(e.field);
    if (field.length ? field.includes(me) : !e.regionId || e.regionId === team.region) put(e.name, e.startDate, e.endDate);
  }
  // the 1v1 and 2v2 of the RLCS: who plays is settled late, so they count for everybody of the region
  for (const e of list(state.duels && state.duels.events)) {
    if (over(e) || (e.regionId && e.regionId !== team.region)) continue;
    const sides = list(state.duels.sides).filter((s) => s && list(s.playerIds).includes(player && player.id)).map((s) => s.id);
    if (list(e.field).length && !list(e.field).some((id) => sides.includes(id))) continue;
    put(e.name, e.startDate, e.endDate);
  }
  // a World Cup with his country in it
  if (player && list(state.intl && state.intl.nations).some((n) => n && n.nation === player.nation)) for (const c of list(state.intl.cups)) if (!over(c)) put(c.name, c.startDate, c.endDate);
  for (const e of list(calendar)) {
    if (over(e)) continue;
    // `mine` is only said by those who know: false is a clear no, unless an invitation waits for an answer
    if (e.mine === false && !e.asked) continue;
    put(e.name, e.startDate, e.endDate);
  }
  return out;
}

/** can he do this job without missing anything? @param {any} offer @param {string} today @param {{ name: string, from: string, until: string }[]} dates */
function mediaCheck(offer, today, dates) {
  const away = awayFor(offer, today);
  if (!away) return { safe: false, until: null, clash: null };
  let clash = null;
  for (const d of dates) {
    const from = d.from > away.from ? d.from : away.from;
    const until = d.until < away.until ? d.until : away.until;
    for (let x = from; x <= until; x = addDays(x, 1)) {
      if (away.weekends && !isWeekend(x)) continue;
      if (!clash || x < clash.date) clash = { name: d.name, date: x };
      break;
    }
  }
  return { safe: !clash, until: away.until, clash };
}

/**
 * The best job for every player who could do one: the highest fee among those he misses nothing for.
 * @param {any} state @param {{ today: string, squad: any[], calendar: any[], free: (p: any) => boolean }} o
 * @returns {{ best: { offer: any, player: any, until: string }[], blocked: { player: any, clash: any, ids: any[] }[] }}
 */
function mediaPlan(state, o) {
  /** @type {any} */
  const out = { best: [], blocked: [] };
  const open = list(state.mediaOffers).filter((x) => x && !x.accepted && (!isDate(x.expires) || day(x.expires) >= o.today));
  for (const player of o.squad) {
    const mine = open.filter((x) => x.pid === player.id).sort((a, b) => (Number(b.fee) || 0) - (Number(a.fee) || 0) || String(a.id).localeCompare(String(b.id)));
    if (!mine.length || !o.free(player)) continue;
    const dates = datesOf(state, player, o.calendar);
    const checked = mine.map((offer) => ({ offer, ...mediaCheck(offer, o.today, dates) }));
    const good = checked.find((x) => x.safe);
    if (good) out.best.push({ offer: good.offer, player, until: good.until });
    else out.blocked.push({ player, clash: checked[0].clash, ids: mine.map((x) => x.id) });
  }
  return out;
}

/**
 * Where the transfer budget should be, or null to leave it. The weekly room counts for the weeks of a season.
 * shortfall: only when the wages are not covered; transfers: what the wages do not need goes to transfers;
 * wages: everything goes to the wages.
 * @param {string} policy @param {{ transfer: number, room: number, weeks: number, step: number, wageStep: number }} b
 */
function budgetGoal(policy, b) {
  const weeks = b.weeks || 52;
  // (one wage step stays free: the game rounds the wage budget)
  const spare = b.room - b.wageStep;
  let goal = b.transfer;
  if (policy === "shortfall") {
    if (b.room >= 0) return null;
    goal = b.transfer + spare * weeks;
  } else if (policy === "transfers") goal = b.transfer + spare * weeks;
  else if (policy === "wages") goal = b.step;
  else return null;
  goal = Math.max(b.step, Math.floor(goal / b.step) * b.step);
  // a wage step more or less is no reason to move money every day
  if (Math.abs(goal - b.transfer) < Math.max(b.step, b.wageStep * weeks)) return null;
  // never lower the transfer budget when there is nothing in it to give
  if (goal < b.transfer && b.transfer <= b.step) return null;
  return goal;
}

/**
 * Who goes into the empty training places. The list is ordered: the most room to grow first.
 * @param {string} mode @param {number[]} ids @param {number} places @param {() => number} rand
 */
function trainees(mode, ids, places, rand) {
  if (!ids.length) return [];
  if (mode === "repeat") return Array.from({ length: places }, () => ids[0]);
  if (mode === "random") return Array.from({ length: places }, () => ids[Math.min(ids.length - 1, Math.floor(rand() * ids.length))]);
  return ids.slice(0, places);
}

module.exports = { MEDIA, FINANCE, TRAIN, KICKOFFS, awayFor, datesOf, mediaCheck, mediaPlan, budgetGoal, trainees, addDays };
