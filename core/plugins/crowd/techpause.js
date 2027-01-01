// @ts-check
"use strict";

/**
 * A technical pause at a LAN (slipz): rare, short, and the match really waits. It uses the plugin's own hold of the first
 * kickoff with a time that runs out by itself; any key goes on at once, so nobody is ever stuck in it. Pure part.
 */
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
/** one match in fifty */
const CHANCE = 0.02;
const REASONS = [
  { id: "headset", t: L("{name} hört nichts auf dem Headset", "{name} hears nothing on the headset"), who: true },
  { id: "controller", t: L("Der Controller von {name} wird getauscht", "{name} gets another controller"), who: true },
  { id: "chair", t: L("Der Stuhl von {name} ist kaputt", "{name}'s chair broke"), who: true },
  { id: "screen", t: L("Der Monitor von {name} ist schwarz", "{name}'s monitor went black"), who: true },
  { id: "update", t: L("Windows möchte ein Update machen", "Windows wants to update") },
  { id: "stream", t: L("Der Stream hat kein Bild", "The broadcast lost its picture") },
  { id: "net", t: L("Das Netzwerk auf der Bühne wird geprüft", "The network on stage is checked") },
  { id: "confetti", t: L("Konfetti liegt noch auf der Bühne", "There is still confetti on the stage") },
  { id: "referee", t: L("Der Schiedsrichter prüft die Einstellungen", "The referee checks the settings") },
];
const CHAT = [
  L("TECH PAUSE", "TECH PAUSE"), L("nicht schon wieder", "not again"), L("wer hat das Kabel gezogen", "who pulled the cable"), L("snacks holen", "snack time"),
  L("{reason}?? lol", "{reason}?? lol"), L("das killt den ganzen Schwung", "there goes the momentum"), L("PauseChamp", "PauseChamp"), L("hab sie im TV gesehen, alle lachen", "they are all laughing on cam"), L("admin bitte", "admin pls"),
];

/** is there one before this match: { seconds, reason, name } or null @param {() => number} rand @param {string[]} names both teams @param {number} [chance] */
function roll(rand, names, chance = CHANCE) {
  if (rand() >= chance) return null;
  const list = names.length ? REASONS : REASONS.filter((x) => !x.who);
  const reason = list[Math.floor(rand() * list.length)];
  return { seconds: 10 + Math.floor(rand() * 21), reason, name: names.length ? names[Math.floor(rand() * names.length)] : "" };
}
/** what the chat writes to it: n different lines @param {() => number} rand */
function chat(rand, n = 5) {
  const list = [...CHAT];
  const out = [];
  while (out.length < n && list.length) out.push(list.splice(Math.floor(rand() * list.length), 1)[0]);
  return out;
}
module.exports = { CHANCE, REASONS, CHAT, roll, chat };
