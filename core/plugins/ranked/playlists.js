"use strict";

/**
 * The extra modes of Rocket League as ranked playlists: what each one is (data only; the maths is in extra.js).
 *
 *  - Only the team size Rocket League has for the mode. `base`: the usual playlist of that size, from whose ladder the
 *    mode's own is made.
 *  - limits: where the divisions I to IV of every rank begin, Bronze I to Supersonic Legend (the numbers of the ranks:
 *    ranks.js), as limits.js has it for 1v1, 2v2 and 3v3. As collected by omnistats.org, 1 December 2026
 *    (mmrmate.com, October 2026, differs by at most 32 points). bounds: only where the ranks begin, made from it.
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
 *   map: string|null, bots: "career"|"own"|null, bot?: string, plays: number, limits: number[][], bounds: number[] }} Playlist
 */
/** @type {Playlist[]} */
const LISTS = /** @type {any[]} */ ([
  {
    id: "rumble",
    name: L("Rumble", "Rumble"),
    line: L("Ständig neue Power-ups", "New power-ups all the time"),
    size: 3,
    game: "Rumble",
    map: null,
    bots: "career",
    plays: 0.4,
    limits: [
      [0, 108, 129, 142], [147, 161, 179, 197], [207, 221, 238, 257],
      [275, 279, 298, 317], [335, 339, 358, 377], [395, 399, 418, 437],
      [455, 459, 478, 497], [515, 519, 538, 557], [575, 579, 598, 618],
      [635, 639, 658, 678], [695, 699, 718, 737], [755, 759, 778, 797],
      [815, 819, 838, 857], [875, 879, 898, 917], [935, 939, 958, 977],
      [995, 999, 1018, 1037], [1055, 1059, 1078, 1097], [1115, 1124, 1148, 1172],
      [1195, 1204, 1228, 1252], [1274, 1287, 1308, 1332], [1346, 1371, 1399, 1427],
      [1446],
    ],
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
    limits: [
      [0, 119, 138, 157], [175, 179, 198, 217], [235, 239, 258, 277],
      [295, 299, 318, 337], [355, 359, 378, 397], [401, 415, 428, 442],
      [455, 459, 478, 497], [515, 519, 538, 557], [575, 579, 598, 617],
      [621, 635, 648, 662], [675, 679, 698, 717], [735, 739, 758, 777],
      [795, 799, 818, 837], [855, 859, 878, 897], [901, 915, 928, 942],
      [955, 959, 978, 997], [1012, 1019, 1038, 1057], [1068, 1079, 1098, 1117],
      [1133, 1139, 1160, 1177], [1185, 1199, 1218, 1237], [1246, 1260, 1278, 1296],
      [1303],
    ],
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
    limits: [
      [0, 132, 168, 189], [204, 220, 238, 257], [276, 279, 298, 317],
      [322, 335, 348, 365], [375, 379, 398, 418], [424, 435, 448, 462],
      [475, 479, 498, 518], [521, 535, 548, 562], [575, 579, 598, 617],
      [621, 635, 648, 662], [675, 679, 698, 717], [721, 735, 748, 762],
      [775, 779, 798, 817], [821, 835, 848, 862], [875, 879, 898, 917],
      [921, 935, 948, 962], [975, 979, 998, 1017], [1035, 1039, 1058, 1077],
      [1095, 1099, 1118, 1137], [1147, 1160, 1178, 1197], [1204, 1219, 1238, 1258],
      [1267],
    ],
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
    limits: [
      [0, 120, 138, 159], [175, 180, 198, 219], [235, 239, 258, 277],
      [295, 299, 318, 337], [341, 355, 368, 382], [395, 399, 418, 437],
      [442, 455, 468, 482], [495, 499, 518, 537], [542, 555, 568, 582],
      [595, 599, 618, 637], [642, 655, 668, 682], [695, 699, 718, 737],
      [742, 755, 768, 782], [795, 799, 818, 837], [841, 855, 868, 882],
      [895, 899, 918, 937], [942, 955, 968, 982], [995, 999, 1018, 1037],
      [1055, 1059, 1078, 1097], [1106, 1120, 1138, 1157], [1168, 1180, 1198, 1217],
      [1227],
    ],
  },
]).map((p) => ({ ...p, bounds: p.limits.map((/** @type {number[]} */ r) => r[0]) }));

const BY = new Map(LISTS.map((p) => [p.id, p]));
/** @param {any} id @returns {Playlist|null} */
const get = (id) => BY.get(id) || null;
/** the playlists that can be played */
const open = () => LISTS.filter((p) => p.bots);

module.exports = { LISTS, get, open };
// in the game window the files of a plugin share its ctx (there is no require there), as in ranks.js
if (typeof ctx === "object" && ctx) ctx.rankedPlaylists = module.exports;
