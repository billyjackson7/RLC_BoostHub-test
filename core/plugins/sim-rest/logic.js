// @ts-check
"use strict";

/**
 * Sim the rest: the pure part (no game, no Electron), so it can be tested with a fake live reading.
 *
 * Error codes (thrown as Error("simrest:<code>"), turned into text by the window part; "coop": a match with friends):
 *   read-failed, no-python, inactive, ended, unlimited, no-human, ot-decided
 */

const { count, pointsOf, weightsOf, pick, play, trimAssists, coverSaves } = require("./stats");

const GAME_SECONDS = 300;
/** what overtime adds to what happens in a game, as long as the usual one is */
const OVERTIME_SECONDS = 40;
const ASSIST_RATE = 0.6; // used when the game's own model has no "assisted" rate

/** @param {string} code */
function fail(code) {
  return new Error("simrest:" + code);
}

/**
 * The helper's answer (read_live.py) → the game as the player sees it.
 * @param {any} r  { ok, why?, phase, secondsLeft, overtime, unlimited, blue, orange, players: [...] }
 * @param {boolean} [watching] a match the player only watches (a manager's team of bots): his side is blue, nobody on it is him
 * @returns {{ us: number, them: number, secondsLeft: number, overtime: boolean, phase: string, myTeam: number, players: any[] }}
 */
function readingFrom(r, watching) {
  if (!r || r.ok !== true) throw fail(r && r.why === "python" ? "no-python" : "read-failed");
  const phase = String(r.phase || "");
  if (phase === "Inactive") throw fail("inactive");
  if (phase === "Ended") throw fail("ended");
  if (r.unlimited) throw fail("unlimited");

  const all = (Array.isArray(r.players) ? r.players : []).filter((p) => p && (p.team === 0 || p.team === 1));
  const humans = all.filter((p) => !p.bot);
  if (watching ? !all.length : humans.length !== 1) throw fail("no-human");
  const myTeam = watching ? 0 : humans[0].team;

  const players = all.map((p) => ({
    name: String(p.name || ""),
    team: p.team,
    bot: !!p.bot,
    me: !watching && !p.bot,
    goals: count(p.goals, 99),
    assists: count(p.assists, 99),
    saves: count(p.saves, 99),
    shots: count(p.shots, 199),
    score: count(p.score, 20000),
    demos: count(p.demos, 99),
  }));
  const overtime = !!r.overtime;
  const us = count(myTeam === 0 ? r.blue : r.orange, 99);
  const them = count(myTeam === 0 ? r.orange : r.blue, 99);
  const secondsLeft = overtime ? 0 : Math.min(GAME_SECONDS, Math.max(0, Math.ceil(Number(r.secondsLeft) || 0)));
  // a goal in overtime, or a lead at 0:00, ends the game: the game's own result is already on its way
  if (us !== them && (overtime || secondsLeft === 0)) throw fail(overtime ? "ot-decided" : "ended");
  return { us, them, secondsLeft, overtime, phase, myTeam, players };
}

/** the plugin's lines as rows of a scoreboard; exactly one of them is the player's @param {any} ev @returns {{ rows: any[], me: any }} */
function rowsOf(ev, watching) {
  const all = (Array.isArray(ev && ev.players) ? ev.players : []).filter((/** @type {any} */ p) => p && (p.team === 0 || p.team === 1)).slice(0, 8);
  const humans = all.filter((/** @type {any} */ p) => !p.bot);
  // one human is the player whatever the plugin marked; with more of them (a friend) this is not our match to end
  const me = watching ? (all.length ? { team: 0 } : null) : humans.length === 1 ? humans[0] : null;
  if (!me) throw fail("no-human");
  const rows = all.map((/** @type {any} */ p) => ({
    name: String(p.name || ""),
    team: p.team,
    bot: !!p.bot,
    me: p === me,
    goals: count(p.goals, 99),
    assists: count(p.assists, 99),
    saves: count(p.saves, 99),
    shots: Math.max(count(p.shots, 199), count(p.goals, 99)),
    score: count(p.score, 20000),
    demos: count(p.demos, 99),
    // the hub's own panel says what of the points came from touches (stats.js)
    ...(p.bonus ? { bonus: count(p.bonus, 999) } : null),
  }));
  return { rows, me };
}

/** the match as our plugin's pause menu has it ("Sim the rest"): the same as readingFrom, without the helper @param {any} ev */
function readingOf(ev, watching) {
  const { rows, me } = rowsOf(ev, watching);
  const score = Array.isArray(ev.score) ? ev.score : [0, 0];
  const r = { ok: true, phase: "Paused", secondsLeft: Number(ev.seconds), overtime: !!ev.overtime, unlimited: false, blue: score[0], orange: score[1], players: rows };
  const live = readingFrom(r, watching);
  return { ...live, myTeam: me.team };
}

/**
 * "Set result": the score and everybody's numbers as the player entered them. What it returns goes the same way as a
 * simulated game. The menu keeps the numbers in line already (gamemenu.cpp editStep); checked once more here, because
 * the career counts them.
 * Goals of the score that nobody has (only the score was changed) go to somebody of that team, or the match would end
 * 5:3 with two scorers' goals. The player's own numbers stay as entered: their team-mates get them, the player only
 * when there is nobody else. Assists that cannot be go and saves get the shots they were (stats.js, issue 134).
 * @param {any} ev { score: [blue, orange], overtime, players }
 * @param {() => number} [rand]
 * @returns {{ result: ReturnType<typeof playRest>, players: any[] }}
 */
function enteredResult(ev, rand = Math.random, watching = false) {
  const { rows, me } = rowsOf(ev, watching);
  const s = Array.isArray(ev.score) ? ev.score : [];
  const score = [count(s[0], 99), count(s[1], 99)];
  for (const team of [0, 1]) {
    const side = rows.filter((/** @type {any} */ p) => p.team === team);
    const sum = (/** @type {string} */ k) => side.reduce((/** @type {number} */ n, /** @type {any} */ p) => n + p[k], 0);
    // more goals by its players than the team has: the score is what they scored
    score[team] = Math.min(99, Math.max(score[team], sum("goals")));
    const others = side.filter((/** @type {any} */ p) => p !== me && !p.me);
    const takers = others.length ? others : side;
    for (let open = score[team] - sum("goals"); open > 0 && takers.length; open--) {
      // somebody whose assists still fit then, before a team-mate who set up all of the others
      const free = takers.filter((/** @type {any} */ p) => p.goals + p.assists < score[team]);
      const list = free.length ? free : takers;
      const scorer = list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
      scorer.goals++;
      scorer.shots++;
    }
    trimAssists(side, score[team]);
  }
  coverSaves(rows);
  // Rocket League's points for what was entered: the scoreboard and the MVP go by them
  for (const p of rows) {
    p.score = pointsOf(p);
    delete p.bonus;
  }
  if (score[0] === score[1]) throw fail("draw");
  const us = score[me.team];
  const them = score[1 - me.team];
  return { result: { teamGoals: us, oppGoals: them, overtime: !!ev.overtime && Math.abs(us - them) === 1, from: { us, them, secondsLeft: 0, overtime: false } }, players: rows };
}

/**
 * The rest of the game with the game's own model: each side's goal rate for a full game (as the game uses when
 * it simulates a whole game), scaled to the time left; level at the end goes to overtime, won with the game's
 * overtime share.
 * @param {{ us: number, them: number, secondsLeft: number, overtime: boolean }} live
 * @param {{ ours: number, theirs: number, otShare: number }} rates  goals per full game, our overtime chance
 * @param {(lambda: number, rand: () => number) => number} poisson the game's poisson draw
 * @param {() => number} rand
 */
function playRest(live, rates, poisson, rand) {
  const part = live.overtime ? 0 : Math.max(0, Math.min(1, live.secondsLeft / GAME_SECONDS));
  let ours = live.us;
  let theirs = live.them;
  if (part > 0) {
    ours += poisson(Math.max(0, rates.ours) * part, rand);
    theirs += poisson(Math.max(0, rates.theirs) * part, rand);
  }
  let overtime = live.overtime;
  if (ours === theirs) {
    overtime = true;
    if (rand() < rates.otShare) ours++;
    else theirs++;
  }
  return {
    teamGoals: ours,
    oppGoals: theirs,
    overtime,
    from: { us: live.us, them: live.them, secondsLeft: live.overtime ? 0 : live.secondsLeft, overtime: live.overtime },
  };
}

/**
 * The scoreboard handed to the game: what was really played, plus the simulated goals. Each simulated goal goes
 * to someone on the side that scored it (the player too: as far as the game knows, everyone played on), with a
 * shot, and an assist for a team-mate at the game's own assist rate. With `rest` also what else happens in the time
 * that was left: shots, saves and touches, the more of it the more time, and by everybody's MMR where it is known.
 * @param {any[]} players  from readingFrom
 * @param {number} myTeam
 * @param {{ ours: number, theirs: number }} added  simulated goals per side
 * @param {() => number} rand
 * @param {number} [assistRate]
 * @param {{ secondsLeft: number, overtime: boolean, mmrOf?: (name: string) => number|null }} [rest] overtime: some of it was simulated
 */
function scoreboardAfter(players, myTeam, added, rand, assistRate = ASSIST_RATE, rest) {
  const rows = players.map((p) => ({ ...p, ...(rest && rest.mmrOf ? { mmr: rest.mmrOf(p.name) } : null) }));
  const weight = rest ? weightsOf(rows) : () => 1;
  const give = (/** @type {number} */ team, /** @type {number} */ goals) => {
    const side = rows.filter((p) => p.team === team);
    for (let i = 0; i < goals && side.length; i++) {
      const scorer = pick(side, weight, rand);
      scorer.goals++;
      scorer.shots++;
      scorer.score += 110; // goal 100 + shot 10, Rocket League's own points
      const mates = side.filter((p) => p !== scorer);
      if (mates.length && rand() < assistRate) {
        const helper = pick(mates, weight, rand);
        helper.assists++;
        helper.score += 50;
      }
    }
  };
  give(myTeam, Math.max(0, added.ours));
  give(1 - myTeam, Math.max(0, added.theirs));
  if (rest) play(rows, (Math.max(0, Math.min(GAME_SECONDS, rest.secondsLeft)) + (rest.overtime ? OVERTIME_SECONDS : 0)) / GAME_SECONDS, rand);
  // also what was played before: Rocket League counts a save of a ball the own side sent on goal, without a shot for anybody
  coverSaves(rows);
  for (const p of rows) delete p.mmr;
  return rows;
}

/**
 * A game the career counts without a scoreboard (league:modelledGame): it knows the user's numbers and draws everybody
 * else's by themselves, so the user could save more than anybody shot. The same rules as everywhere (stats.js).
 * @param {any} game what modelledGame made: { ourLines, theirLines, ourShots, theirShots, ourAssists, theirAssists ... }
 * @param {any} userId
 * @returns {{ id: any, shots: number, assists: number }[]} what changed for whom, for the players' season
 */
function fitModelled(game, userId) {
  if (!game || !Array.isArray(game.ourLines) || !Array.isArray(game.theirLines)) return [];
  const rows = [game.ourLines, game.theirLines].flatMap((lines, team) => lines.map((/** @type {any} */ line) => ({ line, team, me: line.id === userId, goals: count(line.goals, 99), assists: count(line.assists, 99), saves: count(line.saves, 99), shots: count(line.shots, 199), score: 0 })));
  for (const team of [0, 1]) {
    const side = rows.filter((p) => p.team === team);
    trimAssists(side, side.reduce((n, p) => n + p.goals, 0));
  }
  coverSaves(rows);
  const changed = [];
  for (const { line, team, assists, shots } of rows) {
    const by = { id: line.id, shots: shots - count(line.shots, 199), assists: assists - count(line.assists, 99) };
    if (!by.shots && !by.assists) continue;
    line.shots = shots;
    line.assists = assists;
    if (line.points != null) line.points += by.shots * 10 + by.assists * 50;
    const total = team ? "theirShots" : "ourShots";
    if (game[total] != null) game[total] += by.shots;
    if (line.id === userId && game.you) Object.assign(game.you, { assists, shots });
    changed.push(by);
  }
  return changed;
}

/**
 * The result in the shape of the career plugin's last_result.json, which the game's result path reads.
 * @param {{ matchId: any, seqFloor: number, now: number, result: ReturnType<typeof playRest>, players: any[]|null, entered?: boolean, watching?: boolean }} o
 */
function resultFile(o) {
  const out = /** @type {any} */ ({
    seq: Math.max(Math.floor(o.now / 1000), Math.floor(o.seqFloor) + 1),
    matchId: String(o.matchId),
    teamGoals: o.result.teamGoals,
    oppGoals: o.result.oppGoals,
    overtime: !!o.result.overtime,
    simulated: !o.entered,
  });
  // the game takes the result of a match that was watched only from somebody who says it was
  if (o.watching) out.spectating = true;
  if (o.players && o.players.length) {
    out.players = o.players;
    // the player's own line again on its own: the game falls back on it if it can't place the scoreboard
    const me = o.players.find((p) => p.me);
    if (me) {
      out.userGoals = me.goals;
      out.userAssists = me.assists;
      out.userSaves = me.saves;
      out.userShots = me.shots;
    }
  }
  return out;
}

/**
 * The game's rates for a ranked lobby: both sides' goals together as the model has them, shared out by the lobby's own
 * win chance (the MMR of the ten or so people in it; the clubs a ranked match is played under say nothing about them).
 * @param {{ ours: number, theirs: number, otShare: number, assistRate?: number }} rates @param {any} chance 0..1, or none
 */
function ratesBy(rates, chance) {
  const p = Number(chance);
  if (chance == null || !(p > 0 && p < 1)) return rates;
  const total = Math.max(2, Math.min(12, rates.ours + rates.theirs));
  const share = Math.max(0.15, Math.min(0.85, 0.5 + (p - 0.5) * 0.62));
  return { ...rates, ours: total * share, theirs: total * (1 - share), otShare: 0.5 + (p - 0.5) * 0.7 };
}

/**
 * Giving a game up: it ends as it stands, or by the one goal the other side still needs.
 * @param {any} ev { score, players, myTeam }
 */
function givenUp(ev) {
  const us = Number(ev.myTeam) === 1 ? 1 : 0;
  const score = [count(ev.score && ev.score[0], 99), count(ev.score && ev.score[1], 99)];
  if (score[1 - us] <= score[us]) score[1 - us] = score[us] + 1;
  return { ...ev, score, overtime: false };
}

module.exports = { GAME_SECONDS, givenUp, readingOf, enteredResult, ratesBy, readingFrom, playRest, scoreboardAfter, fitModelled, resultFile, count };
