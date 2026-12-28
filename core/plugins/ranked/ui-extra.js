"use strict";

/**
 * Ranked extra modes in the hub's window: one button on the Ranked page opens this window (extra-play.js has the numbers).
 * The menu inside Rocket League has a page of its own for them (ingame/ui/p-extra.js). Search, match and result are the
 * screens of Ranked (ui.js).
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, vars) => ctx.t(x, vars);
  const R = () => RLC.ranked;
  const n0 = (n) => (n == null || !Number.isFinite(Number(n)) ? "–" : Math.round(Number(n)).toLocaleString("en-US"));
  const score = (g) => (Array.isArray(g.score) ? `${g.score[0]}-${g.score[1]}${g.ot ? " OT" : ""}` : "");

  /** @type {any} */ let v = null;
  let sel = "";
  let part = "play"; // play | board | games
  /** @type {any} */ let board = null;

  const nameOf = (id) => {
    const m = v && v.modes.find((x) => x.id === id);
    return m ? t(m.name) : "";
  };
  /** why this playlist cannot be searched now, "" = it can */
  function blocked(m) {
    if (v.pending) return "";
    if (v.party) return R().errText("extraParty");
    const rl = v.rl[m.id] || { ok: false, why: "game" };
    return rl.ok ? "" : R().errText(rl.why);
  }

  async function open() {
    v = await R().call("extra");
    if (!v || !v.modes || !v.modes.length) return;
    const last = v.log[0] && v.log[0].extra;
    sel = v.modes.some((m) => m.id === sel) ? sel : v.modes.some((m) => m.id === last) ? last : v.modes[0].id;
    part = "play";
    ctx.ui.overlay({ kind: "wide", kicker: L("Ranked", "Ranked"), title: L("Extra-Modi", "Extra Modes"), dismiss: true, render: (body, o) => draw(h("div", { class: "rx" }), body, () => o.close()) });
  }
  function draw(el, body, close) {
    if (body) body.append(el);
    const again = () => ctx.dom.keepFocus(el, () => draw(el, null, close));
    el.textContent = "";
    const m = v.modes.find((x) => x.id === sel) || v.modes[0];
    const tab = (id, title) => h("button", { class: ["rk-switch-b", part === id ? "on" : ""], role: "tab", "aria-selected": String(part === id), "data-focus-key": "rx/part/" + id, onclick: () => ((part = id), again()) }, t(title));
    el.append(
      h("div", { class: "rx-head" },
        h("div", { class: "rk-switch small", role: "tablist" }, tab("play", L("Spielen", "Play")), tab("board", L("Bestenliste", "Leaderboard")), tab("games", L("Letzte Spiele", "Recent games"))),
        h("div", { class: "rk-switch small", role: "tablist" }, v.modes.map((x) => h("button", { class: ["rk-switch-b", x.id === m.id ? "on" : ""], role: "tab", "aria-selected": String(x.id === m.id), "data-focus-key": "rx/mode/" + x.id, onclick: () => ((sel = x.id), again()) }, t(x.name))))
      ),
      part === "board" ? boardOf(m, again) : part === "games" ? gamesOf(m) : playOf(m, close)
    );
  }

  const kv = (label, value) => h("div", { class: "rk-kv" }, h("span", null, t(label)), h("b", null, value));
  function playOf(m, close) {
    const ok = m.placement.done;
    const why = blocked(m);
    const r = v.reward;
    return h("div", { class: "rx-play" },
      h("div", { class: "rx-rank" },
        R().emblem(ok ? m.tier : -1, 128),
        h("b", null, ok ? R().rankLabel(m.tier, m.div) : t(L("Platzierungsspiele", "Placement matches"))),
        h("span", { class: "rk-faint" }, ok ? `${n0(m.mmr)} MMR` : `${m.placement.played} / ${m.placement.of}`),
        h("p", { class: "rk-note" }, `${m.size}v${m.size} · ${t(m.line)}`),
        h("button", { class: "rlc-btn gold", "data-focus-key": "rx/find", disabled: !!why, onclick: () => (close(), R().queue(m.size, null, "rl", v.pending ? null : m.id)) }, t(v.pending ? L("Zum Match", "To the match") : L("Matchmaking starten", "Start matchmaking"))),
        why ? h("small", { class: "rk-faint" }, why) : null
      ),
      h("div", { class: "rk-side" },
        kv(L("Bilanz", "Record"), m.w + m.l ? `${m.w} – ${m.l}` : "–"),
        kv(L("Bestenliste", "Leaderboard"), m.pos ? "#" + m.pos : "–"),
        kv(L("Bestwert", "Peak"), ok ? R().peakShort(m.peak, m.peakRank) : "–"),
        kv(L("Nächster Rang", "Next rank"), ok && m.next != null ? `${n0(m.next)} MMR` : "–"),
        kv(L("Saison-Belohnung", "Season reward"), r.tier != null ? R().levelName(r.tier) : "–"),
        r.next != null ? kv(t(L("Siege bis {next}", "Wins to {next}"), { next: R().levelName(r.next) }), `${r.wins} / ${r.of}`) : null
      )
    );
  }
  function boardOf(m, again) {
    if (!board || board.id !== m.id) {
      board = { id: m.id, rows: null };
      R().call("extraBoard", { id: m.id }).then((b) => {
        if (b && board && board.id === b.id) (board = b), again();
      });
    }
    if (!board.rows) return h("p", { class: "rk-note" }, t(L("Lädt …", "Loading …")));
    return h("div", { class: "rx-list" }, board.rows.map((x) => h("div", { class: ["rx-row", x.me ? "me" : ""] }, h("span", null, "#" + x.pos), R().emblem(x.tier, 28), h("b", null, x.name), h("small", null, [x.org, String(x.region || "").toUpperCase()].filter(Boolean).join(" · ")), h("span", null, n0(x.mmr)))));
  }
  function gamesOf(m) {
    const list = v.log.filter((g) => g.extra === m.id);
    if (!list.length) return h("p", { class: "rk-note" }, t(L("Noch keine Spiele", "No games yet")));
    return h("div", { class: "rx-list" }, list.map((g) => h("div", { class: ["rx-row g", g.won ? "w" : "l"] }, h("b", null, t(g.won ? L("S", "W") : L("N", "L"))), h("span", null, score(g)), h("small", null, g.opps.map((o) => o.name).join(", ")), h("span", null, g.pl ? t(L("Platzierung", "Placement")) : `${n0(g.mmr)} MMR`), h("span", { class: g.delta >= 0 ? "up" : "down" }, (g.delta >= 0 ? "+" : "−") + Math.abs(g.delta)))));
  }
  // (a match changes the ladder: it is asked for anew)
  ctx.on("result", () => (board = null));

  ctx.rankedExtras = { open, nameOf };
  ctx.ui.addStyle(`
.rx { display: grid; gap: 20px; min-height: 420px; align-content: start; }
.rx-head { display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; }
.rx .rk-switch-b { min-width: 0; padding: 0 20px; }
.rx-play { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 28px; align-items: center; }
.rx-rank { display: grid; gap: 8px; justify-items: center; text-align: center; }
.rx-rank > b { font-size: 24px; }
.rx-list { display: grid; gap: 4px; max-height: 56vh; overflow: auto; }
.rx-row { display: grid; grid-template-columns: 52px 34px minmax(0, 1fr) minmax(0, 1fr) 80px; gap: 12px; align-items: center; padding: 6px 12px; border-radius: 10px; }
.rx-row.g { grid-template-columns: 28px 70px minmax(0, 1fr) 110px 56px; }
.rx-row.me { background: rgba(229, 180, 83, .12); }
.rx-row small { color: var(--rlc-text-dim); }
.rx-row > :last-child { text-align: right; }
.rx-row .up, .rx-row.w > b:first-child { color: var(--rlc-ok, #4fc883); }
.rx-row .down, .rx-row.l > b:first-child { color: var(--rlc-bad, #e8665f); }
`);
};
