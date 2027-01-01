"use strict";

/**
 * The week before a Major or the World Championship (pure): what is written on which day, by whom and with which picture
 * (issue 216). The stories come out of the scene's own memory: the record holder, the club that keeps running into the same
 * one, the newcomer, the title holder.
 */
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const DAY = 864e5;
const KINDS = ["major", "worlds"];
const at = (/** @type {string} */ d) => Date.parse(String(d).slice(0, 10) + "T00:00:00Z");

const TEXT = {
  teams: [L("🎟️ Das Feld steht! Diese {n} Clubs spielen {ev}. Wen hast du auf dem Zettel?", "🎟️ The field is set! These {n} clubs play {ev}. Who do you have on your list?")],
  poster: [L("{ev}. {n} Tage noch. Sag deinem Chef schon mal ab.", "{ev}. {n} days to go. Tell your boss you're busy.")],
  pick: [
    L("Meine Vorhersage für {ev}: {a} gewinnt, {b} scheitert im Final. Screenshot machen 📸", "My prediction for {ev}: {a} win it, {b} lose the final. Screenshot this 📸"),
    L("Unbeliebte Meinung: {b} schlägt {a}, und es wird nicht knapp. {ev}, merkt euch das.", "Unpopular opinion: {b} beat {a} at {ev} and it won't be close."),
  ],
  curse: [L("{a} hat zuletzt {v} Turniere in Folge gegen {b} verloren. Beide sind dabei: {ev}. Ich sag nur.", "{a} lost their last {v} tournaments to {b}. Both are at {ev}. Just saying.")],
  record: [L("{ev}, und {name} reist als Rekordhalter an: {line}.", "{name} travels to {ev} as a record holder: {line}.")],
  user: [
    L("{ev}, und {name} steht auf der Bühne. Vor einem Jahr hätte ich das nicht geglaubt.", "{name} will be on stage at {ev}. I wouldn't have believed that a year ago."),
    L("Alle reden über {a}. Ich rede über {name}. Bis {ev} 👀", "Everybody talks about {a}. I talk about {name}. See you at {ev} 👀"),
  ],
  usernick: [L("{ev}. {nick}. Mehr muss man nicht sagen.", "{nick} at {ev}. Say no more.")],
  travel: [L("Koffer ist gepackt, Controller doppelt. {ev}, wir kommen ✈️", "Bags packed, two controllers. {ev}, here we come ✈️")],
  tomorrow: [L("Morgen. {ev}. Ich schlafe heute nicht.", "Tomorrow. {ev}. I'm not sleeping tonight.")],
  doors: [L("Türen auf! {ev} beginnt. Die Halle ist jetzt schon laut 🔊", "Doors open at {ev}! The arena is loud already 🔊")],
};

/** the event the scene waits for or is at: { e, left: days to the start } */
function next(/** @type {any[]} */ events, /** @type {string} */ today) {
  let best = null;
  for (const e of events || []) {
    if (!e || !KINDS.includes(String(e.kind)) || e.stage === "done" || !e.startDate) continue;
    const left = Math.round((at(e.startDate) - at(today)) / DAY);
    if (left < 0 || left > 7) continue;
    if (!best || left < best.left) best = { e, left };
  }
  return best;
}

/**
 * What is posted today. o: { left, field: clubs with { id, name, power }, mine: is the user in it, name, nick, curse: { a, b, v }, record: { name, line } }
 * @returns {{ who: "official"|"stats"|"creator"|"fan"|"pro", text: any, vars?: any, card?: "teams"|"poster"|"fact" }[]}
 */
function plan(o) {
  const [a, b] = [...o.field].sort((x, y) => y.power - x.power);
  const v = { n: o.field.length, a: a && a.name, b: b && b.name };
  /** @type {any[]} */ const out = [];
  if (o.left === 7) out.push({ who: "official", text: TEXT.teams[0], vars: v, card: "teams" });
  if (o.left === 6 && o.record) out.push({ who: "stats", text: TEXT.record[0], vars: o.record, card: "fact" });
  if (o.left === 5 && a && b) out.push({ who: "creator", text: TEXT.pick[0], vars: v });
  if (o.left === 4) out.push(o.curse ? { who: "stats", text: TEXT.curse[0], vars: o.curse } : a && b ? { who: "fan", text: TEXT.pick[1], vars: v } : null);
  if (o.left === 3) out.push({ who: "official", text: TEXT.poster[0], vars: { n: 3 }, card: "poster" });
  if (o.left === 3 && o.mine) out.push(o.nick ? { who: "fan", text: TEXT.usernick[0], vars: { nick: o.nick } } : { who: "fan", text: TEXT.user[o.young ? 0 : 1], vars: { ...v, name: o.name } });
  if (o.left === 2) out.push({ who: "pro", text: TEXT.travel[0] });
  if (o.left === 1) out.push({ who: "creator", text: TEXT.tomorrow[0] });
  if (o.left === 0) out.push({ who: "official", text: TEXT.doors[0], card: "poster" });
  return out.filter(Boolean);
}

module.exports = { next, plan, TEXT };
