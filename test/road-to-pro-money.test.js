"use strict";
// Prize money of Road to Pro: what a cup says it pays is what it pays, it arrives on the player's account, and once.
const test = require("node:test");
const assert = require("node:assert/strict");
const Lab = require("./fixtures/road-lab");
const Circuit = require("../core/plugins/road-to-pro/circuit");
const Life = require("../core/plugins/road-to-pro/life");

const total = (e) => Circuit.prizeSplit(e).reduce((n, x) => n + (x.to - x.from + 1) * x.amount, 0);

test("prize money: every cup pays out all of what it says and nothing more, the better place never less", () => {
  for (const tier of ["G", "D", "C", "B"])
    for (const prize of [1, 35, 40, 75, 76, 90, 200, 333, 450, 1111, 2000, 7777, 10000]) {
      const e = { tier, prize, mode: 2 };
      assert.equal(total(e), prize, `${tier} ${prize}`);
      const amounts = Circuit.prizeSplit(e).map((x) => x.amount);
      assert.deepEqual(amounts, [...amounts].sort((a, b) => b - a));
    }
  assert.deepEqual(Circuit.prizeSplit({ tier: "G", prize: 40 }), [{ from: 1, to: 1, amount: 40 }], "a small cup: the winner takes it");
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => Circuit.prizeFor({ tier: "D", prize: 400 }, n)), [200, 100, 50, 50, 0]);
  assert.deepEqual(Circuit.prizeSplit({ tier: "G", prize: 0 }), []);
  // the RLCS keeps the table of its rules
  assert.equal(Circuit.prizeFor({ kind: "open", mode: 3, region: "EU" }, 1), 21000);
  assert.deepEqual(Circuit.prizeSplit({ kind: "open", mode: 3, region: "EU" }).slice(0, 3).map((x) => [x.from, x.to]), [[1, 1], [2, 2], [3, 4]]);
});

test("prize money: what waits is paid once, also when a payment goes wrong", () => {
  const r = { day: "2026-10-20", cash: 0 };
  Life.credit(r, "cup", 50, "Cup");
  Life.credit(r, "cup", 50, "Cup");
  Life.owe(r, 300, "Org · signing grant");
  Life.owe(r, 0, "nothing");
  const paid = [];
  Life.payDue(r, (n, why) => paid.push([n, why]));
  Life.payDue(r, (n, why) => paid.push([n, why]));
  assert.deepEqual(paid, [[50, "Cup"], [300, "Org · signing grant"]]);
  Life.credit(r, "next", 10, "Next");
  assert.throws(() => Life.payDue(r, () => { throw new Error("no account"); }));
  assert.equal(Life.payDue(r, () => assert.fail("twice")), 0);
});

/** plays a cup to its end, or as far as it goes */
async function playCup(lab, id) {
  const r = lab.scene();
  for (let n = 0; r.entries[id] && n < 14; n++) {
    const en = r.entries[id];
    const res = await lab.act("cup", { type: "play", eventId: id, how: "sim", round: en.rounds.length, stageIdx: en.stageIdx });
    assert.equal(res.ok, true, JSON.stringify(res));
  }
  return r.archive.find((a) => a.eventId === id);
}

test("prize money: a cup's share lands in the wallet with its line in the book, and the past of an old save does not", async () => {
  const lab = await Lab.start();
  Lab.team(lab);
  lab.advance(2);
  const s = lab.state(), r = lab.scene();
  const wallet = () => Number(s.wallet?.balance) || 0;
  // a save from before: money was won, the account never saw it, and that stays as it is
  r.cash = 4321;
  delete r.life.due;
  const before = wallet();
  await lab.view();
  lab.advance(1);
  assert.equal(wallet(), before);

  let won = 0;
  for (let day = 0; day < 60 && won < 2; day++) {
    const open = (await lab.view()).scene.events.find((e) => e.state.code === "open" && !e.eligibility && !e.kind && e.prize);
    if (open) {
      assert.equal(open.prizes.reduce((n, x) => n + (x.to - x.from + 1) * x.amount, 0), open.prize, "the page shows how the prize is split");
      await lab.act("cup", { type: "register", eventId: open.id });
    }
    for (const en of Object.values(r.entries).filter((x) => x.event.start <= s.currentDate && !x.event.kind)) {
      const had = wallet(), cash = r.cash;
      // strong enough to win something: this is about the money, not about a lucky draw
      const was = [r.mmr, r.mmr1, r.mmr2, r.mmr3];
      r.mmr = r.mmr1 = r.mmr2 = r.mmr3 = 4000;
      const run = await playCup(lab, en.event.id);
      [r.mmr, r.mmr1, r.mmr2, r.mmr3] = was;
      const place = run.won ? 1 : run.result?.points?.place || null;
      assert.equal(wallet() - had, run.money);
      assert.equal(r.cash - cash, run.money);
      if (place) assert.equal(run.distribution.reduce((n, x) => n + x.amount, 0), Circuit.prizeFor(en.event, place), "the team gets what its place brings");
      if (run.money) won++;
    }
    const had = wallet();
    lab.advance(1);
    await lab.view();
    assert.equal(wallet(), had, "a day later nothing more comes");
  }
  assert.ok(won > 0, "some cup paid");
  assert.ok(lab.kernel.career.walletBook({}, s).some((x) => /^Road to Pro: /.test(x.note) && x.by === "road-to-pro"));
  assert.equal(r.life.due, undefined);
  lab.stop();
});
