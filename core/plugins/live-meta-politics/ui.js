// @ts-check
"use strict";

/**
 * live-meta-politics (window + in-game Broadcast OS UI):
 * Series Momentum & Tactical Timeout, All-Star 50/50 Voting, Interactive Pick'Em & Fantasy RLCS,
 * Live Rocket League HUD Micro-Bounties, Media Org Co-Owner, and RLCS Players Association.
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

  const hasCareer = () => {
    const s = ctx.game.snapshot();
    if (s && s.career && s.career.kickoff) return false;
    return !!(s && s.career && Array.isArray(s.career.teams)) || !!ctx.snapshot();
  };
  const swap = (el, node) => (ctx.dom.keepFocus ? ctx.dom.keepFocus(el, () => el.replaceChildren(node)) : el.replaceChildren(node));

  // Shared Obs-Gold Broadcast CSS (injected into both In-Game Broadcast OS and Desktop Electron!)
  const OBS_GOLD_CSS = `
    .lmp-bipolar { position: relative; height: 14px; border-radius: 999px; background: linear-gradient(90deg, rgba(240,106,106,.38), rgba(148,163,184,.18) 47% 53%, rgba(79,212,139,.42)); border: 1.5px solid rgba(255,255,255,.16); margin: 10px 0 6px; }
    .lmp-bipolar::after { content: ""; position: absolute; left: calc(var(--p, 50) * 1%); top: -5px; width: 8px; height: 22px; margin-left: -4px; border-radius: 4px; background: #fff; box-shadow: 0 0 12px rgba(255,255,255,.8); }
    .g-card:has(.lmp-art) { grid-template-columns: 178px 1fr auto !important; } .g-card:has(.lmp-art) .g-art { place-items: stretch; align-self: stretch; }
    .g-card:has(.lmp-art) .g-side { width: 132px; font-size: 26px; font-weight: 650; color: #fff; } .g-card:has(.lmp-art) .g-txt { padding: 14px 8px 14px 20px !important; } .g-card:has(.lmp-art) .g-txt b { font-size: 26px; white-space: normal; }
    .lmp-art { position: relative; display: block; width: 100%; height: 100%; min-height: 128px; overflow: hidden; border-right: 1.5px solid var(--tone); border-radius: 10px 0 0 10px; }
    .lmp-art svg { position: absolute; inset: 0; width: 100% !important; height: 100% !important; filter: none; } .lmp-art.shut svg { filter: grayscale(.85) brightness(.6); }
    .lmp-art b { position: absolute; right: 9px; bottom: 5px; font-size: 32px; line-height: 1; font-weight: 800; font-style: italic; color: #fff; text-shadow: 0 2px 0 rgba(0,0,0,.55), 0 0 12px rgba(0,0,0,.8); }
    .lmp-art i { position: absolute; left: 8px; top: 8px; padding: 2px 8px; border-radius: 6px; background: rgba(6,9,16,.78); border: 1px solid var(--tone); font-style: normal; font-size: 14px; font-weight: 750; color: #fff; }
    .lmp-pe-cta { width: 100%; padding: 16px 20px !important; border-radius: 12px; border: 1.5px solid #f6d98e !important; background: linear-gradient(135deg, rgba(229,180,83,.30), rgba(168,120,28,.16)) !important; display: flex !important; justify-content: space-between; align-items: center; box-shadow: 0 0 28px rgba(229,180,83,.28); margin-top: 10px; cursor: pointer; }
    .lmp-pe-cta b { font-size: 19px; color: #fff7df; display: block; }
    .lmp-pe-cta small { font-size: 13.5px; color: #f6d98e; display: block; margin-top: 2px; }
    .lmp-pe-cta em { font-style: normal; padding: 6px 13px; border-radius: 8px; background: linear-gradient(135deg, #fbe6ab, #dda935); color: #161003; font-weight: 800; font-size: 13px; letter-spacing: .05em; }

    /* OBS-GOLD BROADCAST PICK'EM */
    .og-frame { border-radius: 16px; border: 1.5px solid rgba(229,184,75,.32); background: radial-gradient(820px 380px at 85% 10%, rgba(229,184,75,.11), transparent 62%), linear-gradient(165deg, rgba(16,18,24,.96), rgba(9,10,15,.98)); box-shadow: 0 24px 64px rgba(0,0,0,.62), inset 0 1px 0 rgba(255,241,196,.16); overflow: hidden; }
    .og-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px; padding: 16px 20px; border-bottom: 1px solid rgba(229,184,75,.18); background: linear-gradient(90deg, rgba(229,184,75,.10), rgba(229,184,75,.02) 48%, rgba(229,184,75,.07)); }
    .og-title-wrap { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .og-title { font-size: 18px; font-weight: 800; letter-spacing: .02em; color: #fffdf7; line-height: 1.15; }
    .og-sub { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 4px; font-size: 12px; color: rgba(255,255,255,.64); }
    .og-live { display: inline-flex; align-items: center; gap: 6px; padding: 2px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; color: #ffeaa8; background: rgba(229,184,75,.15); border: 1px solid rgba(229,184,75,.4); }
    .og-dot { width: 6px; height: 6px; border-radius: 50%; background: #facc15; box-shadow: 0 0 8px #facc15; }
    .og-vault { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 10px; border-radius: 12px; background: rgba(0,0,0,.38); border: 1px solid rgba(255,255,255,.08); }
    .og-coin-chip { display: flex; align-items: center; gap: 7px; padding: 5px 9px; border-radius: 9px; border: 1px solid rgba(255,255,255,.06); background: rgba(255,255,255,.02); }
    .og-coin-chip.hi { border-color: rgba(229,184,75,.48); background: rgba(229,184,75,.12); }
    .og-coin-chip b { display: block; font-size: 11px; color: #fff7df; line-height: 1.1; }
    .og-coin-chip span { display: block; font-size: 10px; color: rgba(255,255,255,.58); }
    .og-tools { display: flex; align-items: center; gap: 8px; }
    .og-tool-btn { padding: 7px 12px !important; border-radius: 8px !important; border: 1px solid rgba(255,255,255,.16) !important; background: rgba(255,255,255,.05) !important; color: #eef2f6 !important; font-size: 12px !important; font-weight: 600 !important; cursor: pointer; }
    .og-tool-btn:hover { border-color: rgba(229,184,75,.55) !important; background: rgba(229,184,75,.14) !important; color: #fff7df !important; }

    .og-board { display: grid; grid-template-columns: 1.18fr 1.05fr 1.05fr 0.96fr; gap: 22px; padding: 18px 20px 22px; align-items: stretch; overflow-x: auto; }
    .og-col { display: flex; flex-direction: column; min-width: 210px; }
    .og-col-h { display: flex; align-items: center; justify-content: space-between; padding-bottom: 8px; margin-bottom: 12px; border-bottom: 1px solid rgba(229,184,75,.18); }
    .og-col-h b { font-size: 11.5px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; color: #f6dc93; }
    .og-col-h span { font-size: 10.5px; color: rgba(255,255,255,.46); }
    .og-col-body { flex: 1; display: flex; flex-direction: column; justify-content: space-around; gap: 12px; }

    .og-match { position: relative; background: rgba(18,21,29,.92); border: 1.5px solid rgba(255,255,255,.10); border-radius: 13px; padding: 7px; box-shadow: 0 10px 24px rgba(0,0,0,.38); transition: border-color .16s ease; }
    .og-match:hover { border-color: rgba(229,184,75,.38); }
    .og-match.lit { border-color: rgba(229,184,75,.46); }
    .og-match.has-next::after { content: ""; position: absolute; right: -22px; top: 50%; width: 22px; height: 2px; background: rgba(255,255,255,.12); pointer-events: none; }
    .og-match.has-next.lit::after { background: linear-gradient(90deg, #e5b84b, #ffe9a3); box-shadow: 0 0 8px rgba(229,184,75,.55); }
    .og-match-meta { display: flex; align-items: center; justify-content: space-between; padding: 1px 5px 6px; font-size: 10.5px; font-weight: 600; color: rgba(255,255,255,.48); }
    .og-match-meta em { font-style: normal; color: #f6dc93; }

    .og-slot { width: 100%; display: flex !important; align-items: center; gap: 9px; padding: 8px 9px !important; border-radius: 9px !important; background: rgba(255,255,255,.03) !important; border: 1.5px solid rgba(255,255,255,.06) !important; color: #eef2f6 !important; text-align: left; cursor: pointer; transition: border-color .15s, background .15s, transform .15s; }
    .og-slot + .og-slot { margin-top: 5px; }
    .og-slot:hover:not(:disabled) { border-color: rgba(229,184,75,.52) !important; background: rgba(229,184,75,.11) !important; transform: translateX(2px); }
    .og-slot.picked { border-color: #e5b84b !important; background: linear-gradient(90deg, rgba(229,184,75,.25), rgba(229,184,75,.07)) !important; box-shadow: inset 3px 0 0 #e5b84b, 0 0 18px rgba(229,184,75,.16); color: #fff !important; }
    .og-slot.elim { opacity: .48; }
    .og-slot.tbd { opacity: .44; cursor: default; }

    .og-crest { width: 32px; height: 32px; border-radius: 8px; flex: none; display: grid; place-items: center; background: radial-gradient(circle at 50% 45%, rgba(255,255,255,.18), rgba(255,255,255,.05)); border: 1px solid rgba(255,255,255,.15); overflow: hidden; }
    .og-crest img { width: 24px; height: 24px; object-fit: contain; filter: drop-shadow(0 2px 4px rgba(0,0,0,.55)); }
    .og-crest b { font-size: 11px; font-weight: 800; color: #fff; letter-spacing: .02em; }
    .og-crest.xl { width: 64px; height: 64px; border-radius: 15px; border-color: rgba(229,184,75,.55); box-shadow: 0 0 24px rgba(229,184,75,.26); }
    .og-crest.xl img { width: 48px; height: 48px; }
    .og-crest.xl b { font-size: 18px; }

    .og-tinfo { flex: 1; min-width: 0; }
    .og-trow { display: flex; align-items: center; gap: 5px; }
    .og-seed { font-size: 10.5px; font-weight: 800; color: #e5b84b; flex: none; }
    .og-tname { font-size: 13.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .og-tmeta { font-size: 10.5px; color: rgba(255,255,255,.52); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .og-check { font-size: 12px; font-weight: 800; color: #ffe8a3; flex: none; }
    .og-prob { margin-top: 6px; height: 3px; border-radius: 99px; background: rgba(255,255,255,.08); overflow: hidden; display: flex; }

    .og-pedestal { border-radius: 15px; padding: 18px 15px; text-align: center; background: radial-gradient(circle at 50% 15%, rgba(229,184,75,.24), transparent 64%), linear-gradient(180deg, rgba(28,24,15,.94), rgba(12,13,18,.98)); border: 1.5px solid rgba(229,184,75,.48); box-shadow: 0 18px 44px rgba(0,0,0,.56), inset 0 1px 0 rgba(255,243,200,.26); display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .og-ped-kicker { font-size: 10.5px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: #f6dc93; }
    .og-ped-name { font-size: 17px; font-weight: 800; color: #fffdf7; line-height: 1.15; }
    .og-ped-sub { font-size: 11.5px; color: rgba(255,242,204,.72); line-height: 1.35; }
    .og-ped-grid { width: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: 7px; padding-top: 10px; border-top: 1px solid rgba(229,184,75,.20); text-align: left; }
    .og-ped-box { padding: 7px 8px; border-radius: 8px; background: rgba(0,0,0,.38); border: 1px solid rgba(255,255,255,.07); }
    .og-ped-box span { display: block; font-size: 10px; color: rgba(255,255,255,.5); }
    .og-ped-box b { display: block; margin-top: 2px; font-size: 12px; color: #ffe8a3; }
    .og-lock-btn { width: 100%; margin-top: 4px; padding: 12px 14px !important; border-radius: 10px !important; border: 1.5px solid rgba(255,241,196,.62) !important; background: linear-gradient(135deg, #fce8b0 0%, #dfac38 56%, #b57f16 100%) !important; color: #150e02 !important; font-size: 13px !important; font-weight: 800 !important; letter-spacing: .03em; cursor: pointer; box-shadow: 0 8px 24px rgba(229,184,75,.32); }
    .og-lock-btn:disabled { opacity: .4; cursor: not-allowed; box-shadow: none; }
  `;
  ctx.ingame.addStyle(OBS_GOLD_CSS);
  if (typeof document !== "undefined" && !document.getElementById("lmp-obs-gold-css")) {
    const stEl = document.createElement("style");
    stEl.id = "lmp-obs-gold-css";
    stEl.textContent = OBS_GOLD_CSS;
    document.head.appendChild(stEl);
  }

  // Interactive Obs-Gold Playoff Bracket draft state: 4 QF winners -> 2 SF winners -> 1 Champion!
  const bracketDraft = { eventId: null, qf: [null, null, null, null], sf: [null, null], champ: null };
  function syncBracketDraft(/** @type {any} */ win) {
    const eid = win?.eventId ?? win?.eventName ?? "default";
    if (bracketDraft.eventId !== eid) {
      bracketDraft.eventId = eid;
      bracketDraft.qf = [null, null, null, null];
      bracketDraft.sf = [null, null];
      bracketDraft.champ = null;
    }
    return bracketDraft;
  }
  function pickQf(idx, name) {
    bracketDraft.qf[idx] = name;
    const sfIdx = Math.floor(idx / 2);
    const pair = [bracketDraft.qf[sfIdx * 2], bracketDraft.qf[sfIdx * 2 + 1]];
    if (bracketDraft.sf[sfIdx] && !pair.includes(bracketDraft.sf[sfIdx])) bracketDraft.sf[sfIdx] = null;
    if (bracketDraft.champ && !bracketDraft.sf.includes(bracketDraft.champ)) bracketDraft.champ = null;
  }
  function pickSf(idx, name) {
    bracketDraft.sf[idx] = name;
    if (bracketDraft.champ && !bracketDraft.sf.includes(bracketDraft.champ)) bracketDraft.champ = null;
  }
  function countDraftPicks() {
    let n = 0;
    for (const x of bracketDraft.qf) if (x) n++;
    for (const x of bracketDraft.sf) if (x) n++;
    if (bracketDraft.champ) n++;
    return n;
  }
  function winProbPair(/** @type {any} */ a, /** @type {any} */ b) {
    if (!a || !b) return [50, 50];
    const pAVal = Number(a.power);
    const pBVal = Number(b.power);
    if (!Number.isFinite(pAVal) || !Number.isFinite(pBVal)) return [50, 50];
    const pA = Math.round(Math.max(14, Math.min(86, 100 / (1 + Math.exp(-(pAVal - pBVal) * 0.24)))));
    return [pA, 100 - pA];
  }
  function autoFillDraft(/** @type {any} */ win) {
    const matchups = win?.matchups || [];
    const byName = Object.fromEntries((win?.teams || []).map((t) => [t.name, t]));
    bracketDraft.qf = [0, 1, 2, 3].map((i) => {
      const m = matchups[i];
      if (!m || !m[0] || !m[1]) return null;
      return (Number(m[0].power) || 0) >= (Number(m[1].power) || 0) ? m[0].name : m[1].name;
    });
    bracketDraft.sf = [0, 1].map((i) => {
      const a = byName[bracketDraft.qf[i * 2]];
      const b = byName[bracketDraft.qf[i * 2 + 1]];
      if (!a || !b) return bracketDraft.qf[i * 2] || bracketDraft.qf[i * 2 + 1] || null;
      return (Number(a.power) || 0) >= (Number(b.power) || 0) ? a.name : b.name;
    });
    const fa = byName[bracketDraft.sf[0]];
    const fb = byName[bracketDraft.sf[1]];
    bracketDraft.champ = fa && fb ? ((Number(fa.power) || 0) >= (Number(fb.power) || 0) ? fa.name : fb.name) : bracketDraft.sf[0] || null;
  }
  function resolveClubLogo(/** @type {any} */ team, /** @type {any} */ uiObj) {
    if (!team || !team.logo) return "";
    try {
      if (uiObj && typeof uiObj.logo === "function") {
        const src = uiObj.logo(team);
        if (src) return src;
      }
    } catch {}
    try {
      if (typeof RLC !== "undefined" && typeof /** @type {any} */ (RLC).logoSrc === "function") {
        return /** @type {any} */ (RLC).logoSrc(team.logo) || "";
      }
    } catch {}
    try {
      if (typeof window !== "undefined" && typeof /** @type {any} */ (window).logoSrc === "function") {
        return /** @type {any} */ (window).logoSrc(team.logo) || "";
      }
    } catch {}
    return "";
  }
  function crestBadge(/** @type {any} */ team, /** @type {any} */ uiObj, /** @type {string} */ sizeCls) {
    const src = resolveClubLogo(team, uiObj);
    const bg = team?.color ? { boxShadow: `0 0 12px ${team.color}38` } : null;
    return h(
      "span",
      { class: ["og-crest", sizeCls], style: bg },
      src
        ? h("img", { src, alt: team?.name || "" })
        : h("b", null, team ? (team.abbrev || String(team.name || "?").slice(0, 3).toUpperCase()) : "?")
    );
  }
  function coinBadgeSvg(/** @type {string} */ tier, /** @type {number} */ size) {
    if (typeof document === "undefined") return h("span", null, tier[0]);
    const ns = "http://www.w3.org/2000/svg";
    const pal = {
      Bronze: { c1: "#e6a77a", c2: "#8c4d27", ring: "#f4c5a1" },
      Silver: { c1: "#f1f5f9", c2: "#64748b", ring: "#ffffff" },
      Gold: { c1: "#fde68a", c2: "#b47b12", ring: "#fff9db" },
      Diamond: { c1: "#bae6fd", c2: "#38bdf8", ring: "#f0f9ff" },
    }[tier] || { c1: "#e6a77a", c2: "#8c4d27", ring: "#f4c5a1" };
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("viewBox", "0 0 40 40");
    svg.setAttribute("aria-hidden", "true");
    if (tier === "Diamond") {
      const p1 = document.createElementNS(ns, "polygon");
      p1.setAttribute("points", "20,2 36,14 30,36 10,36 4,14");
      p1.setAttribute("fill", pal.c1);
      p1.setAttribute("stroke", pal.ring);
      p1.setAttribute("stroke-width", "2");
      svg.appendChild(p1);
      const p2 = document.createElementNS(ns, "polygon");
      p2.setAttribute("points", "20,8 30,16 26,31 14,31 10,16");
      p2.setAttribute("fill", pal.c2);
      svg.appendChild(p2);
    } else {
      const c1 = document.createElementNS(ns, "circle");
      c1.setAttribute("cx", "20");
      c1.setAttribute("cy", "20");
      c1.setAttribute("r", "17");
      c1.setAttribute("fill", pal.c1);
      c1.setAttribute("stroke", pal.ring);
      c1.setAttribute("stroke-width", "2");
      svg.appendChild(c1);
      const c2 = document.createElementNS(ns, "circle");
      c2.setAttribute("cx", "20");
      c2.setAttribute("cy", "20");
      c2.setAttribute("r", "12");
      c2.setAttribute("fill", pal.c2);
      svg.appendChild(c2);
    }
    const star = document.createElementNS(ns, "path");
    star.setAttribute("d", "M20 12.2L22.3 17.1L27.6 17.7L23.7 21.4L24.7 26.6L20 24L15.3 26.6L16.3 21.4L12.4 17.7L17.7 17.1L20 12.2Z");
    star.setAttribute("fill", pal.ring);
    svg.appendChild(star);
    return svg;
  }

  /**
   * Builds the full Obs-Gold Broadcast Pick'Em bracket component (shared identically by In-Game Broadcast OS & Desktop!).
   */
  function buildObsGoldPickem(/** @type {{ win: any, rewardPreview: any, uiObj?: any, onRedraw: Function, onLock: Function }} */ cfg) {
    const { win, rewardPreview, uiObj, onRedraw, onLock } = cfg;
    const bd = syncBracketDraft(win);
    const matchups = win.matchups || [];
    const byName = Object.fromEntries((win.teams || []).map((t) => [t.name, t]));
    const filled = countDraftPicks();
    const ready = filled === 7 && !!bd.champ;
    const rp = rewardPreview || {
      Bronze: { prizeCash: 0, fanGain: 15 },
      Silver: { prizeCash: 60, fanGain: 45 },
      Gold: { prizeCash: 150, fanGain: 95 },
      Diamond: { prizeCash: 300, fanGain: 180 },
    };

    const matchBox = (label, pairTeams, pickedName, hasNext, keyPrefix, onPick) => {
      const [tA, tB] = pairTeams;
      const [pA, pB] = winProbPair(tA, tB);
      const slot = (tm, sideKey) => {
        const isWin = !!(tm && pickedName && pickedName === tm.name);
        const isElim = !!(tm && pickedName && pickedName !== tm.name);
        const subLine = tm
          ? [
              tm.avgOvr ? `${tm.avgOvr} OVR` : null,
              tm.avgMmr ? `${tm.avgMmr} MMR` : null,
              tm.rosterNames && tm.rosterNames.length ? tm.rosterNames.join(", ") : tm.region || null,
            ].filter(Boolean).join(" · ")
          : tr({ en: "Advance previous round", ru: "Победитель прошлого раунда", de: "Vorherige Runde" });
        return h(
          "button",
          {
            type: "button",
            class: ["og-slot", isWin && "picked", isElim && "elim", !tm && "tbd"],
            "data-focus-key": `${keyPrefix}/${sideKey}`,
            disabled: !tm ? true : null,
            onclick: tm ? () => { onPick(tm.name); onRedraw(); } : null,
          },
          crestBadge(tm, uiObj, ""),
          h(
            "div",
            { class: "og-tinfo" },
            h(
              "div",
              { class: "og-trow" },
              tm && tm.seed ? h("span", { class: "og-seed" }, `#${tm.seed}`) : null,
              h("span", { class: "og-tname" }, tm ? tm.name : "TBD")
            ),
            h("div", { class: "og-tmeta" }, subLine)
          ),
          isWin ? h("span", { class: "og-check" }, "✓") : null
        );
      };

      return h(
        "div",
        { class: ["og-match", hasNext && "has-next", !!pickedName && "lit"] },
        h(
          "div",
          { class: "og-match-meta" },
          h("span", null, label),
          h("em", null, tA && tB ? `${pA}% / ${pB}% · Bo7` : "Bo7")
        ),
        slot(tA, "a"),
        slot(tB, "b"),
        tA && tB
          ? h(
              "div",
              { class: "og-prob" },
              h("div", { style: { width: `${pA}%`, background: tA.color || "#e5b84b" } }),
              h("div", { style: { width: `${pB}%`, background: tB.color || "#38bdf8", opacity: 0.72 } })
            )
          : null
      );
    };

    const sf0Pair = [byName[bd.qf[0]] || null, byName[bd.qf[1]] || null];
    const sf1Pair = [byName[bd.qf[2]] || null, byName[bd.qf[3]] || null];
    const gfPair = [byName[bd.sf[0]] || null, byName[bd.sf[1]] || null];
    const champObj = bd.champ ? byName[bd.champ] || { name: bd.champ, abbrev: bd.champ.slice(0, 3).toUpperCase() } : null;

    const coinTiers = [
      { id: "Bronze", req: tr({ en: "Locked", ru: "Участие", de: "Teilnahme" }), cash: rp.Bronze.prizeCash, fans: rp.Bronze.fanGain },
      { id: "Silver", req: "35+ pts", cash: rp.Silver.prizeCash, fans: rp.Silver.fanGain },
      { id: "Gold", req: "60+ pts", cash: rp.Gold.prizeCash, fans: rp.Gold.fanGain },
      { id: "Diamond", req: "85+ pts", cash: rp.Diamond.prizeCash, fans: rp.Diamond.fanGain },
    ];

    return h(
      "div",
      { class: "og-frame" },
      // Obs-Gold Command Header
      h(
        "div",
        { class: "og-head" },
        h(
          "div",
          { class: "og-title-wrap" },
          h(
            "div",
            null,
            h("div", { class: "og-title" }, `${win.eventName} · PLAYOFF PICK'EM`),
            h(
              "div",
              { class: "og-sub" },
              h("span", { class: "og-live" }, h("span", { class: "og-dot" }), tr({ en: "WINDOW OPEN", ru: "ОКНО ОТКРЫТО", de: "OFFEN" })),
              h("span", null, tr({ en: `Odds weighted by live OVR, Ranked MMR & light title pedigree · ${filled}/7 picks`, ru: `Шансы считаются по OVR, Ranked MMR и лёгкому весу титулов · ${filled}/7`, de: `Chancen nach OVR, Ranked MMR & Titeln · ${filled}/7` }))
            )
          )
        ),
        h(
          "div",
          { class: "og-vault" },
          ...coinTiers.map((ct) =>
            h(
              "div",
              { class: ["og-coin-chip", ct.id === "Diamond" && filled === 7 && "hi"] },
              coinBadgeSvg(ct.id, 24),
              h("div", null, h("b", null, `${ct.id}${ct.cash > 0 ? ` · $${ct.cash}` : ""}`), h("span", null, `${ct.req} · +${ct.fans.toLocaleString("en-US")} fans`))
            )
          )
        ),
        h(
          "div",
          { class: "og-tools" },
          h("button", { type: "button", class: "og-tool-btn", "data-focus-key": "pe/autofill", onclick: () => { autoFillDraft(win); onRedraw(); } }, tr({ en: "Auto-Fill Favorites", ru: "Авто-фавориты", de: "Favoriten" })),
          h("button", { type: "button", class: "og-tool-btn", "data-focus-key": "pe/reset", onclick: () => { bd.qf = [null, null, null, null]; bd.sf = [null, null]; bd.champ = null; onRedraw(); } }, tr({ en: "Reset", ru: "Сброс", de: "Reset" }))
        )
      ),
      // 4-Column Left-to-Right Broadcast Tree
      h(
        "div",
        { class: "og-board" },
        // Column 1: Quarterfinals
        h(
          "div",
          { class: "og-col" },
          h("div", { class: "og-col-h" }, h("b", null, tr({ en: "Quarterfinals", ru: "1/4 Финала", de: "Viertelfinale" })), h("span", null, "+10 pts")),
          h("div", { class: "og-col-body" }, ...matchups.map((m, i) => matchBox(`QF ${i + 1}`, m, bd.qf[i], true, `pe/qf/${i}`, (name) => pickQf(i, name))))
        ),
        // Column 2: Semifinals
        h(
          "div",
          { class: "og-col" },
          h("div", { class: "og-col-h" }, h("b", null, tr({ en: "Semifinals", ru: "Полуфиналы", de: "Halbfinale" })), h("span", null, "+15 pts")),
          h(
            "div",
            { class: "og-col-body" },
            matchBox(tr({ en: "Semifinal A", ru: "Полуфинал A", de: "Halbfinale A" }), sf0Pair, bd.sf[0], true, "pe/sf/0", (name) => pickSf(0, name)),
            matchBox(tr({ en: "Semifinal B", ru: "Полуфинал B", de: "Halbfinale B" }), sf1Pair, bd.sf[1], true, "pe/sf/1", (name) => pickSf(1, name))
          )
        ),
        // Column 3: Grand Final
        h(
          "div",
          { class: "og-col" },
          h("div", { class: "og-col-h" }, h("b", null, tr({ en: "Grand Final", ru: "Гранд-Финал", de: "Finale" })), h("span", null, "+30 pts")),
          h("div", { class: "og-col-body" }, matchBox(tr({ en: "Championship Series", ru: "Финал турнира", de: "Finale" }), gfPair, bd.champ, true, "pe/gf", (name) => { bd.champ = name; }))
        ),
        // Column 4: Champion Pedestal
        h(
          "div",
          { class: "og-col" },
          h("div", { class: "og-col-h" }, h("b", null, tr({ en: "Champion", ru: "Чемпион", de: "Champion" })), h("span", null, `${filled}/7`)),
          h(
            "div",
            { class: "og-col-body" },
            h(
              "div",
              { class: "og-pedestal" },
              h("div", { class: "og-ped-kicker" }, tr({ en: "Your Picked Champion", ru: "Твой прогноз на Чемпиона", de: "Dein Champion-Tipp" })),
              crestBadge(champObj, uiObj, "xl"),
              h("div", { class: "og-ped-name" }, champObj ? champObj.name : tr({ en: "Select Champion", ru: "Выбери Чемпиона", de: "Champion wählen" })),
              h("div", { class: "og-ped-sub" }, champObj && champObj.rosterNames?.length ? `${champObj.rosterNames.join(" · ")} (${champObj.avgOvr} OVR)` : tr({ en: "Advance teams left to right through Grand Final", ru: "Продвигай команды слева направо до финала", de: "Teams bis ins Finale wählen" })),
              h(
                "div",
                { class: "og-ped-grid" },
                h("div", { class: "og-ped-box" }, h("span", null, tr({ en: "Perfect Fan Tips", ru: "Донаты фанов (7/7)", de: "Fan-Spenden (7/7)" })), h("b", null, `$${rp.Diamond.prizeCash}`)),
                h("div", { class: "og-ped-box" }, h("span", null, tr({ en: "Perfect Fan Surge", ru: "Прирост фанов (7/7)", de: "Fan-Zuwachs (7/7)" })), h("b", null, `+${rp.Diamond.fanGain.toLocaleString("en-US")}`)),
                h("div", { class: "og-ped-box" }, h("span", null, tr({ en: "Gold Tier (60+)", ru: "Золото (60+)", de: "Gold (60+)" })), h("b", null, `$${rp.Gold.prizeCash} · +${rp.Gold.fanGain.toLocaleString("en-US")}`)),
                h("div", { class: "og-ped-box" }, h("span", null, tr({ en: "Silver Tier (35+)", ru: "Серебро (35+)", de: "Silber (35+)" })), h("b", null, `$${rp.Silver.prizeCash} · +${rp.Silver.fanGain.toLocaleString("en-US")}`))
              ),
              h(
                "button",
                {
                  type: "button",
                  class: "og-lock-btn",
                  "data-focus-key": "pe/lock-go",
                  disabled: !ready ? true : null,
                  onclick: ready ? () => onLock({ eventId: win.eventId, eventName: win.eventName, endDate: win.endDate, qfWinners: [...bd.qf], sfWinners: [...bd.sf], champion: bd.champ }) : null,
                },
                ready
                  ? tr({ en: "LOCK PLAYOFF PICK'EM (7/7)", ru: "ЗАКРЕПИТЬ СЕТКУ PICK'EM (7/7)", de: "PICK'EM SPEICHERN (7/7)" })
                  : tr({ en: `COMPLETE BRACKET (${filled}/7)`, ru: `ЗАПОЛНИ СЕТКУ (${filled}/7)`, de: `TIPPS WÄHLEN (${filled}/7)` })
              )
            )
          )
        )
      )
    );
  }

  async function renderLiveMeta(el) {
    const d = await ctx.invoke("view").catch(() => null);
    if (!d || !d.active) {
      el.replaceChildren(h("div", { class: "mp-card" }, h("p", { class: "mp-sub" }, tr({ en: "Load a career to access Live Meta & Politics.", ru: "Открой карьеру для Живого HUD, Fantasy и Политики.", de: "Karriere laden für Live Meta & Politik." }))));
      return;
    }
    const run = async (act, payload, msg) => {
      const r = await ctx.invoke(act, payload).catch((e) => ({ ok: false, message: e.message }));
      if (r && r.ok) {
        await syncGame();
        const out = typeof msg === "function" ? msg(r) : msg;
        if (ctx.ui.toast && out) ctx.ui.toast(tr(out), "success");
        renderLiveMeta(el);
      } else if (ctx.ui.toast) ctx.ui.toast(r?.message || tr({ en: "Unavailable", ru: "Недоступно", de: "Nicht verfügbar" }), "error");
    };

    // Series Momentum & Twitch Live Stream Bounties
    const momPct = Math.round(((d.series.momentum + 100) / 200) * 100);
    const tw = d.twitch || { live: false, tier: 0, reach: 0, ovr: 50, viewers: 0 };
    const ab = d.activeBounty;
    const liveCard = h(
      "div",
      { class: "mp-card d-telemetry " + (d.series.reverseSweep ? "mp-pulse-live" : ""), style: "--mp-i:0" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Series Momentum & Twitch Stream Bounties", ru: "Моментум серии и Twitch-баунти", de: "Serien-Momentum & Twitch-Bounties" })), pill(tw.live ? `LIVE · TIER ${tw.tier + 1}` : "TWITCH OFFLINE", tw.live ? "violet" : "crimson")),
      meter(momPct, d.series.momentum >= 0 ? "emerald" : "crimson"),
      !tw.live
        ? h("p", { class: "mp-sub" }, tr({ en: "Go LIVE on Twitch (Career → Creator) to receive viewer bounties. Rewards & streak difficulty scale with your Twitch reach & OVR.", ru: "Выйди в прямой эфир на Twitch (Карьера → Креатор), чтобы получать баунти от зрителей. Суммы и сложность серий зависят от популярности и OVR.", de: "Gehe auf Twitch LIVE (Karriere → Creator) für Stream-Bounties." }))
        : ab
          ? h("div", { class: "mp-row" },
              h("div", { class: "mp-row-l" }, h("b", null, `${tr(ab.label)} · $${ab.reward.toLocaleString("en-US")}`), h("span", null, ab.doubleStage ? tr({ en: "DOUBLE OR NOTHING: Win next match or lose it all!", ru: "ВА-БАНК: Выиграй следующий матч или потеряй всё!", de: "DOUBLE OR NOTHING: Nächstes Match gewinnen!" }) : `${ab.donor} · ${ab.progress}/${ab.target} (${ab.matchesDone}/${ab.matchesReq})`)),
              h("div", { class: "mp-row-r" },
                ab.status === "claimable"
                  ? [
                      btn({ en: `Cash Out $${ab.reward.toLocaleString("en-US")}`, ru: `Забрать $${ab.reward.toLocaleString("en-US")}`, de: "Auszahlen" }, () => run("claimBounty", {}, (r) => `+$${Number(r.reward || 0).toLocaleString("en-US")} & +${Number(r.fanGain || 0).toLocaleString("en-US")} fans!`), { kind: "gold", key: "lmp/claim" }),
                      !ab.doubled ? btn({ en: "Double or Nothing!", ru: "Ва-банк (×2)!", de: "Double or Nothing!" }, () => run("doubleBounty", {}, { en: "DOUBLE OR NOTHING LIVE — win next match!", ru: "ВА-БАНК! Выиграй следующий матч ради ×2!", de: "Double or Nothing aktiv!" }), { kind: "danger", key: "lmp/dbl" }) : null,
                    ]
                  : btn({ en: "Cancel", ru: "Отмена", de: "Abbrechen" }, () => run("cancelBounty", {}, { en: "Bounty cancelled.", ru: "Баунти отменено.", de: "Abgebrochen." }), { key: "lmp/canc" })
              )
            )
          : null,
      h("div", { class: "mp-actions" },
        btn({ en: "Call Tactical Timeout", ru: "Взять тактический тайм-аут", de: "Taktik-Timeout" }, () => run("timeout", {}, { en: "Timeout called — opponent momentum iced!", ru: "Тайм-аут взят — кураж соперника сбит!", de: "Timeout aktiv!" }), { kind: "gold", key: "lmp/to", disabled: d.series.timeoutUsed }),
        ...d.bounties.filter((b) => b.unlocked).slice(-4).map((b) => btn({ en: `${tr(b.label)} ($${(b.scaledReward || b.reward).toLocaleString("en-US")})`, ru: `${tr(b.label)} ($${(b.scaledReward || b.reward).toLocaleString("en-US")})`, de: `${tr(b.label)} ($${(b.scaledReward || b.reward).toLocaleString("en-US")})` }, () => run("armBounty", { templateId: b.id }, { en: `Accepted ${b.donor}'s Twitch bounty!`, ru: `Баунти от ${b.donor} принято!`, de: "Bounty angenommen!" }), { key: `lmp/b/${b.id}`, disabled: !tw.live || !!ab }))
      )
    );

    // All-Star 50/50 & Obs-Gold Broadcast Playoff Pick'Em (Desktop synced!)
    const peWinD = d.pickemWindow || { open: false, eventName: `Season ${d.season} Major`, reason: "", matchups: [] };
    const rpD = d.pickemRewardPreview || { Diamond: { prizeCash: 300, fanGain: 180 }, Gold: { prizeCash: 150, fanGain: 95 }, Silver: { prizeCash: 60, fanGain: 45 }, Bronze: { prizeCash: 0, fanGain: 15 } };
    const asEligD = d.allStar?.eligible || { ok: false, message: "" };
    const fanCard = h(
      "div",
      { class: "mp-card d-media", style: "--mp-i:1" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "All-Star 50/50 & Playoff Pick'Em", ru: "All-Star 50/50 и Playoff Pick'Em", de: "All-Star & Playoff Pick'Em" })), pill(peWinD.open ? "PICK'EM OPEN" : d.fantasyCard ? `$${d.fantasyCard.price.toLocaleString("en-US")}` : "LOCKED", peWinD.open ? "gold" : "violet")),
      d.allStar.preview?.userRow
        ? h("div", { class: "mp-row" }, h("div", { class: "mp-row-l" }, h("b", null, `All-Star Rank #${d.allStar.preview.userRank}`), h("span", null, asEligD.ok ? `Fans ${d.allStar.preview.userRow.fanScore} / Pros ${d.allStar.preview.userRow.proScore}` : tr({ en: "Locked until Superstar / GOAT contender (83+ OVR in Club or 85+ OVR)", ru: "Закрыто до уровня суперзвезды / претендента на GOAT (83+ OVR в клубе или 85+ OVR)", de: "Ab 83+ OVR im Club oder 85+ OVR" }))), h("div", { class: "mp-row-r" }, pill(asEligD.ok ? (d.allStar.preview.selected ? "TOP 6" : "ELIGIBLE") : "LOCKED", asEligD.ok ? "emerald" : "crimson")))
        : null,
      d.pickem?.active
        ? h("div", { class: "mp-row" }, h("div", { class: "mp-row-l" }, h("b", null, `${d.pickem.active.eventName} · ${tr({ en: "LOCKED", ru: "ЗАКРЕПЛЕНО", de: "GESPEICHERT" })}`), h("span", null, `Champ: ${d.pickem.active.champion} · Diamond: $${rpD.Diamond.prizeCash} fan tips + +${rpD.Diamond.fanGain.toLocaleString("en-US")} fans`)), h("div", { class: "mp-row-r" }, pill(d.canGradePickem ? "CLAIM" : "WAIT", d.canGradePickem ? "emerald" : "gold")))
        : !peWinD.open
          ? h("p", { class: "mp-sub" }, peWinD.reason || tr({ en: "Pick'Em opens automatically once the Top-8 playoff bracket is set.", ru: "Pick'Em откроется автоматически, как только определятся команды плей-офф.", de: "Pick'Em öffnet sobald die Playoffs feststehen." }))
          : null,
      h("div", { class: "mp-actions" },
        btn({ en: "All-Star Campaign", ru: "Кампания All-Star", de: "All-Star Kampagne" }, () => run("allStarCampaign", {}, { en: "All-Star campaign live on Y!", ru: "Кампания запущена!", de: "Kampagne live!" }), { key: "lmp/as-camp", disabled: !asEligD.ok }),
        btn({ en: "Finalize All-Star", ru: "Итоги All-Star", de: "All-Star auswerten" }, () => run("allStarFinalize", {}, { en: "All-Star roster finalized!", ru: "Итоги All-Star подведены!", de: "Ausgewertet!" }), { key: "lmp/as-fin", disabled: !asEligD.ok }),
        d.pickem?.active
          ? btn({ en: d.canGradePickem ? "Claim Pick'Em Coin & Fan Tips" : `Grades after ${d.pickem.active.endDate || "Event"}`, ru: d.canGradePickem ? "Забрать монету и донаты Pick'Em" : `Итог после ${d.pickem.active.endDate || "турнира"}`, de: d.canGradePickem ? "Abholen" : "Warten" }, () => run("gradePickem", {}, (r) => ({ en: `${r?.coin} Pick'Em Coin! +$${Number(r?.prizeCash || 0)} fan tips · +${Number(r?.fanGain || 0).toLocaleString("en-US")} fans`, ru: `Монета Pick'Em (${r?.coin})! +$${Number(r?.prizeCash || 0)} донатами · +${Number(r?.fanGain || 0).toLocaleString("en-US")} фанов`, de: `${r?.coin} Münze!` })), { kind: d.canGradePickem ? "gold" : "", key: "lmp/pe-grade", disabled: !d.canGradePickem })
          : null
      )
    );
    const desktopObsGold = !d.pickem?.active && peWinD.open && (peWinD.matchups || []).length >= 4
      ? buildObsGoldPickem({
          win: peWinD,
          rewardPreview: rpD,
          uiObj: null,
          onRedraw: () => renderLiveMeta(el),
          onLock: (payload) => run("pickem", payload, { en: `Playoff Pick'Em locked for ${peWinD.eventName}!`, ru: `Сетка Pick'Em для ${peWinD.eventName} закреплена!`, de: "Pick'Em gespeichert!" }),
        })
      : null;

    // Media Org Co-Owner
    const orgCard = h(
      "div",
      { class: "mp-card d-prestige", style: "--mp-i:2" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Media Org Co-Owner", ru: "Совладелец медийной орги", de: "Media-Org-Mitinhaber" })), pill(d.mediaOrg ? `[${d.mediaOrg.tag}] ACTIVE` : "150K+ FANS", "gold")),
      d.mediaOrg
        ? h("div", null, h("div", { class: "mp-row" }, h("div", { class: "mp-row-l" }, h("b", null, d.mediaOrg.name), h("span", null, `Sponsor income: $${d.mediaOrg.sponsorWeekly.toLocaleString("en-US")}/wk`)), h("div", { class: "mp-row-r" }, pill("CO-OWNER", "emerald"))))
        : h("div", null, h("p", { class: "mp-sub" }, tr({ en: "Build your own creator-powered org (solo or pooled in Co-op). Followers multiply your weekly sponsor revenue!", ru: "Основывай свою медийную оргу (в соло или с кооп-друзьями). Фолловеры умножают еженедельный доход от спонсоров!", de: "Gründe deine eigene Media-Org mit Follower-Bonus!" })), h("div", { class: "mp-actions" }, btn({ en: "Launch Media Org", ru: "Основать медийную оргу", de: "Media-Org gründen" }, () => run("foundOrg", { name: "Nexus Pulse", tag: "NXP" }, { en: "Media Org founded! Weekly sponsor payouts active.", ru: "Медийная орга основана! Еженедельные спонсорские выплаты активны.", de: "Media-Org gegründet!" }), { kind: "gold", key: "lmp/found-org" })))
    );

    // RLCS Players Association
    const paCard = h(
      "div",
      { class: "mp-card d-economy", style: "--mp-i:3" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "RLCS Players Association", ru: "Совет Игроков RLCS (Реформы)", de: "RLCS-Spielerrat" })), pill(d.paEligible ? "MEMBER" : "85+ OVR / S3", d.paEligible ? "emerald" : "gold")),
      ...d.paBills.map((b) =>
        h("div", { class: "mp-row" }, h("div", { class: "mp-row-l" }, h("b", null, tr(b.label)), h("span", null, tr(b.desc))), h("div", { class: "mp-row-r" }, d.pa.enactedLaws.includes(b.id) ? pill("ENACTED", "emerald") : btn({ en: "Vote YES", ru: "Голосовать ЗА", de: "JA stimmen" }, () => run("paVote", { billId: b.id }, { en: "League reform enacted!", ru: "Реформа лиги принята!", de: "Reform beschlossen!" }), { key: `lmp/pa/${b.id}`, disabled: !d.paEligible })))
      )
    );

    swap(el, h("div", { class: "mp-page" }, desktopObsGold, h("div", { class: "mp-grid-2" }, liveCard, fanCard), h("div", { class: "mp-grid-2" }, orgCard, paCard)));
  }

  ctx.ui.addTab({
    id: "live-meta-politics.hub",
    section: "competitions",
    title: { en: "Pick'Em & bounties", ru: "Pick'Em и баунти", de: "Pick'Em & Bounties" },
    visible: hasCareer,
    badge: () => Number(ctx.snapshot()?.alerts) || 0,
    ingame: { group: "competitions", sub: { en: "Momentum, All-Star, Pick'Em/Fantasy, Live Bounties, Org & PA", ru: "Моментум, All-Star, Pick'Em, живые баунти, орга и Совет Игроков", de: "Momentum, All-Star, Pick'Em, Bounties & Politik" } },
    render: renderLiveMeta,
  });

  // Full Multi-Part In-Game Rocket League Broadcast OS page (L1/R1)
  ctx.ingame.page("live-meta-politics.hub", (ui) => ({
    title: { en: "Pick'Em & bounties", ru: "Pick'Em и баунти", de: "Pick'Em & Bounties" },
    sub: (v) => (v && v.active ? `${tr({ en: "Momentum", ru: "Моментум", de: "Momentum" })} ${v.series.momentum >= 0 ? "+" : ""}${v.series.momentum} · ${v.activeBounty ? tr({ en: "Bounty LIVE", ru: "Баунти АКТИВНО", de: "Bounty LIVE" }) : tr({ en: "No Bounty", ru: "Нет баунти", de: "Kein Bounty" })}` : ""),
    load: () => ctx.invoke("view"),
    parts: (v) => [
      { id: "live", title: { en: "Stream Bounties & Momentum", ru: "Twitch-баунти и Моментум", de: "Bounties & Momentum" }, badge: v?.activeBounty?.status === "claimable" ? "!" : 0 },
      { id: "fan", title: { en: "Pick'Em & All-Star", ru: "Pick'Em и All-Star", de: "Pick'Em & All-Star" }, badge: v?.pickemWindow?.open && (!v?.pickem?.active || v.pickem.active.eventId !== v.pickemWindow.eventId) ? "OPEN" : 0 },
      { id: "politics", title: { en: "Media Org & Players Assoc.", ru: "Медийная Орга и Совет", de: "Media-Org & Spielerrat" } },
    ],
    view: (v, part, page) => {
      if (!v || !v.active) return { left: { nodes: [ui.empty("star", tr({ en: "No active career", ru: "Нет карьеры", de: "Keine Karriere" }), "")] } };
      // Render active sub-page (e.g., Obs-Gold Playoff Pick'Em bracket opened via page.open)
      if (page && page.sub && typeof page.sub.view === "function") return page.sub.view();

      // Full-screen Obs-Gold Broadcast Playoff Pick'Em sub-page (synced real club logos + OVR/MMR odds + realistic fan donations!)
      const openPickemWindow = (win, rewardPreview) => {
        syncBracketDraft(win);
        page.open({
          title: `${tr({ en: "Playoff Pick'Em", ru: "Playoff Pick'Em", de: "Playoff Pick'Em" })} · ${win.eventName}`,
          view: () => {
            const obsGold = buildObsGoldPickem({
              win,
              rewardPreview,
              uiObj: ui,
              onRedraw: () => page.draw(),
              onLock: async (payload) => {
                await igAct(page, "pickem", payload, { en: `Playoff Pick'Em locked for ${win.eventName}!`, ru: `Сетка Pick'Em для ${win.eventName} закреплена!`, de: "Pick'Em gespeichert!" });
                page.sub = null;
                page.draw();
              },
            });
            return {
              title: `${tr({ en: "Obs-Gold Playoff Pick'Em", ru: "Playoff Pick'Em · Broadcast Gold", de: "Obs-Gold Playoff Pick'Em" })} · ${win.eventName}`,
              sub: tr({ en: "Click teams left-to-right to advance through Quarterfinals, Semifinals & Grand Final. Win chances use real OVR, Ranked MMR & light title pedigree!", ru: "Кликай по командам слева направо: 1/4 → Полуфинал → Чемпион. Проценты считаются по OVR, Ranked MMR и лёгкому весу титулов!", de: "Klicke Teams von links nach rechts bis zum Champion." }),
              full: [obsGold],
            };
          },
        });
      };

      if (part === "fan") {
        const as = v.allStar.preview;
        const asElig = v.allStar.eligible || { ok: false, ovrPct: 0, folPct: 0, message: "" };
        const peWin = v.pickemWindow || { open: false, eventName: `Season ${v.season} Major`, reason: "", matchups: [] };
        const rp = v.pickemRewardPreview || { Diamond: { prizeCash: 300, fanGain: 180 }, Gold: { prizeCash: 150, fanGain: 95 }, Silver: { prizeCash: 60, fanGain: 45 }, Bronze: { prizeCash: 0, fanGain: 15 } };
        const endDateSafe = v.pickem?.active?.endDate || peWin.endDate || v.date;
        return {
          left: {
            title: tr({ en: "Obs-Gold Playoff Pick'Em", ru: "Playoff Pick'Em (Broadcast Gold)", de: "Obs-Gold Playoff Pick'Em" }),
            nodes: [
              ui.panel(
                `${tr({ en: "Playoff Bracket Predictions", ru: "Прогнозы на сетку плей-офф", de: "Playoff-Vorhersage" })} · ${v.pickem?.active ? v.pickem.active.eventName : peWin.eventName}`,
                ui.line(tr({ en: "Opens automatically as soon as Top-8 playoff teams are set for Regionals, Majors, Worlds, or EWC — closes the moment the first playoff series begins. Earn Trophy Room Coins, watch-party fan tips (up to $300) & popularity-scaled fans!", ru: "Открывается автоматически, как только определены 8 команд плей-офф Regional / Major / Worlds / EWC, и закрывается перед первым матчем. Награда — монеты в Трофейную комнату, донаты зрителей (до $300) и фанаты по уровню твоей популярности!", de: "Öffnet sobald alle Playoff-Teams feststehen und schliesst vor dem ersten Spiel." }), "dim"),
                ui.kv([
                  [tr({ en: "Window Status", ru: "Статус окна", de: "Status" }), peWin.open ? tr({ en: "OPEN NOW!", ru: "ОТКРЫТО СЕЙЧАС!", de: "JETZT OFFEN!" }) : tr({ en: "Waiting for Playoffs", ru: "Ожидание сетки плей-офф", de: "Warte auf Playoffs" }), peWin.open ? "good" : ""],
                  [tr({ en: "Earned Pick'Em Coins", ru: "Монеты Pick'Em в музее", de: "Pick'Em-Münzen" }), String((v.pickemCoins || []).length)],
                  [tr({ en: "Diamond Payout (7/7)", ru: "Алмаз (7/7): донаты и фаны", de: "Diamant (7/7)" }), `$${rp.Diamond.prizeCash} · +${rp.Diamond.fanGain.toLocaleString("en-US")} fans`, "good"],
                ]),
                v.pickem?.active
                  ? [
                      ui.kv([
                        [tr({ en: "Event", ru: "Турнир", de: "Event" }), v.pickem.active.eventName],
                        [tr({ en: "Champion Pick", ru: "Прогноз на Чемпиона", de: "Champion-Tipp" }), v.pickem.active.champion, "good"],
                        v.pickem.active.sfWinners ? [tr({ en: "Finalists", ru: "Финалисты", de: "Finalisten" }), v.pickem.active.sfWinners.join(" vs ")] : null,
                      ]),
                      ui.row({
                        key: "ig-lmp/pe-grade",
                        title: v.canGradePickem ? tr({ en: "Claim Pick'Em Coin & Fan Donations", ru: "Забрать монету и донаты Pick'Em", de: "Pick'Em-Münze abholen" }) : tr({ en: `Grades automatically after ${endDateSafe}`, ru: `Подведётся автоматически после ${endDateSafe}`, de: `Auswertung nach ${endDateSafe}` }),
                        sub: tr({ en: `Diamond ≥85 pts: $${rp.Diamond.prizeCash} fan tips + ${rp.Diamond.fanGain.toLocaleString("en-US")} fans · Gold ≥60: $${rp.Gold.prizeCash} · Silver ≥35: $${rp.Silver.prizeCash}`, ru: `Алмаз ≥85: $${rp.Diamond.prizeCash} донатами + ${rp.Diamond.fanGain.toLocaleString("en-US")} фанов · Золото ≥60: $${rp.Gold.prizeCash} · Серебро ≥35: $${rp.Silver.prizeCash}`, de: `Diamant: $${rp.Diamond.prizeCash} · Gold: $${rp.Gold.prizeCash} · Silber: $${rp.Silver.prizeCash}` }),
                        side: v.canGradePickem ? "CLAIM" : "WAIT",
                        off: !v.canGradePickem,
                        run: () => igAct(page, "gradePickem", {}, (r) => ({ en: `${r?.coin} Pick'Em Coin! +$${Number(r?.prizeCash || 0)} fan tips · +${Number(r?.fanGain || 0).toLocaleString("en-US")} fans`, ru: `Монета Pick'Em (${r?.coin})! +$${Number(r?.prizeCash || 0)} донатами · +${Number(r?.fanGain || 0).toLocaleString("en-US")} фанов`, de: `${r?.coin} Pick'Em-Münze!` })),
                      }),
                    ]
                  : peWin.open
                    ? h("button", { type: "button", class: "lmp-pe-cta", "data-focus-key": "ig-lmp/open-pe", onclick: () => openPickemWindow(peWin, rp) },
                        h("div", null, h("b", null, tr({ en: "Make Your Pick'Em", ru: "Сделать свой Pick'Em", de: "Dein Pick'Em erstellen" })), h("small", null, `${peWin.eventName} · ${tr({ en: "Open Obs-Gold bracket with live OVR/MMR odds", ru: "Открыть Obs-Gold сетку с живыми шансами по OVR/MMR", de: "Obs-Gold Bracket öffnen" })}`)),
                        h("em", null, tr({ en: "OPEN NOW", ru: "ОТКРЫТЬ", de: "ÖFFNEN" }))
                      )
                    : ui.inset(ui.line(peWin.reason || tr({ en: "Waiting for next playoff bracket to finalize.", ru: "Ждём определения команд плей-офф ближайшего турнира.", de: "Warte auf das nächste Playoff-Bracket." }), "dim"))
              ),
            ],
          },
          right: {
            title: tr({ en: "All-Star 50/50 Voting & Fantasy", ru: "Голосование All-Star и Fantasy", de: "All-Star-Voting & Fantasy" }),
            nodes: [
              ui.panel(
                tr({ en: "All-Star Selection (Superstar & GOAT Contenders)", ru: "Выбор в All-Star (Суперзвёзды и претенденты на GOAT)", de: "All-Star-Auswahl" }),
                ui.line(tr({ en: "Season All-Star combines 50% fan votes + 50% pro peer stats. Only established stars / future-GOAT contenders can launch an All-Star campaign.", ru: "Состав All-Star формируется 50% голосами фанатов и 50% по статистике про-сцены. Запускать кампанию могут только признанные звёзды / претенденты на GOAT.", de: "All-Star vereint 50 % Fan-Stimmen + 50 % Profi-Stats. Nur für echte Superstars." }), "dim"),
                as && as.userRow
                  ? ui.big([
                      { label: tr({ en: "All-Star Rank", ru: "Место", de: "Rang" }), value: `#${as.userRank}` },
                      { label: tr({ en: "Fan Score", ru: "Фанаты", de: "Fans" }), value: String(as.userRow.fanScore) },
                      { label: tr({ en: "Pro Score", ru: "Про", de: "Profis" }), value: String(as.userRow.proScore) },
                    ])
                  : null,
                !asElig.ok
                  ? [
                      ui.inset(ui.line(asElig.message, "dim")),
                      ui.meter(tr({ en: "Superstar OVR Needed", ru: "Уровень игры (OVR)", de: "Benötigtes OVR" }), asElig.ovrPct || 0, `${asElig.ovr || 50} / 83 OVR`),
                      ui.meter(tr({ en: "Or Megastar Reach", ru: "Или охват фанатов", de: "Oder Follower" }), asElig.folPct || 0, `${(asElig.followers || 0).toLocaleString("en-US")} / 80,000`),
                    ]
                  : [
                      ui.row({ key: "ig-lmp/as-camp", first: true, title: tr({ en: "Run All-Star Social Campaign", ru: "Запустить кампанию за голоса All-Star", de: "All-Star-Kampagne starten" }), sub: tr({ en: "Posts on Y to boost Fan Score (+25% fan vote weight)", ru: "Пост на Y усиливает вес голосов фанатов (+25%)", de: "Stärkt Fan-Stimmen (+25 %)" }), side: "BOOST", run: () => igAct(page, "allStarCampaign", {}, { en: "All-Star campaign live on Y!", ru: "Кампания All-Star запущена на Y!", de: "Kampagne live!" }) }),
                      ui.row({ key: "ig-lmp/as-fin", title: tr({ en: "Finalize Season All-Star Roster", ru: "Подвести итоги All-Star", de: "All-Star auswerten" }), sub: tr({ en: "Tallies Top 6 — may trigger Snubbed Rival drama if your fan hype beat a higher-stat pro!", ru: "Подсчитывает Топ-6 — если обогнал топа чисто на фанах, вспыхнет драма на Y!", de: "Wertet die Top 6 aus" }), side: "TALLY", run: () => igAct(page, "allStarFinalize", {}, { en: "All-Star results announced!", ru: "Итоги голосования All-Star подведены!", de: "Ergebnis steht fest!" }) }),
                    ],
                v.fantasyCard
                  ? ui.kv([
                      [tr({ en: "Your Fantasy Card Price", ru: "Твоя цена в Fantasy RLCS", de: "Fantasy-Preis" }), `$${v.fantasyCard.price.toLocaleString("en-US")}`],
                      [tr({ en: "Picked by Fans", ru: "В составах фанатов", de: "Besitzrate" }), `${v.fantasyCard.ownershipPct}%`],
                    ])
                  : null
              ),
            ],
          },
        };
      }

      if (part === "politics") {
        return {
          left: {
            title: tr({ en: "Media Org Co-Owner", ru: "Медийная Орга-совладелец", de: "Media-Org-Mitinhaber" }),
            nodes: [
              ui.panel(
                v.mediaOrg ? `[${v.mediaOrg.tag}] ${v.mediaOrg.name}` : tr({ en: "Found Creator-Owned Org", ru: "Основать медийную оргу", de: "Eigene Media-Org gründen" }),
                v.mediaOrg
                  ? [
                      ui.big([
                        { label: tr({ en: "Sponsor / wk", ru: "Спонсоры / нед", de: "Sponsoren/W" }), value: `$${v.mediaOrg.sponsorWeekly.toLocaleString("en-US")}` },
                        { label: tr({ en: "Budget", ru: "Бюджет", de: "Budget" }), value: `$${v.mediaOrg.budget.toLocaleString("en-US")}` },
                      ]),
                      ui.line(tr({ en: "Your follower reach multiplies org sponsor revenue every week.", ru: "Твои фолловеры умножают спонсорские выплаты каждую неделю.", de: "Deine Follower steigern wöchentliche Sponsorengelder." }), "g-up"),
                    ]
                  : [
                      ui.line(tr({ en: "Build your own org (solo or pooled in Co-op). Requires 150K+ followers & startup capital.", ru: "Создай свою медийную оргу (в соло или с кооп-друзьями). Нужны 150K+ фолловеров и стартовый капитал.", de: "Gründe deine eigene Org (150K+ Follower & Startkapital nötig)." }), "dim"),
                      v.mediaOrgCheck ? ui.kv([[tr({ en: "Required Capital", ru: "Нужный капитал", de: "Kapital" }), `$${v.mediaOrgCheck.needCash.toLocaleString("en-US")}`], [tr({ en: "Reach", ru: "Охват", de: "Reichweite" }), `${v.mediaOrgCheck.totalReach.toLocaleString("en-US")} / 150,000`]]) : null,
                      ui.row({ key: "ig-lmp/found-org", first: true, title: tr({ en: "Launch Media Org: Nexus Pulse [NXP]", ru: "Основать медийную оргу: Nexus Pulse [NXP]", de: "Media-Org gründen" }), side: "FOUND", run: () => igAct(page, "foundOrg", { name: "Nexus Pulse", tag: "NXP" }, { en: "Media Org founded!", ru: "Медийная орга основана!", de: "Media-Org gegründet!" }) }),
                    ]
              ),
            ],
          },
          right: {
            title: tr({ en: "RLCS Players Association", ru: "Совет Игроков RLCS", de: "RLCS-Spielerrat" }),
            nodes: [
              ui.panel(
                v.paEligible ? tr({ en: "Active Voting Member", ru: "Участник Совета (право голоса)", de: "Stimmberechtigtes Mitglied" }) : tr({ en: "Unlocks at 85+ OVR or Season 3", ru: "Открывается с 85+ OVR или 3-го сезона", de: "Ab 85+ OVR oder Saison 3" }),
                ...v.paBills.map((b, i) =>
                  ui.row({
                    key: `ig-pa/${b.id}`,
                    first: !!v.mediaOrg && i === 0,
                    title: tr(b.label),
                    sub: tr(b.desc),
                    side: v.pa.enactedLaws.includes(b.id) ? "LAW" : "VOTE",
                    on: v.pa.enactedLaws.includes(b.id),
                    off: !v.paEligible || v.pa.enactedLaws.includes(b.id),
                    run: () => igAct(page, "paVote", { billId: b.id }, { en: "League reform enacted!", ru: "Реформа RLCS принята!", de: "Reform beschlossen!" }),
                  })
                )
              ),
            ],
          },
        };
      }

      // Default part: Bespoke Broadcast Control Room — Bipolar Series Momentum + Twitch Live Multi-Match Bounties (NO in-match right-side panels!)
      const momPct = Math.round(Math.max(0, Math.min(100, (v.series.momentum + 100) / 2)));
      const tw = v.twitch || { live: false, tier: 0, reach: 0, ovr: 50, viewers: 0, tierInfo: { name: { en: "Small Stream" } } };
      const ab = v.activeBounty;
      const sortedBounties = [...(v.bounties || [])].sort((a, b) => (ab?.id === b.id ? 1 : 0) - (ab?.id === a.id ? 1 : 0) || (b.unlocked ? 1 : 0) - (a.unlocked ? 1 : 0) || b.tier - a.tier);
      const ldBounty = ui.listDetail({
        id: "ig-lmp/bld",
        card: true,
        items: sortedBounties,
        key: (b) => b.id,
        row: (b) => ({
          art: ctx.bountyArt ? ctx.bountyArt.picture(b) : null, // (bounty-art.js)
          title: tr(b.label),
          lines: [
            `${b.donor} · ${b.matchesReq} ${tr({ en: "match streak", ru: "игр подряд", de: "Spiele in Folge" })}`,
            ab?.id === b.id
              ? `${ab.status === "claimable" ? tr({ en: "READY TO CASH OUT", ru: "ГОТОВО К ВЫПЛАТЕ", de: "BEREIT" }) : tr({ en: "LIVE STREAK", ru: "В ПРОЦЕССЕ", de: "AKTIV" })} · ${ab.progress}/${ab.target}`
              : !b.unlocked
                ? `${tr({ en: "Locked", ru: "Закрыто", de: "Gesperrt" })} · ${b.tierInfo?.minReach?.toLocaleString("en-US") || 0}+ ${tr({ en: "fans", ru: "фанов", de: "Fans" })} / ${b.tierInfo?.minOvr || 0}+ OVR`
                : tw.live
                  ? tr({ en: "Ready while LIVE on Twitch", ru: "Доступно на стриме Twitch", de: "Bereit im Twitch-Stream" })
                  : tr({ en: "Go LIVE on Twitch first", ru: "Сначала запусти стрим Twitch", de: "Erst auf Twitch LIVE gehen" }),
          ],
          side: `$${(b.scaledReward || b.reward).toLocaleString("en-US")}`,
          on: ab?.id === b.id,
        }),
        detail: (b) => [
          ui.panel(
            tw.live
              ? `🟣 ${tr({ en: "TWITCH LIVE", ru: "TWITCH В ЭФИРЕ", de: "TWITCH LIVE" })} · ${tw.viewers.toLocaleString("en-US")} ${tr({ en: "viewers", ru: "зрит.", de: "Zuschauer" })}`
              : tr({ en: "TWITCH OFFLINE — Bounties Locked", ru: "TWITCH ОФФЛАЙН — Баунти закрыты", de: "TWITCH OFFLINE" }),
            tw.live
              ? ui.kv([
                  [tr({ en: "Donor Tier", ru: "Уровень донатеров", de: "Spender-Stufe" }), `${tr(tw.tierInfo?.name)} (T${tw.tier + 1}/4)`, "good"],
                  [tr({ en: "Reach / OVR", ru: "Охват / OVR", de: "Reichweite / OVR" }), `${tw.reach.toLocaleString("en-US")} fans · ${tw.ovr} OVR`],
                ])
              : ui.inset(ui.line(tr({ en: "Viewer bounties ONLY drop during a live Twitch broadcast! Open Career → Creator → Go Live on Twitch first.", ru: "Челленджи от зрителей работают ТОЛЬКО во время прямого эфира на Twitch! Сначала запусти стрим в Карьера → Креатор.", de: "Stream-Bounties sind nur live auf Twitch verfügbar (Karriere → Creator)." }), "g-warn")),
            ab
              ? [
                  ui.kv([
                    [tr({ en: "Active Bounty", ru: "Активное баунти", de: "Aktives Bounty" }), `${tr(ab.label)} ($${ab.reward.toLocaleString("en-US")})`, "good"],
                    [tr({ en: "Streak", ru: "Серия матчей", de: "Serie" }), ab.doubleStage ? tr({ en: "DOUBLE OR NOTHING — WIN NEXT!", ru: "ВА-БАНК — ПОБЕДИ В СЛЕД. МАТЧЕ!", de: "DOUBLE OR NOTHING!" }) : `${ab.matchesDone}/${ab.matchesReq} · ${ab.progress}/${ab.target}`],
                  ]),
                  ui.meter(tr({ en: "Bounty Progress", ru: "Прогресс серии", de: "Fortschritt" }), (ab.progress || 0) / Math.max(1, ab.target || 1), `${ab.progress}/${ab.target}`),
                  ab.status === "claimable"
                    ? ui.buttons(
                        ui.button("ig-lmp/claim", tr({ en: `Cash Out $${ab.reward.toLocaleString("en-US")}`, ru: `Забрать $${ab.reward.toLocaleString("en-US")}`, de: "Auszahlen" }), () => igAct(page, "claimBounty", {}, (r) => `+$${Number(r?.reward || 0).toLocaleString("en-US")} & +${Number(r?.fanGain || 0).toLocaleString("en-US")} fans!`), "check"),
                        !ab.doubled ? ui.button("ig-lmp/dbl", tr({ en: `Double or Nothing ($${(ab.reward * 2).toLocaleString("en-US")})`, ru: `Ва-банк ($${(ab.reward * 2).toLocaleString("en-US")})`, de: "Double or Nothing (×2)" }), () => igAct(page, "doubleBounty", {}, { en: "DOUBLE OR NOTHING! Win your next match or lose it all!", ru: "ВА-БАНК! Выиграй следующий матч или потеряй всё!", de: "Double or Nothing aktiv!" }), "pulse") : null
                      )
                    : ui.buttons(ui.button("ig-lmp/canc", tr({ en: "Cancel Active Bounty", ru: "Отменить баунти", de: "Abbrechen" }), () => igAct(page, "cancelBounty", {}, { en: "Bounty cancelled.", ru: "Баунти отменено.", de: "Abgebrochen." }), "close")),
                ]
              : null
          ),
          ui.panel(
            tr(b.label),
            ui.line(tr(b.desc)),
            ui.kv([
              [tr({ en: "Donor", ru: "Донатер", de: "Spender" }), b.donor],
              [tr({ en: "Payout", ru: "Награда", de: "Belohnung" }), `$${(b.scaledReward || b.reward).toLocaleString("en-US")} · +${b.fanGain} fans`, "good"],
              [tr({ en: "Requirement", ru: "Условие", de: "Anforderung" }), `${b.matchesReq} ${tr({ en: "consecutive wins (any loss fails!)", ru: "побед подряд (луз = провал!)", de: "Siege in Folge" })}`],
            ]),
            !b.unlocked
              ? ui.inset(ui.line(tr({ en: `Unlock Tier ${b.tier + 1} (${b.tierInfo?.minReach?.toLocaleString("en-US")}+ fans & ${b.tierInfo?.minOvr}+ OVR) — small streams don't attract $${b.reward.toLocaleString("en-US")} whales!`, ru: `Нужен Тир ${b.tier + 1} (${b.tierInfo?.minReach?.toLocaleString("en-US")}+ фанов и ${b.tierInfo?.minOvr}+ OVR) — на маленький стрим киты с $${b.reward.toLocaleString("en-US")} не заходят!`, de: `Erfordert Stufe ${b.tier + 1} (${b.tierInfo?.minReach?.toLocaleString("en-US")}+ Fans & ${b.tierInfo?.minOvr}+ OVR).` }), "dim"))
              : !ab
                ? ui.buttons(
                    (() => {
                      const bEl = ui.button(
                        `ig-lmp/arm/${b.id}`,
                        tw.live
                          ? tr({ en: `Accept ${b.donor}'s Bounty ($${(b.scaledReward || b.reward).toLocaleString("en-US")})`, ru: `Принять баунти от ${b.donor} ($${(b.scaledReward || b.reward).toLocaleString("en-US")})`, de: "Bounty annehmen" })
                          : tr({ en: "Go LIVE on Twitch to Accept", ru: "Запусти стрим Twitch, чтобы принять", de: "Erst auf Twitch LIVE gehen" }),
                        () => igAct(page, "armBounty", { templateId: b.id }, { en: `Accepted ${b.donor}'s stream bounty! Win ${b.matchesReq} straight.`, ru: `Принято баунти от ${b.donor}! Выиграй серию без поражений.`, de: "Bounty aktiv!" }),
                        "target"
                      );
                      if (!tw.live) /** @type {any} */ (bEl).disabled = true;
                      return bEl;
                    })()
                  )
                : null
          ),
          ui.panel(
            v.series.reverseSweep ? "REVERSE SWEEP LIVE!" : tr({ en: "Series Momentum Control", ru: "Контроль Моментума серии", de: "Serien-Momentum" }),
            h("div", { class: "lmp-bipolar", style: `--p:${momPct}` }),
            ui.kv([
              [tr({ en: "Momentum", ru: "Моментум", de: "Momentum" }), `${v.series.momentum >= 0 ? "+" : ""}${v.series.momentum} / 100`, v.series.momentum >= 0 ? "good" : "bad"],
              [tr({ en: "Series Score", ru: "Счёт серии", de: "Serienstand" }), `${v.series.ourWins} - ${v.series.oppWins}`],
            ]),
            ui.buttons(ui.button("ig-lmp/to", v.series.timeoutUsed ? tr({ en: "Timeout Used", ru: "Тайм-аут использован", de: "Genutzt" }) : tr({ en: "Call Tactical Timeout", ru: "Взять тактический тайм-аут", de: "Taktik-Timeout" }), () => igAct(page, "timeout", {}, { en: "Tactical timeout called — opponent iced!", ru: "Тайм-аут взят — кураж соперника сбит!", de: "Timeout aktiv!" }), "pulse"))
          ),
        ],
        run: () => {},
      });
      return {
        left: { title: tr({ en: "Twitch Live Stream Bounties", ru: "Twitch-баунти на стриме", de: "Twitch-Stream-Bounties" }), nodes: [ui.scroll("ig-lmp/b-sc", ldBounty.list)] },
        right: { title: tr({ en: "Stream Bounty & Momentum Desk", ru: "Пульт стрима и Моментума", de: "Stream- & Momentum-Desk" }), nodes: [ui.scroll("ig-lmp/d-sc", ldBounty.detail)] },
      };
    },
  }));
};
