// @ts-check
"use strict";

/**
 * A song of the player's own as Rocket League's player anthem: the sound bank its sound system (Wwise) loads.
 *
 * Rocket League's anthems are one bank each: the sound, three pieces of it (the goal, an epic save, the MVP at the end)
 * and the events that start and stop them. This makes such a bank out of plain samples, with numbers of its own, so it
 * lies beside the game's anthems and never in place of one. The pieces hang under the same two buses as the game's:
 * the player's volume for anthems counts, and everything the game does with an anthem (ducking, fading) works alike.
 *
 * Nothing here goes into Rocket League's folder. Our plugin hands the finished bank to the running game
 * (bakkesmod/src/anthem_game.cpp), which has a function for just that.
 *
 *   build(pcm, { rate, channels, key }) -> { bank: Buffer, bankId, events: { goal, save, mvp, stop } }
 *
 * pcm: 16 bit little endian, the channels side by side. key: what the numbers are made of (the song's hash): the same
 * song is the same bank on every PC.
 */

const VERSION = 150; // of the bank format: what Rocket League's sound system reads (Init.bnk says it, bankVersion)
const PROJECT = 682; // Rocket League's Wwise project
const LANGUAGE = 0x17705d3e; // "SFX": no language
const BUS = { goal: 0x2af0ca16, save: 0x1e20edc1, mvp: 0x2af0ca16 };
const PCM = 0x00010001; // the codec: plain samples, a part of the sound system itself

/** an epic save is over quickly and the game plays on: only the start of the song, in seconds */
const SAVE_S = 5;
const SAVE_FADE_S = 0.8;

const zeros = (/** @type {number} */ n) => Buffer.alloc(n);

/** Wwise's number of a name (FNV-1, lower case) */
function idOf(/** @type {string} */ name) {
  let h = 2166136261;
  for (const c of Buffer.from(name.toLowerCase(), "utf8")) h = (Math.imul(h, 16777619) ^ c) >>> 0;
  return h >>> 0;
}

const u8 = (/** @type {number[]} */ ...n) => Buffer.from(n);
const u32 = (/** @type {number[]} */ ...n) => {
  const b = Buffer.alloc(4 * n.length);
  n.forEach((v, i) => b.writeUInt32LE(v >>> 0, i * 4));
  return b;
};
const f32 = (/** @type {number[]} */ ...n) => {
  const b = Buffer.alloc(4 * n.length);
  n.forEach((v, i) => b.writeFloatLE(v, i * 4));
  return b;
};
const f64 = (/** @type {number[]} */ ...n) => {
  const b = Buffer.alloc(8 * n.length);
  n.forEach((v, i) => b.writeDoubleLE(v, i * 8));
  return b;
};
const hex = (/** @type {string} */ s) => Buffer.from(s, "hex");
const all = (/** @type {Buffer[]} */ ...b) => Buffer.concat(b);

const chunk = (/** @type {string} */ tag, /** @type {Buffer} */ data) => all(Buffer.from(tag, "latin1"), u32(data.length), data);
const object = (/** @type {number} */ type, /** @type {number} */ id, /** @type {Buffer} */ body) => all(u8(type), u32(body.length + 4, id), body);

const T = { ACTION: 3, EVENT: 4, SEGMENT: 10, TRACK: 11, PLAYLIST: 13 };
const ENTRY = 43573010; // Wwise's own two marks of every piece of music: where it starts
const EXIT = 1539036744; // and where it ends

/** a track: the sound from its start for `ms`, faded out over the last `fadeMs` */
const track = (/** @type {{ id: number, parent: number, source: number, size: number, lengthMs: number, ms: number, fadeMs: number }} */ o) =>
  object(
    T.TRACK,
    o.id,
    all(
      // one sound: its codec, "lies in this bank", its number, its size
      u8(0), u32(1, PCM), u8(0), u32(o.source, o.size), u8(8),
      // where it lies in the piece: from the start, cut at the end
      u32(1, 0, o.source, 0), f64(0, 0, o.ms - o.lengthMs, o.lengthMs), u32(1),
      // the volume over time (kind 4: the fade at the end)
      o.fadeMs > 0 ? all(u32(1, 0, 4, 3), f32(0, 1), u32(9), f32((o.ms - o.fadeMs) / 1000, 1), u32(7), f32(o.ms / 1000, 0), u32(9)) : u32(0),
      hex("0000000000000000"), u32(o.parent), hex("000000000200000000000100000000000000000264000000")
    )
  );

/** a piece of music: one track, `ms` long */
const segment = (/** @type {{ id: number, parent: number, track: number, ms: number }} */ o) =>
  object(
    T.SEGMENT,
    o.id,
    all(hex("000000000000000000"), u32(o.parent), hex("00000000020000000000010000000400000000"), u32(1, o.track), hex("0000000000408f4000000000000000000000f04204040000000000"), f64(o.ms), u32(2, ENTRY), f64(0), u8(0), u32(EXIT), f64(o.ms), u8(0))
  );

/** what an event starts: one piece, once or over and over, under one of the game's two buses for anthems */
const playlist = (/** @type {{ id: number, bus: number, segment: number, items: number[], loop: boolean }} */ o) =>
  object(
    T.PLAYLIST,
    o.id,
    all(hex("0600000000"), u32(o.bus), hex("000000000000000308020000000000010000000400000000"), u32(1, o.segment), hex("000000000040bf4000000000000000000000f042040401000000000100000001000000ffffffff01000000ffffffff000000000400000000000000070000000000000001000000000400000000000000000000000000000000000000010000"), u32(2, 0, o.items[0], 1, 3), hex("01000000000050c3000001000100"), u32(o.segment, o.items[1], 0, 0xffffffff), hex(o.loop ? "0000" : "0100"), hex("0000000050c3000000000000"))
  );

/** "play this" and "stop this", for the car that scored only */
const play = (/** @type {number} */ id, /** @type {number} */ target, /** @type {number} */ bank) => object(T.ACTION, id, all(hex("0304"), u32(target), hex("00000004"), u32(bank, 0)));
const stop = (/** @type {number} */ id, /** @type {number} */ target) => object(T.ACTION, id, all(hex("0301"), u32(target), hex("000000040600")));
const event = (/** @type {number} */ id, /** @type {number[]} */ actions) => object(T.EVENT, id, all(u8(actions.length), u32(...actions)));

/** the samples as the sound system wants them: a WAV with its own way to say which channels there are */
function wav(/** @type {Buffer} */ pcm, /** @type {number} */ rate, /** @type {number} */ channels) {
  const fmt = Buffer.alloc(24);
  fmt.writeUInt16LE(0xfffe, 0);
  fmt.writeUInt16LE(channels, 2);
  fmt.writeUInt32LE(rate, 4);
  fmt.writeUInt32LE(rate * channels * 2, 8);
  fmt.writeUInt16LE(channels * 2, 12);
  fmt.writeUInt16LE(16, 14);
  fmt.writeUInt16LE(6, 16);
  fmt.writeUInt32LE(channels === 2 ? 0x3102 : 0x4101, 20); // how many, "a usual layout", left and right or the middle
  // (WAV bytes before the samples: 12 + 32 + 12 + 8 makes 64, so they start on a multiple of 16)
  const body = all(Buffer.from("WAVE", "latin1"), chunk("fmt ", fmt), chunk("junk", Buffer.alloc(4)), chunk("data", pcm));
  return chunk("RIFF", body);
}

/**
 * @param {Buffer} pcm 16 bit little endian, the channels side by side
 * @param {{ rate: number, channels: 1 | 2, key: string }} o
 */
function build(pcm, o) {
  const frame = o.channels * 2;
  if (![1, 2].includes(o.channels) || !(o.rate >= 8000 && o.rate <= 48000)) throw new Error("this sound cannot be an anthem");
  const samples = pcm.subarray(0, pcm.length - (pcm.length % frame));
  const lengthMs = (samples.length / frame / o.rate) * 1000;
  if (lengthMs < 500) throw new Error("too short");
  const names = names_(o.key);
  const id = (/** @type {string} */ part) => idOf(`${names.bank}_${part}`);
  const bankId = idOf(names.bank);
  const source = id("sound") & 0x3fffffff;
  const sound = wav(samples, o.rate, o.channels);

  const pieces = [
    { key: "goal", ms: lengthMs, fadeMs: 0, loop: false },
    { key: "save", ms: Math.min(lengthMs, SAVE_S * 1000), fadeMs: lengthMs > SAVE_S * 1000 ? SAVE_FADE_S * 1000 : 0, loop: false },
    { key: "mvp", ms: lengthMs, fadeMs: 0, loop: true },
  ];
  const objects = [];
  for (const p of pieces) {
    const n = { track: id(p.key + "_track"), segment: id(p.key + "_segment"), list: id(p.key + "_list") };
    objects.push(track({ id: n.track, parent: n.segment, source, size: sound.length, lengthMs, ms: p.ms, fadeMs: p.fadeMs }));
    objects.push(segment({ id: n.segment, parent: n.list, track: n.track, ms: p.ms }));
    objects.push(playlist({ id: n.list, bus: BUS[/** @type {"goal"} */ (p.key)], segment: n.segment, items: [id(p.key + "_root"), id(p.key + "_item")], loop: p.loop }));
  }
  for (const p of pieces) objects.push(play(id(p.key + "_play"), id(p.key + "_list"), bankId), event(idOf(names[/** @type {"goal"} */ (p.key)]), [id(p.key + "_play")]));
  for (const p of pieces) objects.push(stop(id(p.key + "_stop"), id(p.key + "_list")));
  objects.push(event(idOf(names.stop), pieces.map((p) => id(p.key + "_stop"))));

  const head = all(u32(VERSION, bankId, LANGUAGE, 16, PROJECT, 0), Buffer.from(require("crypto").createHash("md5").update(samples).digest()), zeros(4));
  const bank = all(chunk("BKHD", head), chunk("DIDX", u32(source, 0, sound.length)), chunk("DATA", sound), chunk("HIRC", all(u32(objects.length), ...objects)));
  return { bank, bankId, events: { goal: names.goal, save: names.save, mvp: names.mvp, stop: names.stop } };
}

/** the names of a song's bank and events: what our plugin puts into Rocket League's anthem (made of its key alone) */
function names_(/** @type {string} */ key) {
  const bank = "BoostHub_Anthem_" + String(key).replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
  return { bank, goal: `Play_${bank}_Goal`, save: `Play_${bank}_Save`, mvp: `Play_${bank}_MVP`, stop: `Stop_${bank}` };
}

/** which format of banks this Rocket League reads (its Init.bnk), 0 when that cannot be told */
function bankVersion(/** @type {Buffer} */ init) {
  return init && init.length > 12 && init.toString("latin1", 0, 4) === "BKHD" ? init.readUInt32LE(8) : 0;
}

module.exports = { VERSION, build, names: names_, idOf, bankVersion };
