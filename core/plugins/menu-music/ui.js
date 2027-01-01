"use strict";

/**
 * Menu music (window part): plays the player's own files from <RL Career Core>\music in the hub's menus.
 * It pauses while a match is played and while the window is in the background (Rocket League in front), each
 * unless its setting says to keep playing, and when switched off. On the start screens a speaker top right opens a
 * small card: the track, back · play/pause · next and the volume. In the career the quick navigation (hold L2) has
 * the same controls at its foot, and its chip in the top bar shows moving bars while a track plays.
 *
 * Two tabs over the controls: Spotify or the own files. With Spotify nothing plays here: the buttons go to the player's
 * Spotify app (main.js, spotify/remote.js), which also keeps the choice for matches.
 */
module.exports = function activate(ctx) {
  const ui = ctx.ui;
  const L = (de, en) => ({ de, en });
  const t = (de, en, vars) => ctx.t(L(de, en), vars);
  const { h } = ctx.dom;


  const audio = new Audio();
  audio.preload = "auto";
  let tracks = [];
  let order = [];
  let at = -1;
  let userPaused = false;
  let match = false;
  let away = document.hidden || !document.hasFocus();
  let fading = null;

  // the on/off just switched in the L2 row, until the stored setting reaches the window
  let playLocal = null;
  const setting = (k, d) => {
    const v = ctx.settings.get(k);
    if (k === "play" && playLocal !== null) {
      if ((v !== false) === playLocal) playLocal = null;
      else return playLocal;
    }
    return v === undefined || v === null ? d : v;
  };
  /** the volume (0-100) until the player sets one; the same as the setting's default in plugin.json */
  const DEFAULT_VOLUME = 5;
  // the volume just moved on the player's slider, until the stored setting reaches the window
  let volLocal = null;
  const volume = () => {
    const stored = Number(setting("volume", DEFAULT_VOLUME));
    if (volLocal !== null) {
      if (stored === volLocal) volLocal = null;
      else return Math.max(0, Math.min(1, volLocal / 100));
    }
    return Math.max(0, Math.min(1, stored / 100));
  };
  // ---------------------------------------------------------------- Spotify or the own files

  /** a choice just made here, until the stored setting reaches the window */
  const fresh = {};
  const choice = (k, d) => {
    const v = setting(k, d);
    if (k in fresh) {
      if (v === fresh[k]) delete fresh[k];
      else return fresh[k];
    }
    return v;
  };
  const choose = (k, v) => ((fresh[k] = v), ctx.settings.set(k, v));
  const spotify = () => choice("source", "own") === "spotify";
  /** the tab "own music" opened with an empty folder: nobody has songs there at first, so Spotify is shown until then */
  let ownTab = false;
  const onSpotify = () => spotify() || (loaded && !tracks.length && !ownTab);
  let loaded = false;
  /** what the Spotify app says (main.js); cover: the picture of the song that plays */
  let sp = { link: "off", there: true, open: false, ready: false, playing: false, title: "", artist: "", shuffle: null, volume: null, paused: false };
  let cover = { song: "", url: "" };
  let asking = false;
  let askAgain = false;
  async function askSpotify() {
    if (!spotify()) return;
    if (asking) return void (askAgain = true);
    asking = true;
    try {
      const v = await ctx.invoke("spotify", { have: cover.song });
      if (v && v.link) {
        const c = v.cover;
        if (!c) cover = { song: "", url: "" };
        else if (c.url) cover = { song: c.song, url: c.url };
        sp = v;
      }
    } catch (e) {
      /* the next push asks again */
    }
    asking = false;
    if (askAgain) return (askAgain = false), askSpotify();
    refresh();
  }
  if (typeof ctx.on === "function") ctx.on("spotify", askSpotify);
  const tell = (p) => ctx.invoke("spotifyPress", p).catch(() => {});
  let heldSaid = false;
  /** something of BoostHub's own is to be heard: Spotify goes quiet, it does not stop */
  function hush() {
    const on = held.size > 0;
    if (on === heldSaid) return;
    heldSaid = on;
    ctx.invoke("spotifyHeld", { on }).catch(() => {});
  }

  const current = () => (at >= 0 && order.length ? tracks[order[at]] : null);

  function shuffled(n) {
    const a = [...Array(n).keys()];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  /** a new order for the list (the track playing stays where it is) */
  function reorder() {
    order = setting("shuffle", true) ? shuffled(tracks.length) : [...tracks.keys()];
  }

  async function load() {
    let r = null;
    try {
      r = await ctx.invoke("list");
    } catch (e) {
      r = null;
    }
    const next = (r && r.tracks) || [];
    if (!loaded) {
      loaded = true;
      refresh();
    }
    const same = next.length === tracks.length && next.every((x, i) => x.url === tracks[i].url);
    if (same) return;
    const playing = current();
    tracks = next;
    reorder();
    at = playing ? order.findIndex((i) => tracks[i].url === playing.url) : -1;
    if (playing && at < 0) audio.removeAttribute("src");
    refresh();
  }

  // the menu inside Rocket League: no music from a hub nobody can see (the game is still opening, or closed)
  let unseen = typeof document !== "undefined" && !!document.documentElement && !!document.documentElement.classList && document.documentElement.classList.contains("rlc-ingame");
  if (unseen && typeof RLC !== "undefined") {
    const see = (on) => {
      if (unseen === !on) return;
      unseen = !on;
      apply();
    };
    RLC.events.on("ingame:visible", (p) => see(!!(p && p.on)));
    RLC.invoke("ingame", "state").then((s) => see(!!(s && s.visible)), () => {});
  }
  /** another plugin plays something of its own (the walkout music): this one waits until it is through */
  const held = new Set();
  if (typeof RLC !== "undefined")
    RLC.menuMusic = {
      hold(/** @type {string} */ who) {
        held.add(who);
        hush();
        apply();
      },
      /** the folder may have changed, or which of its songs plays after goals */
      again: () => load(),
      free: (/** @type {string} */ who) => void (held.delete(who) && (hush(), apply())),
    };
  /** may music play right now? */
  const allowed = () => !spotify() && !unseen && !held.size && setting("play", true) !== false && (!match || choice("inMatch", false) === true) && !userPaused && (!away || setting("background", false) === true) && tracks.length > 0;

  function fadeTo(target, done) {
    clearInterval(fading);
    const step = 0.05;
    fading = setInterval(() => {
      const v = audio.volume;
      if (Math.abs(v - target) <= step) {
        audio.volume = target;
        clearInterval(fading);
        fading = null;
        if (done) done();
      } else audio.volume = v + (target > v ? step : -step);
    }, 25);
  }

  function playAt(i) {
    if (!tracks.length) return;
    at = ((i % order.length) + order.length) % order.length;
    audio.src = tracks[order[at]].url;
    audio.volume = 0;
    audio.play().then(() => fadeTo(volume())).catch((e) => ctx.log.warn(`could not play ${tracks[order[at]].file}: ${e && e.message}`));
    refresh();
  }

  function next() {
    if (!tracks.length) return;
    if (at + 1 >= order.length) {
      reorder();
      playAt(0);
    } else playAt(at + 1);
  }

  /** start, resume or stop by the rules above */
  function apply() {
    if (allowed()) {
      if (!audio.getAttribute("src")) return next();
      if (audio.paused) {
        audio.volume = 0;
        audio.play().then(() => fadeTo(volume())).catch(() => {});
      } else if (!fading) audio.volume = volume();
    } else if (!audio.paused) fadeTo(0, () => audio.pause());
    refresh();
  }

  // the player shows what really happens (a pause comes after its fade-out)
  audio.addEventListener("play", () => refresh());
  audio.addEventListener("pause", () => refresh());
  audio.addEventListener("ended", () => {
    load().then(next);
  });
  audio.addEventListener("error", () => {
    const c = current();
    ctx.log.warn(`skipping ${c ? c.file : "a track"}: it cannot be played`);
    setTimeout(next, 500);
  });

  window.addEventListener("blur", () => ((away = true), apply()));
  window.addEventListener("focus", () => ((away = false), apply()));
  document.addEventListener("visibilitychange", () => ((away = document.hidden || !document.hasFocus()), apply()));

  // the match state, the settings and new files: checked now and then
  let lastPlay = null;
  async function tick() {
    try {
      const s = await ctx.invoke("status");
      match = !!(s && s.match);
    } catch (e) {
      /* keep the last state */
    }
    const play = setting("play", true);
    if (play !== lastPlay) {
      lastPlay = play;
      userPaused = false;
    }
    apply();
    // (chosen in the settings: the first look; later the helper says when something changed)
    if (spotify() && sp.link !== "on") askSpotify();
  }
  setInterval(tick, 2500);
  setInterval(load, 60000);
  load().then(tick);
  askSpotify();

  // ------------------------------------------------------------------ the player: a speaker and a small card
  //
  // On the start screens a speaker floats top right and opens a small card: the track, back · play/pause · next,
  // and the volume under it. The quick navigation (hold L2) has the same controls at its foot. One builder for both;
  // the card lives in the game's page, so its styles go there too (a <style> in the page) and into BoostHub's frame
  // (ui.addStyle) for the L2 foot.

  const SVG = "http://www.w3.org/2000/svg";
  const PATH = {
    play: "M8 5v14l11-7z",
    pause: "M6 5h4v14H6zM14 5h4v14h-4z",
    next: "M6 6l8.5 6L6 18zM16 6h2v12h-2z",
    shuffle: "M16 4h4.5v4.500l-1.600-1.600-3.700 3.700-1.400-1.400 3.700-3.700zM3.500 6.500l1.400-1.400L19 19.100l1.500-1.600V22H16l1.600-1.500zM3.500 18.500l5.200-5.200 1.400 1.400-5.200 5.200z",
    prev: "M18 6l-8.5 6L18 18zM6 6h2v12H6z",
    speaker: "M3 9.5v5h4l5 4.5v-14L7 9.5H3zm13.5 2.5a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.3v2.1a7 7 0 0 1 0 13.2v2.1a9 9 0 0 0 0-17.4z",
    mute: "M3 9.5v5h4l5 4.5v-14L7 9.5H3zm13.6 2.5 2.4-2.4-1.1-1.1-2.4 2.4-2.4-2.4-1.1 1.1 2.4 2.4-2.4 2.4 1.1 1.1 2.4-2.4 2.4 2.4 1.1-1.1z",
  };
  function glyph(name, size) {
    const s = document.createElementNS(SVG, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("width", String(size || 18));
    s.setAttribute("height", String(size || 18));
    s.setAttribute("aria-hidden", "true");
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("d", PATH[name]);
    p.setAttribute("fill", "currentColor");
    s.appendChild(p);
    return s;
  }
  const playing = () => (spotify() ? sp.playing : !audio.paused && !!audio.getAttribute("src"));
  const isOn = () => setting("play", true) !== false;

  const CSS = `
    .mm-spk { position: relative; display: inline-grid; place-items: center; width: 40px; height: 40px; padding: 0; border-radius: 50%;
      border: 1px solid rgba(255,255,255,.14); background: rgba(12,14,20,.72); color: #a3a6ad; cursor: pointer; transition: color .16s, border-color .16s; }
    .mm-spk:hover, .mm-spk.gp-focus, .mm-spk.rlc-gp-focus, .mm-spk:focus-visible, .mm-spk.open { color: #f3f3f5; border-color: rgba(240,199,104,.55); outline: none; }
    .mm-spk.on { color: #e5b453; }
    .mm-spk.on::after { content: ""; position: absolute; right: 6px; bottom: 6px; width: 6px; height: 6px; border-radius: 50%; background: #e5b453; box-shadow: 0 0 8px rgba(229,180,83,.7); }
    .mm-float { position: fixed; top: 12px; right: 150px; z-index: 2147483600; }
    .mm-card { position: fixed; z-index: 2147483601; width: 320px; box-sizing: border-box; padding: 18px 20px 16px; border-radius: 18px;
      background: linear-gradient(180deg, #171a20, #111318); border: 1px solid rgba(255,255,255,.13); box-shadow: 0 24px 60px rgba(0,0,0,.55);
      color: #f3f3f5; font-family: "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif; animation: mm-in .14s ease-out; }
    @keyframes mm-in { from { opacity: 0; transform: translateY(-4px); } }
    .mm-k { color: #e5b453; font-size: 11.5px; font-weight: 650; letter-spacing: .2em; text-transform: uppercase; }
    .mm-t { margin: 4px 0 2px; font-size: 16px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .mm-s { color: #6d7179; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .mm-ctl { display: flex; align-items: center; justify-content: center; gap: 14px; margin: 14px 0 12px; }
    .mm-b { display: inline-grid; place-items: center; width: 40px; height: 40px; padding: 0; border-radius: 50%; border: 1px solid rgba(255,255,255,.14);
      background: rgba(12,14,20,.55); color: #f3f3f5; cursor: pointer; transition: border-color .16s, background .16s, transform .12s; }
    .mm-b:hover, .mm-b.gp-focus, .mm-b.rlc-gp-focus, .mm-b:focus-visible { border-color: rgba(255,255,255,.35); background: rgba(255,255,255,.06); outline: none; }
    .mm-b.main { width: 52px; height: 52px; border: 0; background: linear-gradient(180deg, #f3cd72, #d9a943); color: #17130a; box-shadow: 0 8px 24px rgba(229,180,83,.3); }
    .mm-b.main:hover, .mm-b.main.gp-focus, .mm-b.main.rlc-gp-focus, .mm-b.main:focus-visible { transform: translateY(-1px); background: linear-gradient(180deg, #f6d687, #e0b250); }
    .mm-b:disabled { opacity: .45; cursor: default; }
    .mm-vol { display: flex; align-items: center; gap: 10px; color: #a3a6ad; }
    .mm-vol input { flex: 1; min-width: 0; accent-color: #e5b453; cursor: pointer; }
    .mm-vol b { min-width: 34px; text-align: right; color: #f3f3f5; font: 700 13px Bahnschrift, "Segoe UI", sans-serif; }
    .mm-open { display: block; width: 100%; margin-top: 12px; padding: 8px 12px; border-radius: 999px; border: 1px solid rgba(255,255,255,.14);
      background: transparent; color: #a3a6ad; font: inherit; font-size: 13px; font-weight: 600; text-align: center; cursor: pointer; }
    .mm-open:hover, .mm-open.gp-focus, .mm-open.rlc-gp-focus { color: #f3f3f5; border-color: rgba(255,255,255,.3); }
    .mm-seg { display: flex; gap: 4px; padding: 4px; border-radius: 999px; background: rgba(0,0,0,.28); border: 1px solid rgba(255,255,255,.1); }
    .mm-seg button { flex: 1; min-width: 0; padding: 7px 10px; border: 1px solid transparent; border-radius: 999px; background: transparent; color: #a3a6ad; font: inherit; font-size: 13px; font-weight: 600; text-align: center; white-space: nowrap; cursor: pointer; }
    .mm-seg button.on { background: rgba(255,255,255,.13); color: #f3f3f5; }
    .mm-seg.top button.on.sp { background: #1ed760; color: #06210f; }
    .mm-seg button:hover, .mm-seg button.gp-focus, .mm-seg button.rlc-gp-focus, .mm-seg button:focus-visible { border-color: rgba(255,255,255,.5); outline: none; }
    .mm-now { display: flex; align-items: center; gap: 12px; margin-top: 14px; }
    .mm-now > div { flex: 1; min-width: 0; }
    .mm-art { width: 56px; height: 56px; flex: none; border-radius: 8px; object-fit: cover; background: rgba(255,255,255,.06); }
    .mm-match { display: flex; align-items: center; gap: 10px; margin-top: 12px; color: #a3a6ad; font-size: 13px; }
    .mm-match .mm-seg { flex: 1; } .mm-match .mm-seg button { padding: 5px 6px; font-size: 12.5px; }
    .mm-b.on { color: #1ed760; border-color: rgba(30,215,96,.55); }
    .mm-quick { padding: 4px 2px 2px; }
    .mm-quick .mm-ctl { margin: 10px 0 8px; }
  `;
  ui.addStyle(CSS);
  {
    const st = document.createElement("style");
    st.dataset.rlcMenuMusic = "1";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  /** what to show under the title */
  function subText() {
    if (!isOn()) return t("Musik ist aus", "Music is off");
    // the folder is in the install (Documents\RL Career Core, or AppData\Local\RLC BoostHub when Documents is in
    // OneDrive): the button below opens it, wherever it is
    if (!tracks.length) return t("Lege Lieder in den Ordner «music» von BoostHub", "Put songs into BoostHub's \"music\" folder");
    if (match && choice("inMatch", false) !== true) return t("Pause, solange du spielst", "Paused while you play");
    return t("{n} Lieder im Ordner", "{n} tracks in the folder", { n: tracks.length });
  }

  /**
   * back · play/pause · next, and the volume: for the card and the L2 foot (key: focus keys' prefix). Only nodes:
   * the card redraws with replaceChildren, which would show a null as the text "null".
   */
  function controls(key) {
    const on = onSpotify();
    const tab = (id, label) => h("button", { type: "button", class: [id === "spotify" && "sp", (id === "spotify") === on && "on"].filter(Boolean).join(" "), "data-mm": `from-${id}`, "data-focus-key": `${key}/from-${id}`, "aria-pressed": String((id === "spotify") === on) }, label);
    return [h("div", { class: "mm-seg top" }, tab("spotify", "Spotify"), tab("own", t("Eigene Musik", "Own music"))), ...(on ? spotifyControls(key) : ownControls(key))];
  }
  /** in a match: one press, without a way into the settings */
  function matchRow(key, options, now) {
    return h(
      "div",
      { class: "mm-match" },
      h("span", null, t("Im Match", "In a match")),
      h("div", { class: "mm-seg" }, options.map(([id, label]) => h("button", { type: "button", class: id === now ? "on" : "", "data-mm": `match-${id}`, "data-focus-key": `${key}/match-${id}`, "aria-pressed": String(id === now) }, label)))
    );
  }

  /** the word under the song, or what is missing; null when all is well */
  function spotifyWord() {
    if (!spotify()) return t("Steuere dein Spotify von hier aus. Ohne Anmeldung, auch ohne Premium.", "Control your Spotify from here. No sign-in, no Premium needed.");
    if (sp.link === "none") return t("Dieses Windows kann andere Player nicht steuern (es braucht Windows 10 ab 1809).", "This Windows cannot control other players (it needs Windows 10 from 1809 on).");
    if (sp.link === "broken") return t("Die Verbindung zu Spotify klappt gerade nicht.", "The connection to Spotify does not work right now.");
    if (sp.link !== "on") return t("Verbinde mit Spotify …", "Connecting to Spotify …");
    if (!sp.there) return t("Spotify ist auf diesem PC nicht installiert.", "Spotify is not installed on this PC.");
    if (!sp.open) return t("Spotify ist noch zu.", "Spotify is not open yet.");
    if (!sp.title) return t("Drück auf Abspielen oder starte ein Lied in Spotify.", "Press play or start a song in Spotify.");
    return null;
  }
  let volSent = 0;
  let spVol = null;
  function spotifyControls(key) {
    const word = spotifyWord();
    const usable = spotify() && sp.link === "on" && sp.open;
    const big = (what, label) => h("button", { type: "button", class: "mm-open", "data-mm": what, "data-focus-key": `${key}/${what}` }, label);
    const b = (what, icon, label, cls, size) => h("button", { type: "button", class: `mm-b${cls || ""}`, "data-mm": what, "data-focus-key": `${key}/${what}`, title: label, "aria-label": label }, glyph(icon, size || 18));
    if (spVol !== null && sp.volume === spVol) spVol = null;
    const vol = spVol === null ? sp.volume : spVol;
    const volVal = h("b", null, String(vol));
    const put = (v, now) => {
      spVol = v;
      volVal.textContent = String(v);
      // while it is dragged a few times a second, and once where it stops
      if (!now && Date.now() - volSent < 150) return;
      volSent = Date.now();
      tell({ volume: v });
    };
    return [
      h(
        "div",
        { class: "mm-now" },
        usable && cover.url ? h("img", { class: "mm-art", src: cover.url, alt: "" }) : null,
        h(
          "div",
          null,
          h("div", { class: "mm-t" }, usable && sp.title ? sp.title : "Spotify"),
          h("div", { class: "mm-s", style: word ? "white-space: normal" : null }, word || sp.artist)
        )
      ),
      !spotify() || sp.link === "broken" ? big("connect", t("Mit Spotify verbinden", "Connect Spotify")) : null,
      spotify() && sp.link === "on" && sp.there && !sp.open ? big("open", t("Spotify öffnen", "Open Spotify")) : null,
      usable
        ? h(
            "div",
            { class: "mm-ctl" },
            b("prev", "prev", t("Zurück", "Back")),
            b("toggle", sp.playing ? "pause" : "play", sp.playing ? t("Pause", "Pause") : t("Abspielen", "Play"), " main", 22),
            b("next", "next", t("Nächstes Lied", "Next track")),
            sp.shuffle === null ? null : b("shuffle", "shuffle", t("Zufällige Reihenfolge", "Shuffle"), sp.shuffle ? " on" : "")
          )
        : null,
      usable && typeof vol === "number"
        ? h(
            "div",
            { class: "mm-vol" },
            glyph(vol ? "speaker" : "mute", 16),
            h("input", {
              type: "range",
              min: "0",
              max: "100",
              step: "1",
              value: String(vol),
              "data-focus-key": `${key}/volume`,
              "aria-label": t("Lautstärke von Spotify", "Spotify's volume"),
              oninput: (e) => put(Number(e.target.value) || 0, false),
              onchange: (e) => put(Number(e.target.value) || 0, true),
            }),
            volVal
          )
        : null,
      spotify() ? matchRow(key, [["play", t("Weiter", "Play on")], ["quiet", t("Leiser", "Quieter")], ["pause", t("Pause", "Pause")]], choice("spotifyMatch", "play")) : null,
    ].filter(Boolean);
  }

  function ownControls(key) {
    const c = current();
    const none = !tracks.length;
    const vol = Math.round(volume() * 100);
    const volVal = h("b", null, String(vol));
    const slider = h("input", {
      type: "range",
      min: "0",
      max: "100",
      step: "1",
      value: String(vol),
      "data-focus-key": `${key}/volume`,
      "aria-label": t("Lautstärke", "Volume"),
      oninput: (e) => {
        const v = Number(e.target.value) || 0;
        volLocal = v;
        volVal.textContent = String(v);
        if (!fading) audio.volume = v / 100;
      },
      onchange: (e) => {
        const v = Number(e.target.value) || 0;
        volLocal = v;
        ctx.settings.set("volume", v);
      },
    });
    return [
      h("div", { class: "mm-k", style: "margin-top: 14px" }, playing() ? t("Läuft gerade", "Now playing") : t("Musik", "Music")),
      h("div", { class: "mm-t" }, c ? c.title : none ? t("Keine Musik", "No music") : t("Bereit", "Ready")),
      h("div", { class: "mm-s" }, subText()),
      h(
        "div",
        { class: "mm-ctl" },
        h("button", { type: "button", class: "mm-b", "data-mm": "prev", "data-focus-key": `${key}/prev`, disabled: none ? true : null, title: t("Zurück", "Back") }, glyph("prev", 18)),
        h("button", { type: "button", class: "mm-b main", "data-mm": "toggle", "data-focus-key": `${key}/toggle`, disabled: none ? true : null, title: playing() ? t("Pause", "Pause") : t("Abspielen", "Play") }, glyph(playing() ? "pause" : "play", 22)),
        h("button", { type: "button", class: "mm-b", "data-mm": "next", "data-focus-key": `${key}/next`, disabled: none ? true : null, title: t("Nächstes Lied", "Next track") }, glyph("next", 18))
      ),
      h("div", { class: "mm-vol" }, glyph(vol ? "speaker" : "mute", 16), slider, volVal),
      none ? h("button", { type: "button", class: "mm-open", "data-mm": "folder", "data-focus-key": `${key}/folder` }, t("Musikordner öffnen", "Open the music folder")) : null,
      none ? null : matchRow(key, [["on", t("Weiter", "Play on")], ["off", t("Pause", "Pause")]], choice("inMatch", false) === true ? "on" : "off"),
    ].filter(Boolean);
  }

  /** back: to the start of the track after 3 seconds, else the one before */
  function prev() {
    if (!tracks.length) return;
    if (audio.currentTime > 3 && audio.getAttribute("src")) {
      audio.currentTime = 0;
      return;
    }
    playAt(at <= 0 ? order.length - 1 : at - 1);
  }
  function press(what) {
    if (what === "from-spotify" || what === "connect") {
      ownTab = false;
      sp = { ...sp, link: "starting" };
      choose("source", "spotify");
      if (what === "connect") tell({ what });
      apply();
      return redraw();
    }
    if (what === "from-own") {
      ownTab = true;
      if (spotify()) choose("source", "own");
      sp = { ...sp, link: "off", playing: false };
      apply();
      return redraw();
    }
    if (what.startsWith("match-")) {
      const v = what.slice(6);
      if (v === "on" || v === "off") choose("inMatch", v === "on");
      else choose("spotifyMatch", v);
      apply();
      return redraw();
    }
    if (spotify()) {
      // shown at once; what Spotify really does comes a moment later
      if (what === "toggle") sp = { ...sp, playing: !sp.playing };
      if (what === "shuffle") sp = { ...sp, shuffle: !sp.shuffle };
      tell({ what });
      redraw();
      // and if it did not (Spotify refused it), the button shows that too
      lastSig = "";
      return void setTimeout(askSpotify, 1800);
    }
    if (what === "folder") return ctx.invoke("openFolder").catch(() => {});
    if (!isOn()) {
      // a press on the player switches the music on
      playLocal = true;
      lastPlay = true;
      ctx.settings.set("play", true);
    }
    userPaused = false;
    if (what === "next") next();
    else if (what === "prev") prev();
    else if (what === "toggle") {
      if (playing()) userPaused = true;
      apply();
    }
    redraw();
  }

  // the card (in the game's page, fixed under the speaker that opened it)
  let card = null;
  let cardFrom = null;
  function closeCard() {
    if (card) card.remove();
    card = null;
    if (cardFrom) cardFrom.classList.remove("open");
    cardFrom = null;
  }
  function openCard(btn) {
    if (card) return closeCard();
    cardFrom = btn;
    btn.classList.add("open");
    card = h("div", { class: "mm-card", role: "dialog", "aria-label": t("Musik", "Music") }, controls("music"));
    const r = btn.getBoundingClientRect();
    card.style.top = `${Math.round(r.bottom + 10)}px`;
    card.style.right = `${Math.max(12, Math.round(window.innerWidth - r.right))}px`;
    document.body.appendChild(card);
    const first = card.querySelector('[data-mm="toggle"]:not([disabled])') || card.querySelector("button, input");
    if (first) first.focus({ preventScroll: true });
  }
  function redraw() {
    if (card && card.isConnected) card.replaceChildren(...controls("music"));
    for (const b of speakers()) paintSpeaker(b);
    navNote();
    if (quickApi && quickApi.open()) quickApi.refresh();
  }

  function speakerEl(where) {
    const b = h("button", { type: "button", class: "mm-spk", "data-mm-speaker": where, "data-focus-key": `music/speaker/${where}`, title: t("Musik", "Music"), "aria-label": t("Musik", "Music") });
    paintSpeaker(b);
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openCard(b);
    });
    return b;
  }
  function paintSpeaker(b) {
    b.replaceChildren(glyph(spotify() ? (sp.playing ? "speaker" : "mute") : isOn() && !userPaused ? "speaker" : "mute", 19));
    b.classList.toggle("on", playing());
  }
  const shellRoot = () => {
    const host = window.RLC && RLC.shell && RLC.shell.pageEl;
    return host ? host.getRootNode() : null;
  };
  function speakers() {
    const out = [...document.querySelectorAll("[data-mm-speaker]")];
    const root = shellRoot();
    if (root && root !== document) out.push(...root.querySelectorAll("[data-mm-speaker]"));
    return out;
  }

  // in the career there is no speaker: the controls are in the quick navigation (hold L2), and its chip in the top
  // bar shows small moving bars while a track plays (the user's wish: the top bar stays as it is)
  function navNote() {
    if (typeof ui.setNavNote !== "function") return;
    const c = spotify() ? (sp.title ? sp : null) : current();
    ui.setNavNote(playing() ? { kind: "music", title: c ? c.title : t("Musik", "Music") } : null);
  }

  // on the start screens (no top bar): the same speaker floats in the top right corner
  let floatEl = null;
  function syncFloat() {
    const chrome = !!(window.RLC && RLC.shell && RLC.shell.chrome);
    const want = !chrome && !document.querySelector("#app .rlc-page-open") && document.body;
    if (want && !floatEl) {
      floatEl = h("div", { class: "mm-float" }, speakerEl("menu"));
      document.body.appendChild(floatEl);
    } else if (!want && floatEl) {
      floatEl.remove();
      floatEl = null;
      if (cardFrom && !cardFrom.isConnected) closeCard();
    }
  }
  setInterval(syncFloat, 700);
  syncFloat();

  // a click outside the card closes it; Escape too
  document.addEventListener(
    "click",
    (e) => {
      const path = typeof e.composedPath === "function" ? e.composedPath() : [e.target];
      const hit = path.find((n) => n && n.dataset && n.dataset.mm);
      if (hit) {
        e.preventDefault();
        e.stopPropagation();
        press(hit.dataset.mm);
        return;
      }
      if (card && !path.includes(card) && !path.some((n) => n && n.dataset && n.dataset.mmSpeaker)) closeCard();
    },
    true
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (card && (e.key === "Escape" || e.key === "Backspace")) {
        e.preventDefault();
        e.stopPropagation();
        const from = cardFrom;
        closeCard();
        if (from && from.isConnected) from.focus({ preventScroll: true });
      }
    },
    true
  );

  /** redraw the player where it shows (speaker, card, L2 foot) when what it shows changed */
  let lastSig = "";
  function refresh() {
    const c = current();
    const sig = [tracks.length, isOn(), playing(), c ? c.url : "", match, userPaused, choice("inMatch", false), onSpotify(), ...(spotify() ? [sp.link, sp.there, sp.open, sp.playing, sp.title, sp.artist, sp.shuffle, sp.volume === null, cover.song, choice("spotifyMatch", "play")] : [])].join("|");
    if (sig === lastSig) return;
    lastSig = sig;
    redraw();
  }

  // ------------------------------------------------------------------ the same controls in the quick navigation (hold L2)

  let quickApi = null;
  if (typeof ui.addQuickFoot === "function") {
    ui.addQuickFoot({
      id: "menu-music",
      order: 10,
      render(el, api) {
        quickApi = { refresh: api.refresh, open: () => el.isConnected && !el.closest(".rlc-quick.hidden") };
        el.append(h("div", { class: "mm-quick" }, controls("quick/music")));
      },
    });
  }
};
