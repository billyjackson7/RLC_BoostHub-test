"use strict";

/**
 * What the world makes of the user (pure): the name the fans give him, and what stands on their signs. Read from his last
 * matches, which he never sees counted: { d date, w won, lan, ot last game in overtime, z decided in the last 10 seconds,
 * g goals, s saves, k demolitions, fin final, back: came back from this many games behind, down: threw away a lead of this many }.
 */
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const KEEP = 30;

/** in the order they count: the first that fits. keep: it goes only when this is true */
const NAMES = [
  { id: "bridesmaid", name: "Always the Bridesmaid", bad: true, is: (/** @type {any} */ x) => x.lostFinals >= 3, gone: (/** @type {any} */ x) => x.lostFinals === 0, why: L("drei verlorene Finals in Folge", "three finals lost in a row") },
  { id: "overtime", name: "Mr. Overtime", is: (/** @type {any} */ x) => x.otWins >= 5 && x.otWins / Math.max(1, x.ots) >= 0.6, why: L("gewinnt in der Verlängerung", "wins in overtime") },
  { id: "closer", name: "The Closer", is: (/** @type {any} */ x) => x.late >= 3, why: L("entscheidet Spiele in den letzten Sekunden", "decides games in the last seconds") },
  { id: "comeback", name: "The Comeback Kid", is: (/** @type {any} */ x) => x.backs >= 3, why: L("dreht Serien", "turns series around") },
  { id: "enforcer", name: "The Enforcer", is: (/** @type {any} */ x) => x.n >= 10 && x.demos / x.n >= 2.5, why: L("die vielen Demos", "all the demolitions") },
  { id: "wall", name: "The Wall", is: (/** @type {any} */ x) => x.n >= 12 && x.saves / x.n >= 9, why: L("die vielen Paraden", "all the saves") },
  { id: "machine", name: "The Machine", is: (/** @type {any} */ x) => x.n >= 15 && x.wins / x.n >= 0.8, why: L("gewinnt fast alles", "wins almost everything") },
  { id: "finisher", name: "Golden Boot", is: (/** @type {any} */ x) => x.n >= 12 && x.goals / x.n >= 5, why: L("die vielen Tore", "all the goals") },
  { id: "stage", name: "The Showman", is: (/** @type {any} */ x) => x.lan >= 8 && x.lanWins / x.lan >= 0.7 && x.wins / x.n < 0.65, why: L("spielt auf der Bühne am besten", "plays best on stage") },
  { id: "heartbreak", name: "Heartbreak Kid", bad: true, is: (/** @type {any} */ x) => x.throws >= 3, why: L("gibt Führungen aus der Hand", "gives leads away") },
];
/** the numbers behind it */
function sums(/** @type {any[]} */ list, lostFinals = 0) {
  const x = { n: list.length, wins: 0, ots: 0, otWins: 0, late: 0, backs: 0, throws: 0, demos: 0, saves: 0, goals: 0, lan: 0, lanWins: 0, lostFinals };
  for (const m of list) {
    if (m.w) x.wins++;
    if (m.ot) x.ots++, m.w && x.otWins++;
    if (m.z && m.w) x.late++;
    if (m.back >= 2) x.backs++;
    if (m.down >= 2) x.throws++;
    (x.demos += m.k || 0), (x.saves += m.s || 0), (x.goals += m.g || 0);
    if (m.lan) x.lan++, m.w && x.lanWins++;
  }
  return x;
}
/** the name now: it stays until another one fits better @param {any[]} list newest first @param {string} had */
function nameFor(list, lostFinals, had) {
  if (list.length < 8 && lostFinals < 3) return had && !(NAMES.find((n) => n.id === had) || { gone: () => true }).gone?.({ lostFinals }) ? had : "";
  const x = sums(list.slice(0, KEEP), lostFinals);
  const old = NAMES.find((n) => n.id === had);
  if (old && old.gone && !old.gone(x)) return had;
  const fit = NAMES.find((n) => n.is(x));
  if (fit) return fit.id;
  // a name does not go because of one evening: half of what made it is enough to keep it
  return old && !old.gone && list.length >= 8 && x.n < KEEP ? had : "";
}

/** what the fans hold up: the newest story first @param {any} o @returns {{ id: string, text: string, tone: "good"|"bad" }[]} */
function signs(o) {
  const N = String(o.name || "").toUpperCase();
  const last = o.list[0] || {};
  const x = sums(o.list.slice(0, 20), o.lostFinals);
  /** @type {any[]} */ const out = [];
  const add = (/** @type {string} */ id, /** @type {string} */ text, tone = "good") => out.push({ id, text, tone });
  if (o.traitor) add("traitor", "🐍 TRAITOR 🐍", "bad");
  if (last.back >= 3) add("doubt", `NEVER DOUBT ${N}`);
  if (o.champion) add("champ", `${N} = CHAMPION`);
  if (o.nick) add("nick", o.nick.toUpperCase(), o.nickBad ? "bad" : "good");
  if (x.n >= 5 && x.demos / x.n >= 2.5) add("demo", "NO BOOST NO LIFE");
  if (o.lostFinals >= 2) add("please", `${N} PLEASE, ONE TITLE`, "bad");
  if (x.wins >= 8 && x.n && x.wins / x.n >= 0.75) add("streak", `CAN'T STOP ${N}`);
  if (o.curse) add("curse", `${String(o.curse).toUpperCase()} OWNS YOU`, "bad");
  if (o.record) add("record", "HISTORY MAKER");
  if (o.young) add("young", `ONLY ${o.young} YEARS OLD`);
  add("plain", `${N} FAN CLUB`), add("skip", `I SKIPPED SCHOOL FOR ${N}`), add("car", `${N}, SIGN MY CAR`), add("mum", `HI MUM! GO ${N}!`);
  return out.slice(0, 8);
}

module.exports = { NAMES, KEEP, nameFor, sums, signs };
