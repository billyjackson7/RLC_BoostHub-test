"use strict";

/**
 * What the two casters say aloud (pure data). RLCS is cast in English, so they speak English in every language. Two people of
 * our own: Rex Halloran calls the play and loses it when it gets big, Miles Ashdown is dry and has seen it all before.
 *
 * SPOKEN: lines without a name, ready made in the pack (lines.bin), so there is a voice on every PC without a download.
 * NAMED: lines with a name in them, made on the player's own PC before the match (voice/render.js), when the voices are there.
 * HEAT: how far gone the voice is, 0 talking to 3 losing it (dsp.js).
 */
const CASTERS = {
  pbp: { name: "Rex Halloran", mix: { am_fenrir: 0.75, am_puck: 0.25 } },
  color: { name: "Miles Ashdown", mix: { bm_george: 0.6, bm_fable: 0.4 } },
};
const HEAT = {
  kickoff: 1, kickoffBig: 2, opener: 2, goal: 2, goAhead: 2, equalizer: 2, lateEqualizer: 3, comeback: 3, bigLead: 1, consolation: 0, lateWinner: 3, otWinner: 3,
  save: 1, epicSave: 3, demo: 1, overtime: 2, last30: 2, fullTime: 2, shutout: 1, comebackWin: 3, title: 3, score: 1, nickGoal: 1, inFlow: 1, tense: 1, momentum: 1, afterGoal: 0,
};
const SPOKEN = {
  kickoff: ["Boost is up, here we go!", "And we are live!", "Five minutes on the clock. Let's play."],
  kickoffBig: ["This is what they practised for. Kickoff!", "Listen to this crowd! Here we go!", "Everybody in here is standing. Kickoff!"],
  opener: ["And there is the first one! What a start!", "It's in! They break the ice!", "First goal of the game, and what a way to open it!", "Straight into the net! We have a lead!"],
  goal: ["Goal! Oh, that is beautiful!", "And it's in! No chance for the keeper!", "Into the top corner! Oh my word!", "They find the gap, and it's a goal!", "Another one! They can not stop them!", "What a hit! That is in!", "Off the backboard, and in! What a goal!", "Just rolled home! So calm!"],
  goAhead: ["And they are back in front!", "They take the lead again! What a game!", "One touch, and the lead is theirs!"],
  equalizer: ["And we are level! What an answer!", "All square! We have got a game!", "They tie it up! Would you believe it!", "Equaliser! Nobody is going home early tonight!"],
  lateEqualizer: ["No way! No way! They tie it at the death!", "Are you kidding me? Level, in the final minute!", "Out of nowhere! It is level! It is level!", "They refuse to die! Equaliser!"],
  comeback: ["They were dead and buried! And now it is level!", "What a comeback! I do not believe it!", "From two down! They have done it! It is level!"],
  bigLead: ["This is turning into a clinic.", "They are running away with it now!", "It is one way traffic out there."],
  consolation: ["Well, that is one back. Is it too late?", "They are on the board at least."],
  lateWinner: ["At the death! They have got it! They have got the lead!", "With nothing on the clock! What a goal!", "That could be it! That could be the game!"],
  otWinner: ["It's over! It is over! What a goal!", "Golden goal! They win it! They win it!", "That ends it! In overtime! Oh, what a finish!", "That's the game! That is the game! Unbelievable!"],
  save: ["Off the line!", "Not today!", "Cleared away, just in time.", "Good hands! That was heading in."],
  epicSave: ["What a save! What a save!", "How do you get to that? How?", "No! Gets a wheel to it! Unreal!", "Off the line! Are you serious?"],
  demo: ["Boom! Out of the play!", "Straight through! That is a hit!", "That is a demolition, and that opens the pitch!"],
  overtime: ["We are going to overtime! Next goal wins!", "Overtime! Nobody breathe!", "It does not get better than this. Golden goal!"],
  last30: ["Thirty seconds! Somebody has to do something!", "Thirty seconds on the clock!", "Half a minute left. Here we go!"],
  fullTime: ["And that is the game!", "The ball drops, and it's over!", "Zero seconds, ball on the floor, and it's done!"],
  shutout: ["Not a single goal against. What a performance.", "A clean sheet, and it was never close."],
  comebackWin: ["They were down, they were out, and they win it!", "What a turnaround! They have won it!"],
  title: ["They have done it! They are champions! Champions!", "Lift that trophy! What a moment! What a team!", "And there it is! The title is theirs!"],
  // Miles
  afterGoal: ["Watch the rotation there. Textbook.", "Nobody picked up the one in the middle. You can not do that here.", "That touch before the shot, that is the whole goal.", "You could see that coming two passes ago.", "I have watched that shot a thousand times in training. It never gets easier."],
  tense: ["My hands are shaking, and I am only sitting here.", "This is where you find out who can handle it.", "One mistake now, and it is all gone."],
  momentum: ["You can feel it turning. They smell something.", "They need to slow this down, right now.", "That is two in a row, and the heads are dropping."],
  afterEnd: ["I need a moment. What a series this is.", "You will see that one in every highlight reel.", "Credit to both of them. That was Rocket League at its best.", "They will watch this one back tonight, and it will hurt."],
  final: ["This is the one they all want. A grand final.", "You dream of this as a kid. Tonight it is real."],
  decider: ["Last game of the series. Winner takes it all.", "It all comes down to this one."],
  worlds: ["The World Championship. There is nothing bigger.", "The best in the world, and you can hear a pin drop."],
  major: ["Welcome to the Major. This is where names are made.", "A Major stage does strange things to people."],
  playoff: ["It is playoffs now. Lose, and you pack your bags."],
  rival: ["There is history between these two. A lot of it.", "They do not like each other. Watch the first challenge."],
  star: ["All eyes on the big name tonight."],
  tilted: ["Somebody out there is losing it.", "Look at that. That is pure frustration."],
  inFlow: ["That is what we call the zone. Everything turns to gold.", "Give them the ball. Just give them the ball."],
};
/** {p} a player, {t} a club. First the ones that are heard most: the list is made from the top as long as there is time */
const NAMED = {
  p: [["goal", "{p} scores! What a finish!"], ["goal", "It's {p}! Of course it's {p}!"], ["otWinner", "{p}! {p} wins it in overtime!"], ["epicSave", "What a save from {p}!"], ["equalizer", "{p} ties it up!"], ["goAhead", "{p} puts them in front!"], ["opener", "{p} opens it up!"], ["lateEqualizer", "{p}, at the death! It is level!"], ["save", "{p} says no."]],
  t: [["fullTime", "And {t} win it!"], ["title", "{t} are your champions!"], ["goAhead", "{t} take the lead!"], ["comeback", "{t} are back from the dead!"]],
};
/** the short call of the score after a goal */
const SCORE = 7;
const scoreText = (/** @type {number} */ a, /** @type {number} */ b) => (a === b ? `${a} all.` : b === 0 ? `${a}, nil.` : `${a}, ${b}.`);
/** the words of a line aloud: colons and shouting letters are for the eye */
const aloud = (/** @type {string} */ s) => String(s).replace(/\b[A-Z]{3,}\b/g, (w) => (/^(RLCS|EWC|MVP)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase()));
/** how far gone: the final and the last seconds take it up, an online match takes it down @param {string} kind @param {number} level stakes 0..5 */
const heat = (kind, level) => Math.max(0, Math.min(3, (HEAT[/** @type {keyof typeof HEAT} */ (kind)] ?? 0) + (level >= 4 ? 1 : 0)));

module.exports = { CASTERS, HEAT, SPOKEN, NAMED, SCORE, scoreText, aloud, heat };
