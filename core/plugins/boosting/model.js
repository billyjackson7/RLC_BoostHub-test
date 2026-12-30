// @ts-check
"use strict";

/**
 * Boosting: the pure rules. Who asks, what it pays, how fast an account gets noticed, and what a good name brings.
 * Ranks are ranked's tiers (0 Bronze I ... 21 Supersonic Legend).
 */
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const SSL = 21;
const FIRST = 6; // nobody pays for less than Gold

/** what the way up to a rank costs, in dollars of a career with real money: Grand Champion III to SSL is 200 */
const WORTH = [0, 0, 0, 0, 0, 0, 6, 8, 10, 12, 14, 16, 20, 24, 28, 34, 42, 52, 66, 90, 125, 200];

/** how well known the user is as a booster */
const LEVELS = [
  { at: 0, jobs: 1, open: 3, steps: 1, pay: 1, name: L("Unbekannt", "Unknown") },
  { at: 3, jobs: 2, open: 4, steps: 2, pay: 1.15, name: L("Vertrauenswürdig", "Trusted") },
  { at: 9, jobs: 2, open: 5, steps: 3, pay: 1.35, name: L("Gefragt", "In demand") },
  { at: 20, jobs: 3, open: 6, steps: 4, pay: 1.6, name: L("Beste Adresse", "First choice") },
];
const levelOf = (/** @type {number} */ rep) => LEVELS.reduce((at, x, i) => (rep >= x.at ? i : at), 0);

const OFTEN = /** @type {Record<string, number>} */ ({ off: 0, rare: 0.18, normal: 0.4, often: 0.75 });
const RISK = /** @type {Record<string, number>} */ ({ low: 0.45, normal: 1, high: 1.7 });

const NAMES = ["lukas_rl", "tobi2k", "jaydenplays", "mxrco", "notsoss", "frostyy", "elif.rl", "dannyboy07", "sam_the_man", "octanekid", "yunusrl", "pixelpete", "kayla.rl", "niko_fr", "bigmaxi", "rl_enjoyer", "zeynep10", "ghostly.", "matteo99", "sleepypanda", "cam3ron", "justemma", "ollie.gg", "vikrl", "stonks_rl", "tomek_pl", "luisfe11", "aerialmain", "hugo.exe", "nightowl"];
const REGIONS = ["eu", "eu", "eu", "na", "na", "sam", "mena", "oce", "apac"];

const KINDS = {
  friends: L("Meine Freunde sind alle {to} und lassen mich nicht mehr mitspielen 😭", "My friends are all {to} and don't let me play with them any more 😭"),
  title: L("Ich will nur einmal den Saisontitel haben.", "I just want the season title once."),
  bet: L("Ich hab gewettet, dass ich bis {date} {to} bin.", "I bet that I would be {to} by {date}."),
  stuck: L("Ich steck seit zwei Saisons in {from} fest, meine Mates sind einfach schlecht.", "I've been stuck in {from} for two seasons, my mates are just bad."),
  stream: L("Ich will streamen, und niemand schaut einem {from} zu.", "I want to stream, and nobody watches a {from}."),
  impress: L("Ich hab jemandem erzählt, ich sei {to}. Ups.", "I told somebody I am {to}. Oops."),
};
const ASK = [
  L("Boost mich auf {to} für {pay}?", "Boost me to {to} for {pay}?"),
  L("Hey, machst du {from} auf {to}? Ich zahl {pay}.", "Hey, do you do {from} to {to}? I pay {pay}."),
  L("{to} bis {date}, {pay} für dich. Deal?", "{to} by {date}, {pay} for you. Deal?"),
  L("Mir wurde gesagt, du bist gut. {pay}, wenn mein Konto auf {to} steht.", "I was told you are good. {pay} when my account is {to}."),
];

/**
 * A request, or null when the user is not good enough for any.
 * @param {{ rand: () => number, own: Record<string, number|null>, rankOf: (mmr: number, mode: number) => any, rep: number, taken: string[], vouched?: string[] }} o
 *   own: the user's own MMR per mode, once placed
 */
function offer(o) {
  const lvl = LEVELS[levelOf(o.rep)];
  const modes = [2, 2, 3, 3, 1].filter((m) => o.own[m] != null && o.rankOf(Number(o.own[m]), m).i >= FIRST + 1);
  if (!modes.length) return null;
  const mode = modes[Math.floor(o.rand() * modes.length)];
  // nobody asks for a rank the user does not have himself; most want one near it
  const best = o.rankOf(Number(o.own[mode]), mode).i;
  const to = Math.max(FIRST + 1, best - Math.floor(Math.pow(o.rand(), 1.4) * 5));
  const steps = Math.min(to - FIRST, 1 + Math.floor(o.rand() * (lvl.steps + 0.6)));
  const from = to - steps;
  let pay = 0;
  for (let i = from + 1; i <= to; i++) pay += WORTH[i];
  const hurry = o.rand() < 0.25;
  const days = Math.max(3, Math.round(3 + steps * 2.4 + o.rand() * 4 - (hurry ? 3 : 0)));
  pay *= lvl.pay * (0.9 + o.rand() * 0.25) * (hurry ? 1.3 : 1) * (to === SSL ? 1.05 : 1);
  const free = NAMES.filter((n) => !o.taken.includes(n));
  const kinds = Object.keys(KINDS);
  // how sure the money is stands in the profile: a new account with nobody behind it is a warning
  const vouches = o.rand() < 0.3 ? 0 : 1 + Math.floor(o.rand() * 9);
  return {
    name: free[Math.floor(o.rand() * free.length)] || NAMES[0] + Math.floor(o.rand() * 99),
    region: REGIONS[Math.floor(o.rand() * REGIONS.length)],
    mode, from, to, days, hurry,
    at: 0.15 + o.rand() * 0.7, // where in the rank the account stands
    pay: Math.max(5, pay < 40 ? Math.round(pay) : Math.round(pay / 5) * 5),
    vouches,
    age: vouches ? 60 + Math.floor(o.rand() * 1500) : 1 + Math.floor(o.rand() * 20),
    ask: Math.floor(o.rand() * ASK.length),
    why: kinds[Math.floor(o.rand() * kinds.length)],
  };
}
/** does the client keep his word at the end @param {number} vouches @param {() => number} rand */
const pays = (vouches, rand) => rand() >= (vouches ? Math.max(0.01, 0.07 - vouches * 0.012) : 0.35);
/** the client takes the higher price @param {number} rep @param {boolean} hurry @returns {number} chance */
const haggles = (rep, hurry) => Math.min(0.85, 0.35 + levelOf(rep) * 0.13 + (hurry ? 0.15 : 0));

/**
 * How much an account stands out after a match, 0 to 100.
 * @param {number} heat @param {{ won: boolean, by: number, streak: number, today: number, hidden: boolean, sim?: boolean }} m
 */
function heatAfter(heat, m) {
  let by = m.won ? 5 + Math.max(0, m.streak - 3) * 1.5 + Math.max(0, m.by - 2) * 1.5 + Math.max(0, m.today - 5) * 1.5 : -7;
  if (m.hidden && by > 0) by *= 0.6;
  return Math.max(0, Math.min(100, Math.round((heat + by) * 10) / 10));
}
const REST = 9; // a day without a match on it
/** the chance that it comes out with this match @param {number} heat @param {string} risk @param {number} bans */
const danger = (heat, risk, bans) => (heat <= 30 ? 0 : Math.pow((heat - 30) / 70, 2) * 0.32 * (RISK[risk] || 1) * (1 + Math.min(3, bans) * 0.25));
/** days without ranked, the first time and after */
const banDays = (/** @type {number} */ bans) => [7, 14, 30][Math.min(2, bans)];
/** what a finished job does for the name */
const repFor = (/** @type {number} */ from, /** @type {number} */ to) => 1 + Math.max(0, to - from - 1) * 0.5 + (to === SSL ? 1 : 0);

/** something the client writes while the job runs; each wants an answer */
const TALK = /** @type {Record<string, any>} */ ({
  hurry: { text: L("Geht das auch schneller? Schaffst du es zwei Tage früher, leg ich {more} drauf.", "Can you do it faster? Make it two days earlier and I'll add {more}."), yes: L("Mach ich", "I will"), no: L("Geht nicht", "Not possible") },
  friend: { text: L("Ein Kumpel fragt, warum ich plötzlich so gut bin 😬 Was sag ich dem?", "A friend asks why I'm suddenly so good 😬 What do I tell him?"), yes: L("«Viel trainiert»", "\"I practised a lot\""), no: L("Heute lieber Pause", "Better a break today") },
  more: { text: L("Läuft ja super! Machst du gleich weiter bis {next}? {more} extra.", "This goes great! Will you go on to {next}? {more} extra."), yes: L("Klar, weiter", "Sure, go on"), no: L("Nein, nur bis {to}", "No, only to {to}") },
  known: { text: L("{pro} war in deiner Lobby und schreibt: «Den Spielstil kenn ich doch. Seit wann heisst du {name}?»", "{pro} was in your lobby and writes: \"I know that playstyle. Since when are you called {name}?\""), yes: L("Bitten, es für sich zu behalten", "Ask them to keep it quiet"), no: L("Alles abstreiten", "Deny everything") },
});

module.exports = { L, SSL, FIRST, WORTH, LEVELS, OFTEN, RISK, NAMES, KINDS, ASK, TALK, REST, levelOf, offer, pays, haggles, heatAfter, danger, banDays, repFor };
