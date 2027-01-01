// @ts-check
"use strict";

/**
 * ranked-tournaments/ui.js (window + in-game Broadcast OS):
 *  - Lives directly inside the Ranked Play tab (both Electron Ranked window & Rocket League In-Game Ranked!)
 *  - Shows Current Tournament + live XX:00 countdown (Host clock in Co-op) + Next 2 Scheduled Tournaments
 *  - Independent Tournament MMR & Rank emblem (contrasted with regular Ranked rank!)
 *  - Register / Cancel Registration anytime before XX:00 (locks Ranked queue while registered!)
 *  - Live 32-Team Bracket (Bo1 R32/R16/QF, Bo3 Semis/Grand Finals) with Play in Rocket League / Simulate (solo)
 *  - Official Season-Synced Colored Tournament Winner Titles (S26 Pink SSL, Red GC, Lime Green, White SSL)
 *  - Rare Creator Collab offer Accept/Decline & Dominant SSL Org Interest progress
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const mp = () => (typeof RLC !== "undefined" && /** @type {any} */ (RLC).megapack) || null;
  const langNow = () => {
    if (mp()) return mp().langNow();
    try {
      const l = ctx.i18n ? (typeof ctx.i18n.language === "function" ? ctx.i18n.language() : ctx.i18n.language) : "en";
      const s = String(l || "en").toLowerCase();
      return s.startsWith("ru") ? "ru" : s.startsWith("de") ? "de" : "en";
    } catch { return "en"; }
  };
  const tr = (/** @type {any} */ o, /** @type {Record<string, any>} */ vars) => {
    if (mp()) return mp().tr(o, vars);
    if (o == null) return "";
    const raw = typeof o === "string" ? o : (o[langNow()] ?? o.en ?? o.ru ?? o.de ?? Object.values(o)[0] ?? "");
    return String(raw).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m));
  };
  const igAct = (/** @type {any} */ page, /** @type {string} */ action, /** @type {any} */ payload, /** @type {any} */ okMsg) =>
    page.do(async () => {
      const r = await ctx.invoke(action, payload);
      if (r && r.ok === false) return { error: r.message || r.error || tr({ en: "Action unavailable right now.", ru: "Действие пока недоступно.", de: "Aktion derzeit nicht möglich." }) };
      refreshCache();
      return r;
    }, okMsg ? tr(okMsg) : null);

  // ------------------------------------------------------------------ started at once (the default): pick a mode, play

  const NOW = [
    { id: "3v3", title: { en: "3v3 Soccar", ru: "3v3 Обычный", de: "3v3 Soccar" } },
    { id: "2v2", title: { en: "2v2 Soccar", ru: "2v2 Обычный", de: "2v2 Soccar" } },
    { id: "2v2_heatseeker", title: { en: "Heatseeker 2v2", ru: "Heatseeker 2v2", de: "Heatseeker 2v2" } },
    { id: "3v3_heatseeker", title: { en: "Heatseeker 3v3", ru: "Heatseeker 3v3", de: "Heatseeker 3v3" } },
  ];
  /** why no tournament can be started, or "" */
  const nowWhy = (/** @type {any} */ v) =>
    v.instant.guest
      ? tr({ en: `${v.instant.host} starts the tournament for your party. You are in it by yourself.`, ru: `${v.instant.host} запускает турнир для пати. Ты попадёшь в него автоматически.`, de: `${v.instant.host} startet das Turnier für eure Party. Du bist dann von selbst dabei.` })
      : !v.instant.left
        ? tr({ en: "Played for today. The next tournament opens tomorrow.", ru: "На сегодня всё. Следующий турнир откроется завтра.", de: "Für heute gespielt. Das nächste Turnier öffnet morgen." })
        : "";
  const nowSub = (/** @type {any} */ v) =>
    nowWhy(v) ||
    (v.instant.second
      ? tr({ en: "SECOND CHANCE: out in the first round, one more try today.", ru: "ВТОРОЙ ШАНС: вылет в первом раунде, ещё одна попытка сегодня.", de: "ZWEITE CHANCE: Raus in der ersten Runde, heute noch ein Versuch." })
      : v.instant.limit
        ? tr({ en: "32 teams, one tournament a day. It starts at once.", ru: "32 команды, один турнир в день. Старт сразу.", de: "32 Teams, ein Turnier pro Tag. Es geht sofort los." })
        : tr({ en: "32 teams. It starts at once.", ru: "32 команды. Старт сразу.", de: "32 Teams. Es geht sofort los." }));
  const tooBig = (/** @type {any} */ v, /** @type {string} */ id) => v.partyMates.length + 1 > Number(id[0]);
  /** only friends in the team: it gets a name of its own */
  const ownName = (/** @type {any} */ v, /** @type {string} */ id) => v.instant.full > 0 && v.instant.full + 1 === Number(id[0]);
  const bpText = (/** @type {number} */ n) => `${Number(n || 0).toLocaleString("en-US")} BP`;
  /** what the tournament paid (the item shop, inventory/points.js payout): lines of [what, how much] */
  const paidRows = (/** @type {any} */ p) => !p ? [] : [
    [tr({ en: "For the place", ru: "За место", de: "Für den Platz" }), `+${bpText(p.base)}`],
    [p.bonus ? tr({ en: "Bonus, one of the week's three best", ru: "Бонус: топ-3 недели", de: "Bonus: unter den drei besten der Woche" }) : tr({ en: "No bonus: three better ones this week", ru: "Без бонуса: три результата недели лучше", de: "Kein Bonus: drei bessere diese Woche" }), p.bonus ? `+${bpText(p.bonus)}` : "–"],
    [tr({ en: "Earned", ru: "Заработано", de: "Verdient" }), `+${bpText(p.total)}`, "good"],
  ];
  /** a guest of a party: with the host or against them */
  const rivalText = (/** @type {any} */ v) => v.instant.rival
    ? { title: tr({ en: "You play against your friend", ru: "Ты играешь против друга", de: "Du spielst gegen deinen Freund" }), sub: tr({ en: "A team of your own in the same bracket. Press to play together again", ru: "Своя команда в той же сетке. Нажми, чтобы снова играть вместе", de: "Ein eigenes Team im selben Turnierbaum. Drücken: wieder zusammen spielen" }) }
    : { title: tr({ en: "Play against each other", ru: "Играть друг против друга", de: "Gegeneinander spielen" }), sub: tr({ en: "You get a team of your own in your friend's bracket", ru: "У тебя будет своя команда в сетке друга", de: "Du bekommst ein eigenes Team im Turnier deines Freundes" }) };
  const RIVAL = { en: "Done. It counts for the next tournament your friend starts.", ru: "Готово. Со следующего турнира друга.", de: "Erledigt. Es gilt ab dem nächsten Turnier deines Freundes." };
  const againstText = (/** @type {any} */ v) => tr({ en: `Against you: ${v.instant.against.join(", ")}`, ru: `Против тебя: ${v.instant.against.join(", ")}`, de: `Gegen dich: ${v.instant.against.join(", ")}` });
  const STARTED = { en: "Your tournament is on. Good luck!", ru: "Турнир начался. Удачи!", de: "Dein Turnier läuft. Viel Glück!" };

  // Inject Ranked Tournaments styles into BoostHub Desktop Hub Shadow DOM!
  if (ctx.ui && typeof ctx.ui.addStyle === "function") {
    ctx.ui.addStyle(`
.rt-banner { margin-top:14px; padding:16px 18px; border-radius:14px; background:linear-gradient(135deg,rgba(20,24,34,.94),rgba(14,17,25,.96)); border:1px solid rgba(229,180,83,.28); border-left:3px solid #e5b453; box-shadow:0 12px 30px rgba(0,0,0,.32); display:flex; flex-direction:column; gap:12px; }
.rt-banner.heatseeker { border-left-color:#a855f7; border-color:rgba(168,85,247,.35); }
.rt-banner.registered { border-left-color:#4fd48b; border-color:rgba(79,212,139,.42); }
.rt-head { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
.rt-head-l { display:flex; align-items:center; gap:12px; }
.rt-title { margin:0; font-size:15px; font-weight:800; letter-spacing:.05em; text-transform:uppercase; color:#f4f6fb; }
.rt-sub { font-size:12.5px; color:rgba(244,246,251,.68); margin-top:2px; }
.rt-countdown { font-family:"IBM Plex Mono",ui-monospace,monospace; font-variant-numeric:tabular-nums; font-size:15px; font-weight:700; padding:5px 11px; border-radius:999px; background:rgba(229,180,83,.16); border:1px solid rgba(229,180,83,.45); color:#f6d98e; }
.rt-countdown.live { background:rgba(79,212,139,.18); border-color:rgba(79,212,139,.5); color:#4fd48b; }
.rt-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; }
@media (max-width:960px) { .rt-grid { grid-template-columns:1fr; } }
.rt-slot { padding:10px 12px; border-radius:10px; background:rgba(255,255,255,.035); border:1px solid rgba(255,255,255,.08); display:flex; flex-direction:column; gap:4px; }
.rt-slot.now { background:rgba(229,180,83,.08); border-color:rgba(229,180,83,.32); }
.rt-slot-time { font-family:"IBM Plex Mono",ui-monospace,monospace; font-size:12px; font-weight:700; color:#f6d98e; }
.rt-slot-mode { font-size:13.5px; font-weight:700; color:#f4f6fb; }
.rt-slot-meta { font-size:11.5px; color:rgba(244,246,251,.58); }
.rt-title-chip { display:inline-flex; align-items:center; gap:6px; padding:5px 11px; border-radius:7px; font-size:12px; font-weight:800; letter-spacing:.06em; text-transform:uppercase; background:rgba(12,15,22,.85); border:1px solid rgba(255,255,255,.14); }
.rt-title-chip.look-white { color:#e8edf5; }
.rt-title-chip.look-lime { color:#9bff00; border-color:rgba(155,255,0,.45); text-shadow:0 0 8px rgba(155,255,0,.55); }
.rt-title-chip.look-red { color:#ff3824; border-color:rgba(255,40,0,.55); text-shadow:0 0 11px rgba(255,40,0,.85); }
.rt-title-chip.look-ssl { color:#f4fffb; border-color:rgba(240,255,249,.55); text-shadow:0 0 12px rgba(240,255,249,.9); }
.rt-title-chip.look-pink { color:#ff8ddd; border-color:rgba(255,141,221,.6); text-shadow:0 0 13px rgba(255,141,221,.92); }
.rt-pips { display:inline-flex; gap:6px; align-items:center; }
.rt-pip { width:14px; height:14px; border-radius:50%; border:2px solid rgba(255,255,255,.25); background:rgba(255,255,255,.05); }
.rt-pip.on { background:#e5b453; border-color:#f6d98e; box-shadow:0 0 8px rgba(229,180,83,.65); }
.rt-pip.on.pink { background:#ff8ddd; border-color:#ffc2ee; box-shadow:0 0 10px rgba(255,141,221,.85); }
.rt-pip.on.red { background:#ff2800; border-color:#ff7a63; box-shadow:0 0 10px rgba(255,40,0,.8); }
.rt-pip.on.lime { background:#9bff00; border-color:#ccff75; box-shadow:0 0 9px rgba(155,255,0,.7); }
.rt-bracket { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:8px; }
.rt-match { padding:9px 11px; border-radius:9px; background:rgba(255,255,255,.03); border:1px solid rgba(255,255,255,.08); font-size:12px; }
.rt-match.mine { border-color:rgba(229,180,83,.6); background:rgba(229,180,83,.1); }
.rt-match-row { display:flex; justify-content:space-between; gap:6px; padding:2px 0; }
.rt-match-row.win { color:#4fd48b; font-weight:700; }
.rt-actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.rt-btn { padding:8px 14px; border-radius:9px; border:1px solid rgba(255,255,255,.15); background:rgba(255,255,255,.06); color:#f4f6fb; font-size:12.5px; font-weight:700; cursor:pointer; }
.rt-btn.gold { background:linear-gradient(135deg,#e5b453,#c48c2c); color:#0b0e14; border-color:#f6d98e; }
.rt-btn.danger { background:rgba(240,106,106,.16); border-color:rgba(240,106,106,.45); color:#f06a6a; }
.rt-btn:disabled { opacity:.45; cursor:not-allowed; }
.rt-top3 { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; }
.rt-top3-slot { display:flex; align-items:center; gap:9px; padding:8px 10px; border-radius:9px; background:rgba(255,255,255,.04); border:1px solid rgba(255,255,255,.1); }
.rt-top3-slot.p1 { border-color:rgba(229,180,83,.6); background:rgba(229,180,83,.12); }
.rt-top3-slot.empty { opacity:.45; justify-content:center; }
.rt-top3-slot b { display:block; font-size:13.5px; color:#f4f6fb; line-height:1.15; }
.rt-top3-slot small { display:block; font-size:11px; color:rgba(244,246,251,.62); }
    `);
  }

  // Local cached view for instant synchronous reads on Ranked screen + 1s live countdown + Electron live redraw hook
  let alive = true;
  /** @type {Set<any>} */
  const timers = new Set();
  /** @type {any} */
  let cached = null;
  let fetching = false;
  let again = false;
  let lastFetch = 0;
  let clockOffsetFromCache = 0;
  let openOnBracket = false;
  /** @type {(() => void) | null} */
  let activeWindowDraw = null;

  function refreshCache() {
    if (!alive) return;
    // something changed while the answer was on its way: that answer may be the old one, so ask once more
    if (fetching) return void (again = true);
    fetching = true;
    again = false;
    lastFetch = Date.now();
    ctx.invoke("view")
      .then((v) => {
        if (!alive || typeof document === "undefined") return;
        cached = v && v.active ? v : null;
        if (cached && cached.schedule && Number.isFinite(cached.schedule.nowMs)) {
          clockOffsetFromCache = cached.schedule.nowMs - Date.now();
        }
        if (typeof activeWindowDraw === "function") activeWindowDraw();
        if (typeof RLC !== "undefined" && RLC.ingame && typeof RLC.ingame.update === "function") RLC.ingame.update();
      })
      .catch(() => {})
      .finally(() => { fetching = false; if (again) refreshCache(); });
  }

  if (ctx.events && typeof ctx.events.on === "function") {
    ctx.events.on("game:career-loaded", () => { cached = null; clockOffsetFromCache = 0; refreshCache(); });
  }
  /** Pleasant 3-note tournament kickoff chime (Web Audio API — zero external file dependencies) */
  function playStartChime() {
    try {
      const AC = typeof window !== "undefined" && (window.AudioContext || /** @type {any} */ (window).webkitAudioContext);
      if (!AC) return;
      const ac = new AC();
      const notes = [659.25, 830.61, 987.77]; // E5 -> G#5 -> B5
      const t0 = ac.currentTime;
      notes.forEach((freq, i) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t0 + i * 0.11);
        gain.gain.setValueAtTime(0.0001, t0 + i * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.11, t0 + i * 0.11 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.11 + 0.34);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(t0 + i * 0.11);
        osc.stop(t0 + i * 0.11 + 0.38);
      });
      setTimeout(() => { try { ac.close(); } catch {} }, 900);
    } catch {}
  }

  ctx.on("updated", () => refreshCache());
  ctx.on("started", (/** @type {any} */ info) => {
    refreshCache();
    if (info && info.instant) return; // whoever pressed the button knows
    playStartChime();
    const label = info?.label ? ` (${info.label})` : "";
    const msg = tr({
      en: `Ranked Tournament STARTED${label}! Join the match within 30:00 in Ranked.`,
      ru: `Ранкед-турнир НАЧАЛСЯ${label}! Зайди в матч в течение 30:00 во вкладке Ranked.`,
      de: `Ranked-Turnier GESTARTET${label}! Tritt dem Match innerhalb von 30:00 in Ranked bei.`,
    });
    if (ctx.ui.toast) ctx.ui.toast(msg, "success");
    if (typeof ctx.ui.notify === "function") {
      try { ctx.ui.notify({ title: tr({ en: "Tournament Started!", ru: "Турнир начался!", de: "Turnier gestartet!" }), text: msg }); } catch {}
    }
  });

  const liveNowMs = () => Date.now() + clockOffsetFromCache;
  const fmtMMSS = (/** @type {number} */ ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  };
  /**
   * The career's snapshot, only until the plugin's own view is here: the snapshot is as old as the hub's last redraw. It
   * still said "registered" after cancelling, and after leaving a bracket, and ranked stayed locked.
   */
  const snap = () => (cached ? null : ctx.snapshot() || null);

  /** Synchronous lock message for ranked.js / ranked/ui.js when user is registered or in an active bracket */
  function blockReason() {
    const sn = snap();
    if (cached && cached.blockedQueue) {
      if (cached.registration) {
        const left = fmtMMSS(cached.registration.startsAtMs - liveNowMs());
        return tr({
          en: `Registered for ${cached.registration.clock} Tournament (${left}) — cancel registration to queue Ranked.`,
          ru: `Регистрация на турнир в ${cached.registration.clock} (${left}) — отмени её, чтобы пойти в Ranked.`,
          de: `Für das ${cached.registration.clock}-Turnier angemeldet (${left}) – abmelden für Ranked.`,
        });
      }
      return cached.blockedQueue.message || tr({ en: "Active Ranked Tournament in progress.", ru: "Идёт активный Ранкед-турнир.", de: "Aktives Ranked-Turnier läuft." });
    }
    if (sn && sn.liveBracket) {
      return tr({ en: "Active Ranked Tournament in progress — finish or leave the bracket first.", ru: "Идёт активный Ранкед-турнир — сначала доиграй или выйди из сетки.", de: "Aktives Ranked-Turnier läuft." });
    }
    if (sn && sn.registered) {
      const left = sn.regStartsAtMs ? fmtMMSS(sn.regStartsAtMs - liveNowMs()) : "";
      return tr({
        en: `Registered for ${sn.regClock || "XX:00"} Tournament${left ? ` (${left})` : ""} — cancel registration to queue Ranked.`,
        ru: `Регистрация на турнир в ${sn.regClock || "XX:00"}${left ? ` (${left})` : ""} — отмени её, чтобы пойти в Ranked.`,
        de: `Für das ${sn.regClock || "XX:00"}-Turnier angemeldet – abmelden für Ranked.`,
      });
    }
    return "";
  }

  /** Colored/glowing title chip (exact Rocket League look!) */
  function titleChip(/** @type {string} */ text, /** @type {string} */ look) {
    const cls = ["rt-title-chip", `look-${look || "white"}`];
    return h("span", { class: cls }, text);
  }

  function progressPips(/** @type {number} */ wins, /** @type {string} */ coloredLook) {
    const tone = coloredLook === "pink" ? "pink" : coloredLook === "red" ? "red" : "lime";
    return h(
      "span",
      { class: "rt-pips" },
      [0, 1, 2].map((i) => h("i", { class: ["rt-pip", i < wins && "on", i < wins && wins >= 3 && tone] }))
    );
  }

  // Inject In-Game Broadcast OS styles for glowing colored titles & pips inside Rocket League
  ctx.ingame.addStyle(`
    .rt-ig-chip { display:inline-flex; align-items:center; padding:6px 12px; border-radius:8px; font-weight:800; font-size:17px; letter-spacing:.05em; text-transform:uppercase; background:rgba(10,13,20,.82); border:1px solid rgba(255,255,255,.16); margin:4px 0; }
    .rt-ig-chip.look-white { color:#eef2f7; }
    .rt-ig-chip.look-lime { color:#9bff00; border-color:rgba(155,255,0,.5); text-shadow:0 0 10px rgba(155,255,0,.6); }
    .rt-ig-chip.look-red { color:#ff3824; border-color:rgba(255,40,0,.6); text-shadow:0 0 12px rgba(255,40,0,.85); }
    .rt-ig-chip.look-ssl { color:#f4fffb; border-color:rgba(240,255,249,.6); text-shadow:0 0 12px rgba(240,255,249,.9); }
    .rt-ig-chip.look-pink { color:#ff8ddd; border-color:rgba(255,141,221,.65); text-shadow:0 0 14px rgba(255,141,221,.95); }
    .rt-ig-pips { display:inline-flex; gap:8px; align-items:center; margin-left:10px; }
    .rt-ig-pip { width:14px; height:14px; border-radius:50%; border:2px solid rgba(255,255,255,.3); background:rgba(255,255,255,.06); display:inline-block; }
    .rt-ig-pip.on { background:#e5b453; border-color:#f6d98e; box-shadow:0 0 8px rgba(229,180,83,.7); }
    .rt-ig-pip.on.pink { background:#ff8ddd; border-color:#ffc2ee; box-shadow:0 0 12px rgba(255,141,221,.9); }
    .rt-ig-pip.on.red { background:#ff2800; border-color:#ff7a63; box-shadow:0 0 12px rgba(255,40,0,.85); }
    .rt-ig-pip.on.lime { background:#9bff00; border-color:#ccff75; box-shadow:0 0 10px rgba(155,255,0,.75); }
    .g-left:has(> .g-cards.g-4pack) { top: 246px !important; }
    .g-left:has(> .g-cards.g-4pack) .g-sec { margin-bottom: 8px !important; font-size: 24px !important; }
    #ig .ig-screen[data-screen="tab/ranked.play"] .rk-extra { margin-top: 8px !important; }
    /* four cards, the extra modes and the bar below share the height: 280 to 924 of 1080 lines */
    .g-cards.g-4pack { gap: 10px !important; }
    .g-cards.g-4pack .g-card { min-height: 124px !important; grid-template-columns: 124px 1fr auto !important; padding: 6px 14px 6px 6px !important; }
    .g-cards.g-4pack .g-card .g-art :is(img, svg) { width: 76px !important; height: 76px !important; }
    .g-cards.g-4pack .g-card .g-txt { padding: 2px 0 !important; }
    .g-cards.g-4pack .g-card .g-txt > b { font-size: 25px !important; line-height: 1.14 !important; margin-bottom: 2px !important; }
    .g-cards.g-4pack .g-card .g-txt > span { font-size: 17px !important; line-height: 1.3 !important; }
    .g-cards.g-4pack .g-card .g-txt > span.l1 { font-size: 18.5px !important; }
    .g-cards.g-4pack .g-card .g-txt > span span { display: inline; font-size: inherit; line-height: inherit; color: inherit; }
    /* the tournament card has two lines instead of three: what it says may take two */
    .g-cards.g-4pack .g-card[data-focus-key="ranked/mode/tournaments"] .g-txt > span.l1 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: normal; text-wrap: balance; }
    .g-cards.g-4pack .g-side { height: 84px !important; width: 164px !important; gap: 6px !important; }
    .rt-ig-top3 { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; margin-top:10px; }
    .rt-ig-t3 { display:flex; align-items:center; gap:9px; padding:8px 10px; border-radius:9px; background:rgba(255,255,255,.05); border:1.5px solid rgba(146,178,208,.22); }
    .rt-ig-t3.p1 { border-color:rgba(229,180,83,.72); background:rgba(229,180,83,.14); }
    .rt-ig-t3.empty { opacity:.42; justify-content:center; min-height:58px; }
    .rt-ig-t3 b { display:block; font-size:18px; line-height:1.1; color:#fff; }
    .rt-ig-t3 small { display:block; font-size:13.5px; color:var(--dim); }
  `);

  function igTitleChip(/** @type {string} */ text, /** @type {string} */ look) {
    return h("span", { class: ["rt-ig-chip", `look-${look || "white"}`] }, text);
  }

  // ------------------------------------------------------------------ In-Game Broadcast OS Overlay (over Ranked!)

  const tourneyOverlay = ctx.ingame.over("ranked-tournaments.hub", (ui) => ({
    title: { en: "Ranked Tournaments", ru: "Ранкед-турниры", de: "Ranked-Turniere" },
    sub: (v) => {
      if (!v || !v.active) return "";
      const cur = v.schedule.current;
      if (v.instant) return `S${v.seasonNo} · ${tr({ en: "Tourney Rank", ru: "Ранг турниров", de: "Turnier-Rang" })}: ${v.tournRank.short} (${v.tournMmr} MMR)`;
      const clockTag = v.schedule.clock.isGuest ? ` · ${tr({ en: "Host Clock", ru: "Время хоста", de: "Host-Zeit" })}` : "";
      return `S${v.seasonNo} · ${tr({ en: "Tourney Rank", ru: "Ранг турниров", de: "Turnier-Rang" })}: ${v.tournRank.short} (${v.tournMmr} MMR) · ${cur.clock} ${tr(cur.label)}${clockTag}`;
    },
    place: "ranked",
    every: 2000,
    load: () => ctx.invoke("view").then((v) => {
      cached = v && v.active ? v : null;
      if (cached && cached.schedule) clockOffsetFromCache = cached.schedule.nowMs - Date.now();
      return v;
    }),
    parts: (v) => [
      v && v.instant ? { id: "schedule", title: { en: "Play", ru: "Играть", de: "Spielen" }, badge: v.instant.second ? 1 : 0 } : { id: "schedule", title: { en: "Schedule & Check-In", ru: "Расписание и Регистрация", de: "Zeitplan & Anmeldung" } },
      { id: "bracket", title: { en: "32-Team Bracket", ru: "Сетка (32 команды)", de: "32-Team-Bracket" }, badge: v && v.bracket && v.bracket.status === "active" ? "LIVE" : 0 },
      { id: "titles", title: { en: "Titles, Collabs & History", ru: "Титулы, Коллабы и История", de: "Titel & Verlauf" }, badge: v && v.pendingCollab ? 1 : 0 },
    ],
    view: (v, part, page) => {
      if (openOnBracket && part !== "bracket") {
        openOnBracket = false;
        page.go("bracket");
        return {};
      }
      openOnBracket = false;
      if (!v || !v.active) {
        return { left: { nodes: [ui.empty("trophy", tr({ en: "Ranked Tournaments unavailable", ru: "Ранкед-турниры недоступны", de: "Ranked-Turniere nicht verfügbar" }), "")] } };
      }

      const rkEmb = (tier, size) => (typeof RLC !== "undefined" && RLC.ranked && typeof RLC.ranked.emblem === "function" ? RLC.ranked.emblem(tier, size) : ui.icon("trophy", size));
      const cur = v.schedule.current;
      const reg = v.registration;
      const b = v.bracket;
      const msLeft = Math.max(0, (reg ? reg.startsAtMs : cur.startsAtMs) - liveNowMs());
      const cdText = fmtMMSS(msLeft);

      // ---- PART 2: LIVE 32-TEAM BRACKET
      if (part === "bracket") {
        if (!b) {
          return {
            left: {
              title: tr({ en: "32-Team Bracket", ru: "Турнирная сетка", de: "32-Team-Bracket" }),
              nodes: [
                ui.empty(
                  "trophy",
                  v.instant
                    ? tr({ en: "Pick a mode under Play", ru: "Выбери режим во вкладке «Играть»", de: "Wähle unter «Spielen» einen Modus" })
                    : reg
                    ? tr({ en: `Registered for ${reg.clock} (${cdText})`, ru: `Регистрация на ${reg.clock} (${cdText})`, de: `Angemeldet für ${reg.clock} (${cdText})` })
                    : tr({ en: "No active bracket yet", ru: "Сетка пока не запущена", de: "Kein aktives Bracket" }),
                  v.instant ? "" : tr({ en: "Register on Schedule & Check-In — the 32-team bracket locks strictly at XX:00!", ru: "Зарегистрируйся на вкладке «Расписание» — сетка на 32 команды стартует ровно в XX:00!", de: "Melde dich im Zeitplan an – das 32-Team-Bracket startet genau um XX:00!" })
                ),
              ],
            },
            right: {
              title: tr({ en: "Bracket Format", ru: "Формат сетки", de: "Format" }),
              nodes: [
                ui.panel(
                  tr({ en: "Official Rocket League Rules", ru: "Правила Rocket League", de: "Offizielle Regeln" }),
                  ui.kv([
                    [tr({ en: "Teams", ru: "Команд", de: "Teams" }), "32"],
                    [tr({ en: "R32 / R16 / QF", ru: "1/16, 1/8, 1/4", de: "R32 / R16 / VF" }), "Bo1"],
                    [tr({ en: "Semis & Grand Finals", ru: "Полуфинал и Финал", de: "HF & Finale" }), "Bo3"],
                    [tr({ en: "Heatseeker Rule", ru: "Правило Heatseeker", de: "Heatseeker" }), tr({ en: "First to 7 · Unlimited Boost", ru: "До 7 голов · Безлим буст", de: "Bis 7 Tore · Unlimited Boost" })],
                  ])
                ),
              ],
            },
          };
        }

        const rIdx = Math.min(b.round, v.roundsMeta.length - 1);
        const rDef = v.roundsMeta[rIdx] || v.roundsMeta[0];
        const rMatches = b.rounds[rIdx] || [];
        const um = v.userMatch;
        const myTeam = b.teams[b.userTeamId];
        const oppTeam = um ? b.teams[um.aId === b.userTeamId ? um.bId : um.aId] : null;
        const starLine = (team) => (team?.players || []).map((p) => `${p.name}${p.isPro ? " [PRO]" : p.isCreator ? " [YT]" : p.isHuman && !p.isUser ? " [FRIEND]" : ""}`).join(" · ");

        return {
          left: {
            title: `${tr(rDef.label)} · ${String(b.modeId).toUpperCase().replace("_", " ")}`,
            nodes: [
              ui.scroll(
                "ig-rt/bracket",
                ui.panel(
                  b.status === "done"
                    ? tr({ en: `Tournament Complete — ${b.userFinish || "DONE"}`, ru: `Турнир завершён — ${b.userFinish || "ФИНИШ"}`, de: `Turnier beendet – ${b.userFinish || ""}` })
                    : tr({ en: "Current Round Matches", ru: "Матчи текущего раунда", de: "Matches der Runde" }),
                  ...rMatches.map((m, i) => {
                    const tA = b.teams[m.aId];
                    const tB = b.teams[m.bId];
                    const isMine = m.aId === b.userTeamId || m.bId === b.userTeamId;
                    const score = m.games.length ? `${m.aWins}-${m.bWins}` : `Bo${m.bestOf}`;
                    return ui.row({
                      key: `ig-rt/m/${m.id}`,
                      first: isMine || i === 0,
                      on: isMine,
                      title: `${tA ? tA.name : "TBD"}  vs  ${tB ? tB.name : "TBD"}`,
                      sub: isMine ? `${starLine(tA)}  |  ${starLine(tB)}` : `${tA?.mmr || "—"} vs ${tB?.mmr || "—"} MMR`,
                      side: m.done ? `${score} ✓` : score,
                    });
                  })
                )
              ),
            ],
          },
          right: {
            title: tr({ en: "Your Match & Controls", ru: "Твой матч и управление", de: "Dein Match" }),
            nodes: [
              ui.panel(
                um ? `${myTeam?.name || "YOU"} vs ${oppTeam?.name || "TBD"}` : (b.userWon ? tr({ en: "TOURNAMENT CHAMPION!", ru: "ЧЕМПИОН ТУРНИРА!", de: "TURNIERSIEGER!" }) : tr({ en: `Finished: ${b.userFinish}`, ru: `Итог: ${b.userFinish}`, de: `Ergebnis: ${b.userFinish}` })),
                ui.kv([
                  [tr({ en: "Round", ru: "Раунд", de: "Runde" }), tr(rDef.label)],
                  [tr({ en: "Series", ru: "Серия", de: "Serie" }), um ? `${um.aId === b.userTeamId ? um.aWins : um.bWins} – ${um.aId === b.userTeamId ? um.bWins : um.aWins} (Bo${um.bestOf})` : b.userFinish || "—"],
                  [tr({ en: "Your Squad", ru: "Твой состав", de: "Dein Team" }), starLine(myTeam)],
                  oppTeam ? [tr({ en: "Opponents", ru: "Соперники", de: "Gegner" }), starLine(oppTeam)] : null,
                  [tr({ en: "Tourney MMR Shift", ru: "Сдвиг Tourney MMR", de: "Turnier-MMR" }), `${(b.mmrDeltaTotal || 0) >= 0 ? "+" : ""}${b.mmrDeltaTotal || 0}`, (b.mmrDeltaTotal || 0) >= 0 ? "good" : "bad"],
                  ...paidRows(b.paid),
                ].filter(Boolean)),
                um
                  ? ui.buttons(
                      ui.button("ig-rt/play-rl", tr({ en: "Play in RL", ru: "Играть в RL", de: "In Rocket League spielen" }), () => igAct(page, "play", { how: "rl" }, { en: "Launching match in Rocket League!", ru: "Запуск матча в Rocket League!", de: "Match startet!" }), "play"),
                      ui.button("ig-rt/play-sim", tr({ en: "Simulate Game", ru: "Симулировать игру", de: "Simulieren" }), () => igAct(page, "play", { how: "sim" }, { en: "Game simulated!", ru: "Игра симулирована!", de: "Spiel simuliert!" }), "forward")
                    )
                  : null,
                ui.buttons(
                  ui.button("ig-rt/dismiss", tr({ en: b.status === "done" ? "Close Bracket" : "Leave Tournament", ru: b.status === "done" ? "Закрыть сетку" : "Покинуть турнир", de: b.status === "done" ? "Bracket schliessen" : "Turnier verlassen" }), () => igAct(page, "dismiss", {}, { en: "Bracket closed.", ru: "Сетка закрыта.", de: "Bracket geschlossen." }), "exit")
                )
              ),
            ],
          },
        };
      }

      // ---- PART 3: COLORED TITLES, RARE COLLABS & HISTORY
      if (part === "titles") {
        const tp = v.titleProgress;
        return {
          left: {
            title: tr({ en: `Season S${v.seasonNo} Colored Titles`, ru: `Цветные титулы сезона S${v.seasonNo}`, de: `Saison S${v.seasonNo} Titel` }),
            nodes: [
              ui.panel(
                tr({ en: "Title Color Mechanics (1 Win vs 3 Wins)", ru: "Механика окрашенных титулов (1 vs 3 победы)", de: "Farbige Titel (1 vs 3 Siege)" }),
                h("div", null, igTitleChip(tp.text, tp.baseLook), h("span", { style: "margin-left:10px;opacity:.75;font-size:17px" }, tp.baseUnlocked ? "✓ 1/1" : "0/1")),
                h(
                  "div",
                  { style: "margin-top:8px" },
                  igTitleChip(tp.text, tp.coloredLook),
                  h("span", { class: "rt-ig-pips" }, [0, 1, 2].map((i) => h("i", { class: ["rt-ig-pip", i < tp.wins && "on", i < tp.wins && tp.wins >= 3 && (tp.coloredLook === "pink" ? "pink" : tp.coloredLook === "red" ? "red" : "lime")] }))),
                  h("span", { style: "margin-left:8px;opacity:.8;font-size:17px" }, `${Math.min(3, tp.wins)}/3`)
                ),
                ui.line(tr({ en: "Win 3 tournaments at the same rank in one season to unlock the glowing colored title (Lime for Bronze–Champ, Red for GC, Pink for SSL)!", ru: "Выиграй 3 турнира одного ранга за сезон, чтобы открыть окрашенный светящийся титул (Зелёный для Бронзы–Чемпа, Красный для GC, Розовый для SSL)!", de: "Gewinne 3 Turniere desselben Rangs in einer Saison für den leuchtenden Titel (Grün, Rot für GC, Pink für SSL)!" }), "dim")
              ),
              ui.panel(
                tr({ en: "Earned Tournament Titles", ru: "Полученные титулы турниров", de: "Gewonnene Titel" }),
                ...(v.earnedTitles.length
                  ? v.earnedTitles.slice(0, 6).map((et) => h("div", null, igTitleChip(et.text, et.look)))
                  : [ui.line(tr({ en: "Win your first Ranked Tournament to unlock your S" + v.seasonNo + " title in Garage → Title!", ru: "Выиграй первый Ранкед-турнир, чтобы открыть титул S" + v.seasonNo + " в Гараже → Титулы!", de: "Gewinne dein erstes Turnier für deinen S" + v.seasonNo + "-Titel!" }), "dim")])
              ),
            ],
          },
          right: {
            title: tr({ en: "Collabs, SSL Scouting & History", ru: "Коллабы, Скаутинг SSL и История", de: "Collabs, Scouting & Verlauf" }),
            nodes: [
              v.pendingCollab
                ? ui.panel(
                    tr({ en: `RARE COLLAB: ${v.pendingCollab.creatorName}`, ru: `РЕДКИЙ КОЛЛАБ: ${v.pendingCollab.creatorName}`, de: `COLLAB: ${v.pendingCollab.creatorName}` }),
                    ui.line(tr({ en: `Joint video offer after your tournament run (+${v.pendingCollab.rewardFollowers} followers, $${v.pendingCollab.rewardCash})`, ru: `Совместное видео после турнира (+${v.pendingCollab.rewardFollowers} фолловеров, $${v.pendingCollab.rewardCash})`, de: `Video-Collab (+${v.pendingCollab.rewardFollowers} Follower, $${v.pendingCollab.rewardCash})` }), "g-warn"),
                    ui.buttons(
                      ui.button("ig-rt/col-yes", tr({ en: "Accept Collab", ru: "Принять коллаб", de: "Annehmen" }), () => igAct(page, "collab", { decision: "accept" }, { en: "Collab video filmed & posted!", ru: "Совместное видео вышло!", de: "Collab veröffentlicht!" }), "check"),
                      ui.button("ig-rt/col-no", tr({ en: "Decline", ru: "Отказаться", de: "Ablehnen" }), () => igAct(page, "collab", { decision: "decline" }, { en: "Collab declined.", ru: "Отклонено.", de: "Abgelehnt." }), "close")
                    )
                  )
                : null,
              ui.panel(
                tr({ en: "SSL Dominance & Recent Runs", ru: "Доминация в SSL и История", de: "SSL-Dominanz & Verlauf" }),
                ui.kv([
                  [tr({ en: "Dominant SSL Wins (S" + v.seasonNo + ")", ru: "Доминантные SSL победы (S" + v.seasonNo + ")", de: "Dominante SSL-Siege" }), `${v.sslDominantWins} / 2`, v.sslDominantWins >= 2 ? "good" : ""],
                  [tr({ en: "Career Tourney Titles", ru: "Титулов за карьеру", de: "Turnier-Titel" }), String(v.tournTitlesCount || 0)],
                ]),
                ...(v.history.length
                  ? v.history.slice(0, 6).map((hRow, i) => ui.row({ key: `ig-rt/h/${i}`, title: `S${hRow.no} · ${String(hRow.modeId).toUpperCase().replace("_", " ")} · ${hRow.placementShort || hRow.finish}${hRow.forfeited ? ` (${tr({ en: "Forfeit", ru: "Тех. луз", de: "Aufgabe" })})` : ""}`, sub: `${hRow.rankLabel} · ${hRow.date || ""}`, side: `${hRow.mmrDelta >= 0 ? "+" : ""}${hRow.mmrDelta} MMR` }))
                  : [ui.line(tr({ en: "No completed tournaments yet.", ru: "Завершённых турниров пока нет.", de: "Noch keine Turniere beendet." }), "dim")])
              ),
            ],
          },
        };
      }

      // ---- PART 1 (DEFAULT): SCHEDULE (CURRENT + NEXT 2) & INDEPENDENT TOURNEY RANK (or Manager Scouting Radar!)
      if (v.careerMode === "manager") {
        return {
          left: {
            title: tr({ en: "Hourly Schedule & Tournament Watch", ru: "Расписание и Скаутинг Турниров", de: "Turnier-Scouting" }),
            nodes: [
              ui.panel(
                `${cur.clock} · ${tr(cur.label)} · ${tr({ en: "Starts in", ru: "Старт через", de: "Start in" })} ${cdText}`,
                ...v.schedule.upcoming.map((sl, i) => ui.row({ key: `ig-rt/mup/${i}`, title: `${sl.clock} · ${tr(sl.label)}`, side: sl.heatseeker ? "HEATSEEKER" : `${sl.teamSize}V${sl.teamSize}` }))
              ),
            ],
          },
          right: {
            title: tr({ en: "Recent S" + v.seasonNo + " AI Tournament Winners", ru: "Недавние победители турниров S" + v.seasonNo, de: "Aktuelle Turniersieger S" + v.seasonNo }),
            nodes: [
              ui.panel(
                tr({ en: "Scout Standout SSL/GC Grinders", ru: "Скаутинг звёзд турниров", de: "Top-Turnierspieler scouten" }),
                ...((v.aiWinners || []).length
                  ? v.aiWinners.slice(0, 6).map((w, i) =>
                      ui.row({
                        key: `ig-rt/aiw/${w.id || i}`,
                        first: i === 0,
                        title: `${w.playerName} (${w.rating} OVR · ${w.rankShort})`,
                        sub: `${w.titleText} · ${w.date}`,
                        side: tr({ en: "SCOUT", ru: "СКАУТ", de: "SCOUT" }),
                        run: () => igAct(page, "scoutWinner", { playerId: w.playerId }, { en: `Scouted ${w.playerName}!`, ru: `Скауты изучили ${w.playerName}!`, de: `${w.playerName} gescoutet!` }),
                      })
                    )
                  : [ui.line(tr({ en: "Advance career days to track AI pros winning hourly Ranked Tournaments.", ru: "Проматывай дни — AI-игроки будут выигрывать турниры и получать цветные титулы.", de: "Tage vorspulen für KI-Turniersieger." }), "dim")])
              ),
            ],
          },
        };
      }

      const tp = v.titleProgress;
      const shownClock = reg ? reg.clock : cur.clock;
      const shownLabel = reg ? (reg.slotId === cur.slotId ? tr(cur.label) : String(reg.modeId || "").replace("_", " ").toUpperCase()) : tr(cur.label);
      const clockNote = v.schedule.clock.isGuest
        ? tr({ en: `Synced to Host clock (${v.schedule.clock.hostName})`, ru: `Синхронизация по времени хоста (${v.schedule.clock.hostName})`, de: `Host-Zeit (${v.schedule.clock.hostName})` })
        : tr({ en: "Strict XX:00 hourly start · Cancel anytime before kickoff", ru: "Старт строго в XX:00 · Можно отменить и вернуться до старта", de: "Start genau um XX:00 · Jederzeit abmeldbar" });

      return {
        left: {
          title: v.instant ? tr({ en: "Start a tournament", ru: "Начать турнир", de: "Turnier starten" }) : tr({ en: "Current & Next 2 Tournaments", ru: "Текущий и 2 следующих турнира", de: "Aktuelles & nächste 2 Turniere" }),
          nodes: v.instant ? [
            ui.panel(null, ui.line(nowSub(v), v.instant.second ? "g-up" : ""), v.partyMates.length ? ui.line(tr({ en: `With ${v.partyMates.map((m) => m.name).join(", ")}`, ru: `Вместе с ${v.partyMates.map((m) => m.name).join(", ")}`, de: `Mit ${v.partyMates.map((m) => m.name).join(", ")}` }), "dim") : null, v.instant.against.length ? ui.line(againstText(v), "g-up") : null),
            v.instant.guest ? ui.row({ key: "ig-rt/rival", on: v.instant.rival, art: ui.icon ? ui.icon("users", 28) : null, ...rivalText(v), run: () => igAct(page, "rival", { on: !v.instant.rival }, RIVAL) }) : null,
            b && b.status === "active" && !b.userEliminated
              ? ui.row({ key: "ig-rt/open-live", first: true, on: true, title: tr({ en: "Your bracket", ru: "Твоя сетка", de: "Dein Turnierbaum" }), sub: tr(v.roundsMeta[b.round]?.label || "Live"), side: "LIVE", run: () => page.go("bracket") })
              : h("div", { class: "g-cards g-rows" }, NOW.map((m, i) => ui.row({
                  key: `ig-rt/now/${m.id}`, i, first: i === 0, art: ui.icon ? ui.icon("trophy", 28) : null, title: tr(m.title),
                  sub: ownName(v, m.id) ? tr({ en: `Your team: ${v.instant.teamName || "a name from the game"}`, ru: `Ваша команда: ${v.instant.teamName || "имя от игры"}`, de: `Euer Team: ${v.instant.teamName || "Name vom Spiel"}` }) : tooBig(v, m.id) ? tr({ en: `Your party has ${v.partyMates.length + 1} players`, ru: `В пати ${v.partyMates.length + 1} игрока`, de: `Eure Party hat ${v.partyMates.length + 1} Spieler` }) : tr({ en: "First rounds one match, from the semi-final on best of three", ru: "Первые раунды — одна игра, с полуфинала до двух побед", de: "Erste Runden ein Match, ab dem Halbfinale Best of 3" }),
                  off: !!nowWhy(v) || tooBig(v, m.id),
                  run: async () => {
                    await igAct(page, "startNow", { modeId: m.id }, STARTED);
                    openOnBracket = true;
                    page.go("bracket");
                  },
                }))),
          ].filter(Boolean) : [
            ui.panel(
              `${shownClock} · ${shownLabel} · ${tr({ en: "Starts in", ru: "Старт через", de: "Start in" })} ${cdText}`,
              ui.big([
                { label: tr({ en: "Kickoff", ru: "Старт", de: "Start" }), value: shownClock, sub: (reg ? reg.heatseeker : cur.heatseeker) ? "HEATSEEKER" : "SOCCAR" },
                { label: tr({ en: "Countdown", ru: "До старта", de: "Countdown" }), value: cdText, sub: reg ? tr({ en: "REGISTERED", ru: "ЗАРЕГИСТРИРОВАН", de: "ANGEMELDET" }) : tr({ en: "OPEN", ru: "ОТКРЫТО", de: "OFFEN" }) },
                { label: tr({ en: "Format", ru: "Формат", de: "Format" }), value: `${cur.teamSize}v${cur.teamSize}`, sub: "32 TEAMS" },
              ]),
              ui.line(clockNote, "dim"),
              reg
                ? ui.line(tr({ en: "Ranked queue is LOCKED while registered. Cancel registration anytime to queue Ranked, or re-register right before XX:00!", ru: "Очередь Ranked ЗАБЛОКИРОВАНА пока ты в регистрации. Отмени регистрацию для Ranked и вернись хоть за секунду до XX:00!", de: "Ranked ist während der Anmeldung gesperrt. Jederzeit abmeldbar!" }), "g-warn")
                : null,
              ...(b && b.status === "active" && !b.userEliminated
                ? [
                    ui.row({
                      key: "ig-rt/open-live",
                      first: true,
                      on: true,
                      title: tr({ en: "OPEN LIVE 32-TEAM BRACKET", ru: "ОТКРЫТЬ ЖИВУЮ СЕТКУ ТУРНИРА", de: "LIVE-BRACKET ÖFFNEN" }),
                      sub: tr(v.roundsMeta[b.round]?.label || "Live"),
                      side: "LIVE →",
                      run: () => page.go("bracket"),
                    }),
                  ]
                : reg
                  ? [
                      ui.row({
                        key: "ig-rt/unreg",
                        first: true,
                        title: tr({ en: "Cancel Registration (Unlock Ranked)", ru: "Отменить регистрацию (Разблокировать Ranked)", de: "Abmelden (Ranked freigeben)" }),
                        sub: tr({ en: "You can re-register right up until XX:00!", ru: "Сможешь зарегистрироваться снова в крайний момент до XX:00!", de: "Du kannst dich bis XX:00 erneut anmelden!" }),
                        side: "CANCEL",
                        run: () => igAct(page, "unregister", {}, { en: "Registration cancelled — Ranked unlocked!", ru: "Регистрация отменена — Ranked разблокирован!", de: "Abgemeldet – Ranked frei!" }),
                      }),
                    ]
                  : [
                      ui.row({
                        key: "ig-rt/reg",
                        first: true,
                        on: true,
                        title: tr({ en: `Register for ${cur.clock} ${tr(cur.label)}`, ru: `Зарегистрироваться на ${cur.clock} (${tr(cur.label)})`, de: `Für ${cur.clock} (${tr(cur.label)}) anmelden` }),
                        sub: v.partyMates.length
                          ? tr({ en: `With party: ${v.partyMates.map((m) => m.name).join(", ")}`, ru: `Вместе с пати: ${v.partyMates.map((m) => m.name).join(", ")}`, de: `Mit Party: ${v.partyMates.map((m) => m.name).join(", ")}` })
                          : tr({ en: "Locks Ranked queue until cancelled or finished", ru: "Блокирует Ranked до отмены или завершения турнира", de: "Sperrt Ranked bis zum Start oder Abmeldung" }),
                        side: "REGISTER",
                        run: () => igAct(page, "register", { separateTeam: false }, { en: `Registered for ${cur.clock} Ranked Tournament!`, ru: `Регистрация на турнир в ${cur.clock} подтверждена!`, de: "Angemeldet!" }),
                      }),
                      v.schedule.clock.isGuest
                        ? ui.row({
                            key: "ig-rt/reg-vs",
                            title: tr({ en: "Register as Separate Team (Play AGAINST Host/Friends!)", ru: "Регистрация отдельной командой (Играть ПРОТИВ друзей!)", de: "Als eigenes Team anmelden (GEGEN Freunde!)" }),
                            sub: tr({ en: "Join the exact same 32-team bracket on the opposite side!", ru: "Попадёшь в ту же сетку на 32 команды против друзей!", de: "Im selben 32-Team-Bracket gegen deine Freunde!" }),
                            side: "VS",
                            run: () => igAct(page, "register", { separateTeam: true }, { en: "Registered as rival stack in the same bracket!", ru: "Ты в той же сетке отдельной командой!", de: "Als eigenes Team angemeldet!" }),
                          })
                        : null,
                    ])
            ),
            ui.panel(
              tr({ en: "Next 2 Scheduled Tournaments", ru: "2 следующих турнира по расписанию", de: "Nächste 2 Turniere" }),
              ...v.schedule.upcoming.map((sl, i) =>
                ui.row({
                  key: `ig-rt/up/${i}`,
                  title: `${sl.clock}  ·  ${tr(sl.label)}`,
                  sub: sl.heatseeker ? tr({ en: "Extra Mode · Awards Season Rank Titles", ru: "Спецрежим · Даёт сезонные титулы по рангу", de: "Extra-Modus · Gibt Saison-Titel" }) : tr({ en: "Standard 32-Team Bracket · Full Tournament MMR", ru: "Сетка 32 команды · Полный Tournament MMR", de: "32-Team-Bracket · Volles Turnier-MMR" }),
                  side: sl.heatseeker ? "HEATSEEKER" : `${sl.teamSize}V${sl.teamSize}`,
                })
              )
            ),
          ],
        },
        right: {
          title: tr({ en: "Independent Tournament Rank", ru: "Отдельный ранг турниров", de: "Eigener Turnier-Rang" }),
          nodes: [
            ui.panel(
              `${tr({ en: "Season", ru: "Сезон", de: "Saison" })} S${v.seasonNo} · ${v.tournRank.label}`,
              h("div", { style: "display:flex;align-items:center;gap:14px;margin-bottom:8px" }, rkEmb(v.tournRank.i, 64), h("div", null, h("b", { style: "font-size:22px;display:block" }, `${v.tournMmr.toLocaleString("en-US")} MMR`), h("small", { style: "opacity:.72;font-size:16px" }, `${tr({ en: "Peak", ru: "Пик", de: "Bestwert" })}: ${v.tournPeakMmr.toLocaleString("en-US")} · ${v.tournWins}W-${Math.max(0, v.tournGames - v.tournWins)}L`))),
              ui.kv([
                [tr({ en: "Tournament Rank", ru: "Ранг в турнирах", de: "Turnier-Rang" }), `${v.tournRank.short} (${v.tournMmr} MMR)`, "good"],
                [tr({ en: "Regular Ranked", ru: "Обычный Ranked", de: "Normaler Ranked" }), v.rankedCompare ? `${v.rankedCompare.short} (${v.rankedCompare.mmr} MMR)` : "—"],
                [tr({ en: "Co-op Friends Signed Up", ru: "Друзей в этом слоте", de: "Freunde angemeldet" }), String(v.peerRegistrations.length + v.partyMates.filter((m) => m.coop).length)],
              ]),
              h("div", { style: "margin-top:8px" }, igTitleChip(tp.text, tp.wins >= 3 ? tp.coloredLook : tp.baseLook)),
              ui.meter(tr({ en: "Colored Title Progress (3 wins)", ru: "Прогресс цветного титула (3 победы)", de: "Farbiger Titel (3 Siege)" }), Math.min(1, tp.wins / 3), `${Math.min(3, tp.wins)} / 3`, tp.wins >= 3)
            ),
            ui.panel(
              tr({ en: "3 Best Weekly Placements (In-Game Week)", ru: "3 лучших результата за игровую неделю", de: "Top-3 Platzierungen (Spielwoche)" }),
              h(
                "div",
                { class: "rt-ig-top3" },
                ...[0, 1, 2].map((slotIdx) => {
                  const p = (v.weeklyTop3 || [])[slotIdx];
                  if (!p) return h("div", { class: "rt-ig-t3 empty" }, h("small", null, `#${slotIdx + 1} —`));
                  return h(
                    "div",
                    { class: ["rt-ig-t3", p.placementOrder === 1 && "p1"] },
                    rkEmb(p.rankTier, 36),
                    h("div", null, h("b", null, p.placementShort || p.finish), h("small", null, `${p.rankShort || ""} · ${String(p.modeId || "").replace("_", " ").toUpperCase()}`))
                  );
                })
              )
            ),
          ],
        },
      };
    },
  }));

  // ------------------------------------------------------------------ Inline Broadcast OS Card inside In-Game Ranked!

  function renderIngameCard(/** @type {any} */ ig, /** @type {any} */ rankedView, /** @type {any} */ live) {
    if (Date.now() - lastFetch > 4000) refreshCache();
    const sn = snap();
    if (!sn && !cached) return null;
    const tier = cached ? cached.tournRank.i : (sn?.tier ?? -1);
    const rankShort = cached ? cached.tournRank.short : (sn?.rankShort || "—");
    const tMmr = cached ? cached.tournMmr : (sn?.tournMmr || 0);
    const seasonNum = cached ? cached.seasonNo : (sn?.seasonNo || 24);
    const isLive = cached ? !!(cached.bracket && cached.bracket.status === "active" && !cached.bracket.userEliminated) : !!sn?.liveBracket;
    const isReg = cached ? !!cached.registration : !!sn?.registered;
    const now = cached ? !!cached.instant : !!sn?.instant;
    const nextClock = cached ? (cached.registration?.clock || cached.schedule.current.clock) : (sn?.regClock || sn?.nextClock || "XX:00");
    const nextLabel = cached
      ? tr(cached.registration ? (cached.schedule.current.slotId === cached.registration.slotId ? cached.schedule.current.label : { en: cached.registration.modeId.replace("_", " ").toUpperCase() }) : cached.schedule.current.label)
      : tr(sn?.nextLabel || "3v3 Soccar");
    // (the bracket that runs, not the next slot of the schedule)
    const liveLabel = String((cached && cached.bracket && cached.bracket.modeId) || sn?.liveModeId || "").replace("_heatseeker", " Heatseeker") || nextLabel;
    const targetMs = cached ? (cached.registration?.startsAtMs || cached.schedule.current.startsAtMs) : (sn?.regStartsAtMs || sn?.nextStartsAtMs || Date.now());
    const cdSpan = h("span", null, fmtMMSS(targetMs - liveNowMs()));
    const iv = setInterval(() => {
      if (!alive || typeof document === "undefined" || !cdSpan.isConnected) {
        clearInterval(iv);
        timers.delete(iv);
        return;
      }
      cdSpan.textContent = fmtMMSS(targetMs - liveNowMs());
    }, 1000);
    timers.add(iv);
    if (iv.unref) iv.unref();
    const emb = typeof RLC !== "undefined" && RLC.ranked && typeof RLC.ranked.emblem === "function" ? RLC.ranked.emblem(tier, 72) : ctx.icon("trophy", 64);
    void rankedView;

    return ig.card({
      key: "ranked/mode/tournaments",
      i: 3,
      on: isReg || isLive,
      art: emb,
      title: tr({ en: "RANKED TOURNAMENTS", ru: "РАНКЕД-ТУРНИРЫ", de: "RANKED-TURNIERE" }),
      plain: true,
      lines: [
        isLive
          ? tr({ en: `LIVE BRACKET · ${liveLabel}`, ru: `ЖИВАЯ СЕТКА · ${liveLabel}`, de: `LIVE-BRACKET · ${liveLabel}` })
          : now ? (cached && cached.instant ? nowSub(cached) : tr({ en: "32 teams, starts at once", ru: "32 команды, старт сразу", de: "32 Teams, startet sofort" })) : h("span", null, `${nextClock} · ${nextLabel} · `, tr({ en: "in ", ru: "через ", de: "in " }), cdSpan),
        `S${seasonNum} · ${tr({ en: "Tourney Rank", ru: "Турниры", de: "Turnier" })}: ${rankShort} (${Math.round(tMmr).toLocaleString("en-US")} MMR)`,
      ],
      side: isLive
        ? [ig.tag({ de: "LIVE", en: "LIVE" })]
        : isReg
          ? [ig.tag({ de: "Angemeldet", en: "Registered" }), h("small", null, tr({ en: "Ranked locked", ru: "Ranked закрыт", de: "Ranked gesperrt" }))]
          : tr({ en: "Open →", ru: "Открыть →", de: "Öffnen →" }),
      run: () => {
        if (live) return;
        tourneyOverlay.show();
      },
    });
  }

  function barLabel() {
    const sn = snap();
    const targetMs = cached ? (cached.registration?.startsAtMs || cached.schedule.current.startsAtMs) : (sn?.regStartsAtMs || sn?.nextStartsAtMs || 0);
    const cd = targetMs ? fmtMMSS(targetMs - liveNowMs()) : "";
    const isLive = cached ? !!(cached.bracket && cached.bracket.status === "active" && !cached.bracket.userEliminated) : !!sn?.liveBracket;
    if (isLive) return tr({ en: "Tourney LIVE", ru: "Турнир LIVE", de: "Turnier LIVE" });
    if (cached ? cached.instant : sn?.instant) return tr({ en: "Tournaments", ru: "Турниры", de: "Turniere" });
    return cd ? `${tr({ en: "Tournaments", ru: "Турниры", de: "Turniere" })} (${cd})` : tr({ en: "Tournaments", ru: "Турниры", de: "Turniere" });
  }

  /** Live-ticking DOM label for the bottom Tournaments button (stays 100% synced every second with the playlist card!) */
  function barNode() {
    const sn = snap();
    const isLive = cached ? !!(cached.bracket && cached.bracket.status === "active" && !cached.bracket.userEliminated) : !!sn?.liveBracket;
    if (isLive) return h("span", null, tr({ en: "Tourney LIVE", ru: "Турнир LIVE", de: "Turnier LIVE" }));
    const targetMs = cached ? (cached.registration?.startsAtMs || cached.schedule.current.startsAtMs) : (sn?.regStartsAtMs || sn?.nextStartsAtMs || 0);
    if (!targetMs || (cached ? cached.instant : sn?.instant)) return h("span", null, tr({ en: "Tournaments", ru: "Турниры", de: "Turniere" }));
    const cdSpan = h("span", null, fmtMMSS(targetMs - liveNowMs()));
    const iv = setInterval(() => {
      if (!alive || typeof document === "undefined" || !cdSpan.isConnected) {
        clearInterval(iv);
        timers.delete(iv);
        return;
      }
      cdSpan.textContent = fmtMMSS(targetMs - liveNowMs());
    }, 1000);
    timers.add(iv);
    if (iv.unref) iv.unref();
    return h("span", null, tr({ en: "Tournaments", ru: "Турниры", de: "Turniere" }), " (", cdSpan, ")");
  }

  /** Concise 1-line CTA lock reason for the Find Match button so it never overflows vertically */
  function blockShort() {
    const sn = snap();
    const isLive = cached ? !!(cached.bracket && cached.bracket.status === "active" && !cached.bracket.userEliminated) : !!sn?.liveBracket;
    if (isLive) return tr({ en: "Locked: Active Tournament", ru: "Закрыто: идёт турнир", de: "Gesperrt: Turnier läuft" });
    const regClock = cached?.registration?.clock || (sn?.registered ? sn.regClock : null);
    if (regClock) return tr({ en: `Locked: Registered for ${regClock} Tournament`, ru: `Закрыто: регистрация на ${regClock}`, de: `Gesperrt: ${regClock}-Turnier` });
    return "";
  }

  /** Live Tournament Join State for Ranked bottom bar: replaces Find Match with JOIN THE MATCH + 30:00 timer + LEAVE THE TOURNAMENT! */
  function liveJoinState() {
    const sn = snap();
    const b = cached && cached.bracket && cached.bracket.status === "active" && !cached.bracket.userEliminated ? cached.bracket : null;
    const isLive = !!b || !!sn?.liveBracket;
    if (!isLive) return null;
    const modeId = (b && b.modeId) || sn?.liveModeId || "3v3";
    const label = String(modeId).replace("_", " ").toUpperCase();
    const round = (b && cached?.roundsMeta?.[b.round] && tr(cached.roundsMeta[b.round].label)) || sn?.liveRound || "R32";
    const joinedOnce = b ? !!b.joinedOnce : !!sn?.liveJoinedOnce;
    const deadlineMs = !joinedOnce ? Number((b && b.joinDeadlineMs) || sn?.liveJoinDeadlineMs || 0) : 0;
    let deadlineNode = null;
    let subNode = null;
    if (deadlineMs > 0) {
      const rem = Math.max(0, deadlineMs - liveNowMs());
      if (rem <= 0) {
        refreshCache();
        return null;
      }
      const makeTickerSpan = () => {
        const sp = h("strong", null, fmtMMSS(deadlineMs - liveNowMs()));
        const iv = setInterval(() => {
          if (!alive || typeof document === "undefined" || !sp.isConnected) {
            clearInterval(iv);
            timers.delete(iv);
            return;
          }
          const left = deadlineMs - liveNowMs();
          sp.textContent = fmtMMSS(left);
          if (left <= 0) {
            clearInterval(iv);
            timers.delete(iv);
            refreshCache();
          }
        }, 1000);
        timers.add(iv);
        if (iv.unref) iv.unref();
        return sp;
      };
      deadlineNode = makeTickerSpan();
      subNode = h("span", null, `${round} · ${label} · `, makeTickerSpan());
    }
    return { label, round, deadlineNode, subNode };
  }

  /** Clicking JOIN THE MATCH on Ranked bar: opens Live 32-Team Bracket ready to launch RL match! */
  function joinLive() {
    if (tourneyOverlay && typeof tourneyOverlay.show === "function") {
      openOnBracket = true;
      tourneyOverlay.show();
    }
  }

  /** Clicking LEAVE THE TOURNAMENT on Ranked bar: deducts Round-1 Tournament MMR, logs forfeit in Last Results, unlocks Ranked! */
  async function leaveLive() {
    const r = await ctx.invoke("dismiss", {}).catch((e) => ({ ok: false, message: e.message }));
    refreshCache();
    if (r && r.ok) {
      const mmrTxt = r.mmrDelta ? ` (${r.mmrDelta} MMR)` : "";
      if (ctx.ui.toast) {
        ctx.ui.toast(
          tr({
            en: `Left tournament — Round 1 loss recorded${mmrTxt}. Ranked unlocked.`,
            ru: `Ты покинул турнир — засчитано поражение${mmrTxt}. Ranked разблокирован.`,
            de: `Turnier verlassen – Niederlage gewertet${mmrTxt}. Ranked frei.`,
          }),
          "info"
        );
      }
    }
  }

  // ------------------------------------------------------------------ Electron Window Panel inside Ranked → Play!

  function renderWindowPanel(_v, onChange) {
    const host = h("div", { class: "rt-window-slot" });
    const drawInto = async () => {
      if (!alive || typeof document === "undefined") return;
      const v = await ctx.invoke("view").catch(() => null);
      if (!alive || typeof document === "undefined") return;
      if (!v || !v.active) {
        host.replaceChildren();
        return;
      }
      cached = v;
      clockOffsetFromCache = v.schedule.nowMs - Date.now();
      const cur = v.schedule.current;
      const reg = v.registration;
      const b = v.bracket;
      const tp = v.titleProgress;

      const doAct = async (action, payload, okMsg) => {
        const r = await ctx.invoke(action, payload).catch((e) => ({ ok: false, message: e.message }));
        if (r && r.ok) {
          if (ctx.ui.toast && okMsg) ctx.ui.toast(tr(okMsg), "success");
          await drawInto();
          if (typeof onChange === "function") onChange();
        } else if (ctx.ui.toast) {
          ctx.ui.toast(r?.message || r?.error || tr({ en: "Action unavailable", ru: "Недоступно", de: "Nicht möglich" }), "error");
        }
      };

      const cdEl = h("span", { class: ["rt-countdown", (reg || b) && "live"] }, fmtMMSS((reg ? reg.startsAtMs : cur.startsAtMs) - liveNowMs()));
      const tmr = setInterval(() => {
        if (!alive || typeof document === "undefined" || !cdEl.isConnected) {
          clearInterval(tmr);
          timers.delete(tmr);
          return;
        }
        cdEl.textContent = fmtMMSS((reg ? reg.startsAtMs : cur.startsAtMs) - liveNowMs());
      }, 1000);
      timers.add(tmr);
      if (tmr.unref) tmr.unref();

      const emb = typeof RLC !== "undefined" && RLC.ranked && typeof RLC.ranked.emblem === "function" ? RLC.ranked.emblem(v.tournRank.i, 42) : null;
      const slots = v.instant ? [] : [cur, ...v.schedule.upcoming];
      const stepLabel = (i) => (v.schedule.scheduleMode === "15min" ? `+${i * 15}m` : `+${i}h`);

      // Ensure user's own match (including separateTeam VS Guest in match 8!) is always shown in Electron bracket preview
      const curRoundMatches = b ? (b.rounds[Math.min(b.round, v.roundsMeta.length - 1)] || []) : [];
      const shownMatches = b
        ? [
            ...curRoundMatches.filter((m) => m.aId === b.userTeamId || m.bId === b.userTeamId),
            ...curRoundMatches.filter((m) => m.aId !== b.userTeamId && m.bId !== b.userTeamId),
          ].slice(0, 8)
        : [];

      const bracketEl = b
        ? h(
            "div",
            { class: "rt-bracket" },
            ...shownMatches.map((m) => {
              const tA = b.teams[m.aId];
              const tB = b.teams[m.bId];
              const mine = m.aId === b.userTeamId || m.bId === b.userTeamId;
              return h(
                "div",
                { class: ["rt-match", mine && "mine"] },
                h("div", { class: ["rt-match-row", m.winnerId === m.aId && "win"] }, h("span", null, tA ? tA.name : "TBD"), h("b", null, String(m.aWins))),
                h("div", { class: ["rt-match-row", m.winnerId === m.bId && "win"] }, h("span", null, tB ? tB.name : "TBD"), h("b", null, String(m.bWins)))
              );
            })
          )
        : null;

      host.replaceChildren(
        h(
          "section",
          { class: ["rt-banner", !v.instant && cur.heatseeker && "heatseeker", (reg || b) && "registered"] },
          h(
            "div",
            { class: "rt-head" },
            h(
              "div",
              { class: "rt-head-l" },
              emb,
              h(
                "div",
                null,
                h("h3", { class: "rt-title" }, `${tr({ en: "Ranked Tournaments", ru: "Ранкед-турниры", de: "Ranked-Turniere" })} · S${v.seasonNo}`),
                h("div", { class: "rt-sub" }, v.careerMode === "manager"
                  ? tr({ en: "Manager Tournament Scouting Radar · Live Hourly Schedule", ru: "Менеджерский радар турниров · Почасовое расписание", de: "Manager Turnier-Scouting" })
                  : `${tr({ en: "Tourney Rank", ru: "Ранг турниров", de: "Turnier-Rang" })}: ${v.tournRank.label} (${v.tournMmr} MMR)${v.rankedCompare ? ` · ${tr({ en: "Ranked", ru: "Ranked", de: "Ranked" })}: ${v.rankedCompare.short}` : ""}`)
              )
            ),
            h("div", { class: "rt-actions" }, titleChip(tp.text, tp.wins >= 3 ? tp.coloredLook : tp.baseLook), progressPips(tp.wins, tp.coloredLook), v.instant ? null : cdEl)
          ),
          h(
            "div",
            { class: "rt-grid" },
            ...slots.map((sl, i) =>
              h(
                "div",
                { class: ["rt-slot", i === 0 && "now"] },
                h("div", { class: "rt-slot-time" }, `${sl.clock}${i === 0 ? ` · ${tr({ en: "CURRENT", ru: "ТЕКУЩИЙ", de: "AKTUELL" })}` : ` · ${stepLabel(i)}`}`),
                h("div", { class: "rt-slot-mode" }, tr(sl.label)),
                h("div", { class: "rt-slot-meta" }, sl.heatseeker ? tr({ en: "Heatseeker · Titles Enabled", ru: "Heatseeker · Титулы по рангу", de: "Heatseeker · Titel" }) : tr({ en: "32 Teams · Bo3 Semis & Finals", ru: "32 команды · Bo3 1/2 и Финал", de: "32 Teams · Bo3 HF & Finale" }))
              )
            )
          ),
          v.instant && !b ? h("p", { class: "rt-sub", style: { color: v.instant.second ? "#4fd48b" : "" } }, nowSub(v)) : null,
          bracketEl,
          b && b.paid ? h("div", { class: "rt-paid" }, paidRows(b.paid).map(([what, much]) => h("div", null, h("span", null, what), h("b", null, much)))) : null,
          v.instant && v.instant.against.length ? h("p", { class: "rt-sub" }, againstText(v)) : null,
          v.careerMode === "player"
            ? h(
                "div",
                { class: "rt-top3" },
                ...[0, 1, 2].map((slotIdx) => {
                  const p = (v.weeklyTop3 || [])[slotIdx];
                  if (!p) return h("div", { class: "rt-top3-slot empty" }, h("small", null, `${tr({ en: "Weekly Top", ru: "Топ недели", de: "Woche Top" })} #${slotIdx + 1} —`));
                  const pEmb = typeof RLC !== "undefined" && RLC.ranked && typeof RLC.ranked.emblem === "function" ? RLC.ranked.emblem(p.rankTier, 28) : null;
                  return h("div", { class: ["rt-top3-slot", p.placementOrder === 1 && "p1"] }, pEmb, h("div", null, h("b", null, p.placementShort || p.finish), h("small", null, `${p.rankShort || ""} · ${String(p.modeId || "").replace("_", " ").toUpperCase()}`)));
                })
              )
            : null,
          h(
            "div",
            { class: "rt-actions" },
            v.careerMode === "manager"
              ? (v.aiWinners || []).slice(0, 3).map((w) => h("button", { type: "button", class: "rt-btn gold", "data-focus-key": `rt/scout/${w.playerId}`, onclick: () => doAct("scoutWinner", { playerId: w.playerId }, { en: `Scouted ${w.playerName}!`, ru: `Скауты изучили ${w.playerName}!`, de: `${w.playerName} gescoutet!` }) }, `${tr({ en: "Scout", ru: "Скаут", de: "Scout" })}: ${w.playerName} (${w.rankShort})`))
              : [
                  b && v.userMatch
                    ? [
                        h("button", { type: "button", class: "rt-btn gold", "data-focus-key": "rt/play-rl", onclick: () => doAct("play", { how: "rl" }, { en: "Launching Rocket League match!", ru: "Запуск матча в Rocket League!", de: "Match startet!" }) }, tr({ en: b.heatseeker ? "Play Heatseeker in RL" : "Play Match in RL", ru: b.heatseeker ? "Играть Heatseeker в RL" : "Играть в RL", de: "In RL spielen" })),
                        h("button", { type: "button", class: "rt-btn", "data-focus-key": "rt/play-sim", onclick: () => doAct("play", { how: "sim" }, { en: "Game simulated!", ru: "Игра симулирована!", de: "Simuliert!" }) }, tr({ en: "Simulate Game", ru: "Симулировать", de: "Simulieren" })),
                      ]
                    : null,
                  b
                    ? h("button", { type: "button", class: "rt-btn danger", "data-focus-key": "rt/dismiss", onclick: () => doAct("dismiss", {}, { en: "Bracket closed.", ru: "Сетка закрыта.", de: "Geschlossen." }) }, tr({ en: b.status === "done" ? "Close Bracket" : "Leave Bracket", ru: b.status === "done" ? "Закрыть сетку" : "Выйти из сетки", de: "Schliessen" }))
                    : reg
                      ? h("button", { type: "button", class: "rt-btn danger", "data-focus-key": "rt/unreg", onclick: () => doAct("unregister", {}, { en: "Registration cancelled — Ranked unlocked!", ru: "Регистрация отменена — Ranked открыт!", de: "Abgemeldet!" }) }, tr({ en: `Cancel ${reg.clock} Registration`, ru: `Отменить регистрацию (${reg.clock})`, de: `Abmelden (${reg.clock})` }))
                      : v.instant && v.instant.guest
                        ? h("button", { type: "button", class: "rt-btn", "data-focus-key": "rt/rival", title: rivalText(v).sub, onclick: () => doAct("rival", { on: !v.instant.rival }, RIVAL) }, rivalText(v).title)
                      : v.instant
                        ? NOW.map((m) => h("button", { type: "button", class: "rt-btn gold", "data-focus-key": `rt/now/${m.id}`, disabled: !!nowWhy(v) || tooBig(v, m.id) || null, onclick: async () => {
                            await doAct("startNow", { modeId: m.id }, STARTED);
                          } }, tr(m.title)))
                        : [
                          h("button", { type: "button", class: "rt-btn gold", "data-focus-key": "rt/reg", onclick: () => doAct("register", { separateTeam: false }, { en: `Registered for ${cur.clock} Tournament! Ranked locked until start.`, ru: `Ты зарегистрирован на ${cur.clock}! Ranked заблокирован до старта.`, de: "Angemeldet!" }) }, tr({ en: `Register for ${cur.clock} (${tr(cur.label)})`, ru: `Регистрация на ${cur.clock} (${tr(cur.label)})`, de: `Anmelden für ${cur.clock}` })),
                          v.schedule && v.schedule.clock && v.schedule.clock.isGuest
                            ? h("button", { type: "button", class: "rt-btn", "data-focus-key": "rt/reg-vs", onclick: () => doAct("register", { separateTeam: true }, { en: `Registered Separate Team (VS Friends) for ${cur.clock}!`, ru: `Регистрация отдельной командой (против друзей) на ${cur.clock}!`, de: `Als eigenes Team für ${cur.clock} angemeldet!` }) }, tr({ en: "Register Separate Team (VS Friends)", ru: "Отдельной командой (VS друзья)", de: "Eigenes Team (VS Freunde)" }))
                            : null,
                        ],
                  v.pendingCollab
                    ? [
                        h("button", { type: "button", class: "rt-btn gold", "data-focus-key": "rt/collab", onclick: () => doAct("collab", { decision: "accept" }, { en: `Collab with ${v.pendingCollab.creatorName} filmed!`, ru: `Коллаб с ${v.pendingCollab.creatorName} снят!`, de: "Collab veröffentlicht!" }) }, tr({ en: `Accept Collab (${v.pendingCollab.creatorName})`, ru: `Принять коллаб (${v.pendingCollab.creatorName})`, de: `Collab (${v.pendingCollab.creatorName})` })),
                        h("button", { type: "button", class: "rt-btn danger", "data-focus-key": "rt/collab-no", onclick: () => doAct("collab", { decision: "decline" }, { en: "Collab declined.", ru: "Коллаб отклонён.", de: "Abgelehnt." }) }, tr({ en: "Decline", ru: "Отказаться", de: "Ablehnen" })),
                      ]
                    : null,
                ]
          )
        )
      );
    };
    activeWindowDraw = () => {
      if (!host.isConnected) {
        activeWindowDraw = null;
        return;
      }
      drawInto();
    };
    drawInto();
    return host;
  }

  // Expose unified bridge on RLC.rankedTournaments for ingame/ui/ranked.js and ranked/ui.js
  if (typeof RLC !== "undefined") {
    /** @type {any} */ (RLC).rankedTournaments = {
      open: () => tourneyOverlay.show(),
      blockReason,
      blockShort,
      barLabel,
      barNode,
      liveJoinState,
      joinLive,
      leaveLive,
      renderIngameCard,
      renderWindowPanel,
      sig: () => {
        const sn = snap();
        return JSON.stringify([sn && [sn.registered, sn.liveBracket, sn.liveJoinDeadlineMs, sn.liveJoinedOnce, sn.regSlotId, sn.tournMmr, sn.nextClock, sn.nextModeId], cached && [cached.tournMmr, cached.schedule?.current?.slotId, !!cached.blockedQueue, cached.registration?.slotId, cached.bracket?.round, cached.bracket?.status, cached.bracket?.joinedOnce, cached.bracket?.joinDeadlineMs]]);
      },
      refresh: refreshCache,
    };
  }

  refreshCache();

  return {
    deactivate() {
      alive = false;
      activeWindowDraw = null;
      for (const tmr of timers) clearInterval(tmr);
      timers.clear();
      if (typeof RLC !== "undefined") delete (/** @type {any} */ (RLC).rankedTournaments);
    },
  };
};
