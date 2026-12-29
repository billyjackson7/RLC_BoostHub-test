"use strict";

/**
 * Clips (window): an editor laid out like one on a PC. Left the clips (by kind, newest first), in the middle the monitor,
 * on the right what can be set, and under all of it the timeline of the montage. Everything stands on the page at once and
 * only the clips scroll: a player with hundreds of them never has to go back up to see the one he started.
 *
 * What the timeline holds is a project (project.js); it is saved while it is worked on. A click shows a clip in the monitor,
 * a double click (or "Big") opens it over the whole screen.
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const kit = ctx.ui.kit;
  const P = ctx.clipProject || (typeof require === "function" ? require("./project") : null);
  const L = (de, en) => ({ de, en });
  const t = (x, vars) => ctx.t(x, vars);
  const TAB = "clips.main";

  let cache = null;
  /** the montage that is being made (project.js); null until the first look */
  let pro = null;
  /** what the monitor shows: { id } a clip, { item } a place on the timeline, { montage } a film, or null */
  let shown = null;
  let part = "clips";
  let filter = "all";
  let busy = false;
  let scrolled = 0; // where the list of clips stood
  /** the page while it is there: its places, drawn one by one */
  let E = /** @type {any} */ (null);
  const opts = { title: "", size: 0, fps: 0, slow: true, cinema: true, sound: false, music: "" }; // (the menu's own page)

  const clipOf = (id) => (cache ? cache.clips.find((c) => c.id === id) || null : null);
  async function load() {
    try {
      const v = await ctx.invoke("view");
      cache = v && v.ok ? v : null;
    } catch (e) {
      ctx.log.warn("clips view failed:", e);
    }
    if (cache) pro = P.normalise(pro || cache.project, clipOf);
    if (shown && ((shown.id && !clipOf(shown.id)) || (shown.item != null && !pro.items[shown.item]))) shown = null;
    return cache;
  }
  let saving = 0;
  /** the project changed: kept a moment later, so that dragging does not write a hundred times */
  function keep() {
    clearTimeout(saving);
    saving = setTimeout(() => ctx.invoke("project", { project: pro }).catch(() => {}), 500);
  }
  const again = () => load().then(() => E && E.root.isConnected && drawAll());
  async function act(name, p, ok) {
    if (busy) return null;
    busy = true;
    let r = null;
    try {
      r = await ctx.invoke(name, p);
      if (!r || !r.ok) ctx.ui.toast((r && r.error) || t(L("Das hat nicht geklappt.", "That did not work.")), "error");
      else if (ok) ctx.ui.toast(ok(r));
    } catch (e) {
      ctx.ui.toast(e.message, "error");
    }
    busy = false;
    await again();
    return r;
  }
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const fine = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
  const nameOf = (c) => [c.name, c.player].filter(Boolean).join(" · ");
  const lineOf = (c) => [c.match, c.score ? `${c.score[0]}:${c.score[1]}` : "", mmss(c.dur)].filter(Boolean).join(" · ");
  const lenOf = (it) => (clipOf(it.id) ? P.lengthOf(clipOf(it.id), it, pro.slow, cache.rules) : 0);
  const least = () => (pro.format === "tall" ? 1 : cache.limits.min);

  // ------------------------------------------------------------------ the player: a clip can lie in two pieces

  /** plays the pieces one after the other and starts again at the end; o.next: what comes at the end instead */
  function player(parts, o = {}) {
    const v = h("video", { class: "cl-video", "data-focus-key": "cl/video", tabindex: "0", playsinline: "", onclick: () => (v.paused ? v.play().catch(() => {}) : v.pause()) });
    v.volume = 0.7;
    let i = -1;
    const go = (n, to) => {
      const p = parts[n];
      const same = i >= 0 && parts[i].src === p.src;
      i = n;
      const from = () => {
        // its page went while it was still loading: started now, it would be heard with nothing on the screen to stop it
        if (!v.isConnected) return;
        try {
          v.currentTime = to == null ? p.in || 0 : to;
        } catch (e) {
          /* not ready yet: it starts at its beginning */
        }
        if (o.play !== false) v.play().catch(() => {});
      };
      if (same) return from();
      v.onloadedmetadata = from;
      v.src = p.src;
    };
    v.addEventListener("timeupdate", () => {
      const p = parts[i];
      if (p && p.out && v.currentTime >= p.out) step();
    });
    const step = () => (o.next && i === parts.length - 1 ? o.next() : go((i + 1) % parts.length));
    v.addEventListener("ended", () => parts[0].out && step());
    /** seconds of the whole clip, across its pieces: where it is, and to somewhere */
    v.clipTime = () => parts.slice(0, i).reduce((a, p) => a + (p.out - p.in), 0) + Math.max(0, v.currentTime - (parts[i].in || 0));
    v.clipSeek = (s) => {
      let at = 0;
      for (let n = 0; n < parts.length; n++) {
        const len = parts[n].out == null ? Infinity : parts[n].out - parts[n].in;
        if (s < at + len || n === parts.length - 1) {
          const to = (parts[n].in || 0) + Math.min(len - 0.05, Math.max(0, s - at));
          if (n === i) v.currentTime = to;
          else go(n, to);
          return;
        }
        at += len;
      }
    };
    v.addEventListener("error", () => o.failed && o.failed());
    go(0);
    return v;
  }

  // ------------------------------------------------------------------ big, over the whole screen

  /**
   * One film after the other, big. list: [{ parts, title, sub, text?, zoom?, look? }]; loop: a single clip goes round, a
   * montage goes on to its next scene.
   */
  function big(list, at = 0, loop = true) {
    let i = at;
    const stage = h("div", { class: ["cl-big", pro && pro.format === "tall" && !loop && "tall"] });
    const show = (n) => {
      stage.querySelectorAll("video").forEach((v) => (v.pause(), v.removeAttribute("src")));
      i = (n + list.length) % list.length;
      const x = list[i];
      const v = player(x.parts, loop ? {} : { next: () => (i < list.length - 1 ? show(i + 1) : ov.close()) });
      if (x.look) v.style.filter = x.look;
      if (x.zoom > 1) v.style.transform = `scale(${x.zoom})`;
      stage.replaceChildren(
        h("div", { class: "cl-bigv" }, v, h("div", { class: "cl-cap" }, h("b", null, x.text || x.title), h("span", null, x.sub))),
        h("div", { class: "cl-bigb" },
          list.length > 1 ? kit.button(L("Zurück", "Previous"), { small: true, key: "cl/big/prev", onClick: () => show(i - 1) }) : null,
          kit.button(L("Pause", "Pause"), { small: true, key: "cl/big/play", onClick: () => (v.paused ? v.play().catch(() => {}) : v.pause()) }),
          list.length > 1 ? kit.button(L("Weiter", "Next"), { small: true, key: "cl/big/next", kind: "primary", onClick: () => show(i + 1) }) : null,
          h("span", { class: "cl-of" }, list.length > 1 ? `${i + 1} / ${list.length}` : ""))
      );
    };
    // the small one falls silent
    if (E) E.monitor.querySelectorAll("video").forEach((v) => v.pause());
    const ov = ctx.ui.overlay({ kind: "full", className: "cl-ov", dismiss: true, render: (body) => (body.append(h("style", null, CSS), stage), show(at)), onClose: () => stage.querySelectorAll("video").forEach((v) => (v.pause(), v.removeAttribute("src"))) });
    return ov;
  }
  const filmOf = (c) => ({ parts: c.parts, title: nameOf(c), sub: lineOf(c) });
  /** the montage as it will be, without its title and its end */
  function preview() {
    const list = pro.items.filter((it) => clipOf(it.id)).map((it) => ({ ...filmOf(clipOf(it.id)), parts: P.take(clipOf(it.id), it).parts, text: it.text, zoom: it.zoom, look: P.FILTER[pro.look] }));
    if (list.length) big(list, 0, false);
  }

  // ------------------------------------------------------------------ the places of the page

  const seen = () => cache.clips.filter(P.FILTERS[filter] || P.FILTERS.all);
  const pick = (next) => {
    shown = next;
    drawMonitor();
    drawProps();
    E.bin.querySelectorAll(".cl-tile").forEach((x) => x.classList.toggle("on", !!shown && x.dataset.id === shown.id));
    E.time.querySelectorAll(".cl-item").forEach((x, i) => x.classList.toggle("on", !!shown && shown.item === i));
  };
  const add = (c) => {
    if (pro.items.length >= cache.limits.max) return ctx.ui.toast(t(L("Höchstens {n} Clips.", "{n} clips at most."), { n: cache.limits.max }), "info");
    pro.items.push(P.item({ id: c.id }, c));
    changed();
  };
  /** the timeline changed: only it and the numbers on the clips are drawn anew, the monitor plays on */
  function changed() {
    keep();
    drawTime();
    drawProps();
    E.bin.querySelectorAll(".cl-tile").forEach((x) => count(x));
  }
  const count = (tile) => {
    const n = pro.items.filter((it) => it.id === tile.dataset.id).length;
    const b = tile.querySelector(".cl-pick");
    b.classList.toggle("on", n > 0);
    b.textContent = n > 1 ? "×" + n : n ? "✓" : "+";
  };

  function drawTop() {
    const v = cache;
    const state = !v.available ? L("Die Aufnahme geht nur im Hub selbst.", "Recording only works in the hub itself.") : v.recording ? L("Die Aufnahme läuft.", "Recording.") : v.on ? L("An: Das nächste Match wird aufgenommen.", "On: the next match is recorded.") : L("Aus: Es wird nichts aufgenommen.", "Off: nothing is recorded.");
    const kinds = [["all", L("Tore, Paraden, Zerstörungen", "Goals, saves, demolitions")], ["both", L("Tore und Paraden", "Goals and saves")], ["goals", L("Nur Tore", "Only goals")], ["saves", L("Nur Paraden", "Only saves")]];
    E.top.replaceChildren(
      h("span", { class: ["cl-dot", v.recording && "on"] }),
      h("div", { class: "cl-t" }, h("b", null, t(L("Matches aufnehmen", "Record matches"))), h("small", { class: v.problem ? "cl-bad" : "" }, v.problem || t(state))),
      kit.toggle({ value: v.on, key: "cl/on", label: L("Aufnahme", "Recording"), disabled: !v.available, onChange: (on) => act("record", { on }) }),
      kit.select({ value: v.kinds || "all", key: "cl/kinds", options: kinds.map(([value, label]) => ({ value, label: t(label) })), onChange: (x) => act("kinds", { kinds: x }) }),
      h("small", { class: "cl-room" }, t(L("{a} von {b} GB · {h}p, {f} Bilder{s}", "{a} of {b} GB · {h}p, {f} fps{s}"), { a: v.used, b: v.maxGB, h: v.quality.h, f: v.quality.fps, s: v.sound ? t(L(", mit Ton", ", with sound")) : "" })),
      kit.button(L("Replays öffnen", "Open replays"), { small: true, kind: "ghost", key: "cl/replays", onClick: () => act("replays") })
    );
  }

  function tile(c) {
    const el = h("div", { class: ["cl-tile", shown && shown.id === c.id && "on"], "data-id": c.id },
      h("button", { class: "cl-pic", "data-focus-key": `cl/c/${c.id}`, onclick: () => pick({ id: c.id }), ondblclick: () => big(seen().map(filmOf), seen().indexOf(c)), style: c.thumb ? { backgroundImage: `url("${c.thumb}")` } : null, "aria-label": `${c.name} ${lineOf(c)}` },
        c.star ? h("span", { class: "cl-star" }, "★") : null, h("span", { class: "cl-len num" }, mmss(c.dur))),
      h("button", { class: "cl-pick", "data-focus-key": `cl/p/${c.id}`, title: t(L("In die Montage", "Into the montage")), onclick: () => add(c) }),
      h("div", { class: "cl-t" }, h("b", null, nameOf(c)), h("small", null, [c.match, c.date].filter(Boolean).join(" · "))));
    count(el);
    return el;
  }
  function drawBin() {
    const v = cache;
    const chip = (id, label, n) => h("button", { class: ["cl-chip", (part === "films" ? id === "films" : id === filter) && "on"], "data-focus-key": "cl/f/" + id, onclick: () => ((part = id === "films" ? "films" : "clips"), id !== "films" && (filter = id), (scrolled = 0), drawBin()) }, t(label), " ", h("span", null, n));
    const n = (id) => v.clips.filter(P.FILTERS[id]).length;
    const chips = h("div", { class: "cl-chips" }, chip("all", L("Alle", "All"), v.clips.length), chip("goal", L("Tore", "Goals"), n("goal")), chip("save", L("Paraden", "Saves"), n("save")), chip("demo", L("Zerstörungen", "Demolitions"), n("demo")), chip("star", L("Markiert", "Marked"), n("star")), chip("films", L("Fertige Filme", "Finished films"), v.montages.length));
    const list = h("div", { class: "cl-scroll", onscroll: () => (scrolled = list.scrollTop) });
    if (part === "films") list.append(films(v));
    else if (!v.clips.length) list.append(kit.empty({ icon: "play", title: L("Noch keine Clips", "No clips yet"), text: v.on ? L("Spiel ein Match des Hubs in Rocket League: Deine Tore und Paraden landen hier.", "Play a match of the hub in Rocket League: your goals and saves land here.") : L("Schalte oben die Aufnahme ein und spiel ein Match.", "Switch the recording on above and play a match.") }));
    else list.append(h("div", { class: "cl-grid" }, seen().map(tile)));
    ctx.dom.keepFocus(E.bin, () => E.bin.replaceChildren(chips, list));
    list.scrollTop = scrolled;
  }
  function films(v) {
    if (!v.montages.length) return kit.empty({ size: "inline", text: L("Noch keine Montage.", "No montage yet.") });
    return kit.list(v.montages.map((m) => kit.row({ title: m.title, text: m.there ? `${mmss(m.seconds)} · ${m.mb} MB · ${m.made.slice(0, 10)}` : t(L("Die Datei wurde verschoben oder gelöscht.", "The file was moved or deleted.")), key: `cl/m/${m.id}`, disabled: !m.there, onClick: () => pick({ montage: m.id }) })));
  }

  function drawMonitor() {
    const el = E.monitor;
    el.querySelectorAll("video").forEach((x) => (x.pause(), x.removeAttribute("src")));
    clearInterval(E.clock);
    const film = shown && shown.montage ? cache.montages.find((m) => m.id === shown.montage && m.there) : null;
    const it = shown && shown.item != null ? pro.items[shown.item] : null;
    const c = film ? null : clipOf(it ? it.id : shown && shown.id);
    if (!film && !c) return void el.replaceChildren(h("div", { class: "cl-screen" }, h("p", null, t(L("Wähle einen Clip aus, um ihn anzuschauen.", "Choose a clip to watch it.")))));
    const v = player(film ? [{ src: film.src }] : c.parts);
    v.classList.add("cl-mon");
    const dur = film ? film.seconds : c.dur;
    const zoom = () => {
      const now = shown && shown.item != null ? pro.items[shown.item] : null;
      v.style.filter = now ? P.FILTER[pro.look] : "";
      v.style.transform = now && now.zoom > 1 ? `scale(${now.zoom})` : "";
    };
    zoom();
    E.zoom = zoom;
    const head = h("i", { class: "cl-head" });
    const range = h("i", { class: "cl-range" });
    const clock = h("span", { class: "num" }, "0:00.0");
    const seekTo = (e) => {
      const r = bar.getBoundingClientRect();
      const s = Math.max(0, Math.min(dur, ((e.clientX - r.left) / r.width) * dur));
      film ? (v.currentTime = s) : v.clipSeek(s);
    };
    const bar = h("div", { class: "cl-bar", onpointerdown: (e) => (bar.setPointerCapture && bar.setPointerCapture(e.pointerId), (E.drag = true), seekTo(e)), onpointermove: (e) => E.drag && seekTo(e), onpointerup: () => (E.drag = false) }, range, c && c.peak ? h("i", { class: "cl-peak", style: { left: (c.peak / dur) * 100 + "%" } }) : null, head);
    const now = () => (film ? v.currentTime : v.clipTime());
    const paint = () => {
      if (!v.isConnected) return clearInterval(E.clock);
      const s = now();
      const cur = shown && shown.item != null ? pro.items[shown.item] : null;
      head.style.left = Math.min(100, (s / Math.max(0.1, dur)) * 100) + "%";
      clock.textContent = `${fine(s)} / ${fine(dur)}`;
      range.style.left = cur ? (cur.in / dur) * 100 + "%" : "0";
      range.style.width = cur ? (((cur.out == null ? dur : cur.out) - cur.in) / dur) * 100 + "%" : "100%";
      // a scene of the timeline goes round inside its own cut
      if (cur && !E.drag && (s > (cur.out == null ? dur : cur.out) + 0.05 || s < cur.in - 0.3)) v.clipSeek(cur.in);
    };
    E.clock = setInterval(paint, 80);
    E.now = now;
    const trim = (k) => () => {
      const cur = pro.items[shown.item];
      const next = P.item({ ...cur, [k]: now() }, c);
      Object.assign(cur, next);
      changed();
    };
    el.replaceChildren(
      h("div", { class: "cl-screen", ondblclick: () => big([film ? { parts: [{ src: film.src }], title: film.title, sub: film.file } : filmOf(c)]) }, v),
      bar,
      h("div", { class: "cl-ctl" },
        kit.button(L("Abspielen / Pause", "Play / pause"), { small: true, key: "cl/play", onClick: () => (v.paused ? v.play().catch(() => {}) : v.pause()) }), clock,
        it ? [kit.button(L("Anfang hier", "Start here"), { small: true, key: "cl/in", onClick: trim("in") }), kit.button(L("Ende hier", "End here"), { small: true, key: "cl/out", onClick: trim("out") })] : null,
        h("span", { class: "cl-gap" }),
        kit.button(L("Gross ansehen", "Watch big"), { small: true, key: "cl/big", kind: "primary", onClick: () => big([film ? { parts: [{ src: film.src }], title: film.title, sub: film.file } : filmOf(c)]) }))
    );
  }

  function drawProps() {
    const v = cache;
    const field = (label, el) => h("label", { class: "cl-field" }, h("span", null, t(label)), el);
    const pickOne = (key, label, options, value, set) => field(label, kit.select({ value: String(value), options: options.map(([val, text]) => ({ value: String(val), label: text })), key, onChange: (x) => (set(x), changed(), E.zoom && E.zoom()) }));
    const flip = (key, label, k) => field(label, kit.toggle({ value: pro[k], key, label, onChange: (x) => ((pro[k] = x), changed()) }));
    const it = shown && shown.item != null ? pro.items[shown.item] : null;
    const c = shown && shown.id ? clipOf(shown.id) : null;
    const film = shown && shown.montage ? v.montages.find((m) => m.id === shown.montage && m.there) : null;
    /** @type {any[]} */ const top = [];
    if (it && clipOf(it.id)) {
      const cl = clipOf(it.id);
      top.push(h("h4", null, t(L("Szene {n}", "Scene {n}"), { n: shown.item + 1 })), h("p", { class: "cl-hint" }, `${fine(it.in)} – ${fine(it.out == null ? cl.dur : it.out)}`),
        field(L("Text", "Text"), kit.input({ value: it.text, placeholder: nameOf(cl), maxLength: 60, key: "cl/text", onInput: (x) => ((it.text = x), keep()) })),
        pickOne("cl/zoom", L("Zoom", "Zoom"), [1, 1.15, 1.3, 1.5, 1.75, 2].map((z) => [z, Math.round(z * 100) + " %"]), it.zoom, (x) => (it.zoom = Number(x))),
        pickOne("cl/slow1", L("Zeitlupe", "Slow motion"), [["", t(L("Wie die Montage", "As the montage"))], ["1", t(L("An", "On"))], ["0", t(L("Aus", "Off"))]], it.slow == null ? "" : it.slow ? "1" : "0", (x) => (it.slow = x === "" ? null : x === "1")),
        h("div", { class: "cl-act" },
          kit.button("◀", { small: true, key: "cl/left", title: t(L("Früher", "Earlier")), disabled: !shown.item, onClick: () => ((pro.items = P.move(pro.items, shown.item, -1)), (shown = { item: shown.item - 1 }), changed()) }),
          kit.button("▶", { small: true, key: "cl/right", title: t(L("Später", "Later")), disabled: shown.item >= pro.items.length - 1, onClick: () => ((pro.items = P.move(pro.items, shown.item, 1)), (shown = { item: shown.item + 1 }), changed()) }),
          kit.button(L("Ganzer Clip", "Whole clip"), { small: true, key: "cl/whole", onClick: () => (Object.assign(it, { in: 0, out: cl.dur }), changed()) }),
          kit.button(L("Entfernen", "Remove"), { small: true, kind: "ghost", key: "cl/cut", onClick: () => (pro.items.splice(shown.item, 1), (shown = null), changed(), drawMonitor()) })));
    } else if (c)
      top.push(h("h4", null, nameOf(c)), h("p", { class: "cl-hint" }, [lineOf(c), c.event, c.date].filter(Boolean).join(" · ")),
        h("div", { class: "cl-act" }, kit.button(L("In die Montage", "Into the montage"), { small: true, kind: "primary", key: "cl/add", onClick: () => add(c) }),
          kit.button(c.star ? L("Markierung weg", "Unmark") : L("Markieren", "Mark"), { small: true, key: "cl/star", title: t(L("Markierte Clips werden nie von selbst gelöscht.", "Marked clips are never deleted by themselves.")), onClick: () => act("star", { id: c.id }) }),
          kit.button(L("Löschen", "Delete"), { small: true, kind: "ghost", key: "cl/del", onClick: async () => {
            if (await kit.confirm({ title: L("Clip löschen?", "Delete the clip?"), text: L("Er ist dann weg.", "It is gone then."), yes: L("Löschen", "Delete"), danger: true })) (shown = null), act("delete", { id: c.id }, () => t(L("Gelöscht", "Deleted")));
          } })));
    else if (film) top.push(h("h4", null, film.title), h("p", { class: "cl-hint" }, film.file), h("div", { class: "cl-act" }, kit.button(L("Im Ordner zeigen", "Show in folder"), { small: true, key: "cl/show", onClick: () => act("folder", { id: film.id }) })));
    ctx.dom.keepFocus(E.props, () =>
      E.props.replaceChildren(
        ...top,
        h("h4", null, t(L("Montage", "Montage"))),
        pickOne("cl/format", L("Format", "Format"), [["wide", t(L("Quer, 16:9", "Wide, 16:9"))], ["tall", t(L("Hochkant, 9:16", "Upright, 9:16"))]], pro.format, (x) => (pro.format = x)),
        pickOne("cl/look", L("Farben", "Colours"), [["none", t(L("Wie im Spiel", "As in the game"))], ["vivid", t(L("Kräftig", "Vivid"))], ["warm", t(L("Warm", "Warm"))], ["cold", t(L("Kühl", "Cold"))], ["film", t(L("Kino", "Cinema"))], ["mono", t(L("Schwarzweiss", "Black and white"))]], pro.look, (x) => (pro.look = x)),
        pickOne("cl/music", L("Musik", "Music"), [["", t(L("Keine", "None"))], ...v.music.map((m) => [m.id, m.title])], pro.music, (x) => (pro.music = x)),
        pickOne("cl/size", L("Auflösung", "Resolution"), [[0, t(L("Automatisch ({n}p)", "Automatic ({n}p)"), { n: v.auto.size })], ...v.sizes.map((s) => [s, s === 2160 ? "4K" : `${s}p`])], pro.size, (x) => (pro.size = Number(x))),
        pickOne("cl/fps", L("Bilder pro Sekunde", "Frames per second"), [[0, t(L("Automatisch ({n})", "Automatic ({n})"), { n: v.auto.fps })], ...v.rates.map((r) => [r, String(r)])], pro.fps, (x) => (pro.fps = Number(x))),
        flip("cl/slow", L("Zeitlupe im besten Moment", "Slow motion at the best moment"), "slow"),
        pro.format === "tall" ? null : flip("cl/cinema", L("Kinoformat", "Cinema picture"), "cinema"),
        v.sound ? flip("cl/sound", L("Ton der Clips", "Sound of the clips"), "sound") : null
      )
    );
  }

  function drawTime() {
    const v = cache;
    const total = pro.items.reduce((a, it) => a + lenOf(it), 0);
    const ready = pro.items.length >= least();
    const item = (it, i) => {
      const c = clipOf(it.id);
      return h("button", { class: ["cl-item", shown && shown.item === i && "on"], "data-focus-key": "cl/i/" + i, draggable: "true", style: { flexGrow: 0, width: Math.max(92, lenOf(it) * 15) + "px", ...(c && c.thumb ? { backgroundImage: `linear-gradient(rgba(10,12,18,.15), rgba(10,12,18,.78)), url("${c.thumb}")` } : {}) },
        onclick: () => pick({ item: i }), ondblclick: () => preview(),
        ondragstart: (e) => ((E.from = i), e.dataTransfer && e.dataTransfer.setData("text/plain", String(i))), ondragover: (e) => e.preventDefault(),
        ondrop: (e) => (e.preventDefault(), E.from != null && E.from !== i && ((pro.items = P.move(pro.items, E.from, i - E.from)), (shown = { item: i }), (E.from = null), changed())) },
        h("b", null, it.text || (c ? c.name : "?")), h("small", { class: "num" }, mmss(lenOf(it))));
    };
    const track = h("div", { class: "cl-track" }, pro.items.length ? pro.items.map(item) : h("p", { class: "cl-hint" }, t(L("Deine Montage ist leer. Drück bei einem Clip auf +, oder lass die besten auswählen.", "Your montage is empty. Press + on a clip, or have the best chosen."))));
    const was = E.time.querySelector(".cl-track");
    const left = was ? was.scrollLeft : 0;
    const song = v.music.find((m) => m.id === pro.music);
    ctx.dom.keepFocus(E.time, () =>
      E.time.replaceChildren(
        h("div", { class: "cl-line" },
          kit.input({ value: pro.title, placeholder: L("Meine besten Szenen", "My best plays"), maxLength: 60, key: "cl/title", onInput: (x) => ((pro.title = x), keep()) }),
          h("span", { class: "cl-sum" }, t(L("{n} Szenen · {s}", "{n} scenes · {s}"), { n: pro.items.length, s: mmss(total) })),
          h("span", { class: "cl-gap" }),
          v.job
            ? [h("div", { class: "cl-job" }, h("small", null, `${v.job.title} · ${Math.round(v.job.p * 100)} %`), kit.progress(v.job.p)), kit.button(L("Abbrechen", "Cancel"), { small: true, kind: "ghost", key: "cl/cancel", onClick: () => act("cancel", {}) })]
            : [kit.button(L("Beste auswählen", "Choose the best"), { small: true, key: "cl/best", disabled: v.clips.length < v.limits.min, onClick: () => ((pro.items = v.best.map((id) => P.item({ id }, clipOf(id)))), (shown = null), changed()) }),
              pro.items.length ? kit.button(L("Leeren", "Clear"), { small: true, kind: "ghost", key: "cl/clear", onClick: () => ((pro.items = []), (shown = null), changed(), drawMonitor()) }) : null,
              kit.button(L("Vorschau", "Preview"), { small: true, key: "cl/preview", disabled: !pro.items.length, onClick: preview }),
              kit.button(L("Montage schneiden", "Cut the montage"), { small: true, kind: ready ? "gold" : "", key: "cl/make", disabled: busy || !ready || !v.available, title: ready ? t(L("Sie kommt nach {f}.", "It goes to {f}."), { f: v.folder }) : t(L("Wähle mit + mindestens {n} Clips.", "Choose at least {n} clips with +."), { n: least() }), onClick: () => act("montage", { ...pro, clips: pro.items.map((x) => x.id) }, (r) => t(L("Wird geschnitten, etwa {s}", "Being cut, about {s}"), { s: mmss(r.length) })) })]),
        track,
        h("div", { class: ["cl-song", !song && "none"] }, "♪ ", song ? song.title : t(L("Keine Musik", "No music")))
      )
    );
    E.time.querySelector(".cl-track").scrollLeft = left;
  }
  function drawAll() {
    drawTop();
    drawBin();
    drawTime();
    drawProps();
    // a film that plays goes on: only what is gone is taken off the monitor
    const key = shown ? JSON.stringify(shown) : "";
    if (E.key !== key || !E.monitor.firstChild) drawMonitor();
    E.key = key;
  }

  ctx.ui.addTab({
    id: TAB,
    section: "career",
    order: 42,
    title: L("Clips", "Clips"),
    pageTitle: L("Clips und Montagen", "Clips and montages"),
    subtitle: L("Szenen aus Rocket League, als Video auf deinem PC.", "Scenes from Rocket League, as a video on your PC."),
    render(el) {
      const div = (cls) => h("div", { class: cls });
      const mine = (E = { top: div("cl-top"), bin: div("cl-bin"), monitor: div("cl-monitor"), props: div("cl-props"), time: div("cl-time"), clock: 0, key: "" });
      mine.root = h("div", { class: "cl-ed" }, mine.top, mine.bin, mine.monitor, mine.props, mine.time);
      el.append(mine.root);
      if (cache && pro) drawAll();
      else mine.bin.append(kit.empty({ size: "inline", text: L("Lädt …", "Loading …") }));
      load().then((v) => v && E === mine && mine.root.isConnected && drawAll());
      // as high as what is left of the window: the page itself never scrolls
      const fit = () => {
        let box = mine.root.parentElement;
        while (box && !/(auto|scroll|hidden)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
        const r = mine.root.getBoundingClientRect();
        if (!r.width) return;
        const by = r.width / mine.root.offsetWidth || 1; // (a page can be drawn bigger as a whole)
        const b = box ? box.getBoundingClientRect() : { top: 0 };
        const high = box ? Math.min(box.clientHeight * (b.width / (box.offsetWidth || b.width) || 1), window.innerHeight - b.top) : window.innerHeight;
        const top = r.top - b.top + (box ? box.scrollTop : 0);
        mine.root.style.height = Math.round(Math.max(560, (high - top - 26) / by)) + "px";
      };
      const eye = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
      if (eye) eye.observe(el);
      if (typeof requestAnimationFrame === "function" && typeof getComputedStyle === "function") requestAnimationFrame(fit), window.addEventListener("resize", fit);
      // a film that plays on behind another page would be heard
      return () => {
        clearInterval(mine.clock);
        if (eye) eye.disconnect();
        if (typeof window !== "undefined" && window.removeEventListener) window.removeEventListener("resize", fit);
        mine.root.querySelectorAll("video").forEach((x) => (x.pause(), x.removeAttribute("src")));
      };
    },
  });

  ctx.on("changed", (m) => {
    const last = m && m.last;
    if (last) {
      if (last.ok) ctx.ui.notify({ kicker: t(L("Clips", "Clips")), title: t(L("Deine Montage ist fertig", "Your montage is ready")), text: last.title, action: { label: t(L("Ansehen", "Watch")), run: () => ((part = "films"), (shown = { montage: last.id }), ctx.ui.select(TAB)) } });
      else ctx.ui.toast(last.error, "error");
    }
    if (!E || !E.root.isConnected) return void (cache = null);
    // while a film is cut, only the progress moves
    if (m && m.job && cache && cache.job) return void ((cache.job.p = m.job.p), drawTime());
    again();
  });

  ctx.ui.addStyle(CSS);
  // the menu inside Rocket League draws it its own way
  if (typeof RLC !== "undefined") RLC.clips = { view: () => ctx.invoke("view"), call: (name, p) => ctx.invoke(name, p), player, mmss, lineOf, opts, big: (list, at) => big(list, at) };
};

const CSS = `
.cl-ed { display: grid; grid-template: auto minmax(0, 1fr) auto / minmax(270px, 1.05fr) minmax(360px, 1.5fr) 262px; grid-template-areas: "top top top" "bin mon props" "time time time"; gap: 12px; min-height: 560px; font-size: 14px; }
.cl-top { grid-area: top; display: flex; align-items: center; gap: 14px; padding: 10px 16px; } .cl-bin { grid-area: bin; } .cl-monitor { grid-area: mon; } .cl-props { grid-area: props; } .cl-time { grid-area: time; }
.cl-top, .cl-bin, .cl-monitor, .cl-props, .cl-time { min-width: 0; min-height: 0; border-radius: 10px; background: var(--rlc-surface, #1d1e24); border: 1px solid var(--rlc-line); }
.cl-dot { width: 11px; height: 11px; border-radius: 50%; background: var(--rlc-text-faint); flex: none; } .cl-dot.on { background: #e5484d; box-shadow: 0 0 0 4px rgba(229,72,77,.22); }
.cl-top .cl-t { flex: 1; align-items: flex-start; } .cl-top > :not(.cl-t) { flex: none; } .cl-top :is(select, .rlc-select) { width: 236px !important; } .cl-room { color: var(--rlc-text-faint); font-size: 12.5px; }
.cl-t { min-width: 0; display: flex; flex-direction: column; gap: 1px; } .cl-t b { font-size: 13.5px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cl-t small { color: var(--rlc-text-dim); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cl-bad { color: var(--rlc-bad) !important; white-space: normal !important; }
.cl-bin { display: flex; flex-direction: column; } .cl-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 12px; border-bottom: 1px solid var(--rlc-line); }
.cl-chip { padding: 5px 11px; border-radius: 7px; border: 1px solid transparent; background: rgba(255,255,255,.06); color: var(--rlc-text-dim); font: 600 12.5px var(--rlc-font); cursor: pointer; } .cl-chip span { opacity: .6; } .cl-chip.on { background: var(--rlc-gold); color: #fff; } .cl-chip:focus-visible, .cl-chip.gp-focus { outline: 2px solid var(--rlc-gold); outline-offset: 2px; }
.cl-scroll { flex: 1; min-height: 0; overflow: auto; padding: 12px; } .cl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
.cl-tile { position: relative; display: flex; flex-direction: column; gap: 6px; padding: 5px 5px 7px; border-radius: 9px; border: 1px solid transparent; content-visibility: auto; contain-intrinsic-size: auto 142px; } .cl-tile:hover { background: rgba(255,255,255,.05); } .cl-tile.on { border-color: var(--rlc-gold); background: var(--rlc-gold-soft); }
.cl-pic { position: relative; aspect-ratio: 16 / 9; width: 100%; padding: 0; border: 0; border-radius: 6px; background: #14161d center / cover no-repeat; cursor: pointer; } .cl-pic:focus-visible, .cl-pic.gp-focus, .cl-item:focus-visible, .cl-item.gp-focus { outline: 2px solid var(--rlc-gold); outline-offset: 2px; }
.cl-len { position: absolute; right: 5px; bottom: 5px; padding: 1px 5px; border-radius: 4px; background: rgba(0,0,0,.75); color: #fff; font-size: 11.5px; } .cl-star { position: absolute; left: 7px; top: 4px; color: #ffc65c; font-size: 15px; text-shadow: 0 1px 3px #000; }
.cl-pick { position: absolute; right: 10px; top: 10px; min-width: 27px; height: 27px; padding: 0 6px; border-radius: 7px; border: 1px solid rgba(255,255,255,.4); background: rgba(0,0,0,.65); color: #fff; font: 700 14px var(--rlc-font-num); cursor: pointer; } .cl-pick.on { background: var(--rlc-gold); border-color: var(--rlc-gold); }
.cl-monitor { display: flex; flex-direction: column; overflow: hidden; background: #0c0d11; } .cl-screen { flex: 1; min-height: 0; display: grid; place-items: center; overflow: hidden; color: var(--rlc-text-faint); } .cl-video { width: 100%; aspect-ratio: 16 / 9; background: #000; } .cl-video.cl-mon { width: 100%; height: 100%; aspect-ratio: auto; object-fit: contain; }
.cl-bar { position: relative; flex: none; height: 16px; margin: 8px 14px 0; border-radius: 4px; background: #24262e; cursor: pointer; touch-action: none; } .cl-bar i { position: absolute; top: 0; bottom: 0; } .cl-range { background: var(--rlc-gold-soft); border: solid var(--rlc-gold); border-width: 0 3px; border-radius: 4px; box-sizing: border-box; } .cl-peak { width: 2px; background: #ffc65c; } .cl-head { width: 2px; margin-left: -1px; top: -4px !important; bottom: -4px !important; background: #fff; }
.cl-ctl { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; padding: 10px 14px 12px; } .cl-ctl .num { min-width: 118px; color: var(--rlc-text-dim); } .cl-gap { flex: 1; }
.cl-props { padding: 4px 14px 14px; overflow: auto; } .cl-props h4 { margin: 14px 0 8px; font-size: 14.5px; } .cl-field { display: grid; gap: 5px; margin: 0 0 10px; font-size: 12.5px; color: var(--rlc-text-dim); } .cl-field > :last-child { max-width: 100%; } .cl-field:has(.rlc-toggle) { grid-template-columns: 1fr auto; align-items: center; } .cl-act { display: flex; flex-wrap: wrap; gap: 7px; margin: 4px 0 8px; }
.cl-time { display: grid; gap: 10px; padding: 12px 14px; } .cl-line { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; } .cl-line { flex-wrap: nowrap !important; } .cl-line > :first-child, .cl-line input { width: 230px !important; min-width: 120px; } .cl-line > * { flex: none; } .cl-line > .cl-gap { flex: 1; } .cl-sum { color: var(--rlc-text-dim); } .cl-job { width: 210px; } .cl-job small { color: var(--rlc-text-dim); }
.cl-track { display: flex; gap: 4px; min-height: 74px; padding: 6px; border-radius: 8px; background: #101116; overflow-x: auto; align-items: stretch; } .cl-track > p { margin: auto 8px; }
.cl-item { flex: none; display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-start; padding: 6px 8px; border: 2px solid transparent; border-radius: 6px; background: #2b3350 center / cover; color: #fff; text-align: left; cursor: grab; overflow: hidden; font: inherit; } .cl-item b { font-size: 12.5px; white-space: nowrap; } .cl-item small { font-size: 11.5px; opacity: .85; } .cl-item.on { border-color: var(--rlc-gold); }
.cl-song { padding: 4px 10px; border-radius: 6px; background: #24483a; color: #aee5c6; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cl-song.none { background: #1b1d24; color: var(--rlc-text-faint); }
.cl-hint { margin: 0 0 10px; color: var(--rlc-text-faint); font-size: 12.5px; line-height: 1.45; overflow-wrap: anywhere; }
.cl-ed .rlc-btn { min-height: 32px !important; height: auto !important; padding: 5px 12px !important; font-size: 13px !important; letter-spacing: 0 !important; text-transform: none !important; } .cl-ed :is(select, input:not([type=checkbox]), .rlc-select, .rlc-input) { min-height: 34px !important; height: 34px !important; font-size: 13px !important; }
.cl-ov .rlc-ov-body { padding: 0; height: 100vh; } .cl-big { position: fixed; inset: 0; display: grid; grid-template-rows: minmax(0, 1fr) auto; background: #000; } .cl-bigv { position: relative; min-height: 0; display: grid; place-items: center; overflow: hidden; } .cl-big .cl-video { width: 100%; height: 100%; aspect-ratio: auto; object-fit: contain; } .cl-big.tall .cl-bigv { justify-self: center; height: 100%; aspect-ratio: 9 / 16; } .cl-big.tall .cl-video { object-fit: cover; }
.cl-cap { position: absolute; left: 4%; bottom: 6%; padding: 12px 22px; border-left: 5px solid #e5b453; background: rgba(7,8,12,.6); color: #fff; } .cl-cap b { display: block; font-size: 25px; } .cl-cap span { opacity: .8; font-size: 15px; } .cl-bigb { display: flex; justify-content: center; align-items: center; gap: 12px; padding: 14px; background: #0c0d11; } .cl-of { color: #aab; min-width: 50px; }
@media (max-width: 1180px) { .cl-ed { grid-template-columns: minmax(220px, 1fr) minmax(300px, 1.3fr) 226px; } }
`;
