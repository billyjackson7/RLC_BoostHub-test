"use strict";

/**
 * 6Mans series of others that the user watches (plugin stream-watch). The ladder of Road to Pro is the only 6Mans there
 * is: who plays there, at which rank and with how many points is read from it, a lobby is drawn from the people of the
 * same rank in the region (sixmans.js queueLobby, the way the user's own lobbies are made), and a finished series is
 * written into the same table. The user's own points, record, day limit and lobby are never touched.
 */
module.exports = function makeWatch(o) {
  const { SixMans, sceneOf, members, creatorOf, ranked } = o;
  const NEED = 5;
  const BEST_OF = 5;

  /** @type {{ sig: string, list: any[] } | null} */
  let memo = null;
  function pool(/** @type {any} */ state, /** @type {any} */ r) {
    const sig = [state.currentDate, r.since, r.region, (state.players || []).length, ((r.six.results || [])[0] || {}).id].join("|");
    if (!memo || memo.sig !== sig || memo.of !== r) {
      const region = String(r.region || "eu").toLowerCase();
      const mine = new Set([String(r.name || "").toLowerCase(), ...(r.humans || []).map((/** @type {any} */ n) => String(n).toLowerCase())]);
      memo = { sig, of: r, list: members(state, r).filter((/** @type {any} */ m) => m.region === region && !mine.has(m.name.toLowerCase()) && m.playerId !== state.userPlayerId) };
    }
    return memo.list;
  }
  function person(/** @type {any} */ state, /** @type {any} */ r, /** @type {string} */ key) {
    if (key[0] === "p") return pool(state, r).find((/** @type {any} */ m) => m.playerId === Number(key.slice(1))) || null;
    const c = key.startsWith("c:") ? creatorOf(key.slice(2)) : null;
    // (somebody who only drops by in Rocket League plays no 6Mans)
    if (!c || c.focus !== "rl" || c.region !== String(r.region || "eu").toLowerCase()) return null;
    const x = ranked(state) && ranked(state).of(state, key);
    if (!x) return null;
    const mmr = Math.max(...[2, 3].map((m) => (x.modes[m] ? x.modes[m].mmr : 0)));
    return { id: key, playerId: null, name: c.name, region: c.region, mmr, pro: false, club: null, clubTag: null };
  }
  const idOf = (/** @type {any} */ p) => (p.playerId != null ? "p:" + p.playerId : "n:" + p.name.toLowerCase());
  function rowOf(/** @type {any} */ r, /** @type {any} */ p, /** @type {string} */ rank) {
    const row = ((r.six.table || {})[rank] || {})[idOf(p)];
    const at = row ? SixMans.buildLeaderboard(r.six, [], r.name, rank).find((/** @type {any} */ x) => x.id === row.id) : null;
    return { rank, points: row ? row.points : 1000, wins: row ? row.wins : 0, losses: row ? row.losses : 0, pos: at ? at.pos : null };
  }
  const sameRank = (/** @type {any} */ state, /** @type {any} */ r, /** @type {string} */ rank) => {
    const lobby = r.six.lobby;
    const busy = new Set(lobby ? [...lobby.blue, ...lobby.orange].map((/** @type {any} */ p) => p.name) : []);
    return pool(state, r).filter((/** @type {any} */ p) => p.available !== false && !busy.has(p.name) && SixMans.memberRank(r.six, p) === rank);
  };

  return {
    BEST_OF,
    /** a streamer's place in 6Mans, or null: no Road to Pro in this career, another region, or they do not play it */
    of(/** @type {any} */ state, /** @type {string} */ key) {
      const r = sceneOf(state);
      if (!r || !r.six) return null;
      const p = person(state, r, key);
      const rank = p && SixMans.memberRank(r.six, p);
      if (!rank || SixMans.RANK_INDEX[rank] == null || sameRank(state, r, rank).filter((/** @type {any} */ x) => idOf(x) !== idOf(p)).length < NEED) return null;
      return { ...rowOf(r, p, rank), name: p.name, label: SixMans.SIX_RANKS[SixMans.RANK_INDEX[rank]].label, color: SixMans.SIX_RANKS[SixMans.RANK_INDEX[rank]].color };
    },
    /** six people of one rank, the two who came together on one side; blue is the streamer's team */
    find(/** @type {any} */ state, /** @type {{ keys: string[], salt: string }} */ q) {
      const r = sceneOf(state);
      if (!r || !r.six) return null;
      const [me, mate] = q.keys.map((k) => person(state, r, k));
      if (!me || q.keys.length > 2 || (q.keys[1] && !mate)) return null;
      const rank = SixMans.memberRank(r.six, me);
      if (!rank || (mate && SixMans.memberRank(r.six, mate) !== rank)) return null;
      const list = sameRank(state, r, rank).filter((/** @type {any} */ p) => idOf(p) !== idOf(me) && (!mate || idOf(p) !== idOf(mate)));
      if (list.length + (mate ? 1 : 0) < NEED) return null;
      // a table of its own for the draw: nothing of the user's lobby moves
      const six = /** @type {any} */ ({ rank, ranks: r.six.ranks || {}, monthKey: r.six.monthKey, seq: 0, bestOf: BEST_OF });
      const lobby = SixMans.queueLobby(six, mate ? [...list, mate] : list, { name: me.name, mmr: me.mmr, id: me.id, playerId: me.playerId, club: me.club, clubTag: me.clubTag, partner: mate ? mate.name : null, day: state.currentDate }, "watch:" + q.salt);
      delete lobby.blue[0].isUser;
      const side = (/** @type {any[]} */ l) => l.reduce((n, p) => n + p.mmr, 0) / 3;
      const mean = [side(lobby.blue), side(lobby.orange)];
      const together = new Set(mate ? [me.name, mate.name] : []);
      return {
        rank, bestOf: BEST_OF, chance: 1 / (1 + 10 ** ((mean[1] - mean[0]) / 380)),
        players: [...lobby.blue, ...lobby.orange].map((p, i) => ({
          key: p.name === me.name ? q.keys[0] : mate && p.name === mate.name ? q.keys[1] : p.playerId != null ? "p" + p.playerId : "n:" + p.name, kind: p.playerId != null ? "p" : "n", id: p.playerId ?? null,
          name: p.name, tag: p.clubTag || null, pro: !!p.pro, mmr: p.mmr, six: rank, points: rowOf(r, p, rank).points, team: i < 3 ? 0 : 1, party: together.has(p.name), q: Math.max(-1, Math.min(1, (p.mmr - mean[i < 3 ? 0 : 1]) / 220)),
        })),
      };
    },
    /** the finished series in the ladder. wins: [blue, orange] -> the streamer's { delta, rank, promoted, demoted } per key */
    count(/** @type {any} */ state, /** @type {{ id: string, rank: string, players: any[], wins: number[], keys: string[] }} */ g) {
      const r = sceneOf(state);
      if (!r || !r.six) return null;
      const side = (/** @type {number} */ t) => g.players.filter((p) => p.team === t).map((p) => ({ id: p.key, playerId: p.id, name: p.name, mmr: p.mmr, clubTag: p.tag, pro: !!p.pro }));
      const before = new Map(g.keys.map((k) => [k, rowOf(r, side(0).find((p) => p.id === k) || side(0)[0], g.rank)]));
      SixMans.recordSeries(r.six, { id: g.id, rank: g.rank, blue: side(0), orange: side(1), bestOf: BEST_OF }, g.wins[0] > g.wins[1], g.wins[0], g.wins[1], state.currentDate);
      const out = /** @type {Record<string, any>} */ ({});
      for (const k of g.keys) {
        const p = side(0).find((x) => x.id === k);
        if (!p) continue;
        const rank = SixMans.memberRank(r.six, p);
        const step = SixMans.RANK_INDEX[rank] - SixMans.RANK_INDEX[g.rank];
        const now = rowOf(r, p, rank);
        out[k] = { delta: step ? (g.wins[0] > g.wins[1] ? 26 : -22) : now.points - before.get(k).points, ...now, promoted: step > 0, demoted: step < 0 };
      }
      return out;
    },
  };
};
