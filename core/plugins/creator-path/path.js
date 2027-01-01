"use strict";

/**
 * A career as a creator (pure): the steps from a small channel to a name everybody knows, what clubs pay for one, what a
 * week has to bring, a co-stream of the RLCS and the award at the end of a season.
 */
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const num = (/** @type {any} */ x) => Number(x) || 0;

/** at: YouTube, Twitch and BoosTok together. gives: what opens with it */
const STEPS = [
  { id: "small", at: 0, name: L("Kleiner Kanal", "Small channel"), gives: L("Lade hoch, geh live, poste Clips. Mehr braucht es am Anfang nicht.", "Upload, go live, post clips. It takes no more at the start.") },
  { id: "voice", at: 2000, name: L("Eine eigene Stimme", "A voice of your own"), gives: L("Kleine Clubs bieten dir einen Content-Vertrag an.", "Small clubs offer you a content contract.") },
  { id: "costream", at: 15000, name: L("Co-Streamer", "Co-streamer"), gives: L("Du darfst die RLCS auf deinem Kanal mitstreamen.", "You may co-stream the RLCS on your channel.") },
  { id: "known", at: 75000, name: L("Bekannter Name", "Known name"), gives: L("Grosse Clubs melden sich. Zu Majors wirst du eingeladen.", "Big clubs get in touch. You are invited to Majors.") },
  { id: "star", at: 400000, name: L("Star der Szene", "Star of the scene"), gives: L("Nominiert als Creator des Jahres.", "Up for creator of the year.") },
  { id: "legend", at: 1500000, name: L("Legende", "Legend"), gives: L("Es gibt niemanden mehr, der dich nicht kennt.", "There is nobody left who does not know you.") },
];
const stepOf = (/** @type {number} */ total) => STEPS.reduce((at, s, i) => (total >= s.at ? i : at), 0);

/** what a week on a contract has to bring: streams and videos or clips together */
const DUTY = { streams: 2, posts: 2 };
const TERM = 84; // days
/** weekly pay in dollars of the real economy @param {number} total @param {number} club the club's followers @param {number} dice */
const payOf = (total, club, dice) => Math.max(60, Math.round((Math.pow(Math.max(500, total), 0.58) * 1.9 * (0.75 + Math.min(0.6, Math.log10(1 + club / 20000) * 0.35)) * (0.85 + 0.3 * dice)) / 10) * 10);
/** does this club look at a creator of that size: a big one not at a small channel */
const wants = (/** @type {number} */ total, /** @type {number} */ club) => total >= 2000 && club <= total * 22;

/**
 * Co-streaming an event: the viewers, the followers, the money. big: the World Championship or a Major, own: has a content contract
 * @param {{ twitch: number, total: number, big: boolean, dice: number }} o
 */
function costream(o) {
  const viewers = Math.max(15, Math.round((40 + o.twitch * 0.03 + o.total * 0.006) * (o.big ? 2.6 : 1.5) * (0.7 + 0.6 * o.dice)));
  return { viewers, follows: Math.max(3, Math.min(6000, Math.round(viewers * 0.11))), money: Math.round(viewers * 0.09) };
}

/** the year's best creators: growth counts more than size, or the biggest wins every time @param {{ name: string, now: number, then: number, me?: boolean }[]} list */
const award = (list) =>
  list
    .map((x) => ({ ...x, points: Math.round(100 * (0.55 * Math.log10(1 + x.now) + 2.4 * Math.log10(Math.max(1, x.now / Math.max(500, x.then)))) * 10) / 1000 }))
    .sort((a, b) => b.points - a.points)
    .slice(0, 5);

module.exports = { STEPS, DUTY, TERM, stepOf, payOf, wants, costream, award, num, L };
