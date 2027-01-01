"use strict";

/**
 * The things of BoostHub that are off until somebody wants them, asked once in one short list: after the first start of
 * a version that brings new ones, and any time again from Settings → Setup. Part of the setup, which asks for everything
 * else as well (boot/first-setup.js); the switches themselves are the settings of the plugins they belong to.
 *
 * A new one gets a line here and is asked about by itself: who has answered the others sees only the new one.
 *
 *   id      kept in the answers, never changed
 *   set     [plugin, key, value when on, value when off], the first one tells whether it is on
 *   call    instead of a setting: an action of a plugin with { on }
 *   more    a second line once it is on: something that has to be loaded for it
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

const EXTRAS = [
  {
    id: "casters",
    title: L("Caster mit Stimmen", "Casters with voices"),
    text: L("Zwei Caster sprechen Englisch, in der RLCS und bei LANs.", "Two casters talk in English, in the RLCS and at LANs."),
    set: [
      ["commentator", "voices", "rlcs", "off"],
      ["commentator", "casterOn", true, null],
    ],
    more: { id: "names", title: L("Sie sagen auch eure Namen", "They say your names too"), text: L("Wird einmal heruntergeladen: {n} MB.", "Downloaded once: {n} MB."), have: L("Schon auf deinem PC.", "Already on your PC.") },
  },
  {
    id: "voice-chat",
    title: L("Dein Stream-Chat hört dir zu", "Your stream chat listens to you"),
    text: L("Rede beim Streamen, der Chat antwortet. Braucht ein Mikrofon, nichts wird gespeichert.", "Talk while you stream and the chat answers. Needs a microphone, nothing is saved."),
    set: [["creator-hub", "voiceChat", true, false]],
  },
  {
    id: "crowd",
    title: L("Lautes Publikum bei LANs", "A loud crowd at LANs"),
    text: L("Bei Majors und der WM wird die Halle lauter.", "At Majors and Worlds the arena gets louder."),
    set: [["crowd", "mode", "louder", "off"]],
  },
  {
    id: "clips",
    title: L("Deine Tore als Clips", "Your goals as clips"),
    text: L("Nimmt deine Matches auf. Kostet auf langsamen PCs Leistung.", "Records your matches. Costs performance on slow PCs."),
    set: [["clips", "record", true, false]],
  },
  {
    id: "goal-explosion",
    title: L("BoostHub-Torexplosion", "BoostHub goal explosion"),
    text: L("Gehört dir. Nach deinen Toren wird die Arena zum Weltraum.", "It is yours. After your goals the arena becomes space."),
    call: ["goal-explosions", "wear", "on"],
  },
];

/**
 * Which ones are to be asked about: not answered yet, and not asked in the setup of a new install already.
 * @param {Record<string, any>} answered id -> when @param {any} first the questions of a new install, or null
 */
function open(answered, first) {
  const voices = first && first.answers ? first.answers.voices : undefined;
  return EXTRAS.filter((x) => !(answered || {})[x.id] && !(x.id === "casters" && (voices === "yes" || voices === "no"))).map((x) => x.id);
}

module.exports = { EXTRAS, open };
