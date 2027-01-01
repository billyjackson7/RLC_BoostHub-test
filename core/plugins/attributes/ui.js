// @ts-check
"use strict";

/**
 * Player attributes (window): the six values of any player, for the cards (squad-cards), the profiles and the menu
 * inside Rocket League (RLC.attributes). Worked out here with the same model as in the main process; only what players
 * trained comes from there (ctx.snapshot()). A rating you have not scouted hides them too.
 *
 * Set by hand: the rows for the career's editor (rows), and the same rows for the World editor, which is the game's own
 * page: an "Edit" button beside "Replace" (world, the button and its window at the end). Inside Rocket League the menu
 * has pages of its own for both (ingame/ui/p-tools.js, p-worlds.js) and takes the data from here.
 */
/** @param {any} ctx */
module.exports = function activate(ctx) {
  // model.js runs first in the window and leaves itself on ctx; in Node (tests) it is required
  const M = ctx.attributesModel || (typeof require === "function" ? require("./model") : null);
  if (!M) {
    ctx.log.error("model.js did not load");
    return;
  }
  const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
  const t = (/** @type {any} */ x, /** @type {any} */ v) => ctx.t(x, v);
  const esc = (/** @type {any} */ v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => (/** @type {any} */ ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }))[c]);
  const call = (/** @type {string} */ name, /** @type {any[]} */ ...a) => {
    try {
      const f = ctx.game.has(name) ? ctx.game.get(name) : null;
      return typeof f === "function" ? f(...a) : undefined;
    } catch (e) {
      return undefined;
    }
  };

  const TITLE = L("Attribute", "Attributes");
  /** short name, name, and what it does */
  const LABEL = /** @type {Record<string, { k: any, name: any, does: any }>} */ ({
    off: { k: L("OFF", "OFF"), name: L("Offensive", "Offence"), does: L("geht früher auf den Ball und schiesst mehr Tore", "goes for the ball sooner and scores more") },
    def: { k: L("DEF", "DEF"), name: L("Defensive", "Defence"), does: L("bleibt eher hinten und hält mehr", "stays back more and saves more") },
    pas: { k: L("PAS", "PAS"), name: L("Passen", "Passing"), does: L("bereitet in simulierten Spielen mehr Tore vor, im Match passt nur das BoostHub Brain öfter", "sets up more goals in simulated games; in a match only BoostHub Brain passes more") },
    com: { k: L("KOM", "COM"), name: L("Kommunikation", "Communication"), does: L("schreibt mehr und hört öfter auf deinen Quick-Chat", "talks more and listens to your quick chat more often") },
    dem: { k: L("DEM", "DEM"), name: L("Demos", "Demolitions"), does: L("räumt öfter Gegner aus dem Weg", "takes opponents out more often") },
    mec: { k: L("MEC", "MEC"), name: L("Mechanik", "Mechanics"), does: L("trifft in simulierten Spielen etwas öfter, im Match dribbelt und fliegt nur das BoostHub Brain öfter", "scores a little more in simulated games; in a match only BoostHub Brain dribbles and flies more") },
  });

  // the league the user is measured against, built again when the day or the number of games changes
  let table = /** @type {{ key: string, table: any } | null} */ (null);
  function leagueTable(/** @type {any} */ c) {
    const list = c.players || [];
    let games = 0;
    for (const p of list) games += (p && p.season && p.season.games) || 0;
    const key = `${c.currentDate}|${list.length}|${games}`;
    if (!table || table.key !== key) table = { key, table: M.leagueTable(list) };
    return table.table;
  }

  /** the six values of a player, or null (nobody, or a rating that is not known) */
  function of(/** @type {any} */ pid) {
    const p = call("playerById", pid);
    if (!p || p.rating == null) return null;
    const c = call("C") || {};
    const user = !!p.isUser || (c.userPlayerId != null && c.userPlayerId === p.id);
    // on the Road to Pro nobody knows your overall before your first contract: the six values would give it away
    if (user && p.roadBadge && !p.roadBadge.unlocked) return null;
    const seen = call("viewOf", pid);
    if (!user && seen && seen.ratingKnown === false) return null;
    const S = ctx.game.snapshot() || {};
    const mine = ctx.snapshot() || {};
    const shape = M.shapeOf(p, { style: user ? null : (S.playstyles || {})[p.id], grown: (mine.grown || {})[p.id], user, table: user ? leagueTable(c) : null });
    return M.valuesOf(p.rating, shape);
  }
  const title = (/** @type {string} */ k, /** @type {number} */ v) => `${t(LABEL[k].name)} ${v}: ${t(LABEL[k].does)}`;

  // ------------------------------------------------------------------ set by hand

  /** what an edit does, the same words in both editors and both looks */
  const TEXT = {
    overall: L("Das Overall bleibt gleich: Was ein Wert gewinnt, geben die anderen ab.", "The overall stays the same: what one value gains, the others lose."),
    style: L("Der Spielstil bleibt auch, aber gespielt wird nach diesen Werten.", "The playstyle stays too, but these values decide the play."),
    user: L("Deine Werte kommen sonst aus deinen Matches, hier gesetzt bleiben sie so. Sie zählen in simulierten Spielen.", "Yours normally come from your matches; set here, they stay as set. They count in simulated games."),
    off: L("Im Match wirken sie gerade nicht (Einstellungen: Original-Bots oder Attribute).", "They have no effect in matches right now (settings: original bots or attributes)."),
    back: L("Zurück auf normal", "Back to normal"),
    backText: L("Werte wieder aus dem Spielstil", "Values from the playstyle again"),
    backUser: L("Werte wieder aus deinen Matches", "Values from your matches again"),
    edit: L("Bearbeiten", "Edit"),
  };
  const does = (/** @type {string} */ k) => {
    const s = String(t(LABEL[k].does));
    return s.charAt(0).toUpperCase() + s.slice(1) + ".";
  };
  /** what an edit of this player does, in a few plain words */
  const note = (/** @type {boolean} */ user) => {
    const is = (/** @type {string} */ plugin, /** @type {string} */ key) => {
      try {
        return /** @type {any} */ (RLC).settings.get(plugin, key);
      } catch (e) {
        return undefined;
      }
    };
    // (a career on BoostHub's own bot system has no original bots)
    const brain = /brain/i.test(String((((ctx.game.snapshot() || {}).career && ctx.game.snapshot().botSystem) || {}).id || ""));
    const off = !user && (is("attributes", "matches") === false || (is("bot-tuning", "originalBots") === true && !brain));
    return [TEXT.overall, user ? TEXT.user : TEXT.style, off ? TEXT.off : null].filter(Boolean).map((x) => t(x)).join(" ");
  };
  /**
   * Six sliders, what they do to the overall and the playstyle, and the way back.
   * @param {{ shape: any, edited: boolean, rating: number, user?: boolean, key: string, set: (shape: any) => void }} o
   * @returns {HTMLElement[]}
   */
  function rows(o) {
    const { h } = ctx.dom;
    const kit = ctx.ui.kit;
    const [min, max] = M.range(o.rating);
    const now = M.valuesOf(o.rating, o.shape);
    return [
      h("div", { class: "at-note" }, h("b", null, t(TITLE)), h("span", null, note(!!o.user))),
      ...M.KEYS.map((/** @type {string} */ k) => kit.field({ label: t(LABEL[k].name), text: does(k), control: kit.slider({ value: now[k], min, max, step: 1, key: `${o.key}/${k}`, onChange: (/** @type {number} */ v) => o.set(M.shift(o.shape, o.rating, k, v)) }) })),
      o.edited ? h("div", { class: "at-back" }, h("button", { class: "rlc-btn small", type: "button", "data-focus-key": `${o.key}/back`, onclick: () => o.set(null) }, t(TEXT.back))) : null,
    ].filter(Boolean);
  }
  ctx.ui.addStyle(`
    .at-note { display: grid; gap: 4px; padding: 14px 0 10px; border-top: 1px solid var(--rlc-line); } .at-note b { font-size: 15px; }
    .at-note span { color: var(--rlc-text-dim); font-size: 13px; line-height: 1.45; }
    .at-back { display: flex; justify-content: flex-end; padding: 10px 0 14px; }
  `);

  // the World editor: the world itself is the game's (window variable wEd), a world file keeps the values by name
  const world = () => (ctx.game.has("wEd") ? ctx.game.get("wEd") : null);
  const styles = /** @type {Map<string, any>} */ (new Map());
  const WORLD = {
    /** @param {string} ref the game's name for a player of a world ("r:club|name", "f:name", "c:id") */
    key(ref) {
      const p = call("wPlayerView", ref);
      return p ? M.refKey(ref, p.name) : "";
    },
    shape(/** @type {string} */ ref) {
      const own = (world().world || {})[M.WORLD];
      const k = WORLD.key(ref);
      return own && k && Object.hasOwn(own, k) ? M.clean(own[k]) : null;
    },
    /** an overall set by hand in this world, null: as it is @param {string} ref @param {string} [name] */
    overall(ref, name) {
      const own = ((world() || {}).world || {})[M.OVERALL];
      const k = own && !/^c:/.test(ref) ? M.nameKey(name == null ? (call("wPlayerView", ref) || {}).name : name) : "";
      return k && Object.hasOwn(own, k) ? own[k] : null;
    },
    /** is anything about him set by hand */
    edited: (/** @type {string} */ ref) => !!WORLD.shape(ref) || WORLD.overall(ref) != null,
    /** sets his overall (null: as it is without us); players of your own have theirs in their form */
    rate(/** @type {string} */ ref, /** @type {number | null} */ n) {
      const w = world().world;
      const p = call("wPlayerView", ref);
      const k = p && !p.made ? M.nameKey(p.name) : "";
      if (!k) return;
      const own = { ...(w[M.OVERALL] || {}) };
      if (n == null || n === (p.was == null ? p.rating : p.was)) delete own[k];
      else own[k] = Math.max(40, Math.min(99, Math.round(n)));
      if (Object.keys(own).length) w[M.OVERALL] = own;
      else delete w[M.OVERALL];
      call("wSaveSoon");
    },
    /** his values in this world: { name, rating, made, shape, edited }, null: nobody */
    async view(/** @type {string} */ ref) {
      const p = call("wPlayerView", ref);
      if (!p) return null;
      const made = M.refKey(ref, p.name) === ref ? call("wMade", ref.slice(2)) : null;
      const own = WORLD.shape(ref);
      const id = `${ref}|${p.name}|${(made && made.bot) || ""}`;
      if (!own && !styles.has(id)) styles.set(id, await ctx.invoke("style", { name: p.name, made: !!made, bot: made && made.bot }).catch(() => null));
      return { name: p.name, rating: p.rating == null ? 70 : p.rating, made: !!p.made, shape: own || M.shapeOf({ name: p.name }, { style: styles.get(id) }), edited: !!own || WORLD.overall(ref) != null };
    },
    /** sets them (null: back to normal); the game saves the world a moment later */
    set(/** @type {string} */ ref, /** @type {any} */ shape) {
      const w = world().world;
      const k = WORLD.key(ref);
      if (!k) return;
      const own = { ...(w[M.WORLD] || {}) };
      if (shape) own[k] = M.clean(shape);
      else delete own[k];
      if (Object.keys(own).length) w[M.WORLD] = own;
      else delete w[M.WORLD];
      if (!shape) WORLD.rate(ref, null);
      call("wSaveSoon");
    },
  };

  /** the overall and the six sliders of a player of the world, in a window */
  async function openWorld(/** @type {string} */ ref) {
    const first = await WORLD.view(ref);
    if (!first) return;
    ctx.ui.overlay({
      title: first.name,
      render: (/** @type {HTMLElement} */ el, /** @type {any} */ o) => {
        const draw = (/** @type {any} */ v) => {
          const at = /** @type {any} */ (el.getRootNode()).activeElement;
          const key = at && at.getAttribute && at.getAttribute("data-focus-key");
          el.replaceChildren(
            v.made
              ? ctx.dom.h("p", { class: "at-over" }, t(L("Overall {n}", "Overall {n}"), { n: v.rating }))
              : ctx.ui.kit.field({
                  label: L("Overall", "Overall"),
                  control: ctx.ui.kit.slider({ value: v.rating, min: 40, max: 99, step: 1, key: "at/world/overall", onChange: async (/** @type {number} */ n) => (WORLD.rate(ref, n), draw(await WORLD.view(ref)), redrawWorld()) }),
                }),
            ...rows({
              ...v,
              key: "at/world",
              set: async (shape) => {
                WORLD.set(ref, shape);
                const next = await WORLD.view(ref);
                if (next) draw(next);
                redrawWorld();
              },
            })
          );
          const again = key && el.querySelector(`[data-focus-key="${key}"]`);
          if (again) /** @type {HTMLElement} */ (again).focus();
        };
        draw(first);
      },
      buttons: [{ label: L("Fertig", "Done"), kind: "primary" }],
    });
  }
  /** the squad again: its buttons show who is changed */
  const redrawWorld = () => {
    const el = document.getElementById("w-right");
    const html = el && call("wRightHtml");
    if (el && typeof html === "string") el.innerHTML = html;
  };
  const button = (/** @type {string} */ ref) =>
    `<button type="button" class="btn ghost sm at-edit${WORLD.edited(ref) ? " on" : ""}" data-at-edit="${esc(ref)}" title="${esc(t(TITLE))}">${esc(t(TEXT.edit))}</button>`;
  const onEdit = (/** @type {any} */ e) => {
    const b = e.target && e.target.closest ? e.target.closest("[data-at-edit]") : null;
    if (b) openWorld(b.getAttribute("data-at-edit"));
  };
  let listening = false;
  try {
    // beside "Replace", in every row of the squad
    ctx.hooks.after("hub:wTeamPanelHtml", (/** @type {any} */ html) => {
      try {
        const squad = call("wRoster", ctx.game.get("wTeam")) || [];
        return String(html).replace(/<button [^>]*data-action="w-slot" data-slot="(\d+)"/g, (m, i) => (squad[i] ? button(squad[i]) + m : m));
      } catch (e) {
        return html;
      }
    });
    // a player made for this world: under his playstyle
    ctx.hooks.after("hub:wPlayerFormHtml", (/** @type {any} */ html) => {
      try {
        const id = ctx.game.get("wPlayer");
        const at = String(html).lastIndexOf('<button class="btn ghost sm wed-left-btn wed-danger"');
        if (!id || at < 0) return html;
        return html.slice(0, at) + `<div class="wed-field"><span>${esc(t(TITLE))}</span><div class="wed-acts">${button("c:" + id)}</div></div>` + html.slice(at);
      } catch (e) {
        return html;
      }
    });
    // his overall as this world has it, in every list
    ctx.hooks.after("hub:wPlayerView", (/** @type {any} */ p, /** @type {any[]} */ [ref]) => {
      const n = p && !p.made ? WORLD.overall(String(ref), p.name) : null;
      return n == null ? p : { ...p, rating: n, was: p.rating };
    });
    // the number of a deleted player goes to the next new one: not his values
    ctx.hooks.after("hub:wNewPlayer", (/** @type {any} */ p) => {
      if (p && world() && world().world[M.WORLD]) WORLD.set("c:" + p.id, null);
      return p;
    });
    // the list of worlds says what is different in each
    ctx.hooks.after("hub:worldChangesText", (/** @type {any} */ text, /** @type {any[]} */ [w]) => {
      const n = (w && w[M.WORLD]) || 0;
      const k = (w && w[M.OVERALL]) || 0;
      if (!n && !k) return text;
      const own = [
        k ? t(k === 1 ? L("Overall von 1 Spieler", "overall of 1 player") : L("Overall von {n} Spielern", "overall of {n} players"), { n: k }) : "",
        n ? t(n === 1 ? L("Attribute von 1 Spieler", "attributes of 1 player") : L("Attribute von {n} Spielern", "attributes of {n} players"), { n }) : "",
      ].filter(Boolean).join(", ");
      return w.clubs || w.players || w.squads ? `${text}, ${own}` : own.charAt(0).toUpperCase() + own.slice(1);
    });
    document.addEventListener("click", onEdit);
    listening = true;
  } catch (e) {
    ctx.log.warn("the World editor has changed: no attributes there", e);
  }

  /** the block of a profile: six bars */
  function blockHtml(/** @type {any} */ pid) {
    const v = of(pid);
    if (!v) return "";
    return (
      `<div class="ev-sechead">${esc(t(TITLE))}</div><div class="at-grid">` +
      M.KEYS.map((/** @type {string} */ k) => `<div class="at-cell" title="${esc(title(k, v[k]))}"><span>${esc(t(LABEL[k].name))}</span><b>${v[k]}</b><i><u style="width:${v[k]}%"></u></i></div>`).join("") +
      `</div>` +
      (((ctx.snapshot() || {}).asOne || []).includes(pid)
        ? `<p class="at-note">${esc(t(L("Sein Team ist eingespielt und wird im Match von einem einzigen Bot gespielt (ChadGPT 3v3): die Attribute wirken dort nicht, in simulierten Spielen schon.", "His team is well-rehearsed and is played by one single bot in a match (ChadGPT 3v3): the attributes do nothing there, in simulated games they do.")))}</p>`
        : "")
    );
  }
  // inside the profiles' own hook, so the values stand above the history
  // (the window's hooks have no has(): a part the game does not know is an error there)
  try {
    ctx.hooks.around(
      "hub:playerModalHtml",
      (/** @type {Function} */ next, /** @type {any} */ p, /** @type {any[]} */ ...more) => {
        const html = next(p, ...more);
        try {
          if (typeof html !== "string" || !p || !Number.isInteger(p.id) || p.id < 0) return html;
          const at = html.lastIndexOf('<div class="btnrow"');
          return at < 0 ? html : html.slice(0, at) + blockHtml(p.id) + html.slice(at);
        } catch (e) {
          ctx.log.warn("attributes:", e);
          return html;
        }
      },
      { priority: -10 }
    );
  } catch (e) {
    ctx.log.warn("game window part not found: hub:playerModalHtml", e);
  }

  if (typeof RLC !== "undefined") /** @type {any} */ (RLC).attributes = { KEYS: M.KEYS, LABEL, TITLE, TEXT, model: M, of, title, does, note, rows, world: WORLD };
  return {
    deactivate() {
      if (listening) document.removeEventListener("click", onEdit);
      if (typeof RLC !== "undefined") delete (/** @type {any} */ (RLC).attributes);
    },
  };
};
