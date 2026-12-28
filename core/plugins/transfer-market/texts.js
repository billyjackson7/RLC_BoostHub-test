"use strict";

/** what the news say (market.js, orgs.js and books.js make no texts of their own) */
module.exports = {
  signs: { de: "{club} holt den vereinslosen {name}", en: "{club} sign free agent {name}" },
  signsBody: { de: "{name} ({age}) war ohne Club und spielt jetzt für {club}.", en: "{name}, {age}, was without a club and now plays for {club}." },
  bought: { de: "{org} steigt ein und kauft das Team von {club}", en: "{org} enter the scene and buy the team of {club}" },
  boughtBody: { de: "Neue Organisation, gleiche Spieler: {names} spielen ab sofort für {org}. {club} hört damit auf.", en: "New organisation, same players: {names} now play for {org}. {club} are gone." },
  closed: { de: "{club} hört auf, {org} kommt neu dazu", en: "{club} close down, {org} come in" },
  closedBody: { de: "{club} hat den Spielbetrieb eingestellt. Den Platz in der Region nimmt {org} ein, mit {names}.", en: "{club} have stopped playing. {org} take their place in the region, with {names}." },
  built: { de: "{club} investiert", en: "{club} invest" },
  builtBody: { de: "{club} steckt Geld in neue Trainingsräume und in die eigenen Leute.", en: "{club} put money into new training rooms and their own people." },
};
