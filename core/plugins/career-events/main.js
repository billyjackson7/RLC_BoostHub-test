// @ts-check
"use strict";

/**
 * Events beside the matches (issue 145): events.js says what can happen and what each choice does, this file decides when,
 * carries it out on the career and keeps what lasts:
 *
 *  - data.pc: the player's PC is broken. data.ban: caught boosting. Both close ranked (service "career-events", rankedBlock; the
 *    ranked plugin and the ranked tournaments ask it), a broken PC takes most of the training too.
 *  - data.shift: somebody plays weaker or stronger on some days (rating modifier: it counts for the bots in Rocket League and
 *    in simulated matches).
 *  - An absence is the game's own (league startAbsence): the line-ups, the bots and the opponents deal with it as always.
 *
 * One event at a time; who says nothing for three days gets what silence means.
 */

const { EVENTS, BAN_DAYS } = require("./events");

const DAY = 864e5;
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const OFTEN = /** @type {Record<string, [number, number]>} */ ({ rare: [16, 0.08], normal: [8, 0.15], often: [4, 0.3] });
const OPEN_DAYS = 3;
/** the reason the game shows everywhere (it is written in English there) */
const REASONS = {
  power: { t: "a power cut across the whole block", cat: "setup" },
  net: { t: "an ISP outage with no fix date", cat: "setup" },
  family: { t: "a family emergency", cat: "private" },
  storm: { t: "a storm that took the network down", cat: "setup" },
};

module.exports = function activate(/** @type {any} */ ctx) {
  const store = ctx.store.define({ version: 1, defaults: () => ({ now: null, next: null, seq: 0, hint: null, later: [], pc: null, ban: null, shift: [], list: [] }) });
  const safe = (/** @type {string} */ what, /** @type {() => any} */ f, /** @type {any} */ or) => {
    try {
      return f();
    } catch (e) {
      ctx.log.warn(`${what}:`, e);
      return or;
    }
  };
  /** "3. Dezember" / "December 3" */
  const dayOf = (/** @type {any} */ iso) => (/^\d{4}-\d\d-\d\d$/.test(String(iso || "")) ? safe("date", () => new Date(iso + "T00:00:00Z").toLocaleDateString(ctx.game.language() === "de" ? "de-DE" : ctx.game.language(), { day: "numeric", month: "long", timeZone: "UTC" }), iso) : String(iso || ""));
  const t = (/** @type {any} */ x, /** @type {any} */ v) => {
    /** @type {any} */
    const w = { ...v };
    for (const k of ["until", "date", "on", "gone", "back"]) if (w[k]) w[k] = dayOf(w[k]);
    return ctx.t(x, w);
  };
  const alive = (/** @type {any} */ s) => !!s && !s.kickoff && !!s.currentDate && Array.isArray(s.players) && Array.isArray(s.teams);
  const often = (/** @type {any} */ s) => ctx.settings.get("often", s) || "normal";
  const plus = (/** @type {string} */ iso, /** @type {number} */ n) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
  const scale = (/** @type {any} */ s) => {
    const real = safe("economy", () => ctx.game.get("league", "realMoney"), null);
    return typeof real === "function" ? (real(s) ? 1 : 10) : 1;
  };
  const cash = (/** @type {number} */ n) => "$" + Math.round(n).toLocaleString("en-US");
  const here = (/** @type {any} */ s, /** @type {any} */ p) => p && !p.retired && !(p.absence && p.absence.until >= s.currentDate);

  /** the career as the events see it: reading and every change they may make */
  function tools(/** @type {any} */ s, /** @type {any} */ d, /** @type {string} */ key) {
    const rand = ctx.career.rand(`career-events:${key}`);
    const mine = ctx.career.isPlayer(s) ? ctx.career.player(s) : null;
    const player = (/** @type {any} */ id) => s.players.find((/** @type {any} */ p) => p && p.id === id);
    /** everybody who is played by a friend decides for himself: no event does anything to him */
    /** @type {Set<number>} */
    const people = safe("people", () => (ctx.services.has("together") ? ctx.services.get("together").people() : null), null) || new Set();
    /** @type {any} */
    const x = {
      data: d, today: s.currentDate, rand, player: () => mine || {},
      plus: (/** @type {number} */ n) => plus(s.currentDate, n),
      dayAfter: (/** @type {string} */ iso) => plus(iso, 1),
      round: (/** @type {number} */ n) => Math.round((n * scale(s)) / 10) * 10,
      cash,
      pick: (/** @type {any[]} */ l) => (l.length ? l[Math.floor(rand() * l.length)] : null),
      shuffle: (/** @type {any[]} */ l) => l.map((p) => ({ p, r: rand() })).sort((a, b) => a.r - b.r).map((y) => y.p),
      fans: () => (mine ? Number(mine.followers) || 0 : 0),
      club: () => (s.userTeamId >= 0 ? s.teams.find((/** @type {any} */ c) => c && c.id === s.userTeamId) : null) || null,
      /** the players of the user's club who can play, without the user (a manager has a hidden player too) and friends */
      mates: () => (s.userTeamId >= 0 ? s.players.filter((/** @type {any} */ p) => p && p.teamId === s.userTeamId && p.id !== s.userPlayerId && !p.isUser && !people.has(Number(p.id)) && here(s, p)) : []),
      squadOf: (/** @type {any} */ id) => s.players.filter((/** @type {any} */ p) => p && id != null && id >= 0 && p.teamId === id && !p.retired),
      creators: () => ctx.career.creators.list().filter((/** @type {any} */ c) => c.focus === "rl" && c.followers <= Math.max(400000, x.fans() * 60) && ctx.career.score(`creator:${c.id}`, s.userPlayerId, s) > -20),
      nextSeries: (/** @type {number} */ days) => (s.fixtures || []).filter((/** @type {any} */ f) => f && !f.played && !f.kickoff && !f.rlcRanked && s.userTeamId >= 0 && (f.homeId === s.userTeamId || f.awayId === s.userTeamId) && f.date > s.currentDate && f.date <= plus(s.currentDate, days))[0],
      /** a country where several players of other clubs live; never more than one of a team, so nobody is without a line-up */
      nationInTrouble() {
        /** @type {Record<string, any[]>} */
        const by = {};
        for (const p of s.players) if (p && p.nation && p.teamId >= 0 && p.teamId !== s.userTeamId && !people.has(Number(p.id)) && here(s, p)) (by[p.nation] = by[p.nation] || []).push(p);
        const lands = Object.keys(by).filter((n) => new Set(by[n].map((p) => p.teamId)).size >= 3).sort();
        const nation = x.pick(lands);
        if (!nation) return null;
        const teams = new Set();
        return { nation, players: x.shuffle(by[nation]).filter((/** @type {any} */ p) => !teams.has(p.teamId) && !!teams.add(p.teamId)).slice(0, 3 + Math.floor(rand() * 3)) };
      },
      // ---- changes
      earn: (/** @type {number} */ n, /** @type {any} */ note) => ctx.career.money(n, t(note), s),
      me: (/** @type {any} */ change, /** @type {string} */ why) => mine && ctx.career.nudge(mine, change, why),
      nudge: (/** @type {any} */ id, /** @type {any} */ change, /** @type {string} */ why) => player(id) && ctx.career.nudge(player(id), change, why),
      mood: (/** @type {any} */ id, /** @type {number} */ by) => player(id) && ctx.career.morale(player(id), by),
      relate: (/** @type {any} */ from, /** @type {number} */ by) => mine && ctx.career.relate(from, mine.id, by, "event"),
      /** a team-mate and the user, both ways (a manager has no player in the team: then it is the mood) */
      bond(/** @type {any} */ id, /** @type {number} */ by) {
        if (!mine) return void x.mood(id, by / 2);
        ctx.career.relate(id, mine.id, by, "event");
        ctx.career.relate(mine.id, id, by, "event");
      },
      between: (/** @type {any} */ a, /** @type {any} */ b, /** @type {number} */ by) => (ctx.career.relate(a, b, by, "event"), ctx.career.relate(b, a, by, "event")),
      addFans(/** @type {number} */ share, /** @type {number} */ lo, /** @type {number} */ hi) {
        const n = Math.round(Math.max(lo, Math.min(hi, x.fans() * share)) * (0.8 + rand() * 0.4));
        if (mine) mine.followers = x.fans() + n;
        return n.toLocaleString("en-US");
      },
      /** a player gets better known by so large a part */
      known(/** @type {any} */ id, /** @type {number} */ share) {
        const p = player(id);
        if (p) p.followers = Math.round((Number(p.followers) || 0) * (1 + share) + 50);
      },
      post: (/** @type {any} */ text, /** @type {any} */ v) => mine && ctx.career.post({ name: mine.name, handle: String(mine.name).replace(/\W+/g, ""), mine: true, explicit: true, text: t(text, v) }, s),
      /** the game's own absence; until when, or null @returns {string|null} */
      away(/** @type {any} */ p, /** @type {keyof typeof REASONS} */ why, /** @type {number} */ days) {
        const start = safe("startAbsence", () => ctx.game.get("league", "startAbsence"), null);
        if (typeof start !== "function" || p.absence && p.absence.until >= s.currentDate) return null;
        safe("absence", () => start(s, rand, p, { ...REASONS[why], lo: days, hi: days }, days), null);
        return p.absence && p.absence.until >= s.currentDate ? p.absence.until : null;
      },
      back(/** @type {any} */ id, days = 1) {
        const p = player(id);
        if (!p || !p.absence) return;
        // "until" is the last day away
        const last = plus(s.currentDate, days - 1);
        if (p.absence.until > last) p.absence.until = last;
        if (p.absence.days) p.absence.days = Math.max(1, Math.round((Date.parse(last) - Date.parse(p.absence.since || s.currentDate)) / DAY) + 1);
      },
      weaker: (/** @type {any} */ pid, /** @type {string} */ on, /** @type {number} */ by) => d.shift.push({ pid, from: on, to: on, by: -by }),
      /** plays better or worse from tomorrow on, for so many days */
      form: (/** @type {any} */ pid, /** @type {number} */ days, /** @type {number} */ by) => d.shift.push({ pid, from: plus(s.currentDate, 1), to: plus(s.currentDate, days), by }),
      later: (/** @type {number} */ days, /** @type {string} */ what) => d.later.push({ on: plus(s.currentDate, days), what }),
      again: (/** @type {any} */ e) => (d.again = { ...e, on: plus(s.currentDate, 1) }),
      follow: (/** @type {string} */ kind) => (d.follow = kind),
    };
    return x;
  }

  // ------------------------------------------------------------------ what happens when

  const say = (/** @type {any} */ s, /** @type {any} */ e) => ({ ...e, pay: e.pay != null ? cash(e.pay) : "", names: (e.names || []).join(", ") });
  const note = (/** @type {any} */ s, /** @type {any} */ d, /** @type {any} */ row) => {
    d.list.unshift({ date: s.currentDate, ...row });
    d.list.length = Math.min(d.list.length, 25);
  };

  /** @param {any} s @param {any} d @param {string} kind @param {any} [data] what is known already */
  function begin(s, d, kind, data) {
    const def = EVENTS[kind];
    if (!def || !def.who.includes(ctx.career.isPlayer(s) ? "player" : "manager")) return null;
    const x = tools(s, d, `${kind}:${s.currentDate}:${d.seq}`);
    const made = data && data.made ? data : safe(kind, () => def.make(x), null);
    if (!made) return null;
    d.seq++;
    const e = { ...data, ...made, made: true, id: `${s.currentDate}:${d.seq}`, kind, date: s.currentDate, until: plus(s.currentDate, OPEN_DAYS) };
    const v = say(s, e);
    const title = t(def.title, v);
    const text = t(def.text(e), v);
    if (def.auto) {
      note(s, d, { kind, title, text, tone: "" });
      ctx.career.news({ headline: title, body: text, category: "league" }, s);
      return e;
    }
    d.now = e;
    ctx.career.mail({ title, body: `${text}\n\n${t(L("Entscheide dich unter Karriere → Ereignisse.", "Decide under Career → Events."))}` }, s);
    ctx.log.info(`event "${kind}" on ${s.currentDate}`);
    return e;
  }

  function choose(/** @type {any} */ s, /** @type {any} */ q) {
    const d = alive(s) ? store.get(s) : null;
    const e = d && d.now;
    if (!e || (q && q.id && q.id !== e.id)) return { ok: false, error: "gone" };
    const def = EVENTS[e.kind];
    const x = tools(s, d, `${e.kind}:${e.id}:do`);
    const c = def && def.choices(e, x).filter(Boolean).find((/** @type {any} */ o) => o.id === (q && q.choice));
    if (!c) return { ok: false, error: "gone" };
    const v = say(s, e);
    if (c.cost && !ctx.career.money(-x.round(c.cost), `${t(def.title, v)}: ${t(c.label, v)}`, s)) return { ok: false, error: "money" };
    d.now = null;
    d.next = plus(s.currentDate, (OFTEN[often(s)] || OFTEN.normal)[0]);
    const r = c.run(e, x);
    if (r) {
      const text = t(r.text, { ...v, ...r.vars });
      note(s, d, { kind: e.kind, title: t(def.title, v), text, chosen: t(c.label, v), tone: r.tone, idle: !!q.idle });
      ctx.career.remember({ type: "event:" + e.kind, text, players: [e.pid, e.pid2, ctx.career.isPlayer(s) ? s.userPlayerId : null].filter((/** @type {any} */ p) => p != null), data: { choice: c.id } });
      if (q.idle) ctx.career.mail({ title: t(def.title, v), body: text }, s);
    }
    ctx.log.info(`event "${e.kind}": ${c.id}${q.idle ? " (no answer)" : ""}`);
    const follow = d.follow;
    delete d.follow;
    if (follow) begin(s, d, follow);
    return { ok: true, text: r ? t(r.text, { ...v, ...r.vars }) : "", tone: r ? r.tone : "" };
  }

  /** the boosting came out */
  function caught(/** @type {any} */ s, /** @type {any} */ d, days = BAN_DAYS, how = "boost") {
    if (!ctx.career.isPlayer(s)) return;
    const x = tools(s, d, `caught:${s.currentDate}`);
    const me = x.player();
    const sold = how === "sold"; // the user's own account (plugin boosting, buyers.js)
    d.ban = { until: x.plus(days), ...(sold ? { how } : {}) };
    const lost = Math.round(x.fans() * 0.04);
    me.followers = Math.max(0, x.fans() - lost);
    x.me({ mind: -7 }, "banned");
    if (x.club()) x.relate(`coach:${x.club().id}`, -12);
    for (const p of x.mates()) ctx.career.relate(p.id, me.id, -5, "boosting");
    const text = t(sold ? L("{name} hat sein Ranked-Konto verkauft und ist bis zum {until} für Ranked gesperrt.", "{name} sold their ranked account and is banned from ranked until {until}.") : L("{name} hat fremde Konten hochgespielt und ist bis zum {until} für Ranked gesperrt.", "{name} played other people's accounts up and is banned from ranked until {until}."), { name: me.name, until: d.ban.until });
    ctx.career.news({ headline: t(L("Ranked-Sperre für {name}", "Ranked ban for {name}"), { name: me.name }), body: text, category: "league", playerId: me.id }, s);
    ctx.career.mail({ title: t(L("Du bist für Ranked gesperrt", "You are banned from ranked")), body: t(sold ? L("Der Verkauf deines Kontos ist aufgeflogen. Bis zum {until} kannst du kein Ranked spielen. {lost} Leute folgen dir nicht mehr, und dein Trainer ist sauer.", "The sale of your account came out. You cannot play ranked until {until}. {lost} people do not follow you any more, and your coach is angry.") : L("Das Boosting ist aufgeflogen. Bis zum {until} kannst du kein Ranked spielen. {lost} Leute folgen dir nicht mehr, und dein Trainer ist enttäuscht.", "The boosting came out. You cannot play ranked until {until}. {lost} people no longer follow you, and your coach is disappointed."), { until: d.ban.until, lost: lost.toLocaleString("en-US") }) }, s);
    note(s, d, { kind: "boost", title: t(sold ? L("Der Kontoverkauf ist aufgeflogen", "The account sale came out") : L("Das Boosting ist aufgeflogen", "The boosting came out")), text, tone: "bad" });
  }

  function day(/** @type {any} */ s) {
    if (!alive(s)) return;
    const d = store.get(s);
    if (!d) return;
    const today = s.currentDate;
    d.shift = d.shift.filter((/** @type {any} */ w) => w.to >= today);
    if (d.pc && d.pc.until && today >= d.pc.until) {
      d.pc = null;
      ctx.career.mail({ title: t(L("Dein PC läuft wieder", "Your PC runs again")), body: t(L("Ranked und Training gehen wieder wie immer.", "Ranked and training are back to normal.")) }, s);
    }
    if (d.ban && today >= d.ban.until) d.ban = null;
    for (const l of d.later.filter((/** @type {any} */ y) => y.on <= today)) if (l.what === "caught") caught(s, d);
    d.later = d.later.filter((/** @type {any} */ y) => y.on > today);
    if (d.now && today > d.now.until) choose(s, { choice: EVENTS[d.now.kind] ? EVENTS[d.now.kind].idle : "", idle: true });
    if (d.again && !d.now && d.again.on <= today) {
      const e = d.again;
      delete d.again;
      begin(s, d, e.kind, e);
    }
    // (switched off: what has begun goes on to its end, nothing new comes)
    if (often(s) === "off") return void (d.hint = null);
    // a match stays the talk of the team for some days, also when something else has to be decided first
    if (d.hint && today > plus(d.hint.date, 5)) d.hint = null;
    if (d.now || d.again) return;
    const hint = d.hint;
    if (!d.next) d.next = plus(today, 7);
    // what a match gave a reason for comes at once, but not every time and never right after another event
    const last = d.list[0] ? d.list[0].date : "";
    if (hint && (!last || today >= plus(last, 2))) {
      d.hint = null;
      if (ctx.career.rand(`career-events:hint:${today}`)() < 0.6 && begin(s, d, hint.kind, hint)) return;
    }
    // trouble with the line is only worth a word right before a series: asked once for each
    const f = tools(s, d, "calendar").nextSeries(2);
    if (f && d.asked !== f.date && (!last || today >= plus(last, 3))) {
      d.asked = f.date;
      if (ctx.career.rand(`career-events:lag:${f.date}`)() < (OFTEN[often(s)] || OFTEN.normal)[1] * 1.6 && begin(s, d, "lag")) return;
    }
    if (today < d.next) return;
    const rand = ctx.career.rand(`career-events:day:${today}`);
    if (rand() >= (OFTEN[often(s)] || OFTEN.normal)[1]) return;
    const before = d.list.slice(0, 2).map((/** @type {any} */ y) => y.kind);
    // (with the plugin "boosting" these offers come in Discord, with a whole job behind them)
    const boosting = ctx.services.has("boosting") ? ctx.services.get("boosting") : null;
    const kinds = Object.keys(EVENTS).filter((k) => EVENTS[k].weight > 0 && !(k === "boost" && boosting && boosting.active(s)) && !before.includes(k) && EVENTS[k].who.includes(ctx.career.isPlayer(s) ? "player" : "manager"));
    // the drawn one may have no reason today: then the next
    for (const k of kinds.map((id) => ({ id, r: Math.pow(rand(), 1 / EVENTS[id].weight) })).sort((a, b) => b.r - a.r).map((y) => y.id))
      if (begin(s, d, k)) return void (d.next = plus(today, (OFTEN[often(s)] || OFTEN.normal)[0]));
  }
  ctx.events.on("game:day-advanced", (/** @type {any} */ e) => safe("day", () => day((e && e.state) || ctx.game.state()), null));

  /** a heavy loss or a great match of the user's own series gives a reason for the next day */
  const seen = new Set();
  ctx.events.on("game:match-finished", (/** @type {any} */ e) =>
    safe("match", () => {
      const s = (e && e.state) || ctx.game.state();
      if ((e && e.ok === false) || !alive(s) || !(s.userTeamId >= 0)) return;
      const f = (s.fixtures || []).filter((/** @type {any} */ x) => x && x.played && !x.kickoff && !x.rlcRanked && !x.rlcSixMans && !x.rlcTrial && !x.rlcRoadCup && x.date === s.currentDate && (x.homeId === s.userTeamId || x.awayId === s.userTeamId)).slice(-1)[0];
      const id = f && `${s.season}:${f.id}`;
      const d = f && store.get(s);
      if (!d || seen.has(id)) return;
      seen.add(id);
      const home = f.homeId === s.userTeamId;
      const us = Number(home ? f.homeWins : f.awayWins) || 0;
      const them = Number(home ? f.awayWins : f.homeWins) || 0;
      const oppId = home ? f.awayId : f.homeId;
      const opp = (s.teams.find((/** @type {any} */ c) => c && c.id === oppId) || {}).name || "?";
      const best = Math.max(0, ...(f.games || []).map((/** @type {any} */ g) => Number(((home ? g.homeLines : g.awayLines) || []).filter((/** @type {any} */ l) => l && l.id === s.userPlayerId).map((/** @type {any} */ l) => l.goals)[0]) || 0));
      const by = Math.abs((Number(f.homeGoals) || 0) - (Number(f.awayGoals) || 0));
      if (them - us >= 3 || (us === 0 && them >= 2 && by >= 4)) d.hint = { date: s.currentDate, kind: ctx.career.isPlayer(s) ? "row" : "feud", opp, oppId };
      else if (us > them && best >= 3 && ctx.career.isPlayer(s)) d.hint = { date: s.currentDate, kind: "clip", opp, oppId, goals: best };
    }, null)
  );

  // ------------------------------------------------------------------ what lasts

  const boxOf = (/** @type {any} */ s) => (alive(s) ? store.get(s) : null);
  ctx.career.modify("training", (/** @type {any} */ p, /** @type {number} */ gain) => {
    const s = ctx.game.state();
    const d = boxOf(s);
    return d && d.pc && ctx.career.isPlayer(s) && p && p.id === s.userPlayerId ? gain * 0.4 : gain;
  }, "career-events: broken PC");
  ctx.career.modify("rating", (/** @type {any} */ p, /** @type {any} */ st) => {
    const s = st || ctx.game.state();
    const d = boxOf(s);
    if (!d || !d.shift.length || !p) return 0;
    const sum = d.shift.filter((/** @type {any} */ y) => y.pid === p.id && y.from <= s.currentDate && y.to >= s.currentDate).reduce((/** @type {number} */ n, /** @type {any} */ y) => n + y.by, 0);
    return Math.max(-5, Math.min(3, sum));
  }, "career-events: form");

  /** why the user cannot play ranked now, or null */
  function rankedBlock(/** @type {any} */ s) {
    const d = boxOf(s);
    if (!d || !ctx.career.isPlayer(s)) return null;
    if (d.ban) return { why: "ban", until: d.ban.until, message: t(d.ban.how === "sold" ? L("Du bist bis zum {date} für Ranked gesperrt: Der Verkauf deines Kontos ist aufgeflogen.", "You are banned from ranked until {date}: the sale of your account came out.") : L("Du bist bis zum {date} für Ranked gesperrt: Das Boosting ist aufgeflogen.", "You are banned from ranked until {date}: the boosting came out."), { date: d.ban.until }) };
    if (d.pc) return { why: "pc", until: d.pc.until, message: d.pc.until ? t(L("Dein PC ist bis zum {date} kaputt. Ranked geht erst danach wieder.", "Your PC is broken until {date}. Ranked works again after that."), { date: d.pc.until }) : t(L("Dein PC ist kaputt. Entscheide unter Karriere → Ereignisse, wie es weitergeht.", "Your PC is broken. Decide under Career → Events what to do.")) };
    return null;
  }

  // ------------------------------------------------------------------ for the window

  function view(/** @type {any} */ s) {
    const d = boxOf(s);
    if (!d) return null;
    const e = d.now;
    const def = e && EVENTS[e.kind];
    const v = e && say(s, e);
    const x = def && tools(s, d, "view");
    const block = rankedBlock(s);
    return {
      on: often(s) !== "off",
      now: def ? {
        id: e.id, kind: e.kind, title: t(def.title, v), text: t(def.text(e), v), until: e.until,
        choices: def.choices(e, x).filter(Boolean).map((/** @type {any} */ c) => ({ id: c.id, label: t(c.label, v), sub: t(c.sub, v), cost: c.cost ? x.round(c.cost) : 0 })),
        idle: t((def.choices(e, x).filter(Boolean).find((/** @type {any} */ c) => c.id === def.idle) || {}).label || "", v),
      } : null,
      waiting: d.again ? t(L("Du siehst nach, wer dir da geschrieben hat. Morgen weisst du mehr.", "You are looking up who wrote to you. Tomorrow you will know more.")) : "",
      lasting: [
        block ? { text: block.message, tone: "bad" } : null,
        d.pc ? { text: t(L("Training bringt dir ohne PC nur 40 %.", "Without a PC training gives you only 40%.")), tone: "bad" } : null,
        // (a rival's revenge is not told: that is what the choice said)
        ...d.shift
          .map((/** @type {any} */ w) => ({ w, p: s.players.find((/** @type {any} */ p) => p && p.id === w.pid) }))
          .filter((/** @type {any} */ y) => y.p && y.p.teamId === s.userTeamId)
          .map((/** @type {any} */ y) => ({ text: t(y.w.by < 0 ? L("{name} spielt am {date} schwächer ({by}).", "{name} plays weaker on {date} ({by}).") : L("{name} spielt bis zum {date} stärker (+{by}).", "{name} plays stronger until {date} (+{by})."), { name: y.p.name, date: y.w.to, by: y.w.by }), tone: y.w.by < 0 ? "bad" : "good" })),
      ].filter(Boolean),
      list: d.list,
    };
  }
  ctx.ui.snapshot((/** @type {any} */ s) => {
    const d = boxOf(s);
    if (!d) return undefined;
    const b = rankedBlock(s);
    return { on: often(s) !== "off", now: d.now ? { id: d.now.id, title: t(EVENTS[d.now.kind] ? EVENTS[d.now.kind].title : "", say(s, d.now)) } : null, block: b ? b.message : "" };
  });
  ctx.actions.register("view", () => view(ctx.game.state()), { duringMatch: true });
  ctx.actions.register("choose", (/** @type {any} */ q) => choose(ctx.game.state(), { id: q && q.id, choice: q && q.choice }), { saves: true });
  ctx.services.provide("career-events", { rankedBlock, ban: (/** @type {any} */ s, /** @type {number} */ days, /** @type {string} */ how) => boxOf(s) && caught(s, boxOf(s), days, how), view, begin: (/** @type {any} */ s, /** @type {string} */ kind, /** @type {any} */ data) => (boxOf(s) ? begin(s, boxOf(s), kind, data) : null) });
};
