// @ts-check
"use strict";

/**
 * legacy-pro-arc (window + in-game Broadcast OS UI):
 * GOAT Race, UFC Hype Cycle, Public Guarantees, Playstyle Synergy & Retraining,
 * Declinable Playable Off-Season Festivals, Scene Influence, School/Uni, Last Dance & Unretirement.
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const mp = () => (typeof RLC !== "undefined" && /** @type {any} */ (RLC).megapack) || null;
  const tr = (/** @type {any} */ o, /** @type {any} */ v) => (mp() ? mp().tr(o, v) : typeof o === "string" ? o : (o?.en || ""));
  const pill = (/** @type {any} */ txt, /** @type {string} */ tone) => (mp() ? mp().pill(txt, tone) : h("span", { class: "mp-pill" }, tr(txt)));
  const meter = (/** @type {number} */ pct, /** @type {string} */ tone) => (mp() ? mp().meter(pct, tone) : h("div"));
  const btn = (/** @type {any} */ txt, /** @type {Function} */ fn, /** @type {any} */ opts) => (mp() ? mp().btn(txt, fn, opts) : h("button", { onclick: fn }, tr(txt)));
  const syncGame = () => (mp() && typeof mp().syncGame === "function" ? mp().syncGame() : Promise.resolve());
  const igAct = (/** @type {any} */ page, /** @type {string} */ action, /** @type {any} */ payload, /** @type {any} */ okMsg) =>
    mp()
      ? mp().igAct(page, () => ctx.invoke(action, payload), okMsg)
      : page.do(async () => {
          const r = await ctx.invoke(action, payload);
          return r && r.ok === false ? { error: r.message || r.error } : r;
        }, typeof okMsg === "function" ? null : (okMsg ? tr(okMsg) : null));
  const fmtK = (/** @type {number} */ n) => (n >= 1000 ? `+${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}K` : `+${n}`);

  // Bespoke Hall of Fame & Legacy Broadcast OS styles
  ctx.ingame.addStyle(`
    .lpa-rank { flex: none; width: 46px; height: 46px; border-radius: 10px; display: grid; place-items: center; font-weight: 800; font-size: 18px; background: rgba(255,255,255,.07); border: 1.5px solid rgba(255,255,255,.15); color: #dbe5ef; font-variant-numeric: tabular-nums; }
    .lpa-rank.r1 { background: linear-gradient(145deg, rgba(229,180,83,.45), rgba(145,100,20,.65)); border-color: #f6d98e; color: #fff6d6; box-shadow: 0 0 14px rgba(229,180,83,.45); }
    .lpa-rank.r2 { background: linear-gradient(145deg, rgba(196,210,228,.35), rgba(90,104,122,.55)); border-color: #cbd5e1; color: #f8fafc; }
    .lpa-rank.r3 { background: linear-gradient(145deg, rgba(217,119,6,.38), rgba(120,53,15,.55)); border-color: #f59e0b; color: #fef3c7; }
    .lpa-rank.me { background: linear-gradient(145deg, rgba(56,189,248,.42), rgba(14,116,144,.65)); border-color: #38bdf8; color: #e0f2fe; }
    .lpa-hero { display: flex; align-items: center; gap: 16px; margin-bottom: 10px; }
    .lpa-hero > div { flex: 1; min-width: 0; }
    .lpa-hero b { display: block; font-size: 26px; font-weight: 700; color: #fff; line-height: 1.15; }
    .lpa-hero small { display: block; margin-top: 3px; font-size: 16.5px; color: var(--dim); }
    .lpa-pts { font-size: 26px; font-weight: 800; color: #f6d98e; font-variant-numeric: tabular-nums; }
  `);

  const hasCareer = () => {
    const s = ctx.game.snapshot();
    if (s && s.career && s.career.kickoff) return false;
    return !!(s && s.career && Array.isArray(s.career.teams)) || !!ctx.snapshot();
  };
  const swap = (el, node) => (ctx.dom.keepFocus ? ctx.dom.keepFocus(el, () => el.replaceChildren(node)) : el.replaceChildren(node));
  let hypeTargetIdx = 0;
  let hypeChannel = "y_post";
  ctx.ingame.addStyle(".leg-how { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin: 16px 0 14px; } .leg-how .g-btn2 { flex-direction: column; justify-content: center; gap: 0; width: 100%; min-width: 0; height: 66px; padding: 0 8px !important; } .leg-how .g-btn2 span { font-size: 18px; white-space: nowrap; } .leg-how .g-btn2 small { font-size: 16px; color: var(--amber); } .leg-how .g-btn2.on { border-color: var(--coral) !important; background: var(--glass-2) !important; box-shadow: inset 0 0 0 1px var(--coral); } .leg-publish { width: 100%; height: 66px; min-width: 0; }");
  let camFormat = "thread";

  // ---- who plays a festival: the picked team-mate per festival, a face with a name for each
  /** @type {Record<string, number>} */ const festMate = {};
  const mateOf = (/** @type {any} */ f) => (f.mates || []).find((/** @type {any} */ m) => m.id === festMate[f.id]) || (f.mates || [])[0] || null;
  const KIND = { club: { en: "Your club", ru: "Твой клуб", de: "Dein Club" }, friend: { en: "You follow each other", ru: "Взаимная подписка", de: "Ihr folgt euch" }, creator: { en: "Creator", ru: "Креатор", de: "Creator" } };
  const kindText = (/** @type {any} */ m) => (m.kind === "club" ? tr(KIND.club) : [tr(KIND[/** @type {"friend"|"creator"} */ (m.kind)]), m.club].filter(Boolean).join(" · "));
  const festFace = (/** @type {any} */ p, /** @type {number} */ size) => {
    const s = /** @type {any} */ (ctx.game.snapshot() || {}), ph = s.photoById ? s.photoById[p.id] : null;
    const src = ph && (ph.src || (ph.file ? "players/" + encodeURI(ph.file) : ""));
    return h("span", { class: "lpa-face", style: { width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.42)}px`, ...(src ? { backgroundImage: `url("${src}")`, backgroundPosition: `${ph.x == null ? 50 : ph.x}% ${ph.y == null ? 50 : ph.y}%` } : {}) } }, src ? null : String(p.name || "?").slice(0, 1).toUpperCase());
  };
  const AGAINST = { en: "Your opponents", ru: "Твои соперники", de: "Deine Gegner" }, WITH = { en: "Who plays with you?", ru: "Кто играет с тобой?", de: "Wer spielt mit dir?" };
  const FACE = ".lpa-face { flex: none; display: inline-grid; place-items: center; border-radius: 50%; overflow: hidden; background: linear-gradient(150deg, #3a4a66, #1b2333) center / cover no-repeat; color: #fff; font-weight: 700; } .lpa-them { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 8px 0 4px; } .lpa-them > div { display: flex; align-items: center; gap: 12px; min-width: 0; } .lpa-them b, .lpa-them small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .lpa-them small { opacity: .75; } .lpa-them span + span { min-width: 0; }";
  const themEl = (/** @type {any} */ f, /** @type {number} */ size) => h("div", { class: "lpa-them" }, (f.opponents || []).map((/** @type {any} */ p) => h("div", null, festFace(p, size), h("span", null, h("b", null, p.name), h("small", null, p.club || "–")))));
  ctx.ui.addStyle(FACE + " .lpa-fest { gap: 6px !important; flex: 1; } .lpa-fest > small { margin-top: 4px; font-size: 12px; opacity: .8; } .mp-row-l .lpa-them .lpa-face { color: #fff; } .lpa-fest select { max-width: 340px; }");
  ctx.ingame.addStyle(FACE + " .lpa-them b { font-size: 21px; } .lpa-them small { font-size: 16.5px; }");

  const festToast = (/** @type {any} */ r) => {
    if (!r) return null;
    if (r.launched) return { en: "Launching Festival match in Rocket League!", ru: "Запуск матча фестиваля в Rocket League!", de: "Festival-Match startet in Rocket League!" };
    if (r.decision === "declined") return { en: "Festival invite declined (zero penalty).", ru: "Приглашение отклонено без штрафов.", de: "Einladung ohne Strafe abgelehnt." };
    const status = r.won ? tr({ en: "Won", ru: "Победа", de: "Sieg" }) : tr({ en: "Finished", ru: "Итог", de: "Ergebnis" });
    return {
      en: `${status} ${r.score || ""}! +$${Number(r.prizeWon || 0).toLocaleString("en-US")} · +${Number(r.followersWon || 0).toLocaleString("en-US")} fans`,
      ru: `${status} ${r.score || ""}! +$${Number(r.prizeWon || 0).toLocaleString("en-US")} · +${Number(r.followersWon || 0).toLocaleString("en-US")} фанов`,
      de: `${status} ${r.score || ""}! +$${Number(r.prizeWon || 0).toLocaleString("en-US")} · +${Number(r.followersWon || 0).toLocaleString("en-US")} Fans`,
    };
  };

  /** the window's pages: each tab has its own two cards @param {any} el @param {"goat" | "life" | "synergy"} part */
  async function renderLegacy(el, part) {
    const d = await ctx.invoke("view").catch(() => null);
    if (!d || !d.active) {
      el.replaceChildren(h("div", { class: "mp-card" }, h("p", { class: "mp-sub" }, tr({ en: "Load a career to view Legacy & GOAT Race.", ru: "Открой карьеру для просмотра Наследия и GOAT.", de: "Karriere laden für Legacy." }))));
      return;
    }
    const run = async (act, payload, msg) => {
      const r = await ctx.invoke(act, payload).catch((e) => ({ ok: false, message: e.message }));
      if (r && r.ok) {
        await syncGame();
        const out = typeof msg === "function" ? msg(r) : msg;
        if (ctx.ui.toast && out) ctx.ui.toast(tr(out), "success");
        renderLegacy(el, part);
      } else if (ctx.ui.toast) ctx.ui.toast(r?.message || tr({ en: "Unavailable", ru: "Недоступно", de: "Nicht verfügbar" }), "error");
    };

    // GOAT Index Card
    const goatCard = h(
      "div",
      { class: "mp-card d-prestige", style: "--mp-i:0" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "All-Time GOAT Index", ru: "Рейтинг GOAT всех времён", de: "Ewiger GOAT-Index" })), pill(`#${d.goat.rank} · ${d.goat.userEntry?.score || 0} PTS`, "gold")),
      h("p", { class: "mp-sub" }, tr({ en: "Worlds 45 · Major 20 · MVP/Wheel 18 · Worlds Finals 10 · Regional 4 · Peak MMR & Longevity", ru: "Worlds 45 · Major 20 · MVP/Wheel 18 · Финал Worlds 10 · Регионал 4 · Пик MMR и сезоны", de: "Worlds 45 · Major 20 · MVP 18 · Finals 10 · Regional 4" })),
      ...d.goat.board.slice(0, 8).map((row, idx) =>
        h("div", { class: "mp-row" }, h("div", { class: "mp-row-l" }, h("b", null, `#${idx + 1} ${row.name}`), h("span", null, row.resume || "")), h("div", { class: "mp-row-r mp-num" }, row.isUser ? pill(`${row.score} PTS`, "gold") : `${row.score} PTS`))
      )
    );

    // Hype Cycle & Public Guarantee
    const hypeCard = h(
      "div",
      { class: "mp-card d-drama " + ((d.hype?.meter || 0) >= 80 ? "mp-pulse-live" : ""), style: "--mp-i:1" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Pre-Match Hype & Public Guarantees", ru: "Раскрутка матча и Публичные гарантии", de: "Hype & Öffentliche Versprechen" })), pill(`${d.hype?.meter || 0}% HYPE`, "crimson")),
      meter(d.hype?.meter || 0, "crimson"),
      h("div", { class: "mp-actions" }, ...d.hypeStyles.map((st) => btn(st.label, () => run("hypeStep", { style: st.id }, { en: `Hype raised (+${st.hypeAdd}%)!`, ru: `Хайп поднят (+${st.hypeAdd}%)!`, de: `Hype erhöht (+${st.hypeAdd}%)!` }), { kind: st.id === "cocky_trash" ? "danger" : "", disabled: !d.hypeEligible || d.hypeLockedToday || d.hypeMaxed, key: `leg/hype/${st.id}` }))),
      h("div", { class: "mp-row", style: "margin-top:10px" }, h("div", { class: "mp-row-l" }, h("b", null, tr({ en: "Active Public Guarantee", ru: "Активная публичная гарантия", de: "Aktives Versprechen" })), h("span", null, d.guarantee ? `${tr(d.guarantee.label)} (${d.guarantee.status})` : tr({ en: "Promise a result on Y: win for massive followers & Coach Trust, fail for viral backlash.", ru: "Пообещай результат на Y: победа даст лавину фанатов и доверие тренера, провал — хейт и мемы.", de: "Versprechen auf Y: Sieg bringt Fans & Vertrauen, Niederlage Spott." })))),
      h("div", { class: "mp-actions" }, ...d.guarantees.map((g) => btn({ en: `${tr(g.label)} (${fmtK(g.fameReward)} fans)`, ru: `${tr(g.label)} (${fmtK(g.fameReward)} фанов)`, de: `${tr(g.label)} (${fmtK(g.fameReward)} Fans)` }, () => run("guarantee", { id: g.id }, { en: "Public guarantee posted on Y!", ru: "Публичная гарантия выложена на Y!", de: "Versprechen auf Y gepostet!" }), { key: `leg/g/${g.id}`, disabled: d.guarantee?.status === "active" || g.locked })))
    );

    // Playstyle Synergy & Retraining + Scene Influence
    const synCard = h(
      "div",
      { class: "mp-card d-telemetry", style: "--mp-i:2" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Playstyle Synergy & Scene Influence", ru: "Синергия плейстайлов и Влияние", de: "Spielstil-Synergie & Einfluss" })), pill(`INFLUENCE ${d.influence.score}/100`, "cyan")),
      h("div", { class: "mp-row" }, h("div", { class: "mp-row-l" }, h("b", null, tr(d.synergy.label)), h("span", null, tr(d.synergy.note))), h("div", { class: "mp-row-r" }, pill(`${d.synergy.ratingDelta >= 0 ? "+" : ""}${d.synergy.ratingDelta} OVR`, d.synergy.ratingDelta >= 0 ? "emerald" : "crimson"))),
      h("div", { class: "mp-actions" },
        btn({ en: "Publish !camera & Car Preset", ru: "Выложить !camera и пресет тачки", de: "!camera & Preset teilen" }, () => run("publishSettings", {}, (r) => ({ en: `Settings published! +${Number(r.followersGained || 0).toLocaleString("en-US")} fans`, ru: `Настройки выложены! +${Number(r.followersGained || 0).toLocaleString("en-US")} фанов`, de: "Preset veröffentlicht!" })), { kind: "gold", key: "leg/settings" }),
        btn({ en: "Retrain → Playmaker", ru: "Переобучиться → Playmaker", de: "Umschulen → Playmaker" }, () => run("retrain", { style: "playmaker" }, { en: "3-week retraining to Playmaker started!", ru: "3-недельная переквалификация в Playmaker запущена!", de: "Umschulung gestartet!" }), { key: "leg/ret-pm" }),
        btn({ en: "Retrain → Positional", ru: "Переобучиться → Positional", de: "Umschulen → Positional" }, () => run("retrain", { style: "positional" }, { en: "3-week retraining to Positional started!", ru: "3-недельная переквалификация в Positional запущена!", de: "Umschulung gestartet!" }), { key: "leg/ret-pos" })
      )
    );

    // Career Arc: School, Off-Season Festivals & Last Dance
    const arcCard = h(
      "div",
      { class: "mp-card d-media", style: "--mp-i:3" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Career Arc: School, Off-Season & Last Dance", ru: "Дуга карьеры: Учёба, Межсезонье и Финал", de: "Karrierebogen: Schule, Off-Season & Finale" })), pill(d.offSeason?.open ? tr({ en: "OFF-SEASON OPEN", ru: "МЕЖСЕЗОНЬЕ", de: "OFF-SEASON" }) : tr({ en: "IN SEASON", ru: "СЕЗОН", de: "SAISON" }), d.offSeason?.open ? "emerald" : "gold")),
      h("p", { class: "mp-sub" }, d.offSeason?.open ? d.offSeason.label : d.offSeason?.reason || ""),
      d.school.examActive
        ? h("div", { class: "mp-row" },
            h("div", { class: "mp-row-l" }, h("b", null, tr({ en: "Exam Week Active!", ru: "Неделя экзаменов!", de: "Prüfungswoche aktiv!" })), h("span", null, tr({ en: "Study affects scrim chemistry & daily Ranked cap (never your gameplay skill!).", ru: "Учёба влияет на расписание скримов и дневной лимит Ranked (не на твои руки!).", de: "Lernen betrifft nur Scrims & Tageslimit." }))),
            h("div", { class: "mp-actions" },
              btn({ en: "Study (-chem, +mind)", ru: "Учиться (-химия, +mind)", de: "Lernen" }, () => run("examChoice", { choice: "study" }, { en: "Studied — +6 Mind, 3 Ranked/day cap for 7d.", ru: "Учёба выбрана — +6 менталка, лимит 3 Ranked/день на 7д.", de: "Gelernt!" }), { key: "leg/ex-study" }),
              btn({ en: "Skip & Grind", ru: "Забить и гриндить", de: "Grinden" }, () => run("examChoice", { choice: "skip_grind" }, { en: "Skipped exams — -9 Mind, parents upset.", ru: "Пропустил экзамены — -9 менталка, конфликт с родителями.", de: "Prüfungen ignoriert!" }), { kind: "danger", key: "leg/ex-skip" }),
              btn({ en: "Negotiate Homeschool", ru: "Договориться о дом. обучении", de: "Homeschooling" }, () => run("examChoice", { choice: "negotiate_homeschool" }, { en: "Homeschooling approved!", ru: "Домашнее обучение одобрено!", de: "Genehmigt!" }), { kind: "gold", key: "leg/ex-home" })
            )
          )
        : null,
      ...d.festivals.map((f) =>
        h("div", { class: "mp-row" },
          h("div", { class: "mp-row-l lpa-fest" }, h("b", null, tr(f.label)), h("span", null, f.eligible ? `$${(f.scaledPrize || f.prize).toLocaleString("en-US")} · +${f.followers.toLocaleString("en-US")} fans` : f.reason),
            f.eligible ? [h("small", null, tr(AGAINST)), themEl(f, 34)] : null,
            f.eligible && mateOf(f) ? [h("small", null, tr(WITH)), ctx.ui.kit.select({ value: String(mateOf(f).id), key: `leg/fmate/${f.id}`, options: f.mates.map((/** @type {any} */ m) => ({ value: String(m.id), label: `${m.name} · ${kindText(m)}` })), onChange: (/** @type {string} */ x) => (festMate[f.id] = Number(x)) })] : null),
          h("div", { class: "mp-row-r" },
            btn({ en: "Play RL", ru: "Играть RL", de: "RL spielen" }, () => run("festival", { offerId: f.id, decision: "accept", how: "rl", mateId: mateOf(f)?.id }, festToast), { kind: "gold", key: `leg/frl/${f.id}`, disabled: !d.offSeason?.open || !f.eligible }),
            btn({ en: "Sim", ru: "Сим", de: "Sim" }, () => run("festival", { offerId: f.id, decision: "accept", how: "sim", mateId: mateOf(f)?.id }, festToast), { key: `leg/fsim/${f.id}`, disabled: !d.offSeason?.open || !f.eligible })
          )
        )
      ),
      h("div", { class: "mp-actions" },
        d.festivalInvite?.status === "pending"
          ? btn({ en: "Decline Festival Invite", ru: "Отказаться от фестиваля", de: "Einladung ablehnen" }, () => run("festival", { decision: "decline" }, festToast), { key: "leg/f-dec" })
          : null,
        !d.lastDance.active && !d.lastDance.completed
          ? btn({ en: "Announce The Last Dance", ru: "Объявить «Последний танец»", de: "The Last Dance ankündigen" }, () => run("lastDance", {}, { en: "The Last Dance announced! +12,000 fans & +1.5 OVR passion buff.", ru: "«Последний танец» объявлен! +12,000 фанов и +1.5 OVR команде.", de: "Last Dance angekündigt!" }), { kind: "gold", key: "leg/ld", disabled: d.lastDanceGate && !d.lastDanceGate.ok })
          : null,
        d.lastDance.completed
          ? btn({ en: "Unretire (Full Comeback)", ru: "Камбэк из отставки (Полный)", de: "Voll-Comeback" }, () => run("unretire", { kind: "full_comeback" }, { en: "Welcome back, legend! +18,000 fans.", ru: "С возвращением, легенда! +18,000 фанов.", de: "Willkommen zurück!" }), { kind: "gold", key: "leg/unret-full" })
          : null,
        d.lastDance.completed
          ? btn({ en: "1-Tournament Return", ru: "Возвращение на 1 турнир", de: "1-Turnier-Comeback" }, () => run("unretire", { kind: "one_tournament" }, { en: "One-tournament comeback locked! +10,000 fans.", ru: "Камбэк на один турнир оформлен! +10,000 фанов.", de: "1-Turnier-Comeback!" }), { key: "leg/unret-one" })
          : null
      )
    );

    swap(el, h("div", { class: "mp-page" }, part === "goat" ? h("div", { class: "mp-grid-2" }, goatCard, hypeCard) : part === "synergy" ? synCard : arcCard));
  }

  // 1) Career -> Legacy & GOAT (GOAT Hall of Fame + Hype Cycle + Public Guarantees — ZERO phantom badge!)
  ctx.ui.addTab({
    id: "legacy-pro-arc.hub",
    section: "career",
    title: { en: "Legacy", ru: "Наследие", de: "Vermächtnis" },
    visible: hasCareer,
    badge: () => 0,
    ingame: { group: "career", sub: { en: "All-Time GOAT Race, Pre-Match Hype & Public Guarantees", ru: "Зал Славы GOAT, раскрутка матчей и публичные гарантии", de: "GOAT-Index, Hype & Versprechen" } },
    render: (/** @type {any} */ el) => renderLegacy(el, "goat"),
  });

  // 2) Career -> School & Off-Season (Dedicated tab for School/Uni, Off-Season Festivals & Last Dance!)
  ctx.ui.addTab({
    id: "legacy-pro-arc.life",
    section: "career",
    title: { en: "School & breaks", ru: "Учёба и отдых", de: "Schule & Pausen" },
    visible: hasCareer,
    badge: () => Number(ctx.snapshot()?.lifeAlerts) || 0,
    ingame: { group: "career", sub: { en: "School / Uni Balance, Off-Season Festivals & The Last Dance", ru: "Учёба, межсезонные фестивали и «Последний танец»", de: "Schule, Off-Season Festivals & Last Dance" } },
    render: (/** @type {any} */ el) => renderLegacy(el, "life"),
  });

  // 3) Team -> Synergy & Influence (Lives inside the TEAM tab where it belongs!)
  ctx.ui.addTab({
    id: "legacy-pro-arc.synergy",
    section: "team",
    title: { en: "Synergy", ru: "Синергия", de: "Zusammenspiel" },
    visible: hasCareer,
    badge: () => 0,
    ingame: { group: "team", sub: { en: "Trio Playstyle Synergy, 3-Week Retraining & !camera Influence", ru: "Синергия плейстайлов состава, переобучение и влияние !camera", de: "Spielstil-Synergie, Umschulung & Einfluss" } },
    render: (/** @type {any} */ el) => renderLegacy(el, "synergy"),
  });

  // In-Game Page 1: Legacy & GOAT (GOAT Hall of Fame + Hype + Public Guarantees — fixed #NaN, anti-spam, scaled rewards!)
  ctx.ingame.page("legacy-pro-arc.hub", (ui) => ({
    title: { en: "Legacy", ru: "Наследие", de: "Vermächtnis" },
    sub: (v) => (v && v.active ? `GOAT #${v.goat.rank} (${v.goat.userEntry?.score || 0} PTS) · ${tr({ en: "Hype", ru: "Хайп", de: "Hype" })} ${v.hype?.meter || 0}%` : ""),
    load: () => ctx.invoke("view"),
    view: (v, _part, page) => {
      if (!v || !v.active) return { left: { nodes: [ui.empty("trophy", tr({ en: "No active career", ru: "Нет карьеры", de: "Keine Karriere" }), "")] } };
      const topBoard = v.goat.board.slice(0, 14);
      const myScore = Number(v.goat.userEntry?.score) || 0;
      const hypeDisabled = !v.hypeEligible || v.hypeLockedToday || v.hypeMaxed;
      const hypeStatusText = !v.hypeEligible
        ? tr({ en: "Reach 72+ OVR, 5K+ fans, or sign a Pro Club to start hyping matchups.", ru: "Достигни 72+ OVR, 5K+ фанов или подпиши про-клуб, чтобы раскручивать матчи.", de: "Ab 72+ OVR, 5K+ Fans oder Pro-Club." })
        : v.hypeMaxed
          ? tr({ en: "Hype maxed (3/3) — play your next match to settle the storyline!", ru: "Хайп на максимуме (3/3) — сыграй матч, чтобы закрыть сюжет!", de: "Hype voll (3/3) – spiel dein Match!" })
          : v.hypeLockedToday
            ? tr({ en: "Already hyped today (1 post/day limit) — come back tomorrow or play your match.", ru: "На сегодня заявление уже сделано (1 раз в день) — приходи завтра или играй матч.", de: "Heute bereits gehypt (Limit: 1/Tag)." })
            : tr({ en: "1 statement per day (up to 3 steps) before your next series.", ru: "1 заявление в день (до 3 шагов) перед ближайшим матчем.", de: "1 Statement pro Tag (bis zu 3 Schritte)." });

      const ldGoat = ui.listDetail({
        id: "ig-leg/goat-ld",
        items: topBoard,
        key: (r) => r.id || r.name,
        row: (r, i) => ({
          art: h("span", { class: ["lpa-rank", r.isUser ? "me" : i === 0 ? "r1" : i === 1 ? "r2" : i === 2 ? "r3" : ""] }, `#${i + 1}`),
          title: r.name,
          sub: r.resume || "",
          side: `${r.score} PTS`,
          on: !!r.isUser,
        }),
        detail: (r) => {
          const idx = Math.max(0, topBoard.indexOf(r));
          const gap = Math.max(0, Math.round((Number(r.score) - myScore) * 10) / 10);
          return [
            ui.panel(
              tr({ en: "Hall of Fame Comparison", ru: "Сравнение с легендой", de: "Legenden-Vergleich" }),
              h("div", { class: "lpa-hero" }, h("span", { class: ["lpa-rank", r.isUser ? "me" : idx === 0 ? "r1" : idx === 1 ? "r2" : idx === 2 ? "r3" : ""] }, `#${idx + 1}`), h("div", null, h("b", null, r.name), h("small", null, r.resume || "")), h("span", { class: "lpa-pts" }, `${r.score}`)),
              ui.line(tr({ en: "Formula: Worlds 55 · Wheel/WMVP 24 · Major 22 · EWC/WC 16 · LAN MVP 10 · Finals 9 · Regional 2.5", ru: "Формула: Worlds 55 · Wheel/MVP 24 · Major 22 · EWC/WC 16 · LAN MVP 10 · Финал 9 · Регионал 2.5", de: "Formel: Worlds 55 · MVP 24 · Major 22 · EWC 16 · Finals 9 · Reg 2.5" }), "dim"),
              !r.isUser
                ? ui.meter(tr({ en: `Your Progress vs ${r.name}`, ru: `Твой прогресс до ${r.name}`, de: `Fortschritt zu ${r.name}` }), r.score > 0 ? Math.min(1, myScore / r.score) : 1, gap > 0 ? `${myScore} / ${r.score} (-${gap} pts)` : tr({ en: "OVERTAKEN!", ru: "ОБОГНАЛ!", de: "ÜBERHOLT!" }))
                : ui.kv([[tr({ en: "Your Current Rank", ru: "Твоё место в истории", de: "Dein Platz" }), `#${v.goat.rank}`]])
            ),
            ui.panel(
              tr({ en: "Pre-Match Hype Cycle", ru: "Шкала хайпа перед матчем", de: "Hype-Zyklus" }),
              (() => {
                const targets = v.hypeTargets || [];
                if (hypeTargetIdx >= targets.length) hypeTargetIdx = 0;
                const activeOpp = v.hype?.active && v.hype.step > 0 ? { id: v.hype.oppId, name: v.hype.oppName } : (targets[hypeTargetIdx] || { id: null, name: "Rival" });
                const chBonus = hypeChannel === "twitch_clip" ? 8 : hypeChannel === "press_conf" ? 5 : 0;
                return [
                  ui.meter(tr({ en: "Hype Meter", ru: "Уровень хайпа", de: "Hype" }), (v.hype?.meter || 0) / 100, `${v.hype?.meter || 0}% (${v.hype?.step || 0}/3)`, (v.hype?.meter || 0) >= 75),
                  ui.kv([
                    [tr({ en: "Target Rival", ru: "Цель вызова", de: "Rivale" }), activeOpp.name],
                    [tr({ en: "Channel", ru: "Канал", de: "Kanal" }), hypeChannel === "twitch_clip" ? "Twitch Clip (+8%)" : hypeChannel === "press_conf" ? "Press Conf (+5%)" : "Y Post"],
                  ]),
                  targets.length > 1 && !(v.hype?.active && v.hype.step > 0)
                    ? ui.buttons(ui.button("ig-leg/h-tgt", `${tr({ en: "Switch Target", ru: "Сменить цель", de: "Ziel" })}: ${activeOpp.name} ▸`, () => { hypeTargetIdx = (hypeTargetIdx + 1) % targets.length; page.draw(); }))
                    : null,
                  ui.buttons(
                    ui.button("ig-leg/ch-y", `Y Post${hypeChannel === "y_post" ? " ✓" : ""}`, () => { hypeChannel = "y_post"; page.draw(); }),
                    ui.button("ig-leg/ch-p", `Press (+5%)${hypeChannel === "press_conf" ? " ✓" : ""}`, () => { hypeChannel = "press_conf"; page.draw(); }),
                    ui.button("ig-leg/ch-t", `Clip (+8%)${hypeChannel === "twitch_clip" ? " ✓" : ""}`, () => { hypeChannel = "twitch_clip"; page.draw(); })
                  ),
                  ui.line(hypeStatusText, hypeDisabled ? "dim" : "g-up"),
                  ...v.hypeStyles.map((st) =>
                    ui.row({
                      key: `ig-leg/h/${st.id}`,
                      title: `${tr(st.label)} → ${activeOpp.name}`,
                      sub: `+${st.hypeAdd + chBonus}% Hype${st.backfire ? ` · ${tr({ en: "Meme risk if lost + teammate DM!", ru: "Риск мемов при лузе + реакция тиммейта в Discord!", de: "Meme-Risiko!" })}` : ""}`,
                      side: v.hypeMaxed ? "MAX" : v.hypeLockedToday ? tr({ en: "DONE", ru: "ГОТОВО", de: "FERTIG" }) : `+${st.hypeAdd + chBonus}%`,
                      off: hypeDisabled,
                      run: () => igAct(page, "hypeStep", { style: st.id, oppId: activeOpp.id, oppName: activeOpp.name, channel: hypeChannel }, { en: `Hype raised (+${st.hypeAdd + chBonus}%) vs ${activeOpp.name}!`, ru: `Хайп поднят (+${st.hypeAdd + chBonus}%) против ${activeOpp.name}!`, de: `Hype erhöht!` }),
                    })
                  ),
                ];
              })()
            ),
            ui.panel(
              tr({ en: "Public Guarantee (Stakes & Rewards)", ru: "Публичная гарантия (Ставки и Награды)", de: "Öffentliches Versprechen" }),
              v.guarantee?.status === "active"
                ? ui.line(`${tr({ en: "ACTIVE", ru: "АКТИВНА", de: "AKTIV" })}: ${tr(v.guarantee.label)}`, "g-warn")
                : v.guarantees.map((g) =>
                    ui.row({
                      key: `ig-leg/g/${g.id}`,
                      title: tr(g.label),
                      sub: g.locked
                        ? tr({ en: "Requires an active Pro Club contract", ru: "Требуется контракт с про-клубом", de: "Pro-Club-Vertrag erforderlich" })
                        : g.gentleFail
                          ? tr({ en: `Win: +${g.fameReward.toLocaleString("en-US")} fans · Miss: fans laugh it off (rookie ambition)`, ru: `Победа: +${g.fameReward.toLocaleString("en-US")} фанов · Провал: комьюнити просто улыбнётся (амбиции новичка)`, de: `Sieg: +${g.fameReward.toLocaleString("en-US")} Fans · Rookie-Ambiton` })
                          : tr({ en: `Win: +${g.fameReward.toLocaleString("en-US")} fans & +${g.trustReward} Trust · Fail: ${g.failTrust || -7} Trust`, ru: `Победа: +${g.fameReward.toLocaleString("en-US")} фанов и +${g.trustReward} доверия · Провал: ${g.failTrust || -7}`, de: `Sieg: +${g.fameReward.toLocaleString("en-US")} Fans` }),
                      side: g.locked ? tr({ en: "CLUB", ru: "КЛУБ", de: "CLUB" }) : `${fmtK(g.fameReward)} FANS`,
                      off: !!g.locked,
                      run: () => igAct(page, "guarantee", { id: g.id }, { en: `Public guarantee posted on Y! Keep it to earn +${g.fameReward.toLocaleString("en-US")} fans.`, ru: `Публичная гарантия выложена на Y! Выполни её ради +${g.fameReward.toLocaleString("en-US")} фанов.`, de: "Versprechen gepostet!" }),
                    })
                  )
            ),
          ];
        },
        run: () => {},
      });

      return {
        left: {
          title: tr({ en: "All-Time GOAT Hall of Fame", ru: "Зал Славы · Рейтинг GOAT", de: "Ewiger GOAT-Index" }),
          nodes: [ui.scroll("ig-leg/goat", ldGoat.list)],
        },
        right: {
          title: tr({ en: "Legend Dossier, Hype & Guarantees", ru: "Сравнение, Хайп и Гарантии", de: "Vergleich, Hype & Versprechen" }),
          nodes: [ui.scroll("ig-leg/goat-r", ldGoat.detail)],
        },
      };
    },
  }));

  // In-Game Page 2: Career -> School & Off-Season (Split cleanly into 2 spacious parts — ZERO overflow!)
  ctx.ingame.page("legacy-pro-arc.life", (ui) => ({
    title: { en: "School & breaks", ru: "Учёба и отдых", de: "Schule & Pausen" },
    sub: (v) => (v && v.active ? `${tr({ en: "Age", ru: "Возраст", de: "Alter" })} ${v.age} · ${v.offSeason?.open ? tr({ en: "Off-Season Open", ru: "Межсезонье открыто", de: "Off-Season offen" }) : tr({ en: "Active Season", ru: "Идёт сезон", de: "Aktive Saison" })}` : ""),
    load: () => ctx.invoke("view"),
    parts: (v) => [
      { id: "festivals", title: { en: "Off-Season Festivals", ru: "Межсезонные фестивали", de: "Off-Season Festivals" }, badge: v?.festivalInvite?.status === "pending" ? "!" : 0 },
      { id: "school", title: { en: "School & Last Dance", ru: "Учёба и Последний танец", de: "Schule & Last Dance" }, badge: v && (v.school?.examActive || v.unretirementOffer) ? "!" : 0 },
    ],
    view: (v, part, page) => {
      if (!v || !v.active) return { left: { nodes: [ui.empty("calendar", tr({ en: "No active career", ru: "Нет карьеры", de: "Keine Karriere" }), "")] } };
      const off = v.offSeason || { open: false, reason: "" };

      if (part === "school") {
        const ldGate = v.lastDanceGate || { ok: true, reason: "" };
        return {
          left: {
            title: tr({ en: "School / University Balance", ru: "Баланс учёбы и карьеры", de: "Schule & Karriere" }),
            nodes: [
              ui.panel(
                tr({ en: "Academic Schedule", ru: "Учебное расписание", de: "Schulplan" }),
                ui.kv([
                  [tr({ en: "Player Age", ru: "Возраст игрока", de: "Alter" }), String(v.age)],
                  [tr({ en: "Exam Week", ru: "Неделя экзаменов", de: "Prüfungswoche" }), v.school.examActive ? tr({ en: "ACTIVE", ru: "АКТИВНА", de: "AKTIV" }) : v.school.homeschool ? tr({ en: "Homeschool", ru: "Дом. обучение", de: "Homeschool" }) : tr({ en: "Clear", ru: "Свободно", de: "Frei" }), v.school.examActive ? "bad" : "good"],
                ]),
                v.school.examActive
                  ? [
                      ui.row({ key: "ig-leg/ex-st", first: true, title: tr({ en: "Study (-scrim chem, +6 mind, 3 Ranked/day)", ru: "Учиться (-химия, +6 mind, лимит 3 Ranked/день)", de: "Lernen" }), side: "SAFE", run: () => igAct(page, "examChoice", { choice: "study" }, { en: "Studied — +6 Mind, daily Ranked cap active.", ru: "Учёба выбрана — +6 менталка, лимит Ranked активен.", de: "Gelernt!" }) }),
                      ui.row({ key: "ig-leg/ex-sk", title: tr({ en: "Skip & Grind Ranked (-9 mind, parents upset)", ru: "Забить на экзамены (-9 mind, родители злятся)", de: "Grinden" }), side: "RISK", run: () => igAct(page, "examChoice", { choice: "skip_grind" }, { en: "Skipped exams — -9 Mind, parents upset!", ru: "Забил на учёбу — -9 менталка, родители злятся!", de: "Ignoriert!" }) }),
                      ui.row({ key: "ig-leg/ex-hm", title: tr({ en: "Negotiate Homeschooling", ru: "Договориться о дом. обучении", de: "Homeschooling" }), side: "PRO", run: () => igAct(page, "examChoice", { choice: "negotiate_homeschool" }, { en: "Homeschooling approved!", ru: "Домашнее обучение одобрено!", de: "Genehmigt!" }) }),
                    ]
                  : [ui.line(tr({ en: "Exams affect scrim schedule & daily Ranked cap (never artificially nerfs your gameplay skill). Applies up to age 18.", ru: "Экзамены влияют на расписание скримов и дневной лимит Ranked, но никогда не режут твой реальный скилл. Действует до 18 лет.", de: "Prüfungen betreffen nur Scrims & Tageslimit, nie deinen Skill (bis 18 Jahre)." }), "dim")]
              ),
            ],
          },
          right: {
            title: tr({ en: "The Last Dance & Unretirement", ru: "Последний танец и Камбэк", de: "Last Dance & Comeback" }),
            nodes: [
              ui.panel(
                tr({ en: "Endgame Arc", ru: "Финальная глава карьеры", de: "Karriere-Finale" }),
                ui.kv([
                  [tr({ en: "Last Dance", ru: "Последний танец", de: "Last Dance" }), v.lastDance.active ? "LIVE" : v.lastDance.completed ? "DONE" : "—"],
                  [tr({ en: "Comeback Offer", ru: "Зов на камбэк", de: "Comeback-Ruf" }), v.unretirementOffer ? v.unretirementOffer.fromClubName : "—"],
                ]),
                !v.lastDance.active && !v.lastDance.completed
                  ? ui.row({
                      key: "ig-leg/ld",
                      title: tr({ en: "Announce The Last Dance", ru: "Объявить «Последний танец»", de: "The Last Dance ankündigen" }),
                      sub: ldGate.ok ? tr({ en: "Final farewell season (+1.5 OVR team buff & +12,000 fans)", ru: "Прощальный сезон (+1.5 OVR команде и +12,000 фанов)", de: "Abschiedssaison (+1.5 OVR & +12.000 Fans)" }) : ldGate.reason,
                      side: ldGate.ok ? "ANNOUNCE" : tr({ en: "LOCKED", ru: "ЗАКРЫТО", de: "GESPERRT" }),
                      off: !ldGate.ok,
                      run: () => igAct(page, "lastDance", {}, { en: "The Last Dance announced! +12,000 fans & +1.5 OVR team buff.", ru: "«Последний танец» объявлен! +12,000 фанов и +1.5 OVR.", de: "Last Dance angekündigt!" }),
                    })
                  : null,
                v.lastDance.completed
                  ? [
                      ui.row({
                        key: "ig-leg/unret-1",
                        title: tr({ en: "1-Tournament Return", ru: "Камбэк на 1 турнир", de: "1-Turnier-Comeback" }),
                        sub: tr({ en: "+10,000 fans · 21-day comeback stint", ru: "+10,000 фанов · возвращение на 1 турнир", de: "+10.000 Fans" }),
                        side: "1 EVENT",
                        run: () => igAct(page, "unretire", { kind: "one_tournament" }, { en: "One-tournament comeback locked! +10,000 fans.", ru: "Возвращение на 1 турнир оформлено! +10,000 фанов.", de: "Comeback aktiv!" }),
                      }),
                      ui.row({
                        key: "ig-leg/unret-full",
                        title: tr({ en: "Full Unretirement Comeback", ru: "Полноценное возвращение из отставки", de: "Voll-Comeback" }),
                        sub: tr({ en: "+18,000 fans · +8 GOAT comeback bonus", ru: "+18,000 фанов · +8 очков в GOAT Index", de: "+18.000 Fans · +8 GOAT-Bonus" }),
                        side: "FULL",
                        run: () => igAct(page, "unretire", { kind: "full_comeback" }, { en: "Welcome back, legend! +18,000 fans.", ru: "С возвращением, легенда! +18,000 фанов.", de: "Willkommen zurück!" }),
                      }),
                    ]
                  : null
              ),
            ],
          },
        };
      }

      // Default part: Clean listDetail for Off-Season Festivals (zero vertical overflow!)
      const festColors = { heatseeker_cup: "#f59e0b", charity_2v2_mix: "#4fd48b", handicap_1v2: "#a855f7" };
      const festTag = { heatseeker_cup: "HS", charity_2v2_mix: "2v2", handicap_1v2: "PRO" };
      const ldFest = ui.listDetail({
        id: "ig-leg/fests-ld",
        card: true,
        items: v.festivals,
        key: (f) => f.id,
        row: (f) => ({
          art: h("span", { class: "lpa-rank", style: { background: `linear-gradient(145deg, ${festColors[f.id] || "#38bdf8"}, rgba(12,16,24,.9))`, color: "#fff" } }, festTag[f.id] || "CUP"),
          title: tr(f.label),
          lines: [
            f.eligible ? `$${(f.scaledPrize || f.prize).toLocaleString("en-US")} · +${f.followers.toLocaleString("en-US")} ${tr({ en: "fans", ru: "фанов", de: "Fans" })}` : f.reason,
            off.open ? tr({ en: "Playable in Rocket League or Sim", ru: "Можно сыграть в RL или симулировать", de: "In RL spielbar oder simulierbar" }) : tr({ en: "Opens during schedule breaks / off-season", ru: "Открывается в паузах / межсезонье", de: "Öffnet in der Off-Season" }),
          ],
          side: off.open && f.eligible ? tr({ en: "OPEN", ru: "ОТКРЫТО", de: "OFFEN" }) : tr({ en: "LOCKED", ru: "ЗАКРЫТО", de: "GESPERRT" }),
        }),
        detail: (f) => {
          const unlocked = !!(off.open && f.eligible);
          return [
            ui.panel(
              tr(f.label),
              ui.line(off.open ? (off.label || tr({ en: "Off-Season Window Open!", ru: "Окно межсезонья открыто!", de: "Off-Season offen!" })) : (off.reason || tr({ en: "Active RLCS season — wait for break.", ru: "Идёт активный сезон RLCS.", de: "Aktive Saison." })), off.open ? "g-up" : "g-warn"),
              ui.kv([
                [tr({ en: "Winner Prize", ru: "Приз за победу", de: "Preisgeld" }), `$${(f.scaledPrize || f.prize).toLocaleString("en-US")}`, "good"],
                [tr({ en: "Follower Gain", ru: "Прирост фанатов", de: "Follower" }), `+${f.followers.toLocaleString("en-US")}`],
                [tr({ en: "Format", ru: "Формат", de: "Format" }), f.heatseeker ? "2v2 Heatseeker" : f.id === "charity_2v2_mix" ? "2v2 Charity Mix" : "Showmatch Showcase"],
              ]),
              !f.eligible ? ui.inset(ui.line(f.reason, "dim")) : null,
              f.eligible ? [ui.line(tr(AGAINST), "dim"), themEl(f, 52)] : null,
              unlocked
                ? ui.buttons(
                    ui.button(`ig-leg/frl/${f.id}`, tr({ en: "Play in RL", ru: "Играть в Rocket League", de: "In RL spielen" }), () => igAct(page, "festival", { offerId: f.id, decision: "accept", how: "rl", mateId: mateOf(f)?.id }, festToast), "play"),
                    ui.button(`ig-leg/fsim/${f.id}`, tr({ en: "Simulate Match", ru: "Симулировать матч", de: "Simulieren" }), () => igAct(page, "festival", { offerId: f.id, decision: "accept", how: "sim", mateId: mateOf(f)?.id }, festToast), "forward")
                  )
                : null,
              v.festivalInvite?.status === "pending"
                ? ui.buttons(ui.button("ig-leg/f-dec", tr({ en: "Decline Invite (Zero Penalty)", ru: "Отказаться (без штрафа)", de: "Ablehnen" }), () => igAct(page, "festival", { decision: "decline" }, festToast), "close"))
                : null
            ),
            f.eligible && mateOf(f)
              ? ui.panel(tr(WITH), ...f.mates.map((/** @type {any} */ m) => ui.row({ key: `ig-leg/fm/${f.id}/${m.id}`, on: m.id === mateOf(f).id, art: festFace(m, 46), title: m.name, sub: kindText(m), side: m.id === mateOf(f).id ? "✓" : "", run: () => ((festMate[f.id] = m.id), page.draw()) })))
              : null,
            v.lastFestivalResult
              ? ui.panel(
                  tr({ en: "Last Festival Result", ru: "Прошлый фестиваль", de: "Letztes Ergebnis" }),
                  ui.kv([
                    [tr(v.lastFestivalResult.label), v.lastFestivalResult.score, v.lastFestivalResult.won ? "good" : "bad"],
                    [tr({ en: "Earned", ru: "Заработано", de: "Gewinn" }), `+$${Number(v.lastFestivalResult.prizeWon || 0).toLocaleString("en-US")} · +${Number(v.lastFestivalResult.followersWon || 0).toLocaleString("en-US")} fans`],
                  ])
                )
              : null,
          ];
        },
        run: () => {},
      });

      return {
        left: { title: tr({ en: "Off-Season Festivals (Optional)", ru: "Межсезонные фестивали", de: "Off-Season Festivals" }), nodes: [ui.scroll("ig-leg/f-list", ldFest.list)] },
        right: { title: tr({ en: "Event Details & Launch", ru: "Детали и Запуск", de: "Details & Start" }), nodes: [ui.scroll("ig-leg/f-detail", ldFest.detail)] },
      };
    },
  }));

  // In-Game Page 3: TEAM -> Synergy & Influence (Right inside the TEAM menu!)
  ctx.ingame.page("legacy-pro-arc.synergy", (ui) => ({
    title: { en: "Synergy", ru: "Синергия", de: "Zusammenspiel" },
    sub: (v) => (v && v.active ? `${tr(v.synergy.label)} (${v.synergy.ratingDelta >= 0 ? "+" : ""}${v.synergy.ratingDelta} OVR) · ${tr({ en: "Influence", ru: "Влияние", de: "Einfluss" })} ${v.influence.score}/100` : ""),
    load: () => ctx.invoke("view"),
    view: (v, _part, page) => {
      if (!v || !v.active) return { left: { nodes: [ui.empty("users", tr({ en: "No active career", ru: "Нет карьеры", de: "Keine Karriere" }), "")] } };
      return {
        left: {
          title: tr({ en: "Playstyle Synergy & Retraining", ru: "Синергия плейстайлов и Переквалификация", de: "Spielstil-Synergie" }),
          nodes: [
            ui.panel(
              `${tr({ en: "Current Style", ru: "Твой стиль", de: "Dein Stil" })}: ${String(v.playstyle || "balanced").toUpperCase()}`,
              ui.kv([
                [tr({ en: "Trio Synergy", ru: "Синергия трио", de: "Trio-Synergie" }), tr(v.synergy.label), v.synergy.ratingDelta >= 0 ? "good" : "bad"],
                [tr({ en: "Squad OVR Shift", ru: "Сдвиг OVR", de: "OVR-Effekt" }), `${v.synergy.ratingDelta >= 0 ? "+" : ""}${v.synergy.ratingDelta}`, v.synergy.ratingDelta >= 0 ? "good" : "bad"],
                [tr({ en: "Retraining", ru: "Переобучение", de: "Umschulung" }), v.retraining && !v.retraining.done ? `→ ${v.retraining.targetStyle} (${v.retraining.endDate})` : "—"],
              ]),
              ui.line(tr(v.synergy.note), "dim"),
              ...v.playstyles.map((st, i) =>
                ui.row({
                  key: `ig-leg/ret/${st}`,
                  first: i === 0,
                  title: tr({ en: `Retrain → ${st}`, ru: `Переобучиться → ${st}`, de: `Umschulen → ${st}` }),
                  sub: tr({ en: "3-week transition to unlock Perfect Rotation (+1.5 OVR)", ru: "3 недели переквалификации ради Идеальной ротации (+1.5 OVR)", de: "3 Wochen Umschulung (+1.5 OVR)" }),
                  side: v.playstyle === st ? "NOW" : "3 WK",
                  on: v.playstyle === st,
                  run: () => igAct(page, "retrain", { style: st }, { en: `3-week retraining to ${st} started!`, ru: `Переквалификация в ${st} на 3 недели запущена!`, de: "Umschulung gestartet!" }),
                })
              )
            ),
          ],
        },
        right: {
          title: tr({ en: "Scene Influence", ru: "Влияние на сцену", de: "Szene-Einfluss" }),
          nodes: [
            ui.panel(
              tr({ en: "How much the scene copies you", ru: "Как сцена тебя копирует", de: "Wie sehr die Szene dir nacheifert" }),
              ui.meter(tr({ en: "Scene Influence", ru: "Индекс влияния", de: "Einfluss" }), (v.influence.score || 0) / 100, `${v.influence.score}/100`),
              ui.kv([
                [tr({ en: "Tier", ru: "Уровень", de: "Stufe" }), tr(v.influence.tierLabel || v.influence.tier || "Rising")],
                [tr({ en: "Drive your look in ranked", ru: "Ездят с твоим видом в ранкеде", de: "Fahren deinen Look in Ranked" }), `${Math.round((v.influence.botCopyRate ?? v.influence.adoptionChance ?? 0) * 100)}%`],
              ]),
              ui.line(tr({ en: "Show everybody your camera and your car. After a win more people copy you, after a loss they laugh.", ru: "Покажи всем свою камеру и машину. После победы тебя копируют чаще, после поражения смеются.", de: "Zeig allen deine Kamera und dein Auto. Nach einem Sieg machen es dir mehr nach, nach einer Niederlage lachen sie." }), "dim"),
              h("div", { class: "leg-how" }, ...[
                ["thread", { en: "Post", ru: "Пост", de: "Beitrag" }, ""],
                ["pack", { en: "With training", ru: "С тренировкой", de: "Mit Training" }, "+30 %"],
                ["debate", { en: "Start a debate", ru: "Начать спор", de: "Streit anfangen" }, "+45 %"],
              ].map(([id, name, more]) => h("button", { class: ["g-btn2", camFormat === id && "on"], "data-focus-key": "ig-leg/cf-" + id, onclick: () => { camFormat = id; page.draw(); } }, h("span", null, tr(name)), more ? h("small", null, more) : null))),
              h("button", { class: "g-cta leg-publish", "data-focus-key": "ig-leg/set", disabled: v.influence.publish && v.influence.publish.ok === false ? true : null, onclick: () => igAct(page, "publishSettings", { format: camFormat }, (r) => ({ en: `Settings published! +${Number(r?.followersGained || 0).toLocaleString("en-US")} fans`, ru: `Настройки выложены! +${Number(r?.followersGained || 0).toLocaleString("en-US")} фанов`, de: "Preset geteilt!" })) }, h("b", null, tr({ en: "Publish", ru: "Опубликовать", de: "Veröffentlichen" }))),
              v.influence.publish && v.influence.publish.wait > 0
                ? ui.line(tr({ en: `Again in ${v.influence.publish.wait} days`, ru: `Снова через ${v.influence.publish.wait} дн.`, de: `Wieder in ${v.influence.publish.wait} Tagen` }), "dim")
                : v.influence.publish && v.influence.publish.ok === false
                  ? ui.line(tr({ en: "You need a club, 76 OVR or 5,000 fans for this", ru: "Нужен клуб, 76 OVR или 5000 фанов", de: "Dafür brauchst du einen Verein, 76 OVR oder 5000 Fans" }), "dim")
                  : null
            ),
          ],
        },
      };
    },
  }));
};
