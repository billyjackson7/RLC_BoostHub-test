"use strict";

/**
 * The careers of scripts/menu-check.js, played with the real engine. Each is made once and kept in the work folder.
 *   full     a player in a club, half a season in: results, mails, history, money
 *   fresh    the same on the first day: everything that can be empty is empty
 *   manager  a manager, three months in
 *   road     Road to Pro, without a club
 *   cups     the same, and plays every cup there is: some are over, one is under way, one is still to come (--roles cups)
 */
const PLAN = /** @type {Record<string, any>} */ ({
  full: { until: "2027-03-20", make: { mode: "player", teamName: "Karmine Corp", playerName: "Mika", playerAge: 19, rating: 78, nation: "France" } },
  fresh: { make: { mode: "player", teamName: "Gentle Mates", playerName: "Alexander", playerAge: 17, rating: 72, nation: "Germany" } },
  manager: { until: "2027-01-10", make: { mode: "manager", teamName: "Team Vitality", playerName: "Robin" } },
  road: { until: "2026-11-20", setup: { roadToPro: true, rtpAge: 15, rtpPacing: "realistic", rtpSubRegion: "DACH", rtpMmr1: 1100, rtpMmr2: 1350, rtpMmr3: 1300, rtpHype: 0 }, make: { mode: "player", teamName: "Karmine Corp", playerName: "Nova", playerAge: 15, rating: 62, nation: "Germany" } },
  cups: { until: "2026-12-05", setup: { roadToPro: true, rtpAge: 15, rtpPacing: "realistic", rtpSubRegion: "DACH", rtpMmr1: 1000, rtpMmr2: 1350, rtpMmr3: 1300, rtpHype: 0 }, make: { mode: "player", teamName: "Karmine Corp", playerName: "Nova", playerAge: 15, rating: 62, nation: "Germany" } },
});

/** one day of a cup player: into the next 1v1 cups, and every match that is due; the last day's are left open @param {any} core @param {boolean} last */
async function cups(core, last) {
  const cup = (/** @type {any} */ p) => core.invoke("road-to-pro", "cup", p);
  const scene = async () => (await core.invoke("road-to-pro", "view")).scene;
  const open = (await scene()).events.filter((/** @type {any} */ e) => e.mode === 1 && e.state.code === "open" && !e.eligibility);
  for (const e of open) if ((await scene()).board.mine.length < 2) await cup({ type: "register", eventId: e.id });
  for (let i = 0; !last && i < 8; i++) {
    const m = (await scene()).board.mine.find((/** @type {any} */ x) => x.due && x.ready);
    // (one round a day, so a cup that is under way stands there at the end)
    if (!m || i > 1) break;
    await cup({ type: "play", how: "sim", round: m.round, stageIdx: m.stageIdx, eventId: m.id });
  }
}

/** the day after: own matches are simulated @param {any} main @param {string} until @param {((last: boolean) => Promise<void>) | null} [each] */
async function play(main, until, each = null) {
  const E = main("engine");
  const rand = main("rand");
  for (let i = 0; i < 400 && main("state").currentDate < until; i++) {
    const s = main("state");
    for (let k = 0; k < 12; k++) {
      const due = s.fixtures.filter((/** @type {any} */ f) => !f.played && f.date <= s.currentDate && E.userSideId(s, f) != null);
      if (!due.length) break;
      for (const f of due) if (!f.played) (E.simulateFixture(s, f, rand), E.nextUserSeries(s, rand, f.id));
      E.settleToday(s, rand);
    }
    Object.assign(s, { strikes: 0, sacked: false, boardPressure: 0 });
    if (each) await each(false);
    E.advance(s, rand, "day");
    if (i % 8 === 7) await new Promise((r) => setImmediate(r)); // (plugins with timers of their own)
  }
  if (each) await each(true);
}

/** @param {{ main: any, core: any, handlers: Map<string, any>, role: string, work: string, inst: string, log: any }} o */
module.exports = async ({ main, core, handlers, role, work, inst }) => {
  const fs = require("fs");
  const path = require("path");
  const ev = { sender: {}, senderFrame: { url: "file:///x/renderer/index.html" } };
  const call = (/** @type {string} */ ch, /** @type {any} */ a) => handlers.get(ch)(ev, a);
  const kept = path.join(work, "careers", role + ".json");
  const own = path.join(inst, "data", "saves", "check.json");
  const plan = PLAN[role];
  if (fs.existsSync(kept)) {
    fs.mkdirSync(path.dirname(own), { recursive: true });
    fs.copyFileSync(kept, own);
    const r = await call("load-save", { id: "check" });
    if (r && r.error) throw new Error(r.error);
  } else {
    if (!plan) throw new Error("no career " + role);
    if (plan.setup) await core.invoke("career-setup", "pending", plan.setup);
    const r = await call("new-career", { useReal: true, difficulty: "normal", saveName: "check", ...plan.make });
    if (r && r.error) throw new Error(r.error);
    if (plan.until) await play(main, plan.until, role === "cups" ? (last) => cups(core, last) : null);
    main("saveState()");
    fs.mkdirSync(path.dirname(kept), { recursive: true });
    fs.copyFileSync(path.join(inst, "data", "saves", main("saveId") + ".json"), kept);
  }
  const s = main("state");
  return { date: s.currentDate, mode: s.mode || "manager", road: !!(s.rlcCore && s.rlcCore.plugins["road-to-pro"] && s.rlcCore.plugins["road-to-pro"].data) };
};
