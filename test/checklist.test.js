"use strict";

/**
 * docs/CHECKLIST.md says what every kind of match does. A plugin that starts a match and is not in its table, or a mark
 * it does not name, fails here; and what the table says about forfeits, length and quick chat is what the code does.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const PLUGINS = path.join(ROOT, "core", "plugins");
const FF = require("../core/plugins/career-settings/forfeits");
const CS = require("../core/plugins/career-settings/main");
const QC = require("../core/plugins/ranked/quick-chat");

const text = fs.readFileSync(path.join(ROOT, "docs", "CHECKLIST.md"), "utf8");
const rows = text
  .slice(text.indexOf("## Every kind of match there is"))
  .split(/\r?\n/)
  .filter((l) => l.startsWith("|"))
  .slice(2)
  .map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
const ticks = (s) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

/** the plugins' main side, without comments */
function* sources() {
  for (const id of fs.readdirSync(PLUGINS)) {
    const dir = path.join(PLUGINS, id);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir)) if (/\.js$/.test(f) && f !== "ui.js") yield { id, file: `${id}/${f}`, code: fs.readFileSync(path.join(dir, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "") };
  }
}

test("checklist: every plugin that starts a match is in the table", () => {
  const known = new Set(rows.flatMap((r) => ticks(r[1])));
  // a fixture of its own, a match with friends, or one on a friend's PC
  const starts = /fixtures\.push\(|\b(?:s|c|cs|api)\.(?:startMatch|queueMatch)\(/;
  // the EWC and the tournaments put their matches into the game's calendar, the game starts them
  const calendar = new Set(["ewc"]);
  const seen = new Set();
  for (const s of sources()) if (starts.test(s.code) && !calendar.has(s.id)) seen.add(s.id);
  assert.ok(seen.size >= 9, [...seen].join());
  for (const id of seen) assert.ok(known.has(id), `${id} starts a match: give it a row in docs/CHECKLIST.md, and go through the systems there`);
});

test("checklist: every mark a match can have is in the table", () => {
  const known = new Set([...rows.flatMap((r) => ticks(r[2])), "rlcSide", "rlcMutators"]); // (these two only add to a match)
  const marks = new Set();
  for (const s of sources()) for (const m of s.code.matchAll(/\b(rlc[A-Z]\w+): \{ (?:id|cid|offer|eventId|matchId|clubId|rank)\b/g)) marks.add(m[1]);
  for (const m of ["rlcRanked", "rlcShow", "rlcFestival", "rlcOpsScrim"]) assert.ok(marks.has(m), m);
  for (const m of marks) assert.ok(known.has(m), `${m} is a new kind of match: give it a row in docs/CHECKLIST.md`);
});

test("checklist: forfeits, length and quick chat are as the table says", () => {
  const ghosts = { 900001: { id: 900001, name: "Made up", rating: 70 } };
  const state = (fx) => ({ season: 1, userTeamId: 10, userPlayerId: 1, currentDate: "2026-02-03", events: [], teams: [{ id: 10, playerIds: [1] }, { id: 20, playerIds: [] }], players: [{ id: 1, name: "ikwy", rating: 80, teamId: 10 }], fixtures: [fx] });
  const row = (name) => rows.find((r) => r[0] === name) || assert.fail(name);
  const kinds = {
    "Kick Off": {},
    "Scrim from ranked": { rlcRanked: { scrim: 1 } },
    "Ranked tournament": { rlcTourney: { gameMode: "Soccar" }, rlcSide: {} },
    Showmatch: { rlcShow: {} },
    "Creator's video": { rlcChallenge: {}, rlcSide: {} },
    "Creator festival": { rlcFestival: {}, rlcSide: {} },
    "Scrim against a club": { rlcOpsScrim: {} },
    "6Mans": { rlcSixMans: {} },
    "Cup in Road to Pro": { rlcRoadCup: {} },
    "Try-out": { rlcTrial: {} },
  };
  for (const [name, mark] of Object.entries(kinds)) {
    const fx = { id: 5, kickoff: true, teamSize: 1, homeId: 10, awayId: 20, lineups: { 10: [1], 20: [900001] }, games: [], ...mark };
    const [, , , forfeit, length, chat] = row(name);
    const r = FF.profileFor(state(fx), fx, { playerById: (_s, id) => ghosts[id] || null });
    assert.equal(r.cmd.teams.orange && r.cmd.you ? "both" : r.cmd.you ? "user" : "?", forfeit.split(/[ ,]/)[0], `${name}: forfeit`);
    if (length !== "its own") assert.equal(CS.kindOf(fx), length, `${name}: length`);
    assert.equal(!!QC.matchToken(state(fx), fx), chat === "yes", `${name}: quick chat`);
  }
  // where goals come fast, only the user may give up
  for (const mark of [{ rlcTourney: { gameMode: "Heatseeker" } }, { rlcFestival: { heatseeker: true } }]) assert.ok(FF.staysToTheEnd(mark));
  // a ranked match sends its own
  assert.equal(FF.profileFor(state({ id: 5 }), { id: 5, homeId: 10, awayId: 20, rlcRanked: { mode: 1 } }, {}), null);
});

test("checklist: a start with friends has no fixture, so each one says itself whether the opponents may give up", () => {
  for (const s of sources()) {
    if (!/\b(?:s|c|cs|api)\.startMatch\(/.test(s.code) || s.id === "together" || /private\.js$/.test(s.file)) continue; // (training on the pitch, a private match for fun: nobody gives up)
    assert.ok(/forfeits:coop|forfeitTogether|deps\.forfeit/.test(s.code), `${s.file} starts a match with friends without the forfeit`);
  }
});
