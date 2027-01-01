"use strict";

/**
 * The ranked extra modes in a career (playlists.js: what there is, extra.js: the ladder).
 *
 * A match of theirs is ranked's own queued match (d.pending) with `extra` on it, so the search, the found screen, the
 * start in Rocket League, the forfeit, the way out of a failed start and the result are the ones ranked has. What
 * differs is here: whose numbers it moves, who is in it, and how Rocket League and the bots are told the mode.
 *
 * It counts for nothing outside: no followers, no fatigue, no friendships, no Road to Pro, no titles, no reward level of
 * normal ranked. The user's numbers (d.extra) begin with his first match; a career without one has nothing of it.
 */

const fs = require("fs");
const path = require("path");
const PL = require("./playlists");
const M = require("./extra");

const DIR = path.join(__dirname, "rlbot");
const SCRIPT = path.join(DIR, "extra_match.py");

/** @param {any} o ranked's own helpers (main.js) */
module.exports = function makeExtra(o) {
  const { ctx, R, W, X, safe, data, world, userOf, playerOf, regionOf, setting, placements, rewardWins, streakLevel, kMul, entryInfo } = o;

  /** the playlist of a queued match, a fixture or a result (null: normal ranked) */
  const of = (/** @type {any} */ p) => (p && p.extra ? PL.get(p.extra) : null);
  /** the user's numbers of the extra modes; without any yet: fresh ones that are not in the save */
  const mine = (/** @type {any} */ d) => (d.extra && typeof d.extra === "object" && d.extra.modes ? d.extra : W.newUser());
  /** ... to write into */
  const own = (/** @type {any} */ d) => (d.extra = mine(d));

  /** RLCS History: the extra modes came with today's ranks (April 2021); its world before that knows none of them */
  const shown = (/** @type {any} */ state) => (setting("extraModes", state) === false || o.oldRanks(state) ? [] : PL.open());

  const ladder = (/** @type {any} */ w, /** @type {any} */ list) => M.ladderOf(w, list, { level: o.usualFor(w, list.size) });
  /** where the user starts: his MMR in the usual playlist of that size, before a match there the rank he chose to start at */
  function startOf(/** @type {any} */ state, /** @type {any} */ d, /** @type {any} */ w, /** @type {any} */ list) {
    const m = d.me.modes[list.size];
    const at = m && m.mmr != null ? m.mmr : d.me.start[list.size] != null ? d.me.start[list.size] : o.suggestedStart(state, list.size);
    return M.fromUsual(list, W.fromWorld(w, list.size, at));
  }

  // ------------------------------------------------------------------ the match

  /** @param {any} state @param {any} q { extra } */
  function queue(state, q) {
    const list = shown(state).find((p) => p.id === String(q.extra));
    if (!list) return X.ERR("mode");
    const fp = o.friendParty();
    if (fp && fp.kind !== "career") return X.ERR("coopFriend");
    const d = data(state);
    const w = world(state, d);
    if (!d.me.start) return X.ERR("start");
    if (ctx.game.matchRunning()) return X.ERR("match");
    if (d.pending && (d.pending.started || d.pending.found)) return X.ERR(d.pending.started ? "busy" : "locked");
    if (o.inParty(state, d)) return X.ERR("extraParty");
    const u = userOf(state);
    const x = own(d);
    const mm = W.userMode(x, list.id);
    if (mm.mmr == null) mm.mmr = startOf(state, d, w, list);
    const seq = (x.seq = (Number(x.seq) || 0) + 1);
    const l = ladder(w, list);
    const seen = new Map();
    const region = (/** @type {any} */ e) => {
      if (!e || e.kind !== "p") return null;
      if (!seen.has(e.id)) seen.set(e.id, regionOf(state, playerOf(state, e.id)));
      return seen.get(e.id);
    };
    const m = W.makeMatch(l, list.size, mm.mmr, ctx.career.rand(`ranked:${list.id}:${state.currentDate}:${seq}`), {
      salt: `${list.id}:${state.currentDate}:${seq}`,
      region: regionOf(state, u),
      regionOf: region,
      searching: o.searchingShare(state),
      skip: o.skip(state, d),
    });
    const roll = ctx.career.rand(`ranked:${list.id}:form:${state.currentDate}:${seq}`);
    const formOf = (/** @type {any} */ e) => {
      const p = e.kind === "p" ? playerOf(state, e.id) : null;
      const c = p ? ctx.career.peekCondition(p) : {};
      return Math.round(W.matchForm(roll, { mind: c.mind, fatigue: c.fatigue }) * 10) / 10;
    };
    const info = (/** @type {any} */ e) => ({ ...entryInfo(state, w, e), form: formOf(e) });
    const pos = userPlace(state, d, l, list);
    d.pending = {
      id: `ex${list.id}${seq}`,
      extra: list.id,
      mode: list.size,
      created: state.currentDate,
      queuedAt: Date.now(),
      userMmr: mm.mmr,
      partyMmr: null,
      myForm: 0,
      duo: null,
      party: null,
      met: null,
      group: null,
      mates: m.mates.map(info),
      opps: m.opps.map(info),
      pos,
      how: "rl",
      wait: R.searchTime(pos, new Date().getHours(), roll()),
      found: false,
      failed: false,
      fixtureId: null,
      started: false,
    };
    return { ok: true, match: o.pendingView(state, d) };
  }

  /** the user's place on a playlist's leaderboard, null while placing and below it */
  function userPlace(/** @type {any} */ state, /** @type {any} */ d, /** @type {any} */ l, /** @type {any} */ list) {
    const e = W.userEntry(mine(d), list.id, placements(state));
    return e ? M.placeOf(l, list.size, e.mmr) : null;
  }

  /** an MMR of the mode as one of normal ranked: how strong the bots play is measured there (rating.js botRatingFor) */
  const usualMmr = (/** @type {any} */ w, /** @type {any} */ p, /** @type {any} */ mmr) => (of(p) ? W.toWorld(w, p.mode, M.toUsual(of(p), mmr)) : mmr);

  /** the last way out when Rocket League does not start: decided by the levels, as in ranked */
  function simulate(/** @type {any} */ state, /** @type {any} */ d) {
    const p = d.pending;
    const list = of(p);
    const pp = R.perPoint(list.size);
    const skill = (/** @type {any} */ e) => M.toUsual(list, e.mmr) + (Number(e.form) || 0) * pp;
    const me = M.toUsual(list, p.userMmr);
    return W.simulateGame(R.avg([me, ...p.mates.map(skill)]), R.avg(p.opps.map(skill)), list.size, ctx.career.rand(`ranked:sim:${p.id}:${state.currentDate}`));
  }

  /** a finished match: the mode's MMR, its record and the reward level of the extra modes. Nothing else moves. */
  function resolve(/** @type {any} */ state, /** @type {any} */ d, /** @type {any} */ res) {
    const p = d.pending;
    const list = of(p);
    const w = world(state, d);
    const u = userOf(state);
    const x = own(d);
    const l = ladder(w, list);
    const mm = W.userMode(x, list.id);
    const posBefore = userPlace(state, d, l, list);
    const out = W.applyUserGame(x, list.id, {
      won: res.won,
      teamMmr: R.avg([mm.mmr, ...p.mates.map((/** @type {any} */ e) => e.mmr)]),
      oppMmr: R.avg(p.opps.map((/** @type {any} */ e) => e.mmr)),
      placements: placements(state),
      air: { gain: kMul(state), loss: kMul(state) },
      streak: streakLevel(state),
      rewardWins: rewardWins(state),
    });
    const pl = R.placement(mm.placed, placements(state));
    const names = (/** @type {any[]} */ es) => es.map((e) => ({ key: e.key, name: e.name }));
    /** @type {any} */
    const entry = { id: p.id, d: state.currentDate, extra: list.id, mode: list.size, won: !!res.won, score: res.score, ot: !!res.ot, delta: out.delta, bonus: out.bonus || 0, mmr: out.after, pl: !pl.done, how: res.how, mates: names(p.mates), opps: names(p.opps), line: res.line || null };
    if (res.forfeit && res.forfeit.mine) entry.ffMine = true;
    else if (res.forfeit) entry.ff = res.forfeit.votes || 1;
    x.log.unshift(entry);
    W.pruneUser(x);
    d.pending = null;
    if (res.how === "rl") ctx.events.emit("match:played", { state, kind: "extra", won: !!res.won });
    const rb = R.rankOf(out.before, list.id);
    const ra = R.rankOf(out.after, list.id);
    const rated = (/** @type {any} */ e) => ({ key: e.key, name: e.name, mmr: e.mmr, i: R.rankOf(e.mmr, list.id).i, div: R.rankOf(e.mmr, list.id).div });
    return {
      ok: true,
      ...entry,
      playerName: u ? u.name : null,
      mates: p.mates.map(rated),
      opps: p.opps.map(rated),
      events: res.events || [],
      mvpId: res.mvpId,
      placed: pl.done,
      placedNow: out.placedNow,
      placement: pl,
      before: out.before,
      rankBefore: { i: rb.i, div: rb.div, lo: rb.lo, hi: rb.hi },
      rankAfter: { i: ra.i, div: ra.div, lo: ra.lo, hi: ra.hi, cuts: ra.cuts },
      lines: res.lines || null,
      forfeit: res.forfeit || null,
      pos: userPlace(state, d, l, list),
      posBefore,
      region: regionOf(state, u),
      regionPos: null,
      regionPosBefore: null,
      peak: pl.done ? mm.peak : null,
      peakRank: pl.done ? rankPart(mm.peak, list.id) : null,
      streak: mm.streak,
      nextBonus: W.nextStreakBonus(x, list.id, placements(state), streakLevel(state)),
      effects: {},
      milestones: [],
      reward: { ...W.rewardOf(x, rewardWins(state)), of: rewardWins(state), reached: out.rewardLevel == null ? null : out.rewardLevel },
      party: null,
    };
  }
  const rankPart = (/** @type {any} */ mmr, /** @type {any} */ id) => (mmr == null ? null : { tier: R.rankOf(mmr, id).i, div: R.rankOf(mmr, id).div });

  // ------------------------------------------------------------------ the season

  /** ranked's season is over (main.js seasonChange): the extra modes end with it. null: he never played one */
  function seasonEnd(/** @type {any} */ state, /** @type {any} */ d, /** @type {any} */ w, /** @type {number} */ season) {
    if (!d.extra || !d.extra.modes || !Object.values(d.extra.modes).some((m) => m && m.placed)) return null;
    const x = d.extra;
    /** @type {any} */
    const places = {};
    for (const p of PL.LISTS) if (x.modes[p.id]) places[p.id] = userPlace(state, d, ladder(w, p), p);
    const e = W.userSeasonEnd(x, season, places, placements(state), null, false, "real", PL.LISTS.map((p) => p.id));
    const how = String(setting("seasonReset", state) || "soft");
    for (const p of PL.LISTS) if (x.modes[p.id] && x.modes[p.id].mmr != null) x.modes[p.id].mmr = M.resetOf(p, x.modes[p.id].mmr, how);
    return e;
  }

  // ------------------------------------------------------------------ the window

  function summary(/** @type {any} */ state, /** @type {any} */ d, /** @type {any} */ w, /** @type {any} */ list) {
    const m = mine(d).modes[list.id];
    const pl = R.placement(m ? m.placed : 0, placements(state));
    const base = { id: list.id, name: list.name, line: list.line, size: list.size, placement: pl };
    if (!m || m.mmr == null) return { ...base, mmr: null, w: 0, l: 0, streak: 0 };
    const r = R.rankOf(m.mmr, list.id);
    return { ...base, mmr: m.mmr, tier: r.i, div: r.div, lo: r.lo, next: r.hi, nextTier: r.hi == null ? null : r.i + 1, peak: m.peak, peakRank: pl.done ? rankPart(m.peak, list.id) : null, w: m.w, l: m.l, streak: m.streak, pos: pl.done ? userPlace(state, d, ladder(w, list), list) : null };
  }

  /** everything of the page "Extra Modes" */
  function view(/** @type {any} */ state) {
    const d = data(state);
    const w = world(state, d);
    const x = mine(d);
    const s = o.seasonOf(state, d, w);
    const end = o.seasonEnd(state, s);
    const r = W.rewardOf(x, rewardWins(state));
    const lists = shown(state);
    const rl = status(state);
    return {
      ok: true,
      started: !!d.me.start,
      modes: lists.map((p) => summary(state, d, w, p)),
      rl: Object.fromEntries(lists.map((p) => [p.id, rl])),
      party: o.inParty(state, d),
      pending: d.pending ? { id: d.pending.id, extra: d.pending.extra || null, mode: d.pending.mode, opps: d.pending.opps.map((/** @type {any} */ e) => e.name) } : null,
      season: { n: s.n, no: o.seasonNo(d, s.n), end, left: end ? Math.max(0, W.daysBetween(state.currentDate, end)) : null },
      reward: { level: r.level, wins: r.wins, of: rewardWins(state), tier: r.level >= 0 ? W.rewardTier(r.level) : null, next: r.level < W.rewardTop() ? W.rewardTier(r.level + 1) : null },
      log: x.log.slice(0, 15),
      seasons: o.numbered(d, x.seasons.slice(0, 6)),
    };
  }

  /** a playlist's leaderboard: its hundred, and the user among them */
  function board(/** @type {any} */ state, /** @type {any} */ q) {
    const list = shown(state).find((p) => p.id === String(q && q.id));
    if (!list) return X.ERR("mode");
    const d = data(state);
    const w = world(state, d);
    const me = W.userEntry(mine(d), list.id, placements(state));
    const u = userOf(state);
    const rows = W.ladder(ladder(w, list), list.size, { extra: me ? [me] : [] }).slice(0, M.TOP);
    return {
      ok: true,
      id: list.id,
      rows: rows.map((/** @type {any} */ e, /** @type {number} */ i) => {
        const r = R.rankOf(e.mmr, list.id);
        const x = e.kind === "u" ? { name: u ? u.name : "?", org: null } : entryInfo(state, w, e);
        const reg = e.kind === "u" ? regionOf(state, u) : e.region || (e.kind === "p" ? regionOf(state, playerOf(state, e.id)) : null);
        return { pos: i + 1, key: e.key, me: e.kind === "u", name: x.name, org: x.org || null, region: reg, mmr: e.mmr, tier: r.i, div: r.div };
      }),
    };
  }

  // ------------------------------------------------------------------ the start in Rocket League

  /** the rating a bot of ours plays at: the one the career's bots get, on the hub's own bot scale with the user's difficulty */
  function strengthOf(/** @type {any} */ state, /** @type {any} */ want) {
    try {
      const f = ctx.game.get("league", "botRating");
      const diff = ctx.game.get("league", "difficultyOf");
      const v = typeof f === "function" ? Number(f(want, typeof diff === "function" ? diff(state) : state.difficulty)) : NaN;
      return Number.isFinite(v) ? v : want;
    } catch (e) {
      return want;
    }
  }

  /** the Python the hub runs its bots with */
  function pythonExe() {
    const machine = safe("machine", () => ctx.game.get("main", "machine"), null);
    const exe = machine && machine.python && machine.python.exe;
    if (typeof exe === "string" && exe && fs.existsSync(exe)) return exe;
    const res = typeof process.resourcesPath === "string" ? path.join(process.resourcesPath, "python", "python.exe") : "";
    return res && fs.existsSync(res) ? res : null;
  }

  /** the .bot.toml of our own bot for one car @returns {string} */
  function tomlFor(/** @type {string} */ dir, /** @type {any} */ list, /** @type {any} */ car, /** @type {string} */ python, /** @type {number} */ k, /** @type {number} */ skill) {
    const script = path.join(DIR, list.bot);
    const loadout = safe("bot loadout", () => (/loadout_file\s*=\s*"([^"]+)"/.exec(fs.readFileSync(String(car.botToml), "utf8")) || [])[1], null);
    // the script's path and its arguments as data: the path may hold anything
    const args = Buffer.from(JSON.stringify([script, "--skill", skill.toFixed(3)]), "utf8").toString("base64");
    const code = ["import base64,json,os,runpy,sys", `sys.argv=json.loads(base64.b64decode('${args}'))`, "sys.path.insert(0,os.path.dirname(sys.argv[0]))", "runpy.run_path(sys.argv[0],run_name='__main__')"].join("\n");
    const file = path.join(dir, `${list.id}-${k}.bot.toml`);
    const lines = [
      "# Written by BoostHub for one match.",
      "[settings]",
      `name = ${JSON.stringify(list.name.en + " Bot")}`,
      loadout ? `loadout_file = ${JSON.stringify(loadout)}` : "",
      `root_dir = ${JSON.stringify(path.dirname(python).replace(/\\/g, "/"))}`,
      `run_command = ${JSON.stringify(`.\\${path.basename(python)} -c "import base64;exec(base64.b64decode('${Buffer.from(code, "utf8").toString("base64")}'))"`)}`,
      `agent_id = "boosthub/${list.id}-${k}"`,
      "[details]",
      'developer = "BoostHub"',
      'language = "Python"',
    ];
    fs.writeFileSync(file, lines.filter(Boolean).join("\n") + "\n", "utf8");
    return file.replace(/\\/g, "/");
  }

  /**
   * The mode into the match file, and our bots onto their cars. Returns whether our starter has to run.
   * @param {any} state @param {any} fx @param {any} file the match file @param {any} paths the hub's paths
   */
  function dress(state, fx, file, paths) {
    const list = of(fx && fx.rlcRanked);
    const spec = JSON.parse(fs.readFileSync(String(file), "utf8"));
    if (!list && !spec.rlcGameMode) return false;
    delete spec.rlcGameMode;
    delete spec.rlcRlbotDir;
    if (list) {
      if (!paths || typeof paths.startMatch !== "string" || !fs.existsSync(SCRIPT)) throw new Error("the hub's match starter was not found");
      Object.assign(spec, { rlcGameMode: list.game, rlcRlbotDir: path.dirname(paths.startMatch) });
      if (list.map) spec.map = list.map;
      if (list.bots === "own" && list.bot) {
        const python = pythonExe();
        if (!python) throw new Error("the hub's Python was not found");
        const dir = path.dirname(String(file));
        const said = [];
        let k = 0;
        for (const car of spec.cars || []) {
          if (String(car.type).toLowerCase() === "human") continue;
          const want = fx.rlcRanked.bots ? fx.rlcRanked.bots[car.pid] : null;
          const rating = strengthOf(state, Number.isFinite(want) ? want : 70);
          const skill = M.skillOf(rating);
          car.botToml = tomlFor(dir, list, car, python, k++, skill);
          car.type = "rlbot";
          delete car.skill;
          said.push(`${car.name} ${skill.toFixed(2)}`);
        }
        ctx.log.info(`${list.id}: our own bots (${said.join(", ")})`);
      }
    }
    fs.writeFileSync(String(file), JSON.stringify(spec, null, 1));
    return !!list;
  }

  if (ctx.hooks.has("main:launchBotMatch")) {
    ctx.hooks.around(
      "main:launchBotMatch",
      (/** @type {Function} */ next, /** @type {any} */ file, /** @type {any[]} */ ...rest) => {
        const state = ctx.game.state();
        const fx = state && state.pendingMatch != null ? (state.fixtures || []).find((/** @type {any} */ f) => f && String(f.id) === String(state.pendingMatch)) : null;
        const paths = ctx.game.get("main", "paths");
        // (a match of a mode that cannot be set up must not start as a normal one: it would count for the mode)
        const extra = of(fx && fx.rlcRanked);
        if (extra) fx.rlcRanked.inMode = true; // (a match that came another way does not count: main.js finishLive)
        const ours = extra ? dress(state, fx, file, paths) : safe("match file", () => dress(state, fx, file, paths), false);
        if (!ours) return next(file, ...rest);
        // the starter is read as the call begins, before its first wait: the hub's own is back right after
        const usual = paths.startMatch;
        paths.startMatch = SCRIPT;
        try {
          return next(file, ...rest);
        } finally {
          paths.startMatch = usual;
        }
      },
      { anyCareer: true }
    );
  }
  /** can one be played now? Always by the rule for 2v2: it takes RLBot, a start without it (3v3 has one) knows no modes */
  const status = (/** @type {any} */ state) => o.rlStatus(state, 2);
  /** can Rocket League be told the mode in this version of the hub? */
  const can = () => ctx.hooks.has("main:launchBotMatch");

  return { of, mine, shown: (/** @type {any} */ s) => (can() ? shown(s) : []), queue, resolve, simulate, usualMmr, status, seasonEnd, view, board, ladder, placeOf: M.placeOf, dress };
};
