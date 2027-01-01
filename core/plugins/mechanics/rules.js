// @ts-check
"use strict";

/**
 * Mechanics training: the lessons as the pages show them, the settings as Rocket League knows them, and what a file or a
 * message may say. No game, no files. The training itself (judge, coach, slow motion) is in our BakkesMod plugin:
 * bakkesmod/src/mech.cpp has the same lessons in the same order (test/mechanics.test.js compares them).
 */
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

const MOVES = [
  { id: "half", title: L("Half Flip", "Half flip"), text: L("Rückwärts fahren, in der Luft umdrehen, mit Tempo weiter.", "Drive backwards, turn round in the air, go on with speed.") },
  { id: "speed", title: L("Speed Flip", "Speed flip"), text: L("Der schnellste Weg zum Ball beim Kickoff.", "The fastest way to the ball at kickoff.") },
  { id: "aerial", plugin: 2, title: L("Fast Aerial", "Fast aerial"), text: L("Zwei Sprünge und Boost: vor allen anderen am Ball in der Luft.", "Two jumps and boost: at the ball in the air before anybody else.") },
  { id: "wall", plugin: 2, title: L("Wand-Aerial", "Wall aerial"), text: L("Von der Seitenwand abspringen, drehen und an den Ball fliegen.", "Jump off the side wall, roll and fly to the ball.") },
  { id: "reset", plugin: 2, title: L("Flip Reset", "Flip reset"), text: L("Setup an der Wand, alle vier Räder an den Ball, mit dem neuen Flip ins Tor.", "Setup on the wall, all four wheels on the ball, and the new flip puts it in.") },
];
const LESSONS = [
  { id: "half-1", move: "half", title: L("Abbrechen", "The cancel"), text: L("Backflip, und auf dem Rücken den Stick nach vorne", "Backflip, and on the roof the stick forward") },
  { id: "half-2", move: "half", title: L("Umdrehen", "Roll over"), text: L("Abbrechen und mit Air Roll auf die Räder", "Cancel, and air roll onto the wheels") },
  { id: "half-3", move: "half", clock: true, title: L("Weiterfahren", "Drive away"), text: L("Der ganze Half Flip, mit Tempo heraus", "The whole half flip, out of it with speed") },
  { id: "half-4", move: "half", clock: true, title: L("Zurück zum Ball", "Back to the ball"), text: L("Der Ball liegt hinter dir", "The ball is behind you") },
  { id: "speed-1", move: "speed", title: L("Schräg und zurück", "Diagonal and back"), text: L("Schräger Flip, sofort abbrechen", "A diagonal flip, cancelled at once") },
  { id: "speed-2", move: "speed", title: L("Der Speed Flip", "The speed flip"), text: L("Dazu Air Roll, gerade landen", "Air roll with it, land straight") },
  { id: "speed-3", move: "speed", clock: true, title: L("Kickoff schräg", "Diagonal kickoff"), text: L("Mit dem Speed Flip an den Ball", "To the ball with a speed flip") },
  { id: "speed-4", move: "speed", clock: true, title: L("Alle Kickoffs", "Every kickoff"), text: L("Jede Startposition, wie im Spiel", "Every start position, as in a match") },
  { id: "air-1", move: "aerial", title: L("Zwei Sprünge", "Two jumps"), text: L("Nase hoch, loslassen, noch einmal springen", "Nose up, let go, jump again") },
  { id: "air-2", move: "aerial", clock: true, title: L("Mit Boost hoch", "Up with boost"), text: L("Boost vom ersten Sprung an", "Boost from the first jump on") },
  { id: "air-3", move: "aerial", clock: true, title: L("Hoch zum Ball", "Up to the ball"), text: L("Der Ball wartet in der Luft", "The ball waits in the air") },
  { id: "air-4", move: "aerial", clock: true, title: L("Jede Höhe", "Every height"), text: L("Der Ball hängt jedes Mal woanders", "The ball hangs somewhere else every time") },
  { id: "wall-1", move: "wall", title: L("Von der Wand", "Off the wall"), text: L("Schräg die Wand hoch, abspringen, aufrecht drehen", "Up the wall at an angle, jump off, roll upright") },
  { id: "wall-2", move: "wall", title: L("Nase zum Ball", "Nose to the ball"), text: L("Nach dem Absprung mit Boost auf den Ball zielen", "After the jump, aim at the ball with boost") },
  { id: "wall-3", move: "wall", clock: true, title: L("Wand-Aerial", "Wall aerial"), text: L("Von der Seitenwand an den Ball", "From the side wall to the ball") },
  { id: "wall-4", move: "wall", clock: true, title: L("Beide Wände", "Both walls"), text: L("Links, rechts, hoch und weit", "Left, right, high and far") },
  { id: "reset-1", move: "reset", title: L("Das Setup", "The setup"), text: L("Den Ball die Wand hochschieben, kurz bremsen, abspringen", "Push the ball up the wall, brake for a moment, jump off") },
  { id: "reset-2", move: "reset", title: L("Unter den Ball", "Below the ball"), text: L("Umdrehen, mit Boost hinterher, alle vier Räder an den Ball", "Turn over, boost after it, all four wheels on the ball") },
  { id: "reset-3", move: "reset", clock: true, title: L("Flip ins Tor", "Flip it in"), text: L("Vier Räder am Ball, dann mit dem neuen Flip ins Tor", "Four wheels on the ball, then the new flip puts it in") },
  { id: "reset-4", move: "reset", clock: true, title: L("Der Flip Reset", "The flip reset"), text: L("Vom Setup an der Wand bis ins Tor", "From the setup on the wall into the goal") },
];
const IDS = LESSONS.map((l) => l.id);
/** which of our plugins in Rocket League can do a lesson (its status says "mechanics": 1 or 2) @param {string} lesson */
const needs = (lesson) => { const l = LESSONS.find((x) => x.id === lesson), m = l && MOVES.find((x) => x.id === l.move); return (m && m.plugin) || 1; };
/** the coach's stages: step by step, slow, faster, full speed; 4: done */
const STAGES = 4;

/** our settings (plugin.json) and how Rocket League counts them (mech.h, struct Settings) */
const MODES = ["coach", "steps", "slow", "moves", "full"];
const WAITS = ["now", "short", "long", "button"];
const SLOW = ["15", "25", "35", "50", "70"];
/** @param {(key: string) => any} get */
function toGame(get) {
  const at = (/** @type {string[]} */ list, /** @type {any} */ v, /** @type {number} */ none) => (list.indexOf(String(v)) < 0 ? none : list.indexOf(String(v)));
  return {
    mode: at(MODES, get("mode"), 0),
    slow: Math.max(10, Math.min(90, Math.round(Number(get("slow")) || 35))),
    side: get("side") === "left" ? -1 : 1,
    wait: at(WAITS, get("wait"), 1),
    ghost: get("ghost") !== false,
    inputs: get("inputs") !== false,
  };
}
/** the other way: what was changed in the menu inside Rocket League */
function fromGame(/** @type {any} */ s) {
  if (!s || typeof s !== "object") return null;
  const slow = Math.round(Number(s.slow) || 35);
  return {
    mode: MODES[Number(s.mode)] || "coach",
    slow: SLOW.reduce((a, b) => (Math.abs(Number(b) - slow) < Math.abs(Number(a) - slow) ? b : a)),
    side: Number(s.side) < 0 ? "left" : "right",
    wait: WAITS[Number(s.wait)] || "short",
    ghost: s.ghost !== false,
    inputs: s.inputs !== false,
  };
}

const KEYS = ["menu", "restart", "demo", "speed"];
/** @param {(key: string) => any} get */
function keys(get) {
  const name = (/** @type {any} */ v, /** @type {string} */ none) => (/^[A-Za-z0-9_]{1,40}$/.test(String(v || "")) ? String(v) : none);
  const out = { pad: /** @type {Record<string, string>} */ ({}), kb: /** @type {Record<string, string>} */ ({}) };
  const pads = ["XboxTypeS_DPad_Up", "XboxTypeS_DPad_Left", "XboxTypeS_DPad_Down", "XboxTypeS_DPad_Right"], kbs = ["Up", "Left", "Down", "Right"];
  KEYS.forEach((k, i) => {
    const big = k[0].toUpperCase() + k.slice(1);
    out.pad[k] = name(get(`key${big}Pad`), pads[i]);
    out.kb[k] = name(get(`key${big}Kb`), kbs[i]);
  });
  return out;
}

const count = (/** @type {any} */ v, most = 1e7) => Math.max(0, Math.min(most, Math.floor(Number(v) || 0)));
/** the progress as Rocket League sends it, checked */
function clean(/** @type {any} */ state) {
  const from = state && typeof state === "object" && state.progress && typeof state.progress === "object" ? state.progress : {};
  /** @type {Record<string, { stage: number, won: number, tries: number, clean: number, row: number, bestRow: number, best: number }>} */
  const progress = {};
  for (const id of IDS) {
    const p = from[id];
    if (!p || typeof p !== "object") continue;
    const tries = count(p.tries), best = Number(p.best) || 0;
    if (!tries) continue;
    progress[id] = { stage: count(p.stage, STAGES), won: count(p.won, 9), tries, clean: Math.min(tries, count(p.clean)), row: count(p.row), bestRow: count(p.bestRow), best: best > 0.3 && best < 20 ? Math.round(best * 1000) / 1000 : 0 };
  }
  return { v: 1, lesson: IDS.includes(state && state.lesson) ? state.lesson : IDS[0], progress };
}

/** the lesson to go on with in a move: the first that is not done @param {ReturnType<typeof clean>} state @param {string} move */
function next(state, move) {
  const mine = LESSONS.filter((l) => l.move === move);
  return mine.find((l) => ((state.progress[l.id] || {}).stage || 0) < STAGES) || mine[mine.length - 1];
}
/** the lesson to go on with over all moves, null when every one is done @param {ReturnType<typeof clean>} state */
function open(state) {
  const l = MOVES.map((m) => next(state, m.id)).find((x) => ((state.progress[x.id] || {}).stage || 0) < STAGES);
  return l ? l.id : null;
}
/** a move's numbers over its lessons */
function sum(/** @type {ReturnType<typeof clean>} */ state, /** @type {string} */ move) {
  const mine = LESSONS.filter((l) => l.move === move).map((l) => state.progress[l.id]).filter(Boolean);
  return {
    tries: mine.reduce((n, p) => n + p.tries, 0),
    clean: mine.reduce((n, p) => n + p.clean, 0),
    row: mine.reduce((n, p) => Math.max(n, p.bestRow), 0),
    done: mine.filter((p) => p.stage >= STAGES).length,
  };
}

module.exports = { MOVES, LESSONS, IDS, STAGES, needs, MODES, WAITS, SLOW, KEYS, toGame, fromGame, keys, clean, next, open, sum };
if (typeof ctx === "object" && ctx) ctx.mechanics = module.exports;
