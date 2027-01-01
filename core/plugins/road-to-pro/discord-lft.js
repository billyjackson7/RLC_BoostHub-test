"use strict";

/**
 * What people write in #lft and #scrims. The habits come from a real big server (six or seven posts a day, most of them a
 * line, now and then a whole plan, a few teams that look for a player); the words are our own. Every post names only the
 * rank its author has; what he looks for is written small, as a range.
 * Pure functions, shared with the window (ctx.roadLft).
 */

const R = typeof require === "function" ? require("./ranks") : ctx.roadRanks;

const PLACE = { eu: ["eu", "EU", "eu"], na: ["nae", "na east", "naw", "NA"], sam: ["sam", "SA", "brazil"], mena: ["me", "middle east", "MENA"], oce: ["oce", "OCE"], apac: ["asia", "APAC"], ssa: ["ssa", "south africa"] };
const WHEN = ["evenings", "most days after 6", "weekends", "late nights", "every day after school", "all weekend", "right now"];
const FEEL = ["no ego", "chill but want to win", "calm comms", "good vibes only", "no blaming", "someone who passes", "someone who rotates", "someone patient"];
const MIC = ["mic on", "mic if you want", "no mic is fine", "vc in discord", "pings are enough"];
const MODE = ["hoops", "rumble", "dropshot", "snow day"];

/** the facts of a post: who writes, and the words he uses for them */
function facts(m, rand) {
  const x = (list) => list[Math.floor(rand() * list.length)];
  const two = Number(m.mmr2) || Number(m.mmr) || 1000, three = Number(m.mmr3) || two;
  const small = (v, mode) => R.rankShort(Math.max(600, v), mode).toLowerCase();
  const span = (v, mode) => {
    const a = small(v - 130, mode), b = small(v + 130, mode);
    return a === b ? a : rand() < 0.5 ? `${a}-${b}` : `${a} to ${b}`;
  };
  /** the next rank above this rating; nobody is above SSL, but there are places */
  const next = (v, mode) => {
    for (let k = v; k < 1900; k += 10) if (R.rankShort(k, mode) !== R.rankShort(v, mode)) return R.rankShort(k, mode).toLowerCase();
    return "top 500";
  };
  return {
    x, two, three, r2: R.rankShort(two, 2), r3: R.rankShort(three, 3), p2: small(Number(m.peak2) || two, 2), up: next(two, 2), span2: span(two, 2), span3: span(three, 3),
    at: x(PLACE[m.region] || PLACE.eu), when: x(WHEN), days: x(WHEN.slice(0, -1)), feel: x(FEEL), mic: x(MIC), ten: (v) => Math.round(v / 10) * 10, n: 2 + Math.floor(rand() * 7),
  };
}

// [the mode it is for, the text]
const QUICK = [
  (f) => [2, `any ${f.r2} around for 2s? ${f.at}`], (f) => [2, `${f.r2} ${f.at}, looking for a 2s mate. ${f.mic}`], (f) => [2, `need one for 2s ${f.at} ${f.span2}`], (f) => [2, `2s anyone, im ${f.r2} ${f.at}`],
  (f) => [2, `${f.r2} here, going for ${f.up} tonight, who is in`], (f) => [2, `duo ${f.at}? ${f.r2}, ${f.mic}`], (f) => [3, `two of us need a third, ${f.r3} ${f.at}`], (f) => [3, `3s rn? ${f.r3} ${f.at}`],
  (f) => [3, `${f.at} ${f.r3}, lf2 for 3s, ${f.when}`], (f) => [3, `lf1 for 3s ${f.span3} ${f.at}, we are already in a lobby`], (f) => [2, `bored, ${f.r2} ${f.at}, 2s?`], (f) => [2, `lf duo ${f.span2}, ${f.at}, ${f.feel}`],
  (f) => [2, `someone ${f.at} for a few 2s, ${f.ten(f.two)} mmr`], (f) => [3, `3s team for tonight? im ${f.r3}, can play any spot`], (f) => [2, `who wants to duo, ${f.r2} but i play better with someone ok`],
  (f) => [2, `${f.at} ${f.r2}, one more for 2s and then bed`], (f) => [2, `my duo is away this week, ${f.r2} ${f.at}, ${f.mic}`], (f) => [3, `three ${f.r3}s, one is missing. ${f.at}`], (f) => [2, `promo game soon, need a calm mate, ${f.r2} ${f.at}`],
  (f) => [3, `3s ${f.at} ${f.span3}, ${f.feel}`], (f) => [2, `add me for 2s, ${f.r2}, ${f.when}`], (f) => [2, `hi, ${f.r2} ${f.at}, i defend and you score. 2s`], (f) => [3, `need a third who stays for more than one game, ${f.r3} ${f.at}`],
  (f) => [2, `placements 2s? ${f.p2} last season, ${f.at}`], (f) => [2, `lf someone for 2s ${f.when}, ${f.span2} ${f.at}`], (f) => [3, `we lost our third to homework. ${f.span3}, ${f.at}, now`], (f) => [2, `${f.ten(f.two)} ${f.at} 2s, ${f.feel}`],
];
const DETAIL = [
  (f) => [2, `LF a steady 2s duo, ${f.at}\n\n${f.r2} right now (${f.ten(f.two)} mmr)${f.p2 !== f.r2.toLowerCase() ? `, was ${f.p2} before` : ""}\non ${f.days}, ${f.mic}\n${f.feel} please, i want to get better and not only win`],
  (f) => [3, `LF2 for a trio that stays together\n\n${f.r3} ${f.at}, ${f.ten(f.three)} mmr\n${f.days}, ${f.mic}\n${f.feel}. first ranked, then cups when it works`],
  (f) => [2, `hey all, im ${f.r2} and i want to reach ${f.up} this season. looking for one person who is on ${f.days} and doesnt leave after one loss. ${f.at}, ${f.mic}. we watch a replay now and then, nothing crazy`],
  (f) => [2, `reset put me in ${f.r2}, trying to get back where i was. ${f.at}, ${f.days}, ${f.feel}. dm me, ill answer after dinner`],
  (f) => [3, `we are two friends, both ${f.r3}, and our third has exams until summer. ${f.at}, ${f.days}. you dont need to be crazy good, just show up`],
];
const EXTRA = [
  (f) => [3, `anyone for ${f.x(MODE)}? only need ${f.n} more wins for the reward ${f.at}`], (f) => [2, `pushing ${f.x(MODE)} rewards, who needs them too, ${f.at}`], (f) => [3, `${f.x(MODE)} trio for the season rewards, rank doesnt matter`],
];
const CUP = [
  (f) => [3, `need a sub for the cup tonight, ${f.span3}, ${f.at}. check-in in an hour`], (f) => [2, `mate for todays 2s cup? ${f.r2} ${f.at}, ${f.mic}`], (f) => [3, `+1 for the cup today!! ${f.span3} ${f.at}, we are warm already`],
  (f) => [2, `my duo cant make the cup today, ${f.r2} ${f.at}, dm quick`], (f) => [3, `third for tonights bracket? ${f.r3} or close, ${f.at}, ${f.mic}`],
];
const TEAM = [
  (f) => [3, `our team looks for a third · ${f.r3} and up, ${f.at}\nscrims three evenings a week, we play every open\ncoach is there, tryouts from today · dm`], (f) => [3, `LF1 ${f.at} ${f.span3} for a fixed roster · scrims ${f.days}, replay talk once a week · no contract games, just work`],
  (f) => [3, `small org, one spot open. ${f.at}, around ${f.ten(f.three)} mmr. we pay cup entries and bring a coach. send me your tracker and when you are free`],
];
const SCRIM = [
  (f) => `lf scrim ${f.at} bo5 around ${f.ten(f.three)} mmr, ${f.when}`, (f) => `scrim in 30? we are ${f.r3} avg ${f.at}`, (f) => `our scrim cancelled, anyone ${f.at} ${f.span3} free now`, (f) => `looking for weekly scrims, ${f.at}, ${f.r3}, ${f.days}, we show up on time`,
  (f) => `bo7 ${f.at}? ${f.r3} team, we can host`, (f) => `need a block for tomorrow evening ${f.at}, ${f.ten(f.three)} mmr avg`,
];

/**
 * One post of this member. cupDay: a cup is played today; team: he looks for a player for a team (a coach).
 * @returns {{ text: string, mode: number, cup?: boolean, team?: boolean }}
 */
function write(m, rand, { cupDay = false, team = false } = {}) {
  const f = facts(m, rand), k = rand();
  const kind = team ? TEAM : cupDay && k < 0.45 ? CUP : k < 0.62 ? QUICK : k < 0.86 ? DETAIL : k < 0.95 ? EXTRA : cupDay ? CUP : QUICK;
  const [mode, text] = f.x(kind)(f);
  return { text, mode, ...(kind === CUP ? { cup: true } : {}), ...(kind === TEAM ? { team: true } : {}) };
}
const scrim = (m, rand) => {
  const f = facts(m, rand);
  return f.x(SCRIM)(f);
};

/** what a post is for, also one written by you or before this version: 2, 3 or 0 (anything) */
function modeOf(post) {
  if (post.mode) return post.mode;
  const s = String(post.text || "").toLowerCase();
  const three = /\b(3s|3v3|trio|third|3rd|lf2|3-man)\b/.test(s), two = /\b(2s|2v2|duo)\b/.test(s);
  return three === two ? 0 : three ? 3 : 2;
}
const FILTERS = ["all", "near", "2", "3", "cup"];
/** does a post pass the filter? me: your rating, his: the author's, today: the career's day */
function passes(post, filter, { me, his, today }) {
  if (filter === "near") return his != null && Math.abs(his - me) <= 150;
  if (filter === "2" || filter === "3") return modeOf(post) === Number(filter);
  if (filter === "cup") return post.date === today && (post.cup || /\b(cup|bracket|tourney|tournament|check-in)\b/i.test(post.text || ""));
  return true;
}
/** the message "Quick DM" sends */
function quick(post, me) {
  const mode = modeOf(post) || 2, rank = R.rankShort(Number(me["mmr" + mode]) || Number(me.mmr) || 0, mode), at = String(me.region || "eu").toLowerCase();
  if (post.team) return { action: "q3s", text: `hey, saw your post in lft. im ${rank} ${at}, is the spot still open?` };
  if (post.cup) return { action: mode === 2 ? "cup2s" : "q3s", text: `yo, i can play the cup today. ${rank} ${at}, still need one?` };
  return { action: mode === 3 ? "q3s" : "q2s", text: `yo saw your lft, im ${rank} ${at}. down for some ${mode}s?` };
}

module.exports = { write, scrim, modeOf, passes, quick, FILTERS };
if (typeof ctx === "object" && ctx) ctx.roadLft = module.exports;
