"use strict";

/**
 * Ranked games of others that the user watches (plugin stream-watch): who a streamer is on the ladder, whom the queue
 * finds for them, and what a finished game does to everybody in it. The same search (world.js makeMatch), the same rules
 * for a party (partyMmr, sideMmr, PARTY.ranks3) and the same Elo as for the user, on the same ladder. The user's own
 * numbers are never touched, and neither they nor a co-op friend are ever in such a match.
 *
 * Creators are no part of the ranked world: their MMR is their rank of the roster (world.js creatorMmr). What they win
 * and lose on stream is kept beside it (d.creatorRun), per ranked season.
 */
module.exports = function makeWatch(o) {
  const { R, W, data, world, commit, entryInfo, regionOf, creatorOf, proInfoFn, playerOf, isPro, isCoop, champOf, logSession } = o;

  const seasonNo = (/** @type {any} */ d) => (d.season && d.season.n ? d.season.n : 1);
  /** a creator's games of this ranked season: { s, m: { [mode]: { d, w, l, peak } } } */
  function runOf(/** @type {any} */ d, /** @type {any} */ id, /** @type {boolean} */ make) {
    const all = d.creatorRun && typeof d.creatorRun === "object" ? d.creatorRun : null;
    const r = all && all[id];
    if (r && r.s === seasonNo(d)) return r;
    if (!make) return null;
    if (!all) d.creatorRun = {};
    return (d.creatorRun[id] = { s: seasonNo(d), m: {} });
  }
  /** how far a creator is from where the season began for them */
  const drift = (/** @type {any} */ d, /** @type {any} */ id, /** @type {number} */ mode) => {
    const r = runOf(d, id, false);
    return (r && r.m[mode] && Number(r.m[mode].d)) || 0;
  };
  const creatorNow = (/** @type {any} */ d, /** @type {any} */ c, /** @type {number} */ mode) => Math.max(0, W.creatorMmr(c, mode, seasonNo(d), R.mmrOfTier) + drift(d, c.id, mode));
  /** the creators who have played this season, for the leaderboards */
  function entries(/** @type {any} */ d, /** @type {number} */ mode) {
    const out = [];
    for (const id of Object.keys(d.creatorRun || {})) {
      const r = runOf(d, id, false);
      const m = r && r.m[mode];
      const c = m && creatorOf(id);
      if (!c) continue;
      const mmr = creatorNow(d, c, mode);
      out.push({ key: "c:" + id, kind: "c", id, mmr, peak: Math.max(mmr, Number(m.peak) || 0), trend: Number(m.d) || 0, u: 0.1, games: m.w + m.l, region: c.region });
    }
    return out;
  }

  /** somebody on the ladder in a mode: { key, kind, id, mmr }, or null */
  function entry(/** @type {any} */ state, /** @type {any} */ d, /** @type {any} */ w, /** @type {string} */ key, /** @type {number} */ mode) {
    if (key.startsWith("c:")) {
      const c = creatorOf(key.slice(2));
      return c ? { key, kind: "c", id: c.id, mmr: creatorNow(d, c, mode) } : null;
    }
    const id = Number(key.slice(1));
    if (key[0] === "p") {
      const p = playerOf(state, id);
      if (!isPro(state, p) || isCoop(p) || !W.isIn(w, key)) return null;
    }
    const s = W.statsOf(w, key, mode);
    return s ? { key, kind: key[0], id, mmr: s.mmr } : null;
  }
  const rank = (/** @type {number} */ mmr, /** @type {number} */ mode) => {
    const r = R.rankOf(mmr, mode);
    return { mmr: Math.round(mmr), tier: r.i, div: r.div };
  };
  /** what a player strip needs of somebody */
  function person(/** @type {any} */ state, /** @type {any} */ w, /** @type {any} */ e, /** @type {number} */ mode) {
    const x = entryInfo(state, w, e) || {};
    const id = e.kind === "p" ? e.id : null;
    return { key: e.key, kind: e.kind, id, name: String(x.name || "?"), tag: e.kind === "p" ? x.org || null : null, ...rank(e.mmr, mode) };
  }
  /** how strong somebody really plays today, on the scale of the MMR */
  function skills(/** @type {any} */ state, /** @type {any} */ w, /** @type {number} */ mode, /** @type {any[]} */ list) {
    const want = new Set(list.map((e) => e.key));
    const by = new Map();
    for (const a of W.activeFor(w, mode, state.currentDate, proInfoFn(state))) if (want.has(a.kind + a.id)) by.set(a.kind + a.id, a.skill);
    // (between both: nobody is far from where his games have put him)
    return (/** @type {any} */ e) => (by.has(e.key) ? (by.get(e.key) + e.mmr) / 2 : e.mmr);
  }
  /** how good a lobby is, 0 to 1: its rank, and above Supersonic Legend its MMR */
  function levelOf(/** @type {number} */ mmr, /** @type {number} */ mode) {
    const r = R.rankOf(mmr, mode);
    const like = R.likeToday(r.i);
    return Math.max(0.04, Math.min(1, like >= R.SSL ? 0.86 + Math.max(0, mmr - r.lo) / 4500 : (like + (r.div || 1) / 5) / 25));
  }

  return {
    drift,
    entries,
    creatorNow,
    /** everything about a streamer on the ladder: { key, name, tag, region, modes: { 1|2|3: { mmr, tier, div } } }, or null */
    of(/** @type {any} */ state, /** @type {string} */ key) {
      const d = data(state);
      const w = world(state, d);
      const modes = /** @type {Record<number, any>} */ ({});
      let one = null;
      for (const mode of R.MODES) {
        const e = entry(state, d, w, key, mode);
        if (e) (one = e), (modes[mode] = rank(e.mmr, mode));
      }
      if (!one) return null;
      const x = person(state, w, one, 2);
      const c = one.kind === "c" ? creatorOf(one.id) : null;
      return { key, kind: one.kind, id: one.id, name: x.name, tag: x.tag, region: c ? c.region : regionOf(state, playerOf(state, one.id)), modes };
    },
    /** may these two queue 3v3 as a pair (Rocket League: at most three ranks apart; three together always may) */
    pairOk: (/** @type {number} */ a, /** @type {number} */ b) => W.rankGap(a, b, 3) <= W.PARTY.ranks3,
    partyMmr: (/** @type {number[]} */ list, /** @type {number} */ mode) => W.partyMmr(list, champOf(mode)),
    /**
     * A match for a streamer and their party. keys: the streamer first. salt: another one for every game.
     * -> { players: [{ team, party, q, ...person }], search, level, chance }
     */
    find(/** @type {any} */ state, /** @type {{ mode: number, keys: string[], salt: string, skip?: string[] }} */ q) {
      const d = data(state);
      const w = world(state, d);
      const mode = q.mode;
      const party = q.keys.map((k) => entry(state, d, w, k, mode));
      if (party.some((e) => !e) || party.length > mode) return null;
      const search = party.length > 1 ? W.partyMmr(party.map((e) => e.mmr), champOf(mode)) : party[0].mmr;
      const rand = o.rand(`watch:${q.salt}`);
      const region = regionFor(state, party[0]);
      const out = [...(state.players || []).filter((/** @type {any} */ p) => isCoop(p) || p.isUser || p.id === state.userPlayerId).map((/** @type {any} */ p) => "p" + p.id), ...q.keys];
      const match = W.makeMatch(w, mode, search, rand, { mates: party.slice(1), skip: [...out, ...(q.skip || [])], salt: "watch:" + q.salt, region, regionOf: (/** @type {any} */ e) => (e.kind === "p" ? regionOf(state, playerOf(state, e.id)) : e.region) });
      const mine = [party[0], ...match.mates];
      const theirs = match.opps;
      if (mine.length !== mode || theirs.length !== mode) return null;
      const skill = skills(state, w, mode, [...mine, ...theirs]);
      const perPoint = R.perPoint(mode);
      const form = () => (rand() + rand() + rand() - 1.5) * 2.2 * perPoint;
      const side = (/** @type {any[]} */ list) => R.avg(list.map((e) => skill(e) + form()));
      const chance = R.expected(side(mine), side(theirs), mode);
      const all = [...mine, ...theirs];
      const mean = [R.avg(mine.map((e) => e.mmr)), R.avg(theirs.map((e) => e.mmr))];
      return {
        search: Math.round(search), chance, level: levelOf(R.avg(all.map((e) => e.mmr)), mode),
        players: all.map((e, i) => ({ team: i < mode ? 0 : 1, party: party.length > 1 && i < party.length, q: Math.max(-1, Math.min(1, (e.mmr - mean[i < mode ? 0 : 1]) / 220)), ...person(state, w, e, mode) })),
      };
    },
    /**
     * A finished game counts: everybody's MMR moves, as after any other ranked game. A party's players each from halfway
     * between their own MMR and their team's. -> { [key]: change }
     */
    count(/** @type {any} */ state, /** @type {{ mode: number, players: any[], won: 0|1 }} */ g) {
      const d = data(state);
      const w = world(state, d);
      const mode = g.mode;
      const now = g.players.map((p) => {
        const e = p.kind === "a" ? { key: p.key, kind: "a", id: null, mmr: p.mmr } : entry(state, d, w, p.key, mode);
        return { p, e, mmr: e ? e.mmr : p.mmr };
      });
      const team = (/** @type {number} */ n) => {
        const list = now.filter((x) => x.p.team === n);
        const inParty = list.filter((x) => x.p.party).map((x) => x.mmr);
        const eff = inParty.length > 1 ? W.partyMmr(inParty, champOf(mode)) : null;
        return R.avg(list.map((x) => (eff != null && x.p.party ? eff : x.mmr)));
      };
      const mmr = [team(0), team(1)];
      const out = /** @type {Record<string, number>} */ ({});
      for (const { p, e } of now) {
        if (!e || e.kind === "a") continue;
        const won = p.team === g.won;
        const mine = p.party ? W.sideMmr(e.mmr, mmr[p.team]) : mmr[p.team];
        if (e.kind === "c") {
          const run = runOf(d, e.id, true);
          const m = (run.m[mode] ||= { d: 0, w: 0, l: 0, peak: e.mmr });
          const change = R.delta(mine, mmr[1 - p.team], won, 0.1, mode);
          m.d += change;
          m[won ? "w" : "l"]++;
          m.peak = Math.max(m.peak, e.mmr + change);
          out[p.key] = change;
          continue;
        }
        const s = W.statsOf(w, p.key, mode);
        const row = e.kind === "p" ? w.pros[e.id] : W.findRandom(w, e.id);
        if (!s || !row) continue;
        const change = R.delta(mine, mmr[1 - p.team], won, s.u, mode);
        const next = Math.max(0, s.mmr + change);
        W.setMode(row, e.kind === "p" ? 0 : W.RND_HEAD, mode, { mmr: next, u: R.afterGame(s.u), peak: Math.max(s.peak, next), prev: s.prev, games: s.games + 1 });
        if (e.kind === "p") logSession(d, state.currentDate, e.id, mode, won, next - s.mmr, s.mmr);
        out[p.key] = next - s.mmr;
      }
      commit(d, w);
      return out;
    },
  };

  function regionFor(/** @type {any} */ state, /** @type {any} */ e) {
    if (e.kind === "c") return (creatorOf(e.id) || {}).region || null;
    return e.kind === "p" ? regionOf(state, playerOf(state, e.id)) : null;
  }
};
