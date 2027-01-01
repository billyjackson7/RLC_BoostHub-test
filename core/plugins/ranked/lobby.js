"use strict";

/**
 * Who sits in a ranked lobby besides its MMR (pure): somebody big who is live right now, and somebody small who knows the user.
 *
 *  - A pro or creator may be streaming the match. A clip against them brings the user followers right after, beating them
 *    up brings more. Somebody nobody knows gains the most of it that they can: 150. A star gets 400 and hardly notices.
 *  - With a name of one's own a stranger may freak out: either the nerves go, or they play the match of their life.
 */
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const num = (/** @type {any} */ x) => Number(x) || 0;
/** how often somebody known streams it */
const CHANCE = { c: 0.4, p: 0.12 };
/** from so many followers on a stranger may know the user, and how often then */
const KNOWN = [[2000, 0.03], [10000, 0.06], [50000, 0.1], [250000, 0.14]];

/** how many people watch @param {number} fans @param {number} dice */
const viewers = (fans, dice) => Math.max(20, Math.round((40 + Math.pow(fans, 0.72) * 0.16) * (0.6 + dice)));
/** marks who streams: { key: viewers } @param {any[]} people entries of the match with kind, followers, key @param {() => number} rand */
function onAir(people, rand, share = 1) {
  /** @type {Record<string, number>} */ const out = {};
  for (const e of people) {
    const c = CHANCE[/** @type {"c"} */ (e.kind)];
    if (!c || num(e.followers) < 1000) continue;
    const a = rand(), b = rand();
    if (a < c * share) out[e.key] = viewers(num(e.followers), b);
  }
  return out;
}

/**
 * What a match against a streamer brings. line: the user's numbers { goals, assists, saves }, score [mine, theirs]
 * @returns {{ fans: number, kind: "clip"|"cooked" }|null}
 */
function gain(o) {
  const goals = num(o.line && o.line.goals), saves = num(o.line && o.line.saves);
  const by = num(o.score && o.score[0]) - num(o.score && o.score[1]);
  const cooked = o.won && (by >= 4 || goals >= 4 || (goals >= 3 && by >= 2));
  const clip = goals >= 2 || saves >= 4 || (o.won && goals >= 1);
  if (!cooked && !clip) return null;
  // somebody unknown: at most 100 for a clip, 150 for more; a star: 300 and 400
  const fame = Math.max(0, Math.min(1, Math.log10(Math.max(1, num(o.fans)) / 1000) / 2.7));
  const top = cooked ? 150 + 250 * fame : 100 + 200 * fame;
  const crowd = Math.max(0.15, Math.min(1, Math.log10(Math.max(10, num(o.viewers))) / 4));
  return { fans: Math.max(5, Math.round(top * crowd * (0.75 + 0.25 * num(o.dice)))), kind: cooked ? "cooked" : "clip" };
}

const OMG = [
  L("OMG IST DAS DER ECHTE {name}?! SCREENSHOT!!", "OMG NO WAY IS THAT THE REAL {name}?! SCREENSHOT!!"),
  L("WARTE. {name}?? ich schau deine Clips jeden Tag", "WAIT. {name}?? i watch your clips every day"),
  L("mama ich spiel gegen {name}", "mum i'm playing against {name}"),
];
/** a stranger who knows the user: { key, way, form, text } or null @param {any[]} opps @param {number} fans */
function fan(opps, fans, rand) {
  const c = KNOWN.reduce((x, [from, share]) => (fans >= from ? share : x), 0);
  const who = opps.filter((e) => e.kind === "a" || e.kind === "r");
  if (!c || !who.length || rand() >= c) return null;
  const e = who[Math.floor(rand() * who.length)];
  const sweat = rand() < 0.5;
  return { key: e.key, name: e.name, way: sweat ? "sweat" : "nervous", form: sweat ? 1.5 : -1.5, text: OMG[Math.floor(rand() * OMG.length)] };
}

/** what is written about it afterwards on Y */
const POST = {
  clip: [L("{name} mit einem Clip auf {who}s Stream 😭 {n} Leute haben zugeschaut", "{name} got a clip on {who}'s stream 😭 {n} people were watching"), L("Kurz bei {who} reingeschaut und {name} trifft einfach. Wer ist das?", "Tuned into {who} for a minute and {name} just scores. Who is that?")],
  cooked: [L("{who} live zerlegt von {name}. Vor {n} Zuschauern. Der Chat war gnadenlos 💀", "{who} got cooked live by {name}. In front of {n} viewers. Chat showed no mercy 💀"), L("{name} hat {who} gerade den Stream beendet 💀", "{name} just ended {who}'s stream 💀")],
};

module.exports = { onAir, gain, fan, viewers, POST, OMG };
