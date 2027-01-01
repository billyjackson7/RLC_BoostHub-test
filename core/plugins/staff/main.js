"use strict";

const R = require("./roles");
const REP = require("./reports");
const PEOPLE = require("./people");
const DUTY = require("./duties");
const VOICE = require("./voice");

/**
 * Staff (manager careers).
 *
 * Staff members live where the game keeps them: `state.staff` ({ id, role, name, wage } plus our `tier`),
 * so their wages are part of the game's own wage bill and wage budget, and the game's scouts are simply
 * Tier I scouts. Every effect is a hook on the game function that does the job:
 *
 *   scout            engine:startScouting (shorter jobs, free scouts only), league:processScouting (closer estimates)
 *   assistant coach  league/engine:trainingReady + trainingDaysLeft (shorter break), engine:runTraining (bigger gains),
 *                    engine:trainingGain (shown gains), daily auto training with the game's own runTraining
 *   mental coach     league:adjustMorale, league:applyFormLoss (a lost series costs form less often), the squad's shared
 *                    condition "mind" a little every day (ctx.career.nudge)
 *   playstyle coach  league:applySeriesResult (players of his playstyle who played may improve; styles from the
 *                    game's setup/player-bots.js, the same ones the game shows)
 *   physio           league:startAbsence, the squad's shared condition "fatigue" and "fitness" a little every day
 *   media trainer    league/engine:sponsorIncome, league:bumpFollowers, league:mediaRestDays
 *   engineer         league/engine:facilityUpgradeCost (the game's buyFacility and facilityBoard use it)
 *   financial dir.   league:contractInfo (a new negotiation's demand), league:creatorDemand; monthly finance mail
 *   data analyst     monthly report and opponent report by mail (reports.js)
 *                    league:setTransferBudget once a day when he manages the money (duties.js); he pays the academy's bills
 *   youth coach      weekly development of players up to 21, league:reachableCeiling (players up to 22 get further),
 *                    engine:startNextSeason (players from 24 on lose less at the start of a season)
 *   loan manager     used by the youth academy (service "staff")
 *
 * People: values, training, contracts by the season and the candidates to choose from are in people.js. Contracts that
 * end are renewed by themselves (setting "autoRenew") unless the manager wants to do it; training points are spent by
 * themselves (setting "autoPoints") unless he wants to do that.
 *
 * Everybody has an opinion of the manager (voice.js, the shared relation "staff:<id>" -> "club:<team>"): results, advice
 * taken or ignored, a promotion, colleagues let go. It is shown as a word, heard under a mail, and who is very unhappy
 * asks to leave.
 *
 * What the staff does by itself (duties.js) is off until the manager asks for it: media offers, the club's money, kickoffs.
 * Every mail of the staff carries `rlcStaff` (who it is from), so the reports can be read in one place.
 * Values, duties and reports are the idea of the add-on "Staff Rework" by Billy (MIT, THIRD_PARTY_NOTICES.md).
 *
 * The daily work runs after the game's own day (league:processDailyEvents), with game:day-advanced as a fallback.
 * Hires, promotions and departures go into the career memory (ctx.career.remember, "staff.hired" / "staff.fired"),
 * like the player's own staff ("player-staff.*").
 */
module.exports = function activate(ctx) {
  const log = ctx.log;
  const store = ctx.store.define({
    version: 1,
    defaults: () => ({ autoTrain: false, autoFill: true, managed: false, reserved: {}, lastWeek: null, styleFocus: "bruiser", lastMonth: null, previewed: [], trainMode: "varied", kickoff: null, media: "manual", mediaNote: false, mediaSeen: [], finance: "off", payBills: true, back: [] }),
  });

  // ------------------------------------------------------------------ game access (with fallbacks)

  const lg = (name) => ctx.game.get("league", name);
  const fn = (name) => {
    const f = lg(name);
    return typeof f === "function" ? f : null;
  };
  const engine = () => {
    const e = ctx.game.get("main", "engine");
    return e && typeof e === "object" ? e : null;
  };
  const isManager = (state) => !!state && typeof state === "object" && ctx.game.careerType(state) === "manager";

  function lang() {
    try {
      const i18n = ctx.game.get("main", "I18N");
      const l = i18n && typeof i18n.getLanguage === "function" ? String(i18n.getLanguage() || "") : "";
      return l.startsWith("de") ? "de" : "en";
    } catch (e) {
      return "en";
    }
  }
  const lang_ = () => lang();
  const fillIn = (s, vars) => (vars ? String(s).replace(/\{(\w+)\}/g, (m, k) => (k in vars && vars[k] != null ? String(vars[k]) : m)) : String(s));
  /**
   * a text { de, en } in the game's language through ctx.t (other languages from the language packs). When the
   * game's own I18N says German it stays German, as before (the kernel's language may not be set, as in tests).
   */
  const tr = (o, vars) => {
    if (typeof ctx.t === "function") return ctx.t(o, vars, lang() === "de" ? "de" : undefined);
    return fillIn(o[lang()] || o.en, vars);
  };
  const say = (text, vars) => (text && typeof text === "object" ? tr(text, vars) : String(text || ""));
  /** a role's effect for the window: { de, en } as before, plus the game's language if it is another one */
  const effectText = (role, e) => {
    const o = role.text(e);
    const code = safe("language", () => (lang() === "de" ? "de" : ctx.game.language()));
    if (code && typeof code === "string" && !(code in o) && typeof ctx.t === "function") o[code] = role.text(e, tr);
    return o;
  };
  const safe = (what, run) => {
    try {
      return run();
    } catch (e) {
      log.warn(`${what} failed: ${e && e.message}`);
      return null;
    }
  };

  function teamOf(state) {
    const f = fn("teamById");
    if (f) return f(state, state.userTeamId) || null;
    return (state.teams || []).find((t) => t && t.id === state.userTeamId) || null;
  }
  function playerOf(state, id) {
    const f = fn("playerById");
    if (f) return f(state, id) || null;
    return (state.players || []).find((p) => p && p.id === id) || null;
  }
  function addDays(date, n) {
    const f = fn("addDays");
    if (f) return f(date, n);
    const d = new Date(date + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function daysBetween(a, b) {
    const f = fn("daysBetween");
    if (f) return f(a, b);
    return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
  }
  const isReal = (state) => {
    const f = fn("realMoney");
    return f ? !!f(state) : state.economy === "real";
  };
  function roundMoney(state, x) {
    const step = isReal(state) ? 50 : 500;
    return Math.max(step, Math.round(x / step) * step);
  }
  /** a person's own price: finer, or more experience would cost the same at the small wages of tier I */
  function roundFine(state, x) {
    const step = isReal(state) ? 10 : 100;
    return Math.max(step, Math.round(x / step) * step);
  }
  /**
   * A mail of the staff: `who` is the role it comes from ("contracts": about the staff itself). Somebody writes it, so it
   * ends with their name and job. `by`: a person who writes about something else than the job.
   */
  function mail(state, who, msg, by) {
    const before = (state.inbox || []).length;
    ctx.career.mail({ ...msg, body: signed(state, who, msg.body, by), rlcStaff: who }, state);
    // (the game may write a mail of its own from what it is given)
    const last = (state.inbox || [])[state.inbox.length - 1];
    if (last && state.inbox.length > before && !last.rlcStaff) last.rlcStaff = who;
  }
  /** a text of a role with the person behind it: the best one of that role. Scouts' mails name the scout in the text already */
  function signed(state, who, body, by) {
    const text = String(body || "");
    const m = by || (who !== "scout" && R.BY_KEY.has(who) ? best(state, who) : null);
    if (!m || !m.name) return text;
    const tone = by ? null : safe("tone", () => toneOf(state, m));
    return `${text}\n\n${tone ? `${say(tone)}\n` : ""}${m.name}, ${say(R.BY_KEY.get(who).name)}`;
  }
  function wageRoom(state) {
    const team = teamOf(state);
    if (!team) return 0;
    const f = fn("wageRoom");
    if (f) return f(state);
    const bill = fn("wageBill");
    const total = bill ? Number(bill(state).total) || 0 : 0;
    return (Number(team.wageBudget) || 0) - total;
  }
  function ledger(state, kind, amount, note) {
    const f = fn("pushLedger");
    if (f) return f(state, kind, amount, note);
    if (!Array.isArray(state.ledger)) state.ledger = [];
    state.ledger.push({ date: state.currentDate, kind, amount: Math.round(amount), note });
  }
  function hqTier(state) {
    const f = fn("facilityTier");
    if (f) return Number(f(state)) || 0;
    return Number(state.facility && state.facility.tier) || 0;
  }
  function hqNames() {
    const list = lg("FACILITIES");
    const name = fn("facilityName");
    if (!Array.isArray(list)) return [];
    return list.map((f, i) => {
      try {
        return name ? String(name(f)) : `HQ ${i + 1}`;
      } catch (e) {
        return `HQ ${i + 1}`;
      }
    });
  }

  /** the game's player-bots module (playstyles), loaded through the game's own require */
  let pbCache;
  function playerBots() {
    if (pbCache !== undefined) return pbCache;
    pbCache = null;
    try {
      const req = ctx.game.get("main", "require");
      const m = typeof req === "function" ? req("./setup/player-bots") : null;
      if (m && typeof m.playstyleFor === "function") pbCache = m;
    } catch (e) {
      log.debug("player-bots not found, the playstyle coach has no styles:", e && e.message);
    }
    return pbCache;
  }
  const DEFAULT_STYLES = { bruiser: "Bruiser", relentless: "Relentless", tiki_taka: "Tiki Taka", anticipate: "Anticipate", technical: "Technical", trickster: "Trickster" };
  function styleNames() {
    const pb = playerBots();
    let names = null;
    try {
      const data = pb && typeof pb.load === "function" ? pb.load() : null;
      names = data && data.playstyleNames && typeof data.playstyleNames === "object" ? data.playstyleNames : null;
    } catch (e) {
      names = null;
    }
    return names && Object.keys(names).length ? names : DEFAULT_STYLES;
  }
  /** playstyles count only where the game shows them: not with the classic bot system */
  function stylesOn(state) {
    const f = fn("botSystemOf");
    try {
      const sys = f ? f(state) : null;
      return !(sys && sys.id === "classic");
    } catch (e) {
      return true;
    }
  }
  /** { main, extra: [] } of a player, or null */
  function stylesOf(player) {
    const pb = playerBots();
    if (!pb || !player) return null;
    try {
      const st = pb.playstyleFor(player);
      return st && typeof st === "object" && st.main ? { main: String(st.main), extra: Array.isArray(st.extra) ? st.extra.map(String) : [] } : null;
    } catch (e) {
      return null;
    }
  }
  function money(x) {
    const f = fn("fmtMoney");
    try {
      if (f) return String(f(Math.round(x)));
    } catch (e) {
      /* fall through */
    }
    return "$" + Math.round(x).toLocaleString("en-US");
  }

  // ------------------------------------------------------------------ the staff list

  const setting = (key, state) => ctx.settings.get(key, state);
  const strength = (state) => R.strengthOf(setting("difficulty", state));

  function staffList(state) {
    if (!Array.isArray(state.staff)) state.staff = [];
    return state.staff;
  }
  const members = (state, role) => staffList(state).filter((m) => m && typeof m === "object" && (!role || m.role === role));
  function best(state, role) {
    let top = null;
    for (const m of members(state, role)) if (!top || R.tierOf(m) > R.tierOf(top) || (R.tierOf(m) === R.tierOf(top) && PEOPLE.expOf(m) > PEOPLE.expOf(top))) top = m;
    return top;
  }
  /** the effect of the best member of a role, or null */
  function effect(state, role) {
    if (!state || !isManager(state)) return null;
    const m = best(state, role);
    return m ? effectBy(state, m) : null;
  }
  /** how much a person's value makes of it (setting "values": off, everybody is worth what his tier is) */
  const valueFactor = (state, exp) => (setting("values", state) === false ? 1 : PEOPLE.factor(exp));
  /** what one member does: his tier, the career's setting and his value */
  const effectBy = (state, m) => R.effectOf(m.role, R.tierOf(m), strength(state) * valueFactor(state, PEOPLE.expOf(m)));
  /** does experience make this role stronger? (the data analyst has nothing that grows) */
  const grows = (roleKey) => ((R.BY_KEY.get(roleKey) || {}).scaled || []).length > 0;
  const seasonNow = (state) => Number(state.season) || 1;

  function wageFor(state, roleKey, tier) {
    const role = R.BY_KEY.get(roleKey);
    const scoutWage = fn("scoutWage");
    let base = scoutWage ? Number(scoutWage(state)) : 0;
    if (!(base > 0)) base = isReal(state) ? 300 : 9500;
    const costs = (Number(setting("costs", state)) || 100) / 100;
    // the financial director talks new staff down too, only not his own successor
    const fd = roleKey === "financial_director" ? null : effect(state, "financial_director");
    return roundMoney(state, base * role.wage * R.TIER_WAGE[tier - 1] * costs * (1 - (fd ? fd.cut : 0)));
  }
  function feeFor(state, roleKey, tier) {
    const weeks = R.TIER_FEE_WEEKS[tier - 1];
    return weeks ? roundMoney(state, wageFor(state, roleKey, tier) * weeks) : 0;
  }
  const requiredHq = (state, roleKey, tier) => (setting("hqUnlocks", state) ? R.BY_KEY.get(roleKey).hq[tier - 1] || 0 : 0);

  // ------------------------------------------------------------------ scouts, also for the youth academy

  function reservations(state) {
    const data = store.get(state);
    if (!data.reserved || typeof data.reserved !== "object") data.reserved = {};
    for (const [id, r] of Object.entries(data.reserved)) {
      const alive = r && members(state, "scout").some((m) => String(m.id) === id) && (!r.until || r.until >= state.currentDate);
      if (!alive) delete data.reserved[id];
    }
    return data.reserved;
  }
  function scoutStatus(state) {
    const jobs = (state.scouts && Array.isArray(state.scouts.jobs) ? state.scouts.jobs : []).filter(Boolean);
    const onJob = new Map(jobs.filter((j) => j.scoutId != null).map((j) => [j.scoutId, j]));
    const reserved = reservations(state);
    return members(state, "scout").map((m) => {
      const r = reserved[String(m.id)];
      const job = onJob.get(m.id);
      const watching = job ? playerOf(state, job.playerId) : null;
      return {
        id: m.id,
        name: m.name,
        tier: R.tierOf(m),
        busy: job ? "job" : r ? "reserved" : null,
        by: r ? r.by : null,
        until: job ? job.endDate : r ? r.until : null,
        watching: watching ? watching.name : null,
      };
    });
  }
  function freeScouts(state) {
    const list = scoutStatus(state).filter((s) => !s.busy);
    // jobs without a scout (older saves) take a free scout each
    const jobs = (state.scouts && Array.isArray(state.scouts.jobs) ? state.scouts.jobs : []).filter((j) => j && j.scoutId == null);
    return list.slice(0, Math.max(0, list.length - jobs.length));
  }

  // ------------------------------------------------------------------ hiring and firing

  /** a name for somebody new: from the world packs ("World plus") when that plugin runs, else from our own pool */
  function newName(taken, rand) {
    const world = ctx.services.get("world-plus");
    let name = null;
    try {
      name = world && typeof world.staffName === "function" ? world.staffName(taken) : null;
    } catch (e) {
      name = null;
    }
    return name && !taken.includes(name) ? name : R.pickName(taken, rand);
  }
  /** who left and could come back: for thirty days, with what he can do */
  function backOnMarket(state, role, tier) {
    const data = store.get(state);
    if (!Array.isArray(data.back)) data.back = [];
    data.back = data.back.filter((c) => c && c.until >= state.currentDate && !staffList(state).some((m) => m && m.name === c.name));
    return data.back.filter((c) => c.role === role && c.tier === tier);
  }
  function leaves(state, m) {
    if (!R.BY_KEY.has(m.role) || !state.currentDate) return;
    const data = store.get(state);
    if (!Array.isArray(data.back)) data.back = [];
    data.back = data.back.filter((c) => c && c.name !== m.name).slice(-20);
    data.back.push({ role: m.role, tier: R.tierOf(m), name: m.name, exp: PEOPLE.expOf(m), eye: PEOPLE.eyeOf(m), spec: PEOPLE.specialOf(m), ask: PEOPLE.priceOf(m), until: addDays(state.currentDate, PEOPLE.BACK_DAYS), back: true, mood: opinion(state, m) });
  }
  /** who can be hired for a role and tier this month: the same all month, without those who already work here */
  function candidatesFor(state, roleKey, tier) {
    const data = store.get(state);
    const month = String(state.currentDate || "").slice(0, 7);
    if (!data.market || data.market.month !== month) data.market = { month, by: {} };
    const key = `${roleKey}:${tier}`;
    if (!data.market.by[key]) {
      const rand = ctx.career.rand(`staff:market:${state.userTeamId}:${month}:${key}`);
      const taken = [...staffList(state).map((m) => m && m.name), ...Object.values(data.market.by).flat().map((c) => c.name)].filter(Boolean);
      data.market.by[key] = PEOPLE.candidates(rand, {
        role: roleKey,
        name: () => {
          const n = newName(taken, rand);
          taken.push(n);
          return n;
        },
      });
    }
    // (whoever is back on the market comes after this month's people, so their numbers stay)
    return [...data.market.by[key], ...backOnMarket(state, roleKey, tier)].map((c, i) => ({
      i,
      name: c.name,
      exp: c.exp,
      eye: c.eye || 0,
      spec: PEOPLE.specialOf({ role: roleKey, name: c.name, spec: c.spec }),
      values: PEOPLE.valuesOf({ role: roleKey, exp: c.exp, eye: c.eye }, tier),
      back: !!c.back,
      wage: roundFine(state, wageFor(state, roleKey, tier) * c.ask),
      effect: grows(roleKey) ? effectText(R.BY_KEY.get(roleKey), R.effectOf(roleKey, tier, strength(state) * valueFactor(state, c.exp))) : null,
    }));
  }

  function hire(state, p) {
    if (!isManager(state)) return { ok: false, error: say(R.L("Staff gibt es nur in der Manager-Karriere.", "Staff is only available in a manager career.")) };
    const role = R.BY_KEY.get(String(p && p.role));
    const tier = R.clampTier(p && p.tier);
    if (!role || !tier) return { ok: false, error: say(R.L("Unbekannte Rolle oder Stufe.", "Unknown role or tier.")) };
    const team = teamOf(state);
    if (!team) return { ok: false, error: say(R.L("Kein Club gefunden.", "No club found.")) };

    const need = requiredHq(state, role.key, tier);
    if (need > hqTier(state)) {
      const name = hqNames()[need - 1] || `HQ ${need}`;
      return { ok: false, error: say(R.L("Stufe {tier} braucht das HQ «{name}».", 'Tier {tier} needs the "{name}" HQ.'), { tier: R.TIER_NAMES[tier - 1], name }) };
    }
    const list = members(state, role.key);
    let target = null;
    if (p.memberId != null) {
      target = list.find((m) => String(m.id) === String(p.memberId)) || null;
      if (!target) return { ok: false, error: say(R.L("Diese Person arbeitet nicht mehr bei dir.", "This person no longer works for you.")) };
    } else if (role.max === 1 && list.length) target = list[0];
    if (target && R.tierOf(target) === tier) return { ok: false, error: say(R.L("Ist schon auf dieser Stufe.", "Already at this tier.")) };
    if (!target && list.length >= role.max) return { ok: false, error: say(R.L("Höchstens {n} pro Rolle.", "At most {n} per role."), { n: role.max }) };

    // one of this month's candidates, or (as other plugins ask for it) somebody without experience at the tier's wage
    const who = !target && p.candidate != null ? candidatesFor(state, role.key, tier).find((c) => c.i === Number(p.candidate)) : null;
    if (!target && p.candidate != null && (!who || (p.name != null && who.name !== p.name))) return { ok: false, error: say(R.L("Diese Person ist nicht mehr zu haben.", "This person is no longer available.")) };
    const wage = who ? who.wage : wageFor(state, role.key, tier);
    const oldWage = target ? Number(target.wage) || 0 : 0;
    const room = wageRoom(state);
    if (wage - oldWage > 0 && wage - oldWage > room) {
      return { ok: false, error: say(R.L("Zu wenig Spielraum im Lohnbudget.", "Not enough room in the wage budget.")) };
    }
    const fee = !target || tier > R.tierOf(target) ? feeFor(state, role.key, tier) : 0;
    if (fee > (Number(team.budget) || 0)) return { ok: false, error: say(R.L("Zu wenig Budget für das Handgeld.", "Not enough budget for the signing fee.")) };

    let member = target;
    if (member) {
      feel(state, member, tier > R.tierOf(member) ? VOICE.MOVE.promoted : VOICE.MOVE.demoted, tier > R.tierOf(member) ? "staff: promoted" : "staff: put back a tier");
      member.tier = tier;
      member.wage = wage;
      // a new tier is new work: his experience starts again (the tier itself is worth more than all of it)
      delete member.exp;
      delete member.eye;
      delete member.xp;
    } else {
      const all = staffList(state);
      const id = all.reduce((max, m) => Math.max(max, Number(m && m.id) || 0), 0) + 1;
      const taken = all.map((m) => m && m.name).filter(Boolean);
      member = { id, role: role.key, name: who ? who.name : newName(taken), wage, tier, hiredOn: state.currentDate || null, ends: seasonNow(state) + PEOPLE.seasonsOf(p.seasons) - 1 };
      if (who && who.exp) member.exp = who.exp;
      if (who && who.eye) member.eye = who.eye;
      if (who && who.spec) member.spec = who.spec;
      if (who && !who.back) store.get(state).market.by[`${role.key}:${tier}`].splice(who.i, 1);
      all.push(member);
      const was = who && who.back ? (Array.isArray(store.get(state).back) ? store.get(state).back : []).find((c) => c.name === who.name) : null;
      if (was) store.get(state).back = store.get(state).back.filter((c) => c !== was);
      // (numbers are given again when somebody left: what the one before thought is not his)
      settle(state, member, was && Number.isFinite(was.mood) ? Math.min(VOICE.MOVE.start, was.mood) : VOICE.MOVE.start);
    }
    if (fee > 0) {
      team.budget = Math.round((Number(team.budget) || 0) - fee);
      ledger(state, "staff", -fee, `${say(role.name)} ${R.TIER_NAMES[tier - 1]}: ${member.name}`);
    }
    const data = store.get(state);
    data.managed = true;
    if (role.key === "assistant_coach" && !target) data.autoTrain = true;
    safe("remember", () =>
      ctx.career.remember({
        type: "staff.hired",
        text: target ? `${member.name} (${role.key}) moved up to tier ${R.TIER_NAMES[tier - 1]} at ${team.name}` : `${team.name} hired ${member.name} as ${role.key}`,
        teams: [team.id],
        data: { role: role.key, tier, wage, fee, promoted: !!target },
      })
    );
    return { ok: true, id: member.id, name: member.name, wage, fee };
  }

  function fire(state, p) {
    if (!isManager(state)) return { ok: false, error: say(R.L("Staff gibt es nur in der Manager-Karriere.", "Staff is only available in a manager career.")) };
    const list = staffList(state);
    const i = list.findIndex((m) => m && String(m.id) === String(p && p.id));
    if (i < 0) return { ok: false, error: say(R.L("Diese Person arbeitet nicht mehr bei dir.", "This person no longer works for you.")) };
    const m = list[i];
    if (m.role === "scout") {
      const s = scoutStatus(state).find((x) => x.id === m.id);
      if (s && s.busy === "job") return { ok: false, error: say(R.L("{name} beobachtet gerade einen Spieler. Ruf ihn zuerst zurück.", "{name} is watching a player. Recall them first."), { name: m.name }) };
      if (s && s.busy === "reserved") return { ok: false, error: say(R.L("{name} sucht gerade Talente für die Akademie.", "{name} is searching talents for the academy."), { name: m.name }) };
    }
    const team = teamOf(state);
    const pay = severance(state, m);
    if (pay > 0 && team) {
      if (pay > (Number(team.budget) || 0)) return { ok: false, error: say(R.L("Zu wenig Budget für die Abfindung.", "Not enough budget for the severance pay.")) };
      team.budget = Math.round((Number(team.budget) || 0) - pay);
      ledger(state, "staff", -pay, say(R.L("Abfindung: {name}", "Severance pay: {name}"), { name: m.name }));
    }
    list.splice(i, 1);
    leaves(state, m);
    store.get(state).managed = true;
    // (who asked to leave is let go in peace)
    if (!m.asked) safe("colleagues", () => colleagues(state, m));
    safe("remember", () =>
      ctx.career.remember({ type: "staff.fired", text: `${m.name} (${m.role}) was let go${team ? ` by ${team.name}` : ""}`, teams: team ? [team.id] : [], data: { role: m.role, tier: R.tierOf(m) } })
    );
    return { ok: true };
  }

  // ------------------------------------------------------------------ contracts and experience

  /** what letting him go costs now (nothing without a contract, nothing in its last season, nothing when he asked for it) */
  const severance = (state, m) => (m.asked ? 0 : Math.round((Number(m.wage) || 0) * PEOPLE.severanceWeeks(m, seasonNow(state))));
  /** what he asks for a new contract: today's price of his tier, more with experience, never less than he has */
  const askOf = (state, m) => Math.max(Number(m.wage) || 0, roundFine(state, wageFor(state, m.role, R.tierOf(m)) * PEOPLE.priceOf(m)));

  /** a new contract in the last season of the old one: the seasons after this one */
  function renew(state, p) {
    if (!isManager(state)) return { ok: false, error: say(R.L("Staff gibt es nur in der Manager-Karriere.", "Staff is only available in a manager career.")) };
    const m = staffList(state).find((x) => x && String(x.id) === String(p && p.id));
    if (!m) return { ok: false, error: say(R.L("Diese Person arbeitet nicht mehr bei dir.", "This person no longer works for you.")) };
    if (PEOPLE.left(m, seasonNow(state)) !== 1) return { ok: false, error: say(R.L("Verlängern geht in der letzten Saison des Vertrags.", "A contract can be renewed in its last season.")) };
    const wage = askOf(state, m);
    const more = wage - (Number(m.wage) || 0);
    if (more > 0 && more > wageRoom(state)) return { ok: false, error: say(R.L("Zu wenig Spielraum im Lohnbudget.", "Not enough room in the wage budget.")) };
    m.wage = wage;
    m.ends = seasonNow(state) + PEOPLE.seasonsOf(p.seasons);
    feel(state, m, VOICE.MOVE.renewed, "staff: a new contract");
    return { ok: true, name: m.name, wage };
  }

  /**
   * A new season: contracts that ran out. By themselves they go on for two seasons at the new wage, or for one at the
   * old wage when the budget has no room for more: nobody is lost because nobody looked. Without "autoRenew" he leaves.
   */
  function newSeason(state) {
    const now = seasonNow(state);
    const auto = setting("autoRenew", state) !== false;
    const stayed = [];
    const gone = [];
    for (const m of staffList(state).slice()) {
      if (!m || !Number.isFinite(m.ends) || m.ends >= now) continue;
      if (!auto) {
        gone.push(m);
        continue;
      }
      const wage = askOf(state, m);
      const fits = wage - (Number(m.wage) || 0) <= Math.max(0, wageRoom(state));
      if (fits) m.wage = wage;
      m.ends = now + (fits ? PEOPLE.SEASONS.default : 1) - 1;
      stayed.push(m);
    }
    if (gone.length) state.staff = staffList(state).filter((m) => !gone.includes(m));
    if (gone.length) store.get(state).managed = true;
    for (const m of gone) leaves(state, m);
    if (setting("reports", state) === false) return;
    const line = (m) => `${m.name} (${say((R.BY_KEY.get(m.role) || { name: m.role }).name)})`;
    const last = auto ? [] : staffList(state).filter((m) => PEOPLE.left(m, now) === 1);
    if (stayed.length) mail(state, "contracts", { title: say(R.L("Staff: Verträge verlängert", "Staff: contracts renewed")), body: say(R.L("Für die neue Saison verlängert: {list}.", "Renewed for the new season: {list}."), { list: stayed.map((m) => `${line(m)}, ${money(m.wage)}`).join("; ") }) });
    if (gone.length) mail(state, "contracts", { title: say(R.L("Staff: Verträge ausgelaufen", "Staff: contracts ran out")), body: say(R.L("Sie haben den Club verlassen: {list}.", "They have left the club: {list}."), { list: gone.map(line).join("; ") }) });
    if (last.length) mail(state, "contracts", { title: say(R.L("Staff: letzte Saison im Vertrag", "Staff: last season of the contract")), body: say(R.L("Diese Verträge enden nach dieser Saison: {list}. Verlängern kannst du unter Team, Staff.", "These contracts end after this season: {list}. You can renew them under Team, Staff."), { list: last.map(line).join("; ") }) });
  }

  /** the season's last event is over: whose contract ends with it, once a season */
  function lastCall(state, data) {
    if (setting("autoRenew", state) !== false || setting("reports", state) === false || data.lastCall === seasonNow(state)) return;
    const over = fn("seasonComplete");
    if (!over || !over(state)) return;
    data.lastCall = seasonNow(state);
    const list = staffList(state).filter((m) => m && PEOPLE.left(m, seasonNow(state)) === 1);
    if (list.length) mail(state, "contracts", { title: say(R.L("Staff: Verträge laufen gleich aus", "Staff: contracts are about to end")), body: say(R.L("Die Saison ist zu Ende. Ohne neuen Vertrag gehen mit der neuen: {list}. Verlängern kannst du unter Team, Staff.", "The season is over. Without a new contract these leave when the next one starts: {list}. You can renew them under Team, Staff."), { list: list.map((m) => m.name).join(", ") }) });
  }

  /** the club played a series: everybody who can learn from the work does */
  function worked(state, xp, only) {
    const byHand = setting("autoPoints", state) === false;
    const full = [];
    for (const m of staffList(state)) if (m && typeof m === "object" && R.BY_KEY.has(m.role) && grows(m.role) && (!only || only(m)) && PEOPLE.work(m, R.tierOf(m), xp, byHand) && byHand) full.push(m);
    if (full.length && setting("reports", state) !== false) {
      mail(state, "contracts", { title: say(R.L("Staff: bereit für eine Schulung", "Staff: ready for training")), body: say(R.L("Genug Erfahrung gesammelt haben: {list}. Unter Team, Staff wählst du, was sie lernen.", "These have gathered enough experience: {list}. Under Team, Staff you choose what they learn."), { list: full.map((m) => `${m.name} (${say((R.BY_KEY.get(m.role) || { name: m.role }).name)})`).join("; ") }) });
    }
  }
  /** a full bar is spent on one of his values */
  function train(state, p) {
    if (!isManager(state)) return { ok: false, error: say(R.L("Staff gibt es nur in der Manager-Karriere.", "Staff is only available in a manager career.")) };
    const m = staffList(state).find((x) => x && String(x.id) === String(p && p.id));
    if (!m) return { ok: false, error: say(R.L("Diese Person arbeitet nicht mehr bei dir.", "This person no longer works for you.")) };
    if (!PEOPLE.train(m, R.tierOf(m), Number(p.value) || 0)) return { ok: false, error: say(R.L("Dafür fehlt noch Erfahrung, oder mehr geht auf dieser Stufe nicht.", "Not enough experience yet, or this tier has no more to give.")) };
    return { ok: true, name: m.name, values: PEOPLE.valuesOf(m, R.tierOf(m)) };
  }

  // ------------------------------------------------------------------ what they think of the manager

  const meKey = (state) => `club:${state.userTeamId}`;
  const opinion = (state, m) => Number(ctx.career.score(`staff:${m.id}`, meKey(state))) || 0;
  function feel(state, m, delta, why) {
    if (delta && m && m.id != null) safe("opinion", () => ctx.career.relate(`staff:${m.id}`, meKey(state), delta, why));
  }
  /** the people this was worked out for, by their number: a number can come back with somebody else */
  const knownOf = (data) => (data.known && typeof data.known === "object" ? data.known : (data.known = {}));
  /** somebody new starts with this opinion */
  function settle(state, m, at) {
    knownOf(store.get(state))[m.id] = m.name;
    const now = opinion(state, m);
    feel(state, m, at - now, "staff: joined the club");
  }
  const saidOf = (data) => (data.said && typeof data.said === "object" && !Array.isArray(data.said) ? data.said : (data.said = {}));
  const line = (state, head, must) => VOICE.pick(head, saidOf(store.get(state)), state.currentDate, ctx.career.rand(`staff:says:${head}:${state.currentDate}`), must);

  /** a sentence under his mail when he is very happy or very unhappy here, now and then, or null */
  function toneOf(state, m) {
    const mood = state.currentDate ? VOICE.moodOf(opinion(state, m)) : null;
    if (!mood) return null;
    const data = store.get(state);
    const today = state.currentDate;
    if (data.toned && VOICE.days(data.toned, today) < VOICE.QUIET.all) return null;
    if (m.toned && VOICE.days(m.toned, today) < VOICE.QUIET.person) return null;
    const text = line(state, `tone.${mood}.${VOICE.mannerOf(m)}`);
    if (text) data.toned = m.toned = today;
    return text;
  }

  /** somebody was let go: the others think about it, and one of them says so */
  function colleagues(state, gone) {
    const others = members(state).filter((m) => R.BY_KEY.has(m.role));
    if (!others.length) return;
    for (const m of others) feel(state, m, VOICE.MOVE.colleague, `staff: ${gone.name} was let go`);
    const data = store.get(state);
    if (setting("reports", state) === false || (data.colleague && VOICE.days(data.colleague, state.currentDate) < VOICE.QUIET.colleague)) return;
    const text = line(state, "colleague");
    if (!text) return;
    data.colleague = state.currentDate;
    const m = others[Math.floor(ctx.career.rand(`staff:colleague:${state.currentDate}:${gone.name}`)() * others.length) % others.length];
    mail(state, m.role, { title: say(R.L("Wegen {name}", "About {name}"), { name: gone.name }), body: say(text, { name: gone.name }) }, m);
  }

  /** a series of the club: one step a day at most */
  function afterSeries(state, won) {
    const data = store.get(state);
    const mood = data.mood && typeof data.mood === "object" ? data.mood : (data.mood = { day: null, run: 0 });
    if (mood.day === state.currentDate) return;
    mood.day = state.currentDate;
    for (const m of members(state)) if (R.BY_KEY.has(m.role)) feel(state, m, VOICE.afterResult(opinion(state, m), won, mood.run), won ? "staff: series won" : "staff: series lost");
    mood.run = won ? Math.max(1, mood.run + 1) : Math.min(-1, mood.run - 1);
  }

  /** advice: what somebody recommended, and whether the manager did it */
  function advised(state, data) {
    if (Array.isArray(data.advice) && data.advice.length) {
      const offers = Array.isArray(state.mediaOffers) ? state.mediaOffers : [];
      data.advice = data.advice.filter((a) => {
        const o = offers.find((x) => x && x.id === a.id);
        const taken = !!(o && o.accepted);
        if (o && !taken) return true;
        const m = best(state, "media_trainer");
        // (another job for the same player is his advice as well, half of it: no hard feelings)
        const other = !taken && offers.some((x) => x && x.accepted && x.pid === a.pid);
        if (m && !other) feel(state, m, VOICE.afterAdvice(opinion(state, m), taken), taken ? "staff: took the media advice" : "staff: ignored the media advice");
        return false;
      });
    }
    // a player the scout watched plays here now
    const watched = data.watched && typeof data.watched === "object" ? data.watched : {};
    for (const [pid, scoutId] of Object.entries(watched)) {
      const p = playerOf(state, Number(pid));
      if (p && p.teamId !== state.userTeamId) continue;
      delete watched[pid];
      const m = p ? members(state, "scout").find((x) => x.id === scoutId) : null;
      if (m) feel(state, m, VOICE.MOVE.signed, `staff: ${p.name} was signed`);
    }
  }

  /** the day for their opinions: who wants to leave, who is gone, who changed his mind */
  function moods(state, data, week) {
    const known = knownOf(data);
    for (const m of members(state).slice()) {
      if (!R.BY_KEY.has(m.role)) continue;
      if (known[m.id] !== undefined && known[m.id] !== m.name) settle(state, m, VOICE.MOVE.start);
      known[m.id] = m.name;
      // time heals, slowly
      if (week && opinion(state, m) < 0) feel(state, m, Math.min(VOICE.MOVE.heal, -opinion(state, m)), "staff: a week went by");
      const now = opinion(state, m);
      const title = (text) => say(text, { name: m.name });
      if (!m.asked) {
        if (now > VOICE.LEAVE.asks) continue;
        m.asked = state.currentDate;
        mail(state, m.role, { title: title(R.L("{name} möchte gehen", "{name} wants to leave")), body: `${say(line(state, "ask", true))}\n\n${say(R.L("Du kannst mich unter Team, Staff gehen lassen, eine Abfindung will ich nicht. Ändert sich nichts, bin ich in drei Wochen weg.", "You can let me go under Team, Staff, I don't want any severance pay. If nothing changes, I'll be gone in three weeks."))}` }, m);
        continue;
      }
      if (VOICE.days(m.asked, state.currentDate) < VOICE.LEAVE.days) continue;
      if (now > VOICE.LEAVE.stays) {
        delete m.asked;
        mail(state, m.role, { title: title(R.L("{name} bleibt", "{name} is staying")), body: say(line(state, "stays", true)) }, m);
        continue;
      }
      // a scout on the road comes home first
      if (m.role === "scout" && (scoutStatus(state).find((x) => x.id === m.id) || {}).busy) continue;
      mail(state, m.role, { title: title(R.L("{name} hat den Club verlassen", "{name} has left the club")), body: say(line(state, "left", true)) }, m);
      state.staff = staffList(state).filter((x) => x !== m);
      leaves(state, m);
      data.managed = true;
      const team = teamOf(state);
      safe("remember", () => ctx.career.remember({ type: "staff.left", text: `${m.name} (${m.role}) left${team ? ` ${team.name}` : ""}, unhappy`, teams: team ? [team.id] : [], data: { role: m.role, tier: R.tierOf(m) } }));
    }
  }

  // ------------------------------------------------------------------ daily and weekly work

  function tick(state, rand) {
    if (!isManager(state) || !state.currentDate) return;
    const random = typeof rand === "function" ? rand : Math.random;
    const data = store.get(state);
    reservations(state);
    autoTrain(state, random, data);
    reports(state, data);
    safe("care", () => lookAfter(state, data));
    safe("last call", () => lastCall(state, data));
    safe("media offers", () => mediaDay(state, data));
    safe("club budget", () => moneyDay(state, data));
    safe("advice", () => advised(state, data));
    let week = false;
    if (!data.lastWeek) data.lastWeek = state.currentDate;
    for (let n = 0; n < 60 && daysBetween(data.lastWeek, state.currentDate) >= 7; n++) {
      data.lastWeek = addDays(data.lastWeek, 7);
      youthWeek(state, random);
      week = true;
    }
    safe("moods", () => moods(state, data, week));
  }

  /** heads that are up already need nobody: the mental coach lifts nobody past this */
  const MIND_ENOUGH = 75;
  /** once a day: the physio and the mental coach look after everybody in the squad, a manager who plays himself too */
  function lookAfter(state, data) {
    if (data.cared === state.currentDate) return;
    data.cared = state.currentDate;
    const physio = effect(state, "physio");
    const mental = effect(state, "mental_coach");
    if (!physio && !mental) return;
    const tenth = (x) => Math.round(x * 10) / 10;
    for (const p of ctx.career.squad(state)) {
      if (p.absence && p.absence.cat === "loan" && p.absence.until >= state.currentDate) continue; // (at another club)
      const c = ctx.career.peekCondition(p);
      const ch = {};
      if (physio && c.fatigue > 0) ch.fatigue = -tenth(physio.fatigue);
      if (physio && c.fitness < 100) ch.fitness = tenth(physio.fitness);
      if (mental && c.mind < MIND_ENOUGH) ch.mind = tenth(mental.mind);
      if (Object.keys(ch).length) ctx.career.nudge(p, ch, "staff: the club's physio and mental coach");
    }
  }

  // ------------------------------------------------------------------ what they do by themselves

  /** the events of every plugin: the EWC, the cups, the season's circuit */
  function calendarOf(state) {
    const svc = ctx.services.get("events-engine");
    return svc && typeof svc.calendar === "function" ? safe("calendar", () => svc.calendar(state)) || [] : [];
  }
  /** the media trainer looks at the offers: the best one nobody misses a match or an event for */
  function mediaDay(state, data) {
    if (!["recommend", "accept"].includes(data.media) || !effect(state, "media_trainer")) return;
    const offers = (Array.isArray(state.mediaOffers) ? state.mediaOffers : []).filter((o) => o && !o.accepted);
    if (!Array.isArray(data.mediaSeen)) data.mediaSeen = [];
    data.mediaSeen = data.mediaSeen.filter((id) => offers.some((o) => o.id === id));
    if (!offers.length) return;
    const eligible = fn("mediaEligible");
    const team = teamOf(state);
    const squad = ((team && team.playerIds) || []).map((id) => playerOf(state, id)).filter((p) => p && !p.retired && !p.isUser);
    const plan = DUTY.mediaPlan(state, {
      today: state.currentDate,
      squad,
      calendar: calendarOf(state),
      free: (p) => !(p.absence && p.absence.until >= state.currentDate) && (eligible ? !!eligible(state, p) : !(p.mediaFreeOn > state.currentDate)),
    });
    const nameOf = (o) => [o.brandName, o.short].filter(Boolean).join(", ");
    const line = (x) => say(R.L("{name}: {offer}, {money}, weg bis {date}", "{name}: {offer}, {money}, away until {date}"), { name: x.player.name, offer: nameOf(x.offer), money: money(x.offer.fee), date: REP.shortDate(x.until, lang_()) });
    const seen = new Set(data.mediaSeen);
    if (data.media === "accept") {
      const accept = engine() && engine().acceptMediaOffer;
      if (typeof accept !== "function") return;
      const done = plan.best.filter((x) => {
        const r = safe("media offer", () => engine().acceptMediaOffer(state, x.offer.id));
        return !!(r && r.ok);
      });
      if (done.length && setting("reports", state) !== false) mail(state, "media_trainer", { title: say(R.L("Medientrainer: {n} zugesagt", "Media trainer: {n} accepted"), { n: done.length }), body: done.map(line).join("\n") });
    } else {
      const fresh = plan.best.filter((x) => !seen.has(x.offer.id));
      if (fresh.length) {
        mail(state, "media_trainer", { title: say(R.L("Medientrainer: das würde ich annehmen", "Media trainer: I would take this")), body: [...plan.best.map(line), "", say(R.L("Damit verpasst niemand ein Match oder ein Event.", "Nobody misses a match or an event with this."))].join("\n") });
        data.mediaSeen.push(...fresh.map((x) => x.offer.id));
        if (!Array.isArray(data.advice)) data.advice = [];
        data.advice.push(...fresh.map((x) => ({ id: x.offer.id, pid: x.player.id })));
      }
    }
    if (!data.mediaNote) return;
    const no = plan.blocked.filter((x) => x.ids.some((id) => !seen.has(id)));
    if (!no.length) return;
    mail(state, "media_trainer", {
      title: say(R.L("Medientrainer: passt nicht in den Kalender", "Media trainer: does not fit the calendar")),
      body: no.map((x) => (x.clash ? say(R.L("{name}: {event} am {date}", "{name}: {event} on {date}"), { name: x.player.name, event: x.clash.name || say(R.L("Match", "Match")), date: REP.shortDate(x.clash.date, lang_()) }) : x.player.name)).join("\n"),
    });
    for (const x of no) data.mediaSeen.push(...x.ids.filter((id) => !data.mediaSeen.includes(id)));
  }

  /** the financial director splits the club's money between transfers and wages, the way the manager wants it */
  function moneyDay(state, data) {
    if (!data.finance || data.finance === "off" || !effect(state, "financial_director")) return;
    const split = fn("budgetSplit"), set = fn("setTransferBudget");
    const b = split && set ? split(state) : null;
    if (!b || !Number.isFinite(Number(b.transfer))) return;
    const real = isReal(state);
    const goal = DUTY.budgetGoal(data.finance, { transfer: Number(b.transfer), room: wageRoom(state), weeks: Number(b.weeks) || 52, step: real ? 1000 : 10000, wageStep: real ? 50 : 1000 });
    if (goal == null) return;
    const was = Number(b.transfer), covered = wageRoom(state) >= 0;
    const r = set(state, goal);
    if (!r || !r.ok) return;
    // whatever the game made of it: wages that were covered stay covered
    if (covered && wageRoom(state) < 0) return void set(state, was);
    data.financeLast = { date: state.currentDate, from: was, to: Number((split(state) || {}).transfer) };
  }

  /** the analyst's and the financial director's mails */
  function reports(state, data) {
    if (setting("reports", state) === false) return;
    const lang = lang_();
    const month = String(state.currentDate).slice(0, 7);
    if (!data.lastMonth) data.lastMonth = month;
    else if (month > data.lastMonth) {
      // the month that just ended (after a long skip only the last one)
      const ended = String(addDays(month + "-01", -1)).slice(0, 7);
      data.lastMonth = month;
      const o = { from: ended + "-01", to: month + "-01", lang, monthName: REP.monthName(ended, lang), t: tr };
      const analyst = effect(state, "data_analyst");
      if (analyst && analyst.monthly) mail(state, "data_analyst", REP.monthlyReport(state, o));
      const fd = effect(state, "financial_director");
      if (fd && fd.report) {
        // (his report warns when the wages are above the budget: did anybody do something about it?)
        const short = wageRoom(state) < 0;
        const director = best(state, "financial_director");
        if (data.wagesShort) feel(state, director, VOICE.afterAdvice(opinion(state, director), !short), short ? "staff: the wages are still too high" : "staff: the wages fit again");
        data.wagesShort = short;
        mail(state, "financial_director", REP.financeReport(state, { ...o, money, wageRoom: wageRoom(state) }));
      }
    }
    const analyst = effect(state, "data_analyst");
    if (analyst && analyst.preview) {
      if (!Array.isArray(data.previewed)) data.previewed = [];
      const f = REP.nextSeries(state, state.currentDate, addDays(state.currentDate, 1));
      if (f && !data.previewed.includes(f.id)) {
        data.previewed.push(f.id);
        if (data.previewed.length > 60) data.previewed.splice(0, data.previewed.length - 60);
        const names = styleNames();
        const styleOf = (p) => {
          const st = stylesOn(state) ? stylesOf(p) : null;
          return st ? names[st.main] || st.main : null;
        };
        mail(state, "data_analyst", REP.opponentReport(state, f, { lang, deep: !!analyst.deep, styleOf, t: tr }));
      }
    }
  }

  const AT_SHORT = /** @type {Record<string, any>} */ ({ com: R.L("KOM", "COM") });
  /** the playstyle coach, after a series: the own players who played, of his style, may improve */
  function styleSeries(state, ids, won) {
    const e = effect(state, "playstyle_coach");
    if (!e || !Array.isArray(ids) || !ids.length || !stylesOn(state)) return [];
    const focus = String(store.get(state).styleFocus || "bruiser");
    const rand = ctx.career.rand(`staff:style:${state.currentDate}:${ids.join(",")}:${won ? 1 : 0}`);
    // his own speciality: four points more after a win, two after a defeat
    const own = PEOPLE.specialOf(best(state, "playstyle_coach")) === focus && setting("values", state) !== false;
    const chance = Math.min(0.8, won ? e.chance + (own ? 0.04 : 0) : e.chance / 2 + (own ? 0.02 : 0));
    const grown = [];
    for (const id of ids) {
      const p = playerOf(state, id);
      if (!p || p.retired || p.isUser || p.teamId !== state.userTeamId) continue;
      const st = stylesOf(p);
      if (!st || (st.main !== focus && !st.extra.includes(focus))) continue;
      const now = p.ratingExact == null ? Number(p.rating) : Number(p.ratingExact);
      const ceiling = ceilingOf(state, p);
      if (rand() >= chance) continue;
      // the value this style stands for grows too, also when his overall cannot any more (plugin "attributes")
      const at = ctx.services.has("attributes") ? ctx.services.get("attributes").grow(state, id, focus, e.gain * 3) : null;
      if (!(ceiling - now > 0)) continue;
      p.ratingExact = Math.min(ceiling, now + e.gain);
      p.rating = Math.floor(p.ratingExact + 1e-9);
      grown.push({ name: p.name, gain: p.ratingExact - now, at });
    }
    if (grown.length && setting("reports", state) !== false) {
      const name = styleNames()[focus] || focus;
      const list = grown.map((g) => `${g.name} +${g.gain.toFixed(2)}${g.at ? ` (${AT_SHORT[g.at] ? say(AT_SHORT[g.at]) : g.at.toUpperCase()})` : ""}`).join(", ");
      mail(state, "playstyle_coach", {
        title: say(R.L("Spielstil-Coach: {name}", "Playstyle coach: {name}"), { name }),
        body: say(R.L("Nach der Serie haben sich verbessert: {list}.", "Improved after the series: {list}."), { list }),
      });
    }
    return grown;
  }

  /** how much further a young player of the club gets with the youth coach (a graduate who came to the academy with it has it already) */
  function youthBonus(state, p) {
    if (!p || p.isUser || p.rlcCoachPotential || p.teamId !== state.userTeamId || (Number(p.age) || 99) > 22) return 0;
    const e = effect(state, "youth_coach");
    return e ? Number(e.potential) || 0 : 0;
  }
  const ceilingOf = (state, p) => Math.min(99, Number(p.potential == null ? p.rating : p.potential) + youthBonus(state, p));

  /** the youth coach: extra development for players up to 21 */
  function youthWeek(state, random) {
    const e = effect(state, "youth_coach");
    const team = teamOf(state);
    if (!e || !team) return 0;
    let grown = 0;
    for (const id of team.playerIds || []) {
      const p = playerOf(state, id);
      if (!p || p.retired || p.isUser || (Number(p.age) || 99) > 21) continue;
      const now = p.ratingExact == null ? Number(p.rating) : Number(p.ratingExact);
      const room = ceilingOf(state, p) - now;
      if (!(room > 0) || random() >= e.chance) continue;
      p.ratingExact = now + Math.min(e.gain, room);
      p.rating = Math.floor(p.ratingExact + 1e-9);
      grown++;
    }
    return grown;
  }

  /** the assistant coach runs the game's own training when it is ready */
  function autoTrain(state, random, data) {
    const e = effect(state, "assistant_coach");
    const eng = engine();
    if (!e || !data.autoTrain || !eng || typeof eng.trainingReady !== "function" || typeof eng.runTraining !== "function") return false;
    if (!eng.trainingReady(state)) return false;
    if (kickoffFirst(state, data, eng)) return true;
    if (e.autoFill && data.autoFill) fillSlots(state, random);
    const plan = typeof eng.trainingPlan === "function" ? eng.trainingPlan(state) : [];
    if (!plan.some((s) => s && s.pid != null)) return false;
    const r = eng.runTraining(state, random);
    if (!r || !r.ok) log.debug("auto training skipped:", r && r.error);
    return !!(r && r.ok);
  }
  /** the kickoffs the team knows and could learn, or null in a game that has none */
  function kickoffs(state) {
    const view = fn("kickoffBookView");
    const book = view ? safe("kickoffs", () => view(state)) : null;
    if (!book || !Array.isArray(book.strats)) return null;
    return DUTY.KICKOFFS.map((id) => book.strats.find((s) => s && s.id === id)).filter(Boolean).map((s) => ({ id: s.id, weeks: Number(s.weeks) || 1, done: Number(s.done) || 0, learned: !!s.learned }));
  }
  /** tier III: the kickoff the manager wants comes before the players' training until the team knows it */
  function kickoffFirst(state, data, eng) {
    if (!data.kickoff || R.tierOf(best(state, "assistant_coach")) < 3 || typeof eng.trainKickoffStrat !== "function") return false;
    const k = (kickoffs(state) || []).find((x) => x.id === data.kickoff);
    if (!k || k.learned) {
      data.kickoff = null;
      return false;
    }
    const r = eng.trainKickoffStrat(state, k.id);
    if (!r || !r.ok) return false;
    if (r.learned) {
      data.kickoff = null;
      if (setting("reports", state) !== false) mail(state, "assistant_coach", { title: say(R.L("Neuer Kickoff gelernt", "New kickoff learned")), body: say(R.L("Das Team beherrscht ihn jetzt. Ab der nächsten Einheit trainieren wieder die Spieler.", "The team knows it now. From the next session on the players train again.")) });
    }
    return true;
  }
  function fillSlots(state, random) {
    const plan = fn("trainingPlan"), ids = fn("trainableIds"), set = fn("setTrainingSlot");
    if (!plan || !ids || !set) return;
    const slots = plan(state);
    const held = fn("trainingHeld") ? fn("trainingHeld")(state) || {} : {};
    const used = new Set(slots.map((s) => s && s.pid).filter((x) => x != null));
    const room = (p) => Number(p.potential == null ? p.rating : p.potential) - Number(p.ratingExact == null ? p.rating : p.ratingExact);
    const pool = ids(state)
      .filter((id) => !used.has(id) && !held[id])
      .map((id) => playerOf(state, id))
      .filter(Boolean)
      .sort((a, b) => room(b) - room(a) || (Number(a.age) || 99) - (Number(b.age) || 99));
    const empty = slots.map((s, i) => (s && s.pid == null ? i : -1)).filter((i) => i >= 0);
    const mode = R.tierOf(best(state, "assistant_coach")) >= 3 ? store.get(state).trainMode : "varied";
    DUTY.trainees(mode, pool.map((p) => p.id), empty.length, random).forEach((id, n) => set(state, empty[n], id, random));
  }

  // ------------------------------------------------------------------ hooks

  /** add a hook if the game has that function; otherwise log it and go on without that effect */
  function hook(kind, id, handler, opts) {
    try {
      if (!ctx.hooks.has(id)) {
        log.warn(`game function not found, effect skipped: ${id}`);
        return false;
      }
      ctx.hooks[kind](id, handler, opts);
      return true;
    } catch (e) {
      log.warn(`could not hook ${id}:`, e);
      return false;
    }
  }

  // the day: after the game's own daily work
  const daily = hook("after", "league:processDailyEvents", (_r, args) => tick(args[0], args[1]));
  ctx.events.on("game:day-advanced", ({ state }) => {
    // fallback (and catch-up): tick only does what is due
    if (!daily) tick(state);
  });

  // scouts: only free scouts start a job, and better scouts are quicker
  hook("around", "engine:startScouting", (next, state, playerId, ...rest) => {
    if (!isManager(state)) return next(state, playerId, ...rest);
    const scouts = members(state, "scout");
    if (!scouts.length) return { ok: false, error: say(R.L("Stelle zuerst einen Scout ein.", "Hire a scout first.")) };
    const free = freeScouts(state);
    if (!free.length) return { ok: false, error: say(R.L("Alle Scouts sind beschäftigt.", "All scouts are busy.")) };
    const before = new Set((state.scouts && state.scouts.jobs) || []);
    const result = next(state, playerId, ...rest);
    if (!result || !result.ok || !state.scouts || !Array.isArray(state.scouts.jobs)) return result;
    const job = state.scouts.jobs.find((j) => j && !before.has(j) && j.playerId === playerId);
    if (!job) return result;
    if (job.scoutId == null || !free.some((s) => s.id === job.scoutId)) job.scoutId = free[0].id;
    const m = scouts.find((s) => s.id === job.scoutId);
    const e = m ? effectBy(state, m) : R.effectOf("scout", 1, strength(state));
    if (e && e.speed > 0 && job.startDate && job.endDate) {
      const total = Math.max(1, daysBetween(job.startDate, job.endDate));
      let end = addDays(job.startDate, Math.max(2, Math.ceil(total * (1 - e.speed))));
      if (end <= state.currentDate) end = addDays(state.currentDate, 1);
      job.endDate = end;
      result.days = Math.max(1, daysBetween(state.currentDate, end));
    }
    return result;
  });

  // scouts: the game's scouting screen counts reserved and missing scouts as used and shows who is away
  hook("after", "engine:scoutSlotsUsed", (used, args) => {
    const state = args[0];
    if (!isManager(state) || typeof used !== "number") return;
    const slots = Number(lg("SCOUT_SLOTS")) || 3;
    return Math.max(used, Math.min(slots, slots - freeScouts(state).length));
  });
  hook("after", "engine:scoutRoster", (list, args) => {
    const state = args[0];
    if (!isManager(state) || !Array.isArray(list)) return;
    const reserved = reservations(state);
    return list.map((s) => (s && !s.out && reserved[String(s.id)] ? { ...s, out: true, watching: say(R.L("Talentsuche", "Talent search")) } : s));
  });

  // scouts: a better scout puts the potential closer to the truth
  hook("around", "league:processScouting", (next, state, ...rest) => {
    if (!isManager(state) || !state.scouts || !Array.isArray(state.scouts.jobs)) return next(state, ...rest);
    const due = state.scouts.jobs.filter((j) => j && j.endDate <= state.currentDate && j.teamId == null && j.scoutId != null);
    const by = new Set(due.map((j) => j.scoutId));
    const tierBy = new Map(due.map((j) => [j.playerId, R.tierOf(members(state, "scout").find((m) => m.id === j.scoutId))]));
    const result = next(state, ...rest);
    if (by.size) worked(state, PEOPLE.XP.report, (m) => by.has(m.id));
    if (due.length) {
      const data = store.get(state);
      const watched = data.watched && typeof data.watched === "object" ? data.watched : (data.watched = {});
      for (const j of due) if ((playerOf(state, j.playerId) || {}).teamId !== state.userTeamId) watched[j.playerId] = j.scoutId;
      for (const pid of Object.keys(watched).slice(0, -40)) delete watched[pid];
    }
    const ceiling = fn("reachableCeiling");
    for (const [pid, tier] of tierBy) {
      const e = R.effectOf("scout", tier || 1);
      const rep = state.scouts.reports && state.scouts.reports[pid];
      const p = playerOf(state, pid);
      if (!e || e.spread >= 3 || !rep || !p || !ceiling || rep.date !== state.currentDate) continue;
      const truth = Number(ceiling(p));
      const oldLo = rep.potLo, oldHi = rep.potHi;
      const centre = truth + Math.round(((oldLo + oldHi) / 2 - truth) * (e.spread / 3));
      rep.potLo = clamp(Math.max(p.rating, centre - e.spread), 40, 99);
      rep.potHi = clamp(Math.max(rep.potLo, centre + e.spread), 40, 99);
      // the game's mail about this report shows the range too
      const old = `${oldLo}-${oldHi}`;
      for (const m of (state.inbox || []).slice(-12)) {
        if (m && m.type === "scout_report" && m.date === state.currentDate && typeof m.body === "string" && m.body.split(old).length === 2 && m.body.includes(p.name)) {
          m.body = m.body.replace(old, `${rep.potLo}-${rep.potHi}`);
        }
      }
    }
    return result;
  });

  // assistant coach: shorter break between sessions
  const cooldown = (state) => {
    const e = effect(state, "assistant_coach");
    const base = Number(lg("TRAIN_COOLDOWN_DAYS")) || 7;
    return e && e.cut ? Math.max(1, base - e.cut) : 0;
  };
  const ready = (next, state, ...rest) => {
    const cd = state ? cooldown(state) : 0;
    if (!cd) return next(state, ...rest);
    if (!state.training || !state.training.lastDate) return true;
    return daysBetween(state.training.lastDate, state.currentDate) >= cd;
  };
  const daysLeft = (next, state, ...rest) => {
    const cd = state ? cooldown(state) : 0;
    if (!cd) return next(state, ...rest);
    if (!state.training || !state.training.lastDate) return 0;
    return Math.max(0, cd - daysBetween(state.training.lastDate, state.currentDate));
  };
  // "league:x" is one hook point with the engine's exported copy: inner calls and other game files both see it
  hook("around", "league:trainingReady", ready);
  hook("around", "league:trainingDaysLeft", daysLeft);

  // assistant coach: bigger gains per session
  hook("around", "engine:runTraining", (next, state, ...rest) => {
    const e = effect(state, "assistant_coach");
    const planFn = fn("trainingPlan");
    if (!e || !e.gain || !planFn) return next(state, ...rest);
    const ids = [...new Set(planFn(state).map((s) => s && s.pid).filter((x) => x != null))];
    const exact = (p) => (p.ratingExact == null ? Number(p.rating) : Number(p.ratingExact));
    const before = new Map(ids.map((id) => [id, playerOf(state, id)]).filter(([, p]) => p).map(([id, p]) => [id, exact(p)]));
    const result = next(state, ...rest);
    if (!result || !result.ok) return result;
    for (const [id, was] of before) {
      const p = playerOf(state, id);
      const gained = p ? exact(p) - was : 0;
      if (!(gained > 0)) continue;
      p.ratingExact = Math.min(99, exact(p) + gained * e.gain);
      p.rating = Math.floor(p.ratingExact + 1e-9);
    }
    return result;
  });
  hook("after", "engine:trainingGain", (gains, args) => {
    const e = effect(args[0], "assistant_coach");
    if (!e || !e.gain || !gains || typeof gains !== "object") return;
    const out = {};
    for (const [id, v] of Object.entries(gains)) out[id] = typeof v === "number" ? v * (1 + e.gain) : v;
    return out;
  });

  // mental coach: every morale change of the own players goes through adjustMorale
  hook("around", "league:adjustMorale", (next, player, delta, ...rest) => {
    const state = ctx.game.state();
    if (!state || !player || player.teamId !== state.userTeamId || typeof delta !== "number" || !delta) return next(player, delta, ...rest);
    const e = effect(state, "mental_coach");
    if (!e) return next(player, delta, ...rest);
    return next(player, delta < 0 ? delta * (1 - e.cushion) : delta * (1 + e.boost), ...rest);
  });

  // mental coach: a lost series costs form less often (the game calls applyFormLoss per player after a defeat)
  hook("around", "league:applyFormLoss", (next, state, player, ...rest) => {
    const e = state && player && player.teamId === state.userTeamId ? effect(state, "mental_coach") : null;
    if (e && e.form > 0 && ctx.career.rand(`staff:form:${state.currentDate}:${player.id}`)() < e.form) return undefined;
    return next(state, player, ...rest);
  });

  // playstyle coach: after every series the game settles (played or simulated)
  hook("after", "league:applySeriesResult", (_r, args) => {
    const [state, ids, won] = args;
    if (!state || !isManager(state)) return;
    styleSeries(state, ids, !!won);
    // (the game settles every series of the season here, the other clubs' too)
    if (Array.isArray(ids) && ids.some((id) => (playerOf(state, id) || {}).teamId === state.userTeamId)) {
      worked(state, PEOPLE.XP.series);
      safe("after a series", () => afterSeries(state, !!won));
    }
  });

  // physio: injuries and illness of the own players are shorter (before the game writes dates and news)
  hook("around", "league:startAbsence", (next, state, rand, player, reason, days, ...rest) => {
    const cat = (reason && reason.cat) || "injury";
    const e = player && state && player.teamId === state.userTeamId && (cat === "injury" || cat === "illness") ? effect(state, "physio") : null;
    const n = Number(days);
    if (!e || !(n > 1)) return next(state, rand, player, reason, days, ...rest);
    return next(state, rand, player, reason, Math.max(1, n - Math.floor(n * e.shorten)), ...rest);
  });

  // media trainer: sponsors (paid by the game's season code, shown in finances) and followers
  {
    hook("after", "league:sponsorIncome", (income, args) => {
      const [state, team] = args;
      const e = team && state && team.id === state.userTeamId ? effect(state, "media_trainer") : null;
      if (!e || typeof income !== "number" || !(income > 0)) return;
      const step = isReal(state) ? 100 : 1000;
      return Math.round((income * (1 + e.sponsor)) / step) * step;
    });
  }
  hook("around", "league:bumpFollowers", (next, state, target, ...rest) => {
    const gained = next(state, target, ...rest);
    const e = state && target && typeof target.rating === "number" && target.teamId === state.userTeamId ? effect(state, "media_trainer") : null;
    if (!e || typeof gained !== "number" || !(gained > 0)) return gained;
    const extra = Math.round(gained * e.followers);
    target.followers = (Number(target.followers) || 0) + extra;
    return gained + extra;
  });

  // media trainer: players are ready for the next media job sooner
  hook("after", "league:mediaRestDays", (days, args) => {
    const e = effect(args[0], "media_trainer");
    if (!e || !e.rest || typeof days !== "number") return;
    return Math.max(1, days - e.rest);
  });

  // financial director: a new negotiation starts from a lower demand (transfers, renewals, free agents)
  hook("around", "league:contractInfo", (next, state, kind, id, ...rest) => {
    const e = state ? effect(state, "financial_director") : null;
    const keyFn = fn("negotiationKey");
    let had = true;
    if (e && keyFn) {
      try {
        const key = keyFn(state, kind, id);
        had = !!(state.negotiations && key != null && state.negotiations[key]);
      } catch (err) {
        had = true;
      }
    }
    const result = next(state, kind, id, ...rest);
    if (!e || had || !result || result.error || !result.neg || typeof result.neg.demand !== "number" || result.neg.staffCut != null) return result;
    const round = fn("roundWage");
    const lower = result.neg.demand * (1 - e.cut);
    result.neg.demand = round ? round(state, lower) : Math.round(lower);
    result.neg.staffCut = e.cut;
    result.demand = result.neg.demand;
    return result;
  });
  // financial director: content creators ask for less too
  hook("after", "league:creatorDemand", (demand, args) => {
    const state = args[0];
    const e = state ? effect(state, "financial_director") : null;
    if (!e || typeof demand !== "number" || !(demand > 0)) return;
    const lower = demand * (1 - e.cut);
    return isReal(state) ? Math.max(50, Math.round(lower / 50) * 50) : Math.max(500, Math.round(lower / 500) * 500);
  });

  // engineer: the headquarters costs less (buyFacility and facilityBoard ask facilityUpgradeCost)
  {
    hook("after", "league:facilityUpgradeCost", (cost, args) => {
      const e = effect(args[0], "engineer");
      if (!e || typeof cost !== "number" || !(cost > 0)) return;
      return Math.round(cost * (1 - e.discount));
    });
  }

  // the game hires three scouts when a manager has no staff at all; not after the player fired them
  // small start: a manager career that gets its first staff from the game keeps one scout, not three
  hook("around", "engine:seedStaff", (next, state, ...rest) => {
    if (isManager(state) && ctx.store.has(state) && store.get(state).managed && setting("keepEmpty", state) && !members(state).length) return undefined;
    const empty = isManager(state) && !members(state).length;
    const out = next(state, ...rest);
    if (empty && setting("smallStart", state)) {
      const scouts = members(state, "scout");
      if (scouts.length > 1) state.staff = staffList(state).filter((m) => m.role !== "scout" || m === scouts[0]);
    }
    return out;
  });

  // the youth coach: players up to 22 can get further than they could without him
  hook("after", "league:reachableCeiling", (ceiling, args) => {
    const p = args[0];
    const state = p && typeof ceiling === "number" ? ctx.game.state() : null;
    const more = state && isManager(state) ? youthBonus(state, p) : 0;
    return more ? Math.min(99, ceiling + more) : undefined;
  });

  // the new season: contracts that ran out; and with the youth coach whoever fades from 24 on loses less
  hook("around", "engine:startNextSeason", (next, state0, ...rest) => {
    const exact = (p) => (p.ratingExact == null ? Number(p.rating) : Number(p.ratingExact));
    const e = state0 && isManager(state0) ? effect(state0, "youth_coach") : null;
    const team = e && e.keep ? teamOf(state0) : null;
    const before = new Map(((team && team.playerIds) || []).map((id) => playerOf(state0, id)).filter((p) => p && !p.isUser && Number(p.age) >= 24).map((p) => [p.id, exact(p)]));
    const result = next(state0, ...rest);
    const state = result && typeof result === "object" && result.season ? result : state0;
    for (const [id, was] of before) {
      const p = playerOf(state, id);
      if (!p || p.retired || p.teamId !== state.userTeamId || !(exact(p) < was)) continue;
      p.ratingExact = exact(p) + (was - exact(p)) * e.keep;
      p.rating = Math.floor(p.ratingExact + 1e-9);
    }
    if (isManager(state) && !state.sacked && ctx.store.has(state)) newSeason(state);
    return result;
  });

  // ------------------------------------------------------------------ the service for other plugins

  const api = {
    version: 1,
    roles: () => R.ROLES.map((r) => ({ key: r.key, name: r.name, max: r.max })),
    /** best tier (0 = nobody) of a role */
    tier: (state, role) => {
      const m = state && isManager(state) ? best(state, role) : null;
      return m ? R.tierOf(m) : 0;
    },
    effect: (state, role) => effect(state, role),
    members: (state, role) => (state ? members(state, role).map((m) => ({ id: m.id, role: m.role, name: m.name, tier: R.tierOf(m), exp: PEOPLE.expOf(m), wage: m.wage, opinion: opinion(state, m) })) : []),
    /** scouts with what they are doing: busy = null | "job" | "reserved"; their eye for talent (0 to 5) and the region they know best */
    scouts: (state) => {
      if (!state || !isManager(state)) return [];
      const on = setting("values", state) !== false;
      const by = new Map(members(state, "scout").map((m) => [m.id, m]));
      return scoutStatus(state).map((s) => ({ ...s, academy: R.effectOf("scout", s.tier).academy, eye: on ? PEOPLE.eyeOf(by.get(s.id)) : 0, region: PEOPLE.specialOf(by.get(s.id)), values: PEOPLE.valuesOf(by.get(s.id), s.tier) }));
    },
    /** work done elsewhere: "report" (of one scout), "academy" (a week with prospects), "loan" (it brought somebody on) */
    work(state, role, kind, id) {
      if (state && isManager(state) && PEOPLE.XP[kind]) worked(state, PEOPLE.XP[kind], (m) => m.role === role && (id == null || String(m.id) === String(id)));
    },
    /** a text with the name and job of whoever does that role (for mails another plugin sends itself) */
    signed: (state, who, body) => (state && isManager(state) ? signed(state, who, body) : String(body || "")),
    /** something elsewhere went well (or badly) for whoever does that role: he remembers it */
    feel: (state, role, delta, why) => {
      const m = state && isManager(state) ? best(state, role) : null;
      if (m) feel(state, m, Number(delta) || 0, String(why || "staff"));
    },
    /** a mail of the staff, so that it stands among its reports */
    mail: (state, who, msg) => mail(state, who, msg),
    /** the financial director pays what is owed as soon as the money is there */
    paysBills: (state) => !!(state && effect(state, "financial_director") && store.get(state).payBills !== false),
    /** keep a scout for something else (the academy) until a date; normal scouting skips him */
    reserveScout(state, scoutId, by, until) {
      if (!isManager(state)) return { ok: false, error: say(R.L("Nur in der Manager-Karriere.", "Manager careers only.")) };
      const s = scoutStatus(state).find((x) => String(x.id) === String(scoutId));
      if (!s) return { ok: false, error: say(R.L("Diesen Scout gibt es nicht mehr.", "This scout no longer exists.")) };
      if (s.busy) return { ok: false, error: say(R.L("{name} ist schon unterwegs.", "{name} is already busy."), { name: s.name }) };
      reservations(state)[String(scoutId)] = { by: String(by || "?"), until: until || null };
      return { ok: true };
    },
    releaseScout(state, scoutId) {
      if (!state) return false;
      const r = reservations(state);
      const had = !!r[String(scoutId)];
      delete r[String(scoutId)];
      return had;
    },
    engineerDiscount: (state) => {
      const e = effect(state, "engineer");
      return e ? e.discount : 0;
    },
    youthCoach: (state) => {
      const e = effect(state, "youth_coach");
      return e ? { tier: api.tier(state, "youth_coach"), academy: e.academy, potential: e.potential } : null;
    },
    loanManager: (state) => {
      const e = effect(state, "loan_manager");
      return e ? { tier: api.tier(state, "loan_manager"), capacity: e.capacity, chance: e.chance, gain: e.gain } : null;
    },
  };
  ctx.services.provide("staff", api);

  // ------------------------------------------------------------------ the game window

  function view() {
    const state = ctx.game.state();
    if (!isManager(state)) return { manager: false };
    const team = teamOf(state);
    const data = store.get(state);
    const tierNow = hqTier(state);
    const names = hqNames();
    const scouts = scoutStatus(state);
    const s = strength(state);
    const hired = staffList(state).filter((m) => m && typeof m === "object");
    const roles = R.ROLES.map((role) => {
      const list = members(state, role.key);
      return {
        key: role.key,
        name: role.name,
        icon: role.icon,
        summary: role.summary,
        max: role.max,
        hired: list.map((m) => {
          const t = R.tierOf(m);
          const sc = scouts.find((x) => x.id === m.id);
          return { id: m.id, name: m.name, tier: t, opinion: opinion(state, m), asked: !!m.asked, wage: Number(m.wage) || 0, effect: effectText(role, effectBy(state, m)), values: PEOPLE.valuesOf(m, t), spec: PEOPLE.specialOf(m), ready: setting("autoPoints", state) === false && PEOPLE.ready(m, t), exp: grows(role.key) ? PEOPLE.expOf(m) : null, next: grows(role.key) && PEOPLE.learns(m) ? Math.min(1, (Number(m.xp) || 0) / PEOPLE.barOf(t)) : null, left: PEOPLE.left(m, seasonNow(state)), severance: severance(state, m), ask: PEOPLE.left(m, seasonNow(state)) === 1 ? askOf(state, m) : null, hiredOn: m.hiredOn || null, busy: sc ? sc.busy : null, until: sc ? sc.until : null, watching: sc ? sc.watching : null, by: sc ? sc.by : null };
        }),
        tiers: [1, 2, 3].map((t) => {
          const need = requiredHq(state, role.key, t);
          return {
            tier: t,
            effect: effectText(role, R.effectOf(role.key, t, s)),
            wage: wageFor(state, role.key, t),
            fee: feeFor(state, role.key, t),
            needHq: need,
            needName: need ? names[need - 1] || `HQ ${need}` : null,
            locked: need > tierNow,
            // who could start now (nobody needs a list while the place is taken)
            people: need <= tierNow && list.length < role.max ? candidatesFor(state, role.key, t) : [],
          };
        }),
      };
    });
    const known = new Set(R.ROLES.map((r) => r.key));
    return {
      manager: true,
      date: state.currentDate,
      real: isReal(state),
      budget: team ? Number(team.budget) || 0 : 0,
      wageRoom: wageRoom(state),
      staffWages: hired.reduce((sum, m) => sum + (Number(m.wage) || 0), 0),
      hq: { tier: tierNow, name: tierNow ? names[tierNow - 1] || `HQ ${tierNow}` : null },
      autoRenew: setting("autoRenew", state) !== false,
      seasons: PEOPLE.SEASONS,
      maxExp: PEOPLE.MAX,
      autoTrain: !!data.autoTrain,
      autoFill: data.autoFill !== false,
      autoPoints: setting("autoPoints", state) !== false,
      trainMode: DUTY.TRAIN.includes(data.trainMode) ? data.trainMode : "varied",
      kickoffs: kickoffs(state),
      kickoff: data.kickoff || null,
      media: DUTY.MEDIA.includes(data.media) ? data.media : "manual",
      mediaNote: !!data.mediaNote,
      finance: DUTY.FINANCE.includes(data.finance) ? data.finance : "off",
      financeLast: data.financeLast || null,
      canFinance: !!(fn("budgetSplit") && fn("setTransferBudget")),
      payBills: data.payBills !== false,
      reports: setting("reports", state) !== false,
      cooldown: cooldown(state) || Number(lg("TRAIN_COOLDOWN_DAYS")) || 7,
      styles: Object.entries(styleNames()).map(([key, name]) => ({ key, name: String(name) })),
      styleFocus: String(data.styleFocus || "bruiser"),
      stylesOn: !!playerBots() && stylesOn(state),
      styleCount: (() => {
        const focus = String(data.styleFocus || "bruiser");
        return (team ? team.playerIds || [] : []).map((id) => stylesOf(playerOf(state, id))).filter((st) => st && (st.main === focus || st.extra.includes(focus))).length;
      })(),
      // whom he teaches a new playstyle right now (plugin "playstyles")
      lesson: ctx.services.has("playstyles") ? ctx.services.get("playstyles").lesson(state) : undefined,
      roles,
      others: hired.filter((m) => !known.has(m.role)).map((m) => ({ id: m.id, name: m.name, role: String(m.role || "?"), wage: Number(m.wage) || 0 })),
    };
  }

  const guard = (fnc) => (p) => {
    const state = ctx.game.state();
    if (!state) return { ok: false, error: say(R.L("Keine Karriere geladen.", "No career loaded.")) };
    try {
      return fnc(state, p || {});
    } catch (e) {
      log.error("action failed:", e);
      return { ok: false, error: String((e && e.message) || e) };
    }
  };
  ctx.actions.register("view", () => view());
  ctx.actions.register("hire", guard(hire), { saves: true });
  ctx.actions.register("fire", guard(fire), { saves: true });
  ctx.actions.register("renew", guard(renew), { saves: true });
  ctx.actions.register("train", guard(train), { saves: true });
  ctx.actions.register("autoPoints", guard((state, p) => (ctx.settings.set("autoPoints", !!p.on, state), { ok: true })), { saves: true });
  /** what they do by themselves: { media, mediaNote, finance, payBills, trainMode, kickoff } */
  ctx.actions.register(
    "duties",
    guard((state, p) => {
      if (!isManager(state)) return { ok: false };
      const data = store.get(state);
      const pick = { media: DUTY.MEDIA, finance: DUTY.FINANCE, trainMode: DUTY.TRAIN, kickoff: [null, ...DUTY.KICKOFFS] };
      for (const [k, all] of Object.entries(pick)) if (p[k] !== undefined && all.includes(p[k])) data[k] = p[k];
      for (const k of ["mediaNote", "payBills"]) if (p[k] !== undefined) data[k] = !!p[k];
      if (p.media !== undefined) data.mediaSeen = [];
      if (p.finance !== undefined) safe("club budget", () => moneyDay(state, data));
      return { ok: true };
    }),
    { saves: true }
  );
  /** the staff's mails, the newest first; the game's own scouting reports are among them */
  ctx.actions.register("reports", () => {
    const state = ctx.game.state();
    if (!isManager(state)) return [];
    return (state.inbox || []).filter((m) => m && (m.rlcStaff || m.type === "scout_report")).slice(-120).reverse().map((m) => ({ id: m.id, date: m.date, title: m.title, body: String(m.body || ""), who: m.rlcStaff || "scout", unread: !!m.unread }));
  });
  ctx.actions.register("autoRenew", guard((state, p) => (ctx.settings.set("autoRenew", !!p.on, state), { ok: true })), { saves: true });
  ctx.actions.register(
    "autoTrain",
    guard((state, p) => {
      if (!isManager(state)) return { ok: false };
      const data = store.get(state);
      if (p.autoTrain !== undefined) data.autoTrain = !!p.autoTrain;
      if (p.autoFill !== undefined) data.autoFill = !!p.autoFill;
      return { ok: true, autoTrain: data.autoTrain, autoFill: data.autoFill };
    }),
    { saves: true }
  );

  ctx.actions.register(
    "styleFocus",
    guard((state, p) => {
      if (!isManager(state)) return { ok: false };
      const key = String(p.style || "");
      if (!Object.prototype.hasOwnProperty.call(styleNames(), key)) return { ok: false, error: say(R.L("Unbekannter Spielstil.", "Unknown playstyle.")) };
      store.get(state).styleFocus = key;
      return { ok: true, style: key };
    }),
    { saves: true }
  );

  // for tests and other code in this plugin
  return { api, hire, fire, renew, train, mediaDay, moneyDay, newSeason, candidatesFor, effect, tick, youthWeek, autoTrain, view, wageFor, feeFor, styleSeries };
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
