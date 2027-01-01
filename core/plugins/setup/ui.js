"use strict";

/**
 * Setup wizard (window): a full-screen guide over the main menu, once on the first start and again from
 * Settings → Setup ("Run setup again").
 *
 *   Welcome → 8 steps (Rocket League, BakkesMod, RL Career Hub in BakkesMod, BoostHub in BakkesMod, bots, plugins,
 *   saves, when a match does not start) → All set (what works, what is missing and what it means) → Start.
 *
 * The facts and what they mean come from the main part (action "look"); fixes run there too ("fix"), except
 * turning plugins on and the "Editor in Rocket League" setting, which are the core's own window calls.
 * Controller: every control is a button with a stable key; ○ / Esc / B and L1 / L2 go back a page, R1 / R2 forward.
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const kit = ctx.ui.kit;
  const L = (de, en) => ({ de, en });
  // the core's window API (plugin list, settings of other plugins, restart); absent in plain tests
  // eslint-disable-next-line no-undef
  const core = typeof RLC !== "undefined" ? RLC : null;

  ctx.ui.addStyle(CSS);

  const NAMES = {
    saves: L("Spielstände", "Saves"), bots: L("Bots", "Bots"), bm: L("BoostHub in BakkesMod", "BoostHub in BakkesMod"), posters: L("Plakate in der Arena", "Posters in the arena"),
    voices: L("Stimmen der Kommentatoren", "The casters' voices"), plugins: L("BoostHub-Plugins", "BoostHub plugins"), desktop: L("Symbol auf dem Desktop", "Icon on the desktop"), updates: L("Updates", "Updates"),
  };
  /** the open wizard: { o, root, page, view, busy, working, results, error } or null */
  let wiz = null;

  const STATE_CHIP = {
    ok: [L("OK", "OK"), "ok"],
    fix: [L("Mit einem Klick behebbar", "One click fixes it"), "warn"],
    you: [L("Braucht dich", "Needs you"), "bad"],
    info: [L("Info", "Info"), ""],
    off: [L("Noch nicht möglich", "Not possible yet"), ""],
    ask: [L("Deine Wahl", "Your choice"), "warn"],
    work: [L("Läuft", "Working"), "ok"],
  };
  const ITEM_CHIP = { ok: [L("OK", "OK"), "ok"], warn: [L("Prüfen", "Check"), "warn"], bad: [L("Problem", "Problem"), "bad"], info: [L("Info", "Info"), ""] };

  // ---------------------------------------------------------------- data

  async function pluginList() {
    if (!core) return null;
    try {
      const list = await core.invoke("core", "plugins.list");
      return (list || []).map((p) => ({ id: p.id, name: p.name, enabled: !!p.enabled, source: p.source, status: p.status }));
    } catch (e) {
      return null;
    }
  }
  const restartNeeded = () => !!(core && core.state && core.state.restartNeeded);
  /** BoostHub's own updates (core settings): { auto, betas, dev } */
  async function updates() {
    if (!core) return null;
    try {
      const s = await core.invoke("core", "selfUpdate.state");
      return { auto: core.settings.get("core", "autoUpdate") !== false, betas: core.settings.get("core", "updateBetas") !== false, dev: !!(s && s.phase === "dev") };
    } catch (e) {
      return null;
    }
  }
  /** the casters' voices: { installed, loading, part, error, mb }, null when their plugin is off */
  async function voices() {
    return core ? core.invoke("commentator", "voiceStatus").catch(() => null) : null;
  }
  /** the settings that go with an answer in the setup of a new install: [plugin, key] */
  const SETTING = { bm: ["car-presets", "inGame"], posters: ["keep-rl-open", "eventPosters"], desktop: ["setup", "desktopHub"], updates: ["core", "autoUpdate"] };
  /**
   * An answer on a new install: kept first, then its setting, then what has to be done. Nothing happens for "later".
   * @returns {Promise<{ ok: boolean, why?: any }>}
   */
  async function choose(step, value) {
    const key = step.choice.key;
    const r = (await ctx.invoke("choose", { key, value })) || { ok: true };
    if (r.ok && value !== "later" && core) {
      if (SETTING[key]) await core.settings.set(SETTING[key][0], SETTING[key][1], value === "yes");
      if (key === "voices" && value === "yes") {
        await core.invoke("commentator", "voiceInstall");
        await core.settings.set("commentator", "voices", "rlcs"); // (they are off until somebody wants them)
      }
      if (key === "plugins" && value === "yes") for (const { id: p } of wizParts() || []) await setPart(p, true);
      if (r.restart) core.state.restartNeeded = true;
    }
    return r;
  }
  /** a part of BoostHub on or off: all its plugins (their answer comes back with the plugins that go along) */
  async function setPart(id, on) {
    const p = ((wizParts() || []).find((x) => x.id === id) || {}).plugins || [];
    const have = new Map(((await pluginList()) || []).map((x) => [x.id, x.enabled]));
    for (const one of p) if (have.has(one) && have.get(one) !== on) {
      await core.invoke("core", "plugins.setEnabled", { id: one, enabled: on });
      core.state.restartNeeded = true;
    }
  }
  let known = null;
  const wizParts = () => known;
  /** a switch on a step: a core setting, or a part of BoostHub ("part:<id>") */
  const setAny = (key, on) => (key.startsWith("part:") ? setPart(key.slice(5), on) : core.settings.set("core", key, on));
  /** the updater waits while the wizard is open: the player decides first @param {boolean} on */
  const holdUpdates = (on) => {
    if (core) core.invoke("core", "selfUpdate.hold", { on }).catch(() => {});
  };
  /** a core setting switched on a step page @param {string} key @param {boolean} on */
  async function setCore(key, on) {
    if (!core) return;
    try {
      await setAny(key, on);
    } catch (e) {
      ctx.log.warn(`setting ${key}:`, errText(e));
    }
    if (!wiz || !wiz.view) return;
    const u = await updates();
    const v = await ctx.invoke("look", { refresh: false, plugins: await pluginList(), restartNeeded: restartNeeded(), updates: u, voices: await voices() }).catch(() => null);
    if (wiz && v) {
      wiz.view = v;
      draw();
    }
  }
  const errText = (e) => String((e && e.message) || e).replace(/^locked:\s*/, "");

  async function look(refresh) {
    if (!wiz) return;
    wiz.busy = refresh ? L("Prüfe nochmal …", "Checking again …") : L("Prüfe deinen PC …", "Checking your PC …");
    draw();
    try {
      const v = await ctx.invoke("look", { refresh: !!refresh, plugins: await pluginList(), restartNeeded: restartNeeded(), updates: await updates(), voices: await voices() });
      if (!wiz) return;
      wiz.view = v;
      known = v.parts || known;
      wiz.error = null;
    } catch (e) {
      if (wiz) wiz.error = errText(e);
    }
    if (!wiz) return;
    wiz.busy = null;
    draw();
  }

  async function fix(step) {
    if (!wiz || wiz.working || !step.fix) return;
    wiz.working = step.id;
    draw();
    let result = null;
    try {
      if (step.fix.id === "plugins") {
        const off = ((await pluginList()) || []).filter((p) => p.source === "builtin" && !p.enabled);
        for (const p of off) await core.invoke("core", "plugins.setEnabled", { id: p.id, enabled: true });
        if (off.length && core) core.state.restartNeeded = true;
        result = { ok: true, text: L("Eingeschaltet. Sie starten nach dem Neustart am Ende.", "Turned on. They start after the restart at the end.") };
        await look(false);
      } else if (step.fix.id === "voices") {
        await core.invoke("commentator", "voiceInstall");
        await look(false);
      } else {
        // "Editor in Rocket League" was off: switch it on first (car-presets then installs by itself too)
        if (step.fix.enable && core) await core.settings.set("car-presets", "inGame", true);
        const r = await ctx.invoke("fix", { id: step.fix.id, plugins: await pluginList(), restartNeeded: restartNeeded(), updates: await updates(), voices: await voices() });
        if (!wiz) return;
        wiz.view = r;
        result = r.result || null;
      }
    } catch (e) {
      result = { ok: false, why: errText(e) };
    }
    if (!wiz) return;
    wiz.working = null;
    wiz.results[step.id] = result;
    draw();
  }

  async function action(a) {
    try {
      if (a.id === "recheck") return look(true);
      if (a.id === "open-bm-download") {
        const r = await ctx.invoke("openLink", { which: "bakkesmod" });
        ctx.ui.toast(r && r.ok ? ctx.t(L("Im Browser geöffnet.", "Opened in your browser.")) : r.url);
        return;
      }
      if (a.id === "open-bm-folder") return void (await ctx.invoke("openFolder", { which: "bm-plugins" }));
      if (a.id === "open-saves") return void (await ctx.invoke("openFolder", { which: "saves" }));
    } catch (e) {
      ctx.ui.toast(errText(e), "error");
    }
  }

  // ---------------------------------------------------------------- navigation

  const count = () => (wiz && wiz.view ? wiz.view.steps.length : 0);
  const lastPage = () => count() + 1;
  function go(page) {
    if (!wiz) return;
    wiz.page = Math.max(0, Math.min(lastPage(), page));
    wiz.focusTop = true;
    draw();
  }

  async function finish(restart) {
    try {
      await ctx.invoke("finish");
    } catch (e) {
      ctx.log.warn("could not store that the setup is done:", e);
    }
    close();
    if (restart && core) core.invoke("core", "app.restart").catch(() => {});
  }
  function skip() {
    ctx.invoke("skipRest").catch(() => {});
    finish(false);
    ctx.ui.toast(ctx.t(L("Du findest die Einrichtung jederzeit unter Einstellungen → Setup.", "You find the setup any time under Settings → Setup.")));
  }

  // ---------------------------------------------------------------- open / close

  /** the same questions and answers for another look at them (the menu inside Rocket League has a page of its own) */
  const facts = async () => ({ plugins: await pluginList(), restartNeeded: restartNeeded(), updates: await updates(), voices: await voices() });
  if (core)
    core.setup = {
      look: async (refresh) => {
        const v = await ctx.invoke("look", { refresh: !!refresh, ...(await facts()) });
        known = v.parts || known;
        return v;
      },
      /** nothing was put on this PC without asking: is this a new install that still has questions? */
      status: () => ctx.invoke("status"),
      /** @returns {Promise<{ ok: boolean, text?: any, why?: any, errors?: string[] } | null>} */
      fix: async (step) => {
        if (step.fix.id === "plugins") {
          const off = ((await pluginList()) || []).filter((p) => p.source === "builtin" && !p.enabled);
          for (const p of off) await core.invoke("core", "plugins.setEnabled", { id: p.id, enabled: true });
          if (off.length) core.state.restartNeeded = true;
          return { ok: true, text: L("Eingeschaltet. Sie starten nach dem nächsten Neustart.", "Turned on. They start after the next restart.") };
        }
        if (step.fix.enable) await core.settings.set("car-presets", "inGame", true);
        if (step.fix.id === "voices") return await core.invoke("commentator", "voiceInstall"), { ok: true };
        const r = await ctx.invoke("fix", { id: step.fix.id, ...(await facts()) });
        return r.result || null;
      },
      action: (a) => action(a),
      set: (key, on) => setAny(key, on),
      choose,
      skipRest: () => ctx.invoke("skipRest"),
      hold: holdUpdates,
      restartNeeded,
      done: () => ctx.invoke("finish"),
    };

  /** @param {boolean} [first] the first start, nobody asked for it */
  function open(first) {
    if (core && core.ingame && core.ingame.setup) return core.ingame.setup(!!first);
    if (wiz) return;
    wiz = { o: null, root: null, page: 0, view: null, busy: null, working: null, results: {}, error: null, offAction: null, focusTop: false };
    const w = wiz;
    w.o = ctx.ui.overlay({
      kind: "full",
      dismiss: false,
      className: "su-ov",
      render(body) {
        w.root = h("div", { class: "su-host" });
        body.append(w.root);
        draw();
      },
      onClose() {
        clearInterval(w.timer);
        if (w.offAction) w.offAction();
        if (wiz === w) wiz = null;
        holdUpdates(false);
      },
    });
    // the pad and keys move between pages while the wizard is up
    if (typeof ctx.ui.onAction === "function") {
      w.offAction = ctx.ui.onAction((act) => {
        if (wiz !== w) return false;
        if (act === "back" || act === "prev" || act === "prevTab") {
          if (wiz.page > 0) go(wiz.page - 1);
          return true;
        }
        if (act === "next" || act === "nextTab") {
          if (wiz.page < lastPage() && (wiz.view || wiz.page === 0)) go(wiz.page + 1);
          return true;
        }
        return act === "menu" || act === "quick";
      });
    }
    w.timer = setInterval(() => onItsWay() && quiet(), 2000);
    holdUpdates(true);
    look(false);
  }
  function close() {
    if (!wiz) return;
    const w = wiz;
    wiz = null;
    clearInterval(w.timer);
    if (w.offAction) w.offAction();
    if (w.o) w.o.close();
  }

  // ---------------------------------------------------------------- drawing

  function draw() {
    const w = wiz;
    if (!w || !w.root) return;
    ctx.dom.keepFocus(w.root, () => {
      ctx.dom.clear(w.root);
      w.root.append(layout(w));
    });
    if (w.focusTop) {
      w.focusTop = false;
      const first = w.root.querySelector("[data-focus-key='setup/next'], [data-focus-key='setup/start']");
      if (first && typeof first.focus === "function") first.focus();
      const main = w.root.querySelector(".su-main");
      if (main) main.scrollTop = 0;
    }
  }

  function layout(w) {
    const steps = w.view ? w.view.steps : [];
    const rail = h(
      "nav",
      { class: "su-rail" },
      h("div", { class: "su-brand" }, h("b", null, "RLC BoostHub"), h("span", null, ctx.t(L("Einrichtung", "Setup")))),
      railItem(w, 0, L("Willkommen", "Welcome"), null, "·"),
      steps.map((s, i) => railItem(w, i + 1, s.title, s.state, String(i + 1))),
      railItem(w, steps.length + 1, L("Fertig", "All set"), null, "✓", !w.view)
    );
    const page = w.page === 0 ? welcome(w) : !w.view ? waiting(w) : w.page > steps.length ? done(w) : stepPage(w, steps[w.page - 1], w.page);
    return h("div", { class: "su-root" }, rail, h("div", { class: "su-col" }, h("section", { class: "su-main" }, h("div", { class: "su-in" }, page)), footer(w)));
  }

  function railItem(w, page, title, state, mark, disabled) {
    return h(
      "button",
      {
        class: ["su-step", w.page === page && "on"],
        "data-focus-key": `setup/rail/${page}`,
        disabled: disabled ? true : null,
        onclick: () => go(page),
      },
      h("span", { class: ["su-dot", state] }, state === "ok" ? "✓" : mark),
      h("span", { class: "su-step-t" }, ctx.t(title))
    );
  }

  function busyLine(w) {
    if (!w.busy) return null;
    return h("div", { class: "su-busy" }, h("span", { class: "su-spin" }), ctx.t(w.busy));
  }

  function welcome(w) {
    return [
      h("div", { class: "su-kicker" }, ctx.t(L("Willkommen bei RLC BoostHub", "Welcome to RLC BoostHub"))),
      h("h1", { class: "su-title" }, ctx.t(L("Kurz einrichten, dann geht's los", "A quick setup, then off you go"))),
      h(
        "p",
        { class: "su-what" },
        ctx.t(
          L(
            "BoostHub erweitert RL Career Hub. Damit deine Karriere-Spiele in Rocket League laufen, braucht dein PC ein paar Dinge. Wir schauen sie zusammen an: jeder Schritt sagt in einfachen Worten, was das ist und wozu es gut ist. Installiert oder geändert wird nur etwas, wenn du auf einen Knopf drückst.",
            "BoostHub extends RL Career Hub. For your career matches to run in Rocket League, your PC needs a few things. We look at them together: every step says in plain words what it is and what it is for. Nothing is installed or changed unless you press a button."
          )
        )
      ),
      kit.list(
        [
          L("Rocket League und BakkesMod finden", "Find Rocket League and BakkesMod"),
          L("Die Teile von RL Career Hub und BoostHub in BakkesMod einrichten", "Set up RL Career Hub's and BoostHub's parts in BakkesMod"),
          L("Bots, Plugins und Spielstände ansehen", "Look at the bots, the plugins and the saves"),
          L("Die häufigsten Gründe, warum ein Spiel nicht startet", "The most common reasons a match does not start"),
        ].map((t, i) => kit.row({ title: t, icon: ["play", "plug", "users", "info"][i] })),
        { title: L("Was wir prüfen", "What we check") }
      ),
      h("p", { class: "su-small" }, ctx.t(L("Dauert etwa eine Minute. Du kannst sie jederzeit unter Einstellungen → Setup wieder starten.", "Takes about a minute. You can start it again any time under Settings → Setup."))),
      w.error ? h("div", { class: "su-note bad" }, w.error) : null,
    ];
  }

  /** the first look is not back yet (or failed) */
  function waiting(w) {
    return [
      h("div", { class: "su-kicker" }, ctx.t(L("Einrichtung", "Setup"))),
      h("h1", { class: "su-title" }, ctx.t(L("Einen Moment", "One moment"))),
      busyLine(w),
      w.error
        ? [
            h("div", { class: "su-note bad" }, ctx.t(L(`Die Prüfung ging nicht: ${w.error}`, `The check did not work: ${w.error}`))),
            h("div", { class: "su-acts" }, kit.button(L("Nochmal versuchen", "Try again"), { kind: "gold", key: "setup/retry", onClick: () => look(true) })),
          ]
        : null,
    ];
  }

  function stepPage(w, s, n) {
    const [chipText, chipKind] = STATE_CHIP[s.state] || STATE_CHIP.info;
    const out = [
      h("div", { class: "su-kicker" }, ctx.t(L(`Schritt ${n} von ${count()}`, `Step ${n} of ${count()}`))),
      h("h1", { class: "su-title" }, ctx.t(s.title)),
      h("div", { class: "su-head" }, kit.chip(chipText, chipKind), s.headline ? h("span", null, ctx.t(s.headline)) : null),
      h("p", { class: "su-what" }, ctx.t(s.what)),
      busyLine(w),
    ];
    if (s.lines.length) out.push(kit.card({ body: kit.kv(s.lines.map(([k, v]) => [k, h("span", { class: "su-path" }, String(v))])) }));
    if (s.items.length) {
      out.push(
        kit.list(
          s.items.map((it) => {
            const [t, k] = ITEM_CHIP[it.state] || ITEM_CHIP.info;
            return kit.row({ title: it.label, text: it.text, right: kit.chip(t, k), className: "su-item" });
          }),
          { className: "su-list" }
        )
      );
    }
    if (s.choice) out.push(...choiceOf(w, s));
    if (s.toggles && s.toggles.length) {
      out.push(
        kit.list(
          s.toggles.map((tg) =>
            kit.row({
              title: tg.label,
              text: tg.text,
              right: kit.toggle({ value: tg.value, key: `setup/toggle/${s.id}/${tg.key}`, label: tg.label, disabled: !!(w.busy || w.working), onChange: (on) => setCore(tg.key, on) }),
              className: "su-item",
            })
          ),
          { className: "su-list" }
        )
      );
    }
    if (s.part != null && s.state === "work") out.push(h("div", { class: "su-bar" }, h("i", { style: { width: Math.round(s.part * 100) + "%" } })));
    for (const note of s.notes) out.push(h("div", { class: ["su-note", note.kind] }, ctx.t(note.text)));
    const res = w.results[s.id];
    if (res) {
      const lines = [];
      if (res.ok) lines.push(ctx.t(res.text || L("Erledigt.", "Done.")));
      else if (res.why) lines.push(ctx.t(res.why));
      for (const e of res.errors || []) lines.push(String(e));
      if (!res.ok && !lines.length) lines.push(ctx.t(L("Hat nicht geklappt. Schau unten, was noch fehlt.", "That did not work. See below what is still missing.")));
      out.push(h("div", { class: ["su-note", res.ok ? "ok" : "bad"] }, lines.join("\n")));
    }
    const acts = [];
    if (s.fix) {
      const working = w.working === s.id;
      acts.push(
        kit.button(working ? L("Arbeite …", "Working …") : s.fix.label, {
          kind: "gold",
          key: `setup/fix/${s.id}`,
          disabled: !!(s.fix.blocked || w.working || w.busy),
          onClick: () => fix(s),
        })
      );
      if (s.fix.blocked) acts.push(h("span", { class: "su-blocked" }, ctx.t(s.fix.blocked)));
    }
    for (const a of s.actions) {
      acts.push(kit.button(a.label, { kind: a.gold && !s.fix ? "gold" : "", key: `setup/act/${s.id}/${a.id}`, disabled: !!(w.busy || w.working), onClick: () => action(a) }));
    }
    if (acts.length) out.push(h("div", { class: "su-acts" }, acts));
    return out;
  }

  /** the question of a new install: what it means, then the answers; none is chosen beforehand */
  function choiceOf(w, s) {
    const c = s.choice;
    return [
      c.rows.length && kit.card({ body: h("dl", { class: "su-rows" }, c.rows.flatMap((r) => [h("dt", null, ctx.t(r.label)), h("dd", null, ctx.t(r.value))])) }),
      h(
        "div",
        { class: "su-pick" },
        c.options.map((o) => h("button", { class: ["su-opt", c.value === o.id && "on"], "data-focus-key": `setup/pick/${s.id}/${o.id}`, "aria-pressed": String(c.value === o.id), disabled: w.busy || w.working ? true : null, onclick: () => pick(s, o.id) }, h("i", null, c.value === o.id ? "✓" : ""), ctx.t(o.label)))
      ),
    ].filter(Boolean);
  }
  async function pick(s, value) {
    if (!wiz || wiz.working) return;
    wiz.working = s.id;
    draw();
    let r = null;
    try {
      r = await choose(s, value);
    } catch (e) {
      r = { ok: false, why: errText(e) };
    }
    if (!wiz) return;
    wiz.working = null;
    if (r && !r.ok) wiz.results[s.id] = r;
    else delete wiz.results[s.id];
    await look(false);
  }

  function done(w) {
    const sum = w.view.summary;
    const restart = restartNeeded() || sum.restartNeeded;
    const steps = w.view.steps;
    const indexOf = (id) => steps.findIndex((s) => s.id === id) + 1;
    return [
      h("div", { class: "su-kicker" }, ctx.t(L("Fertig", "All set"))),
      h("h1", { class: "su-title" }, ctx.t(sum.ready ? L("Alles bereit", "Everything is ready") : sum.open && !sum.missing.length ? L("Fertig, wenn du willst", "Done, if you like") : L("Fast fertig", "Almost done"))),
      h(
        "p",
        { class: "su-what" },
        ctx.t(
          sum.ready
            ? L("Dein PC hat alles, was BoostHub und RL Career Hub brauchen. Viel Spass in deiner Karriere!", "Your PC has everything BoostHub and RL Career Hub need. Have fun in your career!")
            : L("Du kannst trotzdem loslegen. Unten steht, was noch fehlt und was das für dich heisst; ein Klick führt zum Schritt.", "You can start anyway. Below is what is still missing and what that means for you; a click takes you to the step.")
        )
      ),
      busyLine(w),
      kit.list(
        sum.works.map((t) => kit.row({ title: t, icon: "check" })),
        { title: L("Das geht", "What works") }
      ),
      (sum.chose || []).length
        ? kit.list(
            sum.chose.map((c) => kit.row({ title: c.title, text: c.text, icon: c.state === "ok" || c.state === "work" ? "check" : "info", right: c.state === "ask" ? kit.chip(L("Noch offen", "Still open"), "warn") : null, key: `setup/chose/${c.step}`, onClick: () => go(indexOf(c.step)) })),
            { title: L("Das hast du entschieden", "What you decided") }
          )
        : null,
      sum.missing.length
        ? kit.list(
            sum.missing.map((m) => kit.row({ title: m.title, text: m.means, icon: "info", key: `setup/missing/${m.step}`, onClick: () => go(indexOf(m.step)) })),
            { title: L("Das fehlt noch", "Still missing") }
          )
        : null,
      restart ? h("div", { class: "su-note warn" }, ctx.t(w.view.first ? L("Ein Teil deiner Auswahl gilt erst nach einem Neustart. \"Neu starten\" erledigt das.", "Some of what you chose only counts after a restart. \"Restart\" does that.") : L("Plugins, die du eingeschaltet hast, starten nach einem Neustart. \"Neu starten\" erledigt das.", "Plugins you turned on start after a restart. \"Restart\" does that."))) : null,
    ];
  }

  function footer(w) {
    const page = w.page;
    const last = lastPage();
    const left = page > 0 ? kit.button(L("Zurück", "Back"), { key: "setup/back", icon: "back", onClick: () => go(page - 1) }) : kit.button(L("Überspringen", "Skip"), { key: "setup/skip", onClick: skip });
    let right;
    if (page === 0) right = kit.button(L("Los geht's", "Let's go"), { kind: "gold", key: "setup/next", onClick: () => go(1) });
    else if (page < last && w.view && w.view.steps[page - 1].state === "ask")
      right = kit.button(L("Später entscheiden", "Decide later"), { key: "setup/next", onClick: () => (w.view.steps[page - 1].choice.value === null ? pick(w.view.steps[page - 1], "later") : null, go(page + 1)) });
    else if (page < last) right = kit.button(page === last - 1 ? L("Zur Übersicht", "To the summary") : L("Weiter", "Next"), { kind: "primary", key: "setup/next", disabled: !w.view, onClick: () => go(page + 1) });
    else {
      const restart = restartNeeded() || (w.view && w.view.summary.restartNeeded);
      right = kit.button(restart ? L("Neu starten und loslegen", "Restart and start") : L("Loslegen", "Start"), { kind: "gold", key: "setup/start", onClick: () => finish(!!restart) });
    }
    return h("div", { class: "su-foot" }, left, h("span", { class: "grow" }), right);
  }

  // ---------------------------------------------------------------- what is off until somebody wants it (extras.js)

  let extrasUp = false;
  /** one short list of switches, the same window in all three menus @param {any[]} items */
  async function extras(items) {
    if (extrasUp || !core) return;
    extrasUp = true;
    const ids = items.map((x) => x.id);
    const on = {};
    const before = {};
    const v = (await voices()) || {};
    const gift = ids.includes("goal-explosion") ? await core.invoke("goal-explosions", "view").catch(() => null) : null;
    // (a part of BoostHub that is switched off has nothing to switch on; the explosion only for whom it belongs to)
    const have = new Set(((await pluginList()) || []).filter((p) => p.enabled).map((p) => p.id));
    const list = items.filter((x) => have.has((x.set ? x.set[0] : x.call)[0]) && (x.id !== "goal-explosion" || (gift && gift.have)));
    for (const x of list) on[x.id] = before[x.id] = x.set ? core.settings.get(x.set[0][0], x.set[0][1]) === x.set[0][2] : !!(gift && gift.on);
    on.names = before.names = !!(v.installed || v.loading);
    if (!list.length) return void ((extrasUp = false), ctx.invoke("extrasAsked", { ids }).catch(() => {}));
    const o = ctx.ui.overlay({
      kind: "wide",
      className: "su-extras",
      title: L("Was möchtest du einschalten?", "What would you like to switch on?"),
      text: L("Du kannst es jederzeit ändern: Einstellungen → Setup.", "You can change it at any time: Settings → Setup."),
      render(body) {
        const box = h("div", { class: "su-ex" });
        body.append(box);
        const line = (id, title, text, sub, fixed) =>
          h(
            "button",
            {
              type: "button",
              class: ["su-ex-row", sub && "sub", on[id] && "on"],
              role: "switch",
              "aria-checked": String(!!on[id]),
              "data-focus-key": "setup/extra/" + id,
              disabled: fixed ? true : null,
              onclick: () => {
                on[id] = !on[id];
                paint(id);
              },
            },
            h("span", { class: "su-ex-t" }, h("b", null, ctx.t(title)), h("span", null, text)),
            h("span", { class: ["rlc-toggle", on[id] && "on"], "aria-hidden": "true" })
          );
        function paint(/** @type {string} */ at) {
          box.replaceChildren(
            ...list.flatMap((x) => [
              line(x.id, x.title, ctx.t(x.text)),
              x.more && on[x.id] ? line(x.more.id, x.more.title, v.installed ? ctx.t(x.more.have) : ctx.t(x.more.text, { n: v.mb || 115 }), true, !!v.installed) : null,
            ]).filter(Boolean)
          );
          const b = at && box.querySelector(`[data-focus-key="setup/extra/${at}"]`);
          if (b) b.focus();
        }
        paint("");
      },
      buttons: [{ label: L("Fertig", "Done"), kind: "primary" }],
      // back is the same as "Done": what was switched is switched
      async onClose() {
        extrasUp = false;
        ctx.invoke("extrasAsked", { ids }).catch(() => {});
        try {
          for (const x of list) {
            if (on[x.id] === before[x.id]) continue;
            for (const [plugin, key, yes, no] of x.set || []) if ((on[x.id] ? yes : no) !== null) await core.settings.set(plugin, key, on[x.id] ? yes : no);
            if (x.call) await core.invoke(x.call[0], x.call[1], { [x.call[2]]: on[x.id] });
          }
          if (on.casters && on.names && !before.names) {
            const r = await core.invoke("commentator", "voiceInstall");
            if (r && r.toast) ctx.ui.toast(r.toast, "ok");
          }
        } catch (e) {
          ctx.ui.toast(errText(e), "error");
        }
      },
    });
    return o;
  }
  ctx.on("extras", async () => {
    const r = await ctx.invoke("extras").catch(() => null);
    if (r) extras(r.list);
  });
  /** asked once, when nothing else is on the screen: after the setup, the question about the menu and a match */
  async function askExtras() {
    const free = () => {
      const w = core.ingame && core.ingame.where ? core.ingame.where() : null;
      const o = core.shell && core.shell.overlays;
      return !wiz && !(o && o.open) && !(w && (w.busy || w.wait));
    };
    for (;;) {
      const r = await ctx.invoke("extras").catch(() => null);
      if (!r) return;
      const s = r.ask.length ? null : await ctx.invoke("status").catch(() => null);
      if (!r.ask.length && (!s || s.done)) return;
      const c = core.game && core.game.get ? (core.game.get("S") || {}).career : null;
      if (r.ask.length && free() && !(c && c.pendingMatch != null)) return void extras(r.list.filter((x) => r.ask.includes(x.id)));
      await new Promise((done) => setTimeout(done, 1500));
    }
  }

  // ---------------------------------------------------------------- when it opens

  ctx.events.on("core:ui-ready", () => setTimeout(() => askExtras().catch((e) => ctx.log.warn("the switches:", errText(e))), 2500));

  // the settings page's "Run setup again" (main pushes "open")
  ctx.on("open", () => open());
  // the settings page's "Uninstall BoostHub" (main pushes "uninstall"): what happens to the saves, then main starts it
  ctx.on("uninstall", async () => {
    const pick = await ctx.ui.choice({
      kicker: L("Einstellungen", "Settings"),
      title: L("BoostHub deinstallieren?", "Uninstall BoostHub?"),
      text: L(
        "BoostHub schliesst sich und wird von diesem PC entfernt: die Spielkopie, BoostHub, deine Plugins, die Verknüpfung auf dem Desktop und das BakkesMod-Plugin. Ein Fenster zeigt, was passiert. RL Career Hub, seine eigenen Spielstände, Rocket League und BakkesMod bleiben.",
        "BoostHub closes and is removed from this PC: the game copy, BoostHub, your plugins, the desktop shortcut and the BakkesMod plugin. A window shows what happens. RL Career Hub, its own saves, Rocket League and BakkesMod stay."
      ),
      options: [
        {
          label: L("Deinstallieren, Spielstände behalten", "Uninstall, keep my saves"),
          hint: L("Eine Kopie deiner BoostHub-Karrieren und Einstellungen kommt nach Dokumente\\RLC BoostHub backup …", "A copy of your BoostHub careers and settings goes to Documents\\RLC BoostHub backup …"),
          value: "keep",
          kind: "danger",
        },
        {
          label: L("Deinstallieren, alles löschen", "Uninstall, delete everything"),
          hint: L("Auch deine BoostHub-Karrieren sind danach weg.", "Your BoostHub careers are gone too."),
          value: "delete",
          kind: "danger",
        },
        { label: L("Abbrechen", "Cancel"), value: null },
      ],
    });
    if (pick !== "keep" && pick !== "delete") return;
    try {
      await ctx.invoke("uninstallNow", { saves: pick });
    } catch (e) {
      ctx.ui.toast(String((e && e.message) || e), "error");
    }
  });
  // Rocket League got an update BakkesMod does not know yet: say so once, before a match fails without a reason
  ctx.events.on("core:ui-ready", () => {
    setTimeout(() => {
      ctx
        .invoke("versionCheck")
        .then((r) => {
          if (!r || r.ok || r.told || !ctx.ui.notify) return;
          ctx.ui.notify({
            kicker: L("Rocket League", "Rocket League"),
            title: L("Rocket League hat ein Update bekommen", "Rocket League got an update"),
            text: L(
              "BakkesMod kennt diese Version noch nicht. Bis BakkesMod sein Update hat, kommen Matches aus dem Hub nicht richtig in Gang. Öffne BakkesMod und lass es aktualisieren; nach grossen Updates dauert das manchmal ein paar Stunden.",
              "BakkesMod does not know this version yet. Until BakkesMod has its update, matches from the hub do not start properly. Open BakkesMod and let it update; after big updates this sometimes takes a few hours."
            ),
            kind: "bad",
            action: { label: L("Details", "Details"), run: () => open() },
            timeout: 30000,
          });
        })
        .catch(() => {});
    }, 4000);
  });
  // the first start: once the core's window is up, before the main menu is used
  ctx.events.on("core:ui-ready", () => {
    ctx
      .invoke("status")
      .then((s) => {
        if (s && !s.done) open(true);
      })
      .catch((e) => ctx.log.warn("setup status:", errText(e)));
  });
  // while something is copied or loaded the open wizard shows how far it is
  const onItsWay = () => !!(wiz && wiz.view && !wiz.busy && !wiz.working && wiz.view.steps.some((s) => s.state === "work"));
  ctx.on("progress", () => wiz && !wiz.busy && look(false));
  async function quiet() {
    const v = await ctx.invoke("look", { refresh: false, ...(await facts()) }).catch(() => null);
    if (wiz && v && !wiz.working) (wiz.view = v), draw();
  }
  // what was left for later, said at a few starts
  ctx.events.on("core:ui-ready", () => {
    setTimeout(async () => {
      const r = wiz ? null : await ctx.invoke("reminder").catch(() => null);
      if (!r || !r.open || !r.open.length || !ctx.ui.notify) return;
      ctx.ui.notify({
        kicker: L("Einrichtung", "Setup"),
        title: L("Da ist noch etwas offen", "Something is still open"),
        text: `${r.open.map((k) => ctx.t(NAMES[k] || k)).join(", ")}. ${ctx.t(L("Das ist noch nicht installiert, weil du später entscheiden wolltest.", "This is not installed yet, because you wanted to decide later."))}`,
        action: { label: L("Einrichtung öffnen", "Open the setup"), run: () => open() },
        timeout: 20000,
      });
    }, 9000);
  });
  // for tests and other window code: open / close by hand
  globalThis.__rlcSetup = { open, close, isOpen: () => !!wiz };
};

const CSS = `
/* what is off until somebody wants it (extras.js): one line each, the whole line is the switch */
.su-ex { display: grid; gap: 10px; padding-top: 6px; }
.su-ex-row { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 18px; width: 100%; padding: 14px 18px; text-align: left; border-radius: var(--rlc-radius);
  border: 1px solid var(--rlc-line-2); background: rgba(255,255,255,.03); color: var(--rlc-text); font: inherit; cursor: pointer; }
.su-ex-row.sub { margin-left: 34px; width: calc(100% - 34px); }
.su-ex-row:hover, .su-ex-row.gp-focus { border-color: var(--rlc-gold); } .su-ex-row:disabled { opacity: .7; cursor: default; }
.su-ex-t { display: grid; gap: 3px; min-width: 0; } .su-ex-t b { font-size: 17px; } .su-ex-t span { color: var(--rlc-text-dim); font-size: 14px; line-height: 1.4; }
.su-ex-row .rlc-toggle { pointer-events: none; }
/* in the menu people read it from a sofa: nothing under 16 points (ingame/PAGES.md) */
:host-context(html.rlc-ingame) .su-ex-t b { font-size: 19px; } :host-context(html.rlc-ingame) .su-ex-t span { font-size: 16.5px; line-height: 1.35; } :host-context(html.rlc-ingame) .su-ex-row { padding: 12px 18px; }
/* the whole window, above the core's frame; the button bar (always on top) keeps its strip at the bottom */
.su-ov .rlc-ov-body { padding: 0; overflow: hidden; height: calc(100vh - var(--rlc-ui-bottom, 0px)); }
.su-host { height: 100%; }
.su-root { display: grid; grid-template-columns: minmax(230px, 290px) 1fr; height: 100%;
  background: radial-gradient(1100px 650px at 75% -10%, rgba(229,180,83,.07), transparent 60%), var(--rlc-bg); }
.su-rail { display: flex; flex-direction: column; gap: 4px; padding: 32px 16px 24px; border-right: 1px solid var(--rlc-line);
  background: var(--rlc-bg-2); overflow: auto; }
.su-brand { display: grid; gap: 3px; padding: 0 12px 22px; }
.su-brand b { font-size: 20px; font-weight: 800; }
.su-brand span { color: var(--rlc-gold); font-size: 11.5px; font-weight: 750; letter-spacing: .14em; text-transform: uppercase; }
.su-step { display: flex; align-items: center; gap: 12px; width: 100%; padding: 9px 12px; border-radius: var(--rlc-radius-sm); border: 1px solid transparent;
  background: none; color: var(--rlc-text-dim); font: 600 14px var(--rlc-font); text-align: left; cursor: pointer; transition: color var(--rlc-speed), border-color var(--rlc-speed); }
.su-step:hover, .su-step.gp-focus { color: var(--rlc-text); border-color: var(--rlc-line-2); }
.su-step.on { color: var(--rlc-text); background: rgba(229,180,83,.12); border-color: transparent; box-shadow: inset 3px 0 0 var(--rlc-gold); }
.su-step:disabled { opacity: .45; cursor: default; }
.su-dot { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; border: 1px solid var(--rlc-line-2);
  color: var(--rlc-text-faint); font: 700 11px var(--rlc-font-num); }
.su-dot.ok { border-color: transparent; background: rgba(79,200,131,.16); color: var(--rlc-ok); }
.su-dot.fix { border-color: transparent; background: var(--rlc-gold-soft); color: var(--rlc-gold-2); }
.su-dot.you { border-color: transparent; background: rgba(232,102,95,.16); color: var(--rlc-bad); }
.su-col { display: flex; flex-direction: column; min-width: 0; height: 100%; }
.su-main { flex: 1; min-height: 0; overflow: auto; padding: 40px 56px 24px; }
.su-in { max-width: 880px; }
.su-kicker { color: var(--rlc-gold); font-size: 13px; font-weight: 650; letter-spacing: .28em; text-transform: uppercase; }
.su-title { margin: 6px 0 0; font-size: clamp(36px, 4.6vh, 50px); font-weight: 800; letter-spacing: -.02em; line-height: 1.05; text-shadow: 0 2px 18px rgba(0,0,0,.6); }
.su-head { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-top: 14px; font-size: 16px; font-weight: 600; }
.su-what { margin: 16px 0 22px; max-width: 780px; color: var(--rlc-text-dim); font-size: 15.5px; line-height: 1.6; }
.su-small { color: var(--rlc-text-faint); font-size: 13.5px; }
.su-path { font-family: var(--rlc-font-num); font-size: 13px; word-break: break-all; }
.su-list .rlc-row .label span { white-space: pre-line; }
.su-note { margin-top: 12px; padding: 12px 16px; border-radius: var(--rlc-radius-sm); border: 1px solid var(--rlc-line); background: var(--rlc-surface);
  font-size: 14px; line-height: 1.55; white-space: pre-line; }
.su-note.ok { border-color: rgba(79,200,131,.35); box-shadow: inset 3px 0 0 var(--rlc-ok); }
.su-note.warn { border-color: rgba(229,180,83,.35); box-shadow: inset 3px 0 0 var(--rlc-gold); }
.su-note.bad { border-color: rgba(232,102,95,.4); box-shadow: inset 3px 0 0 var(--rlc-bad); }
.su-rows { display: grid; grid-template-columns: 150px 1fr; gap: 12px 20px; margin: 0; font-size: 15px; line-height: 1.5; } .su-rows dt { color: var(--rlc-text-dim); } .su-rows dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.su-pick { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; margin-top: 18px; }
.su-opt { display: flex; align-items: center; gap: 14px; padding: 16px 18px; border-radius: var(--rlc-radius-sm); border: 1.5px solid var(--rlc-line-2); background: var(--rlc-surface); color: var(--rlc-text); font: 650 16px var(--rlc-font); text-align: left; cursor: pointer; }
.su-opt i { flex: none; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; border: 1.5px solid var(--rlc-line-2); font: 700 13px var(--rlc-font-num); }
.su-opt:hover, .su-opt.gp-focus { border-color: var(--rlc-gold); }
.su-opt.on { border-color: var(--rlc-gold); background: var(--rlc-gold-soft); } .su-opt.on i { border-color: transparent; background: var(--rlc-gold); color: #14100a; }
.su-opt:disabled { opacity: .5; cursor: default; }
.su-bar { height: 8px; margin: 6px 0 14px; border-radius: 4px; background: var(--rlc-line); overflow: hidden; } .su-bar i { display: block; height: 100%; background: var(--rlc-gold); }
.su-dot.ask { border-color: var(--rlc-gold); color: var(--rlc-gold); } .su-dot.work { border-color: transparent; background: var(--rlc-gold-soft); color: var(--rlc-gold-2); }
.su-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 20px; }
.su-blocked { color: var(--rlc-text-dim); font-size: 13.5px; }
.su-busy { display: flex; align-items: center; gap: 12px; margin: -6px 0 18px; color: var(--rlc-text-dim); font-size: 14px; }
.su-spin { width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--rlc-line-2); border-top-color: var(--rlc-gold); animation: su-spin .8s linear infinite; }
.su-foot { display: flex; align-items: center; gap: 10px; padding: 16px 56px 22px; border-top: 1px solid var(--rlc-line); background: var(--rlc-bg-2); }
.su-foot .grow { flex: 1; }
@keyframes su-spin { to { transform: rotate(360deg); } }
:host(.lite) .su-spin { animation: none; }
:host(.lite) .su-root { background: var(--rlc-bg); }
:host(.lite) .su-step { transition: none; }
`;
