// @ts-check
"use strict";

/**
 * The transfer market of the other clubs, a day at a time. Pure on the career state; the game's own functions come in
 * as `g` (main.js), so test/transfer-market.test.js can run it without the game.
 *
 * The base game keeps its own market (a move somewhere in the world on every fifth day). This adds what it lacks:
 *   - at the start of a window every club decides how many starters it wants to change: a club that did better than its
 *     line-up said stays together, a disappointing one changes, everybody else somewhere in between
 *   - on every day of the window a few of those changes happen: a free agent, a buy, a swap, inside the club's money
 *   - wouldGo: a move to another region needs a reason (a stronger club, more wage, a place in the line-up), and a
 *     smaller region only gets who finds no place at home
 *
 * Never touched: the user's club, the user, a co-op friend's player (and the clubs of the friends in a career together), somebody the user is talking to, and whoever has
 * just signed.
 *
 * data (in the save): { win, wants: { teamId: n }, orgs: { teamId: { t, s } }, ... } (books.js and orgs.js have the rest)
 */

/** how strong the regions are, as the game sees them (its REGION_TIER) */
const TIER = { eu: 3, na: 3, mena: 3, sam: 2, oce: 1, apac: 1, ssa: 1 };
/** how many starters a club changes: chances for 0, 1, 2, 3 (real rosters: docs/transfer-market.md) */
const SUMMER = { good: [0.75, 0.22, 0.03, 0], usual: [0.5, 0.4, 0.1, 0], bad: [0.25, 0.45, 0.25, 0.05] };
const MIDSEASON = { good: [0.97, 0.03, 0, 0], usual: [0.86, 0.14, 0, 0], bad: [0.65, 0.32, 0.03, 0] };
/** the first window of a career that had none of this: gently */
const FIRST = 0.4;
/** moves a day at most (each looks at a region's players: a day must not get slower) */
const PER_DAY = 9;
const SQUAD_MAX = 5;
/** looking abroad: how often a club that can afford it does */
const ABROAD = 0.4;

const num = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(b, v));
/** how good a region is to go to. pull: a region that just gained a Major place is easier to qualify in, one that lost one is not (event-formats) */
const tier = (/** @type {any} */ region, /** @type {any} */ w) => (/** @type {any} */ (TIER)[region] || 1) + clamp(num(w && w.pull && w.pull[region]), -1, 1);
const median = (/** @type {number[]} */ list) => {
  const l = list.slice().sort((a, b) => a - b);
  return l.length ? l[l.length >> 1] : 0;
};
/** a club of the league that is open: no national team, no 1v1/2v2 side, no Road to Pro stand-in, not closed */
const isClub = (/** @type {any} */ t) => !!t && !t.national && !t.duelSide && !t.rlcFreeAgent && !t.rlcClosed && !!t.region;

/** a number from 0 to 1 that stays the same for the same words */
function luck(/** @type {string} */ text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/**
 * The world as the market looks at it, made once a day: players by id, clubs with their line-up and strength. A
 * transfer only refreshes the two clubs (touch).
 */
class World {
  constructor(/** @type {any} */ state) {
    this.state = state;
    this.date = state.currentDate;
    /** @type {Map<number, any>} */ this.players = new Map();
    for (const p of state.players || []) if (p && !p.retired) this.players.set(p.id, p);
    /** @type {any[]} */ this.clubs = (state.teams || []).filter(isClub);
    /** @type {Map<number, any>} */ this.byId = new Map(this.clubs.map((t) => [t.id, t]));
    /** @type {Map<number, any>} */ this.infos = new Map();
    /** @type {any} */ this.mids = null;
    /** @type {Map<string, any[]>|null} */ this.lists = null;
  }
  /** who can be had in a region: its clubs' players and the free agents who live there (or nowhere known) */
  around(/** @type {string} */ region, /** @type {(p: any) => string|null} */ home) {
    if (!this.lists) {
      this.lists = new Map();
      for (const p of this.players.values()) {
        const club = p.teamId >= 0 ? this.byId.get(p.teamId) : null;
        const at = club ? club.region : p.teamId === -1 ? home(p) || "" : null;
        if (at == null) continue;
        const l = this.lists.get(at);
        if (l) l.push(p);
        else this.lists.set(at, [p]);
      }
    }
    return (this.lists.get(region) || []).concat(this.lists.get("") || []);
  }
  /** (somebody the game made today is on the list, not yet in the map) */
  player(/** @type {number} */ id) {
    let p = this.players.get(id);
    const all = this.state.players || [];
    for (let i = all.length - 1; !p && i >= 0; i--) if (all[i] && all[i].id === id) this.players.set(id, (p = all[i]));
    return p;
  }
  /** { line: [player], squad: [player], strength, weakest } */
  info(/** @type {any} */ t) {
    let i = this.infos.get(t.id);
    if (!i) {
      const squad = (t.playerIds || []).map((/** @type {number} */ id) => this.player(id)).filter((/** @type {any} */ p) => p && !p.retired).sort((/** @type {any} */ a, /** @type {any} */ b) => num(b.rating) - num(a.rating));
      const line = squad.slice(0, 3);
      i = { squad, line, strength: line.length ? line.reduce((/** @type {number} */ n, /** @type {any} */ p) => n + num(p.rating), 0) / line.length : 0, weakest: line.length >= 3 ? num(line[line.length - 1].rating) : 0 };
      this.infos.set(t.id, i);
    }
    return i;
  }
  touch(/** @type {any[]} */ ...teams) {
    for (const t of teams) if (t) this.infos.delete(t.id);
  }
  /** the middle starter of a region */
  mid(/** @type {string} */ region) {
    if (!this.mids) {
      /** @type {Record<string, number[]>} */ const by = {};
      for (const t of this.clubs) (by[t.region] = by[t.region] || []).push(...this.info(t).line.map((/** @type {any} */ p) => num(p.rating)));
      this.mids = Object.fromEntries(Object.entries(by).map(([k, l]) => [k, median(l)]));
    }
    return this.mids[region] || 0;
  }
}

/** whom the market leaves alone */
function hands(/** @type {any} */ state, /** @type {Iterable<number>} */ people) {
  const off = new Set(people || []); // the friends of a career together
  const busy = new Set(["pending", "countered", "fee_accepted", "awaiting_player"]);
  for (const o of state.offersOut || []) if (o && busy.has(o.status)) off.add(o.playerId);
  for (const o of [...(state.pendingDeals || []), ...((state.scouts && state.scouts.jobs) || [])]) if (o && o.playerId != null) off.add(o.playerId);
  for (const o of state.pendingReplies || []) if (o && o.data && o.data.playerId != null) off.add(o.data.playerId);
  return (/** @type {any} */ p) => !p || p.retired || p.isUser || p.rlcCoop != null || p.legend || off.has(p.id);
}

/**
 * Would this player join that club? "home" inside his region or back to it, else the reason for going abroad
 * ("stronger", "wage", "place"), or null: he stays.
 */
function wouldGo(/** @type {World} */ w, /** @type {any} */ g, /** @type {any} */ p, /** @type {any} */ club) {
  const from = p.teamId >= 0 ? w.byId.get(p.teamId) : null;
  const home = g.home(w.state, p);
  const base = (from && from.region) || home;
  if (!base || club.region === base || club.region === home) return "home";
  const to = w.info(club);
  const has = from ? w.info(from) : null;
  const starts = num(p.rating) > to.weakest;
  const sits = !has || !has.line.includes(p);
  const step = tier(club.region, w) - tier(base, w);
  if (step < 0) {
    // a smaller region: only who does not start at home and is well below the middle of it
    if (num(p.rating) >= w.mid(base) - 4 || !sits) return null;
    return starts && luck(`abroad:${p.id}:${w.state.season}:${club.region}`) < 0.2 ? "place" : null;
  }
  if (!starts && num(p.age) > 20) return null;
  const now = has ? has.strength : num(p.rating) - 2;
  if (to.strength >= now + 3) return "stronger";
  if (num(p.wage) > 0 && g.wage(w.state, p) >= num(p.wage) * 1.3 && to.strength >= now - 3) return "wage";
  return sits && starts ? "place" : null;
}

/** a club's place among the clubs of its region by a number: 1 the best, 0 the last */
function places(/** @type {any[]} */ clubs, /** @type {(t: any) => number} */ of) {
  const l = clubs.map((t) => ({ id: t.id, v: of(t) })).sort((a, b) => b.v - a.v || a.id - b.id);
  return new Map(l.map((x, i) => [x.id, l.length > 1 ? 1 - i / (l.length - 1) : 1]));
}

/** the clubs' season so far against what their line-ups said: "good", "usual", "bad" for every club */
function moods(/** @type {World} */ w) {
  const s = w.state;
  const points = s.ranking && Object.keys(s.ranking).length ? s.ranking : s.lastRanking || {};
  const out = new Map();
  for (const region of new Set(w.clubs.map((t) => t.region))) {
    const clubs = w.clubs.filter((t) => t.region === region);
    const said = places(clubs, (t) => w.info(t).strength);
    const did = places(clubs, (t) => num(points[t.id]) * 1000 + w.info(t).strength); // no points at all: as expected
    for (const t of clubs) {
      const d = num(did.get(t.id)), e = num(said.get(t.id));
      out.set(t.id, d >= 0.88 || d - e > 0.12 ? "good" : d - e < -0.1 || d < 0.2 ? "bad" : "usual");
    }
  }
  return out;
}

/** how high a club aims, 0 to 1: a new organisation's own aim, else its size in its region */
function aims(/** @type {World} */ w, /** @type {any} */ g, /** @type {any} */ data) {
  const out = new Map();
  for (const region of new Set(w.clubs.map((t) => t.region)))
    for (const [id, v] of places(w.clubs.filter((t) => t.region === region), (t) => g.size(w.state, t, w.info(t).strength))) {
      const org = data.orgs && data.orgs[id];
      out.set(id, org ? [0, 0.15, 0.55, 1][org.t] || 0 : v * 0.9);
    }
  return out;
}

const pick = (/** @type {number[]} */ odds, /** @type {number} */ r) => {
  for (let i = 0; i < odds.length; i++) if ((r -= odds[i]) < 0) return i;
  return 0;
};

/** the first day of a window: who wants to change how much */
function plan(/** @type {World} */ w, /** @type {any} */ g, /** @type {any} */ data, /** @type {string} */ kind, /** @type {() => number} */ rand) {
  const s = w.state;
  const summer = kind !== "mid-season";
  // off-season and pre-season are one summer: what is left goes on, nobody decides twice
  if (kind === "pre-season" && data.summer === s.season - 1) return;
  const how = moods(w);
  const table = /** @type {any} */ (summer ? SUMMER : MIDSEASON);
  const first = data.summer == null && !data.seen;
  data.seen = true;
  data.wants = {};
  for (const t of w.clubs) {
    if (t.id === s.userTeamId || !g.manages(s, t)) continue;
    const org = data.orgs && data.orgs[t.id];
    const fresh = org && s.season - org.s < 1; // an organisation that has just come in: its team is new already
    let n = pick(table[fresh ? "good" : how.get(t.id) || "usual"], rand());
    if (fresh && org.t === 3) n = Math.max(1, n);
    if (first && n && rand() > FIRST) n = 0;
    if (n) data.wants[t.id] = n;
  }
  if (kind === "off-season") data.summer = s.season;
}

/** may this club spend that on this player: the fee from its balance, the wage over its wage budget for a season */
function affords(/** @type {World} */ w, /** @type {any} */ g, /** @type {any} */ club, /** @type {number} */ fee, /** @type {number} */ more) {
  const wages = w.info(club).squad.reduce((/** @type {number} */ n, /** @type {any} */ p) => n + (p.isUser ? 0 : num(p.wage)), 0);
  const over = Math.max(0, wages + more - num(club.wageBudget)) * 52;
  return fee + over <= num(club.budget) * 0.75;
}

/** one club changes one of its starters; true when something happened */
function change(/** @type {World} */ w, /** @type {any} */ g, /** @type {any} */ data, /** @type {any} */ club, /** @type {any} */ x) {
  const s = w.state;
  const me = w.info(club);
  if (me.line.length < 3) return false;
  const aim = num(x.aim.get(club.id));
  const mine = me.line.filter((/** @type {any} */ p) => !x.off(p) && !g.settling(s, p));
  if (!mine.length) return false;
  // mostly the weakest of the three goes; now and then somebody else has had enough
  const out = mine[x.rand() < 0.65 ? mine.length - 1 : Math.floor(x.rand() * mine.length)];
  const abroad = tier(club.region) === 3 && aim > 0.5 && x.rand() < ABROAD;
  const lo = Math.max(num(out.rating) - (x.how.get(club.id) === "bad" ? 1 : 0) - (aim < 0.35 ? 2 : 0), aim > 0.85 ? w.mid(club.region) : 0);
  const hi = Math.max(num(out.rating) + 3, me.strength + 2 + 6 * aim);
  /** @type {any[]} */ const list = [];
  const home = (/** @type {any} */ p) => g.home(s, p);
  // abroad: mostly to the smaller regions, for a talent who may start at once or has it in him (a prospect)
  const small = abroad && x.rand() < 0.75;
  const where = abroad ? Object.keys(TIER).filter((k) => k !== club.region && (!small || tier(k) < 3)) : [club.region];
  const prospect = (/** @type {any} */ p) => abroad && num(p.age) <= 20 && num(p.rating) < num(out.rating) - 3;
  for (const p of where.flatMap((k) => w.around(k, home))) {
    const r = num(p.rating);
    if (r < (abroad ? lo - (num(p.potential) >= num(out.rating) + 1 ? 9 : 3) : lo) || r > hi || p.teamId === club.id || p.teamId < -1 || x.off(p)) continue;
    const seller = p.teamId >= 0 ? w.byId.get(p.teamId) : null;
    if (p.teamId >= 0 && (!seller || seller.id === s.userTeamId || !x.manages(seller))) continue;
    if (abroad && num(p.age) > (r < num(out.rating) - 3 ? 20 : 21)) continue;
    let price = 0;
    if (seller) {
      const has = w.info(seller);
      const starts = has.line.includes(p);
      const wants = num(data.wants[seller.id]);
      // a club lets a starter go when it wants to change anyway, he wants out, or the buyer is a step up; a much stronger
      // club from abroad gets a talent of any club, for more money
      const far = abroad && me.strength >= has.strength + 4;
      if (starts && !p.wantsOut && !wants && !far && (x.how.get(seller.id) === "good" || me.strength < has.strength + 2)) continue;
      if (has.squad.length <= 3) continue; // three have to be left, today too
      price = !starts || wants || p.wantsOut ? 0.9 : far ? 1.5 : 1.25;
      if (num(p.contractSeasons) <= 1) price *= 0.7;
    }
    list.push({ p, seller, price, v: r + Math.max(0, 21 - num(p.age)) * 0.6 - (seller ? 1.5 - 2 * aim : 0) + x.rand() * 5 });
  }
  list.sort((a, b) => b.v - a.v);
  let tries = 0;
  for (const c of list) {
    if (++tries > 12) break; // (the careful questions only for the first dozen)
    if (g.settling(s, c.p)) continue;
    const fee = c.seller ? g.round(s, g.value(s, c.p) * c.price * (0.9 + x.rand() * 0.25)) : 0;
    const wage = g.wage(s, c.p);
    if (!affords(w, g, club, fee, wage - num(out.wage))) continue;
    if (g.block(s, club, c.p) || !wouldGo(w, g, c.p, club)) continue;
    const seller = c.seller;
    const hole = seller && w.info(seller).line.includes(c.p);
    x.move(c.p, seller, club, fee, 1 + Math.floor(x.rand() * 3), wage);
    if (prospect(c.p)) {
      // he comes as the fourth man: whoever sat there before him makes room
      const rest = w.info(club).squad.slice(3).filter((/** @type {any} */ p) => p !== c.p && !x.off(p));
      if (rest.length && w.info(club).squad.length > 4) x.move(rest[rest.length - 1], club, null, 0, 0, null);
      if (hole) data.wants[seller.id] = Math.max(1, num(data.wants[seller.id])); // and his old club has a fee to spend
      return true;
    }
    // the other way round for the one who goes: to the seller, who has a place now, else he sits, else he is free
    if (hole && num(out.rating) >= num(c.p.rating) - 5 && !g.block(s, seller, out) && wouldGo(w, g, out, seller)) {
      const back = Math.min(g.round(s, g.value(s, out) * 0.8), Math.max(0, num(seller.budget) * 0.75));
      if (affords(w, g, seller, back, num(out.wage))) {
        x.move(out, club, seller, back, 1 + Math.floor(x.rand() * 2), g.wage(s, out));
        if (data.wants[seller.id]) data.wants[seller.id]--;
        return true;
      }
    }
    // the seller looks for somebody itself, or its fourth man steps up
    if (hole && x.rand() < 0.5) data.wants[seller.id] = Math.max(1, num(data.wants[seller.id]));
    const size = w.info(club).squad.length;
    if (size > SQUAD_MAX || (size > 4 && x.rand() < 0.6)) x.move(out, club, null, 0, 0, null);
    return true;
  }
  return false;
}

/** what stays the same for a whole window, by the career's data (not saved) @type {WeakMap<any, { win: string, how: any, aim: any }>} */
const known = new WeakMap();
function knownOf(/** @type {World} */ w, /** @type {any} */ g, /** @type {any} */ data, /** @type {string} */ win) {
  let k = known.get(data);
  if (!k || k.win !== win) known.set(data, (k = { win, how: moods(w), aim: aims(w, g, data) }));
  return k;
}
/** nothing left to do in this window: the day needs no look at the world */
const quiet = (/** @type {any} */ data, /** @type {any} */ key) => !key || (data.win === key && !Object.keys(data.wants || {}).length);

/**
 * One day of an open window. g: { window(state) -> { kind, closesOn }, key(state), size, home, value, wage, round, block, settling, manages,
 * transfer(state, p, from, to, fee, seasons, wage) }. Returns the moves [{ p, from, to, fee, wage }].
 */
function day(/** @type {World} */ w, /** @type {any} */ data, /** @type {any} */ g, /** @type {() => number} */ rand) {
  const s = w.state;
  const key = g.key(s);
  if (!key) return [];
  const win = g.window(s);
  if (data.win !== key) {
    data.win = key;
    plan(w, g, data, win.kind, rand);
  }
  const ids = Object.keys(data.wants || {}).filter((id) => num(data.wants[id]) > 0);
  if (!ids.length) return [];
  /** @type {any[]} */ const done = [];
  // spread over the window: the summer has about six weeks, of which the off-season does not know its end
  const left = win.closesOn ? Math.max(1, Math.round((Date.parse(win.closesOn) - Date.parse(s.currentDate)) / 864e5)) : 24;
  const open = ids.reduce((n, id) => n + num(data.wants[id]), 0);
  const quota = Math.min(PER_DAY, open / left);
  let n = Math.floor(quota) + (rand() < quota % 1 ? 1 : 0);
  if (!n) return [];
  const manages = new Map();
  const x = {
    rand,
    off: hands(s, g.people(s)),
    ...knownOf(w, g, data, key),
    manages: (/** @type {any} */ t) => {
      if (!manages.has(t.id)) manages.set(t.id, !!g.manages(s, t));
      return manages.get(t.id);
    },
    move: (/** @type {any} */ p, /** @type {any} */ from, /** @type {any} */ to, /** @type {number} */ fee, /** @type {number} */ seasons, /** @type {any} */ wage) => {
      g.transfer(s, p, from, to, fee, seasons, wage);
      w.touch(from, to);
      done.push({ p, from, to, fee, wage });
    },
  };
  while (n-- > 0 && ids.length) {
    const id = ids.splice(Math.floor(rand() * ids.length), 1)[0];
    const club = w.byId.get(Number(id));
    if (!club || club.id === s.userTeamId || !x.manages(club)) {
      delete data.wants[id];
      continue;
    }
    change(w, g, data, club, x);
    data.wants[id] = num(data.wants[id]) - 1; // tried is tried: nobody asks every day until the window closes
    if (data.wants[id] <= 0) delete data.wants[id];
  }
  return done;
}

/**
 * The game finds a player by walking the list of all of them from the front, thousands of times a day, and free agents
 * stand at its end: every one a club signs made each day slower (a fifth, after two lively seasons). So the list is put
 * in order now and then: the user's club, the starters, the other club players, free agents, who has retired. In place;
 * everybody looks players up by id, nobody by position.
 */
function order(/** @type {World} */ w) {
  const s = w.state;
  const rank = new Map();
  for (const t of w.clubs) for (const p of w.info(t).line) rank.set(p, t.id === s.userTeamId ? 0 : 1);
  const of = (/** @type {any} */ p) => (!p || p.retired ? 4 : p.isUser || p.teamId === s.userTeamId ? 0 : rank.has(p) ? 1 : p.teamId >= 0 ? 2 : 3);
  const list = s.players.map((/** @type {any} */ p) => ({ p, r: of(p) })).sort((/** @type {any} */ a, /** @type {any} */ b) => a.r - b.r);
  for (let i = 0; i < list.length; i++) s.players[i] = list[i].p;
}

/** the free agent a club of its level would take (the base game gives the very best one to whoever asks first) */
function freeAgentFor(/** @type {World} */ w, /** @type {any} */ g, /** @type {any} */ club, /** @type {number|null} */ top) {
  const s = w.state;
  const me = w.info(club);
  const cap = Math.min(top == null ? 99 : top, me.strength ? Math.round(me.strength + 8) : 99);
  const off = hands(s, g.people(s));
  /** @type {any[]} */ const list = [];
  for (const p of w.players.values()) if (p.teamId === -1 && !p.retired && !off(p) && num(p.rating) <= cap) list.push({ p, v: g.score(p) });
  list.sort((a, b) => b.v - a.v);
  for (const c of list.slice(0, 40)) if (!g.block(s, club, c.p) && wouldGo(w, g, c.p, club)) return c.p;
  return null;
}

module.exports = { World, isClub, wouldGo, moods, aims, plan, day, quiet, order, freeAgentFor, hands, affords, luck, median, clamp, num, TIER, SUMMER, MIDSEASON };
