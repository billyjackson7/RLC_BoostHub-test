// @ts-check
"use strict";

/**
 * "Talk it through with your coach": what stands out in the last matches, each thing with what to do about it. Pure.
 *
 * Every finding comes from counted numbers (lib.js) or from what the game itself says about a player today (rating,
 * form, morale, games on the bench) and names the numbers it comes from. With nothing to say the coach says so. The
 * limits below are wide on purpose: in five series chance does a lot, and a coach who finds something every time is
 * not listened to for long.
 *
 * A finding: { kind, vars, weight, act }. act is what one press does: { type: "train", pid } two of the week's sessions
 * for him, { type: "start", pid, out } him instead of somebody in the line-up, null: advice only.
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

/** what the coach says and what he suggests; {name}, {other} and numbers are filled in */
const TEXT = {
  stronger: [
    L("{other} ist gerade nicht in Form ({form}). Mit ihr zählt er {b}, {name} auf der Bank {a}.", "{other} is out of form ({form}). With it he counts as {b}, {name} on the bench as {a}."),
    L("{name} spielt für {other}", "{name} plays for {other}"),
  ],
  cold: [
    L("{name} trifft kaum: {goals} Tore aus {shots} Schüssen, das sind {p} %. In der Region sind es {avg} %.", "{name} hardly scores: {goals} goals from {shots} shots, that is {p}%. In the region it is {avg}%."),
    L("Mehr Training für {name}", "More training for {name}"),
  ],
  open: [
    L("Wir halten zu wenig: {p} % der Bälle aufs Tor, in der Region sind es {avg} %. {name} hat am wenigsten Paraden, {saves} pro Spiel.", "We save too little: {p}% of the balls on goal, in the region it is {avg}%. {name} has the fewest saves, {saves} a game."),
    L("Mehr Training für {name}", "More training for {name}"),
  ],
  pressed: [
    L("Wir lassen zu viel zu: {n} Schüsse pro Spiel gegen uns, in der Region sind es {avg}.", "We allow too much: {n} shots a game against us, in the region it is {avg}."),
    L("Im nächsten Match die Taktik eine Stufe defensiver stellen", "Set the tactic one step more defensive in the next match"),
  ],
  blunt: [
    L("Vorne kommt zu wenig: {n} Schüsse pro Spiel, in der Region sind es {avg}.", "Too little happens in front: {n} shots a game, in the region it is {avg}."),
    L("Im nächsten Match die Taktik eine Stufe offensiver stellen", "Set the tactic one step more attacking in the next match"),
  ],
  alone: [
    L("{other} schiesst {p} % unserer Tore. Wer ihn zustellt, stoppt uns. Am wenigsten kommt von {name}: {n} Tore und Vorlagen in {games} Spielen.", "{other} scores {p}% of our goals. Whoever shuts him down stops us. The least comes from {name}: {n} goals and assists in {games} games."),
    L("Mehr Training für {name}", "More training for {name}"),
  ],
  overtime: [
    L("In der Verlängerung verlieren wir: {won} von {n} gewonnen. Sie beginnt mit einem Kickoff.", "We lose in overtime: {won} of {n} won. It starts with a kickoff."),
    L("Im Training einen neuen Kickoff lernen", "Learn a new kickoff in training"),
  ],
  waiting: [
    L("{name} sitzt seit {n} Serien auf der Bank, seine Moral ist bei {morale}.", "{name} has been on the bench for {n} series, his morale is at {morale}."),
    L("Gib ihm ein Match oder such ihm einen Club", "Give him a match or find him a club"),
  ],
  hot: [
    L("{name} ist stark: {n} Punkte pro Spiel in den letzten Matches, vorher waren es {before}.", "{name} is strong: {n} points a game in the last matches, before it was {before}."),
    L("Lass ihn so weiterspielen", "Let him go on like this"),
  ],
  wall: [
    L("Hinten stehen wir gut: {p} % der Bälle aufs Tor gehalten, in der Region sind es {avg} %.", "We are solid at the back: {p}% of the balls on goal saved, in the region it is {avg}%."),
    L("Nichts ändern", "Change nothing"),
  ],
};
/** what is good news: one of them at most, and never instead of a problem that can be solved */
const GOOD = new Set(["hot", "wall"]);

const pc = (/** @type {number} */ x) => Math.round(x * 100);
const f1 = (/** @type {number} */ x) => (Math.round(x * 10) / 10).toFixed(1);

/**
 * @param {any} a what lib.analyse gave
 * @param {{ squad: { id: number, name: string, eff: number, form: number, morale: number, bench: number, starts: boolean, fit: boolean, trains: boolean }[] }} o
 *   the players of the club today: eff = the rating the game plays with (form in it), bench = series in a row on the
 *   bench, starts = in the line-up, fit = can play, trains = training still does something for him
 * @returns {{ kind: string, vars: Record<string, any>, weight: number, act: any }[]} the most important first
 */
function findings(a, o) {
  /** @type {any[]} */
  const out = [];
  const say = (/** @type {string} */ kind, /** @type {number} */ weight, /** @type {any} */ vars, /** @type {any} */ act = null) => out.push({ kind, weight, vars, act });
  if (!a.matches.length) return out;
  const squad = o.squad;
  const by = new Map(squad.map((p) => [p.id, p]));
  const starters = squad.filter((p) => p.starts);
  const bench = squad.filter((p) => !p.starts && p.fit);
  const row = (/** @type {string} */ k) => (a.club ? a.club.rows.find((/** @type {any} */ r) => r.key === k) : null);
  const five = a.five;
  const enough = five.games >= 8;
  /** those who played in the last matches and are still in the line-up */
  const played = a.people.filter((/** @type {any} */ p) => p.last && by.get(p.id) && /** @type {any} */ (by.get(p.id)).starts && p.last.games >= five.games * 0.5);
  // a suggestion to train somebody is only made about those it still helps
  const trains = (/** @type {any} */ p) => /** @type {any} */ (by.get(p.id)).trains;
  const train = (/** @type {any} */ p) => ({ type: "train", pid: p.id });

  // somebody on the bench is the better one today, because of the form
  const worst = starters.slice().sort((x, y) => x.eff - y.eff)[0];
  const best = bench.slice().sort((x, y) => y.eff - x.eff)[0];
  if (worst && best && worst.form < 0 && best.eff > worst.eff) say("stronger", 60 + 10 * (best.eff - worst.eff), { name: best.name, other: worst.name, form: worst.form, a: Math.round(best.eff), b: Math.round(worst.eff) }, { type: "start", pid: best.id, out: worst.id });

  // a striker without luck, or without aim
  if (a.average) {
    const cold = played.filter(trains).map((/** @type {any} */ p) => ({ p, shots: Math.round(p.last.shots * p.last.games), goals: Math.round(p.last.goals * p.last.games) })).filter((/** @type {any} */ x) => x.shots >= 15 && x.goals / x.shots <= a.average.acc - 0.1);
    cold.sort((/** @type {any} */ x, /** @type {any} */ y) => x.goals / x.shots - y.goals / y.shots);
    if (cold[0]) {
      const { p, shots, goals } = cold[0];
      say("cold", 40 + 100 * (a.average.acc - goals / shots), { name: p.name, goals, shots, p: pc(goals / shots), avg: pc(a.average.acc) }, train(p));
    }
  }
  const sa = row("sa");
  const sf = row("sf");
  const stop = row("stop");
  if (enough && sa && sa.avg && five.rates.sa >= sa.avg + 1.2) say("pressed", 30 + 10 * (five.rates.sa - sa.avg), { n: f1(five.rates.sa), avg: f1(sa.avg) });
  if (enough && sf && sf.avg && five.rates.sf <= sf.avg - 1.2) say("blunt", 30 + 10 * (sf.avg - five.rates.sf), { n: f1(five.rates.sf), avg: f1(sf.avg) });
  if (enough && stop && stop.avg && played.length) {
    if (five.rates.stop <= stop.avg - 0.07) {
      const p = played.filter(trains).sort((/** @type {any} */ x, /** @type {any} */ y) => x.last.saves - y.last.saves)[0];
      if (p) say("open", 35 + 100 * (stop.avg - five.rates.stop), { p: pc(five.rates.stop), avg: pc(stop.avg), name: p.name, saves: f1(p.last.saves) }, train(p));
    } else if (five.rates.stop >= stop.avg + 0.07) say("wall", 12 + 100 * (five.rates.stop - stop.avg), { p: pc(five.rates.stop), avg: pc(stop.avg) });
  }

  // one player scores nearly everything
  if (played.length >= 3) {
    const goals = (/** @type {any} */ p) => p.last.goals * p.last.games;
    const sum = played.reduce((/** @type {number} */ n, /** @type {any} */ p) => n + goals(p), 0);
    const top = played.slice().sort((/** @type {any} */ x, /** @type {any} */ y) => goals(y) - goals(x))[0];
    const share = sum ? goals(top) / sum : 0;
    if (sum >= 15 && share >= 0.55) {
      const both = (/** @type {any} */ p) => Math.round((p.last.goals + p.last.assists) * p.last.games);
      const p = played.filter((/** @type {any} */ x) => x !== top && trains(x)).sort((/** @type {any} */ x, /** @type {any} */ y) => both(x) / x.last.games - both(y) / y.last.games)[0];
      if (p) say("alone", 30 + 60 * (share - 0.5), { other: top.name, p: pc(share), name: p.name, n: both(p), games: p.last.games }, train(p));
    }
  }

  const ot = a.matches.reduce((/** @type {number} */ n, /** @type {any} */ m) => n + m.ot, 0);
  const otWon = a.matches.reduce((/** @type {number} */ n, /** @type {any} */ m) => n + m.otWon, 0);
  if (ot >= 3 && otWon / ot <= 0.34) say("overtime", 24 + 3 * ot, { n: ot, won: otWon });

  const left = squad.filter((p) => !p.starts && p.fit && p.bench >= 5 && p.morale < 45).sort((x, y) => x.morale - y.morale)[0];
  if (left) say("waiting", 22 + (45 - left.morale) / 3, { name: left.name, n: left.bench, morale: Math.round(left.morale) });

  const hot = played.filter((/** @type {any} */ p) => p.before && p.before.games >= 8 && p.last.games >= 8 && p.last.points >= p.before.points * 1.15 && a.average && p.last.points >= a.average.points).sort((/** @type {any} */ x, /** @type {any} */ y) => y.last.points / y.before.points - x.last.points / x.before.points)[0];
  if (hot) say("hot", 15 + 40 * (hot.last.points / hot.before.points - 1), { name: hot.name, n: Math.round(hot.last.points), before: Math.round(hot.before.points) });

  return out.sort((x, y) => y.weight - x.weight);
}

/** what he brings up: the weightiest, nobody twice, at most one piece of good news @param {any[]} all @param {number} n */
function pick(all, n) {
  /** @type {any[]} */
  const out = [];
  const about = new Set();
  for (const f of all) {
    if (out.length >= n) break;
    if (GOOD.has(f.kind) && out.some((x) => GOOD.has(x.kind))) continue;
    const who = f.act ? f.act.pid : null;
    if (who != null && about.has(who)) continue;
    if (who != null) about.add(who);
    out.push(f);
  }
  return out;
}

/**
 * The week's sessions with two more for a player: free ones first, then from whoever has the most.
 * @param {(number | null)[]} slots @param {number} pid @param {number} [more]
 * @returns {(number | null)[]}
 */
function moreTraining(slots, pid, more = 2) {
  const out = slots.slice();
  for (let i = 0; i < more; i++) {
    let at = out.indexOf(null);
    if (at < 0) {
      const count = (/** @type {any} */ id) => out.filter((x) => x === id).length;
      const from = out.filter((x) => x !== pid).sort((a, b) => count(b) - count(a))[0];
      at = from == null ? -1 : out.lastIndexOf(from);
    }
    if (at < 0) break;
    out[at] = pid;
  }
  return out;
}

module.exports = { TEXT, GOOD, findings, pick, moreTraining };
