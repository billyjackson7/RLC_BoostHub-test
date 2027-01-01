"use strict";

/**
 * Clips (window): an editor laid out like one on a PC, and like the montage editor inside Rocket League
 * (bakkesmod/montage): the project at the top, left the clips (by kind, newest first), in the middle the monitor, on the
 * right what can be set, and under all of it the timeline with the film and its music. Everything stands on the page at once
 * and only the clips scroll: a player with hundreds of them never has to go back up to see the one he started.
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
  let find = "";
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
    if (cache && past.at < 0) remember();
    if (shown && ((shown.id && !clipOf(shown.id)) || (shown.item != null && !pro.items[shown.item]))) shown = null;
    return cache;
  }
  let saving = 0;
  /** what the montage was, for a step back and forth again */
  const past = { all: /** @type {string[]} */ ([]), at: -1 };
  function remember() {
    if (!pro) return;
    const now = JSON.stringify(pro);
    if (past.all[past.at] === now) return;
    past.all = past.all.slice(Math.max(0, past.at - 48), past.at + 1).concat(now);
    past.at = past.all.length - 1;
    if (E && E.undo) E.undo();
  }
  /** the project changed: kept a moment later, so that dragging does not write a hundred times */
  function keep() {
    clearTimeout(saving);
    saving = setTimeout(() => (remember(), ctx.invoke("project", { project: pro }).catch(() => {})), 500);
    const timer = /** @type {any} */ (saving);
    if (timer && timer.unref) timer.unref();
  }
  function step(by) {
    remember();
    const to = past.at + by;
    if (to < 0 || to >= past.all.length) return;
    past.at = to;
    pro = P.normalise(JSON.parse(past.all[to]), clipOf);
    if (shown && shown.item != null && !pro.items[shown.item]) shown = null;
    clearTimeout(saving);
    void ctx.invoke("project", { project: pro }).catch(() => {});
    drawAll();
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
  const nameOf = (c) => c.own || [c.name, c.player].filter(Boolean).join(" · ");
  const lineOf = (c) => [c.match, c.score ? `${c.score[0]}:${c.score[1]}` : "", mmss(c.dur)].filter(Boolean).join(" · ");
  const lenOf = (it) => (clipOf(it.id) ? P.lengthOf(clipOf(it.id), it, pro.slow, cache.rules) : 0);
  /** the same icons as in the montage editor in the game (bakkesmod/montage/kit.cpp): lines on 24 x 24, drawn by us */
  const DRAWN = {
    film: "M5.8 5h12.4a2.6 2.6 0 0 1 2.6 2.6v8.8a2.6 2.6 0 0 1-2.6 2.6H5.8a2.6 2.6 0 0 1-2.6-2.6V7.600A2.6 2.6 0 0 1 5.8 5ZM7.5 5v14M16.5 5v14M3.5 9.700h4M3.5 14.300h4M16.5 9.700h4M16.5 14.300h4",
    cut: "M4 7h5v10H4ZM15 7h5v10h-5ZM12 3.5v17",
    undo: "M8.5 13.5 4 9l4.500-4.500M4 9h10q6 0 6 5.250t-6 5.250h-3.500",
    redo: "M15.5 13.5 20 9l-4.500-4.500M20 9H10q-6 0-6 5.250t6 5.250h3.500",
    export: "M12 15.200V4M7.600 8.400 12 4l4.400 4.400M4.500 14.500v5.100h15v-5.100",
    in: "M11.500 5h-5v14h5M10.500 12h8M15.500 9l3 3-3 3",
    out: "M12.500 5h5v14h-5M13.500 12h-8M8.500 9l-3 3 3 3",
    full: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
    left: "M14.700 6.500 9.200 12l5.500 5.500",
    right: "M9.300 6.500 14.800 12l-5.500 5.500",
    whole: "M3.800 6v12M20.200 6v12M7.500 12h9M10 9.300 7.300 12l2.700 2.700M14 9.300l2.700 2.700-2.700 2.700",
    music: "M9 17.500V5.600l10-2v11.900M6.500 20a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5ZM16.500 18a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5ZM9 9.400l10-2",
    folder: "M3.500 18.800V5.200h6l2 2.600h9v11Z",
    best: "M10 4q1 7 7.500 8-6.500 1-7.500 8-1-7-7.500-8Q9 11 10 4ZM18.300 3.600V8M16.100 5.800h4.400",
    nearer: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM15.300 15.300l5.200 5.200M10.500 7.700v5.600M7.700 10.500h5.600",
    further: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM15.300 15.300l5.200 5.200M7.700 10.500h5.600",
  };
  function ico(name, size = 18) {
    if (!DRAWN[name]) return ctx.icon(name, size);
    const el = ctx.icon("plus", size);
    const path = el.firstChild;
    if (path && path.setAttribute) path.setAttribute("d", DRAWN[name]);
    return el;
  }
  /** a button that is only an icon: its name comes as a hint */
  const tool = (key, name, title, onclick, off = false) => h("button", { class: "cl-tool", "data-focus-key": key, title: t(title), "aria-label": t(title), disabled: off, onclick }, ico(name, 19));
  /** seconds of the montage as points of the page: the zoom of the timeline */
  let scale = 15;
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

  const fits = (c) => !find.trim() || [nameOf(c), c.player, c.match, c.event, c.date].join(" ").toLowerCase().includes(find.trim().toLowerCase());
  const seen = () => cache.clips.filter(P.FILTERS[filter] || P.FILTERS.all).filter(fits);
  const pick = (next) => {
    shown = next;
    drawMonitor();
    drawProps();
    E.bin.querySelectorAll(".cl-tile").forEach((x) => x.classList.toggle("on", !!shown && x.dataset.id === shown.id));
    E.time.querySelectorAll(".cl-item").forEach((x, i) => x.classList.toggle("on", !!shown && shown.item === i));
    place();
  };
  const add = (c, at = pro.items.length) => {
    if (pro.items.length >= cache.limits.max) return ctx.ui.toast(t(L("Höchstens {n} Clips.", "{n} clips at most."), { n: cache.limits.max }), "info");
    pro.items.splice(at, 0, P.item({ id: c.id }, c));
    if (shown && shown.item != null && shown.item >= at) shown = { item: shown.item + 1 };
    changed();
  };
  /** the timeline changed: only it and the numbers on the clips are drawn anew, the monitor plays on */
  function changed() {
    keep();
    drawTop();
    drawTime();
    drawProps();
    if (E.key !== keyOf()) drawMonitor(); // (another scene is chosen now, or none)
    E.bin.querySelectorAll(".cl-tile").forEach((x) => count(x));
  }
  const count = (tile) => {
    const n = pro.items.filter((it) => it.id === tile.dataset.id).length;
    const b = tile.querySelector(".cl-pick");
    b.classList.toggle("on", n > 0);
    b.textContent = n > 1 ? "×" + n : n ? "✓" : "+";
  };

  /** the project: its name, how long it is, and what becomes of it */
  function drawTop() {
    const v = cache;
    const total = pro.items.reduce((a, it) => a + lenOf(it), 0);
    const ready = pro.items.length >= least();
    const undo = tool("cl/undo", "undo", L("Rückgängig", "Undo"), () => step(-1));
    const redo = tool("cl/redo", "redo", L("Wiederholen", "Redo"), () => step(1));
    E.undo = () => ((undo.disabled = past.at < 1), (redo.disabled = past.at >= past.all.length - 1));
    E.undo();
    ctx.dom.keepFocus(E.top, () =>
      E.top.replaceChildren(
        h("span", { class: "cl-sign" }, ico("cut", 20)),
        kit.input({ value: pro.title, placeholder: L("Meine besten Szenen", "My best plays"), maxLength: 60, key: "cl/title", onInput: (x) => ((pro.title = x), keep()) }),
        undo, redo,
        h("span", { class: "cl-sum" }, t(L("{n} Szenen · {s}", "{n} scenes · {s}"), { n: pro.items.length, s: mmss(total) })),
        h("span", { class: "cl-gap" }),
        ...(v.job
          ? [h("div", { class: "cl-job" }, h("small", null, `${v.job.title} · ${Math.round(v.job.p * 100)} %`), kit.progress(v.job.p)), kit.button(L("Abbrechen", "Cancel"), { small: true, kind: "ghost", key: "cl/cancel", onClick: () => act("cancel", {}) })]
          : [kit.button(L("Beste auswählen", "Choose the best"), { small: true, kind: "ghost", icon: ico("best"), key: "cl/best", disabled: v.clips.length < v.limits.min, onClick: () => ((pro.items = v.best.map((id) => P.item({ id }, clipOf(id)))), (shown = null), changed()) }),
            pro.items.length ? kit.button(L("Leeren", "Clear"), { small: true, kind: "ghost", icon: ico("trash"), key: "cl/clear", onClick: () => ((pro.items = []), (shown = null), changed(), drawMonitor()) }) : null,
            kit.button(L("Vorschau", "Preview"), { small: true, icon: ico("play"), key: "cl/preview", disabled: !pro.items.length, onClick: preview }),
            kit.button(L("Montage schneiden", "Cut the montage"), { small: true, kind: ready ? "gold" : "", icon: ico("export"), key: "cl/make", disabled: busy || !ready || !v.available, title: ready ? t(L("Sie kommt nach {f}.", "It goes to {f}."), { f: v.folder }) : t(L("Wähle mit + mindestens {n} Clips.", "Choose at least {n} clips with +."), { n: least() }), onClick: () => act("montage", { ...pro, clips: pro.items.map((x) => x.id) }, (r) => t(L("Wird geschnitten, etwa {s}", "Being cut, about {s}"), { s: mmss(r.length) })) })]).filter(Boolean)
      )
    );
  }
  /** where the clips come from: the recording */
  function record() {
    const v = cache;
    const state = !v.available ? L("Die Aufnahme geht nur im Hub selbst.", "Recording only works in the hub itself.") : v.recording ? L("Die Aufnahme läuft.", "Recording.") : v.on ? L("An: Das nächste Match wird aufgenommen.", "On: the next match is recorded.") : L("Aus: Es wird nichts aufgenommen.", "Off: nothing is recorded.");
    const kinds = [["all", L("Tore, Paraden, Zerstörungen", "Goals, saves, demolitions")], ["both", L("Tore und Paraden", "Goals and saves")], ["goals", L("Nur Tore", "Only goals")], ["saves", L("Nur Paraden", "Only saves")]];
    return h("div", { class: "cl-rec" },
      h("div", { class: "cl-rl" },
        h("span", { class: ["cl-dot", v.recording && "on"] }),
        h("div", { class: "cl-t" }, h("b", null, t(L("Matches aufnehmen", "Record matches"))), h("small", { class: v.problem ? "cl-bad" : "" }, v.problem || t(state))),
        kit.toggle({ value: v.on, key: "cl/on", label: L("Aufnahme", "Recording"), disabled: !v.available, onChange: (on) => act("record", { on }) })),
      h("div", { class: "cl-rl" },
        kit.select({ value: v.kinds || "all", key: "cl/kinds", options: kinds.map(([value, label]) => ({ value, label: t(label) })), onChange: (x) => act("kinds", { kinds: x }) }),
        tool("cl/replays", "folder", L("Replays öffnen", "Open replays"), () => act("replays"))),
      h("small", { class: "cl-room" }, t(L("{a} von {b} GB · {h}p, {f} Bilder{s}", "{a} of {b} GB · {h}p, {f} fps{s}"), { a: v.used, b: v.maxGB, h: v.quality.h, f: v.quality.fps, s: v.sound ? t(L(", mit Ton", ", with sound")) : "" })));
  }

  // ------------------------------------------------------------------ dragging: a clip into the film, a scene to another place

  /** own, with the pointer: what the browser brings for it does not work inside Rocket League */
  function carried(el, what, press) {
    el.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      const x = e.clientX;
      const y = e.clientY;
      let ghost = null;
      const over = (m) => {
        const box = E.time.querySelector(".cl-film");
        const b = box && box.getBoundingClientRect();
        if (!b || m.clientX < b.left || m.clientX > b.right || m.clientY < b.top - 24 || m.clientY > b.bottom + 24) return -1;
        const all = [...box.querySelectorAll(".cl-item")];
        const n = all.findIndex((k) => ((r) => m.clientX < r.left + r.width / 2)(k.getBoundingClientRect()));
        return n < 0 ? all.length : n;
      };
      const mark = (n) => {
        const all = [...E.time.querySelectorAll(".cl-item")];
        all.forEach((k, i) => (k.classList.toggle("before", i === n), k.classList.toggle("after", n === all.length && i === all.length - 1)));
      };
      const move = (m) => {
        if (!ghost) {
          if (Math.hypot(m.clientX - x, m.clientY - y) < 7) return;
          const c = clipOf(what.id);
          ghost = h("div", { class: "cl-ghost", style: c && c.thumb ? { backgroundImage: `url("${c.thumb}")` } : null }, h("b", null, c ? nameOf(c) : ""));
          E.root.append(ghost);
          el.classList.add("lifted");
        }
        const b = E.root.getBoundingClientRect();
        const by = b.width / (E.root.offsetWidth || b.width) || 1;
        ghost.style.transform = `translate(${(m.clientX - b.left) / by + 12}px, ${(m.clientY - b.top) / by + 10}px)`;
        mark(over(m));
      };
      const end = (m) => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", end);
        document.removeEventListener("pointercancel", end);
        el.classList.remove("lifted");
        if (!ghost) return press && m.type === "pointerup" ? press(m) : undefined;
        ghost.remove();
        // (the click that comes after it is none)
        const no = (/** @type {any} */ k) => (k.stopPropagation(), k.preventDefault());
        document.addEventListener("click", no, { capture: true, once: true });
        setTimeout(() => document.removeEventListener("click", no, { capture: true }), 60);
        const n = m.type === "pointerup" ? over(m) : -1;
        mark(-1);
        if (n < 0) return;
        if (what.item == null) return add(clipOf(what.id), n);
        const to = n > what.item ? n - 1 : n;
        if (to === what.item) return;
        pro.items = P.move(pro.items, what.item, to - what.item);
        shown = { item: to };
        changed();
      };
      document.addEventListener("pointermove", move);
      document.addEventListener("pointerup", end);
      document.addEventListener("pointercancel", end);
    });
  }

  function tile(c) {
    const el = h("div", { class: ["cl-tile", shown && shown.id === c.id && "on"], "data-id": c.id },
      h("button", { class: "cl-pic", "data-focus-key": `cl/c/${c.id}`, onclick: () => pick({ id: c.id }), ondblclick: () => big(seen().map(filmOf), seen().indexOf(c)), style: c.thumb ? { backgroundImage: `url("${c.thumb}")` } : null, "aria-label": `${c.name} ${lineOf(c)}`, draggable: "false" },
        c.star ? h("span", { class: "cl-star" }, "★") : null, h("span", { class: "cl-len num" }, mmss(c.dur))),
      h("button", { class: "cl-pick", "data-focus-key": `cl/p/${c.id}`, title: t(L("In die Montage", "Into the montage")), onclick: () => add(c) }),
      h("div", { class: "cl-t" }, h("b", null, nameOf(c)), h("small", null, [c.match, c.date].filter(Boolean).join(" · "))));
    count(el);
    carried(el.querySelector(".cl-pic"), { id: c.id }, null);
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
    const search = part !== "films" && v.clips.length > 1 ? kit.input({ value: find, placeholder: L("Suchen: Name, #Tag, Team, Datum", "Search: name, #tag, team, date"), maxLength: 60, key: "cl/find", onInput: (x) => ((find = x), list.replaceChildren(h("div", { class: "cl-grid" }, seen().map(tile)))) }) : null;
    ctx.dom.keepFocus(E.bin, () => E.bin.replaceChildren(...[record(), search, chips, list].filter(Boolean)));
    list.scrollTop = scrolled;
  }
  function films(v) {
    if (!v.montages.length) return kit.empty({ size: "inline", text: L("Noch keine Montage.", "No montage yet.") });
    return kit.list(v.montages.map((m) => kit.row({ title: m.title, text: m.there ? `${mmss(m.seconds)} · ${m.mb} MB · ${m.made.slice(0, 10)}` : t(L("Die Datei wurde verschoben oder gelöscht.", "The file was moved or deleted.")), key: `cl/m/${m.id}`, disabled: !m.there, onClick: () => pick({ montage: m.id }) })));
  }

  /** which film stands on the monitor: a scene that only moved in the timeline is still the same one */
  const keyOf = () => {
    const it = shown && shown.item != null ? pro.items[shown.item] : null;
    return !shown ? "" : shown.montage ? "m/" + shown.montage : (it ? "s/" : "c/") + (it ? it.id : shown.id);
  };
  function drawMonitor() {
    const el = E.monitor;
    E.key = keyOf();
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
      place(s);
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
    const toggle = () => (v.paused ? v.play().catch(() => {}) : v.pause());
    const face = h("button", { class: "cl-play", "data-focus-key": "cl/play", title: t(L("Abspielen / Pause", "Play / pause")), "aria-label": t(L("Abspielen / Pause", "Play / pause")), onclick: toggle }, ico("pause", 20));
    for (const [on, name] of [["play", "pause"], ["pause", "play"]]) v.addEventListener(on, () => face.replaceChildren(ico(name, 20)));
    const whole = () => big([film ? { parts: [{ src: film.src }], title: film.title, sub: film.file } : filmOf(c)]);
    const jump = (by) => () => ((s) => (film ? (v.currentTime = s) : v.clipSeek(s)))(Math.max(0, Math.min(dur, now() + by)));
    el.replaceChildren(
      h("div", { class: "cl-screen", ondblclick: whole }, v),
      bar,
      h("div", { class: "cl-ctl" },
        clock,
        h("div", { class: "cl-mid" }, tool("cl/back", "left", L("Ein Stück zurück", "A little back"), jump(-0.5)), face, tool("cl/fwd", "right", L("Ein Stück vor", "A little on"), jump(0.5))),
        h("div", { class: "cl-end" },
          it ? [kit.button(L("Anfang hier", "Start here"), { small: true, kind: "ghost", icon: ico("in"), key: "cl/in", onClick: trim("in") }), kit.button(L("Ende hier", "End here"), { small: true, kind: "ghost", icon: ico("out"), key: "cl/out", onClick: trim("out") })] : null,
          tool("cl/big", "full", L("Gross ansehen", "Watch big"), whole)))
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
          tool("cl/left", "left", L("Früher", "Earlier"), () => ((pro.items = P.move(pro.items, shown.item, -1)), (shown = { item: shown.item - 1 }), changed()), !shown.item),
          tool("cl/right", "right", L("Später", "Later"), () => ((pro.items = P.move(pro.items, shown.item, 1)), (shown = { item: shown.item + 1 }), changed()), shown.item >= pro.items.length - 1),
          kit.button(L("Ganzer Clip", "Whole clip"), { small: true, icon: ico("whole"), key: "cl/whole", onClick: () => (Object.assign(it, { in: 0, out: cl.dur }), changed()) }),
          kit.button(L("Entfernen", "Remove"), { small: true, kind: "ghost", icon: ico("trash"), key: "cl/cut", onClick: () => (pro.items.splice(shown.item, 1), (shown = null), changed(), drawMonitor()) })));
    } else if (c)
      top.push(h("h4", null, nameOf(c)), h("p", { class: "cl-hint" }, [lineOf(c), c.event, c.date].filter(Boolean).join(" · ")),
        field(L("Name", "Name"), kit.input({ value: c.own, placeholder: L("Eigener Name, gern mit #Tags", "A name of your own, #tags if you like"), maxLength: 80, key: "cl/name", onChange: (x) => act("rename", { id: c.id, name: x }) })),
        h("div", { class: "cl-act" }, kit.button(L("In die Montage", "Into the montage"), { small: true, icon: ico("plus"), key: "cl/add", onClick: () => add(c) }),
          kit.button(c.star ? L("Markierung weg", "Unmark") : L("Markieren", "Mark"), { small: true, kind: "ghost", icon: ico("star"), key: "cl/star", title: t(L("Markierte Clips werden nie von selbst gelöscht.", "Marked clips are never deleted by themselves.")), onClick: () => act("star", { id: c.id }) }),
          kit.button(L("Löschen", "Delete"), { small: true, kind: "ghost", icon: ico("trash"), key: "cl/del", onClick: async () => {
            if (await kit.confirm({ title: L("Clip löschen?", "Delete the clip?"), text: L("Er ist dann weg.", "It is gone then."), yes: L("Löschen", "Delete"), danger: true })) (shown = null), act("delete", { id: c.id }, () => t(L("Gelöscht", "Deleted")));
          } })));
    else if (film) top.push(h("h4", null, film.title), h("p", { class: "cl-hint" }, film.file), h("div", { class: "cl-act" }, kit.button(L("Im Ordner zeigen", "Show in folder"), { small: true, icon: ico("folder"), key: "cl/show", onClick: () => act("folder", { id: film.id }) })));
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

  /** the white line: where the scene on the monitor stands in the film. s: seconds of its clip */
  function place(s) {
    const line = E.time.querySelector(".cl-stand");
    if (!line) return;
    const it = shown && shown.item != null ? pro.items[shown.item] : null;
    line.hidden = !it;
    if (!it) return;
    const before = pro.items.slice(0, shown.item).reduce((a, x) => a + lenOf(x), 0);
    const c = clipOf(it.id);
    const len = Math.max(0.1, (it.out == null ? c.dur : it.out) - it.in);
    const share = s == null ? 0 : Math.max(0, Math.min(1, (s - it.in) / len));
    line.style.left = (before + share * lenOf(it)) * scale + "px";
  }
  /** an edge of a scene is pulled: its clip begins later, ends sooner, or the other way round */
  function pull(el, i, k) {
    el.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      e.stopPropagation(), e.preventDefault();
      const it = pro.items[i];
      const c = clipOf(it.id);
      if (!c) return;
      clearTimeout(saving), remember(); // (one step back is the whole pull)
      const was = it[k] == null ? c.dur : it[k];
      const x = e.clientX;
      const box = el.parentElement;
      const by = box.getBoundingClientRect().width / (box.offsetWidth || 1) || 1;
      const move = (m) => {
        const d = (m.clientX - x) / by / scale;
        Object.assign(it, P.item({ ...it, [k]: Math.max(0, Math.min(c.dur, was + d)) }, c));
        box.style.width = Math.max(26, lenOf(it) * scale - 3) + "px";
        const small = box.querySelector("small");
        if (small) small.textContent = fine(lenOf(it));
      };
      const end = () => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", end);
        document.removeEventListener("pointercancel", end);
        shown = { item: i };
        changed();
        drawMonitor();
      };
      document.addEventListener("pointermove", move);
      document.addEventListener("pointerup", end);
      document.addEventListener("pointercancel", end);
    });
  }

  function drawTime() {
    const v = cache;
    const total = pro.items.reduce((a, it) => a + lenOf(it), 0);
    // (a name that does not fit is left out, never cut off: it is the hint then)
    const whole = (w, i, name) => (w - (w > 118 ? 74 : 26) > name.length * 7.6 ? `${i + 1}  ${name}` : String(i + 1));
    const item = (it, i) => {
      const c = clipOf(it.id);
      const w = Math.max(26, lenOf(it) * scale - 3);
      const el = h("button", { class: ["cl-item", shown && shown.item === i && "on"], "data-focus-key": "cl/i/" + i, draggable: "false", title: it.text || (c ? nameOf(c) : ""), style: { width: w + "px" }, onclick: () => pick({ item: i }), ondblclick: () => preview() },
        h("span", { class: "cl-strip" }, h("b", null, whole(w, i, it.text || (c ? c.name : "?"))), w > 118 ? h("small", { class: "num" }, fine(lenOf(it))) : null),
        h("span", { class: "cl-shots", style: c && c.thumb ? { backgroundImage: `url("${c.thumb}")` } : null }),
        h("i", { class: "cl-edge l" }), h("i", { class: "cl-edge r" }));
      carried(el, { id: it.id, item: i }, null);
      pull(el.querySelector(".cl-edge.l"), i, "in");
      pull(el.querySelector(".cl-edge.r"), i, "out");
      return el;
    };
    const was = E.time.querySelector(".cl-roll");
    const left = was ? was.scrollLeft : 0;
    const song = v.music.find((m) => m.id === pro.music);
    // the ruler: a mark every so many seconds, never nearer than 64 points
    const every = [1, 2, 5, 10, 15, 30, 60, 120].find((n) => n * scale >= 64) || 300;
    const marks = [];
    for (let s = 0; s <= Math.max(total + every, 1500 / scale) && marks.length < 400; s += every) marks.push(h("span", { style: { left: s * scale + "px" } }, mmss(s)));
    const zoom = (n) => () => ((scale = Math.max(3, Math.min(60, n(scale)))), drawTime());
    const fit = () => {
      const b = E.time.querySelector(".cl-roll");
      return total ? ((b && b.clientWidth) || 1200) / total - 0.5 : 15;
    };
    ctx.dom.keepFocus(E.time, () =>
      E.time.replaceChildren(
        h("div", { class: "cl-names" }, h("i", null), h("span", null, ico("film", 18), t(L("Film", "Film"))), h("span", null, ico("music", 18), t(L("Musik", "Music")))),
        h("div", { class: "cl-roll" },
          h("div", { class: "cl-long", style: { width: Math.max(total * scale + 120, 200) + "px" } },
            h("div", { class: "cl-rule num" }, marks),
            h("div", { class: "cl-track cl-film" }, pro.items.length ? pro.items.map(item) : h("p", { class: "cl-hint" }, ico("plus", 18), t(L("Deine Montage ist leer. Drück bei einem Clip auf +, oder lass die besten auswählen.", "Your montage is empty. Press + on a clip, or have the best chosen.")))),
            h("div", { class: ["cl-song", !song && "none"], style: song && total ? { width: total * scale - 3 + "px" } : null }, h("span", null, song ? song.title : t(L("Keine Musik", "No music")))),
            h("i", { class: "cl-stand", hidden: true }))),
        h("div", { class: "cl-zoom" }, tool("cl/zin", "nearer", L("Näher", "Nearer"), zoom((n) => n * 1.35)), tool("cl/zout", "further", L("Weiter weg", "Further away"), zoom((n) => n / 1.35)), tool("cl/zfit", "whole", L("Ganzen Film zeigen", "Show the whole film"), zoom(fit), !total))
      )
    );
    E.time.querySelector(".cl-roll").scrollLeft = left;
    place();
  }
  function drawAll() {
    drawTop();
    drawBin();
    drawTime();
    drawProps();
    // a film that plays goes on: only what is gone is taken off the monitor
    if (E.key !== keyOf() || !E.monitor.firstChild) drawMonitor();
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
      /** the hub draws its page anew around it: what is new is filled in, the film on the monitor runs on */
      const refresh = () => (E === mine && mine.root.isConnected ? (again(), true) : false);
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
        const tall = Math.round(Math.max(440, (high - top - 26) / by));
        mine.root.style.height = tall + "px";
        mine.root.classList.toggle("low", tall < 620);
        mine.root.classList.toggle("slim", mine.root.offsetWidth < 1180);
      };
      const eye = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
      if (eye) eye.observe(el);
      if (typeof requestAnimationFrame === "function" && typeof getComputedStyle === "function") requestAnimationFrame(fit), window.addEventListener("resize", fit);
      // a film that plays on behind another page would be heard
      return Object.assign(() => {
        clearInterval(mine.clock);
        if (eye) eye.disconnect();
        if (typeof window !== "undefined" && window.removeEventListener) window.removeEventListener("resize", fit);
        mine.root.querySelectorAll("video").forEach((x) => (x.pause(), x.removeAttribute("src")));
      }, { refresh });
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
    if (m && m.job && cache && cache.job) return void ((cache.job.p = m.job.p), drawTop());
    again();
  });

  ctx.ui.addStyle(CSS);
  // the menu inside Rocket League draws it its own way
  if (typeof RLC !== "undefined") RLC.clips = { view: () => ctx.invoke("view"), call: (name, p) => ctx.invoke(name, p), player, mmss, lineOf, opts, big: (list, at) => big(list, at) };
};

// (everything under .cl-ed: another page has a .cl-top and a .cl-item of its own)
const CSS = `
.cl-ed { --cl-panel: #15181e; --cl-deep: #0e1014; --rlc-gold: #e5b453; --rlc-gold-2: #f2cf83; --rlc-gold-ink: #1c1406; --rlc-gold-soft: rgba(229,180,83,.14); position: relative; box-sizing: border-box; padding: 6px 8px 8px; border-radius: 14px; background: #08090c; color: #f0f1f4; display: grid; grid-template: 48px minmax(0, 1fr) 224px / minmax(300px, 360px) minmax(360px, 1fr) 316px; grid-template-areas: "top top top" "bin mon props" "time time time"; gap: 8px; min-height: 440px; font-size: 14px; user-select: none; }
.cl-ed > div { min-width: 0; min-height: 0; } .cl-ed .cl-top { grid-area: top; } .cl-ed .cl-bin { grid-area: bin; } .cl-ed .cl-monitor { grid-area: mon; } .cl-ed .cl-props { grid-area: props; } .cl-ed .cl-time { grid-area: time; }
.cl-ed :is(.cl-bin, .cl-props, .cl-time) { border-radius: 12px; background: var(--cl-panel); }
.cl-ed .cl-top { display: flex; align-items: center; gap: 8px; padding: 0 4px; } .cl-ed .cl-top > * { flex: none; } .cl-ed .cl-top > .cl-gap { flex: 1; }
.cl-ed .cl-sign { display: grid; place-items: center; width: 32px; height: 32px; margin-right: 2px; border-radius: 9px; background: var(--rlc-gold); color: var(--rlc-gold-ink, #1c1406); }
.cl-ed .cl-top :is(input, .rlc-input) { width: 270px !important; min-width: 120px; background: transparent !important; border-color: transparent !important; font-size: 18px !important; font-weight: 650; } .cl-ed .cl-top :is(input, .rlc-input):hover { background: rgba(255,255,255,.05) !important; } .cl-ed .cl-top :is(input, .rlc-input):focus { background: var(--cl-deep) !important; border-color: var(--rlc-gold) !important; }
.cl-ed .cl-sum { margin-left: 8px; color: var(--rlc-text-dim); font-size: 13.5px; } .cl-ed .cl-job { width: 240px; } .cl-ed .cl-job small { color: var(--rlc-text-dim); }
.cl-ed .cl-tool { display: inline-grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 8px; background: transparent; color: #c4c8d1; cursor: pointer; flex: none; transition: background .12s, color .12s; } .cl-ed .cl-tool:hover:not(:disabled) { background: rgba(255,255,255,.08); color: #fff; } .cl-ed .cl-tool:disabled { opacity: .3; cursor: default; }
.cl-ed :is(.cl-tool, .cl-play, .cl-chip, .cl-pic, .cl-item):is(:focus-visible, .gp-focus) { outline: 2px solid var(--rlc-gold); outline-offset: 2px; }
.cl-ed .cl-bin { display: flex; flex-direction: column; overflow: hidden; } .cl-ed .cl-rec { display: grid; gap: 8px; padding: 14px 14px 10px; } .cl-ed .cl-rl { display: flex; align-items: center; gap: 10px; } .cl-ed .cl-rl > .cl-t, .cl-ed .cl-rl > :is(select, .rlc-select) { flex: 1; min-width: 0; }
.cl-ed .cl-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--rlc-text-faint); flex: none; } .cl-ed .cl-dot.on { background: #e5484d; box-shadow: 0 0 0 4px rgba(229,72,77,.22); } .cl-ed .cl-room { color: var(--rlc-text-faint); font-size: 12.5px; }
.cl-ed .cl-t { min-width: 0; display: flex; flex-direction: column; gap: 1px; } .cl-ed .cl-t b { font-size: 13.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cl-ed .cl-t small { color: var(--rlc-text-dim); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cl-ed :is(.cl-rec, .cl-tile) .cl-t small { white-space: normal; } .cl-ed .cl-bad { color: var(--rlc-bad) !important; white-space: normal !important; }
.cl-ed .cl-bin > .rlc-input { margin: 0 14px; width: auto !important; max-width: calc(100% - 28px); min-width: 0; } .cl-ed .cl-chips { display: flex; flex-wrap: wrap; gap: 4px; padding: 10px 12px 8px; }
.cl-ed .cl-chip { padding: 5px 10px; border-radius: 8px; border: 0; background: transparent; color: var(--rlc-text-dim); font: 600 12.5px var(--rlc-font); cursor: pointer; } .cl-ed .cl-chip:hover { background: rgba(255,255,255,.06); color: var(--rlc-text); } .cl-ed .cl-chip span { opacity: .55; margin-left: 2px; } .cl-ed .cl-chip.on { background: rgba(255,255,255,.1); color: var(--rlc-gold-2, #f2cf83); }
.cl-ed .cl-scroll { flex: 1; min-height: 0; overflow: auto; padding: 4px 12px 12px; } .cl-ed .cl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px 10px; }
.cl-ed .cl-tile { position: relative; display: flex; flex-direction: column; gap: 6px; content-visibility: auto; contain-intrinsic-size: auto 128px; }
.cl-ed .cl-pic { position: relative; aspect-ratio: 16 / 9; width: 100%; padding: 0; border: 0; border-radius: 8px; background: #22262f center / cover no-repeat; cursor: pointer; box-shadow: inset 0 0 0 1px rgba(255,255,255,.05); touch-action: none; } .cl-ed .cl-tile:hover .cl-pic { box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.5); } .cl-ed .cl-tile.on .cl-pic { box-shadow: inset 0 0 0 2px var(--rlc-gold); } .cl-ed .cl-pic.lifted { opacity: .45; }
.cl-ed .cl-len { position: absolute; right: 6px; bottom: 6px; padding: 1px 6px; border-radius: 5px; background: rgba(10,12,16,.8); color: #fff; font-size: 11.5px; } .cl-ed .cl-star { position: absolute; left: 7px; top: 4px; color: #ffc65c; font-size: 15px; text-shadow: 0 1px 3px #000; }
.cl-ed .cl-pick { position: absolute; right: 6px; top: 6px; min-width: 27px; height: 27px; padding: 0 6px; border-radius: 8px; border: 0; background: rgba(10,12,16,.78); color: #fff; font: 700 14px var(--rlc-font-num); cursor: pointer; } .cl-ed .cl-pick:hover { background: #fff; color: #14161b; } .cl-ed .cl-pick.on { background: var(--rlc-gold); color: var(--rlc-gold-ink, #1c1406); }
.cl-ed .cl-monitor { display: flex; flex-direction: column; overflow: hidden; border-radius: 12px; background: var(--cl-deep); } .cl-ed .cl-screen { flex: 1; min-height: 0; display: grid; place-items: center; overflow: hidden; margin: 10px 10px 0; border-radius: 8px; color: var(--rlc-text-faint); } .cl-ed .cl-screen p { max-width: 300px; text-align: center; } .cl-video { width: 100%; aspect-ratio: 16 / 9; background: #000; } .cl-video.cl-mon { width: 100%; height: 100%; aspect-ratio: auto; object-fit: contain; background: transparent; }
.cl-ed .cl-bar { position: relative; flex: none; height: 18px; margin: 12px 16px 0; border-radius: 6px; background: #1d2027; cursor: pointer; touch-action: none; } .cl-ed .cl-bar i { position: absolute; top: 0; bottom: 0; } .cl-ed .cl-range { background: rgba(229,180,83,.28); border: solid var(--rlc-gold); border-width: 0 3px; border-radius: 5px; box-sizing: border-box; } .cl-ed .cl-peak { width: 2px; background: #fff; opacity: .45; } .cl-ed .cl-head { width: 2px; margin-left: -1px; top: -4px !important; bottom: -4px !important; background: #fff; border-radius: 1px; }
.cl-ed .cl-ctl { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; padding: 8px 14px 10px; } .cl-ed .cl-ctl .num { white-space: nowrap; color: var(--rlc-text-dim); font-size: 13.5px; } .cl-ed .cl-mid, .cl-ed .cl-end { display: flex; align-items: center; gap: 6px; } .cl-ed .cl-end { justify-content: flex-end; } .cl-ed .cl-gap { flex: 1; }
.cl-ed .cl-play { display: grid; place-items: center; width: 40px; height: 40px; padding: 0; border: 0; border-radius: 50%; background: #e2e5eb; color: #121419 !important; cursor: pointer; } .cl-ed .cl-play:hover { background: #fff; }
.cl-ed .cl-props { padding: 6px 16px 14px; overflow: auto; } .cl-ed .cl-props h4 { margin: 14px 0 8px; font-size: 14.5px; font-weight: 650; } .cl-ed .cl-field { display: grid; grid-template-columns: 112px minmax(0, 1fr); align-items: center; gap: 4px 8px; margin: 0 0 6px; font-size: 13px; color: var(--rlc-text-dim); } .cl-ed .cl-field > :last-child { max-width: 100%; min-width: 0; } .cl-ed .cl-field:has(.rlc-toggle) { grid-template-columns: minmax(0, 1fr) auto; min-height: 34px; } .cl-ed .cl-act { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 6px 0 10px; }
.cl-ed .cl-time { display: grid; grid-template-columns: 104px minmax(0, 1fr) 44px; padding: 10px 6px 12px 0; } .cl-ed .cl-names { display: grid; grid-template-rows: 26px minmax(0, 1fr) 46px; gap: 6px; } .cl-ed .cl-names span { display: flex; align-items: center; gap: 9px; padding-left: 16px; color: var(--rlc-text-dim); font-size: 13.5px; } .cl-ed .cl-zoom { display: grid; align-content: start; gap: 4px; padding-left: 8px; }
.cl-ed .cl-roll { min-width: 0; overflow: auto hidden; } .cl-ed .cl-long { position: relative; display: grid; grid-template-rows: 26px minmax(0, 1fr) 46px; gap: 6px; min-width: 100%; height: 100%; background: linear-gradient(transparent 32px, rgba(255,255,255,.028) 32px calc(100% - 52px), transparent calc(100% - 52px) calc(100% - 46px), rgba(255,255,255,.028) calc(100% - 46px)); }
.cl-ed .cl-rule { position: relative; overflow: hidden; color: var(--rlc-text-faint); font-size: 12px; } .cl-ed .cl-rule span { position: absolute; top: 2px; padding-left: 6px; height: 22px; border-left: 1px solid rgba(255,255,255,.22); line-height: 1; }
.cl-ed .cl-track { display: flex; gap: 3px; min-height: 0; } .cl-ed .cl-track > p { display: flex; align-items: center; gap: 10px; margin: auto 14px; color: var(--rlc-text) !important; font-size: 14px !important; } .cl-ed .cl-track > p .rlc-icon { color: var(--rlc-gold); }
.cl-ed .cl-item { position: relative; flex: none; display: flex; flex-direction: column; min-width: 0; padding: 0; border: 0; border-radius: 7px; background: #2b2f39; color: #fff; text-align: left; cursor: grab; overflow: hidden; font: inherit; touch-action: none; } .cl-ed .cl-item:hover { background: #3a3f4c; } .cl-ed .cl-item.lifted { opacity: .4; }
.cl-ed .cl-strip { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 22px; padding: 0 8px; } .cl-ed .cl-strip b { font-size: 12.5px; font-weight: 600; white-space: pre; overflow: hidden; text-overflow: ellipsis; } .cl-ed .cl-strip small { flex: none; font-size: 11.5px; opacity: .7; } .cl-ed .cl-shots { flex: 1; background: #20242d left center / auto 100% repeat-x; }
.cl-ed .cl-item.on { background: #40392a; } .cl-ed .cl-item.on .cl-strip b { color: var(--rlc-gold-2, #f2cf83); } .cl-ed .cl-item.on::after { content: ""; position: absolute; inset: 0; border: 2px solid var(--rlc-gold); border-radius: 7px; pointer-events: none; }
.cl-ed .cl-edge { position: absolute; top: 0; bottom: 0; width: 9px; cursor: ew-resize; z-index: 1; } .cl-ed .cl-edge.l { left: 0; } .cl-ed .cl-edge.r { right: 0; } .cl-ed .cl-edge:hover { background: linear-gradient(90deg, var(--rlc-gold) 0 5px, transparent 5px); } .cl-ed .cl-edge.r:hover { background: linear-gradient(270deg, var(--rlc-gold) 0 5px, transparent 5px); }
.cl-ed .cl-item.before { box-shadow: -4px 0 0 -1px var(--rlc-gold); } .cl-ed .cl-item.after { box-shadow: 4px 0 0 -1px var(--rlc-gold); }
.cl-ed .cl-song { display: flex; align-items: center; min-width: 0; padding: 0 12px; border-radius: 7px; background: #183a3d repeating-linear-gradient(90deg, rgba(98,190,186,.5) 0 2px, transparent 2px 5px) center / 100% 30% no-repeat; color: #cfeeec; font-size: 12.5px; overflow: hidden; } .cl-ed .cl-song span { padding: 1px 7px; border-radius: 5px; background: #122b2e; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cl-ed .cl-song.none { background: none; color: var(--rlc-text-faint); } .cl-ed .cl-song.none span { background: none; padding: 0; }
.cl-ed .cl-stand { position: absolute; top: 6px; bottom: 0; width: 2px; margin-left: -1px; background: #fff; pointer-events: none; z-index: 2; } .cl-ed .cl-stand[hidden] { display: none; } .cl-ed .cl-stand::before { content: ""; position: absolute; top: 0; left: -6px; width: 14px; height: 15px; background: #fff; clip-path: polygon(0 0, 100% 0, 100% 55%, 50% 100%, 0 55%); }
.cl-ed .cl-ghost { position: absolute; left: 0; top: 0; z-index: 20; display: flex; align-items: flex-end; width: 150px; height: 84px; padding: 6px 8px; box-sizing: border-box; border-radius: 9px; background: #2b2f39 center / cover; box-shadow: 0 14px 34px rgba(0,0,0,.55), 0 0 0 2px var(--rlc-gold); pointer-events: none; } .cl-ed .cl-ghost b { font-size: 12.5px; text-shadow: 0 1px 4px #000; }
.cl-ed .cl-hint { margin: 0 0 10px; color: var(--rlc-text-faint); font-size: 12.5px; line-height: 1.45; overflow-wrap: anywhere; }
.cl-ed .rlc-btn { min-height: 34px !important; height: auto !important; padding: 5px 13px !important; border-radius: 9px !important; font-size: 13.5px !important; letter-spacing: 0 !important; text-transform: none !important; gap: 7px; } .cl-ed :is(select, input:not([type=checkbox]), .rlc-select, .rlc-input) { min-height: 32px !important; height: 32px !important; font-size: 13px !important; border-radius: 8px !important; }
.cl-ov .rlc-ov-body { padding: 0; height: 100vh; } .cl-big { position: fixed; inset: 0; display: grid; grid-template-rows: minmax(0, 1fr) auto; background: #000; } .cl-bigv { position: relative; min-height: 0; display: grid; place-items: center; overflow: hidden; } .cl-big .cl-video { width: 100%; height: 100%; aspect-ratio: auto; object-fit: contain; } .cl-big.tall .cl-bigv { justify-self: center; height: 100%; aspect-ratio: 9 / 16; } .cl-big.tall .cl-video { object-fit: cover; }
.cl-cap { position: absolute; left: 4%; bottom: 6%; padding: 12px 22px; border-left: 5px solid #e5b453; background: rgba(7,8,12,.6); color: #fff; } .cl-cap b { display: block; font-size: 25px; } .cl-cap span { opacity: .8; font-size: 15px; } .cl-bigb { display: flex; justify-content: center; align-items: center; gap: 12px; padding: 14px; background: #0c0d11; } .cl-of { color: #aab; min-width: 50px; }
.cl-ed.low { grid-template-rows: 42px minmax(0, 1fr) 158px; gap: 6px; } .cl-ed.low .cl-time { padding: 6px 6px 8px 0; } .cl-ed.low :is(.cl-names, .cl-long) { grid-template-rows: 22px minmax(0, 1fr) 26px; gap: 4px; } .cl-ed.low .cl-long { background: none; } .cl-ed.low .cl-rec { padding: 10px 14px 8px; gap: 6px; } .cl-ed.low .cl-bin { overflow: auto; padding-top: 10px; } .cl-ed.low .cl-bin > * { flex: none; } .cl-ed.low .cl-scroll { overflow: visible; } .cl-ed.low .cl-rec { order: 1; border-top: 1px solid rgba(255,255,255,.07); } .cl-ed.low .cl-chips { padding: 6px 12px; } .cl-ed.low .cl-ctl { padding: 4px 12px 6px; } .cl-ed.low .cl-play { width: 34px; height: 34px; } .cl-ed.low .cl-zoom { gap: 0; } .cl-ed.low .cl-song { padding: 0 8px; }
.cl-ed.slim { grid-template-columns: minmax(230px, 1fr) minmax(300px, 1.5fr) 250px; } .cl-ed.slim .cl-field { grid-template-columns: 92px minmax(0, 1fr); } .cl-ed.slim .cl-top :is(input, .rlc-input) { width: 224px !important; } .cl-ed.slim .cl-ctl { grid-template-columns: auto 1fr auto; } .cl-ed.slim .cl-mid { justify-content: center; } .cl-ed.slim .cl-end .rlc-btn { padding: 5px 8px !important; }
`;
