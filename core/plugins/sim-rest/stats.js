// @ts-check
"use strict";

/**
 * The numbers of a scoreboard nobody played for: the shots, saves and touches of a simulated rest (logic.js) and the
 * "Set result" panel of the hub (ui.js). Pure, for the main process and the window.
 *
 * A row: { name, team (0 blue, 1 orange), me, bot, goals, assists, saves, shots, score, bonus?, mmr?, ovr? }. `bonus` is what
 * of the points came from touches, centres and clears: the points are always the numbers' own plus that.
 *
 * What no scoreboard can say (issue 134), the same for the pause menu inside Rocket League (gamemenu.cpp "Set result"):
 *  - nobody assists their own goal: a player's assists and goals together are at most the team's goals;
 *  - a team has no more assists than goals;
 *  - a goal is a shot, and so is what the other side saves: a team's shots are at least its goals plus the saves
 *    against it.
 * What depends on a number follows it. The user's own numbers are the last to give way.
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
 * No more assists than there can be: for each player the team's goals without their own, for the team its goals. Too
 * many go from the last player on, `keep` (whose number was just entered) after the others and the user last of all.
 * @param {any[]} side @param {number} goals @param {any} [keep]
 */
function trimAssists(side, goals, keep) {
  for (const p of side) p.assists = Math.min(p.assists, Math.max(0, goals - p.goals));
  const late = (/** @type {any} */ p) => (p.me ? 2 : p === keep ? 1 : 0);
  let over = sum(side, "assists") - goals;
  for (const p of side.slice().reverse().sort((a, b) => late(a) - late(b))) {
    if (over <= 0) break;
    const cut = Math.min(over, p.assists);
    p.assists -= cut;
    over -= cut;
  }
}

/**
 * Every save was a shot of the other side that did not go in. Shots that are missing go to that side's players, always
 * to the one with the fewest of them; the user only gets some when nobody else is there.
 * @param {any[]} rows
 */
function coverSaves(rows) {
  for (const team of [0, 1]) {
    const side = sideOf(rows, team);
    const others = side.filter((p) => !p.me);
    const takers = others.length ? others : side;
    for (const p of side) p.shots = Math.max(p.shots, p.goals);
    for (let open = sum(sideOf(rows, 1 - team), "saves") - (sum(side, "shots") - sum(side, "goals")); open > 0 && takers.length; open--) {
      const p = takers.reduce((a, b) => (b.shots - b.goals < a.shots - a.goals ? b : a));
      p.shots++;
      p.score = (Number(p.score) || 0) + 10;
    }
  }
}

/** what a rating is on the MMR's scale: 80 is about 1,960 */
const mmrOfOvr = (/** @type {number} */ ovr) => 1050 + (ovr - 45) * 26;
/** how strong somebody is, as an MMR: 55 of a hundred from the MMR, 45 from the overall (slipz); what is not known leaves it to the other. 0: nothing is */
function powerOf(/** @type {any} */ p) {
  const mmr = Number(p.mmr) > 100 ? Number(p.mmr) : 0, ovr = Number(p.ovr) > 20 ? mmrOfOvr(Number(p.ovr)) : 0;
  return mmr && ovr ? 0.55 * mmr + 0.45 * ovr : mmr || ovr;
}

/**
 * How much everybody has to do with what happens, by their strength against the lobby's. Somebody of whom nothing is known
 * counts like the rest of their side.
 * @param {any[]} rows @returns {(p: any) => number}
 */
function weightsOf(rows) {
  const known = (/** @type {any} */ p) => powerOf(p) > 0;
  const mean = (/** @type {any[]} */ list) => (list.length ? list.reduce((n, p) => n + powerOf(p), 0) / list.length : 0);
  const all = mean(rows.filter(known)) || 1500;
  const sides = [0, 1].map((t) => mean(sideOf(rows, t).filter(known)) || all);
  const by = new Map(rows.map((p) => [p, Math.exp(Math.max(-2.4, Math.min(2.4, ((known(p) ? powerOf(p) : sides[p.team]) - all) / 250)) * 0.7)]));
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
    const row = { name: String(p.name || ""), team: p.team, bot: !!p.bot, me: !!p.me, goals: count(p.goals), assists: count(p.assists), saves: count(p.saves), shots: count(p.shots), score: 0, bonus: 0, mmr: Number(p.mmr) || null, ovr: Number(p.ovr) || null };
    row.shots = Math.max(row.shots, row.goals);
    row.bonus = count(count(p.score, 20000) - pointsOf(row), BONUS_MAX);
    row.own = row.shots;
    return row;
  });
  return fit({ score: [count(live.score[0]), count(live.score[1])], overtime: !!live.overtime, myTeam: live.myTeam === 1 ? 1 : 0, players });
}

/**
 * Everything that follows from the numbers: assists that cannot be go, saves get the shots they were, the points.
 * `own` keeps a player's shots as they were entered: with fewer saves again the shots go back too.
 * @param {Draft} d @param {any} [keep] whose number was just entered @returns {Draft}
 */
function fit(d, keep) {
  for (const team of [0, 1]) {
    const side = sideOf(d.players, team);
    d.score[team] = Math.min(MAX, Math.max(d.score[team], sum(side, "goals")));
    trimAssists(side, d.score[team], keep);
  }
  for (const p of d.players) p.shots = p.own = Math.max(p.own, p.goals);
  coverSaves(d.players);
  for (const p of d.players) p.score = pointsOf(p);
  return d;
}

/** the lowest score a team can have: what its players scored, and what the user's own goals and assists need @param {Draft} d @param {number} team */
const leastScore = (d, team) => sideOf(d.players, team).reduce((n, p) => (p.me ? Math.max(n, p.goals + p.assists) : n), sum(sideOf(d.players, team), "goals"));
/** the most assists a player can have @param {Draft} d @param {any} p */
const mostAssists = (d, p) => Math.max(0, d.score[p.team] - p.goals);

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
  if (key === "shots") p.own = p.shots;
  if (key === "goals") {
    // a new goal is a new shot, and one that never was takes its shot along
    p.own = Math.max(p.goals, p.own + p.goals - was);
    out.score[p.team] = Math.min(MAX, Math.max(leastScore(out, p.team), out.score[p.team] + p.goals - was));
  }
  return fit(out, p);
}

/** one press on + or - at a team's score: not under leastScore @param {Draft} d @param {number} team @param {number} by */
function stepScore(d, team, by) {
  const out = copy(d);
  out.score[team] = Math.max(leastScore(out, team), count(out.score[team] + by));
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
  for (const p of out.players) Object.assign(p, { assists: 0, saves: 0, shots: p.goals, own: 0, bonus: 0, score: 0 });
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
  for (const p of out.players) p.own = p.shots;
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

module.exports = { count, pointsOf, powerOf, weightsOf, pick, play, trimAssists, coverSaves, draftOf, step, stepScore, leastScore, mostAssists, turnOvertime, overtimeFits, inOvertime, openGoals, whyNot, realistic, random };
// the window has no require between a plugin's files: ui.js reads it from here
if (typeof ctx === "object" && ctx) ctx.simRestStats = module.exports;
