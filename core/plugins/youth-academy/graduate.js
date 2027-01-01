// @ts-check
"use strict";

/**
 * A talent of the academy signs: what the news and the club's post on Y say about it. Pure texts; main.js fills them in
 * and sends them. With a youth coach in the staff the coach is named, without one the academy has the credit.
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

const HEADLINE = [
  L("{name} schafft es aus der Akademie in den Kader von {club}", "{name} makes it from the academy into {club}'s squad"),
  L("{club} holt {name} aus der eigenen Akademie hoch", "{club} bring {name} up from their own academy"),
  L("Eigengewächs: {name} unterschreibt bei {club}", "Homegrown: {name} signs for {club}"),
];
const BODY = {
  coach: [
    L("{name} ist {age} und hat den ersten Profivertrag in der Tasche. In der Akademie hat {coach} mit dem Talent gearbeitet.", "{name} is {age} and has a first pro contract signed. In the academy {coach} worked with the talent."),
    L("Mit {age} Jahren vom Nachwuchs zu den Profis: {name} hat die Akademie unter {coach} durchlaufen und gehört jetzt zum Kader.", "From the youngsters to the pros at {age}: {name} came through the academy under {coach} and is part of the squad now."),
    L("Aus der Arbeit von {coach} kommt der nächste Profi: {name}, {age}, bekommt einen Vertrag über drei Saisons.", "The next pro out of {coach}'s work: {name}, {age}, gets a contract for three seasons."),
    L("Für {name} ({age}) musste niemand eine Ablöse zahlen. {coach} und die Akademie haben das Talent selbst aufgebaut.", "Nobody had to pay a fee for {name} ({age}). {coach} and the academy built the talent up themselves."),
  ],
  alone: [
    L("{name} ist {age} und hat den ersten Profivertrag in der Tasche, ausgebildet in der eigenen Akademie.", "{name} is {age} and has a first pro contract signed, trained in the club's own academy."),
    L("Mit {age} Jahren vom Nachwuchs zu den Profis: {name} gehört jetzt zum Kader.", "From the youngsters to the pros at {age}: {name} is part of the squad now."),
    L("Für {name} ({age}) musste niemand eine Ablöse zahlen: Das Talent kommt aus dem eigenen Haus.", "Nobody had to pay a fee for {name} ({age}): the talent comes from their own house."),
  ],
};
const POST = {
  coach: [
    L("Von der Akademie in den Kader: willkommen bei den Grossen, {name}! Und danke an {coach} für die Arbeit mit dem Nachwuchs.", "From the academy into the squad: welcome to the big stage, {name}! And thanks to {coach} for the work with our youngsters."),
    L("Erster Profivertrag für {name}. {coach} grinst heute schon den ganzen Tag.", "First pro contract for {name}. {coach} has been grinning all day."),
    L("{name} ist {age}, kommt aus unserer Akademie und spielt ab jetzt für uns. {coach}, wer ist als Nächstes dran?", "{name} is {age}, comes from our academy and plays for us from now on. {coach}, who's next?"),
    L("Selbst gemacht schmeckt am besten. {name} unterschreibt, und {coach} hat den Stift mitgebracht.", "Homemade tastes best. {name} signs, and {coach} brought the pen."),
  ],
  alone: [
    L("Von der Akademie in den Kader: willkommen bei den Grossen, {name}!", "From the academy into the squad: welcome to the big stage, {name}!"),
    L("Erster Profivertrag für {name}. Bei uns gelernt, bei uns geblieben.", "First pro contract for {name}. Learned here, stayed here."),
    L("{name} ist {age}, kommt aus unserer Akademie und spielt ab jetzt für uns.", "{name} is {age}, comes from our academy and plays for us from now on."),
  ],
};

/** the texts for the n-th graduate of a club: the next one each time, so none comes twice in a row @param {number} n @param {boolean} coach */
function wordsFor(n, coach) {
  const k = coach ? "coach" : "alone";
  const at = (/** @type {any[]} */ list) => list[Math.abs(Math.floor(n)) % list.length];
  return { headline: at(HEADLINE), body: at(BODY[k]), post: at(POST[k]) };
}

module.exports = { HEADLINE, BODY, POST, wordsFor };
