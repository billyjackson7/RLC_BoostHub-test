"use strict";

/**
 * In somebody else's stream (pure): what the streamer and their chat answer to what the user writes, and a stream together.
 * The answer goes by what was written (a question, praise, an insult, an offer), by who writes it (a stranger is read out
 * now and then, a star every time) and by how the two get on.
 */
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const MOST = 6; // messages a stream takes from one person before the mods look

/** what a message is about @param {string} text @returns {"duo"|"rude"|"question"|"praise"|"gg"|"hello"|"talk"} */
function about(text) {
  const s = String(text || "").toLowerCase();
  if (/(collab|zusammen|together|duo|2s\?|2v2\?|queue with|play with (me|you)|spielen wir|lust auf)/.test(s)) return "duo";
  if (/(schlecht|noob|trash|bad\b|müll|washed|lost\b|überschätzt|overrated|l streamer|ez\b)/.test(s)) return "rude";
  if (/(\?|^(wie|was|wann|warum|welche|how|what|when|why|which)\b)/.test(s)) return "question";
  if (/(krass|stark|gut|geil|beste|nice|love|best|insane|cracked|goat|wow|clean|what a)/.test(s)) return "praise";
  if (/^\s*(gg|wp|ggs|ez clap)\b/.test(s)) return "gg";
  if (/^\s*(hi|hey|hallo|hello|yo|moin|sup|servus)\b/.test(s)) return "hello";
  return "talk";
}

const HOST = {
  hello: [L("Oh, {me} ist da! Willkommen im Stream.", "Oh, {me} is here! Welcome to the stream."), L("Yo {me}, schön dass du reinschaust!", "Yo {me}, good to see you in here!")],
  question: [L("Gute Frage, {me}. Ehrlich? Ich denke nicht nach, ich mach einfach.", "Good question, {me}. Honestly? I don't think, I just do it."), L("{me} fragt was. Ganz kurz: üben, üben, und dann nochmal von vorn.", "{me} is asking. Very short: practise, practise, then start over."), L("Das erklär ich dir nach dem Game, {me}, sonst verlier ich das hier.", "I'll explain after the game, {me}, or I lose this one.")],
  praise: [L("Danke {me}! Von dir heisst das was.", "Thanks {me}! That means something coming from you."), L("Hört ihr das? {me} sagt es auch.", "You hear that? {me} says so too.")],
  gg: [L("GG {me}!", "GG {me}!"), L("ggs {me}, bis bald auf dem Feld.", "ggs {me}, see you on the pitch.")],
  rude: [L("Ok {me}, dann zeig es mir im 1v1.", "Ok {me}, show me in a 1v1 then."), L("{me} hat heute wohl schlecht geschlafen.", "{me} must have slept badly today.")],
  duo: [L("Mit {me} streamen? Klar, schreib mir, dann machen wir das.", "Stream with {me}? Sure, message me and we'll do it."), L("Oha, {me} will zusammen spielen. Chat, was meint ihr?", "Oh, {me} wants to play together. Chat, what do you think?")],
  talk: [L("{me} im Chat, ich seh dich.", "{me} in chat, I see you."), L("Haha {me}, genau.", "Haha {me}, exactly."), L("Grüsse an {me}, da weiss jemand Bescheid.", "Shout out to {me}, knows the game.")],
};
const CHAT = {
  known: [L("warte ist das {me}??", "wait is that {me}??"), L("{me} IM CHAT", "{me} IN CHAT"), L("{me} collab wann", "{me} collab when"), L("hi {me} ich liebe deine clips", "hi {me} i love your clips")],
  hello: [L("hi {me}", "hi {me}"), L("willkommen o/", "welcome o/")],
  question: [L("steht in !settings", "it's in !settings"), L("gute frage eigentlich", "good question actually")],
  praise: [L("fr", "fr"), L("heute wird gekocht", "cooking today")],
  gg: [L("gg", "gg"), L("GGs", "GGs")],
  rude: [L("wer hat dich gefragt", "who asked"), L("timeout pls", "timeout pls"), L("L take", "L take")],
  duo: [L("JA BITTE", "YES PLEASE"), L("make it happen", "make it happen")],
  talk: [L("true", "true"), L("+1", "+1"), L("lol", "lol")],
};
const pick = (/** @type {any[]} */ list, /** @type {number} */ r) => list[Math.min(list.length - 1, Math.floor(r * list.length))];

/**
 * @param {{ text: string, viewers: number, size: number, fans: number, relation: number, n: number, rand: () => number }} o
 *   size: the streamer's followers, fans: the user's, relation: -100..100, n: messages before this one in this stream
 * @returns {{ kind: string, host: any|null, chat: any[], warm: number }}
 */
function answer(o) {
  const kind = about(o.text);
  // how much of a name the user is here: against the people watching and against the streamer
  const name = Math.min(1, Math.log10(1 + Math.max(0, o.fans) / 800) / 3);
  const crowd = Math.max(0, 1 - Math.log10(Math.max(1, o.viewers) / 20) / 3.2);
  const seen = Math.min(0.97, (0.1 + 0.55 * name + 0.35 * crowd + Math.max(-0.2, Math.min(0.25, o.relation / 200))) * (o.n ? 0.8 : 1) * (kind === "question" || kind === "duo" ? 1.15 : 1));
  const host = o.rand() < seen ? pick(HOST[kind], o.rand()) : null;
  const chat = [];
  const loud = name > 0.45 && !o.n ? 2 : 0;
  for (let i = 0; i < loud; i++) chat.push(CHAT.known[(Math.floor(o.rand() * 4) + i) % 4]);
  const others = o.viewers < 15 ? 0 : 1 + Math.floor(o.rand() * 2);
  for (let i = 0; i < others; i++) chat.push(CHAT[kind][(i + Math.floor(o.rand() * 2)) % CHAT[kind].length]);
  return { kind, host, chat: chat.filter((x, i) => chat.indexOf(x) === i), warm: kind === "rude" ? -2 : host ? 0.8 : 0.2 };
}

/** does the streamer want to stream together @param {{ mine: number, size: number, relation: number }} o followers on Twitch @returns {number} chance */
function duoChance(o) {
  const ratio = Math.log10((o.mine + 50) / (o.size + 50));
  return Math.max(0.02, Math.min(0.95, 0.5 + 0.3 * ratio + o.relation / 130));
}
/** a stream together: what it does to the viewers one starts with */
const duoBoost = (/** @type {number} */ mine, /** @type {number} */ size) => 1 + Math.min(1.5, 0.25 + 0.35 * Math.max(0, Math.log10((size + 50) / (mine + 50))));

module.exports = { MOST, about, answer, duoChance, duoBoost, HOST, CHAT };
