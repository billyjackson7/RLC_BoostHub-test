"use strict";

/**
 * On a call with the ranked party (slipz), and what stands beside the match in Rocket League (both switched off by default):
 *
 *  - The user asks the mates onto Discord, and they call. Accepted, the party talks: everybody plays a little better
 *    together and a won evening brings them closer, but a losing run is felt more. No comms is quiet: no bonus, no quarrel.
 *  - In the match a panel can show who is on the call; whoever just wrote in the quick chat lights up green for a moment,
 *    as if they said it. Another one names the opponents who are live.
 */
const fs = require("fs");
const path = require("path");
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const LIT_MS = 2600;
const FORM = 0.4;

/** what the call does to a mate's form in a match @param {{ run: number }} mate */
const formOf = (mate) => (mate.run >= 3 ? -FORM : FORM);

module.exports = function makeVoice(/** @type {any} */ o) {
  const { ctx, data, partyIds, isCoop, playerOf, userOf, setting, current } = o;
  const partyOf = (/** @type {any} */ d) => d.me && d.me.party;
  const on = (/** @type {any} */ d) => !!(partyOf(d) && partyOf(d).voice === "call");

  /** the mates call: who, and after how many seconds */
  function ask(/** @type {any} */ state) {
    const d = data(state);
    const ids = partyIds(d).filter((/** @type {any} */ id) => !isCoop(playerOf(state, id)));
    if (!ids.length) return { ok: false, error: "partyGone" };
    const p = playerOf(state, ids[0]);
    return { ok: true, id: p.id, name: p.name, n: ids.length, wait: 700 + Math.round(ctx.career.rand(`ranked:call:${p.id}:${state.currentDate}`)() * 1800) };
  }
  /** @param {any} state @param {{ how: "call"|"none" }} q */
  function set(state, q) {
    const d = data(state);
    if (!partyOf(d)) return { ok: false, error: "partyGone" };
    partyOf(d).voice = q && q.how === "call" ? "call" : "none";
    return { ok: true, voice: partyOf(d).voice };
  }
  /** after a match on a call: it ties together, or it gets loud */
  function after(/** @type {any} */ state, /** @type {any} */ d, /** @type {any[]} */ mates, /** @type {boolean} */ won) {
    if (!on(d)) return;
    const u = userOf(state);
    for (const m of mates) {
      if (isCoop(playerOf(state, m.id)) || !u) continue;
      const by = won ? 0.8 : m.run >= 3 ? -1.2 : 0;
      if (by) ctx.career.relate(m.id, u.id, by, won ? "ranked: on a call together" : "ranked: it got loud on the call");
    }
  }

  // ------------------------------------------------------------------ beside the match in Rocket League

  /** @type {Map<string, number>} */ const lit = new Map();
  /** @type {any} */ let timer = null;
  let seen = 0;
  const heard = (/** @type {string} */ name) => void lit.set(name, Date.now());
  function look() {
    const bm = ctx.services.has("bm-plugin") ? ctx.services.get("bm-plugin") : null;
    const box = bm && typeof bm.linkDir === "function" ? bm.linkDir() : null;
    if (!box) return;
    try {
      const file = path.join(box, "boosthub-said.json");
      const at = fs.statSync(file).mtimeMs;
      if (at <= seen) return;
      seen = at;
      const x = JSON.parse(fs.readFileSync(file, "utf8"));
      if (x && x.name && Date.now() - Number(x.at) < 4000) heard(String(x.name));
    } catch (e) {
      /* nobody said anything yet */
    }
  }
  /** the panels as they should stand now; null takes one down @param {any} state */
  function panels(state) {
    const d = data(state);
    const p = d.pending;
    const t = (/** @type {any} */ x, /** @type {any} */ v) => ctx.t(x, v);
    /** @type {any} */ const out = { voice: null, live: null };
    if (!p || !p.started) return out;
    if (setting("voicePanel", state) === true && on(d)) {
      const names = [(userOf(state) || {}).name, ...partyIds(d).map((/** @type {any} */ id) => (playerOf(state, id) || {}).name)].filter(Boolean);
      const now = Date.now();
      out.voice = { title: "Discord", color: "#5865f2", position: "middle-left", size: "small", where: "matches", lines: names.map((n) => ({ text: `${now - (lit.get(n) || 0) < LIT_MS ? "●" : "○"} ${n}`, color: now - (lit.get(n) || 0) < LIT_MS ? "#3ba55c" : "#b5bac1" })) };
    }
    const live = (p.opps || []).filter((/** @type {any} */ e) => e.live);
    if (setting("livePanel", state) === true && live.length) out.live = { title: "LIVE", color: "#e91916", position: "top-right", size: "small", where: "matches", lines: live.map((/** @type {any} */ e) => ({ text: e.name, value: t(L("{n} schauen zu", "{n} watching"), { n: e.live.toLocaleString("en-US") }) })) };
    return out;
  }
  let last = "";
  function draw() {
    const state = current();
    if (!state || !ctx.rl) return;
    if (setting("voicePanel", state) === true) look();
    const x = panels(state);
    const sig = JSON.stringify(x);
    if (sig === last) return;
    last = sig;
    ctx.rl.panel("voice", x.voice);
    ctx.rl.panel("live", x.live);
    // nothing to show any more: it stops looking
    if (!x.voice && !x.live && timer && !(data(state).pending || {}).started) stop();
  }
  function start() {
    const state = current();
    if (timer || !state || (setting("voicePanel", state) !== true && setting("livePanel", state) !== true)) return;
    timer = setInterval(() => {
      try {
        draw();
      } catch (e) {
        ctx.log.warn("panels beside the match:", e);
        stop();
      }
    }, 500);
    if (timer.unref) timer.unref();
  }
  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    last = "";
    if (ctx.rl) ctx.rl.panel("voice", null), ctx.rl.panel("live", null);
  }
  return { on, ask, set, after, panels, heard, start, stop, form: formOf };
};
Object.assign(module.exports, { FORM, formOf, LIT_MS });
