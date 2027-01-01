// @ts-check
"use strict";

/**
 * "Simulate to a day" without the wait (issue 192). The game does one day after the other through its window: a pause, the
 * day, the whole career to the window, the page drawn again. Here the days run in the main process with the game's own
 * engine (the same advance and simulateFixture its window calls), and the window hears how far it is a few times a second.
 *
 * It stops where the game's own way stops: on the day, at the end of the season, when somebody was sacked, or at anything
 * else that wants an answer. With friends in the career the game's way stays: their PCs go along day by day.
 */

const SHOW_MS = 180;

/** @param {any} ctx */
module.exports = function days(ctx) {
  const engine = () => ctx.game.get("main", "engine");
  /** @type {{ stop: boolean } | null} */
  let run = null;

  /** why the fast way is not for now, or "" */
  function why() {
    const state = ctx.game.state();
    const E = engine();
    if (!state || !E || typeof E.advance !== "function" || typeof E.simulateFixture !== "function" || typeof E.fixtureById !== "function") return "unsupported";
    if (state.pendingMatch != null) return "match";
    const drills = ctx.game.get("main", "drills");
    if (drills && typeof drills.status === "function" && (drills.status() || {}).running) return "drill";
    const coop = ctx.services.has("coop") ? ctx.services.get("coop") : null;
    if (coop && typeof coop.friends === "function" && coop.friends({}).length) return "friends";
    return "";
  }

  ctx.actions.register("days", async (/** @type {any} */ q) => {
    const to = String((q && q.to) || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) return { ok: false, why: "day" };
    if (run) return { ok: false, why: "busy" };
    const no = why();
    if (no) return { ok: false, why: no };
    const state = ctx.game.state();
    if (!(to > state.currentDate)) return { ok: false, why: "day" };
    const E = engine();
    const gameRand = ctx.game.get("main", "rand");
    const rand = typeof gameRand === "function" ? gameRand : Math.random;
    const me = (run = { stop: false });
    const from = state.currentDate;
    /** @type {any[]} */
    const results = [];
    let end = "arrived";
    let shown = 0;
    try {
      while (state.currentDate < to) {
        if (me.stop || ctx.game.state() !== state) {
          end = "stopped";
          break;
        }
        const before = state.currentDate;
        const r = E.advance(state, rand, "day") || {};
        const kind = r.stopped || "day";
        if (kind === "matchday") {
          const f = E.fixtureById(state, r.fixtureId);
          if (!f || f.played) {
            end = "error";
            break;
          }
          E.simulateFixture(state, f, rand);
          if (!f.played) {
            end = "error";
            break;
          }
          const side = typeof E.userSideId === "function" ? E.userSideId(state, f) : state.userTeamId;
          const home = f.homeId === side;
          const series = (f.bestOf || 1) > 1;
          const a = series ? f.homeWins : f.homeGoals;
          const b = series ? f.awayWins : f.awayGoals;
          results.push({ id: f.id, date: f.date, oppId: home ? f.awayId : f.homeId, us: home ? a : b, them: home ? b : a, won: home ? a > b : b > a });
        } else if (kind !== "day") {
          end = kind;
          break;
        } else if (state.currentDate === before) {
          end = "error"; // (nothing moved: never round and round)
          break;
        }
        // an agreed scrim is today: it stops here, ranked asks what to do
        const rk = ctx.services.has("ranked") ? ctx.services.get("ranked") : null;
        const scrim = rk && typeof rk.scrims === "function" ? (rk.scrims() || {}).next : null;
        if (scrim && scrim.today && state.currentDate !== before) {
          end = "scrim";
          break;
        }
        if (Date.now() - shown > SHOW_MS) {
          shown = Date.now();
          ctx.ui.push("days", { from, to, now: state.currentDate, results: results.slice(-6) });
        }
        // the hub, Rocket League's menu and the button "Stop" get their turn after every day
        await new Promise((ok) => setImmediate(ok));
      }
    } catch (e) {
      ctx.log.error("simulating the days:", e);
      end = "error";
    } finally {
      run = null;
      ctx.game.save();
    }
    ctx.log.info(`days simulated: ${from} to ${state.currentDate} (${end}), ${results.length} match(es)`);
    const snap = ctx.game.get("main", "snapshot");
    return { ok: true, end, from, to, now: state.currentDate, results, snapshot: typeof snap === "function" ? snap() : null };
  });
  // (duringMatch: the core holds back what changes the career while something runs, this only ends it)
  ctx.actions.register("daysStop", () => (run ? ((run.stop = true), true) : false), { duringMatch: true });
  ctx.actions.register("daysCan", () => why(), { duringMatch: true });
};
