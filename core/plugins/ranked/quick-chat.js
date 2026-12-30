"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

const TOKEN = /^[a-f0-9]{32}$/;
/** the official events of the game (its RLCS, the EWC and their qualifiers) */
const PRO_KINDS = ["open", "major", "lcq", "worlds", "ewc", "qualifier"];

/** an RLCS or EWC match, its qualifiers too: whether anybody chats there is a switch (@param {any} state @param {any} fx) */
function proEvent(state, fx) {
  if (!fx) return false;
  // the RLCS 1v1 and 2v2, and the World Cup: matches of their own without an event
  if (fx.duelId != null || fx.wcId != null) return true;
  const cup = fx.rlcRoadCup;
  if (cup && (cup.official || cup.ewc || cup.tier === "A" || cup.tier === "S")) return true;
  if (fx.rlcEvent && (fx.rlcEvent.owner === "ewc" || fx.rlcEvent.official)) return true;
  const ev = Array.isArray(state && state.events) ? state.events.find((/** @type {any} */ e) => e && e.id === fx.eventId) : null;
  return !!ev && PRO_KINDS.includes(ev.kind);
}

/**
 * The token of a match's Quick Chat (32 hex digits, the same for every game of a series), or null: no box in it.
 * Ranked, 6Mans and the Road to Pro cups carry their own. Every other match has none, and was silent for it (issue 81,
 * then the Open's qualifier while the midweek cup beside it had the box): theirs comes from the match itself, so Rocket
 * League and the bots' relay get the same one.
 * pro: the switch "Also in RLCS and EWC tournaments" (bot-tuning, chatPro): off, those matches are silent for
 * everybody, the player's own box too. (@param {any} state @param {any} fx @param {boolean} [pro])
 */
function matchToken(state, fx, pro) {
  if (!fx || fx.spectating || (pro === false && proEvent(state, fx))) return null;
  const own = (fx.rlcRanked && fx.rlcRanked.timeline) || (fx.rlcSixMans && fx.rlcSixMans.timeline) || (fx.rlcRoadCup && fx.rlcRoadCup.timeline);
  if (own) return TOKEN.test(own) ? own : null;
  if (fx.rlcRanked && fx.rlcRanked.scrim == null) return null; // (a scrim is a series like the others)
  const key = [state && state.season, state && state.userPlayerId, fx.id, fx.date, fx.homeId, fx.awayId];
  return crypto.createHash("sha256").update("boosthub-qc:" + JSON.stringify(key)).digest("hex").slice(0, 32);
}

/** the files of matches that are long over: ranked reads and removes its own, nobody does the others' */
function sweep(dir = os.tmpdir(), olderMs = 24 * 60 * 60 * 1000) {
  fs.readdir(dir, (err, names) => {
    for (const name of err ? [] : names) {
      if (!/^boosthub-[a-f0-9]{32}\.qc(\.results)?$/.test(name)) continue;
      const file = path.join(dir, name);
      fs.stat(file, (e, st) => {
        if (!e && Date.now() - st.mtimeMs > olderMs) fs.rm(file, { force: true }, () => {});
      });
    }
  });
}

// Positive verdicts identify distinct plays, -1 is sarcasm. Muted attempts still count.
function assess(lines) {
  const praise = new Set();
  let toxic = 0, slip = 0, start = 0;
  for (const [at, id, verdict, blocked] of lines) {
    if (at - start > 10000) slip = 0;
    if (slip === 1 && id === 11 && !blocked) {
      slip = 2;
      if (verdict < 0) toxic++;
      continue;
    }
    if (slip === 2 && (id === 12 || id === 15) && !blocked) {
      toxic = 0;
    }
    slip = 0;
    if (verdict < 0 || blocked) {
      toxic++;
      if (toxic === 1 && id === 7 && !blocked) {
        start = at;
        slip = 1;
      }
    } else if (verdict > 0) praise.add(verdict);
  }
  return toxic >= 2 ? -1 : !toxic && praise.size >= 2 ? 1 : 0;
}

function read(token) {
  if (!TOKEN.test(token)) return 0;
  const file = path.join(os.tmpdir(), "boosthub-" + token + ".qc");
  const rows = new Map();
  for (const name of [file, file + ".results"]) {
    try {
      const lines = fs.readFileSync(name, "utf8").trim().split(/\r?\n/);
      fs.unlinkSync(name);
      for (const line of lines) {
        if (!/^\d+ \d+ -?\d+ [01]$/.test(line)) continue;
        const row = line.split(" ").map(Number);
        if (name === file) row[2] = 0;
        rows.set(row[0], row);
      }
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  return assess([...rows.values()].sort((a, b) => a[0] - b[0]));
}

module.exports = { read, assess, proEvent, matchToken, sweep };
