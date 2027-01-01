"use strict";

/**
 * The scene's records as sentences (pure), as they stand under "Trivia" on a wiki page. Each has one holder; who beats it takes
 * the sentence over. low: the smallest number is the record. min: from here on it is one. loud: the scene talks about it.
 * Beside them: what is true about somebody without being a record (about).
 */
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

const FACTS = /** @type {Record<string, any>} */ ({
  // ---- players: titles
  "p.youngmajor": { low: true, loud: 3, t: L("Jüngster Major-Sieger der Geschichte ({v} Jahre).", "Youngest Major champion in history (age {v}).") },
  "p.oldmajor": { min: 22, loud: 2, t: L("Ältester Major-Sieger der Geschichte ({v} Jahre).", "Oldest Major champion in history (age {v}).") },
  "p.youngworlds": { low: true, loud: 3, t: L("Jüngster Weltmeister der Geschichte ({v} Jahre).", "Youngest World Champion in history (age {v}).") },
  "p.oldworlds": { min: 22, loud: 2, t: L("Ältester Weltmeister der Geschichte ({v} Jahre).", "Oldest World Champion in history (age {v}).") },
  "p.majors": { min: 2, loud: 3, t: L("Hat mehr Majors gewonnen als jeder andere ({v}).", "Has won more Majors than anybody else ({v}).") },
  "p.worlds": { min: 2, loud: 3, t: L("Hat mehr Weltmeistertitel als jeder andere ({v}).", "Has more World Championship titles than anybody else ({v}).") },
  "p.titles": { min: 3, loud: 3, t: L("Hält den Rekord für die meisten LAN-Titel ({v}).", "Holds the record for the most LAN titles ({v}).") },
  "p.clubs": { min: 2, loud: 2, t: L("Hat mit {v} verschiedenen Clubs LAN-Titel gewonnen, mehr als jeder andere.", "Has won LAN titles with {v} different clubs, more than anybody else.") },
  "p.regions": { min: 2, loud: 2, t: L("Einziger Spieler mit LAN-Titeln für Clubs aus {v} Regionen.", "The only player with LAN titles for clubs from {v} regions.") },
  "p.finals": { min: 3, loud: 2, t: L("Hat in mehr Finals gestanden als jeder andere ({v}).", "Has played in more finals than anybody else ({v}).") },
  "p.finalslost": { min: 2, loud: 1, t: L("Hat mehr Finals verloren als jeder andere ({v}).", "Has lost more finals than anybody else ({v}).") },
  "p.bridesmaid": { min: 3, loud: 2, t: L("Hat {v} Finals in Folge verloren, so viele wie sonst niemand.", "Has lost {v} finals in a row, more than anybody else.") },
  // ---- players: one evening
  "p.lansaves": { min: 6, loud: 1, t: L("Meiste Paraden in einem LAN-Spiel ({v} gegen {opp}).", "Most saves in one LAN game ({v} against {opp}).") },
  "p.lanscore": { min: 500, loud: 1, t: L("Höchster Score in einem LAN-Spiel ({v} gegen {opp}).", "Highest score in one LAN game ({v} against {opp}).") },
  "p.finalgoals": { min: 3, loud: 2, t: L("Meiste Tore in einem Spiel eines LAN-Finals ({v} gegen {opp}).", "Most goals in one game of a LAN final ({v} against {opp}).") },
  "p.seriesgoals": { min: 6, loud: 1, t: L("Meiste Tore in einer Serie ({v} gegen {opp}).", "Most goals in one series ({v} against {opp}).") },
  "p.seriessaves": { min: 12, loud: 1, t: L("Meiste Paraden in einer Serie ({v} gegen {opp}).", "Most saves in one series ({v} against {opp}).") },
  "p.seriesassists": { min: 6, loud: 1, t: L("Meiste Vorlagen in einer Serie ({v} gegen {opp}).", "Most assists in one series ({v} against {opp}).") },
  "p.reversegoals": { min: 3, loud: 2, t: L("Schoss {v} Tore in einem Reverse Sweep gegen {opp}, so viele wie sonst niemand.", "Scored {v} goals in a reverse sweep against {opp}, more than anybody else.") },
  // ---- players: runs and totals
  "p.run": { min: 8, loud: 1, t: L("Traf in {v} Spielen in Folge, der Rekord.", "Scored in {v} games in a row, the record.") },
  "p.dry": { min: 15, loud: 1, t: L("Blieb {v} Spiele in Folge ohne Tor, länger als jeder andere.", "Went {v} games in a row without a goal, longer than anybody else.") },
  "p.hat": { min: 3, loud: 1, t: L("Hat mehr Hattricks als jeder andere ({v}).", "Has more hat tricks than anybody else ({v}).") },
  "p.mvp": { min: 20, loud: 1, t: L("War öfter der beste Spieler eines Spiels als jeder andere ({v}-mal).", "Was the best player of a game more often than anybody else ({v} times).") },
  "p.ot": { min: 10, loud: 1, t: L("Hat mehr Verlängerungen gewonnen als jeder andere ({v}).", "Has won more overtimes than anybody else ({v}).") },
  "p.decider": { min: 5, loud: 1, t: L("Hat mehr entscheidende letzte Spiele gewonnen als jeder andere ({v}).", "Has won more deciding games than anybody else ({v}).") },
  "p.langoals": { min: 25, loud: 1, t: L("Bester Torschütze der LAN-Geschichte ({v} Tore).", "Top scorer in LAN history ({v} goals).") },
  "p.wins": { min: 30, loud: 1, t: L("Hat mehr Serien gewonnen als jeder andere ({v}).", "Has won more series than anybody else ({v}).") },
  "p.first100": { once: true, loud: 1, t: L("Erster Spieler mit 100 Toren.", "First player to score 100 goals.") },
  "p.first250": { once: true, loud: 2, t: L("Erster Spieler mit 250 Toren.", "First player to score 250 goals.") },
  "p.first500": { once: true, loud: 2, t: L("Erster Spieler mit 500 Toren.", "First player to score 500 goals.") },
  "p.first1000": { once: true, loud: 3, t: L("Erster Spieler mit 1000 Toren.", "First player to score 1000 goals.") },
  "p.younglan": { low: true, loud: 2, t: L("Jüngster Spieler, der je auf einem LAN gespielt hat ({v} Jahre).", "Youngest player ever to play at a LAN (age {v}).") },
  "p.oldlan": { min: 24, loud: 1, t: L("Ältester Spieler, der je auf einem LAN gespielt hat ({v} Jahre).", "Oldest player ever to play at a LAN (age {v}).") },
  // ---- clubs
  "t.longot": { min: 240, loud: 2, clock: true, t: L("Gewann die längste Verlängerung der Geschichte ({v} gegen {opp}).", "Won the longest overtime in history ({v} against {opp}).") },
  "t.run": { min: 8, loud: 2, t: L("Längste Siegesserie: {v} gewonnene Serien in Folge.", "Longest winning run: {v} series in a row.") },
  "t.slump": { min: 8, loud: 1, t: L("Längste Niederlagenserie: {v} verlorene Serien in Folge.", "Longest losing run: {v} series in a row.") },
  "t.reverse": { min: 1, loud: 2, t: L("Hat mehr Reverse Sweeps geschafft als jeder andere Club ({v}, zuletzt gegen {opp}).", "Has pulled off more reverse sweeps than any other club ({v}, the last one against {opp}).") },
  "t.sweeps": { min: 5, loud: 1, t: L("Hat mehr Serien zu null gewonnen als jeder andere Club ({v}).", "Has swept more series than any other club ({v}).") },
  "t.seven": { min: 2, loud: 1, t: L("Hat mehr siebte Spiele gewonnen als jeder andere Club ({v}).", "Has won more game sevens than any other club ({v}).") },
  "t.ot": { min: 15, loud: 1, t: L("Hat mehr Verlängerungen gewonnen als jeder andere Club ({v}).", "Has won more overtimes than any other club ({v}).") },
  "t.majors": { min: 2, loud: 3, t: L("Gewann {v} Majors in Folge.", "Won {v} Majors in a row.") },
  "t.finals": { min: 3, loud: 1, t: L("Stand in mehr Finals als jeder andere Club ({v}).", "Has been in more finals than any other club ({v}).") },
  "t.finalslost": { min: 2, loud: 2, t: L("Verlor {v} Finals in Folge.", "Lost {v} finals in a row.") },
  "t.curse": { min: 3, loud: 2, t: L("Flog {v} Turniere in Folge gegen {opp} raus.", "Has been eliminated by {opp} {v} tournaments in a row.") },
  "t.margin": { min: 6, loud: 1, t: L("Höchster Sieg in einem LAN-Spiel ({score} gegen {opp}).", "Biggest win in one LAN game ({score} against {opp}).") },
  "t.wild": { min: 30, loud: 1, t: L("Spielte die torreichste Serie der Geschichte ({v} Tore gegen {opp}).", "Played the highest-scoring series in history ({v} goals against {opp}).") },
  "t.clean": { min: 3, loud: 2, t: L("Gewann eine Serie gegen {opp}, ohne ein einziges Tor zu kassieren.", "Won a series against {opp} without conceding a single goal.") },
  "t.perfect": { min: 100, once: true, loud: 3, t: L("Gewann {ev}, ohne ein einziges Spiel zu verlieren.", "Won {ev} without losing a single game.") },
});

const clock = (/** @type {number} */ s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const shown = (/** @type {string} */ id, /** @type {number} */ v) => (FACTS[id].clock ? clock(v) : String(v));

/**
 * Somebody did something: is it a record now? The book keeps { k, id, n, v, x, d } per fact.
 * @returns {{ id: string, old: any }|null} old: the holder before, null for the first one
 */
function claim(/** @type {any} */ book, /** @type {string} */ id, /** @type {number} */ v, /** @type {any} */ who, /** @type {any} */ x) {
  const def = FACTS[id];
  if (!def || !Number.isFinite(v) || v <= 0) return null;
  if (!def.low && v < (def.min || 1)) return null;
  const old = book[id] || null;
  if (old && (def.once || (def.low ? v >= old.v : v <= old.v))) return null;
  book[id] = { k: who.kind, id: who.id, n: who.name, v, d: x.date || "", x: { ev: x.ev || "", opp: x.opp || "", score: x.score || "" } };
  return { id, old: old && (old.k !== who.kind || old.id !== who.id) ? old : null };
}
const say = (/** @type {string} */ id, /** @type {any} */ f) => ({ t: FACTS[id].t, v: { ...f.x, v: shown(id, f.v), name: f.n } });
/** the sentences of one player or club */
const held = (/** @type {any} */ book, /** @type {"p"|"t"} */ kind, /** @type {any} */ who) =>
  Object.entries(book)
    .filter(([id, f]) => FACTS[id] && f.k === kind && String(f.id) === String(who))
    .sort((a, b) => FACTS[b[0]].loud - FACTS[a[0]].loud)
    .map(([id, f]) => ({ id, date: f.d, record: true, ...say(id, f) }));

const enough = (/** @type {any} */ p) => !!p && p.g[0] >= 25 && p.g[1] >= 15;
const ratio = (/** @type {any} */ p) => p.s[1] / p.g[1] / Math.max(1, p.s[0] / p.g[0]);
/** what is normal: at a LAN everybody meets better opponents and scores less */
function lanBase(/** @type {any} */ idx) {
  const all = Object.values(idx.p).filter(enough).map(ratio).sort((a, b) => a - b);
  return all.length >= 8 ? all[Math.floor(all.length / 2)] : 0.96;
}
/** LAN boy or online merchant: how much better somebody plays in front of a crowd. null: too little to say */
function lanType(/** @type {any} */ p, base = 1) {
  if (!enough(p)) return null;
  const by = Math.round((ratio(p) / base - 1) * 100);
  return { by, type: by >= 7 ? "lan" : by <= -7 ? "online" : "same", games: p.g[1] };
}

/** what is true about a player without being a record */
function about(/** @type {any} */ p, base = 1) {
  if (!p) return [];
  const out = [];
  const add = (/** @type {string} */ id, /** @type {any} */ t, /** @type {any} */ v = {}) => out.push({ id, record: false, t, v });
  const games = p.g[0] + p.g[1];
  const type = lanType(p, base);
  if (type && type.type === "lan") add("lan", L("Gilt als LAN-Spieler: auf der Bühne {v} % stärker als online.", "Known as a LAN player: {v} % stronger on stage than online."), { v: type.by });
  if (type && type.type === "online") add("online", L("Gilt als Online-Held: auf der Bühne {v} % schwächer als online.", "Known as an online merchant: {v} % weaker on stage than online."), { v: -type.by });
  if (p.ft[2] >= 2) add("bridesmaid", L("Hat die letzten {v} Finals verloren.", "Has lost the last {v} finals."), { v: p.ft[2] });
  if (p.ft[0] >= 3 && !p.ft[1]) add("cold", L("Hat noch nie ein Final verloren ({v} von {v}).", "Has never lost a final ({v} of {v})."), { v: p.ft[0] });
  if (p.m && p.W) add("both", L("Hat ein Major und die Weltmeisterschaft gewonnen.", "Has won a Major and the World Championship."));
  if (p.W + p.m >= 1 && p.c.length === 1 && p.w >= 60) add("loyal", L("Gewann alle grossen Titel mit demselben Club.", "Won every big title with the same club."));
  if (p.ot[0] + p.ot[1] >= 15 && p.ot[0] / (p.ot[0] + p.ot[1]) >= 0.65) add("ot", L("Gewinnt {v} % der Verlängerungen.", "Wins {v} % of overtimes."), { v: Math.round((p.ot[0] / (p.ot[0] + p.ot[1])) * 100) });
  if (p.ot[0] + p.ot[1] >= 15 && p.ot[0] / (p.ot[0] + p.ot[1]) <= 0.35) add("otbad", L("Verliert {v} % der Verlängerungen.", "Loses {v} % of overtimes."), { v: Math.round((p.ot[1] / (p.ot[0] + p.ot[1])) * 100) });
  if (games >= 60 && p.sv / games >= 2.6) add("wall", L("Kommt im Schnitt auf {v} Paraden pro Spiel.", "Averages {v} saves a game."), { v: (p.sv / games).toFixed(1) });
  if (games >= 60 && (p.o[0] + p.o[1]) / games >= 1.15) add("scorer", L("Schiesst im Schnitt {v} Tore pro Spiel.", "Averages {v} goals a game."), { v: ((p.o[0] + p.o[1]) / games).toFixed(2) });
  if (p.r.length >= 2) add("traveller", L("Hat für Clubs aus {v} Regionen Titel geholt.", "Has won titles for clubs from {v} regions."), { v: p.r.length });
  const first = Object.entries(p.a).find(([, x]) => /** @type {any} */ (x)[0] > 0);
  if (first) add("first", L("Gewann den ersten LAN-Titel mit {v} Jahren.", "Won the first LAN title at the age of {v}."), { v: first[0] });
  return out;
}
/** a club that keeps running into the same one */
const curse = (/** @type {any} */ c, /** @type {(id: any) => string} */ nameOf) =>
  c && c.by[1] >= 2 ? [{ id: "curse", record: false, t: L("Flog zuletzt {v} Turniere in Folge gegen {opp} raus.", "Has been eliminated by {opp} in the last {v} tournaments."), v: { v: c.by[1], opp: nameOf(c.by[0]) } }] : [];

/**
 * "At your age": where the user stands against others at the same age.
 * @returns {{ age: number, me: number[], list: { id: any, then: number[], now: number[] }[], ahead: number, of: number }|null}
 */
function pace(/** @type {any} */ idx, /** @type {any} */ me, /** @type {number} */ age, /** @type {any[]} */ others) {
  const at = (/** @type {any} */ p, /** @type {number} */ n) => {
    // (the newest year at or below that age; nobody has a zero for a year before the career began)
    const years = Object.keys(p.a).map(Number).filter((y) => y <= n);
    return years.length ? p.a[Math.max(...years)] : null;
  };
  const mine = idx.p[me];
  if (!mine || !age) return null;
  const own = at(mine, age) || [0, 0, 0];
  const worth = (/** @type {number[]} */ x) => x[0] * 1000 + x[2] * 3 + x[1];
  const rows = others
    .filter((id) => String(id) !== String(me) && idx.p[id])
    .map((id) => {
      const years = Object.keys(idx.p[id].a).map(Number);
      return { id, then: at(idx.p[id], age), now: idx.p[id].a[Math.max(...years)] || [0, 0, 0], from: Math.min(...years) };
    })
    .filter((x) => x.then);
  const ahead = rows.filter((x) => worth(own) > worth(/** @type {number[]} */ (x.then))).length;
  return { age, me: own, list: rows.sort((a, b) => worth(b.now) - worth(a.now)).slice(0, 8).map(({ id, then, now }) => ({ id, then: /** @type {number[]} */ (then), now })), ahead, of: rows.length };
}

module.exports = { FACTS, claim, say, held, lanBase, lanType, about, curse, pace, clock };
