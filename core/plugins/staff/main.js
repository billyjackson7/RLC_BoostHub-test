"use strict";

/**
 * Staff plugin for manager careers.
 * Based on the Staff Rework addon (v4.0.1) by Billy.
 * 
 * 11 roles with 3 tiers each, attribute system, XP training, contracts,
 * and role-specific effects hooked into the game's mechanics.
 */

const R = require("./roles");
const PEOPLE = require("./people");

const L = (de, en) => ({ de, en });

// ------------------------------------------------------------------ Kickoff strategies (Assistant Coach Tier III)
const KICKOFF_STRATEGIES = {
  delay: { id: "delay", name: L("Verzögerung", "Delay"), sessions: 1 },
  fake: { id: "fake", name: L("Finte", "Fake"), sessions: 2 },
  directional: { id: "directional", name: L("Richtung", "Directional"), sessions: 2 },
  spanish: { id: "spanish", name: L("Spanische Wand", "Spanish"), sessions: 3 },
  wall: { id: "wall", name: L("Mauer", "Wall"), sessions: 3 },
};

// ------------------------------------------------------------------ Playstyle options
const PLAYSTYLE_OPTIONS = [
  { id: "bruiser", name: "Bruiser" },
  { id: "relentless", name: "Relentless" },
  { id: "tiki_taka", name: "Tiki Taka" },
  { id: "anticipate", name: "Anticipate" },
  { id: "technical", name: "Technical" },
  { id: "trickster", name: "Trickster" },
];

// ------------------------------------------------------------------ HQ facility requirements
const TIER_FACILITY_REQUIREMENTS = {
  scout: { bad: 0, mid: 3, best: 5 },
  mental_coach: { bad: 0, mid: 4, best: 6 },
  media_trainer: { bad: 0, mid: 1, best: 4 },
  assistant_coach: { bad: 0, mid: 2, best: 4 },
  engineer: { bad: 0, mid: 0, best: 0 },
  physio: { bad: 0, mid: 4, best: 5 },
  youth_coach: { bad: 0, mid: 3, best: 5 },
  playstyle_coach: { bad: 0, mid: 4, best: 6 },
  loan_manager: { bad: 0, mid: 3, best: 5 },
  financial_director: { bad: 0, mid: 0, best: 0 },
  data_analyst: { bad: 0, mid: 0, best: 0 },
};

// Career regions a scout can specialise in (Youth Academy talent searches)
const SCOUT_REGIONS = ["eu", "na", "sam", "oce", "mena", "apac", "ssa"];

/** a small deterministic hash (FNV-1a) for picking a scout's specialism region */
function M_hash(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h >>> 0;
}

// ------------------------------------------------------------------ Helper functions
function tierIndex(tier) {
  return tier === "bad" ? 0 : tier === "mid" ? 1 : 2;
}

function tierFromIndex(i) {
  return ["bad", "mid", "best"][i] || "bad";
}

function getRole(key) {
  return R.ROLES[key] || null;
}

function getRoleKeys() {
  return Object.keys(R.ROLES);
}

function getTierData(roleKey, tier) {
  const role = getRole(roleKey);
  if (!role) return null;
  return role.tiers[tier] || null;
}

function getRequiredHq(roleKey, tier) {
  const reqs = TIER_FACILITY_REQUIREMENTS[roleKey];
  if (!reqs) return 0;
  return reqs[tier] || 0;
}

// ------------------------------------------------------------------ Plugin activation
module.exports = function activate(ctx) {
  const log = ctx.log;
  
  // ------------------------------------------------------------------ Store definition
  const store = ctx.store.define({
    version: 1,
    defaults: () => ({
      autoTrain: false,
      autoFill: true,
      managed: false,
      reserved: {},
      lastWeek: null,
      styleFocus: "bruiser",
      lastMonth: null,
      previewed: [],
      autoPayArrears: false,
      sendMonthlyExpenseReport: false,
      seenJobs: [],

      trainingReadyMailed: [],
      market: { month: null, by: {} },
    }),
  });

  // ------------------------------------------------------------------ Game access helpers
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

  const fillIn = (s, vars) => (vars ? String(s).replace(/{(\w+)}/g, (m, k) => (k in vars && vars[k] != null ? String(vars[k]) : m)) : String(s));
  
  const tr = (o, vars) => {
    if (typeof ctx.t === "function") return ctx.t(o, vars, lang() === "de" ? "de" : undefined);
    return fillIn(o[lang()] || o.en, vars);
  };
  
  const say = (text, vars) => (text && typeof text === "object" ? tr(text, vars) : String(text || ""));
  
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

  function roundFine(state, x) {
    const step = isReal(state) ? 10 : 100;
    return Math.max(step, Math.round(x / step) * step);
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

  function money(x) {
    const f = fn("fmtMoney");
    try {
      if (f) return String(f(Math.round(x)));
    } catch (e) {
      /* fall through */
    }
    return "$" + Math.round(x).toLocaleString("en-US");
  }

  // ------------------------------------------------------------------ Playstyle helpers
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
    const pb2 = playerBots();
    let names = null;
    try {
      const data = pb2 && typeof pb2.load === "function" ? pb2.load() : null;
      names = data && data.playstyleNames && typeof data.playstyleNames === "object" ? data.playstyleNames : null;
    } catch (e) {
      names = null;
    }
    return names && Object.keys(names).length ? names : DEFAULT_STYLES;
  }

  function stylesOn(state) {
    const f = fn("botSystemOf");
    try {
      const sys = f ? f(state) : null;
      return !(sys && sys.id === "classic");
    } catch (e) {
      return true;
    }
  }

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

  // ------------------------------------------------------------------ Staff list management
  const setting = (key, state) => ctx.settings.get(key, state);

  function staffList(state) {
    if (!Array.isArray(state.staff)) state.staff = [];
    return state.staff;
  }

  const members = (state, role) => staffList(state).filter((m) => m && typeof m === "object" && (!role || m.role === role));

  function best(state, role) {
    let top = null;
    for (const m of members(state, role)) {
      if (!top || tierIndex(m.tier) > tierIndex(top.tier)) top = m;
    }
    return top;
  }

  function effect(state, role) {
    if (!state || !isManager(state)) return null;
    const m = best(state, role);
    return m ? effectBy(state, m) : null;
  }

  function effectBy(state, m) {
    const tierData = getTierData(m.role, m.tier);
    if (!tierData) return null;
    const factor = R.attributeFactor(m.attributes, m.tier);
    return { ...tierData, factor };
  }

  function grows(roleKey) {
    const role = getRole(roleKey);
    return role && role.attributes && role.attributes.length > 0;
  }

  // ------------------------------------------------------------------ Wage and fee calculations
  function wageFor(state, roleKey, tier) {
    const tierData = getTierData(roleKey, tier);
    if (!tierData) return 0;
    const base = isReal(state) ? tierData.realWage : tierData.wage;
    return roundMoney(state, base);
  }

  function feeFor(state, roleKey, tier) {
    const tierData = getTierData(roleKey, tier);
    if (!tierData) return 0;
    const base = isReal(state) ? tierData.realFee : tierData.fee;
    return base > 0 ? roundMoney(state, base) : 0;
  }

  function requiredHq(state, roleKey, tier) {
    return getRequiredHq(roleKey, tier);
  }

  // ------------------------------------------------------------------ Scout management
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
        tier: m.tier,
        busy: job ? "job" : r ? "reserved" : null,
        by: r ? r.by : null,
        until: job ? job.endDate : r ? r.until : null,
        watching: watching ? watching.name : null,
      };
    });
  }

  function freeScouts(state) {
    const list = scoutStatus(state).filter((s) => !s.busy);
    const jobs = (state.scouts && Array.isArray(state.scouts.jobs) ? state.scouts.jobs : []).filter((j) => j && j.scoutId == null);
    return list.slice(0, Math.max(0, list.length - jobs.length));
  }

  // ------------------------------------------------------------------ Service API for youth academy
  function reserveScout(state, scoutId, by, until) {
    const scouts = members(state, "scout");
    const m = scouts.find((s) => String(s.id) === String(scoutId));
    if (!m) return { ok: false, error: "Scout not found" };
    const status = scoutStatus(state).find((s) => s.id === m.id);
    if (status && status.busy) return { ok: false, error: "Scout is busy" };
    const data = store.get(state);
    if (!data.reserved || typeof data.reserved !== "object") data.reserved = {};
    data.reserved[String(m.id)] = { by, until };
    return { ok: true, scout: m };
  }

  function releaseScout(state, scoutId) {
    const data = store.get(state);
    if (data.reserved && typeof data.reserved === "object") delete data.reserved[String(scoutId)];
    return { ok: true };
  }

  function scouts(state) {
    // academy search widths by scout tier (Youth Academy estimate ranges)
    const ACADEMY_WIDTH = { bad: 30, mid: 20, best: 15 };
    return members(state, "scout").map((m) => ({
      id: m.id,
      name: m.name,
      tier: m.tier,
      tierIndex: tierIndex(m.tier) + 1,
      attributes: m.attributes || {},
      academy: ACADEMY_WIDTH[m.tier] || 30,
      specialismRegion: m.specialismRegion || null,
    }));
  }

  function engineerDiscount(state) {
    const e = effect(state, "engineer");
    return e ? e.discount || 0 : 0;
  }

  function youthCoach(state) {
    // Youth Academy growth chance by tier (weekly), +0.25 rating per success at ages 15-17
    const CHANCE = { bad: 0.10, mid: 0.15, best: 0.20 };
    const c = effect(state, "youth_coach");
    const m = best(state, "youth_coach");
    if (!c || !m) return null;
    return {
      tier: tierIndex(m.tier) + 1,
      academy: CHANCE[m.tier] || 0.10,
      chance: CHANCE[m.tier] || 0.10,
      gain: 0.25,
      potential: c.potential || 0,
      decay: c.decay || 0,
    };
  }

  function loanManager(state) {
    // development odds per completed host fixture: youth and non-youth loans
    const YOUTH = { bad: { win: 0.30, loss: 0.15 }, mid: { win: 0.40, loss: 0.20 }, best: { win: 0.50, loss: 0.25 } };
    const NON_YOUTH = { bad: { win: 0.20, loss: 0.10 }, mid: { win: 0.30, loss: 0.15 }, best: { win: 0.40, loss: 0.20 } };
    const lm = effect(state, "loan_manager");
    const m = best(state, "loan_manager");
    if (!lm || !m) return null;
    const tier = m.tier;
    const y = YOUTH[tier] || YOUTH.bad;
    const n = NON_YOUTH[tier] || NON_YOUTH.bad;
    return {
      tier: tierIndex(tier) + 1,
      capacity: lm.activeLoans || 0,
      chance: y.win,
      lossChance: y.loss,
      gain: 0.05,
      nonYouthChance: n.win,
      nonYouthLossChance: n.loss,
      nonYouthGain: 0.02,
    };
  }

  // ------------------------------------------------------------------ Hiring and firing
  function newName(taken, rand) {
    const world = ctx.services.get("world-plus");
    let name = null;
    try {
      name = world && typeof world.staffName === "function" ? world.staffName(taken) : null;
    } catch (e) {
      name = null;
    }
    if (name && !taken.includes(name)) return name;
    
    // Fallback: generate from role's name pool
    const roleKeys = getRoleKeys();
    const allNames = [];
    for (const key of roleKeys) {
      const role = getRole(key);
      if (role && role.names) allNames.push(...role.names);
    }
    const available = allNames.filter((n) => !taken.includes(n));
    if (available.length) return available[Math.floor(rand() * available.length)];
    return `Staff ${taken.length + 1}`;
  }

  function candidatesFor(state, roleKey, tier) {
    const data = store.get(state);
    const month = String(state.currentDate || "").slice(0, 7);
    if (!data.market || data.market.month !== month) data.market = { month, by: {} };
    const key = `${roleKey}:${tier}`;
    if (!data.market.by[key]) {
      const rand = ctx.career.rand(`staff:market:${state.userTeamId}:${month}:${key}`);
      const taken = [...staffList(state).map((m) => m && m.name), ...Object.values(data.market.by).flat().map((c) => c.name)].filter(Boolean);
      const role = getRole(roleKey);
      const namePool = role && role.names ? role.names : [];
      const available = namePool.filter((n) => !taken.includes(n));
      const candidates = [];
      for (let i = 0; i < 3 && available.length; i++) {
        const idx = Math.floor(rand() * available.length);
        const name = available.splice(idx, 1)[0];
        candidates.push({ name, ask: 0.9 + rand() * 0.2 });
      }
      data.market.by[key] = candidates;
    }
    return data.market.by[key].map((c, i) => ({
      i,
      name: c.name,
      wage: roundFine(state, wageFor(state, roleKey, tier) * c.ask),
    }));
  }

  function hire(state, p) {
    if (!isManager(state)) return { ok: false, error: say(L("Staff gibt es nur in der Manager-Karriere.", "Staff is only available in a manager career.")) };
    const roleKey = String(p && p.role);
    const tier = p && p.tier;
    const role = getRole(roleKey);
    if (!role || !tier || !role.tiers[tier]) return { ok: false, error: say(L("Unbekannte Rolle oder Stufe.", "Unknown role or tier.")) };
    const team = teamOf(state);
    if (!team) return { ok: false, error: say(L("Kein Club gefunden.", "No club found.")) };

    const need = requiredHq(state, roleKey, tier);
    if (need > hqTier(state)) {
      const name = hqNames()[need - 1] || `HQ ${need}`;
      return { ok: false, error: say(L("Stufe {tier} braucht das HQ «{name}».", 'Tier {tier} needs the "{name}" HQ.'), { tier: R.TIER_LABELS[tier], name }) };
    }

    const list = members(state, roleKey);
    let target = null;
    if (p.memberId != null) {
      target = list.find((m) => String(m.id) === String(p.memberId)) || null;
      if (!target) return { ok: false, error: say(L("Diese Person arbeitet nicht mehr bei dir.", "This person no longer works for you.")) };
    } else if (role.max === 1 && list.length) {
      target = list[0];
    }
    if (target && target.tier === tier) return { ok: false, error: say(L("Ist schon auf dieser Stufe.", "Already at this tier.")) };
    if (!target && list.length >= role.max) return { ok: false, error: say(L("Höchstens {n} pro Rolle.", "At most {n} per role."), { n: role.max }) };

    const who = !target && p.candidate != null ? candidatesFor(state, roleKey, tier).find((c) => c.i === Number(p.candidate)) : null;
    if (!target && p.candidate != null && (!who || (p.name != null && who.name !== p.name))) {
      return { ok: false, error: say(L("Diese Person ist nicht mehr zu haben.", "This person is no longer available.")) };
    }

    const wage = who ? who.wage : wageFor(state, roleKey, tier);
    const oldWage = target ? Number(target.wage) || 0 : 0;
    const room = wageRoom(state);
    if (wage - oldWage > 0 && wage - oldWage > room) {
      return { ok: false, error: say(L("Zu wenig Spielraum im Lohnbudget.", "Not enough room in the wage budget.")) };
    }

    const fee = !target || tierIndex(tier) > tierIndex(target.tier) ? feeFor(state, roleKey, tier) : 0;
    if (fee > (Number(team.budget) || 0)) return { ok: false, error: say(L("Zu wenig Budget für das Handgeld.", "Not enough budget for the signing fee.")) };

    let member = target;
    if (member) {
      member.tier = tier;
      member.wage = wage;
      delete member.xp;
      delete member.xpPoints;
    } else {
      const all = staffList(state);
      const id = all.reduce((max, m) => Math.max(max, Number(m && m.id) || 0), 0) + 1;
      const taken = all.map((m) => m && m.name).filter(Boolean);
      member = { id, role: roleKey, name: who ? who.name : newName(taken, Math.random), wage, tier, hiredOn: state.currentDate || null };
      if (roleKey === "scout") {
        // a deterministic specialism region per scout (the Youth Academy talent-search bonus)
        const seed = M_hash(`${team.id}:${roleKey}:${id}:${member.name}`);
        member.specialismRegion = SCOUT_REGIONS[seed % SCOUT_REGIONS.length];
      }
      if (who) store.get(state).market.by[`${roleKey}:${tier}`].splice(who.i, 1);
      all.push(member);
    }

    if (fee > 0) {
      team.budget = Math.round((Number(team.budget) || 0) - fee);
      ledger(state, "staff", -fee, `${say(role.name)} ${R.TIER_LABELS[tier]}: ${member.name}`);
    }

    PEOPLE.ensureMemberAttributes(member);
    PEOPLE.ensureMemberXp(member);
    const data = store.get(state);
    data.managed = true;
    if (roleKey === "assistant_coach" && !target) data.autoTrain = true;

    safe("remember", () =>
      ctx.career.remember({
        type: "staff.hired",
        text: target ? `${member.name} (${roleKey}) moved up to tier ${R.TIER_LABELS[tier]} at ${team.name}` : `${team.name} hired ${member.name} as ${roleKey}`,
        teams: [team.id],
        data: { role: roleKey, tier, wage, fee, promoted: !!target },
      })
    );

    return { ok: true, id: member.id, name: member.name, wage, fee };
  }

  function fire(state, p) {
    if (!isManager(state)) return { ok: false, error: say(L("Staff gibt es nur in der Manager-Karriere.", "Staff is only available in a manager career.")) };
    const list = staffList(state);
    const i = list.findIndex((m) => m && String(m.id) === String(p && p.id));
    if (i < 0) return { ok: false, error: say(L("Diese Person arbeitet nicht mehr bei dir.", "This person no longer works for you.")) };
    const m = list[i];
    if (m.role === "scout") {
      const s = scoutStatus(state).find((x) => x.id === m.id);
      if (s && s.busy === "job") return { ok: false, error: say(L("{name} beobachtet gerade einen Spieler. Ruf ihn zuerst zurück.", "{name} is watching a player. Recall them first."), { name: m.name }) };
      if (s && s.busy === "reserved") return { ok: false, error: say(L("{name} sucht gerade Talente für die Akademie.", "{name} is searching talents for the academy."), { name: m.name }) };
    }
    const team = teamOf(state);
    const pay = severance(state, m);
    if (pay > 0 && team) {
      if (pay > (Number(team.budget) || 0)) return { ok: false, error: say(L("Zu wenig Budget für die Abfindung.", "Not enough budget for the severance pay.")) };
      team.budget = Math.round((Number(team.budget) || 0) - pay);
      ledger(state, "staff", -pay, say(L("Abfindung: {name}", "Severance pay: {name}"), { name: m.name }));
    }
    list.splice(i, 1);
    store.get(state).managed = true;
    safe("remember", () =>
      ctx.career.remember({ type: "staff.fired", text: `${m.name} (${m.role}) was let go${team ? ` by ${team.name}` : ""}`, teams: team ? [team.id] : [], data: { role: m.role, tier: m.tier } })
    );
    return { ok: true };
  }

  // ------------------------------------------------------------------ Contracts
  function severance(state, m) {
    return Math.round((Number(m.wage) || 0) * PEOPLE.severanceWeeks(m));
  }

  function askOf(state, m) {
    return Math.max(Number(m.wage) || 0, roundFine(state, wageFor(state, m.role, m.tier)));
  }

  function renew(state, p) {
    if (!isManager(state)) return { ok: false, error: say(L("Staff gibt es nur in der Manager-Karriere.", "Staff is only available in a manager career.")) };
    const m = staffList(state).find((x) => x && String(x.id) === String(p && p.id));
    if (!m) return { ok: false, error: say(L("Diese Person arbeitet nicht mehr bei dir.", "This person no longer works for you.")) };
    
    const wage = askOf(state, m);
    const more = wage - (Number(m.wage) || 0);
    if (more > 0 && more > wageRoom(state)) return { ok: false, error: say(L("Zu wenig Spielraum im Lohnbudget.", "Not enough room in the wage budget.")) };
    
    m.wage = wage;
    m.contractSeasons = PEOPLE.parseContractSeasons(p.seasons, PEOPLE.DEFAULT_CONTRACT_SEASONS);
    m.contractEnd = PEOPLE.addYearsToDate(state.currentDate, m.contractSeasons);
    return { ok: true, name: m.name, wage };
  }

  // ------------------------------------------------------------------ XP and training
  function worked(state, xp, only) {
    for (const m of staffList(state)) {
      if (m && typeof m === "object" && getRole(m.role) && grows(m.role) && (!only || only(m))) {
        PEOPLE.grantStaffXp(m, xp);
      }
    }
  }

  /** XP from other plugins (academy growth weeks, loan rolls): the best member of the role earns it */
  function grantXp(state, roleKey, amount) {
    const m = best(state, roleKey);
    if (m) PEOPLE.grantStaffXp(m, amount);
  }

  function train(state, p) {
    if (!isManager(state)) return { ok: false, error: say(L("Nur in der Manager-Karriere.", "Manager careers only.")) };
    const m = staffList(state).find((x) => x && String(x.id) === String(p && p.id));
    if (!m) return { ok: false, error: say(L("Diese Person arbeitet nicht mehr bei dir.", "This person no longer works for you.")) };
    if (PEOPLE.isXpExempt(m.role)) return { ok: false, error: say(L("Diese Rolle kann nicht trainiert werden.", "This role cannot be trained.")) };
    
    PEOPLE.ensureMemberAttributes(m);
    PEOPLE.ensureMemberXp(m);
    
    if (Number(m.xpPoints) !== 1) return { ok: false, error: say(L("Kein Trainingspunkt bereit.", "No training point ready.")) };
    
    const trainable = PEOPLE.trainableAttributeKeys(m);
    if (!trainable.length) return { ok: false, error: say(L("Alle Attribute sind bereits auf dem Maximum.", "All attributes are already at maximum.")) };
    
    const attrs = m.attributes && typeof m.attributes === "object" ? m.attributes : {};
    let targetKey = p && p.attribute ? String(p.attribute) : null;
    if (!targetKey || !trainable.includes(targetKey)) {
      targetKey = trainable.reduce((best, key) => Number(attrs[key]) < Number(attrs[best]) ? key : best, trainable[0]);
    }
    
    m.attributes[targetKey] = Number(attrs[targetKey]) + 1;
    m.xpPoints = 0;
    return { ok: true, name: m.name, attribute: targetKey, value: m.attributes[targetKey] };
  }

  function processTrainingReadyMails(state) {
    if (!isManager(state) || !Array.isArray(state.inbox)) return;
    const data = store.get(state);
    if (!Array.isArray(data.trainingReadyMailed)) data.trainingReadyMailed = [];
    const mailed = data.trainingReadyMailed;
    
    for (const m of staffList(state)) {
      if (!m || !getRole(m.role)) continue;
      if (PEOPLE.isXpExempt(m.role)) continue;
      
      PEOPLE.ensureMemberAttributes(m);
      PEOPLE.ensureMemberXp(m);
      
      const bar = PEOPLE.xpBarOf(m.tier);
      if (!(Number(m.xp) >= bar)) continue;
      if (mailed.includes(m.id)) continue;
      
      const trainable = PEOPLE.trainableAttributeKeys(m);
      if (!trainable.length) continue;
      
      const attrs = m.attributes && typeof m.attributes === "object" ? m.attributes : {};
      const target = trainable.reduce((best, key) => Number(attrs[key]) < Number(attrs[best]) ? key : best, trainable[0]);
      
      const role = getRole(m.role);
      const body = [
        `${m.name} (${say(role.name)}, ${R.TIER_LABELS[m.tier]}) has completed a full training cycle.`,
        "",
        `Experience: ${bar}/${bar} - one training point is ready.`,
        `Train +1 will raise ${say(PEOPLE.attributeTitle(target))} by +1.`,
        "",
        "The bar holds at full until the point is spent; any further experience is discarded. Open the Staff tab to train.",
      ].join("\n");
      
      ctx.career.mail({ title: `Staff Training Ready - ${m.name}`, body }, state);
      mailed.push(m.id);
      if (mailed.length > 60) mailed.splice(0, mailed.length - 60);
    }
  }

  // ------------------------------------------------------------------ Daily and weekly work
  function tick(state, rand) {
    if (!isManager(state) || !state.currentDate) return;
    const random = typeof rand === "function" ? rand : Math.random;
    const data = store.get(state);
    reservations(state);
    autoTrain(state, random, data);
    reports(state, data);
    staffXp(state, data);
    if (!data.lastWeek) {
      // New career: clear any auto-hired staff so clubs start with no staff
      // (per addon spec: each club starts with no staff hired)
      if (Array.isArray(state.staff)) state.staff = [];
      data.lastWeek = state.currentDate;
      return;
    }
    for (let n = 0; n < 60 && daysBetween(data.lastWeek, state.currentDate) >= 7; n++) {
      data.lastWeek = addDays(data.lastWeek, 7);
      youthWeek(state, random);
    }
    processTrainingReadyMails(state);
    autoPayRentArrears(state);
  }

  /** XP: club fixtures played today, and player-scouting jobs of our scouts that finished */
  function staffXp(state, data) {
    const games = (state.fixtures || []).filter((f) => f && f.played && f.date === state.currentDate && (f.homeId === state.userTeamId || f.awayId === state.userTeamId)).length;
    if (games > 0) worked(state, PEOPLE.XP_FIXTURE * games);
    const jobs = (state.scouts && Array.isArray(state.scouts.jobs) ? state.scouts.jobs : []).filter((j) => j && j.scoutId != null).map((j) => String(j.scoutId));
    const known = new Set(Array.isArray(data.seenJobs) ? data.seenJobs : []);
    const done = [...known].filter((id) => !jobs.includes(id) && members(state, "scout").some((m) => String(m.id) === id));
    if (done.length) worked(state, PEOPLE.XP_SCOUT_REPORT, (m) => done.includes(String(m.id)));
    data.seenJobs = jobs;
  }

  function reports(state, data) {
    if (setting("reports", state) === false) return;
    const lang = lang();
    const month = String(state.currentDate).slice(0, 7);
    if (!data.lastMonth) data.lastMonth = month;
    else if (month > data.lastMonth) {
      const ended = String(addDays(month + "-01", -1)).slice(0, 7);
      data.lastMonth = month;
      
      const analyst = effect(state, "data_analyst");
      if (analyst && analyst.monthly) {
        ctx.career.mail({ title: say(L("Monatsbericht", "Monthly report")), body: say(L("Datenanalyst: Monatsbericht für {month}.", "Data analyst: monthly report for {month}."), { month: ended }) }, state);
      }
      
      const fd = effect(state, "financial_director");
      if (fd && fd.report) {
        ctx.career.mail({ title: say(L("Finanzbericht", "Finance report")), body: say(L("Finanzdirektor: Finanzbericht für {month}.", "Financial director: finance report for {month}."), { month: ended }) }, state);
      }
      
      if (setting("sendMonthlyExpenseReport", state) === true) {
        ctx.career.mail({ title: say(L("Ausgabenbericht {month}", "Expense report {month}"), { month: ended }), body: say(L("Finanzdirektor: Monatlicher Ausgabenbericht.", "Financial director: monthly expense report.")) }, state);
      }
    }
    
    const analyst = effect(state, "data_analyst");
    if (analyst && analyst.preview) {
      if (!Array.isArray(data.previewed)) data.previewed = [];
      const f = fn("nextSeries");
      if (f) {
        const next = f(state, addDays(state.currentDate, 1));
        if (next && !data.previewed.includes(next.id)) {
          data.previewed.push(next.id);
          if (data.previewed.length > 60) data.previewed.splice(0, data.previewed.length - 60);
          ctx.career.mail({ title: say(L("Gegner-Analyse", "Opponent report")), body: say(L("Datenanalyst: Gegner-Analyse vor der nächsten Serie.", "Data analyst: opponent report before the next series.")) }, state);
        }
      }
    }
  }

  function autoPayRentArrears(state) {
    const data = store.get(state);
    if (!data.autoPayArrears) return false;
    const fd = effect(state, "financial_director");
    if (!fd) return false;
    
    const academy = ctx.services.get("youth-academy");
    let academyDue = 0;
    if (academy && typeof academy.getRentDue === "function") {
      const due = academy.getRentDue(state);
      academyDue = Math.round(due.arrears || 0);
    }
    
    if (academyDue > 0 && academy && typeof academy.payRentArrears === "function") {
      academy.payRentArrears(state);
    }
    return true;
  }

  function youthWeek(state, random) {
    const e = effect(state, "youth_coach");
    const team = teamOf(state);
    if (!e || !team) return 0;
    let grown = 0;
    for (const id of team.playerIds || []) {
      const p = playerOf(state, id);
      if (!p || p.retired || p.isUser || (Number(p.age) || 99) > 21) continue;
      const now = p.ratingExact == null ? Number(p.rating) : Number(p.ratingExact);
      const room = Math.min(99, Number(p.potential == null ? p.rating : p.potential)) - now;
      if (!(room > 0) || random() >= e.chance) continue;
      p.ratingExact = now + Math.min(e.gain, room);
      p.rating = Math.floor(p.ratingExact + 1e-9);
      grown++;
    }
    return grown;
  }

  function autoTrain(state, random, data) {
    const e = effect(state, "assistant_coach");
    const eng = engine();
    if (!e || !eng || typeof eng.trainingReady !== "function" || typeof eng.runTraining !== "function") return false;
    if (!data.autoTrain) return false;
    if (!eng.trainingReady(state)) return false;
    
    const kickoff = setting("kickoffTrainingEnabled", state) && tierIndex(e.tier) >= 2 ? KICKOFF_STRATEGIES[setting("kickoffTrainingStrategy", state) || "delay"] : null;
    if (e.autoFill && data.autoFill) fillSlots(state, random, kickoff);
    
    const plan = typeof eng.trainingPlan === "function" ? eng.trainingPlan(state) : [];
    if (!plan.some((s) => s && s.pid != null)) return false;
    
    const r = eng.runTraining(state, random);
    if (!r || !r.ok) log.debug("auto training skipped:", r && r.error);
    return !!(r && r.ok);
  }

  function fillSlots(state, random, kickoff) {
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
    
    if (kickoff) {
      pool.sort((a, b) => (Number(b.potential == null ? b.rating : b.potential) - Number(b.ratingExact == null ? b.rating : b.ratingExact)) - (Number(a.potential == null ? a.rating : a.ratingExact) - Number(a.ratingExact == null ? a.rating : a.ratingExact)));
    }
    
    slots.forEach((s, i) => {
      if (s && s.pid == null && pool.length) set(state, i, pool.shift().id, random);
    });
  }

  // ------------------------------------------------------------------ Playstyle coach
  function styleSeries(state, ids, won) {
    const e = effect(state, "playstyle_coach");
    if (!e || !Array.isArray(ids) || !ids.length || !stylesOn(state)) return [];
    const focus = String(store.get(state).styleFocus || "bruiser");
    const rand = ctx.career.rand(`staff:style:${state.currentDate}:${ids.join(",")}:${won ? 1 : 0}`);
    const chance = won ? e.winChance : e.lossChance;
    const grown = [];
    
    for (const id of ids) {
      const p = playerOf(state, id);
      if (!p || p.retired || p.isUser || p.teamId !== state.userTeamId) continue;
      const st = stylesOf(p);
      if (!st || (st.main !== focus && !st.extra.includes(focus))) continue;
      const now = p.ratingExact == null ? Number(p.rating) : Number(p.ratingExact);
      const ceiling = Math.min(99, Number(p.potential == null ? p.rating : p.potential));
      if (rand() >= chance) continue;
      if (!(ceiling - now > 0)) continue;
      p.ratingExact = Math.min(ceiling, now + e.ratingGain);
      p.rating = Math.floor(p.ratingExact + 1e-9);
      grown.push({ name: p.name, gain: p.ratingExact - now });
    }
    
    if (grown.length && setting("reports", state) !== false) {
      const name = styleNames()[focus] || focus;
      const list = grown.map((g) => `${g.name} +${g.gain.toFixed(2)}`).join(", ");
      ctx.career.mail({ title: say(L("Spielstil-Coach: {name}", "Playstyle coach: {name}"), { name }), body: say(L("Nach der Serie haben sich verbessert: {list}.", "Improved after the series: {list}."), { list }) }, state);
    }
    return grown;
  }

  // ------------------------------------------------------------------ Hooks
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

  // Daily work
  const daily = hook("after", "league:processDailyEvents", (_r, args) => tick(args[0], args[1]));
  ctx.events.on("game:day-advanced", ({ state }) => {
    if (!daily) tick(state);
  });

  // Scout hooks
  hook("around", "engine:startScouting", (next, state, playerId, ...rest) => {
    if (!isManager(state)) return next(state, playerId, ...rest);
    const scouts = members(state, "scout");
    if (!scouts.length) return { ok: false, error: say(L("Stelle zuerst einen Scout ein.", "Hire a scout first.")) };
    const free = freeScouts(state);
    if (!free.length) return { ok: false, error: say(L("Alle Scouts sind beschäftigt.", "All scouts are busy.")) };
    
    const before = new Set((state.scouts && state.scouts.jobs) || []);
    const result = next(state, playerId, ...rest);
    if (!result || !result.ok || !state.scouts || !Array.isArray(state.scouts.jobs)) return result;
    
    const job = state.scouts.jobs.find((j) => j && !before.has(j) && j.playerId === playerId);
    if (!job) return result;
    
    if (job.scoutId == null || !free.some((s) => s.id === job.scoutId)) job.scoutId = free[0].id;
    const m = scouts.find((s) => s.id === job.scoutId);
    const e = m ? effectBy(state, m) : getTierData("scout", "bad");
    
    if (e && e.speed > 0 && job.startDate && job.endDate) {
      const total = Math.max(1, daysBetween(job.startDate, job.endDate));
      let end = addDays(job.startDate, Math.max(2, Math.ceil(total * (1 - e.speed))));
      if (end <= state.currentDate) end = addDays(state.currentDate, 1);
      job.endDate = end;
      result.days = Math.max(1, daysBetween(state.currentDate, end));
    }
    return result;
  });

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
    return list.map((s) => (s && !s.out && reserved[String(s.id)] ? { ...s, out: true, watching: say(L("Talentsuche", "Talent search")) } : s));
  });

  // ------------------------------------------------------------------ View for UI
  function view() {
    const state = ctx.game.state();
    if (!isManager(state)) return { manager: false };
    const d = store.get(state);
    // New career: clear any auto-hired staff so clubs start with no staff
    // (per addon spec: each club starts with no staff hired)
    if (!d.lastWeek && Array.isArray(state.staff)) {
      state.staff = [];
    }
    const team = teamOf(state);
    const s = staff();
    const scouts = s ? s.scouts(state) : [];
    const searching = new Map();
    
    const academy = ctx.services.get("youth-academy");
    if (academy && academy.view) {
      const av = academy.view();
      if (av && av.searches) {
        for (const x of av.searches) searching.set(String(x.scoutId), x);
      }
    }
    
    const roles = getRoleKeys().map((key) => {
      const role = getRole(key);
      const hired = members(state, key).map((m) => ({
        id: m.id,
        name: m.name,
        tier: m.tier,
        wage: Number(m.wage) || 0,
        effect: effectBy(state, m),
        attributes: m.attributes || {},
        busy: scoutStatus(state).find((x) => x.id === m.id)?.busy || null,
        watching: scoutStatus(state).find((x) => x.id === m.id)?.watching || null,
        until: scoutStatus(state).find((x) => x.id === m.id)?.until || null,
        xp: Number(m.xp) || 0,
        xpPoints: Number(m.xpPoints) || 0,
        contractSeasons: m.contractSeasons == null ? null : Number(m.contractSeasons),
        severance: severance(state, m),
      }));
      
      const tiers = ["bad", "mid", "best"].map((t) => {
        const eff = getTierData(key, t);
        const need = requiredHq(state, key, t);
        const locked = need > hqTier(state);
        const hqName = locked ? hqNames()[need - 1] || `HQ ${need}` : null;
        return {
          tier: t,
          wage: wageFor(state, key, t),
          fee: feeFor(state, key, t),
          effect: eff,
          locked,
          needName: hqName,
          needHq: locked,
          candidates: candidatesFor(state, key, t),
        };
      });
      
      return {
        key,
        name: role.name,
        max: role.max,
        summary: role.summary,
        hired,
        tiers,
      };
    });
    
    const others = staffList(state).filter((m) => !getRole(m.role)).map((m) => ({ id: m.id, name: m.name, role: m.role, wage: Number(m.wage) || 0 }));
    const staffWages = roles.reduce((n, r) => n + r.hired.reduce((s2, m) => s2 + m.wage, 0), 0);
    const wageRoomVal = wageRoom(state);
    const hq = { tier: hqTier(state), name: hqTier(state) > 0 ? hqNames()[hqTier(state) - 1] || `HQ ${hqTier(state)}` : null };
    const styles = Object.entries(styleNames()).map(([key, name]) => ({ key, name }));
    const styleFocus = d.styleFocus || "bruiser";
    const styleCount = stylesOn(state) && team ? team.playerIds.filter((id) => {
      const p = playerOf(state, id);
      if (!p) return false;
      const st = stylesOf(p);
      return st && (st.main === styleFocus || st.extra.includes(styleFocus));
    }).length : 0;
    const cooldown = fn("trainingDaysLeft") ? fn("trainingDaysLeft")(state) : 0;
    
    return {
      manager: true,
      seasons: { min: PEOPLE.MIN_CONTRACT_SEASONS, max: PEOPLE.MAX_CONTRACT_SEASONS },
      roles,
      others,
      staffWages,
      wageRoom: wageRoomVal,
      hq,
      autoTrain: d.autoTrain,
      autoRenew: d.autoRenew !== false,
      autoFill: d.autoFill,
      styleFocus,
      styles,
      styleCount,
      cooldown,
      scouts: scouts.map((sc) => ({ ...sc, search: searching.get(String(sc.id)) || null })),
    };
  }

  const guard = (fnc) => (p) => {
    const state = ctx.game.state();
    if (!state) return { ok: false, error: "No career loaded." };
    if (!isManager(state)) return { ok: false, error: say(L("Nur in der Manager-Karriere.", "Manager careers only.")) };
    try {
      return fnc(state, p || {});
    } catch (e) {
      log.error("action failed:", e);
      return { ok: false, error: String((e && e.message) || e) };
    }
  };

  const staff = () => ({
    scouts,
    reserveScout,
    releaseScout,
    engineerDiscount,
    youthCoach,
    loanManager,
    grantXp,
  });

  ctx.services.provide("staff", staff());

  // ------------------------------------------------------------------ Actions
  ctx.actions.register("view", () => view());
  ctx.actions.register("hire", guard(hire), { saves: true });
  ctx.actions.register("fire", guard(fire), { saves: true });
  ctx.actions.register("renew", guard(renew), { saves: true });
  ctx.actions.register("autoRenew", guard((state, p) => {
    const data = store.get(state);
    data.autoRenew = p.autoRenew !== false;
    return { ok: true, autoRenew: data.autoRenew };
  }), { saves: true });
  ctx.actions.register("autoTrain", guard((state, p) => {
    const data = store.get(state);
    if (p.autoTrain != null) data.autoTrain = !!p.autoTrain;
    if (p.autoFill != null) data.autoFill = !!p.autoFill;
    return { ok: true, autoTrain: data.autoTrain, autoFill: data.autoFill };
  }), { saves: true });
  ctx.actions.register("styleFocus", guard((state, p) => {
    const data = store.get(state);
    if (p.style) data.styleFocus = p.style;
    return { ok: true, styleFocus: data.styleFocus };
  }), { saves: true });
  ctx.actions.register("train", guard(train), { saves: true });

  return { hire, fire, renew, tick, view, styleSeries, processTrainingReadyMails, train, autoPayRentArrears, youthWeek, autoTrain, fillSlots, scouts, reserveScout, releaseScout, engineerDiscount, youthCoach, loanManager, grantXp, effect, effectBy, grows, wageFor, feeFor, requiredHq, freeScouts, scoutStatus, candidatesFor, best, members, staffList };
};
