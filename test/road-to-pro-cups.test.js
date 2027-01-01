"use strict";
// What the page "Cups & RLCS" knows of a cup (cups.js, main.js cupInfo): its stages, why it is locked, how closely scouts
// look, who plays, and the bracket. The brackets are real draws of circuit.js, played to the end.

const test = require("node:test");
const assert = require("node:assert/strict");
const Lab = require("./fixtures/road-lab");
const road = (n) => require("../core/plugins/road-to-pro/" + n);
const Cups = road("cups"), Circuit = road("circuit"), World = road("world"), Bracket = road("bracket");

const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);

test("Cups • scouts look closer at a bigger cup, at 3v3 and at more money, and a good run is worth that much", () => {
  const eye = (tier, mode, prize) => Cups.eye({ tier, mode, prize });
  assert.deepEqual([eye("G", 1, 60), eye("G", 2, 65), eye("G", 2, 120), eye("G", 3, 90), eye("D", 1, 450), eye("D", 3, 450), eye("C", 3, 2000), eye("A", 3, 21000)], [1, 1, 2, 2, 2, 3, 3, 3]);
  assert.equal(Cups.shown({ wins: 0, mode: 3, eye: 3 }), 1, "without a win nobody cares");
  assert.equal(Cups.shown({ wins: 2, mode: 3 }), 1.4, "a run from before counts as it did");
  assert.equal(Cups.shown({ wins: 2, mode: 1 }), 1);
  assert.ok(Cups.shown({ wins: 2, mode: 3, eye: 3 }) > Cups.shown({ wins: 2, mode: 3, eye: 2 }));
});

test("Cups • every stage follows from the one before it, for every kind of event", async () => {
  const lab = await Lab.start();
  const r = lab.scene();
  const plans = [
    ["a small cup", Cups.cupPhases(["Round of 16", "Quarterfinals", "Semifinals", "Grand Final"]), "16>8,8>4,4>2,2>1", "ko"],
    ["with a qualifier", Cups.cupPhases(["Open Qualifiers", "Round of 16", "Quarterfinals", "Semifinals", "Grand Final"]), "16>8,16>8,8>4,4>2,2>1", "one,ko"],
    ["an Open", Circuit.layout(r, { kind: "open", mode: 3, index: 1, split: 1, tier: "A" }), "64>32,32>16,16>8,8>4,4>2,2>1", "rec2,rec3,gsl,hybrid"],
    ["the first Major", Circuit.layout(r, { kind: "major", mode: 3, split: 1, tier: "S" }), "16>8,8>4,4>2,2>1", "groups,hybrid"],
    ["the second Major", Circuit.layout(r, { kind: "major", mode: 3, split: 2, tier: "S" }), "16>12,12>4,4>2,2>1", "groups,hybrid"],
    ["the World Championship", Circuit.layout(r, { kind: "worlds", mode: 3, tier: "S" }), "8>4,16>12,12>4,4>2,2>1", "rec2,groups,hybrid"],
    ["the 1v1 World Championship", Circuit.layout(r, { kind: "worlds", mode: 1, tier: "S" }), "4>2,2>1", "ko"],
  ];
  for (const [what, plan, stages, rules] of plans) {
    const f = Cups.format(plan.phases, plan.teams, 5, 7);
    assert.equal(f.stages.map((s) => `${s.in}>${s.out}`).join(), stages, what);
    assert.equal(f.parts.map((p) => p.rule).join(), rules, what);
    assert.equal(f.stages.at(-1).bestOf, 7, what);
    assert.deepEqual([f.parts[0].from, f.parts.at(-1).to], [0, f.stages.length - 1], what);
  }
});

/** plays a draw to the end and looks at it after every round */
function follow(t, e, seen) {
  let guard = 0;
  do {
    const b = Cups.bracket(t);
    assert.ok(b && b.stages.length, e.title);
    seen(b);
    if (Bracket.over(t)) return b;
    Circuit.next(t, e, guard % 4 !== 3);
  } while (guard++ < 40);
  assert.fail("a draw that never ends");
}

test("Cups • the bracket shows what was drawn: cups, Opens, groups and the playoffs with a second life", async () => {
  const lab = await Lab.start({ free: true }).catch(() => Lab.start());
  const r = lab.scene();
  await lab.view();
  const events = World.generateCalendar(r, lab.state().currentDate).filter((e) => e.mode === 1);
  const open = Circuit.scheduled(r, lab.state().currentDate).find((e) => e.kind === "open" && e.mode === 3);
  const types = new Set();
  for (const e of [...events.slice(0, 4), { ...open, mode: 3 }]) {
    const t = Circuit.start(r, e, e.mode === 1 ? [] : [{ id: 9001, name: "a" }, { id: 9002, name: "b" }], e.region, []);
    assert.ok(t, e.title);
    const plan = Cups.format(t.phases, t.teams.length, e.bestOf, e.bestOfFinals);
    const last = follow(t, e, (b) => {
      b.stages.forEach((s, i) => {
        types.add(s.type);
        const info = plan.stages[i];
        if (s.type === "ko") assert.equal(s.matches.length * 2, info.in, `${e.title}: ${info.name}`);
        if (s.type === "rec") assert.equal(sum(s.records, (x) => x.n), info.in, `${e.title}: ${info.name}`);
        for (const m of s.matches || []) assert.ok(m.a.name && m.b.name);
      });
    });
    assert.equal(last.winner.name, Bracket.teamOf(t, t.winner).name);
    assert.equal(last.stages.length, plan.stages.length, e.title + ": every stage was played");
  }
  // a Major with its groups: the draw of the finals needs a season, its phases do not
  const teams = Array.from({ length: 16 }, (_, i) => ({ key: i ? "t" + i : "user", name: i ? "Team " + i : "You", mmr: 2000 - i * 10 }));
  for (const split of [1, 2]) {
    const e = { title: "Major " + split, kind: "major", split, mode: 3, tier: "S", id: "m" + split, stages: Circuit.stagesOf({ kind: "major" }), bestOf: 5, bestOfFinals: 7 };
    const t = Bracket.create({ teams: copy(teams), phases: Circuit.layout(r, e).phases, region: "EU" });
    const last = follow(t, e, (b) => {
      const g = b.stages[0];
      types.add(g.type);
      assert.equal(g.tables.flat().length, 16);
      assert.equal(new Set(g.tables.flat().map((x) => x.name)).size, 16);
    });
    types.add(last.stages[1].type);
    assert.equal(last.stages[0].tables.flat().every((x) => x.w + x.l === 3), true, "three matches each");
    assert.equal(last.stages[1].at.final.length, 1);
    assert.equal(last.stages[1].twelve, split === 2);
  }
  assert.deepEqual([...types].sort(), ["groups", "hybrid", "ko", "rec"]);
});
const copy = (x) => JSON.parse(JSON.stringify(x));

test("Cups • the user's own scores stand on the right side", () => {
  const teams = ["user", "b", "c", "d"].map((key, i) => ({ key, name: key.toUpperCase(), mmr: 1000 - i }));
  const t = Bracket.create({ teams, phases: [{ type: "ko" }], region: "EU" });
  Bracket.advance(t, "x", true);
  const b = Cups.bracket(t, [{ score: "2–1", won: true }]);
  const m = b.stages[0].matches.find((x) => x.me);
  assert.deepEqual(m.score, m.a.me ? [2, 1] : [1, 2]);
  assert.deepEqual(b.mine[0], { won: true, score: [2, 1] });
  assert.equal(b.stages[1].matches[0].win, null, "the final is still to be played");
  assert.equal(Cups.bracket(null), null);
  assert.equal(Cups.bracket({ teams: [] }), null, "a draw of an old version waits until it is adopted");
});

test("Cups • every lock is named, the sentence of before is the first of them, and whoever is announced is in the draw", async () => {
  const lab = await Lab.start();
  const r = lab.scene();
  let named = 0, double = 0;
  for (let i = 0; i < 4; i++) {
    lab.advance(5);
    const v = await lab.view(), day = lab.state().currentDate;
    for (const e of v.scene.events) {
      assert.equal(World.checkEligibility(r, e), World.blockers(r, e)[0]?.why || "");
      if (!r.entries[e.id]) assert.equal(e.locks.length > 0, !(e.state.code === "open" && !e.eligibility), e.title + ": locked and open at once");
      for (const x of e.locks) assert.match(x.k, /^(team|tier|rank|age|student|region|orgless|club|closed|rlcs|over|day|roster|soon)$/);
      double += Number(e.locks.length > 1);
      assert.ok([1, 2, 3].includes(e.eye) && e.format.stages.length >= 2);
      if (!e.field || e.start < day) continue;
      const draw = Circuit.start(r, e, e.mode === 1 ? [] : Array.from({ length: e.mode - 1 }, (_, n) => ({ id: 9001 + n, name: "m" + n })), e.region, []);
      const keys = new Set(draw.teams.map((t) => t.key));
      for (const x of e.field.top) if (!/:(m|p|solo|ep):/.test(x.key)) (named++, assert.ok(keys.has(x.key), `${e.title}: ${x.name} was announced`));
    }
    for (const e of v.scene.rlcsAhead) {
      assert.equal(e.locks[0].k, "soon");
      assert.ok(e.locks[0].date > day, e.title + ": its entries are open already");
    }
  }
  assert.ok(named > 10 && double > 0);
});
