// @ts-check
"use strict";

/**
 * The numbers of a scoreboard nobody played for: the shots, saves and touches of a simulated rest (logic.js) and the
 * "Set result" panel of the hub (ui.js). Pure, for the main process and the window.
 *
 * A row: { name, team (0 blue, 1 orange), me, bot, goals, assists, saves, shots, score, bonus?, mmr? }. `bonus` is what
 * of the points came from touches, centres and clears: the points are always the numbers' own plus that.
 */

const MAX = 99;
const BONUS_MAX = 999;

/** whole number in [0, max] @param {any} v @param {number} [max] */
function count(v, max = MAX) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0;
}

/** Rocket League's points for these numbers @param {any} p */
const pointsOf = (p) => p.goals * 100 + p.assists * 50 + p.saves * 50 + p.shots * 10 + (p.bonus || 0);

/** @param {any[]} rows @param {number} team */
const sideOf = (rows, team) => rows.filter((p) => p.team === team);
/** @param {any[]} side @param {string} key */
const sum = (side, key) => side.reduce((n, p) => n + p[key], 0);

/**
 * How much everybody has to do with what happens, by their MMR against the lobby's. Somebody whose MMR is not known
 * counts like the rest of their side.
 * @param {any[]} rows @returns {(p: any) => number}
 */
function weightsOf(rows) {
  const known = (/** @type {any} */ p) => Number(p.mmr) > 100;
  const mean = (/** @type {any[]} */ list) => (list.length ? list.reduce((n, p) => n + Number(p.mmr), 0) / list.length : 0);
  const all = mean(rows.filter(known)) || 1500;
  const sides = [0, 1].map((t) => mean(sideOf(rows, t).filter(known)) || all);
  const by = new Map(rows.map((p) => [p, Math.exp(Math.max(-2.4, Math.min(2.4, ((known(p) ? Number(p.mmr) : sides[p.team]) - all) / 250)) * 0.7)]));
  return (p) => by.get(p) || 1;
}

/** one of them, by weight @param {any[]} list @param {(p: any) => number} weight @param {() => number} rand */
function pick(list, weight, rand) {
  let r = rand() * list.reduce((n, p) => n + weight(p), 0);
  for (const p of list) if ((r -= weight(p)) < 0) return p;
  return list[list.length - 1];
}

/**
 * What else happens in a part of a game besides its goals: shots that did not go in, saves of them, points for touches.
 * No time, nothing. Changes the rows (their points too).
 * @param {any[]} rows @param {number} part of a whole game, 0 and up @param {() => number} rand
 */
function play(rows, part, rand) {
  if (!(part > 0)) return;
  const weight = weightsOf(rows);
  // so many of something that is no whole number: 0.3 is one in three of ten games, never one in every game
  const whole = (/** @type {number} */ x) => Math.floor(x + rand());
  const strength = [0, 1].map((t) => {
    const side = sideOf(rows, t);
    return side.length ? side.reduce((n, p) => n + weight(p), 0) / side.length : 1;
  });
  for (const team of [0, 1]) {
    const side = sideOf(rows, team);
    const keepers = sideOf(rows, 1 - team);
    if (!side.length) continue;
    const pressure = Math.max(0.55, Math.min(1.65, strength[team] / strength[1 - team]));
    const size = Math.max(0.75, Math.min(1.4, side.length * 0.45));
    for (let shots = whole((3 + rand() * 3.2) * part * pressure * size); shots > 0; shots--) {
      const shooter = pick(side, weight, rand);
      shooter.shots++;
      shooter.score += 10;
      if (!keepers.length || rand() >= 0.76) continue; // off the post, or somebody was in the way
      const keeper = pick(keepers, weight, rand);
      keeper.saves++;
      keeper.score += 50;
    }
  }
  for (const p of rows) {
    const touches = Math.round(((24 + rand() * 58) * part * Math.max(0.45, Math.min(1.5, weight(p)))) / 2) * 2;
    if (p.bonus != null) p.bonus += touches;
    p.score += touches;
  }
}

// ------------------------------------------------------------------ "Set result" in the hub: a draft and what is done to it

/**
 * @typedef {{ score: number[], overtime: boolean, myTeam: number, players: any[] }} Draft
 */

/** the match as it was read, ready to be changed @param {{ score: any[], overtime?: any, myTeam: number, players: any[] }} live @returns {Draft} */
function draftOf(live) {
  const players = live.players.map((p) => {
    const row = { name: String(p.name || ""), team: p.team, bot: !!p.bot, me: !!p.me, goals: count(p.goals), assists: count(p.assists), saves: count(p.saves), shots: count(p.shots), score: 0, bonus: 0, mmr: Number(p.mmr) || null };
    row.shots = Math.max(row.shots, row.goals);
    row.bonus = count(count(p.score, 20000) - pointsOf(row), BONUS_MAX);
    return row;
  });
  return fit({ score: [count(live.score[0]), count(live.score[1])], overtime: !!live.overtime, myTeam: live.myTeam === 1 ? 1 : 0, players });
}

/** everything that follows from the score and the goals: assists that cannot be, the points @param {Draft} d @returns {Draft} */
function fit(d) {
  for (const team of [0, 1]) {
    const side = sideOf(d.players, team);
    d.score[team] = Math.min(MAX, Math.max(d.score[team], sum(side, "goals")));
    trimAssists(side, d.score[team]);
    for (const p of side) p.score = pointsOf(p);
  }
  return d;
}

/** nobody assists their own goal, and a team has no more assists than goals @param {any[]} side @param {number} goals */
function trimAssists(side, goals) {
  for (const p of side) p.assists = Math.min(p.assists, Math.max(0, goals - p.goals));
  for (let over = sum(side, "assists") - goals, i = side.length - 1; over > 0 && i >= 0; i--) {
    const cut = Math.min(over, side[i].assists);
    side[i].assists -= cut;
    over -= cut;
  }
}

/** @param {Draft} d @returns {Draft} */
const copy = (d) => ({ ...d, score: [...d.score], players: d.players.map((p) => ({ ...p })) });

/**
 * One press on + or - at a player's number. The score goes along with the goals, up and down; goals of the score that
 * nobody has stay on top.
 * @param {Draft} d @param {number} i @param {"goals"|"assists"|"saves"|"shots"} key @param {number} by
 */
function step(d, i, key, by) {
  const out = copy(d);
  const p = out.players[i];
  if (!p || !["goals", "assists", "saves", "shots"].includes(key)) return out;
  const was = p[key];
  p[key] = count(was + by, key === "shots" ? 199 : MAX);
  // a new goal is a new shot, and one that never was takes its shot along
  if (key === "goals") p.shots = Math.max(p.goals, p.shots + p.goals - was);
  p.shots = Math.max(p.shots, p.goals);
  if (key === "goals") out.score[p.team] = count(out.score[p.team] + p.goals - was);
  return fit(out);
}

/** one press on + or - at a team's score: not under what its players scored @param {Draft} d @param {number} team @param {number} by */
function stepScore(d, team, by) {
  const out = copy(d);
  out.score[team] = count(out.score[team] + by);
  return fit(out);
}

/** only a win by one goal can have come in overtime @param {Draft} d */
const overtimeFits = (d) => Math.abs(d.score[0] - d.score[1]) === 1;
/** @param {Draft} d */
const inOvertime = (d) => d.overtime && overtimeFits(d);
/** overtime on or off @param {Draft} d @returns {Draft} */
const turnOvertime = (d) => (overtimeFits(d) ? { ...copy(d), overtime: !d.overtime } : d);

/** goals of the score without a scorer @param {Draft} d */
const openGoals = (d) => [0, 1].reduce((n, t) => n + (sideOf(d.players, t).length ? d.score[t] - sum(sideOf(d.players, t), "goals") : 0), 0);

/** why it cannot be handed in, "" when it can @param {Draft} d */
const whyNot = (d) => (d.score[0] === d.score[1] ? "draw" : "");

/**
 * "Make realistic": the score and who scored stay, everything else is what such a game looks like, by the MMR in it.
 * Goals nobody has go to the player's mates before the player (as in logic.js enteredResult).
 * @param {Draft} d @param {() => number} [rand]
 */
function realistic(d, rand = Math.random) {
  const out = copy(d);
  const weight = weightsOf(out.players);
  for (const p of out.players) Object.assign(p, { assists: 0, saves: 0, shots: p.goals, bonus: 0, score: 0 });
  for (const team of [0, 1]) {
    const side = sideOf(out.players, team);
    const others = side.filter((p) => !p.me);
    for (let open = out.score[team] - sum(side, "goals"); open > 0 && side.length; open--) {
      const p = pick(others.length ? others : side, weight, rand);
      p.goals++;
      p.shots++;
    }
    for (const p of side)
      for (let n = p.goals; n > 0; n--) {
        const mates = side.filter((x) => x !== p);
        if (mates.length && rand() < 0.62) pick(mates, weight, rand).assists++;
      }
  }
  play(out.players, inOvertime(out) ? 1.1 : 1, rand);
  return fit(out);
}

/** "Randomize match": a whole game as this lobby could have played it @param {Draft} d @param {() => number} [rand] */
function random(d, rand = Math.random) {
  const out = copy(d);
  const weight = weightsOf(out.players);
  for (const p of out.players) p.goals = 0;
  const [blue, orange] = [0, 1].map((t) => sum(sideOf(out.players, t).map((p) => ({ w: weight(p) })), "w") / Math.max(1, sideOf(out.players, t).length));
  // (weights are e^(0.7 per 250 MMR): their share is what the stronger side wins of the goals)
  const share = blue / (blue + orange) || 0.5;
  out.score = [0, 0];
  for (let n = Math.round(2 + rand() * 5); n > 0; n--) out.score[rand() < share ? 0 : 1]++;
  out.overtime = out.score[0] === out.score[1];
  if (out.overtime) out.score[rand() < share ? 0 : 1]++;
  for (const team of [0, 1]) for (let n = out.score[team]; n > 0 && sideOf(out.players, team).length; n--) pick(sideOf(out.players, team), weight, rand).goals++;
  return realistic(out, rand);
}

module.exports = { count, pointsOf, weightsOf, pick, play, trimAssists, draftOf, step, stepScore, turnOvertime, overtimeFits, inOvertime, openGoals, whyNot, realistic, random };
// the window has no require between a plugin's files: ui.js reads it from here
if (typeof ctx === "object" && ctx) ctx.simRestStats = module.exports;
