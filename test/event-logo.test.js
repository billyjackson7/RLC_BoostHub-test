"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { eventLogo, brandSvg, monogram, SLUGS } = require("../core/renderer/event-logo");

const DIR = path.join(__dirname, "..", "core", "assets", "tournaments");

test("event logos: the big competitions by their names in every form the game and the plugins use", () => {
  const slug = (ev) => eventLogo(ev).slug;
  for (const [ev, want] of [
    ["Open 3", "rlcs-open"], ["RLCS Open 2", "rlcs-open"], ["Boston Major", "rlcs-major"], ["RLCS X Winter Major", "rlcs-major"], ["World Championship", "rlcs-worlds"],
    ["Last Chance Qualifier", "rlcs-lcq"], ["LCQ", "rlcs-lcq"], ["RLCS Kick-Off London", "rlcs-kickoff"], ["Club Open", "club-open"], ["Club League", "club-league"], ["Club Finale", "club-finale"],
    ["EWC 2027", "ewc"], ["Esports World Cup", "ewc"], ["World Cup", "nations"], ["CRL Fall", "crl"], ["RLCS 1v1", "rlcs-1v1"], ["RLCS 2v2", "rlcs-2v2"], [{ kind: "major" }, "rlcs-major"], [{ kind: "worldcup" }, "nations"],
  ]) assert.equal(slug(ev), want, JSON.stringify(ev));
  // a cup that only sounds like one is not the RLCS
  for (const ev of ["Open Bracket Rumble 2v2", "Summer Cup", { name: "ikwy's Cup", kind: "open" }, "Champions Invitational"]) assert.equal(slug(ev), "", JSON.stringify(ev));
});

test("event logos: every mark is a file and equals its drawing, so a missing file changes nothing", () => {
  for (const s of SLUGS) {
    const file = path.join(DIR, s + ".svg");
    assert.ok(fs.existsSync(file), file);
    assert.equal(fs.readFileSync(file, "utf8").trim(), brandSvg(s), `${s}: run node scripts/event-logos.js`);
  }
});

test("event logos: any event gets an emblem, the same one every time and every season", () => {
  const a = eventLogo({ name: "Winter Cup 2027", tier: "region" });
  assert.equal(a.uri, eventLogo({ name: "Winter Cup 2028", tier: "region" }).uri, "the year does not change it");
  assert.equal(eventLogo({ name: { de: "Winterpokal", en: "Winter Cup 2027" }, tier: "region" }).uri, a.uri, "the language does not either");
  const names = ["Winter Cup", "Spring Clash", "Solo Showdown", "Duo Series", "Autumn Arena", "Mixed Duos", "Captains Draft", "Next Gen Cup", "Legends Cup", "Riverside Classic", "Harbour Open Night", "日本杯", "<b>\"x\"</b>", "", null];
  const all = names.map((name) => eventLogo({ name }));
  assert.ok(new Set(all.map((x) => x.uri)).size >= names.length - 1, "they do not look alike");
  for (const x of all) {
    assert.match(x.uri, /^data:image\/svg\+xml,%3Csvg/);
    assert.ok(!/<b>|undefined|NaN|null/.test(x.svg), x.svg.slice(0, 200));
    assert.equal((x.svg.match(/<svg/g) || []).length, 1);
  }
  assert.deepEqual(["Winter", "Last Club Standing", "ikwy's"].map(monogram), ["WIN", "LCS", "IKW"]);
});
