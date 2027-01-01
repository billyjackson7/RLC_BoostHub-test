// @ts-check
"use strict";
// The montage editor's page in the Studio: what was kept in the game, what became of it, and the way into the editor.
module.exports = function activate(/** @type {any} */ ctx) {
  const { h } = ctx.dom;
  const kit = ctx.ui.kit;
  const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
  const t = (/** @type {any} */ x, /** @type {any} */ v) => ctx.t(x, v);
  const TAB = "montage.main";

  async function act(name, q, ok) {
    try {
      const r = await ctx.invoke(name, q || {});
      if (!r || !r.ok) throw new Error((r && r.error) || t(L("Das hat nicht geklappt.", "That did not work.")));
      if (ok) ctx.ui.toast(t(ok), "success");
      return r;
    } catch (e) {
      ctx.ui.toast(e.message, "error");
      return null;
    }
  }
  const when = (ms) => new Date(ms).toLocaleString(ctx.i18n && ctx.i18n.lang ? ctx.i18n.lang() : undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  function render(el) {
    const root = h("div", { class: "mo-page" });
    el.append(root);
    /** the film that plays, a file */
    let film = null;
    /** the clip whose name is being typed, and what is looked for */
    let naming = null;
    let find = "";
    /** the film's own element: it stays while the page around it is drawn, only another film is another one @type {any} */
    let screen = null;
    const filmBox = (/** @type {any} */ x) => {
      if (!screen || screen.src !== x.src) {
        quiet();
        screen = { src: x.src, name: h("b", null, x.name), v: h("video", { src: x.src, controls: "", preload: "metadata", playsinline: "" }) };
        screen.el = h("div", { class: "mo-film" }, screen.v, screen.name);
      }
      screen.name.textContent = x.name;
      return screen.el;
    };
    const quiet = () => root.querySelectorAll("video").forEach((/** @type {any} */ v) => (v.pause(), v.removeAttribute("src")));
    const open = (file) => act("open", file ? { file } : {}, L("Schau in Rocket League: der Editor öffnet sich.", "Look at Rocket League: the editor opens."));
    async function drop(x) {
      const yes = await kit.confirm({ title: L("In den Papierkorb?", "Into the recycle bin?"), text: { de: x.name, en: x.name }, yes: L("Löschen", "Delete"), danger: true });
      if (yes && (await act("remove", { file: x.file }))) draw();
    }
    const row = (x, key, sub, label) =>
      h("div", { class: "mo-row" }, h("span", { class: "mo-ico" }, ctx.icon(key === "p" ? "edit" : "play", 20)), h("span", { class: "mo-name" }, h("b", null, x.name), h("small", null, sub)),
        kit.button(label, { small: true, kind: "primary", key: `mo/${key}/${x.name}`, onClick: () => open(x.file) }), kit.button(L("Löschen", "Delete"), { small: true, kind: "ghost", key: `mo/${key}x/${x.name}`, onClick: () => drop(x) }));

    /** a clip: its name is a field after a press on the pen; #tags in it are found like any word */
    const clip = (x) => {
      const sub = [x.part ? t(x.part.where === "freeplay" ? L("Freeplay", "Free play") : L("Match", "Match")) : null, x.part ? `${Math.round(x.part.to - x.part.from)} s` : null, when(x.at)].filter(Boolean).join(" · ");
      const el = row(x, "c", sub, L("Bearbeiten", "Edit"));
      if (naming === x.file) {
        const done = async (/** @type {string} */ name) => {
          if (naming !== x.file) return;
          naming = null;
          if (name !== x.name) await act("rename", { file: x.file, name });
          void draw();
        };
        const field = h("input", { class: "mo-input", value: x.name, maxlength: 100, placeholder: t(L("Name, gern mit #Tags", "Name, #tags if you like")), "data-focus-key": `mo/name/${x.file}`, onkeydown: (/** @type {any} */ e) => (e.key === "Enter" ? (e.preventDefault(), done(field.value)) : e.key === "Escape" ? (e.preventDefault(), e.stopPropagation(), done(x.name)) : null), onblur: () => done(field.value) });
        el.querySelector(".mo-name").replaceChildren(field, h("small", null, sub));
      } else {
        el.insertBefore(kit.button(L("Umbenennen", "Rename"), { small: true, kind: "ghost", key: `mo/cn/${x.file}`, onClick: () => ((naming = x.file), draw().then(() => { const f = /** @type {any} */ (root.querySelector(".mo-row .mo-input")); if (f) f.focus(), f.select(); })) }), el.lastChild);
        el.classList.add("four");
      }
      return el;
    };
    const fits = (x) => !find.trim() || `${x.name} ${x.file}`.toLowerCase().includes(find.trim().toLowerCase());

    async function draw() {
      const v = await ctx.invoke("view").catch(() => null);
      if (!root.isConnected) return;
      if (!v || !v.ok) return void root.replaceChildren(kit.empty({ size: "inline", text: L("Das konnte gerade nicht geladen werden.", "This could not be loaded right now.") }));
      // (a film that was just made does not push away the one that is being watched)
      const now = v.films.find((x) => x.file === film) || (screen && !screen.v.paused && v.films.find((x) => x.src === screen.src)) || v.films[0] || null;
      const state = !v.bm ? L("BakkesMod wurde nicht gefunden.", "BakkesMod was not found.") : !v.ready ? L("Der Editor wird beim nächsten Start von Rocket League eingerichtet.", "The editor is set up with the next start of Rocket League.") : !v.game ? L("Öffne Rocket League, dann geht es los.", "Open Rocket League and off you go.") : null;
      if (!now) quiet(), (screen = null);
      // (taken off the page for a moment, a film stops: it goes on where it was)
      const runs = !!(screen && now && screen.src === now.src && !screen.v.paused);
      const clips = h("div", { class: "mo-list" }, v.clips.filter(fits).map(clip));
      const put = () =>
        root.replaceChildren(
          h("div", { class: "mo-top" },
            h("div", { class: "mo-lead" }, h("h2", null, t(L("Montage-Editor", "Montage editor"))), h("p", null, t(L("Schneide deine Replays direkt in Rocket League: andere Welten hinter dem Auto, Text, Kamera, Musik. Am Ende hast du ein fertiges Video.", "Cut your replays right inside Rocket League: other worlds behind the car, words, camera, music. In the end you have a finished video."))),
              state ? h("p", { class: "mo-state" }, t(state)) : null,
              h("div", { class: "mo-acts" }, kit.button(L("Editor öffnen", "Open the editor"), { kind: "primary", key: "mo/open", onClick: () => open(null) }), kit.button(L("Musik-Ordner", "Music folder"), { key: "mo/music", onClick: () => act("folder", { which: "Music" }) }), kit.button(L("Bilder-Ordner", "Pictures folder"), { key: "mo/pics", onClick: () => act("folder", { which: "Pictures" }) })),
              v.key ? h("p", { class: "mo-key" }, h("kbd", null, v.key), " ", t(L("im Freeplay oder im Match: Die letzten {n} Sekunden landen hier.", "in free play or a match: the last {n} seconds land here."), { n: v.seconds })) : null),
            now ? filmBox(now) : null),
          h("div", { class: "mo-cols" },
            h("section", null, h("h3", null, t(L("Clips", "Clips"))), v.clips.length > 1 ? h("input", { class: "mo-input", type: "search", value: find, placeholder: t(L("Suchen: Name oder #Tag", "Search: name or #tag")), "data-focus-key": "mo/find", oninput: (/** @type {any} */ e) => ((find = e.target.value), clips.replaceChildren(...v.clips.filter(fits).map(clip))) }) : null,
              v.clips.length ? clips : kit.empty({ size: "inline", text: L("Noch keine Clips. Drück die Taste nach einer guten Szene.", "No clips yet. Press the key after a good scene.") })),
            h("section", null, h("h3", null, t(L("Projekte", "Projects"))), v.projects.length ? v.projects.map((x) => row(x, "p", when(x.at), L("Weiter", "Go on"))) : kit.empty({ size: "inline", text: L("Noch kein Projekt.", "No project yet.") }),
              h("h3", null, t(L("Fertige Filme", "Finished films"))),
              v.films.length ? v.films.map((x) => h("button", { class: "mo-row film" + (now && x.file === now.file ? " on" : ""), "data-focus-key": "mo/f/" + x.name, onclick: () => ((film = x.file), draw()) }, h("span", { class: "mo-ico" }, ctx.icon("play", 20)), h("span", { class: "mo-name" }, h("b", null, x.name), h("small", null, `${when(x.at)} · ${x.mb} MB`)))) : kit.empty({ size: "inline", text: L("Noch kein Film.", "No film yet.") }),
              v.films.length ? kit.button(L("Ordner öffnen", "Open the folder"), { small: true, key: "mo/folder", onClick: () => act("folder", { which: "Films" }) }) : null))
        );
      if (ctx.dom.keepFocus) ctx.dom.keepFocus(root, put);
      else put();
      if (runs && screen.v.paused) Promise.resolve(screen.v.play()).catch(() => {});
    }
    void draw();
    const timer = /** @type {any} */ (setInterval(() => root.isConnected && !document.hidden && !naming && ![...root.querySelectorAll("video")].some((/** @type {any} */ v) => !v.paused) && void draw(), 15000));
    if (timer && timer.unref) timer.unref();
    // (refresh: the hub draws its page anew around it, this one only fills in what is new)
    return Object.assign(() => (clearInterval(timer), quiet()), { refresh: () => root.isConnected && (naming || void draw(), true) });
  }

  // the same look as the editor in the game (bakkesmod/montage/kit.h) and the clips' page (clips/ui.js)
  const CSS = `.mo-page { --mo-back: #08090c; --mo-panel: #15181e; --rlc-gold: #e5b453; --rlc-gold-2: #f2cf83; --rlc-gold-ink: #1c1406; --rlc-gold-soft: rgba(229,180,83,.14); display: grid; gap: 8px; padding: 8px; border-radius: 14px; background: var(--mo-back); color: #f0f1f4; } .mo-page h2 { margin: 0; font-size: 28px; } .mo-page h3 { margin: 0 0 6px; font-size: 15.5px; font-weight: 650; } .mo-page p { margin: 0; line-height: 1.5; opacity: .82; }
.mo-top { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 34px; align-items: center; padding: 22px 24px; border-radius: 12px; background: var(--mo-panel); } .mo-lead { display: grid; gap: 14px; max-width: 640px; } .mo-acts { display: flex; flex-wrap: wrap; gap: 8px; } .mo-state { color: var(--rlc-gold); opacity: 1 !important; }
.mo-key kbd { padding: 3px 10px; border-radius: 6px; background: rgba(255,255,255,.12); font: 700 14px inherit; font-family: inherit; } .mo-film { display: grid; gap: 8px; justify-items: center; } .mo-film video { max-height: min(40vh, 380px); max-width: 520px; border-radius: 8px; background: #000; } .mo-film b { font-size: 14px; font-weight: 600; opacity: .8; }
.mo-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(330px, 1fr)); gap: 8px; } .mo-cols section { display: grid; gap: 4px; align-content: start; padding: 16px 14px 14px; border-radius: 12px; background: var(--mo-panel); } .mo-cols h3 { padding: 0 6px; } .mo-cols h3:not(:first-child) { margin-top: 16px; }
.mo-row { display: grid; grid-template-columns: 36px minmax(0, 1fr) auto auto; gap: 12px; align-items: center; padding: 8px 10px 8px 8px; border: 0; border-radius: 9px; background: transparent; color: inherit; font: inherit; text-align: left; } .mo-row:hover { background: rgba(255,255,255,.055); } .mo-row.film { cursor: pointer; } .mo-row.film.on { background: var(--rlc-gold-soft); } .mo-row.film.on .mo-ico { background: var(--rlc-gold); color: var(--rlc-gold-ink); } .mo-ico { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 8px; background: #22262e; color: #b9bec9; }
.mo-row.four { grid-template-columns: 36px minmax(0, 1fr) auto auto auto; } .mo-list { display: grid; gap: 4px; } .mo-input { width: 100%; box-sizing: border-box; padding: 8px 12px; border: 1px solid rgba(255,255,255,.1); border-radius: 8px; background: #0e1014; color: inherit; font: inherit; } .mo-input:focus { outline: none; border-color: var(--rlc-gold); }
.mo-page .rlc-btn { border-radius: 9px !important; } .mo-name { min-width: 0; } .mo-name b, .mo-name small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .mo-name b { font-weight: 600; } .mo-name small { opacity: .6; }`;
  // (the hub's own way: every menu puts its colours on it)
  ctx.ui.addStyle(CSS);

  ctx.ui.addTab({ id: TAB, section: "career", order: 47, title: L("Montage-Editor", "Montage editor"), render });
};
