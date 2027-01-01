// @ts-check
"use strict";

/**
 * Challenge matches with creators (issue 139).
 *
 *  - A creator of the scene (ctx.career.creators) invites the player; how known he is and what they think of each other decide
 *    who asks. The player promises one to three tasks: more is worth more, a broken promise costs the creator's trust.
 *  - The match is a fixture beside the season (fx.rlcChallenge, fx.rlcSide): nothing of it reaches the season's numbers. Its
 *    rules come from the mutators plugin (kindOf "challenge"), Rumble from ranked's own starter.
 *  - The tasks are measured: the result's line, the report at the end of the match and the demos as they happen. What was
 *    not measured is left out. Without Rocket League the match can be simulated.
 *  - Followers, fee, trust ("creator:<id>"), the mind and the career's memory change; trust decides about the next invitation.
 */

const fs = require("fs");
const path = require("path");
const M = require("./model");

const RUMBLE = path.join(__dirname, "..", "ranked", "rlbot", "extra_match.py");
const DAY = 864e5;
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
/** days between two invitations at least, and the chance of one on a day after that */
const OFTEN = /** @type {Record<string, [number, number]>} */ ({ rare: [16, 0.1], normal: [9, 0.2], often: [5, 0.4] });
const OPEN_DAYS = 5;
const REPORT_MS = 6000;

module.exports = function activate(/** @type {any} */ ctx) {
  const store = ctx.store.define({ version: 1, defaults: () => ({ offer: null, next: null, seq: 0, list: [] }) });
  const safe = (/** @type {string} */ what, /** @type {() => any} */ f, /** @type {any} */ or) => {
    try {
      return f();
    } catch (e) {
      ctx.log.warn(`${what}:`, e);
      return or;
    }
  };
  const t = (/** @type {any} */ x, /** @type {any} */ v) => ctx.t(x, v);
  /** "3. Dezember" / "December 3" */
  const dayOf = (/** @type {any} */ iso) => (/^\d{4}-\d\d-\d\d$/.test(String(iso || "")) ? safe("date", () => new Date(iso + "T00:00:00Z").toLocaleDateString(ctx.game.language() === "de" ? "de-DE" : ctx.game.language(), { day: "numeric", month: "long", timeZone: "UTC" }), iso) : String(iso || ""));
  const isMine = (/** @type {any} */ s) => !!s && !s.kickoff && ctx.career.isPlayer(s) && !!ctx.career.player(s);
  const service = (/** @type {string} */ id) => (ctx.services.has(id) ? safe(id, () => ctx.services.get(id), null) : null);
  const often = (/** @type {any} */ s) => ctx.settings.get("often", s) || "normal";
  const plus = (/** @type {string} */ iso, /** @type {number} */ n) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
  const creator = (/** @type {any} */ id) => ctx.career.creators.get(id);
  const rel = (/** @type {any} */ s, /** @type {any} */ c) => ctx.career.score(`creator:${c.id}`, s.userPlayerId, s);
  const scale = (/** @type {any} */ s) => {
    const real = safe("economy", () => ctx.game.get("league", "realMoney"), null);
    return typeof real === "function" ? (real(s) ? 1 : 10) : 1;
  };
  /** the biggest channel of the player: Y, YouTube or Twitch */
  function reach(/** @type {any} */ s) {
    const hub = service("creator-hub");
    const r = hub && hub.reach ? safe("reach", () => hub.reach(s), null) : null;
    return Math.max(Number((ctx.career.player(s) || {}).followers) || 0, r ? Number(r.youtube) || 0 : 0, r ? Number(r.twitch) || 0 : 0);
  }
  const canRules = () => ctx.services.has("mutators") && ctx.hooks.has("main:launchBotMatch");
  const canRumble = () => ctx.hooks.has("main:launchBotMatch") && fs.existsSync(RUMBLE);
  const canPlay = (/** @type {any} */ f) => (f.mode ? canRumble() : canRules());

  // ------------------------------------------------------------------ invitations

  function invite(/** @type {any} */ s, /** @type {any} */ d) {
    const rand = ctx.career.rand(`creator-challenge:${s.currentDate}:${d.seq}`);
    const mine = reach(s);
    const last = d.list.slice(0, 3).map((/** @type {any} */ x) => x.creator);
    const list = ctx.career.creators.list().filter((/** @type {any} */ c) => !last.includes(c.id) && M.mayInvite(c, mine, rel(s, c)));
    if (!list.length) return null;
    const weights = list.map((/** @type {any} */ c) => M.weightOf(c, mine, rel(s, c)));
    let at = rand() * weights.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0);
    const c = list[weights.findIndex((/** @type {number} */ w) => (at -= w) <= 0)] || list[0];
    const before = d.list[0] && d.list[0].format;
    const formats = M.FORMATS.filter((f) => canPlay(f) && f.id !== before);
    if (!formats.length) return null;
    const f = formats[Math.floor(rand() * formats.length)];
    d.seq++;
    d.offer = { id: `${s.currentDate}:${d.seq}`, creator: c.id, format: f.id, date: s.currentDate, until: plus(s.currentDate, OPEN_DAYS), promised: 0 };
    ctx.career.mail({ title: t(L("{name} will ein Video mit dir drehen", "{name} wants to make a video with you"), { name: c.name }), body: t(L("Das Format heisst «{format}». Unter Karriere → Creator-Challenges sagst du zu oder ab. Die Einladung gilt bis {date}.", "The format is called \"{format}\". Say yes or no under Career → Creator challenges. The invitation stands until {date}."), { format: t(f.name), date: dayOf(d.offer.until) }) }, s);
    ctx.log.info(`creator challenge: ${c.name} (${c.followers}) asks for "${f.id}", reach ${mine}`);
    return d.offer;
  }

  /** a promise that was not kept */
  function missed(/** @type {any} */ s, /** @type {any} */ d) {
    const c = creator(d.offer.creator);
    if (c) {
      ctx.career.relate(`creator:${c.id}`, s.userPlayerId, -12, "challenge missed");
      ctx.career.remember({ type: "creator:challenge", text: `${s.userPlayerId} did not show up for the video with ${c.name}`, players: [s.userPlayerId], data: { creator: c.id, missed: true } });
      ctx.career.mail({ title: t(L("{name} hat vergeblich auf dich gewartet", "{name} waited for you in vain"), { name: c.name }), body: t(L("Du hattest das Video zugesagt und bist nicht gekommen. {name} vertraut dir jetzt weniger und fragt so bald nicht wieder.", "You had agreed to the video and did not come. {name} trusts you less now and will not ask again soon."), { name: c.name }) }, s);
      d.list.unshift({ date: s.currentDate, creator: c.id, name: c.name, format: d.offer.format, missed: true, tasks: [], fans: 0, fee: 0, rel: -12 });
      d.list.length = Math.min(d.list.length, 20);
    }
  }
  const rest = (/** @type {any} */ s, /** @type {any} */ d) => (d.next = plus(s.currentDate, (OFTEN[often(s)] || OFTEN.normal)[0]));

  function day(/** @type {any} */ s) {
    if (!isMine(s) || !s.currentDate) return;
    const d = store.get(s);
    if (!d) return;
    if (d.offer && s.currentDate > d.offer.until && !open(s).length) {
      if (d.offer.promised) missed(s, d);
      d.offer = null;
      rest(s, d);
    }
    if (d.offer || often(s) === "off") return;
    // (a new career starts in peace)
    if (!d.next) d.next = plus(s.currentDate, 6);
    if (s.currentDate < d.next) return;
    if (ctx.career.rand(`creator-challenge:day:${s.currentDate}`)() < (OFTEN[often(s)] || OFTEN.normal)[1]) invite(s, d);
  }
  ctx.events.on("game:day-advanced", (/** @type {any} */ e) => safe("day", () => day((e && e.state) || ctx.game.state()), null));

  const tasksOf = (/** @type {any} */ o, /** @type {number} */ n) => (M.formatOf(o.format) || M.FORMATS[0]).tasks.slice(0, n);

  function answer(/** @type {any} */ s, /** @type {any} */ q) {
    const d = isMine(s) ? store.get(s) : null;
    if (!d || !d.offer) return { ok: false, error: "gone" };
    if (d.offer.promised) return { ok: false, error: "promised" };
    if (!q || !q.tasks) {
      // a friendly no costs nothing
      d.offer = null;
      rest(s, d);
      return { ok: true };
    }
    const c = creator(d.offer.creator);
    const n = Math.round(Number(q.tasks));
    if (!c || !(n >= M.leastTasks(c) && n <= 3)) return { ok: false, error: "gone" };
    d.offer.promised = n;
    // what was agreed stays, however the followers change until the match
    Object.assign(d.offer, M.offerOf(c, { reach: reach(s), rel: rel(s, c), tasks: n, scale: scale(s) }));
    return { ok: true };
  }

  // ------------------------------------------------------------------ the match

  /** @type {Map<number, any>} people of the video who are no players of this world */
  const cast = new Map();
  /** @type {(() => void)[]} */
  let offs = [];
  /** @type {{ fid: any, demos: number, report: any, timer: any }|null} what is counted while the match runs */
  let live = null;
  let startedAt = 0;
  const open = (/** @type {any} */ s) => (Array.isArray(s && s.fixtures) ? s.fixtures.filter((/** @type {any} */ f) => f && f.rlcChallenge) : []);
  const take = (/** @type {any} */ s, /** @type {any} */ fid) => (s.fixtures = s.fixtures.filter((/** @type {any} */ f) => !(f && f.id === fid)));
  function stop() {
    for (const off of offs.splice(0)) safe("stop", off, null);
    cast.clear();
    if (live && live.timer) clearTimeout(live.timer);
    live = null;
  }
  /** a match that never ended leaves nothing behind: the promise still stands */
  function drop(/** @type {any} */ s) {
    if (!open(s).some((/** @type {any} */ f) => !f.played)) return;
    s.fixtures = s.fixtures.filter((/** @type {any} */ f) => !(f && f.rlcChallenge && !f.played));
    stop();
  }

  const person = (/** @type {number} */ id, /** @type {string} */ name, /** @type {number} */ rating) => ({ id, name, rating, potential: rating, age: 24, career: {}, season: { games: 0, goals: 0, assists: 0, saves: 0, shots: 0, mvps: 0, wins: 0, losses: 0 } });
  /** who plays: alone against the creator, else beside the creator against two or three of the scene @param {any} s @param {any} c @param {any} f @param {string} key */
  function sides(s, c, f, key) {
    const rand = ctx.career.rand(`creator-challenge:cast:${key}`);
    const host = person(2960000, c.name, M.ratingOf(c));
    if (f.size === 1) return { mates: [], opps: [host] };
    const pool = ctx.career.creators.list().filter((/** @type {any} */ x) => x.id !== c.id && x.focus === "rl").map((/** @type {any} */ x) => ({ x, r: rand() + Math.abs(x.tier - c.tier) * 0.12 })).sort((/** @type {any} */ a, /** @type {any} */ b) => a.r - b.r).slice(0, f.size * 2 - 2);
    const all = pool.map((/** @type {any} */ p, /** @type {number} */ i) => person(2960001 + i, p.x.name, M.ratingOf(p.x)));
    return { mates: [host, ...all.slice(0, f.size - 2)], opps: all.slice(f.size - 2, f.size * 2 - 2) };
  }

  function play(/** @type {any} */ s, /** @type {any} */ q) {
    const d = isMine(s) ? store.get(s) : null;
    const o = d && d.offer;
    if (!o || !o.promised) return { ok: false, error: "gone" };
    const c = creator(o.creator);
    const f = M.formatOf(o.format);
    if (!c || !f) return { ok: false, error: "gone" };
    if (ctx.game.matchRunning()) return { ok: false, error: "match" };
    const u = ctx.career.player(s);
    const { mates, opps } = sides(s, c, f, o.id);
    if (!q || q.how !== "rl") {
      const mean = (/** @type {any[]} */ l) => l.reduce((n, p) => n + p.rating, 0) / l.length;
      const m = M.simulate(f, mean([u, ...mates]), mean(opps), ctx.career.rand(`creator-challenge:sim:${o.id}`));
      return { ok: true, result: finish(s, d, m, "sim") };
    }
    if (!canPlay(f)) return { ok: false, error: "rules" };
    const start = safe("playMatch", () => ctx.game.get("main", "playMatch"), null);
    const home = (s.teams || []).find((/** @type {any} */ x) => x && x.id === s.userTeamId) || (s.teams || [])[0];
    const away = (s.teams || []).find((/** @type {any} */ x) => x && home && x.id !== home.id && !x.national && !x.duelSide);
    if (typeof start !== "function" || !home || !away) return { ok: false, error: "rl" };
    stop();
    drop(s);
    for (const p of [...mates, ...opps]) cast.set(p.id, p);
    const fid = (Number(s.nextId) || 9000) + 1;
    s.nextId = fid + 1;
    const fx = {
      id: fid, kickoff: true, teamSize: f.size, lineups: { [home.id]: [u.id, ...mates.map((p) => p.id)], [away.id]: opps.map((p) => p.id) }, homeId: home.id, awayId: away.id, date: s.currentDate, played: false, overtime: false, userPlayed: false,
      bestOf: 1, games: [], homeWins: 0, awayWins: 0, homeGoals: 0, awayGoals: 0, scorerIds: [], assistIds: [], stage: "ranked", mode: "ranked", round: 0,
      rlcChallenge: { offer: o.id, format: f.id, set: f.set || null, mode: f.mode || null, done: false },
      rlcSide: { event: t(f.name), round: "", my: f.size > 1 ? `Team ${c.name}` : u.name, opp: f.size > 1 ? `Team ${opps[0].name}` : opps[0].name, mine: [u, ...mates].map((p) => p.name), theirs: opps.map((p) => p.name) },
    };
    s.fixtures = Array.isArray(s.fixtures) ? s.fixtures : [];
    s.fixtures.push(fx);
    wire(fx, c, f, o);
    startedAt = Date.now();
    const failed = () => (take(s, fid), stop());
    try {
      const p = start(fid, false);
      if (p && typeof p.then === "function") p.catch((/** @type {any} */ e) => (ctx.log.warn("the challenge did not start:", e), failed()));
    } catch (e) {
      ctx.log.warn("the challenge did not start:", e);
      failed();
      return { ok: false, error: "rl" };
    }
    return { ok: true, launched: true };
  }

  /** everything that listens only while this match is played */
  function wire(/** @type {any} */ fx, /** @type {any} */ c, /** @type {any} */ f, /** @type {any} */ o) {
    const any = { careers: ["player"] };
    const tasks = tasksOf(o, o.promised);
    const now = (/** @type {any} */ st) => !!st && st.pendingMatch === fx.id;
    live = { fid: fx.id, demos: 0, report: null, timer: null };
    const cs = service("career-sync");
    if (cs && cs.keepStatsOut) offs.push(...cs.keepStatsOut((/** @type {any} */ x) => !!(x && x.rlcChallenge)));
    if (ctx.hooks.has("league:playerById")) offs.push(ctx.hooks.around("league:playerById", (/** @type {any} */ next, /** @type {any} */ st, /** @type {any} */ id, /** @type {any[]} */ ...r) => cast.get(Number(id)) || next(st, id, ...r), any));
    if (f.mode && ctx.hooks.has("main:launchBotMatch"))
      offs.push(
        ctx.hooks.around("main:launchBotMatch", (/** @type {any} */ next, /** @type {any} */ file, /** @type {any[]} */ ...r) => {
          const paths = ctx.game.get("main", "paths");
          if (!now(ctx.game.state()) || !paths || typeof paths.startMatch !== "string") return next(file, ...r);
          const spec = JSON.parse(fs.readFileSync(String(file), "utf8"));
          fs.writeFileSync(String(file), JSON.stringify({ ...spec, rlcGameMode: f.mode, rlcRlbotDir: path.dirname(paths.startMatch) }, null, 1));
          const usual = paths.startMatch;
          paths.startMatch = RUMBLE;
          try {
            return next(file, ...r);
          } finally {
            paths.startMatch = usual;
          }
        }, any)
      );
    const said = new Set();
    const say = (/** @type {any} */ x, /** @type {number} */ i) => {
      if (said.has(i)) return;
      said.add(i);
      ctx.rl.notice({ title: L("Aufgabe geschafft", "Task done"), text: t(M.textOf(x), { n: x.n }), color: "#5fd38d", seconds: 4 });
    };
    const count = { goals: 0, saves: 0, demos: 0 };
    const me = (/** @type {any} */ e) => e.my && (f.size === 1 || String(e.player || "").toLowerCase() === String((ctx.career.player() || {}).name || "").toLowerCase());
    const hear = (/** @type {string} */ name, /** @type {"goals"|"saves"|"demos"} */ key) =>
      offs.push(
        ctx.rl.on(name, (/** @type {any} */ e) => {
          if (!live || !now(ctx.game.state()) || !me(e)) return;
          count[key]++;
          live.demos = count.demos;
          tasks.forEach((x, i) => x.k === key && count[key] >= x.n && say(x, i));
        })
      );
    hear("goal", "goals");
    hear("save", "saves");
    hear("epic-save", "saves");
    hear("demo", "demos");
    // what was promised, once, in a box that goes by itself: the text of a notice is too small for three tasks
    offs.push(ctx.rl.on("kickoff", () => now(ctx.game.state()) && ctx.rl.panel("tasks", { title: f.name, color: "#74dcec", position: "middle-left", seconds: 14, lines: tasks.map((x) => ({ text: t(M.textOf(x), { n: x.n }), size: "medium" })) })));
    offs.push(() => ctx.rl.panel("tasks", null));
    offs.push(ctx.rl.on("report", (/** @type {any} */ r) => live && (live.report = r)));
    if (ctx.hooks.has("league:applyUserResult"))
      offs.push(
        ctx.hooks.after("league:applyUserResult", (/** @type {any} */ r, /** @type {any[]} */ args) => {
          const [st, done] = args;
          if (done && done.id === fx.id && done.played && live && !live.timer) {
            // the report comes from Rocket League, a moment before or after the result
            if (live.report) live.timer = setTimeout(() => played(st, done), 0);
            else live.timer = setTimeout(() => played(st, done), REPORT_MS);
          }
          return r;
        }, any)
      );
  }

  /** the video is recorded: the numbers of the match against the promise */
  function played(/** @type {any} */ s, /** @type {any} */ fx) {
    if (!fx || fx.rlcChallenge.done) return;
    // (another career was opened in these seconds: it is settled when this one is loaded again)
    if (ctx.game.state() !== s) return void stop();
    fx.rlcChallenge.done = true;
    const seen = live && live.fid === fx.id ? live : null;
    const d = store.get(s);
    const g = (fx.games || [])[0] || {};
    const line = (g.homeLines || []).find((/** @type {any} */ l) => l && l.id === s.userPlayerId);
    const won = (Number(g.homeGoals) || 0) > (Number(g.awayGoals) || 0);
    const counts = !!(d && d.offer && d.offer.id === fx.rlcChallenge.offer);
    if (counts) finish(s, d, M.metricsOf({ won, line, report: seen && seen.report, demos: seen && ctx.rl.running ? seen.demos : null }), "rl", g);
    if (counts) ctx.events.emit("match:played", { state: s, fixture: fx });
    take(s, fx.id);
    stop();
    safe("save", () => ctx.game.save(), null);
  }

  function finish(/** @type {any} */ s, /** @type {any} */ d, /** @type {any} */ m, /** @type {string} */ how, /** @type {any} */ g) {
    const o = d.offer;
    const c = creator(o.creator);
    const f = M.formatOf(o.format);
    const u = ctx.career.player(s);
    const r = M.settle(tasksOf(o, o.promised), m, { fans: o.fans, fee: o.fee });
    const name = c ? c.name : "?";
    u.followers = (Number(u.followers) || 0) + r.fans;
    if (r.fee > 0) ctx.career.money(r.fee, t(L("Challenge-Video mit {name}", "Challenge video with {name}"), { name }), s);
    if (c) ctx.career.relate(`creator:${c.id}`, u.id, r.rel, "challenge video");
    ctx.career.nudge(u, { mind: r.mind, fatigue: 3 }, "creator challenge");
    ctx.career.remember({ type: "creator:challenge", text: `${u.name} and ${name}: ${r.done}/${r.of} tasks`, players: [u.id], data: { creator: o.creator, format: o.format, done: r.done, of: r.of } });
    if (c)
      ctx.career.post(
        {
          name: c.name, handle: c.handle, followers: c.followers, kind: "creator",
          text: t(r.all ? L("«{format}» mit {me}: jede Aufgabe geschafft! Das Video ist online.", "\"{format}\" with {me}: every task done! The video is up.") : r.done ? L("«{format}» mit {me}: {a} von {b} Aufgaben geschafft. Das Video ist online.", "\"{format}\" with {me}: {a} of {b} tasks done. The video is up.") : L("«{format}» mit {me}: das ging ziemlich schief. Das Video ist trotzdem online.", "\"{format}\" with {me}: that went pretty wrong. The video is up anyway."), { format: t(f && f.name), me: u.name, a: r.done, b: r.of }),
        },
        s
      );
    const entry = { date: s.currentDate, creator: o.creator, name, format: o.format, how, tasks: r.tasks, done: r.done, of: r.of, fans: r.fans, fee: r.fee, rel: r.rel, score: g ? `${Number(g.homeGoals) || 0}:${Number(g.awayGoals) || 0}` : null };
    d.list.unshift(entry);
    d.list.length = Math.min(d.list.length, 20);
    d.offer = null;
    rest(s, d);
    ctx.log.info(`creator challenge "${o.format}" with ${name} (${how}): ${r.done}/${r.of}, +${r.fans} followers, fee ${r.fee}`);
    return entry;
  }

  ctx.events.on("game:career-loaded", (/** @type {any} */ e) => {
    const s = (e && e.state) || ctx.game.state();
    if (!isMine(s)) return;
    safe("career loaded", () => {
      drop(s);
      for (const f of open(s)) f.rlcChallenge.done ? take(s, f.id) : played(s, f);
    }, null);
  });
  ctx.events.on("game:match-finished", (/** @type {any} */ e) => e && e.ok === false && drop(e.state || ctx.game.state()));

  // ------------------------------------------------------------------ for the window

  ctx.ui.snapshot((/** @type {any} */ s) => {
    if (!isMine(s)) return undefined;
    // a match that was cancelled tells nobody (not in the first moments, while it is only being started)
    if (s.pendingMatch == null && !ctx.game.matchRunning() && Date.now() - startedAt > 30000) drop(s);
    const o = (store.get(s) || {}).offer;
    return { on: often(s) !== "off", offer: o ? { id: o.id, promised: o.promised, until: o.until } : null };
  });

  function view(/** @type {any} */ s) {
    const d = isMine(s) ? store.get(s) : null;
    if (!d) return null;
    const mine = reach(s);
    const o = d.offer;
    const c = o && creator(o.creator);
    const f = o && M.formatOf(o.format);
    const rules = f && f.set && service("mutators") ? service("mutators").names(f.set) : [];
    const people = c && f ? sides(s, c, f, o.id) : null;
    return {
      today: s.currentDate, reach: mine, paidFrom: M.PAID_FROM, on: often(s) !== "off",
      offer: o && c && f && people ? {
        id: o.id, until: o.until, promised: o.promised, creator: { id: c.id, name: c.name, platform: c.platform, followers: c.followers, rel: rel(s, c) },
        format: { id: f.id, name: f.name, line: f.line, size: f.size, rules }, mates: people.mates.map((p) => p.name), opps: people.opps.map((p) => p.name),
        options: [1, 2, 3].filter((n) => (o.promised ? n === o.promised : n >= M.leastTasks(c))).map((n) => ({ n, tasks: tasksOf(o, n).map((x) => ({ ...x, text: M.textOf(x) })), ...(o.promised ? { fans: o.fans, fee: o.fee } : M.offerOf(c, { reach: mine, rel: rel(s, c), tasks: n, scale: scale(s) })) })),
      } : null,
      list: d.list.map((/** @type {any} */ x) => ({ ...x, formatName: (M.formatOf(x.format) || {}).name || x.format, tasks: (x.tasks || []).map((/** @type {any} */ y) => ({ ...y, text: M.textOf(y) })) })),
      friends: ctx.career.creators.list().map((/** @type {any} */ x) => ({ name: x.name, rel: rel(s, x) })).filter((/** @type {any} */ x) => x.rel).sort((/** @type {any} */ a, /** @type {any} */ b) => b.rel - a.rel).slice(0, 6),
    };
  }
  ctx.actions.register("view", () => view(ctx.game.state()), { duringMatch: true });
  ctx.actions.register("answer", (/** @type {any} */ q) => answer(ctx.game.state(), q), { saves: true });
  ctx.actions.register("play", (/** @type {any} */ q) => play(ctx.game.state(), q), { saves: true });
  ctx.services.provide("creator-challenges", { invite: (/** @type {any} */ s) => (isMine(s) ? invite(s, store.get(s)) : null), view });
};
