"use strict";

/**
 * What the scouts have seen of you: the last 25 matches in Ranked, 6Mans, cups and trials, and how far you came in Ranked
 * tournaments. A match is worth what it was worth: beating a stronger side much, losing to a weaker one the opposite, and your
 * own numbers (goals, assists, saves, your share, MVP) make a narrow loss lighter and a loss without you heavier.
 *
 * r.film: newest first, { d: day, k: "ranked" | "six" | "cup" | "trial", m: team size, w: 1 | 0, e: the chance you had, o: the
 * opponents' MMR, b: own numbers from -1 to 1 (nothing when nobody counted them), g: goals and assists }.
 * r.deep: Ranked tournaments, { d, f: rank family, p: place }.
 */

const { daysBetween } = require("./logic");
const { rankShort } = require("./ranks");

const KEEP = 25;
const DEEP_DAYS = 45;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

/** the chance of a side against another one, by MMR */
const chance = (mine, theirs) => (num(mine) > 0 && num(theirs) > 0 ? 1 / (1 + 10 ** ((theirs - mine) / 360)) : 0.5);

/** what a player usually has after a game, by team size, and what Rocket League gives for it */
const USUAL = { 1: { goals: 3, assists: 0, saves: 3, shots: 6 }, 2: { goals: 1.3, assists: 0.8, saves: 1.8, shots: 3 }, 3: { goals: 0.7, assists: 0.6, saves: 1.5, shots: 2.4 } };
const WORTH = { goals: 100, assists: 50, saves: 50, shots: 15 };

/** the user's own numbers of a game: from its lines ({ homeLines }, the user plays at home), else what is known of them ({ you }) */
function lineOf(game, id, mvpId = null) {
  if (!game) return null;
  const all = Array.isArray(game.homeLines) ? game.homeLines.filter(Boolean) : [];
  const own = all.find((l) => l.id === id) || game.you || null;
  if (!own) return null;
  const pts = (l) => Object.keys(WORTH).reduce((s, k) => s + num(l[k]) * WORTH[k], 0);
  const team = all.reduce((s, l) => s + pts(l), 0);
  return { ...own, ...(all.length > 1 && team > 0 && own !== game.you ? { share: pts(own) / team } : {}), mvp: Boolean(own.mvp || (game.mvpId ?? mvpId) === id) };
}

/** own numbers of one or more games, -1 (not seen) to 1 (carried it); null when nobody counted them */
function own(lines, size = 3) {
  const m = USUAL[size] ? size : 3;
  const rows = (lines || []).filter(Boolean).map((l) => {
    const known = Object.keys(WORTH).filter((k) => l[k] != null);
    const usual = known.reduce((s, k) => s + USUAL[m][k] * WORTH[k], 0);
    if (!usual) return null;
    const x = known.reduce((s, k) => s + num(l[k]) * WORTH[k], 0) / usual - 1;
    const part = m > 1 && l.share != null ? clamp((l.share - 1 / m) * m, -1, 1) * 0.35 : 0;
    return clamp(clamp(x, -1, 1) * 0.65 + part + (l.mvp ? 0.25 : 0), -1, 1);
  }).filter((x) => x != null);
  return rows.length ? mean(rows) : null;
}

/** a match was seen. x: { k, won, e?, mine?, theirs?, size?, lines? }; returns the entry */
function add(r, x) {
  if (!r) return null;
  const size = num(x.size) || 3;
  const b = own(x.lines, size);
  const lines = (x.lines || []).filter(Boolean);
  const row = { d: r.day, k: x.k, m: size, w: x.won ? 1 : 0, e: Math.round(clamp(x.e != null ? num(x.e) : chance(x.mine, x.theirs), 0.03, 0.97) * 100) / 100 };
  if (num(x.theirs) > 0) row.o = Math.round(x.theirs);
  if (b != null) row.b = Math.round(b * 100) / 100;
  if (lines.length) row.g = Math.round(mean(lines.map((l) => num(l.goals) + num(l.assists))) * 10) / 10;
  if (!Array.isArray(r.film)) r.film = [];
  r.film.unshift(row);
  if (r.film.length > KEEP) r.film.length = KEEP;
  return row;
}

/** what one match says about you, about -1.4 to 1.2 */
function worth(x) {
  const v = x.w - x.e, b = num(x.b);
  if (x.w) return v + b * 0.2;
  return v * (b > 0 ? 1 - b * 0.55 : 1 - b * 0.5);
}

const PLACE = { CHAMPION: 1, FINALS: 2, "TOP 4": 4, "TOP 8": 8 };
const FAMILY = { ssl: 1, gc: 0.75, champion: 0.35, diamond: 0.15 };
/** a Ranked tournament is over; only a deep run is something scouts talk about */
function tournament(r, family, finish) {
  const p = PLACE[String(finish || "").toUpperCase()];
  if (!r || !p || !FAMILY[family]) return null;
  if (!Array.isArray(r.deep)) r.deep = [];
  const row = { d: r.day, f: family, p };
  r.deep.unshift(row);
  if (r.deep.length > 8) r.deep.length = 8;
  return row;
}
const recentDeep = (r) => (Array.isArray(r.deep) ? r.deep : []).filter((x) => x && r.day && daysBetween(x.d, r.day) <= DEEP_DAYS);
/** rating points of the deep runs of the last weeks, 0 to 5 */
const deepPoints = (r) => Math.min(5, recentDeep(r).reduce((s, x) => s + (FAMILY[x.f] || 0) * ({ 1: 3, 2: 2, 4: 1, 8: 0.4 }[x.p] || 0), 0));

/** what the film adds to a scout's estimate, in rating points: -7 to 7, and the deep runs on top. Nothing seen: 0 */
function points(r) {
  const film = Array.isArray(r.film) ? r.film : [];
  if (!film.length) return deepPoints(r);
  let sum = 0, all = 0;
  film.forEach((x, i) => {
    const w = 1 - (i / KEEP) * 0.5; // the last ones count most
    sum += worth(x) * w;
    all += w;
  });
  return clamp((sum / all) * (film.length / (film.length + 5)) * 14, -7, 7) + deepPoints(r);
}

/** the last matches in short: { n, won, rate, seen } (seen: with own numbers) */
function record(r, last = KEEP) {
  const film = (Array.isArray(r.film) ? r.film : []).slice(0, last);
  const won = film.filter((x) => x.w).length;
  return { n: film.length, won, rate: film.length ? won / film.length : 0, own: mean(film.filter((x) => x.b != null).map((x) => x.b)), seen: film.filter((x) => x.b != null).length };
}

// ------------------------------------------------------------------ the notes: why they think so

const T = (de, en) => ({ de, en });
const RUN = {
  1: T("Hat ein Ranked-Turnier in {rank} gewonnen.", "Won a Ranked tournament in {rank}."),
  2: T("Stand im Finale eines Ranked-Turniers in {rank}.", "Reached the final of a Ranked tournament in {rank}."),
  4: T("Stand im Halbfinale eines Ranked-Turniers in {rank}.", "Reached the semifinals of a Ranked tournament in {rank}."),
};
const RANK = { ssl: "SSL", gc: "Grand Champion", champion: "Champion", diamond: "Diamond" };

/** at most four short notes, the most telling first: [{ text: { de, en }, vars, mood: "up" | "down" | "" }]. more: { watchers: names of clubs } */
function notes(r, more = {}) {
  const out = [];
  const say = (weight, mood, text, vars = {}) => out.push({ weight, mood, text, vars });
  const film = Array.isArray(r.film) ? r.film : [];
  const run = recentDeep(r).filter((x) => RUN[x.p]).sort((a, b) => a.p - b.p || (FAMILY[b.f] || 0) - (FAMILY[a.f] || 0))[0];
  if (run) say(run.p === 1 ? 9 : 7, "up", RUN[run.p], { rank: RANK[run.f] });
  if (film.length >= 5) {
    const ten = film.slice(0, 10), won = ten.filter((x) => x.w).length, vars = { w: won, n: ten.length };
    const ranked = ten.filter((x) => x.k === "ranked" && x.o);
    const two = ranked.filter((x) => x.m === (ranked[0] || {}).m);
    const rank = ranked.length >= 5 ? rankShort(mean(two.map((x) => x.o)), two[0].m) : "";
    if (won >= ten.length * 0.7) rank ? say(8, "up", T("Dominiert die Lobbys in {rank}: {w} der letzten {n} Matches gewonnen.", "Dominating {rank} lobbies: won {w} of the last {n} matches."), { ...vars, rank }) : say(8, "up", T("Gewinnt gerade viel: {w} der letzten {n} Matches.", "Winning a lot right now: {w} of the last {n} matches."), vars);
    else if (won <= ten.length * 0.35) rank ? say(8, "down", T("Kommt in {rank} nicht mit: nur {w} der letzten {n} Matches gewonnen.", "Not keeping up in {rank}: won only {w} of the last {n} matches."), { ...vars, rank }) : say(8, "down", T("Verliert zu viel: nur {w} der letzten {n} Matches gewonnen.", "Losing too much: won only {w} of the last {n} matches."), vars);
    const upset = film.filter((x) => x.w && x.e <= 0.4).length, slip = film.filter((x) => !x.w && x.e >= 0.6).length;
    if (upset >= 3 && upset > slip) say(6, "up", T("Hat zuletzt {n} Mal gegen stärkere Gegner gewonnen.", "Beat stronger opponents {n} times lately."), { n: upset });
    else if (slip >= 3 && slip > upset) say(6, "down", T("Hat zuletzt {n} Mal gegen schwächere Gegner verloren.", "Lost to weaker opponents {n} times lately."), { n: slip });
    const own25 = record(r);
    if (own25.seen >= 5) {
      const lost = film.filter((x) => !x.w && x.b != null);
      if (own25.own >= 0.25) say(5, "up", T("Trägt das Team: {n} Tore und Vorlagen pro Spiel.", "Carries the team: {n} goals and assists a game."), { n: Math.round(mean(film.filter((x) => x.g != null).map((x) => x.g)) * 10) / 10 });
      else if (own25.own <= -0.3) say(5, "down", T("Fällt auf der Punktetafel kaum auf.", "Hardly shows on the scoreboard."));
      else if (lost.length >= 3 && mean(lost.map((x) => x.b)) >= 0.2) say(4, "up", T("Spielt auch in Niederlagen stark.", "Plays well even in losses."));
    }
  }
  if ((more.watchers || []).length) say(7.5, "up", T("Schauen genau hin: {clubs}.", "Watching closely: {clubs}."), { clubs: more.watchers.slice(0, 3).join(", ") });
  return out.sort((a, b) => b.weight - a.weight).slice(0, 4).map(({ weight, ...x }) => x);
}

module.exports = { KEEP, chance, lineOf, own, add, worth, tournament, deepPoints, points, record, notes };
