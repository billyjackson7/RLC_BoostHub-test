"use strict";

/**
 * The clan tag of every team: 2 to 4 letters or digits, as Rocket League allows.
 *
 * It is worked out from the team (name, abbreviation, region) and never saved, so a career that already runs, a new
 * team and both PCs of a career together all come to the same tags.
 *
 *   1. the real short form of a known organisation
 *   2. the abbreviation the team has, when somebody chose it (the game, World plus, RLCS History, the editor)
 *   3. one made from the name, when the game only filled its abbreviation up ("WXX" for Wildcard, "TMX" for Twisted Minds)
 * No two teams of a region share a tag where that can be avoided: the ones of 1 and 2 choose first.
 */

const LIMIT = 4;
const FITS = /^[A-Z0-9]{2,4}$/;
/** words that say what a club is, not who */
const FILLER = new Set(["esports", "esport", "gaming", "team", "club", "the", "clan", "fc", "gg", "rl", "of", "and", "de"]);

/** known organisations whose abbreviation in the game is only cut from the name */
const KNOWN = new Map(
  Object.entries({
    "Eintracht Spandau": "EINS",
    "FaZe Clan": "FAZE",
    "Gen.G Mobil1 Racing": "GENG",
    "Gen.G": "GENG",
    "Geekay Esports": "GK",
    "Gentle Mates": "M8",
    "Ground Zero Gaming": "GZG",
    "Karmine Corp": "KC",
    "MIBR": "MIBR",
    "Ninjas in Pyjamas": "NIP",
    "Shopify Rebellion": "SR",
    "SK Gaming": "SK",
    "Spacestation Gaming": "SSG",
    "Team Falcons": "FLCN",
    "Team Heretics": "TH",
    "Team Secret": "TS",
    "Team Vitality": "VIT",
    "Twisted Minds": "TM",
    "Wildcard": "WC",
  }).map(([name, tag]) => [name.toLowerCase(), tag]),
);

/** never a tag by accident: the whole tag, or anywhere in it */
const BAD = new Set("SS SA HH AH NS KZ HJ WP ISIS JEW JAP GAY HOMO DYKE COON KIKE GOOK SPIC PAKI TARD KYS RAPE PEDO ASS ARSE ANAL ANUS TIT TITS COCK DICK CUNT TWAT SLUT HOE WANK CLIT PORN MILF SHIT CRAP PISS POO CUL PD PUTA PUTE CU KUR HUI FDP PQP HURE FOTZ".split(" "));
const BAD_IN = /NIG|NGR|FAG|KKK|FUK|FUC|FCK|CUM|SEX|NAZ|1488/;
const decent = (tag) => !BAD.has(tag) && !BAD_IN.test(tag);

const SPELL = { "þ": "th", "ð": "d", "ø": "o", "æ": "ae", "œ": "oe", "ß": "ss", "ł": "l", "đ": "d", "ı": "i" };
const wordsOf = (name) =>
  String(name || "")
    .toLowerCase()
    .replace(/[þðøæœßłđı]/g, (ch) => SPELL[ch])
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** the abbreviation as a tag, or "" when it is none (too long, other characters) */
const given = (team) => {
  const tag = String(team.abbrev || "").trim().toUpperCase();
  return FITS.test(tag) ? tag : "";
};
/** the game's own way to an abbreviation: the first letter and every other capital, digit or sign */
function capitals(name) {
  let out = "";
  for (const ch of String(name || "").replace(/ /g, "")) if (!out || ch === ch.toUpperCase()) out += ch.toUpperCase();
  return out.slice(0, 3);
}
/** did the game fill the abbreviation up with X, because the name gave less than three letters? */
function filledUp(team) {
  const own = capitals(team.name);
  return own.length < 3 && given(team) === own.padEnd(3, "X");
}
/** the real short form, unless the abbreviation was changed to something else than the game's cut of the name */
function known(team) {
  const tag = KNOWN.get(String(team.name || "").trim().toLowerCase());
  if (!tag) return "";
  const has = given(team);
  const letters = wordsOf(team.name).filter((w) => !FILLER.has(w)).join("").toUpperCase();
  return !has || filledUp(team) || has === capitals(team.name) || (has.length === 3 && letters.startsWith(has)) ? tag : "";
}

/** tags from a name, the best first */
function fromName(name) {
  const all = wordsOf(name);
  const core = all.filter((w) => !FILLER.has(w));
  const words = core.join("").length > 1 ? core : all;
  const one = words.join("");
  if (!one) return [];
  const bones = one[0] + one.slice(1).replace(/[aeiou]/g, "");
  return [
    words.length > 1 ? words.map((w) => w[0]).join("") : "",
    one.length <= LIMIT ? one : "",
    one.slice(0, 3),
    one.slice(0, 4),
    bones.slice(0, 3),
    bones.slice(0, 4),
    one[0] + one.slice(-2),
    "rl" + one,
  ]
    .map((x) => x.slice(0, LIMIT).toUpperCase())
    .filter((x, i, list) => FITS.test(x) && decent(x) && list.indexOf(x) === i);
}

/** a tag nobody of the region has; with 98 namesakes the tag is simply shared */
function free(team, taken) {
  const list = fromName(team.name);
  const hit = list.find((x) => !taken.has(x));
  if (hit) return hit;
  const base = list[0] || "RL";
  for (let i = 2; i < 100; i++) {
    const tag = base.slice(0, LIMIT - String(i).length) + i;
    if (decent(tag) && !taken.has(tag)) return tag;
  }
  return base;
}

/**
 * @param {any[]} teams the teams that have a clan
 * @param {(team: any) => string | null | undefined} [chosen] the tag the user gave a team: it stays, whoever else has it
 * @param {string[]} [reserved] tags that are not for teams (the clans of friends)
 * @returns {Map<number, string>} team id -> tag
 */
function teamTags(teams, chosen = () => null, reserved = []) {
  const out = new Map();
  const regions = new Map();
  const takenIn = (team) => {
    const key = String(team.region || "").toLowerCase();
    if (!regions.has(key)) regions.set(key, new Set());
    return regions.get(key);
  };
  const order = [...teams].sort((a, b) => a.id - b.id);
  const give = (list, pick) => {
    const rest = [];
    for (const team of list) {
      const taken = takenIn(team);
      const tag = pick(team, taken);
      if (!tag) rest.push(team);
      else {
        out.set(team.id, tag);
        taken.add(tag);
      }
    }
    return rest;
  };
  let rest = order.filter((team) => !chosen(team));
  rest = give(rest, (team, taken) => (taken.has(known(team)) ? "" : known(team)));
  rest = give(rest, (team, taken) => {
    const tag = given(team);
    return tag && decent(tag) && !filledUp(team) && !taken.has(tag) ? tag : "";
  });
  give(order, (team) => (out.has(team.id) ? "" : chosen(team)));
  for (const team of rest) for (const tag of reserved) takenIn(team).add(tag);
  give(rest, free);
  return out;
}

module.exports = { teamTags, fromName, given };
