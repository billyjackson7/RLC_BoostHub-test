// @ts-check
"use strict";

/**
 * career-sync (window + in-game):
 * Exposes shared Broadcast OS UI helpers on RLC.megapack and renders the Live World Sync Monitor
 * (active conflict tags, Discord <-> RtP Discord chemistry mirror, NPC loyalty archetypes, active bot modifiers).
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;

  const langNow = () => {
    try {
      const l = ctx.i18n ? (typeof ctx.i18n.language === "function" ? ctx.i18n.language() : ctx.i18n.language) : "en";
      const s = String(l || "en").toLowerCase();
      return s.startsWith("ru") ? "ru" : s.startsWith("de") ? "de" : "en";
    } catch {
      return "en";
    }
  };
  const tr = (/** @type {any} */ o, /** @type {Record<string, any>} */ vars) => {
    if (o == null) return "";
    // the other languages come from the language packs, as for every plugin
    if (typeof o === "object" && o.en != null && typeof ctx.t === "function" && ctx.i18n && !/^(en|de|ru)/i.test(String(typeof ctx.i18n.language === "function" ? ctx.i18n.language() : ctx.i18n.language || "en"))) return ctx.t({ en: o.en, de: o.de ?? o.en }, vars);
    const raw = typeof o === "string" ? o : (o[langNow()] ?? o.en ?? o.ru ?? o.de ?? Object.values(o)[0] ?? "");
    return String(raw).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m));
  };

  // long titles and lines of these pages' cards stand on two lines instead of being cut off (their row grows with them)
  const PAGES = ["career-sync", "lifestyle-plus", "pro-circuit-ops", "legacy-pro-arc", "media-agents-drama", "live-meta-politics", "ranked-tournaments"].map((id) => `[data-screen^="tab/${id}"]`).join(", ");
  ctx.ingame.addStyle(`
    #ig .ig-screen:is(${PAGES}) .g-card .g-txt :is(b, span) { white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
    #ig .ig-screen:is(${PAGES}) .g-card .g-txt { padding: 10px 0; }
    #ig .ig-screen:is(${PAGES}) .g-row .g-txt small { white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
    #ig .ig-screen:is(${PAGES}) :is(p, .g-line, .ig-line) + :is(button, .g-row, .g-card) { margin-top: 16px; }
    #ig .ig-screen:is(${PAGES}) .g-card .g-txt b { font-size: 23px; }
    #ig .ig-screen:is(${PAGES}) .g-card .g-txt span { font-size: 17px; line-height: 1.3; }
  `);

  /** Smooth GPU-safe numeric counter (respects rlc-lite) */
  function animateNumber(/** @type {HTMLElement} */ el, /** @type {number} */ to, /** @type {(n: number) => string} */ fmt) {
    const f = fmt || ((n) => String(Math.round(n)));
    const lite = typeof document !== "undefined" && document.documentElement?.classList?.contains("rlc-lite");
    if (lite || typeof requestAnimationFrame !== "function") {
      el.textContent = f(to);
      return;
    }
    const start = Number(el.dataset.mpVal) || 0;
    el.dataset.mpVal = String(to);
    const t0 = performance.now();
    const dur = 320;
    const step = (/** @type {number} */ now) => {
      const p = Math.min(1, (now - t0) / dur);
      const ease = 1 - Math.pow(1 - p, 3);
      el.textContent = f(start + (to - start) * ease);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function pill(/** @type {any} */ text, /** @type {string} */ tone = "gold") {
    return h("span", { class: ["mp-pill", tone] }, tr(text));
  }

  function meter(/** @type {number} */ pct, /** @type {string} */ tone = "") {
    const w = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    return h("div", { class: ["mp-meter", tone] }, h("i", { style: `width:${w}%` }));
  }

  function btn(/** @type {any} */ label, /** @type {() => any} */ onClick, /** @type {{ kind?: string, key?: string, disabled?: boolean }} */ opts = {}) {
    return h(
      "button",
      {
        type: "button",
        class: ["mp-btn", opts.kind || ""],
        "data-focus-key": opts.key || null,
        disabled: !!opts.disabled,
        onclick: onClick,
      },
      tr(label)
    );
  }

  /** Refresh host game state so top-bar WEALTH / BUDGET / CLUB / OVR update IMMEDIATELY after any MegaPack action! */
  async function syncGame() {
    try {
      if (typeof window !== "undefined" && /** @type {any} */ (window).hub && typeof (/** @type {any} */ (window).hub.getState) === "function") {
        const r = await /** @type {any} */ (window).hub.getState();
        if (r && r.career && ctx.game && typeof ctx.game.set === "function") {
          ctx.game.set("S", r);
          if (typeof ctx.game.render === "function") {
            try { ctx.game.render(); } catch { /* ignore */ }
          }
        }
      }
      if (typeof RLC !== "undefined" && RLC.ingame && typeof RLC.ingame.update === "function") {
        RLC.ingame.update();
      }
    } catch { /* non-fatal in headless tests */ }
  }

  /** Clean In-Game page.do wrapper that syncs top-bar state immediately and supports dynamic result-based toasts! */
  function igAct(/** @type {any} */ page, /** @type {() => Promise<any>} */ fn, /** @type {any} */ okMsg) {
    return page.do(async () => {
      const r = await fn();
      if (r && r.ok === false) {
        // (a bare code like "invalid" says nothing to a player)
        return { error: r.message || tr({ en: "Action unavailable right now.", ru: "Действие пока недоступно.", de: "Aktion derzeit nicht möglich." }) };
      }
      await syncGame();
      if (typeof okMsg === "function") {
        const msg = okMsg(r);
        if (msg && ctx.ui && ctx.ui.toast) ctx.ui.toast(tr(msg), "success");
      }
      return r;
    }, typeof okMsg === "function" ? null : (okMsg ? tr(okMsg) : null));
  }

  // Inject MegaPack Championship Broadcast OS design tokens & styles into BoostHub Desktop Shadow DOM!
  if (ctx.ui && typeof ctx.ui.addStyle === "function") {
    ctx.ui.addStyle(`
:host, :root {
  --mp-bg: #0b0d11;
  --mp-surface: linear-gradient(168deg, rgba(22, 27, 39, 0.94) 0%, rgba(13, 16, 24, 0.97) 64%, rgba(9, 11, 17, 0.98) 100%);
  --mp-surface-flat: #141822;
  --mp-surface-2: #1b2130;
  --mp-border: rgba(255, 255, 255, 0.1);
  --mp-border-hi: rgba(255, 255, 255, 0.18);
  --mp-text: #f3f5fa;
  --mp-dim: #9ea6b8;
  --mp-faint: #6c7488;
  --mp-gold: #e5b453; --mp-gold-hi: #f6d98e; --mp-gold-soft: rgba(229, 180, 83, 0.14); --mp-gold-edge: rgba(229, 180, 83, 0.42);
  --mp-cyan: #38bdf8; --mp-cyan-soft: rgba(56, 189, 248, 0.14); --mp-cyan-edge: rgba(56, 189, 248, 0.4);
  --mp-crimson: #f06a6a; --mp-crimson-soft: rgba(240, 106, 106, 0.14); --mp-crimson-edge: rgba(240, 106, 106, 0.42);
  --mp-emerald: #4fd48b; --mp-emerald-soft: rgba(79, 212, 139, 0.14); --mp-emerald-edge: rgba(79, 212, 139, 0.4);
  --mp-violet: #a855f7; --mp-violet-soft: rgba(168, 85, 247, 0.15); --mp-violet-edge: rgba(168, 85, 247, 0.42);
  --mp-amber: #f59e0b; --mp-amber-soft: rgba(245, 158, 11, 0.14);
  --mp-ease: cubic-bezier(0.16, 1, 0.3, 1);
  --mp-num: "Bahnschrift", "Segoe UI Variable Display", "Segoe UI", sans-serif;
}
.mp-page { display:flex; flex-direction:column; gap:16px; color:var(--mp-text); }
.mp-grid-2 { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:16px; }
.mp-grid-3 { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:14px; }
@media (max-width:1120px) { .mp-grid-3 { grid-template-columns:repeat(2, minmax(0, 1fr)); } }
@media (max-width:820px) { .mp-grid-2, .mp-grid-3 { grid-template-columns:1fr; } }
.mp-card { background:var(--mp-surface); border:1px solid var(--mp-border); border-radius:16px; padding:18px 20px; box-shadow:0 12px 28px rgba(0,0,0,0.34); transition:transform 0.2s var(--mp-ease), border-color 0.2s var(--mp-ease), box-shadow 0.2s var(--mp-ease); animation:mp-rise 0.32s var(--mp-ease) both; animation-delay:calc(min(var(--mp-i, 0), 8) * 28ms); }
.mp-card:hover { border-color:var(--mp-border-hi); }
.mp-card.d-prestige { border-color:var(--mp-gold-edge); }
.mp-card.d-telemetry { border-color:var(--mp-cyan-edge); }
.mp-card.d-drama { border-color:var(--mp-crimson-edge); }
.mp-card.d-economy { border-color:var(--mp-emerald-edge); }
.mp-card.d-media { border-color:var(--mp-violet-edge); }
.mp-card-h { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px; }
.mp-card-h h3 { margin:0; font-size:16.5px; font-weight:750; letter-spacing:-0.015em; color:var(--mp-text); }
.mp-num { font-family:var(--mp-num); font-variant-numeric:tabular-nums; font-weight:800; }
.mp-big { font-family:var(--mp-num); font-variant-numeric:tabular-nums; font-size:30px; font-weight:800; line-height:1.05; letter-spacing:-0.02em; }
.mp-sub { font-size:12.5px; color:var(--mp-dim); }
.mp-pill { display:inline-flex; align-items:center; gap:5px; padding:3px 10px; border-radius:999px; font-size:11px; font-weight:700; letter-spacing:0.04em; text-transform:uppercase; border:1px solid var(--mp-border); background:rgba(255,255,255,0.05); color:var(--mp-dim); }
.mp-pill.gold { background:var(--mp-gold-soft); border-color:var(--mp-gold-edge); color:var(--mp-gold-hi); }
.mp-pill.cyan { background:var(--mp-cyan-soft); border-color:var(--mp-cyan-edge); color:#7dd3fc; }
.mp-pill.crimson { background:var(--mp-crimson-soft); border-color:var(--mp-crimson-edge); color:#fca5a5; }
.mp-pill.emerald { background:var(--mp-emerald-soft); border-color:var(--mp-emerald-edge); color:#86efac; }
.mp-pill.violet { background:var(--mp-violet-soft); border-color:var(--mp-violet-edge); color:#d8b4fe; }
.mp-meter { height:8px; border-radius:999px; background:rgba(255,255,255,0.08); overflow:hidden; position:relative; }
.mp-meter > i { display:block; height:100%; border-radius:999px; background:linear-gradient(90deg,#c9962f,#f6d98e); transform-origin:left center; transition:width 0.36s var(--mp-ease); }
.mp-meter.cyan > i { background:linear-gradient(90deg,#0284c7,#38bdf8); }
.mp-meter.crimson > i { background:linear-gradient(90deg,#dc2626,#f87171); }
.mp-meter.emerald > i { background:linear-gradient(90deg,#16a34a,#4fd48b); }
.mp-meter.violet > i { background:linear-gradient(90deg,#7c3aed,#c084fc); }
.mp-row { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:9px 0; border-bottom:1px solid rgba(255,255,255,0.06); }
.mp-row:last-child { border-bottom:0; }
.mp-row-l { display:flex; flex-direction:column; gap:2px; min-width:0; }
.mp-row-l b { font-size:14px; font-weight:650; }
.mp-row-l span { font-size:12px; color:var(--mp-dim); }
.mp-row-r { display:flex; align-items:center; gap:8px; flex:none; }
.mp-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
.mp-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; padding:9px 15px; border-radius:10px; border:1px solid var(--mp-border-hi); background:var(--mp-surface-2); color:var(--mp-text); font-size:13px; font-weight:650; cursor:pointer; transition:transform 0.12s var(--mp-ease), background 0.16s, border-color 0.16s, box-shadow 0.16s; }
.mp-btn:hover, .mp-btn.gp-focus, .mp-btn:focus-visible { background:#232b3e; border-color:var(--mp-gold-edge); transform:translateY(-1px); outline:none; }
.mp-btn:active { transform:scale(0.97); }
.mp-btn.gold { background:linear-gradient(135deg,#f8e0a1 0%,#e5b453 56%,#c6902a 100%); color:#171206; border-color:transparent; box-shadow:0 6px 20px rgba(229,180,83,0.25); }
.mp-btn.gold:hover, .mp-btn.gold.gp-focus { box-shadow:0 8px 26px rgba(229,180,83,0.4); filter:brightness(1.04); }
.mp-btn.danger { background:var(--mp-crimson-soft); border-color:var(--mp-crimson-edge); color:#fecaca; }
.mp-btn:disabled { opacity:0.45; pointer-events:none; transform:none; }
.mp-shelf { display:grid; grid-template-columns:repeat(auto-fill, minmax(150px, 1fr)); gap:12px; }
.mp-trophy { background:linear-gradient(160deg, rgba(229,180,83,0.12), rgba(15,19,29,0.92)); border:1px solid var(--mp-gold-edge); border-radius:14px; padding:14px 12px; text-align:center; cursor:pointer; color:var(--mp-text); font:inherit; transition:transform 0.18s var(--mp-ease), box-shadow 0.18s var(--mp-ease); }
.mp-trophy:hover, .mp-trophy.gp-focus, .mp-trophy:focus-visible { transform:translateY(-3px); box-shadow:0 12px 28px rgba(229,180,83,0.2); outline:none; }
.mp-jersey { border-radius:14px; padding:12px; border:1px solid var(--mp-border); background:var(--mp-surface-2); display:flex; flex-direction:column; gap:4px; }
.mp-pulse-live { animation:mp-live-glow 1.8s ease-in-out infinite; }
@keyframes mp-rise { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
@keyframes mp-live-glow { 0%,100% { box-shadow:0 0 0 0 rgba(229,180,83,0.22); } 50% { box-shadow:0 0 18px 2px rgba(229,180,83,0.36); } }
:host(.lite) .mp-card, :host(.lite) .mp-pulse-live, :host(.lite) .mp-btn, :host(.lite) .mp-meter > i, :host(.lite) .mp-trophy { animation:none !important; transition:none !important; }
@media (prefers-reduced-motion: reduce) { .mp-card, .mp-pulse-live, .mp-btn, .mp-meter > i, .mp-trophy { animation:none !important; transition:none !important; } }
    `);
  }

  const hasCareer = () => {
    const s = ctx.game.snapshot();
    if (s && s.career && s.career.kickoff) return false;
    return !!(s && s.career && Array.isArray(s.career.teams)) || !!ctx.snapshot();
  };

  const art = ctx.brandArt || (typeof require === "function" ? require("./brand-art") : null);
  const brandPlate = (/** @type {any} */ id, /** @type {any} */ name, /** @type {number} */ height) => art.brandPlate(h, id, name, height);
  const shared = { tr, langNow, animateNumber, pill, meter, btn, igAct, syncGame, brandMark: art.brandMark, brandPlate };
  if (typeof RLC !== "undefined") /** @type {any} */ (RLC).megapack = shared;

  // Electron Window tab: Career -> World Sync
  ctx.ui.addTab({
    id: "career-sync.monitor",
    section: "career",
    title: { en: "World sync", ru: "Синхронизация мира", de: "Welt-Sync" },
    subtitle: {
      en: "Live chemistry bridge, active world conflicts, NPC loyalty archetypes, and tactical bot modifiers.",
      ru: "Единый мост химии, активные конфликты, архетипы лояльности NPC и тактические модификаторы ботов.",
      de: "Chemie-Brücke, aktive Konflikte, NPC-Loyalität und Bot-Taktik."
    },
    visible: hasCareer,
    badge: () => Number(ctx.snapshot()?.unreadConflicts) || 0,
    ingame: {
      group: "career",
      sub: { en: "Live chemistry, conflicts & active match buffs", ru: "Живая химия, конфликты и баффы на матчи", de: "Live-Chemie, Konflikte & Match-Buffs" },
    },
    async render(el) {
      el.replaceChildren(h("p", { class: "mp-sub" }, tr({ en: "Loading world sync...", ru: "Загрузка синхронизации...", de: "Lade Welt-Sync..." })));
      const d = await ctx.invoke("overview").catch(() => null);
      if (!d || !d.active) {
        el.replaceChildren(h("div", { class: "mp-card" }, h("p", { class: "mp-sub" }, tr({ en: "Load a career to inspect World Sync.", ru: "Открой карьеру, чтобы увидеть статус синхронизации.", de: "Karriere laden für Welt-Sync." }))));
        return;
      }

      const moodTone = (/** @type {string} */ m) => (m === "hostile" || m === "icy" ? "crimson" : m === "tense" ? "gold" : m === "loyal" || m === "warm" ? "emerald" : "cyan");
      const squadCard = h(
        "div",
        { class: "mp-card d-telemetry", style: "--mp-i:0" },
        h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Squad Chemistry & Loyalty Sync", ru: "Синхронизация химии и лояльности состава", de: "Kader-Chemie & Loyalität" })), pill(d.drama, "cyan")),
        ...(d.squadSync.length
          ? d.squadSync.map((/** @type {any} */ m) =>
              h(
                "div",
                { class: "mp-row" },
                h("div", { class: "mp-row-l" }, h("b", null, `${m.name} · ${m.rating} OVR`), h("span", null, `${m.archetypeLabel}${m.overrideLine ? ` — "${m.overrideLine}"` : ""}`)),
                h("div", { class: "mp-row-r" }, pill(`${m.mood} · ${m.rtpChem}%`, moodTone(m.mood)))
              )
            )
          : [h("p", { class: "mp-sub" }, tr({ en: "No active club or Road to Pro teammates yet.", ru: "Пока нет активных тиммейтов в клубе или Road to Pro.", de: "Noch keine Teamkollegen." }))])
      );

      const tagsCard = h(
        "div",
        { class: "mp-card d-drama", style: "--mp-i:1" },
        h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Active World & Conflict Tags", ru: "Активные теги мира и конфликтов", de: "Aktive Welt- & Konflikt-Tags" })), pill(`${d.tags.length}`, d.tags.length ? "crimson" : "emerald")),
        ...(d.tags.length
          ? d.tags.slice(0, 12).map((/** @type {any} */ x) =>
              h(
                "div",
                { class: "mp-row" },
                h("div", { class: "mp-row-l" }, h("b", null, x.label), h("span", null, `${x.targetName || x.scope} · ${tr({ en: "until", ru: "до", de: "bis" })} ${x.expires}`)),
                h("div", { class: "mp-row-r" }, pill(x.domain, x.domain === "drama" ? "crimson" : x.domain === "prestige" ? "gold" : "cyan"))
              )
            )
          : [h("p", { class: "mp-sub" }, tr({ en: "No active conflicts — locker room is calm.", ru: "Активных конфликтов нет — в раздевалке спокойно.", de: "Keine aktiven Konflikte." }))])
      );

      const modsCard = h(
        "div",
        { class: "mp-card d-prestige", style: "--mp-i:2" },
        h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Live Bot & Queue Modifiers", ru: "Живые модификаторы ботов и очередей", de: "Live Bot- & Queue-Modifikatoren" })), pill(`${d.botMods.rating >= 0 ? "+" : ""}${d.botMods.rating} OVR`, d.botMods.rating >= 0 ? "emerald" : "crimson")),
        ...(d.botMods.labels.length
          ? d.botMods.labels.map((/** @type {any} */ l) => h("div", { class: "mp-row" }, h("div", { class: "mp-row-l" }, h("b", null, tr(l.label))), h("div", { class: "mp-row-r" }, pill(`${l.rating >= 0 ? "+" : ""}${l.rating}`, l.rating >= 0 ? "emerald" : "crimson"))))
          : [h("p", { class: "mp-sub" }, tr({ en: "No temporary tactical modifiers active.", ru: "Нет активных тактических модификаторов.", de: "Keine aktiven Modifikatoren." }))]),
        d.rankedRegionOverride ? h("div", { class: "mp-row" }, h("div", { class: "mp-row-l" }, h("b", null, tr({ en: "Bootcamp Ranked Server", ru: "Сервер ранкеда на буткемпе", de: "Bootcamp-Ranked-Server" }))), h("div", { class: "mp-row-r" }, pill(d.rankedRegionOverride.region, "cyan"))) : null,
        d.dailyRankedCap ? h("div", { class: "mp-row" }, h("div", { class: "mp-row-l" }, h("b", null, tr({ en: "Exam Week Queue Cap", ru: "Лимит каток (Экзамены)", de: "Prüfungs-Limit" }))), h("div", { class: "mp-row-r" }, pill(`${d.dailyRankedCap.max}/day`, "gold"))) : null
      );

      const introCard = h(
        "div",
        { class: "mp-card d-telemetry", style: "--mp-i:0" },
        h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "What is World Sync?", ru: "Зачем нужна Синхронизация мира?", de: "Was ist Welt-Sync?" })), pill(tr({ en: "Auto-Synced", ru: "Авто-синк", de: "Auto-Sync" }), "emerald")),
        h(
          "p",
          { class: "mp-sub", style: "line-height:1.5;color:#cbd5e1;" },
          tr({
            en: "This monitor shows how your career systems talk to each other automatically. Teamhouse parties, arguments, scrim prep, exam weeks, podcasts, and public guarantees immediately sync your teammate mood across Discord, Road to Pro Discord, Y, and real bot OVR shifts in matches.",
            ru: "Этот монитор показывает, как все системы карьеры автоматически связаны друг с другом. Вечеринки в тимхаусе, ссоры, скримы, экзамены, подкасты и громкие обещания мгновенно синхронизируют настроение тиммейтов в Discord, Road to Pro Discord, Y и реальные баффы/дебаффы ботов в матчах.",
            de: "Dieser Monitor zeigt, wie alle Karrieresysteme automatisch zusammenarbeiten: Teamhaus-Events, Konflikte, Scrims, Podcasts und Garantien synchronisieren Stimmung in Discord, Y und echte Bot-OVR-Werte im Match.",
          })
        )
      );

      el.replaceChildren(h("div", { class: "mp-page" }, introCard, h("div", { class: "mp-grid-2" }, squadCard, tagsCard), modsCard));
    },
  });

  // In-Game Rocket League Broadcast OS page (multi-part L1/R1)
  ctx.ingame.page("career-sync.monitor", (ui) => ({
    title: { en: "World sync", ru: "Синхронизация мира", de: "Welt-Sync" },
    sub: () => tr({ en: "Unified Discord chemistry bridge, conflicts & bot modifiers", ru: "Единый мост химии Discord, конфликты и модификаторы ботов", de: "Chemie-Brücke, Konflikte & Bot-Effekte" }),
    load: () => ctx.invoke("overview"),
    parts: [
      { id: "sync", title: { en: "Squad & Conflicts", ru: "Состав и Конфликты", de: "Kader & Konflikte" } },
      { id: "mods", title: { en: "Bot & Queue Mods", ru: "Боты и Очереди", de: "Bots & Queues" } },
    ],
    view: (v, part) => {
      if (!v || !v.active) return { left: { nodes: [ui.empty("users", tr({ en: "No active career", ru: "Нет активной карьеры", de: "Keine Karriere" }), "")] } };
      if (part === "mods") {
        return {
          left: {
            title: tr({ en: "Tactical Bot Modifiers", ru: "Тактические модификаторы ботов", de: "Bot-Modifikatoren" }),
            nodes: [
              ui.panel(
                tr({ en: "Active Shifts", ru: "Активные сдвиги", de: "Aktive Effekte" }),
                ui.big([
                  { label: tr({ en: "Bot OVR Shift", ru: "Сдвиг ботов", de: "Bot-OVR" }), value: `${v.botMods.rating >= 0 ? "+" : ""}${v.botMods.rating}` },
                  { label: tr({ en: "Opp OVR Shift", ru: "Соперники", de: "Gegner" }), value: `${v.botMods.oppRating >= 0 ? "+" : ""}${v.botMods.oppRating}` },
                ]),
                ui.line(
                  tr({
                    en: "Every buff or penalty earned from Scrim Prep, Teamhouse, Synergy, Bootcamps, or Last Dance applies live to your teammates' & opponents' in-match AI strength here.",
                    ru: "Все баффы и штрафы от скримов, тимхауса, синергии, буткемпов и Last Dance напрямую влияют здесь на силу ботов-тиммейтов и соперников в матчах.",
                    de: "Alle Buffs und Mali aus Scrims, Teamhaus, Synergie, Bootcamps und Last Dance wirken hier direkt auf die KI-Stärke im Match.",
                  }),
                  "dim"
                ),
                ...(v.botMods.labels.length
                  ? v.botMods.labels.map((/** @type {any} */ l, i) => ui.row({ key: `sync/mod/${i}`, title: tr(l.label), side: `${l.rating >= 0 ? "+" : ""}${l.rating} OVR` }))
                  : [ui.line(tr({ en: "No temporary tactical modifiers active right now.", ru: "Сейчас нет временных тактических модификаторов.", de: "Keine temporären Modifikatoren aktiv." }), "dim")])
              ),
            ],
          },
          right: {
            title: tr({ en: "Server & Schedule Overrides", ru: "Серверы и Расписание", de: "Server & Zeitplan" }),
            nodes: [
              ui.panel(
                tr({ en: "Cross-System Rules", ru: "Кросс-системные правила", de: "Systemregeln" }),
                ui.kv([
                  [tr({ en: "Drama Intensity", ru: "Интенсивность драм", de: "Drama-Stufe" }), String(v.drama || "realistic").toUpperCase()],
                  [tr({ en: "Ranked Region", ru: "Сервер Ranked", de: "Ranked-Region" }), v.rankedRegionOverride ? `${String(v.rankedRegionOverride.region).toUpperCase()} (${v.rankedRegionOverride.lanName || "LAN"})` : tr({ en: "Home Region", ru: "Родной регион", de: "Heimatregion" })],
                  [tr({ en: "Daily Ranked Cap", ru: "Лимит каток/день", de: "Ranked-Limit" }), v.dailyRankedCap ? `${v.dailyRankedCap.max}/day` : tr({ en: "Unlimited", ru: "Без лимита", de: "Unbegrenzt" })],
                ])
              ),
            ],
          },
        };
      }
      return {
        left: {
          title: tr({ en: "Squad & Stack Chemistry Sync", ru: "Синхронизация химии и лояльности", de: "Kader-Chemie & Loyalität" }),
          nodes: [
            ui.scroll(
              "sync/squad",
              ui.panel(
                tr({ en: "How World Sync Works", ru: "Как работает Синхронизация мира", de: "So funktioniert Welt-Sync" }),
                ui.line(
                  tr({
                    en: "Read-only live monitor: arguments, parties, scrims, and guarantees automatically sync teammate mood across Discord, Y, and match AI. No manual action needed.",
                    ru: "Живой монитор (работает автоматически): ссоры, вечеринки, скримы и обещания сами синхронизируют настроение тиммейтов в Discord, Y и силу ботов в матчах.",
                    de: "Automatischer Live-Monitor: Konflikte, Partys, Scrims und Garantien synchronisieren Stimmung in Discord, Y und Bot-Stärke im Match.",
                  }),
                  "dim"
                )
              ),
              ui.panel(
                tr({ en: "Discord Mirror", ru: "Зеркало Discord", de: "Discord Sync" }),
                ...(v.squadSync.length
                  ? v.squadSync.map((/** @type {any} */ m, i) =>
                      ui.row({
                        key: `sync/m/${m.id}`,
                        first: i === 0,
                        title: `${m.name} · ${m.rating} OVR`,
                        sub: `${m.archetypeLabel}${m.overrideLine ? ` — "${m.overrideLine}"` : ` · ${m.mood}`}`,
                        side: `${m.rtpChem}%`,
                      })
                    )
                  : [ui.line(tr({ en: "No active club or Road to Pro stack teammates yet. Add stack friends in Road to Pro or sign with a club.", ru: "Пока нет тиммейтов в клубе или стаке Road to Pro. Собери стак в Road to Pro или подпиши контракт с клубом.", de: "Noch keine Teamkollegen im Club oder RtP-Stack." }), "dim")])
              )
            ),
          ],
        },
        right: {
          title: tr({ en: "Active World & Conflict Tags", ru: "Активные теги мира и конфликтов", de: "Aktive Welt-Tags" }),
          nodes: [
            ui.panel(
              tr({ en: "Status", ru: "Статус", de: "Status" }),
              ui.big([
                { label: tr({ en: "Drama", ru: "Драмы", de: "Drama" }), value: String(v.drama || "realistic").toUpperCase() },
                { label: tr({ en: "Active Tags", ru: "Теги", de: "Tags" }), value: String(v.tags.length) },
                { label: tr({ en: "Bot Shift", ru: "Боты", de: "Bots" }), value: `${v.botMods.rating >= 0 ? "+" : ""}${v.botMods.rating}` },
              ]),
              ...(v.tags.length
                ? v.tags.slice(0, 7).map((/** @type {any} */ x) => ui.line(`${x.label} · ${x.targetName || x.scope} (${x.expires})`, x.domain === "drama" ? "g-down" : "g-warn"))
                : [ui.line(tr({ en: "Locker room is calm — zero active conflict tags.", ru: "В раздевалке спокойно — активных конфликтов нет.", de: "Kabine ruhig – keine aktiven Konflikte." }), "g-up")])
            ),
          ],
        },
      };
    },
  }));

  return {
    deactivate() {
      if (typeof RLC !== "undefined") delete (/** @type {any} */ (RLC).megapack);
    },
  };
};
