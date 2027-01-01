// @ts-check
"use strict";

/**
 * Mechanics training (main process): half flip to flip reset, step by step, in free play. Our BakkesMod plugin does it
 * (bakkesmod/src/mech*.cpp: command and event "mechanics"); this side starts it, keeps the progress of the player on this
 * PC (not of a career: it is their own hands that learn) and the settings, which can be changed in both places.
 *
 * The lessons are a part of the training: every run that was clean is told to the plugin "training", which counts it for the
 * player of the open career like its other ways to train (XP of the day, the week's goal, days in a row).
 */
const R = require("./rules");

/** how long a start waits for Rocket League and its free play */
const COMES_MS = 150000;

module.exports = function activate(/** @type {any} */ ctx) {
  const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
  const bm = () => (ctx.services.has("bm-plugin") ? ctx.services.get("bm-plugin") : null);
  const status = () => {
    const s = bm();
    try {
      return (s && typeof s.status === "function" && s.status()) || { alive: false };
    } catch (e) {
      return { alive: false };
    }
  };

  // ------------------------------------------------------------------ what is kept

  const state = () => R.clean(ctx.data.load().state);
  function keep(/** @type {any} */ s) {
    ctx.data.load().state = R.clean(s);
    ctx.data.save();
  }

  // ------------------------------------------------------------------ to Rocket League

  const settings = () => R.toGame((k) => ctx.settings.get(k));
  const keys = () => R.keys((k) => ctx.settings.get(k));
  const on = () => ctx.settings.get("enabled") !== false;
  const send = (/** @type {any} */ p) => {
    const s = bm();
    return !!(s && typeof s.send === "function" && s.send("mechanics", p));
  };
  let taking = false; // the settings come from Rocket League just now: not back to it
  ctx.settings.onChange(() => {
    if (taking) return;
    if (!on()) stop();
    else if (status().alive) send({ settings: settings(), keys: keys() });
    ctx.ui.push("changed", {});
  });

  /** @type {{ lesson: string, at: number } | null} */ let wanted = null;
  /** @type {any} */ let timer = null;
  function stop() {
    wanted = null;
    clearInterval(timer);
    timer = null;
    if (status().mechanicsOn) send({ on: false });
  }
  /** Rocket League is there: off it goes. Free play opens by itself, the menu inside Rocket League steps aside */
  function go() {
    if (!wanted) return true;
    const s = status();
    if (!s.alive || !(Number(s.mechanics) >= R.needs(wanted.lesson))) return false;
    if (s.where !== "menu" && s.where !== "freeplay") return false;
    const lesson = wanted.lesson;
    if (!send({ on: true, lesson, settings: settings(), keys: keys(), state: { ...state(), settings: settings() } })) return false;
    wanted = null;
    ctx.log.info(`mechanics: ${lesson}`);
    return true;
  }
  const no = (/** @type {any} */ text) => ({ ok: false, text: ctx.t(text) });

  ctx.actions.register("start", (/** @type {any} */ p) => {
    const lesson = String((p && p.lesson) || "");
    if (!on()) return no(L("Das Mechanik-Training ist in den Einstellungen aus.", "Mechanics training is off in the settings."));
    if (!R.IDS.includes(lesson)) return no(L("Diese Lektion gibt es nicht.", "There is no such lesson."));
    const g = ctx.game.state();
    if (g && g.pendingMatch != null) return no(L("Erst das Match fertig spielen.", "Finish the match first."));
    if (!bm()) return no(L("Dafür muss «Auto-Presets» an sein: das Plugin in Rocket League gehört dazu.", "For this \"Car presets\" has to be on: the plugin in Rocket League belongs to it."));
    const s = status();
    if (s.alive && !(Number(s.mechanics) >= R.needs(lesson))) return no(L("Schliesse Rocket League einmal: das neue BoostHub-Plugin kommt beim nächsten Start hinein.", "Close Rocket League once: BoostHub's new plugin gets in at its next start."));
    if (s.alive && s.where !== "menu" && s.where !== "freeplay") return no(L("Geh in Rocket League zuerst aus dem Match oder der Wiederholung.", "Leave the match or the replay in Rocket League first."));
    wanted = { lesson, at: Date.now() };
    const there = go();
    clearInterval(timer);
    timer = there
      ? null
      : setInterval(() => {
          if (!go() && wanted && Date.now() - wanted.at < COMES_MS) return;
          if (wanted) ctx.log.info("mechanics: Rocket League did not come"), (wanted = null), ctx.ui.push("failed", {});
          clearInterval(timer);
          timer = null;
        }, 1000);
    if (timer && timer.unref) timer.unref();
    return { ok: true, open: !s.alive };
  });
  ctx.actions.register("stop", () => (stop(), { ok: true }), { duringMatch: true });
  ctx.actions.register("view", () => {
    const s = status();
    return { ok: true, on: on(), state: state(), running: !!s.mechanicsOn, waits: !!wanted, alive: !!s.alive };
  }, { duringMatch: true });
  ctx.actions.register("set", (/** @type {any} */ p) => {
    const list = /** @type {Record<string, any[]>} */ ({ mode: R.MODES, slow: R.SLOW, side: ["left", "right"], wait: R.WAITS, ghost: [true, false], inputs: [true, false] });
    if (!p || !list[p.key] || !list[p.key].includes(p.value)) return { ok: false };
    ctx.settings.set(p.key, p.value);
    return { ok: true };
  }, { duringMatch: true });

  /** in every career (the pages are not there without one) */
  ctx.ui.snapshot((/** @type {any} */ g) => (g ? { on: on() } : null));

  /** for the training: are the lessons there, and the one to go on with (null: all of them are learned); for the people who talk about them: what they are called */
  const moveOf = (/** @type {any} */ l) => (l ? R.MOVES.find((x) => x.id === l.move) || null : null);
  ctx.services.provide("mechanics", {
    version: 1,
    on,
    next: () => R.open(state()),
    /** a lesson's name as people say it, { de, en }: with its move, unless that is in it already ("Half flip: Drive away") */
    title: (/** @type {string} */ id) => {
      const l = R.LESSONS.find((x) => x.id === id);
      const m = moveOf(l);
      if (!l || !m) return null;
      const both = (/** @type {"de"|"en"} */ k) => (l.title[k].toLowerCase().includes(m.title[k].toLowerCase()) ? l.title[k] : `${m.title[k]}: ${l.title[k]}`);
      return { de: both("de"), en: both("en") };
    },
    /** the move a lesson belongs to, { title: { de, en }, last }: last, with this lesson it is learned from start to end */
    move: (/** @type {string} */ id) => {
      const l = R.LESSONS.find((x) => x.id === id);
      const m = moveOf(l);
      return l && m ? { title: m.title, last: R.LESSONS.filter((x) => x.move === l.move).pop() === l } : null;
    },
  });

  // ------------------------------------------------------------------ from Rocket League

  ctx.events.on("bm:mechanics", (/** @type {any} */ e) => {
    if (!e) return;
    if (e.state) {
      keep(e.state);
      const s = R.fromGame(e.state.settings);
      if (s) {
        taking = true;
        try {
          for (const [k, v] of Object.entries(s)) if (ctx.settings.get(k) !== v) ctx.settings.set(k, v);
        } finally {
          taking = false;
        }
      }
    }
    if (e.clean && R.IDS.includes(e.lesson) && ctx.services.has("training")) {
      const t = ctx.services.get("training");
      if (t && typeof t.lessonRun === "function") t.lessonRun({ lesson: e.lesson, clean: true, done: !!e.done });
    }
    ctx.ui.push("run", { off: !!e.off, lesson: e.lesson || null, clean: !!e.clean, done: !!e.done });
  });

  return { deactivate: stop };
};
