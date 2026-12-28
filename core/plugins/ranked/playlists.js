"use strict";

/**
 * The extra modes of Rocket League as ranked playlists: what each one is (data only; the maths is in extra.js).
 *
 *  - Only the team size Rocket League has for the mode. `base`: the usual playlist of that size, from whose ladder the
 *    mode's own is made.
 *  - bounds: the lower MMR of every rank, Bronze I to Supersonic Legend (the numbers of the ranks: ranks.js). As
 *    collected by omnistats.org, 1 December 2026 (mmrmate.com, October 2026, differs by at most 32 points).
 *  - plays: about this share of the ranked world plays the mode at all (an estimate; in Rocket League it is a minority).
 *  - game: RLBot's name of the mode (rlbot/extra_match.py), map: its own arena, none: any normal one.
 *  - bots: who plays it. "career": the bots of the career with a hand for the mode (bot-tuning, relay/items.py), "own":
 *    a bot of ours that plays nothing else (rlbot/<file>), null: nobody yet, so the mode is not shown anywhere.
 *    Heatseeker: a 2v2 bot of ours exists, but its ranks do not play differently enough yet. Hoops and Dropshot wait for the
 *    word of the authors of Swishy and Droppy; Snow Day has no bot at all.
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

/**
 * @typedef {{ id: string, name: { de: string, en: string }, line: { de: string, en: string }, size: 2|3, game: string,
 *   map: string|null, bots: "career"|"own"|null, bot?: string, plays: number, bounds: number[] }} Playlist
 */
/** @type {Playlist[]} */
const LISTS = [
  {
    id: "rumble",
    name: L("Rumble", "Rumble"),
    line: L("Ständig neue Power-ups", "New power-ups all the time"),
    size: 3,
    game: "Rumble",
    map: null,
    bots: "career",
    plays: 0.4,
    bounds: [0, 147, 207, 275, 335, 395, 455, 515, 575, 635, 695, 755, 815, 875, 935, 995, 1055, 1115, 1195, 1274, 1346, 1446],
  },
  {
    id: "heatseeker",
    name: L("Heatseeker", "Heatseeker"),
    line: L("Der Ball sucht sich das Tor", "Every touch is a shot on goal"),
    size: 2,
    game: "Heatseeker",
    map: null,
    bots: null,
    plays: 0.35,
    bounds: [0, 175, 235, 295, 355, 401, 455, 515, 575, 621, 675, 735, 795, 855, 901, 955, 1012, 1068, 1133, 1185, 1246, 1303],
  },
  {
    id: "hoops",
    name: L("Hoops", "Hoops"),
    line: L("Basketball in einer kleinen Halle", "Basketball in a small hall"),
    size: 2,
    game: "Hoops",
    map: "HoopsStadium_P",
    bots: null,
    plays: 0.35,
    bounds: [0, 204, 276, 322, 375, 424, 475, 521, 575, 621, 675, 721, 775, 821, 875, 921, 975, 1035, 1095, 1147, 1204, 1267],
  },
  {
    id: "dropshot",
    name: L("Dropshot", "Dropshot"),
    line: L("Brich den Boden auf", "Break the floor open"),
    size: 3,
    game: "Dropshot",
    map: "ShatterShot_P",
    bots: null,
    plays: 0.25,
    bounds: [0, 175, 235, 295, 341, 395, 442, 495, 542, 595, 642, 695, 742, 795, 841, 895, 942, 995, 1055, 1106, 1168, 1227],
  },
];

const BY = new Map(LISTS.map((p) => [p.id, p]));
/** @param {any} id @returns {Playlist|null} */
const get = (id) => BY.get(id) || null;
/** the playlists that can be played */
const open = () => LISTS.filter((p) => p.bots);

module.exports = { LISTS, get, open };
// in the game window the files of a plugin share its ctx (there is no require there), as in ranks.js
if (typeof ctx === "object" && ctx) ctx.rankedPlaylists = module.exports;
