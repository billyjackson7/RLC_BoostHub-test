// @ts-check
"use strict";

/**
 * media-agents-drama (Desktop Hub + Bespoke Agency-Grade In-Game Broadcast OS UI):
 *  - Part 1: Agents & Package Deal (listDetail Dossier with OVR/Follower gating, Hire/Switch/Fire)
 *  - Part 2: Personal Sponsors (DEDICATED 8-Brand Roster: Clean & 3x Shady, Active Contracts, Switch/Terminate, Club Conflict & Apology Crisis)
 *  - Part 3: Podcasts & PR (Broadcast Studio Desk ON AIR / OFF AIR + ShiftPulseRL Wire + Multi-Thesis TwitLonger Builder)
 *  - Part 4: Merch Studio (listDetail with Batch Size 100/250/600, Price Tier Budget/Standard/Luxury & strict Pro Club Jersey gating)
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const mp = () => (typeof RLC !== "undefined" && /** @type {any} */ (RLC).megapack) || null;
  const tr = (/** @type {any} */ o, /** @type {any} */ v) => (mp() ? mp().tr(o, v) : typeof o === "string" ? o : (o?.en || ""));
  const pill = (/** @type {any} */ txt, /** @type {string} */ tone) => (mp() ? mp().pill(txt, tone) : h("span", { class: "mp-pill" }, tr(txt)));
  const btn = (/** @type {any} */ txt, /** @type {Function} */ fn, /** @type {any} */ opts) => (mp() ? mp().btn(txt, fn, opts) : h("button", { onclick: fn }, tr(txt)));
  const igAct = (/** @type {any} */ page, /** @type {string} */ action, /** @type {any} */ payload, /** @type {any} */ okMsg) =>
    mp()
      ? mp().igAct(page, () => ctx.invoke(action, payload), okMsg)
      : page.do(async () => {
          const r = await ctx.invoke(action, payload);
          return r && r.ok === false ? { error: r.message || r.error } : r;
        }, okMsg ? tr(okMsg) : null);

  const fmtMoney = (/** @type {number} */ n) => `$${Math.round(Number(n) || 0).toLocaleString("en-US")}`;
  const fmtK = (/** @type {number} */ n) => {
    const v = Math.round(Number(n) || 0);
    return Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1).replace(/\.0$/, "")}K` : String(v);
  };
  const podcastSub = (/** @type {any} */ a) => {
    const fame = Number(a.scaledFame ?? a.fame) || 0;
    const rel = Number(a.relShift) || 0;
    const relPart = rel ? ` · ${rel > 0 ? "+" : ""}${rel} ${tr({ en: "pro relations", ru: "отн. с про", de: "Pro-Beziehungen" })}` : "";
    const spicyPart = a.spicy ? ` · ${tr({ en: "Viral clip", ru: "Вирусный клип", de: "Viraler Clip" })}` : "";
    return `+${fame.toLocaleString("en-US")} ${tr({ en: "fans", ru: "фанатов", de: "Fans" })}${relPart}${spicyPart}`;
  };
  const podcastSide = (/** @type {any} */ a) => `+${fmtK(a.scaledFame ?? a.fame)} ${tr({ en: "FANS", ru: "ФАН.", de: "FANS" })}`;

  // Bespoke In-Game Broadcast OS styles for Media, Agents, Sponsors & Merch Studio!
  ctx.ingame.addStyle(`
    .mad-mono { flex: none; width: 64px; height: 64px; border-radius: 12px; display: grid; place-items: center; font-weight: 800; font-size: 22px; letter-spacing: .04em; color: #fff; border: 1.5px solid rgba(255,255,255,.22); box-shadow: 0 8px 20px rgba(0,0,0,.38), inset 0 1px 0 rgba(255,255,255,.16); overflow: hidden; }
    .mad-mono.lg { width: 82px; height: 82px; font-size: 28px; border-radius: 14px; }
    .mad-mono img { width: 44px; height: 44px; display: block; object-fit: contain; filter: drop-shadow(0 2px 6px rgba(0,0,0,.45)); }
    .mad-mono.lg img { width: 56px; height: 56px; }
    .mad-hero { display: flex; align-items: center; gap: 18px; margin-bottom: 12px; }
    .mad-hero > div { flex: 1; min-width: 0; }
    .mad-hero b { display: block; font-size: 26px; line-height: 1.15; font-weight: 600; color: #fff; }
    .mad-hero small { display: block; margin-top: 4px; font-size: 17px; color: var(--dim); }
    .mad-chip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 11px; border-radius: 8px; border: 1.5px solid rgba(255,255,255,.18); font-size: 14.5px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; white-space: nowrap; color: #dbe5ef; }
    .mad-chip.safe { border-color: rgba(79,212,139,.6); background: rgba(79,212,139,.14); color: #5ce69b; }
    .mad-chip.shady { border-color: rgba(244,63,94,.65); background: rgba(244,63,94,.16); color: #ff8fa3; }
    .mad-chip.gold { border-color: rgba(229,180,83,.7); background: rgba(229,180,83,.18); color: #f6d98e; }
    .mad-chip.locked { border-color: rgba(148,163,184,.3); background: rgba(148,163,184,.08); color: #94a3b8; }
    .mad-onair { display: inline-flex; align-items: center; gap: 8px; padding: 4px 12px; border-radius: 999px; background: rgba(239,68,68,.2); border: 1.5px solid rgba(239,68,68,.65); color: #fca5a5; font-size: 14px; font-weight: 800; letter-spacing: .07em; text-transform: uppercase; }
    .mad-onair i { width: 9px; height: 9px; border-radius: 50%; background: #ef4444; box-shadow: 0 0 10px #ef4444; display: inline-block; }
    .mad-offair { display: inline-flex; align-items: center; gap: 8px; padding: 4px 12px; border-radius: 999px; background: rgba(148,163,184,.12); border: 1.5px solid rgba(148,163,184,.28); color: #94a3b8; font-size: 14px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
    .mad-pips { display: inline-flex; gap: 7px; align-items: center; margin-left: auto; }
    .mad-pip { width: 22px; height: 6px; border-radius: 999px; background: rgba(255,255,255,.14); }
    .mad-pip.done { background: #4fd48b; }
    .mad-pip.now { background: #f6d98e; box-shadow: 0 0 8px rgba(229,180,83,.7); }
    .mad-studio-top { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
    .mad-crisis { border-color: rgba(244,63,94,.7) !important; background: linear-gradient(135deg, rgba(244,63,94,.16), rgba(16,18,26,.94)) !important; }
    .g-card.mad-off > * { opacity: .52; }
    .g-card.mad-off.on > * { opacity: .88; }
    .g-card.mad-card { min-height: 112px; grid-template-columns: 92px 1fr auto; }
    .mad-pills-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  `);

  const mono = (/** @type {string} */ txt, /** @type {string} */ color, /** @type {boolean} */ lg = false) =>
    h("span", { class: ["mad-mono", lg && "lg"], style: { background: `linear-gradient(145deg, ${color || "#475569"}, rgba(12,15,24,.92))` } }, txt);

  // Authentic category-themed custom vector logos for all 20 sponsor brands & 3 merch items!
  const SVG_ART = {
    // Energy drink can + jagged lightning bolt (Monster / G-Fuel / Red Bull energy vibe)
    energy: (c) => `<svg viewBox="0 0 48 48" fill="none"><rect x="13" y="8" width="22" height="33" rx="5" fill="rgba(8,12,20,.6)" stroke="${c}" stroke-width="2.4"/><path d="M17 8V5h14v3" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/><path d="M27 14l-8 11h6l-3 10 9-12h-6l2-9z" fill="${c}" stroke="#fff" stroke-width=".9" stroke-linejoin="round"/></svg>`,
    // Offshore sportsbook / bookmaker emblem (crown + odds chip + dice stars)
    betting: (c) => `<svg viewBox="0 0 48 48" fill="none"><circle cx="24" cy="25" r="16" fill="rgba(16,8,14,.7)" stroke="${c}" stroke-width="2.6" stroke-dasharray="6 3"/><circle cx="24" cy="25" r="11" stroke="#fde68a" stroke-width="1.6" stroke-opacity=".85"/><path d="M16 28l2-9 6 4 6-4 2 9H16z" fill="${c}" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/><circle cx="18" cy="18" r="1.5" fill="#fde68a"/><circle cx="24" cy="15" r="1.7" fill="#fde68a"/><circle cx="30" cy="18" r="1.5" fill="#fde68a"/></svg>`,
    // Case-opening / loot crate emblem
    cases: (c) => `<svg viewBox="0 0 48 48" fill="none"><path d="M9 18l15-8 15 8v15l-15 8-15-8V18z" fill="rgba(16,8,20,.65)" stroke="${c}" stroke-width="2.4" stroke-linejoin="round"/><path d="M9 18l15 8 15-8M24 26v15" stroke="${c}" stroke-width="2.1"/><polygon points="24,12 27,17 24,21 21,17" fill="#fff"/></svg>`,
    // Meme crypto token prism + moon/rocket arc
    crypto: (c) => `<svg viewBox="0 0 48 48" fill="none"><polygon points="24,6 39,24 24,42 9,24" fill="rgba(20,12,8,.65)" stroke="${c}" stroke-width="2.4" stroke-linejoin="round"/><polygon points="24,13 32,24 24,35 16,24" fill="${c}" fill-opacity=".35" stroke="#fff" stroke-width="1.4"/><path d="M15 24h18M24 6v36" stroke="${c}" stroke-width="1.3" stroke-opacity=".6"/></svg>`,
    // Pro esports controller
    controller: (c) => `<svg viewBox="0 0 48 48" fill="none"><path d="M13 17h22c4.5 0 7.5 3.6 8.3 9.2l1 6.2c.5 3.1-1.9 5.6-4.7 4.6l-5.8-2.2c-1.5-.6-3.1-.8-4.7-.8H18.9c-1.6 0-3.2.2-4.7.8l-5.8 2.2c-2.8 1-5.2-1.5-4.7-4.6l1-6.2C5.5 20.6 8.5 17 13 17z" fill="rgba(10,16,26,.7)" stroke="${c}" stroke-width="2.3" stroke-linejoin="round"/><path d="M15 23v6M12 26h6" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="33" cy="23.5" r="1.8" fill="${c}"/><circle cx="36.5" cy="26.5" r="1.8" fill="#fff"/><circle cx="29.5" cy="26.5" r="1.8" fill="#fff"/><circle cx="33" cy="29.5" r="1.8" fill="${c}"/></svg>`,
    // Studio esports headset + soundwaves
    headset: (c) => `<svg viewBox="0 0 48 48" fill="none"><path d="M11 26v-3a13 13 0 0 1 26 0v3" stroke="${c}" stroke-width="2.8" stroke-linecap="round"/><rect x="8" y="24" width="7" height="12" rx="3.2" fill="${c}" fill-opacity=".35" stroke="#fff" stroke-width="1.8"/><rect x="33" y="24" width="7" height="12" rx="3.2" fill="${c}" fill-opacity=".35" stroke="#fff" stroke-width="1.8"/><path d="M37 36c0 4-4 5-10 5h-3" stroke="${c}" stroke-width="2" stroke-linecap="round"/><path d="M20 26v4M24 23v10M28 26v4" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`,
    // 360Hz OLED monitor
    monitor: (c) => `<svg viewBox="0 0 48 48" fill="none"><rect x="6" y="10" width="36" height="23" rx="3.5" fill="rgba(10,16,28,.7)" stroke="${c}" stroke-width="2.4"/><path d="M18 39h12M24 33v6" stroke="${c}" stroke-width="2.5" stroke-linecap="round"/><path d="M12 23l6-5 5 6 6-8 7 6" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    // Esports bucket chair
    chair: (c) => `<svg viewBox="0 0 48 48" fill="none"><path d="M17 9h14l3 18H14l3-18z" fill="rgba(12,16,24,.7)" stroke="${c}" stroke-width="2.3" stroke-linejoin="round"/><rect x="13" y="27" width="22" height="6" rx="2.5" fill="${c}" fill-opacity=".35" stroke="#fff" stroke-width="1.6"/><path d="M24 33v7M15 40h18M20 14h8" stroke="${c}" stroke-width="2.3" stroke-linecap="round"/></svg>`,
    // Silicon GPU microchip
    chip: (c) => `<svg viewBox="0 0 48 48" fill="none"><rect x="14" y="14" width="20" height="20" rx="4" fill="rgba(12,14,28,.75)" stroke="${c}" stroke-width="2.4"/><rect x="19" y="19" width="10" height="10" rx="2" fill="${c}" fill-opacity=".45" stroke="#fff" stroke-width="1.4"/><path d="M19 8v6M24 8v6M29 8v6M19 34v6M24 34v6M29 34v6M8 19h6M8 24h6M8 29h6M34 19h6M34 24h6M34 29h6" stroke="${c}" stroke-width="2" stroke-linecap="round"/></svg>`,
    // Electrolyte hydration drop
    hydration: (c) => `<svg viewBox="0 0 48 48" fill="none"><path d="M24 7C24 7 12 21 12 29a12 12 0 0 0 24 0c0-8-12-22-12-22z" fill="rgba(8,22,24,.65)" stroke="${c}" stroke-width="2.4"/><path d="M19 30a5 5 0 0 0 5 5" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><path d="M26 20l-4 6h4l-2 5" stroke="${c}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    // Gaming eyewear / visor
    eyewear: (c) => `<svg viewBox="0 0 48 48" fill="none"><path d="M6 21h14l2 7c.5 2-1.2 4-3.5 4H11c-2.5 0-4.5-2-4.8-4.5L6 21zM42 21H28l-2 7c-.5 2 1.2 4 3.5 4H37c2.5 0 4.5-2 4.8-4.5L42 21z" fill="${c}" fill-opacity=".28" stroke="${c}" stroke-width="2.3" stroke-linejoin="round"/><path d="M20 22h8" stroke="#fff" stroke-width="2.3" stroke-linecap="round"/></svg>`,
    // Streetwear diamond tag crest
    apparel: (c) => `<svg viewBox="0 0 48 48" fill="none"><path d="M16 11l8 4 8-4 8 7-5 7-3-2v15H16V23l-3 2-5-7 8-7z" fill="rgba(18,12,28,.7)" stroke="${c}" stroke-width="2.3" stroke-linejoin="round"/><path d="M21 24l3 3 3-3" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    // Kinetic sneaker
    footwear: (c) => `<svg viewBox="0 0 48 48" fill="none"><path d="M8 31l4-13 6 4 6-6 14 10c2.2 1.5 2.5 5-.2 6H10c-1.8 0-2.5-.6-2-1z" fill="rgba(22,12,18,.7)" stroke="${c}" stroke-width="2.3" stroke-linejoin="round"/><path d="M8 35h32M19 25l6 2" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`,
    // Fiber telecom pulse
    telecom: (c) => `<svg viewBox="0 0 48 48" fill="none"><circle cx="24" cy="24" r="4" fill="#fff"/><path d="M16 16a11.3 11.3 0 0 0 0 16M32 16a11.3 11.3 0 0 1 0 16M11 11a18.4 18.4 0 0 0 0 26M37 11a18.4 18.4 0 0 1 0 26" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/></svg>`,
    // Fintech digital vault card
    fintech: (c) => `<svg viewBox="0 0 48 48" fill="none"><rect x="7" y="13" width="34" height="22" rx="4.5" fill="rgba(8,22,18,.72)" stroke="${c}" stroke-width="2.4"/><path d="M7 20h34" stroke="${c}" stroke-width="2.4"/><rect x="12" y="25" width="8" height="5" rx="1.5" fill="#fde68a"/><circle cx="33" cy="27.5" r="3" fill="${c}"/></svg>`,
    // Luxury Swiss chronograph watch
    watch: (c) => `<svg viewBox="0 0 48 48" fill="none"><path d="M18 6h12l1 6H17l1-6zM17 36h14l-1 6H18l-1-6z" fill="${c}" fill-opacity=".35" stroke="${c}" stroke-width="1.8"/><circle cx="24" cy="24" r="12" fill="rgba(16,14,10,.8)" stroke="${c}" stroke-width="2.5"/><path d="M24 17v7l5 3" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    // Automotive aerodynamic winged crest
    auto: (c) => `<svg viewBox="0 0 48 48" fill="none"><path d="M6 20l12 2 6-6 6 6 12-2-6 10-12 7-12-7-6-10z" fill="rgba(22,10,12,.72)" stroke="${c}" stroke-width="2.3" stroke-linejoin="round"/><path d="M15 24h18M24 17v17" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    // Global airline jet
    airline: (c) => `<svg viewBox="0 0 48 48" fill="none"><path d="M24 7l4 13 13 5v4l-13-2-1 9 5 3v3l-8-2-8 2v-3l5-3-1-9-13 2v-4l13-5 4-13z" fill="${c}" fill-opacity=".32" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"/></svg>`,
    // Merch: Signature Pullover Hoodie
    hoodie: (c) => `<svg viewBox="0 0 48 48" fill="none"><path d="M17 10c2-3 12-3 14 0l3 5 8 7-4 13-5-2 1-8-2 15H16l-2-15 1 8-5 2-4-13 8-7 3-5z" fill="rgba(18,12,28,.75)" stroke="${c}" stroke-width="2.3" stroke-linejoin="round"/><path d="M19 14c1.5 3 8.5 3 10 0M21 17v7M27 17v7" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path d="M18 32h12l-1.5 5h-9L18 32z" fill="${c}" fill-opacity=".35" stroke="${c}" stroke-width="1.5"/></svg>`,
    // Merch: Official Pro Esports Jersey
    jersey: (c) => `<svg viewBox="0 0 48 48" fill="none"><path d="M16 9l8 4 8-4 10 7-4 9-5-2v17H15V23l-5 2-4-9 10-7z" fill="rgba(10,18,28,.75)" stroke="${c}" stroke-width="2.3" stroke-linejoin="round"/><path d="M19 10l5 5 5-5" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M15 26h18M24 20l1.6 3.2 3.4.5-2.5 2.4.6 3.4-3.1-1.6-3.1 1.6.6-3.4-2.5-2.4 3.4-.5L24 20z" fill="${c}" stroke="#fff" stroke-width="1"/></svg>`,
  };

  function svgBadge(/** @type {string} */ kind, /** @type {string} */ color, /** @type {boolean} */ lg = false) {
    const fn = SVG_ART[/** @type {keyof typeof SVG_ART} */ (kind)] || SVG_ART.controller;
    const rawSvg = fn(color || "#38bdf8").replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
    const src = `data:image/svg+xml;utf8,${encodeURIComponent(rawSvg)}`;
    return h(
      "span",
      {
        class: ["mad-mono", lg && "lg"],
        style: {
          background: `radial-gradient(circle at 30% 25%, ${color || "#38bdf8"}44, rgba(11,14,22,.96) 72%)`,
          borderColor: `${color || "#38bdf8"}88`,
        },
      },
      h("img", { src, alt: kind, draggable: "false" })
    );
  }

  const chip = (/** @type {any} */ txt, /** @type {string} */ kind = "") =>
    h("span", { class: ["mad-chip", kind] }, tr(txt));

  // Local Merch Studio & TwitLonger interactive configuration state
  let merchBatch = 250;
  let merchPriceTier = "standard"; // "budget" | "standard" | "luxury"
  let tlPreset = "classy"; // "classy" | "org" | "spicy"

  const hasCareer = () => {
    const s = ctx.game.snapshot();
    if (s && s.career && s.career.kickoff) return false;
    return !!(s && s.career && Array.isArray(s.career.teams)) || !!ctx.snapshot();
  };
  const swap = (el, node) => (ctx.dom.keepFocus ? ctx.dom.keepFocus(el, () => el.replaceChildren(node)) : el.replaceChildren(node));
  let spDuration = 90;
  let spLoad = "standard";
  let spAsk = 0;

  // ------------------------------------------------------------------ Desktop Electron Tab
  async function renderMedia(el) {
    const d = await ctx.invoke("view").catch(() => null);
    if (!d || !d.active) {
      el.replaceChildren(h("div", { class: "mp-card" }, h("p", { class: "mp-sub" }, tr({ en: "Load a career to open Agents, Sponsors & Media.", ru: "Открой карьеру для Агентов, Спонсоров и Медиа.", de: "Karriere laden für Agenten, Sponsoren & Medien." }))));
      return;
    }
    const run = async (act, payload, msg) => {
      const r = await ctx.invoke(act, payload).catch((e) => ({ ok: false, message: e.message }));
      if (r && r.ok) {
        if (ctx.ui.toast) ctx.ui.toast(typeof msg === "function" ? msg(r) : tr(msg), "success");
        if (mp()?.syncGame) await mp().syncGame();
        renderMedia(el);
      } else if (ctx.ui.toast) {
        ctx.ui.toast(r?.message || tr({ en: "Action unavailable", ru: "Недоступно", de: "Nicht möglich" }), "error");
      }
    };

    // 1) Agents & Package Deal
    const agentCard = h(
      "div",
      { class: "mp-card d-prestige", style: "--mp-i:0" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Representation & Package Deal", ru: "Агенты и Пакетная сделка", de: "Agenten & Duo-Pakt" })), pill(tr(d.agent.label), d.agentHired ? "gold" : "cyan")),
      h("p", { class: "mp-sub" }, tr(d.agent.desc)),
      ...d.agents.map((ag) =>
        h(
          "div",
          { class: "mp-row" },
          h("div", { class: "mp-row-l" }, h("b", null, `${ag.name} · ${tr(ag.label)}`), h("span", null, ag.eligible ? tr(ag.desc) : `${tr({ en: "Locked: needs", ru: "Закрыто: нужно", de: "Gesperrt:" })} ${ag.minOvr}+ OVR / ${ag.minFollowers.toLocaleString("en-US")}+ fans`)),
          h("div", { class: "mp-row-r" },
            ag.current
              ? btn({ en: "Part Ways", ru: "Уволить", de: "Trennen" }, () => run("fireAgent", {}, { en: "Now self-represented.", ru: "Теперь без агента.", de: "Ohne Agent." }), { kind: "danger", key: `mad/fire/${ag.id}` })
              : btn(
                  ag.eligible
                    ? { en: ag.costNow > 0 ? `Hire (${fmtMoney(ag.costNow)})` : "Sign Free", ru: ag.costNow > 0 ? `Нанять (${fmtMoney(ag.costNow)})` : "Подписать", de: "Verpflichten" }
                    : { en: "Locked", ru: "Закрыто", de: "Gesperrt" },
                  () => run("switchAgent", { agentId: ag.id }, { en: `Signed with ${ag.name}!`, ru: `Подписан агент ${ag.name}!`, de: `${ag.name} verpflichtet!` }),
                  { kind: ag.eligible ? "gold" : "", disabled: !ag.eligible, key: `mad/ag/${ag.id}` }
                )
          )
        )
      ),
      h("div", { class: "mp-row", style: "margin-top:8px" }, h("div", { class: "mp-row-l" }, h("b", null, tr({ en: "Package Deal Pact", ru: "Пакт совместного перехода", de: "Duo-Wechselpakt" })), h("span", null, d.packageDeal?.active ? d.packageDeal.partnerName : tr({ en: "Lock a 2-player transfer pact with a close teammate", ru: "Договорись с другом переходить только парой", de: "Wechselpakt mit Freund schliessen" })))),
      h("div", { class: "mp-actions" },
        !d.packageDeal?.active && d.friends.length
          ? btn({ en: `Pact with ${d.friends[0].name}`, ru: `Пакт с ${d.friends[0].name}`, de: `Pakt mit ${d.friends[0].name}` }, () => run("packageDeal", { partnerId: d.friends[0].id }, { en: "Package Deal signed!", ru: "Пакетная сделка заключена!", de: "Pakt geschlossen!" }), { kind: "gold", key: "mad/pact" })
          : null,
        d.packageDeal?.active
          ? btn({ en: "Break Pact Solo (Betrayal!)", ru: "Кинуть друга (Предательство!)", de: "Pakt brechen!" }, () => run("packageDeal", { breakSolo: true }, { en: "Pact betrayed — instant Nemesis!", ru: "Пакт нарушен — родился Немезис!", de: "Pakt gebrochen!" }), { kind: "danger", key: "mad/betray" })
          : null
      )
    );

    // 2) Sponsors (Real 8-Brand Roster + Active Contracts + Scandal Apology)
    const scamSp = d.sponsors.find((x) => x.scamTriggered && !x.apologyDone);
    const sponsorCard = h(
      "div",
      { class: "mp-card d-economy", style: "--mp-i:1" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Personal Sponsors & Brand Deals", ru: "Личные спонсоры и Бренды", de: "Persönliche Sponsoren" })), pill(`${d.activeSponsors.length} ACTIVE`, d.activeSponsors.length ? "emerald" : "gold")),
      scamSp
        ? h(
            "div",
            { class: "mp-row" },
            h("div", { class: "mp-row-l" }, h("b", null, `SCANDAL: ${scamSp.brand} rug-pulled!`), h("span", null, tr({ en: "Choose your public response immediately.", ru: "Выбери реакцию на скам-скандал.", de: "Wähle deine Reaktion." }))),
            h("div", { class: "mp-actions" },
              btn({ en: "Sincere + Refund", ru: "Извиниться + Возврат", de: "Rückerstattung" }, () => run("apology", { sponsorId: scamSp.id, tone: "sincere_refund" }, { en: "Sincere apology posted!", ru: "Искреннее видео спасло репутацию!", de: "Entschuldigung online!" }), { kind: "gold", key: "mad/ap-ref" }),
              btn({ en: "Corporate Dry", ru: "Сухой текст", de: "Trockenes Statement" }, () => run("apology", { sponsorId: scamSp.id, tone: "corporate_dry" }, { en: "Statement posted (-8% fans).", ru: "Сухое заявление (-8% фанов).", de: "Statement online." }), { key: "mad/ap-dry" })
            )
          )
        : null,
      d.pendingSponsorConflict
        ? h(
            "div",
            { class: "mp-row" },
            h("div", { class: "mp-row-l" }, h("b", null, `Club Conflict: ${d.pendingSponsorConflict.brand}`), h("span", null, tr({ en: "Conflicts with club energy sponsor.", ru: "Конфликт с энергетиком клуба.", de: "Konflikt mit Club-Sponsor." }))),
            h("div", { class: "mp-actions" },
              btn({ en: "Share Cut (72%)", ru: "Доля клубу (72%)", de: "Teilen (72%)" }, () => run("signSponsor", { brandId: d.pendingSponsorConflict.brandId, category: d.pendingSponsorConflict.category, conflictResolution: "share_cut" }, { en: "Signed with club revenue share!", ru: "Подписано с долей клубу!", de: "Unterschrieben!" }), { kind: "gold", key: "mad/cf-sh" }),
              btn({ en: "Clash (-14 Rep)", ru: "Конфликт (-14)", de: "Konflikt (-14)" }, () => run("signSponsor", { brandId: d.pendingSponsorConflict.brandId, category: d.pendingSponsorConflict.category, conflictResolution: "clash" }, { en: "Signed despite club anger!", ru: "Подписано вопреки клубу!", de: "Unterschrieben!" }), { kind: "danger", key: "mad/cf-cl" }),
              btn({ en: "Refuse", ru: "Отказ", de: "Ablehnen" }, () => run("signSponsor", { conflictResolution: "refuse" }, { en: "Deal declined.", ru: "Отказ.", de: "Abgelehnt." }), { key: "mad/cf-no" })
            )
          )
        : null,
      ...d.brands.map((b) =>
        h(
          "div",
          { class: "mp-row" },
          h(
            "div",
            { class: "mp-row-l" },
            h("b", null, `${b.brand} ${b.shady ? "· 3× RISK" : "· SAFE"}`),
            h("span", null, b.activeDeal
              ? `${tr({ en: "ACTIVE", ru: "АКТИВЕН", de: "AKTIV" })} · ${fmtMoney(b.activeDeal.weeklyPay)}/wk · ${tr({ en: "until", ru: "до", de: "bis" })} ${b.activeDeal.endDate}`
              : b.eligible
                ? `${fmtMoney(b.estWeekly)}/wk · ${tr({ en: "Bonus", ru: "Бонус", de: "Bonus" })} ${fmtMoney(b.signingBonus)}`
                : `${tr({ en: "Locked: needs", ru: "Закрыто: нужно", de: "Gesperrt:" })} ${b.minFollowers.toLocaleString("en-US")}+ fans / ${b.minOvr}+ OVR`)
          ),
          h(
            "div",
            { class: "mp-row-r" },
            b.activeDeal
              ? btn({ en: "Terminate", ru: "Расторгнуть", de: "Kündigen" }, () => run("terminateSponsor", { sponsorId: b.activeDeal.id }, { en: `Terminated ${b.brand}.`, ru: `Контракт с ${b.brand} расторгнут.`, de: "Gekündigt." }), { kind: "danger", key: `mad/term/${b.id}` })
              : btn(
                  b.sameCatDeal ? { en: "Switch", ru: "Сменить", de: "Wechseln" } : { en: "Sign", ru: "Подписать", de: "Annehmen" },
                  () => run("signSponsor", { brandId: b.id, replaceExisting: !!b.sameCatDeal }, (r) => `${b.brand}: +${fmtMoney(r.signingBonus)} bonus (${fmtMoney(r.sponsor?.weeklyPay)}/wk)`),
                  { kind: b.shady ? "danger" : "gold", disabled: !b.eligible, key: `mad/sp/${b.id}` }
                )
          )
        )
      )
    );

    // 3) Podcasts, Insiders & TwitLonger
    const onAir = !!(d.podcast && !d.podcast.done);
    const activeQ = onAir ? d.podcastQuestions[d.podcast.qIndex] : null;
    const prCard = h(
      "div",
      { class: "mp-card d-media", style: "--mp-i:2" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Podcasts, Insiders & TwitLonger", ru: "Подкасты, Инсайдеры и TwitLonger", de: "Podcasts, Insider & TwitLonger" })), pill(onAir ? "ON AIR" : "OFF AIR", onAir ? "crimson" : "violet")),
      onAir && activeQ
        ? [
            h("p", { class: "mp-sub" }, `${d.podcast.showName} (${d.podcast.qIndex + 1}/${d.podcastQuestions.length}): ${tr(activeQ.q)}`),
            h("div", { class: "mp-actions" }, ...activeQ.answers.map((a) => btn(`${tr(a.label)} (${podcastSide(a)})`, () => run("podcast", { answerId: a.id }, (r) => `+${(r.fameGained || 0).toLocaleString("en-US")} fans`), { key: `mad/pod/${a.id}` }))),
          ]
        : d.podcastEligibility.ok
          ? h("div", { class: "mp-actions" }, ...d.podcastShows.map((sh) => btn({ en: `Go On ${sh.name}`, ru: `Эфир: ${sh.name}`, de: sh.name }, () => run("requestPodcast", { showId: sh.id }, { en: `Live on ${sh.name}!`, ru: `Ты в эфире ${sh.name}!`, de: `Live bei ${sh.name}!` }), { kind: "gold", disabled: d.podcastWait > 0, key: `mad/req/${sh.id}` })))
          : h("p", { class: "mp-sub" }, tr({ en: "OFF AIR — Pro podcasts only invite players with 78+ OVR, 20K+ fans, or a Pro Club (74+ OVR).", ru: "НЕ В ЭФИРЕ — на про-подкасты зовут только игроков с 78+ OVR, 20K+ фанов или контрактом в про-клубе.", de: "OFF AIR – Podcasts laden nur ab 78+ OVR, 20K+ Fans oder Pro-Club ein." })),
      h("div", { class: "mp-actions", style: "margin-top:10px" },
        btn({ en: "Plant Managed Leak", ru: "Управляемый слив", de: "Gezielter Leak" }, () => run("rumorAction", { action: "managed_leak" }, (r) => r.wageRaise ? `+$${r.wageRaise.toLocaleString("en-US")} wage!` : `+${(r.hypeFans || 0).toLocaleString("en-US")} fans!`), { kind: "gold", disabled: !d.canManagedLeak, key: "mad/leak" }),
        btn({ en: "Publish TwitLonger", ru: "Опубликовать TwitLonger", de: "TwitLonger posten" }, () => run("twitlonger", { theses: ["thank_fans"], targetName: d.twitLongerEligibility.targets[0]?.name }, { en: "TwitLonger published!", ru: "TwitLonger опубликован!", de: "TwitLonger online!" }), { disabled: !d.twitLongerEligibility.ok, key: "mad/tl" })
      )
    );

    // 4) Merch Studio
    const merchCard = h(
      "div",
      { class: "mp-card d-drama", style: "--mp-i:3" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Limited Merch & Controller Studio", ru: "Студия дропов мерча и контроллеров", de: "Merch- & Controller-Studio" })), pill(`${d.merchHistory.length} DROPS`, "gold")),
      ...d.merchItems.map((it) =>
        h(
          "div",
          { class: "mp-row" },
          h(
            "div",
            { class: "mp-row-l" },
            h("b", null, tr(it.label)),
            h("span", null, !it.eligible
              ? it.lockReason === "no-club"
                ? tr({ en: "Locked: requires Pro Club contract", ru: "Закрыто: нужен контракт с клубом", de: "Gesperrt: Pro-Club nötig" })
                : `${tr({ en: "Locked: needs", ru: "Закрыто: нужно", de: "Gesperrt:" })} ${it.ovrNeed}+ OVR & ${it.folNeed.toLocaleString("en-US")}+ fans`
              : d.merchWait > 0
                ? tr({ en: `Cooldown: next drop ready in ${d.merchWait} day(s)`, ru: `Кулдаун: следующий дроп через ${d.merchWait} дн.`, de: `Abklingzeit: ${d.merchWait} Tag(e)` })
                : `${tr({ en: "Est.", ru: "Прогноз", de: "Schätzung" })}: ${it.preview250.sold}/250 · ${it.preview250.net >= 0 ? "+" : ""}${fmtMoney(it.preview250.net)}`)
          ),
          h("div", { class: "mp-row-r" }, btn(d.merchWait > 0 ? { en: `Wait ${d.merchWait}d`, ru: `КД ${d.merchWait}д`, de: `In ${d.merchWait}T` } : { en: `Drop ×250`, ru: `Дроп ×250`, de: `Drop ×250` }, () => run("merchDrop", { itemId: it.id, batch: 250, priceTier: "standard" }, (r) => `${r.drop?.sold}/${r.drop?.batch} · ${r.drop?.net >= 0 ? "+" : ""}${fmtMoney(r.drop?.net)}`), { kind: "gold", disabled: !it.eligible || d.merchWait > 0, key: `mad/m/${it.id}` }))
        )
      )
    );

    swap(el, h("div", { class: "mp-page" }, h("div", { class: "mp-grid-2" }, agentCard, sponsorCard), h("div", { class: "mp-grid-2" }, prCard, merchCard)));
  }

  ctx.ui.addTab({
    id: "media-agents-drama.hub",
    section: "career",
    title: { en: "Agents, Sponsors & Merch", ru: "Агенты, Спонсоры и Мерч", de: "Agenten, Sponsoren & Merch" },
    visible: hasCareer,
    badge: () => Number(ctx.snapshot()?.alerts) || 0,
    ingame: { group: "career", sub: { en: "Agents, 20 Sponsor Brands, Podcasts, Insiders & Merch Studio", ru: "Агенты, 20 брендов спонсоров, подкасты, инсайдеры и мерч", de: "Agenten, 20 Sponsoren, Podcasts & Merch-Studio" } },
    render: renderMedia,
  });

  // ------------------------------------------------------------------ Bespoke Agency-Grade In-Game Broadcast OS Page (4 Dedicated Parts!)
  ctx.ingame.page("media-agents-drama.hub", (ui) => ({
    title: { en: "Agents, Sponsors & Merch", ru: "Агенты, Спонсоры и Мерч", de: "Agenten, Sponsoren & Merch" },
    sub: (v) => {
      if (!v || !v.active) return "";
      const agTxt = v.agentHired ? v.agent.name : tr({ en: "Self-Represented", ru: "Без агента", de: "Ohne Agent" });
      const spTxt = `${v.activeSponsors.length} ${tr({ en: "sponsors", ru: "спонс.", de: "Sponsoren" })}`;
      const folTxt = `${fmtK(v.profile.followers)} ${tr({ en: "fans", ru: "фанов", de: "Fans" })}`;
      return `${agTxt} · ${spTxt} · ${folTxt} · ${v.profile.ovr} OVR`;
    },
    load: () => ctx.invoke("view"),
    parts: (v) => [
      { id: "agents", title: { en: "Agents & Pact", ru: "Агенты и Пакт", de: "Agenten & Pakt" } },
      {
        id: "sponsors",
        title: { en: "Sponsors", ru: "Спонсоры", de: "Sponsoren" },
        badge: v && ((v.sponsors || []).some((x) => x.scamTriggered && !x.apologyDone) || v.pendingSponsorConflict) ? "!" : (v?.activeSponsors?.length || 0),
      },
      {
        id: "pr",
        title: { en: "Podcasts & PR", ru: "Подкасты и PR", de: "Podcasts & PR" },
        badge: v && (v.podcastInvite || (v.podcast && !v.podcast.done)) ? "LIVE" : 0,
      },
      { id: "merch", title: { en: "Merch Studio", ru: "Мерч-студия", de: "Merch-Studio" } },
    ],
    view: (v, part, page) => {
      if (!v || !v.active) return { left: { nodes: [ui.empty("mic", tr({ en: "No active career", ru: "Нет карьеры", de: "Keine Karriere" }), "")] } };
      const prof = v.profile;

      // ================================================================ PART 2: DEDICATED SPONSORS (8 Brands + Active Deals + Switch/Terminate + Crisis!)
      if (part === "sponsors") {
        const scamSp = (v.sponsors || []).find((x) => x.scamTriggered && !x.apologyDone);
        const sortedBrands = [...v.brands].sort((a, b) => (b.activeDeal ? 1 : 0) - (a.activeDeal ? 1 : 0) || (b.eligible ? 1 : 0) - (a.eligible ? 1 : 0));

        const ld = ui.listDetail({
          id: "ig-mad/sp",
          card: true,
          items: sortedBrands,
          key: (b) => b.id,
          row: (b) => ({
            cls: "mad-card" + (!b.eligible && !b.activeDeal ? " mad-off" : ""),
            art: svgBadge(b.logoKind || "controller", b.accent, false),
            title: b.brand,
            lines: [
              b.activeDeal
                ? `${fmtMoney(b.activeDeal.weeklyPay)}/wk · ${tr({ en: "until", ru: "до", de: "bis" })} ${b.activeDeal.endDate}`
                : b.eligible
                  ? `${fmtMoney(b.estWeekly)}/wk · ${tr({ en: "Bonus", ru: "Бонус", de: "Bonus" })} ${fmtMoney(b.signingBonus)}`
                  : `${tr({ en: "Needs", ru: "Нужно", de: "Ab" })} ${fmtK(b.minFollowers)} ${tr({ en: "fans", ru: "фан.", de: "Fans" })} / ${b.minOvr} OVR`,
              tr(v.sponsorCategories.find((c) => c.id === b.category)?.label || b.category),
            ],
            side: b.activeDeal
              ? chip({ en: "ACTIVE", ru: "АКТИВЕН", de: "AKTIV" }, "gold")
              : !b.eligible
                ? chip({ en: "LOCKED", ru: "ЗАКРЫТО", de: "GESPERRT" }, "locked")
                : b.shady
                  ? chip({ en: `${b.payMult}× RISK`, ru: `×${b.payMult} РИСК`, de: `${b.payMult}× RISIKO` }, "shady")
                  : chip({ en: "SAFE", ru: "ЧИСТЫЙ", de: "SICHER" }, "safe"),
          }),
          detail: (b) => {
            const catLabel = tr(v.sponsorCategories.find((c) => c.id === b.category)?.label || b.category);
            const active = b.activeDeal;
            const neg = v.pendingNegotiation && v.pendingNegotiation.brandId === b.id ? v.pendingNegotiation : null;
            const deliv = v.pendingDeliverable && active && v.pendingDeliverable.sponsorId === active.id ? v.pendingDeliverable : null;
            const loadMult = spLoad === "heavy" ? 1.28 : spLoad === "light" ? 0.85 : 1.0;
            const durMult = spDuration >= 150 ? 1.08 : spDuration <= 45 ? 0.94 : 1.0;
            const askMult = 1 + spAsk;
            const previewWeekly = Math.round(b.estWeekly * loadMult * durMult * askMult);
            const previewBonus = Math.round(b.signingBonus * loadMult * durMult * askMult);
            return [
              deliv
                ? ui.panel(
                    `📣 ${tr({ en: `SPONSOR CAMPAIGN DUE: ${deliv.brand}`, ru: `ЗАДАЧА ОТ СПОНСОРА: ${deliv.brand}`, de: `SPONSOR-KAMPAGNE: ${deliv.brand}` })}`,
                    ui.line(tr({ en: "Your sponsor wants a campaign deliverable this week — complete it for a bonus or skip to protect scrim focus (2 skips = breach).", ru: "Спонсор ждёт рекламную активность на этой неделе — выполни за бонус или пропусти ради праков (2 пропуска = разрыв контракта).", de: "Dein Sponsor erwartet eine Kampagne diese Woche." }), "g-warn"),
                    ui.row({ key: "ig-mad/del-full", first: true, title: tr({ en: "Full Promo Shoot (+65% weekly bonus · +fans · +4 fatigue)", ru: "Полноценная съёмка (+65% к чеку · +фаны · +4 уст.)", de: "Voll-Shoot (+65 % Bonus)" }), side: "SHOOT", run: () => igAct(page, "sponsorDeliverable", { mode: "full_shoot" }, (r) => `+${fmtMoney(r.bonus)} bonus!`) }),
                    ui.row({ key: "ig-mad/del-qk", title: tr({ en: "Quick Social Post (+20% bonus · 0 fatigue)", ru: "Быстрый пост в Y (+20% бонус · 0 усталости)", de: "Kurzer Post (+20 %)" }), side: "POST", run: () => igAct(page, "sponsorDeliverable", { mode: "quick_post" }, (r) => `+${fmtMoney(r.bonus)} bonus!`) }),
                    ui.row({ key: "ig-mad/del-sk", title: tr({ en: "Skip to Focus on Scrims (+2 Mind · Contract Warning)", ru: "Пропустить ради праков (+2 менталка · Предупреждение)", de: "Überspringen (Warnung)" }), side: "SKIP", run: () => igAct(page, "sponsorDeliverable", { mode: "skip" }, (r) => r.terminated ? tr({ en: "Contract terminated after 2 skips!", ru: "Контракт разорван после 2 пропусков!", de: "Vertrag gekündigt!" }) : tr({ en: "Skipped — sponsor issued warning 1/2.", ru: "Пропущено — спонсор вынес предупреждение 1/2.", de: "Warnung 1/2 erhalten." })) })
                  )
                : null,
              neg
                ? ui.panel(
                    `🤝 ${tr({ en: `COUNTER-OFFER FROM ${neg.brand}`, ru: `ВСТРЕЧНЫЙ ОФФЕР ОТ ${neg.brand}`, de: `GEGENANGEBOT: ${neg.brand}` })}`,
                    ui.line(tr({ en: `${neg.brand} met you halfway at +${Math.round((neg.finalMult - 1) * 100)}% (${fmtMoney(neg.estWeekly)}/wk, ${neg.durationDays}d, ${neg.deliverableLoad}).`, ru: `${neg.brand} пошли навстречу: +${Math.round((neg.finalMult - 1) * 100)}% (${fmtMoney(neg.estWeekly)}/нед, ${neg.durationDays} дн., нагрузка: ${neg.deliverableLoad}).`, de: `${neg.brand} bietet ${fmtMoney(neg.estWeekly)}/W!` }), "g-up"),
                    ui.buttons(
                      ui.button("ig-mad/neg-acc", tr({ en: `Accept Counter (+${fmtMoney(neg.signingBonus)})`, ru: `Принять встречный (+${fmtMoney(neg.signingBonus)})`, de: "Annehmen" }), () => igAct(page, "signSponsor", { brandId: neg.brandId, durationDays: neg.durationDays, deliverableLoad: neg.deliverableLoad, acceptCounter: true, replaceExisting: !!neg.replaceExisting }, (r) => `${neg.brand}: +${fmtMoney(r.signingBonus)} (${fmtMoney(r.sponsor?.weeklyPay)}/wk)`), "check")
                    )
                  )
                : null,
              scamSp
                ? ui.panel(
                    tr({ en: `SCAM CRISIS: ${scamSp.brand}`, ru: `СКАНДАЛ: ${scamSp.brand} СОСКАМИЛСЯ!`, de: `SKANDAL: ${scamSp.brand}` }),
                    ui.line(tr({ en: "Your shady sponsor rug-pulled fans! Pick your response to contain the fallout:", ru: "Серый спонсор кинул фанатов! Выбери реакцию прямо сейчас:", de: "Dein Sponsor ist ein Scam! Wähle deine Reaktion:" }), "g-down"),
                    ui.row({
                      key: "ig-mad/ap-ref",
                      title: tr({ en: "Record Sincere Apology + Refund Fans", ru: "Искреннее видео + Возврат фанатам", de: "Entschuldigung + Rückerstattung" }),
                      sub: `${tr({ en: "Cost", ru: "Цена", de: "Kosten" })}: ${fmtMoney(Math.round(scamSp.monthlyPay * 0.6))} · ${tr({ en: "Clears scandal", ru: "Спасает репутацию", de: "Rettet Ruf" })}`,
                      side: "REFUND",
                      run: () => igAct(page, "apology", { sponsorId: scamSp.id, tone: "sincere_refund" }, (r) => `${tr({ en: "Reputation saved!", ru: "Репутация спасена!", de: "Ruf gerettet!" })} (-${fmtMoney(r.refund)})`),
                    }),
                    ui.row({
                      key: "ig-mad/ap-dry",
                      title: tr({ en: "Post Corporate Dry Statement", ru: "Сухое PR-заявление", de: "Trockenes Statement" }),
                      sub: tr({ en: "Free, loses 8% followers", ru: "Бесплатно, потеря 8% фанатов", de: "Gratis, -8 % Follower" }),
                      side: "-8% FANS",
                      run: () => igAct(page, "apology", { sponsorId: scamSp.id, tone: "corporate_dry" }, { en: "Statement posted (-8% followers).", ru: "Заявление опубликовано (-8% фанов).", de: "Statement online." }),
                    }),
                    ui.row({
                      key: "ig-mad/ap-ign",
                      title: tr({ en: "Ignore the Scandal", ru: "Проигнорировать скандал", de: "Ignorieren" }),
                      sub: tr({ en: "Free, loses 16% followers", ru: "Бесплатно, потеря 16% фанатов", de: "Gratis, -16 % Follower" }),
                      side: "-16% FANS",
                      run: () => igAct(page, "apology", { sponsorId: scamSp.id, tone: "ignore" }, { en: "Ignored scandal (-16% followers).", ru: "Скандал проигнорирован (-16% фанов).", de: "Ignoriert (-16 % Follower)." }),
                    })
                  )
                : null,
              v.pendingSponsorConflict
                ? ui.panel(
                    tr({ en: `CLUB SPONSOR CONFLICT: ${v.pendingSponsorConflict.brand}`, ru: `КОНФЛИКТ СО СПОНСОРОМ КЛУБА: ${v.pendingSponsorConflict.brand}`, de: `CLUB-KONFLIKT: ${v.pendingSponsorConflict.brand}` }),
                    ui.line(tr({ en: "Your club already has an Energy Drink partner! How do you resolve it?", ru: "У твоего клуба уже есть энергетик-спонсор! Как решить конфликт?", de: "Dein Club hat bereits einen Energy-Sponsor!" }), "g-warn"),
                    ui.buttons(
                      ui.button("ig-mad/cf-sh", tr({ en: "Share Cut (72%)", ru: "Доля клубу (72%)", de: "Teilen (72%)" }), () => igAct(page, "signSponsor", { brandId: v.pendingSponsorConflict.brandId, category: v.pendingSponsorConflict.category, conflictResolution: "share_cut" }, { en: "Signed with club share (72%)!", ru: "Контракт подписан с долей клубу!", de: "Unterschrieben!" })),
                      ui.button("ig-mad/cf-cl", tr({ en: "Clash (-14 Rep)", ru: "Конфликт (-14)", de: "Konflikt (-14)" }), () => igAct(page, "signSponsor", { brandId: v.pendingSponsorConflict.brandId, category: v.pendingSponsorConflict.category, conflictResolution: "clash" }, { en: "Signed despite club backlash (-14 rep)!", ru: "Подписано вопреки клубу (-14 отн.)!", de: "Unterschrieben!" })),
                      ui.button("ig-mad/cf-no", tr({ en: "Refuse", ru: "Отказ", de: "Ablehnen" }), () => igAct(page, "signSponsor", { conflictResolution: "refuse" }, { en: "Sponsor offer declined.", ru: "Оффер отклонён.", de: "Abgelehnt." }))
                    )
                  )
                : null,
              ui.panel(
                null,
                h("div", { class: "mad-hero" }, svgBadge(b.logoKind || "controller", b.accent, true), h("div", null, h("b", null, b.brand), h("small", null, `${catLabel} · ${active ? active.deliverableLoad || "standard" : `${spDuration}d · ${spLoad}`}`)), active ? chip({ en: "ACTIVE", ru: "АКТИВЕН", de: "AKTIV" }, "gold") : b.shady ? chip({ en: "SHADY", ru: "СЕРЫЙ", de: "RISKANT" }, "shady") : chip({ en: "VERIFIED", ru: "ЧИСТЫЙ", de: "SERIÖS" }, "safe")),
                ui.line(tr(b.tagline)),
                ui.kv([
                  [tr({ en: "Signing Bonus", ru: "Бонус при подписании", de: "Handgeld" }), fmtMoney(active ? active.signingBonus : previewBonus), "good"],
                  [tr({ en: "Weekly Retainer", ru: "Выплата в неделю", de: "Wöchentlich" }), `${fmtMoney(active ? active.weeklyPay : previewWeekly)}/wk`, "good"],
                  [tr({ en: "Scandal Risk", ru: "Риск скама", de: "Skandalrisiko" }), b.shady ? `${Math.round(b.scamRisk * 100)}% (${tr({ en: "High", ru: "Высокий", de: "Hoch" })})` : `0% (${tr({ en: "Safe", ru: "Безопасно", de: "Sicher" })})`, b.shady ? "bad" : "good"],
                  active ? [tr({ en: "Contract / Warnings", ru: "Срок / Предупрежд.", de: "Vertrag" }), `${active.endDate} · ${active.warnings || 0}/2`] : null,
                ]),
                b.shady ? ui.meter(tr({ en: "Rug-Pull Scandal Risk", ru: "Риск скам-скандала", de: "Rug-Pull-Risiko" }), b.scamRisk, `${Math.round(b.scamRisk * 100)}%`, true) : null,
                !b.eligible && !active
                  ? [
                      ui.inset(tr({ en: `${b.brand} only signs players with real reach or pro-level OVR — build your name first!`, ru: `${b.brand} не подписывают неизвестных игроков — сначала подними OVR или аудиторию!`, de: `${b.brand} verpflichtet nur bekannte Spieler.` })),
                      ui.meter(tr({ en: "Followers needed", ru: "Фанаты", de: "Follower" }), b.folPct, `${prof.followers.toLocaleString("en-US")} / ${b.minFollowers.toLocaleString("en-US")}`),
                      ui.meter(tr({ en: "Or OVR needed", ru: "Или рейтинг OVR", de: "Oder OVR" }), b.ovrPct, `${prof.ovr} / ${b.minOvr} OVR`),
                    ]
                  : null,
                active
                  ? ui.buttons(
                      ui.button(`ig-mad/term/${b.id}`, tr({ en: `Terminate ${b.brand}`, ru: `Расторгнуть ${b.brand}`, de: `${b.brand} kündigen` }), () => igAct(page, "terminateSponsor", { sponsorId: active.id }, { en: `Terminated partnership with ${b.brand}.`, ru: `Контракт с ${b.brand} расторгнут.`, de: "Vertrag gekündigt." }), "close")
                    )
                  : b.eligible
                    ? [
                        ui.buttons(
                          ui.button("ig-mad/d45", `45d${spDuration === 45 ? " ✓" : ""}`, () => { spDuration = 45; page.draw(); }),
                          ui.button("ig-mad/d90", `90d${spDuration === 90 ? " ✓" : ""}`, () => { spDuration = 90; page.draw(); }),
                          ui.button("ig-mad/d150", `150d (+8%)${spDuration === 150 ? " ✓" : ""}`, () => { spDuration = 150; page.draw(); })
                        ),
                        ui.buttons(
                          ...(v.deliverableLoads || []).map((dl) =>
                            ui.button(`ig-mad/dl/${dl.id}`, tr(dl.label) + (spLoad === dl.id ? " ✓" : ""), () => { spLoad = dl.id; page.draw(); })
                          )
                        ),
                        ui.buttons(
                          ui.button("ig-mad/a0", tr({ en: "Standard", ru: "Стандарт", de: "Standard" }) + (spAsk === 0 ? " ✓" : ""), () => { spAsk = 0; page.draw(); }),
                          ui.button("ig-mad/a15", `+15% ${tr({ en: "Counter", ru: "Торг", de: "Mehr" })}${spAsk === 0.15 ? " ✓" : ""}`, () => { spAsk = 0.15; page.draw(); }),
                          ui.button("ig-mad/a30", `+30% ${tr({ en: "Hardball", ru: "Жёстко", de: "Hart" })}${spAsk === 0.3 ? " ✓" : ""}`, () => { spAsk = 0.3; page.draw(); })
                        ),
                        ui.buttons(
                          ui.button(
                            `ig-mad/sign/${b.id}`,
                            spAsk > 0
                              ? tr({ en: `Pitch +${Math.round(spAsk * 100)}% to ${b.brand} (${fmtMoney(previewWeekly)}/wk)`, ru: `Выбить +${Math.round(spAsk * 100)}% у ${b.brand} (${fmtMoney(previewWeekly)}/нед)`, de: `Verhandeln mit ${b.brand}` })
                              : b.sameCatDeal
                                ? tr({ en: `Switch from ${b.sameCatDeal.brand} → ${b.brand}`, ru: `Сменить ${b.sameCatDeal.brand} → ${b.brand}`, de: `Wechseln zu ${b.brand}` })
                                : tr({ en: `Sign ${b.brand} (+${fmtMoney(previewBonus)})`, ru: `Подписать ${b.brand} (+${fmtMoney(previewBonus)})`, de: `${b.brand} annehmen` }),
                            () => igAct(page, "signSponsor", { brandId: b.id, durationDays: spDuration, deliverableLoad: spLoad, askPct: spAsk, replaceExisting: !!b.sameCatDeal }, (r) => r?.outcome === "counter" ? r.message : `${b.brand}: +${fmtMoney(r.signingBonus)} (${fmtMoney(r.sponsor?.weeklyPay)}/wk)`),
                            "check"
                          )
                        ),
                      ]
                    : null
              ),
            ];
          },
          run: () => {},
        });

        return {
          left: { title: `${tr({ en: "Sponsor Brands", ru: "Бренды и Офферы", de: "Sponsoren" })} (${v.activeSponsors.length} ${tr({ en: "active", ru: "актив.", de: "aktiv" })})`, nodes: [ui.scroll("ig-mad/sp-sc", ld.list)] },
          right: { title: tr({ en: "Brand Dossier & Contract", ru: "Контракт и Условия", de: "Vertragsdetails" }), nodes: [ld.detail] },
        };
      }

      // ================================================================ PART 3: PODCASTS (INVITATION STUDIO) & PR (INSIDERS + TWITLONGER)
      if (part === "pr") {
        const onAir = !!(v.podcast && !v.podcast.done);
        const activeQ = onAir ? v.podcastQuestions[v.podcast.qIndex] : null;
        const pe = v.podcastEligibility;
        const tle = v.twitLongerEligibility;
        const target0 = tle.targets[0] || { id: null, name: "RLCS Scene" };

        const studioPanel = onAir && activeQ
          ? ui.panel(
              null,
              h(
                "div",
                { class: "mad-studio-top" },
                h("span", { class: "mad-onair" }, h("i"), "ON AIR"),
                h("b", { style: "font-size:21px;color:#fff" }, v.podcast.showName),
                h("span", { class: "mad-pips" }, v.podcastQuestions.map((_, idx) => h("i", { class: ["mad-pip", idx < v.podcast.qIndex ? "done" : idx === v.podcast.qIndex ? "now" : ""] })))
              ),
              ui.line(`${tr({ en: "Host", ru: "Ведущие", de: "Host" })}: ${v.podcast.host || "RLCS Panel"}`, "dim"),
              ui.inset(ui.line(tr(activeQ.q))),
              ...activeQ.answers.map((a, i) =>
                ui.row({
                  key: `ig-mad/pod/${a.id}`,
                  first: i === 0,
                  title: tr(a.label),
                  sub: podcastSub(a),
                  side: podcastSide(a),
                  run: () => igAct(page, "podcast", { answerId: a.id }, (r) => `${r.episodeDone ? tr({ en: "Episode wrapped!", ru: "Выпуск завершён!", de: "Folge beendet!" }) : tr({ en: "Clipped live!", ru: "Цитата в эфире!", de: "Live geclippt!" })} +${(r.fameGained || 0).toLocaleString("en-US")} ${tr({ en: "fans", ru: "фанов", de: "Fans" })}`),
                })
              )
            )
          : v.podcastInvite
            ? ui.panel(
                null,
                h("div", { class: "mad-studio-top" }, h("span", { class: "mad-onair" }, h("i"), tr({ en: "INVITED", ru: "ПРИГЛАШЕНИЕ", de: "EINGELADEN" })), h("b", { style: "font-size:21px;color:#fff" }, v.podcastInvite.showName)),
                ui.line(`${v.podcastInvite.host} ${tr({ en: "invited you onto the next episode! Your recent form and name made headlines.", ru: "позвали тебя в новый выпуск! Твоё имя и игра сейчас на слуху.", de: "lädt dich in die nächste Folge ein!" })}`),
                ui.buttons(ui.button("ig-mad/pod-acc", tr({ en: `Go Live on ${v.podcastInvite.showName}`, ru: `Выйти в эфир ${v.podcastInvite.showName}`, de: `Live auf ${v.podcastInvite.showName}` }), () => igAct(page, "requestPodcast", { showId: v.podcastInvite.showId }, { en: "Microphone hot — ON AIR!", ru: "Микрофон включён — ты в эфире!", de: "Mikrofon an – ON AIR!" }), "mic"))
              )
            : pe.ok
              ? ui.panel(
                  null,
                  h("div", { class: "mad-studio-top" }, h("span", { class: "mad-offair" }, "OFF AIR"), h("b", { style: "font-size:20px;color:#fff" }, tr({ en: "RLCS Podcast Desk", ru: "Студия подкастов RLCS", de: "RLCS Podcast-Studio" }))),
                  v.podcastWait > 0
                    ? ui.line(tr({ en: `You were on air recently — hosts will invite you again in ${v.podcastWait} day(s).`, ru: `Ты недавно был в эфире — следующее приглашение через ${v.podcastWait} дн.`, de: `Nächster Auftritt in ${v.podcastWait} Tagen.` }), "dim")
                    : [
                        ui.line(tr({ en: "Your standing qualifies you as a guest — pick a show to book a live episode:", ru: "Твой уровень и узнаваемость позволяют зайти гостем на выпуск — выбери шоу:", de: "Wähle eine Show für einen Gastauftritt:" }), "dim"),
                        ...v.podcastShows.map((sh, i) =>
                          ui.row({
                            key: `ig-mad/req/${sh.id}`,
                            first: i === 0,
                            art: mono(sh.name.slice(0, 2).toUpperCase(), sh.accent),
                            title: sh.name,
                            sub: sh.host,
                            side: tr({ en: "BOOK", ru: "ЭФИР", de: "LIVE" }),
                            run: () => igAct(page, "requestPodcast", { showId: sh.id }, { en: `Live on ${sh.name}!`, ru: `Ты в эфире ${sh.name}!`, de: `Live bei ${sh.name}!` }),
                          })
                        ),
                      ]
                )
              : ui.panel(
                  null,
                  h("div", { class: "mad-studio-top" }, h("span", { class: "mad-offair" }, "OFF AIR"), chip({ en: "NOT INVITED", ru: "НЕТ ПРИГЛАШЕНИЙ", de: "KEINE EINLADUNG" }, "locked")),
                  ui.line(tr({ en: "Major RLCS podcasts (Chalked Cast, First Touch, Rizzo Show) don't invite unknown rookies yet.", ru: "Крупные подкасты RLCS (Chalked Cast, First Touch, Rizzo Show) пока не зовут неизвестных новичков.", de: "Grosse RLCS-Podcasts laden noch keine unbekannten Rookies ein." })),
                  ui.line(tr({ en: "Reach 78+ OVR (even as an unsigned ranked demon!), 20,000+ fans, or sign a Pro Club (74+ OVR).", ru: "Подними OVR до 78+ (даже без клуба!), набери 20 000+ фанатов или попади в про-клуб (74+ OVR).", de: "Erreiche 78+ OVR, 20.000+ Fans oder einen Pro-Club (74+ OVR)." }), "dim"),
                  ui.meter(tr({ en: "Pro Standing (OVR)", ru: "Уровень игры (OVR)", de: "Spielstärke (OVR)" }), pe.ovrPct, `${prof.ovr} / 78 OVR`),
                  ui.meter(tr({ en: "Or Fanbase", ru: "Или аудитория", de: "Oder Follower" }), pe.folPct, `${prof.followers.toLocaleString("en-US")} / 20,000`)
                );

        return {
          left: { title: tr({ en: "Scene Podcasts", ru: "Подкасты сцены", de: "Szene-Podcasts" }), nodes: [studioPanel] },
          right: {
            title: tr({ en: "Insiders & TwitLonger", ru: "Инсайдеры и TwitLonger", de: "Insider & TwitLonger" }),
            nodes: [
              ui.panel(
                tr({ en: "ShiftPulseRL Transfer Wire", ru: "Лента инсайдов ShiftPulseRL", de: "Transfer-Insider" }),
                v.canManagedLeak
                  ? ui.row({
                      key: "ig-mad/leak",
                      title: prof.hasClub
                        ? tr({ en: "Plant Salary Leverage Leak (+Wage)", ru: "Управляемый слив ради ЗП (+ЗП)", de: "Gezielter Leak (+Gehalt)" })
                        : tr({ en: "Plant Free-Agent Bidding War Leak", ru: "Слить слух о торгах за тебя (FA)", de: "Free-Agent-Bieterkampf-Leak" }),
                      sub: tr({ en: "Your agent leaks rival interest to ShiftPulseRL", ru: "Агент вбрасывает инсайд о предложениях топ-орг", de: "Dein Agent streut Insider-Gerüchte" }),
                      side: "LEAK",
                      run: () => igAct(page, "rumorAction", { action: "managed_leak" }, (r) => r.wageRaise ? `${tr({ en: "Salary raised", ru: "ЗП выросла", de: "Gehalt erhöht" })} +${fmtMoney(r.wageRaise)}!` : `+${(r.hypeFans || 0).toLocaleString("en-US")} ${tr({ en: "fans from FA hype!", ru: "фанов на хайпе FA!", de: "Fans!" })}`),
                    })
                  : ui.line(tr({ en: "Managed leaks unlock once you have an Agent + Pro Club or 76+ OVR clout.", ru: "Управляемые сливы открываются, когда у тебя есть Агент + про-клуб или 76+ OVR.", de: "Gezielte Leaks erfordern Agent + Pro-Club oder 76+ OVR." }), "dim"),
                ...(v.rumors.length
                  ? v.rumors.slice(0, 3).map((r) =>
                      ui.row({
                        key: `ig-mad/r/${r.id}`,
                        title: `[${r.tier}] ${String(r.text || "").slice(0, 56)}`,
                        sub: r.deniedDate ? tr({ en: "Denied on Y", ru: "Опровергнуто на Y", de: "Dementiert" }) : r.date || "",
                        side: r.aboutUser && !r.deniedDate ? tr({ en: "Deny", ru: "Фейк", de: "Dementi" }) : r.tier,
                        run: r.aboutUser && !r.deniedDate ? () => igAct(page, "rumorAction", { rumorId: r.id, action: "deny" }, { en: "Denied on Y!", ru: "Опровергнуто на Y!", de: "Dementiert!" }) : null,
                      })
                    )
                  : [ui.line(tr({ en: "Transfer wire is quiet today.", ru: "Сегодня на трансферном рынке тихо.", de: "Heute ruhig auf dem Markt." }), "dim")])
              ),
              ui.panel(
                tr({ en: "TwitLonger Statement Builder", ru: "Конструктор TwitLonger", de: "TwitLonger-Builder" }),
                tle.ok
                  ? [
                      ui.kv([[tr({ en: "Target", ru: "Адресат", de: "Ziel" }), target0.name]]),
                      ui.buttons(
                        ui.button("ig-mad/tl-p1", tr({ en: "Classy", ru: "Спокойно", de: "Fair" }), () => { tlPreset = "classy"; page.draw(); }),
                        ui.button("ig-mad/tl-p2", tr({ en: "Call Out Org", ru: "Против орги", de: "Org-Kritik" }), () => { tlPreset = "org"; page.draw(); }),
                        ui.button("ig-mad/tl-p3", tr({ en: "Spicy + Receipts", ru: "Скрины + Разнос", de: "Expose + Beweise" }), () => { tlPreset = "spicy"; page.draw(); })
                      ),
                      ui.row({
                        key: "ig-mad/tl-go",
                        title: `${tr({ en: "Publish TwitLonger", ru: "Опубликовать TwitLonger", de: "TwitLonger posten" })} (${tlPreset.toUpperCase()})`,
                        sub: tlPreset === "spicy"
                          ? tr({ en: "High engagement, splits community & triggers counter-statement", ru: "Взрыв охватов, раскол комьюнити и ответный тред", de: "Hohe Reichweite & Risiko für Gegenstatement" })
                          : tlPreset === "org"
                            ? tr({ en: "Calls out management — fan sympathy vs org friction", ru: "Критика менеджмента — поддержка фанов, удар по орге", de: "Kritik am Management" })
                            : tr({ en: "Clean PR statement respected by clubs & coaches", ru: "Чистый PR, уважение от клубов и тренеров", de: "Saubere PR" }),
                        side: "POST",
                        run: () => igAct(
                          page,
                          "twitlonger",
                          {
                            theses: tlPreset === "spicy" ? ["expose_mate", "drop_receipts"] : tlPreset === "org" ? ["org_mismanagement", "drop_receipts"] : ["thank_fans"],
                            targetId: target0.id,
                            targetName: target0.name,
                          },
                          (r) => `${tr({ en: "TwitLonger live!", ru: "TwitLonger опубликован!", de: "Online!" })} ${r.entry?.supportPct}% support · +${(r.entry?.followersGain || 0).toLocaleString("en-US")} fans`
                        ),
                      }),
                    ]
                  : [
                      ui.line(tr({ en: "Join a club/stack or build 5,000+ fans before the scene cares about a TwitLonger.", ru: "Вступи в клуб/стак или набери 5 000+ фанатов, чтобы твой TwitLonger кому-то был интересен.", de: "Club/Stack oder 5.000+ Fans nötig." }), "dim"),
                      ui.meter(tr({ en: "Followers", ru: "Фанаты", de: "Follower" }), tle.folPct, `${prof.followers.toLocaleString("en-US")} / 5,000`),
                    ]
              ),
            ],
          },
        };
      }

      // ================================================================ PART 4: MERCH STUDIO (BATCH SIZE + PRICE TIER + STRICT CLUB JERSEY GATE!)
      if (part === "merch") {
        const ld = ui.listDetail({
          id: "ig-mad/merch",
          card: true,
          items: v.merchItems,
          key: (it) => it.id,
          row: (it) => ({
            cls: "mad-card" + (!it.eligible || v.merchWait > 0 ? " mad-off" : ""),
            art: svgBadge(it.id, it.accent, false),
            title: tr(it.label),
            lines: [
              !it.eligible
                ? it.lockReason === "no-club"
                  ? tr({ en: "Requires an active Pro Club contract", ru: "Нужен контракт с про-клубом", de: "Erfordert Pro-Club-Vertrag" })
                  : `${tr({ en: "Needs", ru: "Нужно", de: "Ab" })} ${it.ovrNeed}+ OVR & ${fmtK(it.folNeed)} ${tr({ en: "fans", ru: "фан.", de: "Fans" })}`
                : v.merchWait > 0
                  ? tr({ en: `Drop Cooldown · Ready in ${v.merchWait} day(s)`, ru: `Кулдаун дропа · Готово через ${v.merchWait} дн.`, de: `Abklingzeit · Bereit in ${v.merchWait} Tag(en)` })
                  : `${tr({ en: "Base Retail", ru: "Базовая цена", de: "Preis" })} ${fmtMoney(it.defaultPrice)} · ${tr({ en: "Cost", ru: "Себест.", de: "Kosten" })} ${fmtMoney(it.unitCost)}`,
              tr(it.desc),
            ],
            side: !it.eligible
              ? chip({ en: "LOCKED", ru: "ЗАКРЫТО", de: "GESPERRT" }, "locked")
              : v.merchWait > 0
                ? chip({ en: `${v.merchWait}D CD`, ru: `${v.merchWait}Д КД`, de: `${v.merchWait}T` }, "locked")
                : chip({ en: "READY", ru: "ГОТОВО", de: "BEREIT" }, "safe"),
          }),
          detail: (it) => {
            const pMult = merchPriceTier === "budget" ? 0.85 : merchPriceTier === "luxury" ? 1.25 : 1.0;
            const retailNow = Math.round(it.defaultPrice * pMult);
            const upfrontNow = Math.round(merchBatch * it.unitCost);
            const launchBtn = ui.button(
              `ig-mad/launch/${it.id}`,
              v.merchWait > 0
                ? tr({ en: `Drop Cooldown — Ready in ${v.merchWait}d`, ru: `Кулдаун — готово через ${v.merchWait} дн.`, de: `Bereit in ${v.merchWait} Tagen` })
                : tr({ en: `Launch ×${merchBatch} Drop (${fmtMoney(upfrontNow)})`, ru: `Запустить тираж ×${merchBatch} (${fmtMoney(upfrontNow)})`, de: `Drop ×${merchBatch} starten` }),
              () => igAct(page, "merchDrop", { itemId: it.id, batch: merchBatch, priceTier: merchPriceTier }, (r) => `${r.drop?.itemLabel}: ${r.drop?.sold}/${r.drop?.batch} · ${(r.drop?.net || 0) >= 0 ? "+" : ""}${fmtMoney(r.drop?.net)}`),
              v.merchWait > 0 ? "clock" : "check"
            );
            if (v.merchWait > 0) /** @type {any} */ (launchBtn).disabled = true;
            return [
              ui.panel(
                null,
                h("div", { class: "mad-hero" }, svgBadge(it.id, it.accent, true), h("div", null, h("b", null, tr(it.label)), h("small", null, prof.wearingAtLan ? tr({ en: "LAN Tunnel Own Merch Active (+28% Demand!)", ru: "На LAN выбран «Свой мерч» (+28% к спросу!)", de: "LAN-Merch-Bonus aktiv (+28 %)!" }) : tr(it.desc))), !it.eligible ? chip({ en: "LOCKED", ru: "ЗАКРЫТО", de: "GESPERRT" }, "locked") : v.merchWait > 0 ? chip({ en: `${v.merchWait}D CD`, ru: `${v.merchWait}Д КД`, de: `${v.merchWait}T` }, "locked") : chip({ en: "STUDIO", ru: "СТУДИЯ", de: "STUDIO" }, "gold")),
                !it.eligible
                  ? [
                      ui.inset(
                        it.lockReason === "no-club"
                          ? tr({ en: "You can't sell an official Pro Player Jersey while unsigned! Sign with a Pro Club first.", ru: "Нельзя продавать именную про-джерси, когда ты без клуба! Сначала подпиши контракт с оргой.", de: "Offizielle Pro-Trikots erfordern zuerst einen Club-Vertrag!" })
                          : tr({ en: `Fans only buy merch from proven pros or major creators — reach ${it.ovrNeed}+ OVR & ${it.folNeed.toLocaleString("en-US")}+ fans, win a title, or hit ${(it.creatorScaleNeed || 35000).toLocaleString("en-US")}+ fans.`, ru: `Мерч покупают только у признанных про или крупных креаторов — нужно ${it.ovrNeed}+ OVR и ${it.folNeed.toLocaleString("en-US")}+ фанатов, титул или ${(it.creatorScaleNeed || 35000).toLocaleString("en-US")}+ фанатов.`, de: `Merch erfordert ${it.ovrNeed}+ OVR & ${it.folNeed.toLocaleString("en-US")}+ Fans oder einen Titel.` })
                      ),
                      ui.meter(tr({ en: "Pro Level (OVR)", ru: "Уровень игры (OVR)", de: "Spielstärke (OVR)" }), it.ovrPct, `${prof.ovr} / ${it.ovrNeed} OVR`),
                      ui.meter(tr({ en: "Fanbase Requirement", ru: "База фанатов", de: "Fanbase" }), it.folPct, `${prof.followers.toLocaleString("en-US")} / ${it.folNeed.toLocaleString("en-US")}`),
                    ]
                  : [
                      ui.kv([
                        [tr({ en: "Batch Size", ru: "Тираж партии", de: "Auflage" }), `×${merchBatch}`],
                        [tr({ en: "Retail Price", ru: "Розничная цена", de: "Verkaufspreis" }), `${fmtMoney(retailNow)} (${merchPriceTier})`],
                        [tr({ en: "Upfront Capital", ru: "Вложения в тираж", de: "Produktionskosten" }), fmtMoney(upfrontNow)],
                        [tr({ en: "Est. Demand (×250 ref)", ru: "Оценка спроса (на ×250)", de: "Schätzung" }), `${it.preview250.sold} ${tr({ en: "units", ru: "шт.", de: "Stk." })}`],
                      ]),
                      ui.buttons(
                        ui.button("ig-mad/b100", `×100${merchBatch === 100 ? " ✓" : ""}`, () => { merchBatch = 100; page.draw(); }),
                        ui.button("ig-mad/b250", `×250${merchBatch === 250 ? " ✓" : ""}`, () => { merchBatch = 250; page.draw(); }),
                        ui.button("ig-mad/b600", `×600${merchBatch === 600 ? " ✓" : ""}`, () => { merchBatch = 600; page.draw(); })
                      ),
                      ui.buttons(
                        ui.button("ig-mad/p-bud", tr({ en: "Fan Price -15%", ru: "Для фанов -15%", de: "Fanpreis -15%" }) + (merchPriceTier === "budget" ? " ✓" : ""), () => { merchPriceTier = "budget"; page.draw(); }),
                        ui.button("ig-mad/p-std", tr({ en: "Standard", ru: "Стандарт", de: "Standard" }) + (merchPriceTier === "standard" ? " ✓" : ""), () => { merchPriceTier = "standard"; page.draw(); }),
                        ui.button("ig-mad/p-lux", tr({ en: "Limited +25%", ru: "Лимитка +25%", de: "Limitiert +25%" }) + (merchPriceTier === "luxury" ? " ✓" : ""), () => { merchPriceTier = "luxury"; page.draw(); })
                      ),
                      ui.buttons(launchBtn),
                    ]
              ),
              v.merchHistory.length
                ? ui.panel(
                    tr({ en: "Past Drops P&L", ru: "История дропов", de: "Bisherige Drops" }),
                    ...v.merchHistory.slice(0, 4).map((m) => ui.line(`${m.itemLabel}: ${m.sold}/${m.batch} (${m.net >= 0 ? "+" : ""}${fmtMoney(m.net)})`, m.net >= 0 ? "g-up" : "g-down"))
                  )
                : null,
            ];
          },
          run: () => {},
        });
        return {
          left: { title: tr({ en: "Merchandise Catalog", ru: "Каталог дропов", de: "Merch-Katalog" }), nodes: [ld.list] },
          right: { title: tr({ en: "Production & Demand", ru: "Производство и Спрос", de: "Produktion & Nachfrage" }), nodes: [ld.detail] },
        };
      }

      // ================================================================ PART 1 (DEFAULT): AGENTS & PACKAGE DEAL (AGENCY-STYLE LISTDETAIL!)
      const ldAgents = ui.listDetail({
        id: "ig-mad/ag",
        card: true,
        items: v.agents,
        key: (ag) => ag.id,
        row: (ag) => ({
          cls: "mad-card" + (!ag.eligible && !ag.current ? " mad-off" : ""),
          art: mono(ag.monogram, ag.accent),
          title: ag.name,
          lines: [
            `${ag.agency} · ${Math.round(ag.fee * 100)}% ${tr({ en: "cut", ru: "комиссия", de: "Anteil" })}`,
            ag.eligible || ag.current
              ? `${Math.round((ag.salaryMult - 1) * 100) ? `+${Math.round((ag.salaryMult - 1) * 100)}% ${tr({ en: "deals", ru: "к сделкам", de: "Deals" })}` : tr({ en: "Safe starter", ru: "Надёжный старт", de: "Sicherer Start" })}`
              : `${tr({ en: "From", ru: "От", de: "Ab" })} ${ag.minOvr} OVR / ${fmtK(ag.minFollowers)} ${tr({ en: "fans", ru: "фан.", de: "Fans" })}`,
          ],
          side: ag.current
            ? chip({ en: "YOURS", ru: "ТВОЙ", de: "DEINER" }, "gold")
            : ag.eligible
              ? chip(ag.costNow > 0 ? fmtMoney(ag.costNow) : { en: "FREE", ru: "БЕСПЛ.", de: "GRATIS" }, "safe")
              : chip({ en: "LOCKED", ru: "ЗАКРЫТО", de: "GESPERRT" }, "locked"),
        }),
        detail: (ag) => [
          ui.panel(
            null,
            h("div", { class: "mad-hero" }, mono(ag.monogram, ag.accent, true), h("div", null, h("b", null, ag.name), h("small", null, `${ag.agency} · ${tr(ag.label)}`)), ag.current ? chip({ en: "ACTIVE", ru: "АКТИВЕН", de: "AKTIV" }, "gold") : null),
            ui.line(tr(ag.desc)),
            ui.kv([
              [tr({ en: "Commission Cut", ru: "Комиссия", de: "Provision" }), `${Math.round(ag.fee * 100)}%`],
              [tr({ en: "Salary & Sponsor Boost", ru: "Бонус к ЗП и спонсорам", de: "Deal-Bonus" }), `+${Math.round((ag.salaryMult - 1) * 100)}%`, ag.salaryMult > 1.05 ? "good" : ""],
              [tr({ en: "Press Leak Risk", ru: "Риск сливов прессе", de: "Leak-Risiko" }), `${Math.round(ag.leakRisk * 100)}%`, ag.leakRisk >= 0.2 ? "bad" : "good"],
              [tr({ en: "Signing Cost", ru: "Стоимость подписания", de: "Kosten" }), ag.costNow > 0 ? fmtMoney(ag.costNow) : tr({ en: "Free", ru: "Бесплатно", de: "Gratis" })],
            ]),
            ui.meter(tr({ en: "Press / Leak Aggression", ru: "Агрессия в прессе", de: "Presse-Aggression" }), ag.leakRisk * 2.5, `${Math.round(ag.leakRisk * 100)}%`, ag.leakRisk >= 0.2),
            !ag.eligible && !ag.current
              ? [
                  ui.inset(tr({ en: `${ag.name} only takes proven pros or high-OVR unsigned prodigies — keep grinding!`, ru: `${ag.name} берёт только сильных игроков (включая сильных FA!) или медийных — пока рано!`, de: `${ag.name} nimmt nur starke Spieler oder bekannte Namen.` })),
                  ui.meter(tr({ en: "OVR Threshold", ru: "Порог OVR", de: "OVR-Schwelle" }), ag.ovrPct, `${prof.ovr} / ${ag.minOvr} OVR`),
                  ui.meter(tr({ en: "Or Fanbase", ru: "Или фанаты", de: "Oder Follower" }), ag.folPct, `${prof.followers.toLocaleString("en-US")} / ${ag.minFollowers.toLocaleString("en-US")}`),
                ]
              : null,
            ag.current
              ? ui.buttons(ui.button(`ig-mad/fire/${ag.id}`, tr({ en: `Part Ways with ${ag.name}`, ru: `Расторгнуть с ${ag.name}`, de: `Von ${ag.name} trennen` }), () => igAct(page, "fireAgent", {}, { en: "You are now self-represented.", ru: "Ты расстался с агентом.", de: "Jetzt ohne Agent." }), "close"))
              : ag.eligible
                ? ui.buttons(ui.button(`ig-mad/hire/${ag.id}`, ag.costNow > 0 ? tr({ en: `Hire ${ag.name} (${fmtMoney(ag.costNow)})`, ru: `Нанять ${ag.name} (${fmtMoney(ag.costNow)})`, de: `${ag.name} verpflichten` }) : tr({ en: `Sign with ${ag.name}`, ru: `Подписать ${ag.name}`, de: `${ag.name} verpflichten` }), () => igAct(page, "switchAgent", { agentId: ag.id }, { en: `Represented by ${ag.name}!`, ru: `Твой новый агент — ${ag.name}!`, de: `${ag.name} verpflichtet!` }), "check"))
                : null
          ),
          ui.panel(
            tr({ en: "Package Deal Pact", ru: "Пакетная сделка с другом", de: "Duo-Wechselpakt" }),
            ui.kv([[tr({ en: "Active Partner", ru: "Партнёр по пакту", de: "Partner" }), v.packageDeal?.active ? v.packageDeal.partnerName : tr({ en: "None", ru: "Нет", de: "Keiner" })]]),
            !v.packageDeal?.active && v.friends.length
              ? v.friends.slice(0, 2).map((fr) =>
                  ui.row({
                    key: `ig-mad/pact/${fr.id}`,
                    title: tr({ en: `Sign Package Deal with ${fr.name}`, ru: `Подписать Пакт с ${fr.name}`, de: `Pakt mit ${fr.name}` }),
                    sub: tr({ en: "Move together to the same org (needs 60%+ chem)", ru: "Переходите в новые орги парой (нужно 60%+ химии)", de: "Gemeinsam wechseln (60%+ Chemie)" }),
                    side: "PACT",
                    run: () => igAct(page, "packageDeal", { partnerId: fr.id }, { en: `Package Deal signed with ${fr.name}!`, ru: `Пакт заключён с ${fr.name}!`, de: "Pakt geschlossen!" }),
                  })
                )
              : !v.packageDeal?.active
                ? ui.line(tr({ en: "Join a club or Road to Pro stack to lock a 2-player Package Deal.", ru: "Вступи в клуб или стак Road to Pro, чтобы заключить Пакетную сделку.", de: "Tritt einem Club oder Stack bei." }), "dim")
                : ui.row({
                    key: "ig-mad/betray",
                    title: tr({ en: `Break Pact Solo (Betray ${v.packageDeal.partnerName}!)`, ru: `Кинуть ${v.packageDeal.partnerName} и уйти в соло!`, de: "Pakt allein brechen!" }),
                    sub: tr({ en: "Instant Nemesis rivalry synced across Boostcord & Discord!", ru: "Мгновенный Немезис и жёсткие реакции во всех чатах!", de: "Sofortige Rivalität in allen Chats!" }),
                    side: "BETRAY",
                    run: () => igAct(page, "packageDeal", { breakSolo: true }, { en: "Pact betrayed — instant Nemesis born!", ru: "Пакт нарушен — родился Немезис!", de: "Pakt gebrochen!" }),
                  })
          ),
        ],
        run: () => {},
      });

      return {
        left: { title: `${tr({ en: "Player Agents", ru: "Агентства и Агенты", de: "Spieler-Agenten" })} · ${v.agentHired ? v.agent.name : tr({ en: "Self-Represented", ru: "Без агента", de: "Ohne Agent" })}`, nodes: [ldAgents.list] },
        right: { title: tr({ en: "Agent Dossier & Pact", ru: "Досье агента и Пакт", de: "Agenten-Profil" }), nodes: [ldAgents.detail] },
      };
    },
  }));
};
