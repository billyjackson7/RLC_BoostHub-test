"use strict";

/**
 * Team names of a ranked tournament (pure). Strangers thrown together get a name out of two words, as Rocket League makes them;
 * people who queue together picked one themselves, and that looks like it; club mates play under their club's tag.
 */
const A = ["Shadow", "Turbo", "Backboard", "Supersonic", "Salty", "Flip", "Neon", "Boost", "Wasteland", "Aerial", "Ceiling", "Overtime", "Midnight", "Rusty", "Cosmic", "Electric", "Frozen", "Golden", "Silent", "Savage", "Lucky", "Rapid", "Crimson", "Iron", "Atomic", "Dusty", "Wild", "Thunder", "Velvet", "Hollow", "Reckless", "Stubborn", "Crooked", "Polar", "Solar", "Kickoff"];
const B = ["Bandits", "Penguins", "Wizards", "Squirrels", "Octanes", "Outlaws", "Mavericks", "Legends", "Drifters", "Hunters", "Badgers", "Comets", "Raccoons", "Falcons", "Goblins", "Otters", "Knights", "Pirates", "Hornets", "Llamas", "Foxes", "Ravens", "Titans", "Cobras", "Geese", "Yetis", "Sharks", "Phantoms", "Rebels", "Jesters", "Wolves", "Vikings", "Mustangs", "Ducks"];
const STACK = [
  "67club", "peak or ff", "ff at 3:30", "no boost fc", "washed uncs", "we whiffed", "open netters", "2s mains", "demo merchants", "touch grass", "kbm diff", "zero mechs", "ballchasers inc", "boost over ball", "mental boom", "one more then sleep",
  "SAVE YOUR BOOST", "plz rotate", "double commit", "not my ball", "my bad bro", "who has mid", "corner boost fc", "gg go next", "still diamond", "hardstuck fc", "smurf police", "ping 120", "lag switch", "controller broke",
  "dads after 9pm", "3 kids 0 sleep", "work tomorrow", "no comms", "mic muted", "mom said 5 min", "homework first", "last game fr", "tilted towers", "ez clap fc", "clip that", "what a save!", "Close one!", "$#@%!", "Nice shot x3", "wow. wow. wow.",
  "air roll left", "air roll right", "deadzone 0.05", "stale fish", "musty gang", "breezi boys", "psycho ward", "ceiling fans", "pinch me", "flip reset pls", "0 flip resets", "ground game only", "kuxir cult", "zap dash", "speedflip fail",
  "team rocket league", "FC Whiff", "Real Sociedemos", "Bayern Boost", "Inter Mi-Lag", "Boosty McBoostface", "AFC Boostmouth", "Demolition FC", "Paris Saint Demo", "Ajax Amsterdemo",
  "nuggets", "team soup", "cereal killers", "big yikes", "goblin mode", "certified bums", "npc energy", "main characters", "side quest", "brain rot", "low taper fade", "aura farmers", "sigma fc", "skill issue", "cope harder", "L + ratio",
  "the lads", "die drei", "trois pains", "los whiffers", "tre amici", "pierogi gang", "kebab united", "fc käse", "baguette fc", "tapas y demos", "stroopwafels", "pasta la vista", "vodka redbull", "team fika", "oi oi oi",
  "retired pros", "future pros", "trust me im gc", "ex ssl", "was gc in s3", "unranked to ssl", "road to nothing", "coach us pls", "sponsor us", "lf org", "free agents", "budget Vitality", "NRG (not real gamers)", "fake RLCS", "major winners 2031",
];
const CLUB = ["{t} ranked", "{t} boys", "{t} 2s", "{t} mix", "{t} warmup", "{t} off day", "{t} academy lol"];

const pick = (/** @type {any[]} */ l, /** @type {() => number} */ rand) => l[Math.floor(rand() * l.length) % l.length];
/** one that is not taken @param {() => string} make @param {Set<string>} used */
function fresh(make, used) {
  let n = make();
  for (let i = 0; i < 40 && used.has(n.toLowerCase()); i++) n = make();
  used.add(n.toLowerCase());
  return n;
}
/** strangers @param {() => number} rand @param {Set<string>} [used] */
const auto = (rand, used = new Set()) => fresh(() => `${pick(A, rand)} ${pick(B, rand)}`, used);
/** friends */
const stack = (/** @type {() => number} */ rand, /** @type {Set<string>} */ used = new Set()) => fresh(() => pick(STACK, rand), used);
const club = (/** @type {string} */ tag, /** @type {() => number} */ rand, /** @type {Set<string>} */ used = new Set()) => fresh(() => pick(CLUB, rand).replace("{t}", tag), used);
/** how many teams queue together: more in twos, and most of them at the top @param {number} size @param {number} mmr */
const together = (size, mmr) => (mmr >= 1715 ? 0.65 : size === 2 ? 0.4 : 0.3);
/** a name somebody typed: 2 to 24 letters, or "" @param {any} s */
function typed(s) {
  const x = String(s || "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 24);
  return x.length >= 2 ? x : "";
}
module.exports = { auto, stack, club, together, typed, STACK };
