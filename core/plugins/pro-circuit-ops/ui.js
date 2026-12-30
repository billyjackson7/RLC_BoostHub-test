// @ts-check
"use strict";

/**
 * pro-circuit-ops (window + in-game Broadcast OS UI):
 * Unified Pro Circuit Operations deck covering Meta Eras, Playable & Simulatable Team Scrims (with opponent invites),
 * Race Engineer Pit-Stop, Deep Contracts & Loans, LAN Bootcamps, Teamhouse Living, Secret Tryouts & Org Crisis.
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const mp = () => (typeof RLC !== "undefined" && /** @type {any} */ (RLC).megapack) || null;
  const tr = (/** @type {any} */ o, /** @type {any} */ v) => (mp() ? mp().tr(o, v) : typeof o === "string" ? o : (o?.en || ""));
  const pill = (/** @type {any} */ txt, /** @type {string} */ tone) => (mp() ? mp().pill(txt, tone) : h("span", { class: "mp-pill" }, tr(txt)));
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

  // Bespoke F1 Pit-Wall Telemetry & Pro Ops Broadcast OS styles
  ctx.ingame.addStyle(`
    .pco-era-banner { padding: 12px 16px; border-radius: 10px; background: linear-gradient(120deg, rgba(56,189,248,.16), rgba(14,18,28,.92)); border: 1.5px solid rgba(56,189,248,.38); border-left: 4px solid #38bdf8; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .pco-era-banner b { font-size: 20px; color: #e0f2fe; letter-spacing: .03em; }
    .pco-era-banner small { display: block; font-size: 14.5px; color: var(--dim); margin-top: 2px; }
    .pco-radio { padding: 10px 14px; border-radius: 9px; background: rgba(229,180,83,.1); border-left: 3.5px solid #e5b453; font-family: "BH-Mono", monospace; font-size: 15.5px; color: #f6d98e; margin-bottom: 10px; }
  `);

  let selectedFocus = "passing_chem";

  const scrimPlayToast = (/** @type {any} */ r) => {
    if (!r) return null;
    if (r.launched) return { en: `Launching Bo3 Scrim vs ${r.oppName} in Rocket League!`, ru: `Запуск Bo3-скрима против ${r.oppName} в Rocket League!`, de: `Bo3-Scrim gegen ${r.oppName} startet!` };
    const status = r.won ? tr({ en: "Won", ru: "Победа", de: "Sieg" }) : tr({ en: "Lost", ru: "Поражение", de: "Niederlage" });
    return {
      en: `Scrim ${status} ${r.score} vs ${r.oppName}! +${r.chemGain} Chem · +${r.ratingBonus} OVR next series`,
      ru: `Скрим: ${status} ${r.score} против ${r.oppName}! +${r.chemGain} Химии · +${r.ratingBonus} OVR на серию`,
      de: `Scrim ${status} ${r.score} vs ${r.oppName}! +${r.chemGain} Chemie`,
    };
  };

  async function renderOps(el) {
    const d = await ctx.invoke("view").catch(() => null);
    if (!d || !d.active) {
      el.replaceChildren(h("div", { class: "mp-card" }, h("p", { class: "mp-sub" }, tr({ en: "Load a career to access Pro Circuit Ops.", ru: "Открой карьеру для доступа к Про-сцене.", de: "Karriere laden für Pro-Ops." }))));
      return;
    }
    const run = async (act, payload, msg) => {
      const r = await ctx.invoke(act, payload).catch((e) => ({ ok: false, message: e.message }));
      if (r && r.ok) {
        await syncGame();
        const out = typeof msg === "function" ? msg(r) : msg;
        if (ctx.ui.toast && out) ctx.ui.toast(tr(out), "success");
        renderOps(el);
      } else if (ctx.ui.toast) ctx.ui.toast(r?.message || tr({ en: "Action unavailable", ru: "Недоступно", de: "Nicht möglich" }), "error");
    };

    // Row 1: Meta Era & Real Playable Team Scrims + Race Engineer Pit-Stop
    const eraCard = h(
      "div",
      { class: "mp-card d-telemetry", style: "--mp-i:0" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "RLCS Meta Era & Team Scrims", ru: "Мета-эпоха и Командные скримы", de: "Meta-Ära & Team-Scrims" })), pill(tr(d.era.label), "cyan")),
      h("p", { class: "mp-sub" }, !d.hasScrimSquad
        ? tr({ en: "Sign with a Pro Club or form a 3-player Road to Pro stack to invite teams and play Bo3 scrims.", ru: "Подпиши контракт с клубом или собери стак из 3 игроков в Road to Pro, чтобы звать команды и играть Bo3-скримы.", de: "Tritt einem Club oder 3er-Stack bei, um Scrims zu spielen." })
        : tr({ en: "Pick a tactical focus, invite a club (they can accept or decline!), then Play in Rocket League or Simulate.", ru: "Выбери тактический фокус, позови команду (может отказать!), затем сыграй в Rocket League или симулируй.", de: "Wähle Fokus, lade ein Team ein und spiele in RL oder simuliere." })),
      d.hasScrimSquad
        ? [
            h("div", { class: "mp-actions" }, ...d.scrimOptions.map((sf) => btn(sf.label, () => { selectedFocus = sf.id; renderOps(el); }, { kind: selectedFocus === sf.id ? "gold" : "", key: `ops/sf/${sf.id}` }))),
            d.activeScrim
              ? h("div", { class: "mp-row", style: "margin-top:10px" },
                  h("div", { class: "mp-row-l" }, h("b", null, `Booked Bo3 Scrim vs ${d.activeScrim.oppName} (${d.activeScrim.oppAvgOvr} OVR)`), h("span", null, `Focus: ${d.activeScrim.focus}`)),
                  h("div", { class: "mp-row-r" },
                    btn({ en: "Play in RL", ru: "Играть в RL", de: "In RL spielen" }, () => run("scrimPlay", { how: "rl" }, scrimPlayToast), { kind: "gold", key: "ops/scrim-rl" }),
                    btn({ en: "Simulate Bo3", ru: "Сим Bo3", de: "Sim Bo3" }, () => run("scrimPlay", { how: "sim" }, scrimPlayToast), { key: "ops/scrim-sim" })
                  )
                )
              : h("div", { style: "margin-top:8px" },
                  ...(d.scrimTargets || []).slice(0, 4).map((t) =>
                    h("div", { class: "mp-row" },
                      h("div", { class: "mp-row-l" }, h("b", null, `${t.name} (${t.avgOvr} OVR · ${t.region})`), h("span", null, `${tr({ en: "Accept chance", ru: "Шанс согласия", de: "Chance" })}: ${t.acceptChance}%`)),
                      h("div", { class: "mp-row-r" }, btn({ en: "Invite", ru: "Позвать", de: "Einladen" }, () => run("scrimInvite", { oppTeamId: t.teamId, focus: selectedFocus }, { en: `${t.name} accepted! Ready to play Bo3 scrim.`, ru: `${t.name} приняли вызов! Можно играть Bo3-скрим.`, de: `${t.name} hat akzeptiert!` }), { key: `ops/inv/${t.teamId}` }))
                    )
                  )
                ),
          ]
        : null
    );

    const engCard = h(
      "div",
      { class: "mp-card d-telemetry", style: "--mp-i:1" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Race Engineer Pit-Stop", ru: "Гоночный инженер между картами", de: "Renningenieur Pit-Stop" })), pill(d.hasClub ? (d.pitstop?.chosen || "READY") : "CLUB ONLY", d.hasClub ? "cyan" : "gold")),
      h("p", { class: "mp-sub" }, !d.hasClub
        ? tr({ en: "Sign with a Pro Club to send live tactical directives to your bot teammates between Bo5/Bo7 maps.", ru: "Подпиши контракт с клубом, чтобы давать живые тактические директивы ботам-тиммейтам между картами Bo5/Bo7.", de: "Club-Vertrag erforderlich für Live-Anweisungen." })
        : d.pitstop?.findings?.length ? tr(d.pitstop.findings[0]) : tr({ en: "Pick a live tactical directive for your bot teammates on the next map of a Bo5/Bo7 series.", ru: "Выбери тактическую директиву для ботов-тиммейтов на следующую карту Bo5/Bo7.", de: "Wähle eine taktische Anweisung für das nächste Spiel." })),
      h("div", { class: "mp-actions" }, ...d.directives.map((dir) => btn(dir.label, () => run("pitstop", { directive: dir.id }, { en: "Directive sent to bots for next map!", ru: "Директива передана ботам на следующую карту!", de: "Anweisung aktiv!" }), { kind: d.pitstop?.chosen === dir.id ? "gold" : "", key: `ops/pit/${dir.id}`, disabled: !d.hasClub })))
    );

    // Row 2: Deep Contracts & Loans + LAN Bootcamp
    const contractCard = h(
      "div",
      { class: "mp-card " + (d.jailed ? "d-drama" : "d-prestige"), style: "--mp-i:2" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Contract Clauses & Loans", ru: "Пункты контракта и Аренда", de: "Vertragsklauseln & Leihe" })), pill(!d.hasClub ? "FREE AGENT" : d.jailed ? "CONTRACT JAIL" : `${d.clauses?.prizeSplit || 90}% PRIZE`, !d.hasClub ? "cyan" : d.jailed ? "crimson" : "gold")),
      !d.hasClub
        ? h("p", { class: "mp-sub" }, tr({ en: "Sign with a Pro Club to negotiate buyout clauses, missed-LAN exits, and 1-split loans.", ru: "Подпиши контракт с про-клубом для переговоров о выкупе, клаусулах и аренде.", de: "Club-Vertrag erforderlich." }))
        : [
            d.clauses
              ? h("div", null,
                  h("div", { class: "mp-row" }, h("div", { class: "mp-row-l" }, h("b", null, tr({ en: "Buyout Clause", ru: "Сумма выкупа (Buyout)", de: "Ablösesumme" }))), h("div", { class: "mp-row-r mp-num" }, `$${Number(d.clauses.buyout).toLocaleString("en-US")}`)),
                  h("div", { class: "mp-row" }, h("div", { class: "mp-row-l" }, h("b", null, tr({ en: "Missed-LAN Exit", ru: "Уход при пропуске LAN", de: "LAN-Ausstieg" }))), h("div", { class: "mp-row-r" }, pill(d.clauses.missedLanExit ? "LAN EXIT ON" : "STANDARD", d.clauses.missedLanExit ? "emerald" : "gold")))
                )
              : null,
            h("div", { class: "mp-actions" },
              btn({ en: "Toggle Missed-LAN Clause", ru: "Клаусула невыхода на LAN", de: "LAN-Klausel" }, () => run("clauses", { missedLanExit: !d.clauses?.missedLanExit }, { en: "Contract clause updated!", ru: "Пункт контракта обновлён!", de: "Klausel aktualisiert!" }), { key: "ops/c-lan" }),
              btn({ en: "Request 1-Split Loan", ru: "Запросить аренду на сплит", de: "Leihe anfragen" }, () => run("loan", {}, (r) => ({ en: `Loan move to ${r?.loan?.toTeamName || "club"} completed!`, ru: `Аренда в ${r?.loan?.toTeamName || "клуб"} оформлена!`, de: "Leihe abgeschlossen!" })), { key: "ops/loan", disabled: !!d.loan || d.careerMode === "manager" }),
              d.jailed ? btn({ en: "Escape Jail (Insider)", ru: "Побег (#Free через инсайдера)", de: "Ausbruch (Insider)" }, () => run("escapeJail", { route: "insider" }, { en: "Buyout slashed via insider campaign!", ru: "Выкуп снижен через инсайдеров!", de: "Ablöse gesenkt!" }), { kind: "danger", key: "ops/jail" }) : null
            ),
          ]
    );

    const bootCard = h(
      "div",
      { class: "mp-card d-economy", style: "--mp-i:3" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "LAN Bootcamp & Foreign Ranked", ru: "Буткемп перед LAN и Зарубежный Ranked", de: "LAN-Bootcamp & Auslands-Ranked" })), pill(d.bootcamp ? d.bootcamp.hostRegion.toUpperCase() : "HOME SERVER", d.bootcamp ? "emerald" : "cyan")),
      h("p", { class: "mp-sub" }, !d.hasClub
        ? tr({ en: "Sign with a Pro Club to fly out early for international LAN bootcamps & grind foreign Ranked servers.", ru: "Подпиши контракт с клубом, чтобы летать на ранние LAN-буткемпы и играть на серверах региона LAN.", de: "Pro-Club-Vertrag erforderlich für LAN-Bootcamps." })
        : tr({ en: "Rich orgs & superstar rosters auto-fund early 10-day bootcamps. Ranked queue switches to the host LAN region while abroad!", ru: "Богатые орги и составы со звёздами сами оплачивают ранний вылет. На время поездки Ranked переключается на сервер региона LAN!", de: "Reiche Orgs zahlen frühe Bootcamps. Ranked wechselt auf den LAN-Server!" })),
      h("div", { class: "mp-actions" },
        btn({ en: "Bootcamp: EU Major", ru: "Буткемп: EU Мейджор", de: "Bootcamp: EU Major" }, () => run("bootcamp", { lanName: "EU Major", hostRegion: "eu", copay: true }, { en: "EU Bootcamp & EU Ranked active!", ru: "EU буткемп и EU сервер Ranked активны!", de: "EU Bootcamp aktiv!" }), { key: "ops/boot-eu", disabled: !d.hasClub }),
        btn({ en: "Bootcamp: NA Major", ru: "Буткемп: NA Мейджор", de: "Bootcamp: NA Major" }, () => run("bootcamp", { lanName: "NA Major", hostRegion: "na", copay: true }, { en: "NA Bootcamp & NA Ranked active!", ru: "NA буткемп и NA сервер Ranked активны!", de: "NA Bootcamp aktiv!" }), { kind: "gold", key: "ops/boot-na", disabled: !d.hasClub }),
        btn({ en: "Bootcamp: MENA LAN", ru: "Буткемп: MENA LAN", de: "Bootcamp: MENA LAN" }, () => run("bootcamp", { lanName: "Riyadh EWC", hostRegion: "mena", copay: true }, { en: "MENA Bootcamp & MENA Ranked active!", ru: "MENA буткемп и MENA Ranked активны!", de: "MENA Bootcamp aktiv!" }), { key: "ops/boot-mena", disabled: !d.hasClub })
      )
    );

    // Row 3: Teamhouse Living + Backstage (Tryouts, Derbies & Crisis)
    const houseCard = h(
      "div",
      { class: "mp-card " + (d.activeHouseEvent ? "d-drama" : "d-media"), style: "--mp-i:4" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Teamhouse vs Home Living", ru: "Тимхаус vs Удалёнка", de: "Teamhaus vs Zuhause" })), pill(d.hasClub ? d.housingMode.toUpperCase() : "FREE AGENT", d.housingMode === "teamhouse" ? "violet" : "cyan")),
      !d.hasClub
        ? h("p", { class: "mp-sub" }, tr({ en: "Free Agents play from home. Sign with a Pro Club to unlock Org Teamhouse living & shared-house events.", ru: "Свободные агенты играют из дома. Подпиши контракт с клубом, чтобы переехать в командный Тимхаус.", de: "Free Agents spielen von zuhause. Club-Vertrag nötig für Teamhaus." }))
        : d.activeHouseEvent
          ? h("div", null,
              h("b", null, tr(d.activeHouseEvent.title)),
              h("p", { class: "mp-sub" }, tr(d.activeHouseEvent.body, { mate: d.activeHouseEvent.mateName, other: d.activeHouseEvent.otherName || "" })),
              h("div", { class: "mp-actions" }, ...d.activeHouseEvent.choices.map((c) => btn(c.label, () => run("houseChoice", { choiceId: c.id }, { en: "Decision synced across Discord & bots!", ru: "Решение синхронизировано в Discord и боты!", de: "Entscheidung überall synchronisiert!" }), { kind: c.conflict ? "danger" : "gold", key: `ops/th/${c.id}` })))
            )
          : h("div", { class: "mp-actions" },
              btn({ en: "Move into Teamhouse", ru: "Переехать в Тимхаус", de: "Ins Teamhaus ziehen" }, () => run("housing", { mode: "teamhouse" }, { en: "Moved into Org Teamhouse!", ru: "Переезд в клубный Тимхаус оформлен!", de: "Teamhaus aktiv!" }), { kind: d.housingMode === "teamhouse" ? "gold" : "", key: "ops/mode-th" }),
              btn({ en: "Play From Home", ru: "Играть из дома", de: "Von Zuhause spielen" }, () => run("housing", { mode: "home" }, { en: "Remote Home living enabled!", ru: "Режим игры из дома включён!", de: "Zuhause aktiv!" }), { kind: d.housingMode === "home" ? "gold" : "", key: "ops/mode-home" })
            )
    );

    const backstageCard = h(
      "div",
      { class: "mp-card d-drama", style: "--mp-i:5" },
      h("div", { class: "mp-card-h" }, h("h3", null, tr({ en: "Backstage: Tryouts, Derbies & Org Status", ru: "Закулисье: Трайауты, Дерби и Статус орги", de: "Backstage: Tryouts, Derbys & Org" })), pill(d.orgCrisis ? d.orgCrisis.stage.toUpperCase() : "STABLE", d.orgCrisis ? "crimson" : "emerald")),
      ...d.derbies.slice(0, 3).map((db) => h("div", { class: "mp-row" }, h("div", { class: "mp-row-l" }, h("b", null, db.name), h("span", null, `Derby Heat: ${db.heat}/100`)), h("div", { class: "mp-row-r" }, pill(db.tier, db.tier === "mega_derby" ? "crimson" : "gold")))),
      h("div", { class: "mp-actions" },
        btn({ en: "Run Secret Tryout (Risky!)", ru: "Тайный трайаут в др. оргу (Риск!)", de: "Geheimes Tryout (Risiko!)" }, () => run("secretTryout", {}, (r) => (r?.leaked ? { en: `LEAKED! Secret tryout with ${r.target} exposed — squad trust dropped!`, ru: `СЛИВ! Тайный трайаут с ${r.target} вскрылся — доверие состава упало!`, de: "Geleaked!" } : { en: `Clean secret tryout with ${r?.target}! +18 club interest.`, ru: `Чистый тайный трайаут с ${r?.target}! +18 к интересу клуба.`, de: "Sauberes Tryout (+18 Interesse)!" })), { kind: "danger", key: "ops/secret-try", disabled: !d.hasClub }),
        d.orgCrisis && d.orgCrisis.stage === "delayed"
          ? [
              btn({ en: "Walk Out → Orgless Stack", ru: "Уйти трио в Orgless-стак", de: "Orgless-Stack gründen" }, () => run("orgCrisis", { choice: "orgless" }, { en: "Orgless stack formed!", ru: "Создан Orgless-стак!", de: "Orgless-Stack gegründet!" }), { kind: "gold", key: "ops/orgless" }),
              btn({ en: "Sue Org (Recover Wages)", ru: "Подать в суд (вернуть ЗП)", de: "Verklagen" }, () => run("orgCrisis", { choice: "sue" }, (r) => ({ en: `Recovered $${Number(r?.recovery || 0).toLocaleString("en-US")} in unpaid wages!`, ru: `Отсужено $${Number(r?.recovery || 0).toLocaleString("en-US")} долгов по ЗП!`, de: "Gehalt eingeklagt!" })), { key: "ops/sue" }),
              btn({ en: "Endure Delay", ru: "Перетерпеть задержку", de: "Aussitzen" }, () => run("orgCrisis", { choice: "endure" }, { en: "Endured wage delay.", ru: "Решили подождать выплату.", de: "Abgewartet." }), { key: "ops/endure" }),
            ]
          : null,
        d.urgentOffer && d.urgentOffer.status === "open"
          ? [
              btn({ en: `Accept 72h ${d.urgentOffer.clubName}`, ru: `Принять 72ч ${d.urgentOffer.clubName}`, de: `Annehmen: ${d.urgentOffer.clubName}` }, () => run("dominoDecision", { decision: "accept" }, { en: "Silly Season transfer complete!", ru: "Срочный трансфер оформлен!", de: "Transfer abgeschlossen!" }), { kind: "gold", key: "ops/dom-acc" }),
              btn({ en: "Decline Offer", ru: "Отклонить", de: "Ablehnen" }, () => run("dominoDecision", { decision: "decline" }, { en: "Offer declined.", ru: "Оффер отклонён.", de: "Abgelehnt." }), { key: "ops/dom-dec" }),
            ]
          : null,
        d.emergencySub && d.emergencySub.status === "offer"
          ? btn({ en: `Accept Emergency Sub (${d.emergencySub.callingTeamName})`, ru: `Стендин за ${d.emergencySub.callingTeamName}`, de: `Notfall-Ersatz (${d.emergencySub.callingTeamName})` }, () => run("emergencySubDecision", { decision: "accept" }, { en: "Emergency Sub run completed!", ru: "Выступление стендином завершено!", de: "Einsatz beendet!" }), { kind: "gold", key: "ops/esub-acc" })
          : null
      )
    );

    swap(el, h("div", { class: "mp-page" }, h("div", { class: "mp-grid-2" }, eraCard, engCard), h("div", { class: "mp-grid-2" }, contractCard, bootCard), h("div", { class: "mp-grid-2" }, houseCard, backstageCard)));
  }

  ctx.ui.addTab({
    id: "pro-circuit-ops.hub",
    section: "team",
    title: { en: "Backstage", ru: "Закулисье", de: "Backstage" },
    visible: hasCareer,
    badge: () => Number(ctx.snapshot()?.alerts) || 0,
    ingame: { group: "team", sub: { en: "Meta Era, Team Scrims, Contracts, Bootcamps & Teamhouse", ru: "Эпохи, командные скримы, контракты, буткемп и тимхаус", de: "Meta-Ära, Scrims, Verträge, Bootcamps & Teamhaus" } },
    render: renderOps,
  });

  // Full Multi-Part In-Game Rocket League Broadcast OS page (L1/R1)
  ctx.ingame.page("pro-circuit-ops.hub", (ui) => ({
    title: { en: "Backstage", ru: "Закулисье", de: "Backstage" },
    sub: (v) => (v && v.active ? `${tr(v.era.label)} · ${v.hasClub ? v.housingMode.toUpperCase() : "FREE AGENT"} · ${v.bootcamp ? `${v.bootcamp.hostRegion.toUpperCase()} RANKED` : "HOME SERVER"}` : ""),
    load: () => ctx.invoke("view"),
    parts: [
      { id: "tactics", title: { en: "Meta, Scrims & Pit-Stop", ru: "Мета, Скримы и Инженер", de: "Meta, Scrims & Taktik" } },
      { id: "contracts", title: { en: "Contracts, Loans & Bootcamp", ru: "Контракты, Аренда, Буткемп", de: "Verträge & Bootcamp" } },
      { id: "backstage", title: { en: "Teamhouse, Derbies & Crisis", ru: "Тимхаус, Дерби и Кризис", de: "Teamhaus & Backstage" } },
    ],
    view: (v, part, page) => {
      if (!v || !v.active) return { left: { nodes: [ui.empty("briefcase", tr({ en: "No active career", ru: "Нет карьеры", de: "Keine Karriere" }), "")] } };

      if (part === "contracts") {
        return {
          left: {
            title: tr({ en: "Contract Clauses & Loans", ru: "Контракты и Аренда", de: "Verträge & Leihe" }),
            nodes: [
              ui.panel(
                !v.hasClub ? tr({ en: "Free Agent — No Active Org Contract", ru: "Свободный агент — нет контракта", de: "Kein Club-Vertrag" }) : v.jailed ? tr({ en: "CONTRACT JAIL ACTIVE", ru: "КОНТРАКТНАЯ ТЮРЬМА", de: "CONTRACT JAIL" }) : tr({ en: "Active Clauses", ru: "Пункты контракта", de: "Vertragsklauseln" }),
                !v.hasClub
                  ? [ui.line(tr({ en: "Sign with a Pro Club to negotiate buyout clauses, Missed-LAN exit clauses, and 1-split loans.", ru: "Подпиши контракт с про-клубом, чтобы настраивать выкуп, клаусулы и аренду.", de: "Unterschreibe bei einem Pro-Club für Vertragsklauseln." }), "dim")]
                  : [
                      ui.kv([
                        [tr({ en: "Buyout", ru: "Сумма выкупа", de: "Ablöse" }), v.clauses ? `$${Number(v.clauses.buyout).toLocaleString("en-US")}` : "—"],
                        [tr({ en: "Prize Split", ru: "Доля призовых", de: "Preisgeld-Anteil" }), v.clauses ? `${v.clauses.prizeSplit}%` : "90%"],
                        [tr({ en: "Missed-LAN Exit", ru: "Уход без LAN", de: "LAN-Ausstieg" }), v.clauses?.missedLanExit ? "ON" : "OFF", v.clauses?.missedLanExit ? "good" : ""],
                        [tr({ en: "Loan Status", ru: "Аренда", de: "Leihe" }), v.loan ? `${v.loan.toTeamName} (${v.loan.until})` : "—"],
                      ]),
                      ui.row({
                        key: "ig-ops/c-lan",
                        first: true,
                        title: tr({ en: "Toggle Missed-LAN Exit Clause", ru: "Переключить клаусулу невыхода на LAN", de: "LAN-Ausstiegsklausel umschalten" }),
                        sub: tr({ en: "Allows free exit if your org misses a Major", ru: "Позволяет уйти свободно при пропуске Мейджора", de: "Freier Ausstieg bei verpasstem Major" }),
                        side: v.clauses?.missedLanExit ? "ON" : "OFF",
                        run: () => igAct(page, "clauses", { missedLanExit: !v.clauses?.missedLanExit }, { en: "Contract clause updated!", ru: "Клаусула обновлена!", de: "Klausel aktualisiert!" }),
                      }),
                      ui.row({
                        key: "ig-ops/loan",
                        title: tr({ en: "Request 1-Split Loan", ru: "Запросить аренду на 1 сплит", de: "1-Split-Leihe anfragen" }),
                        sub: tr({ en: "Stay sharp on another roster with optional buyout", ru: "Игровая практика в другом клубе с правом выкупа", de: "Spielpraxis bei anderem Club" }),
                        side: v.loan ? "ACTIVE" : "LOAN",
                        off: !!v.loan || v.careerMode === "manager",
                        run: () => igAct(page, "loan", {}, (r) => ({ en: `Loan move to ${r?.loan?.toTeamName || "club"} completed!`, ru: `Аренда в ${r?.loan?.toTeamName || "клуб"} оформлена!`, de: "Leihe abgeschlossen!" })),
                      }),
                      v.jailed
                        ? ui.row({
                            key: "ig-ops/jail",
                            title: tr({ en: "Escape Contract Jail (Insider Campaign)", ru: "Побег из тюрьмы (через инсайдера)", de: "Ausbruch (Insider)" }),
                            sub: tr({ en: "Leak buyout pressure via insiders to slash buyout", ru: "Давление через инсайдеров снижает выкуп", de: "Senkt Ablöse über Insider" }),
                            side: "ESCAPE",
                            run: () => igAct(page, "escapeJail", { route: "insider" }, { en: "Buyout slashed via insider campaign!", ru: "Выкуп снижен через инсайдеров!", de: "Ablöse gesenkt!" }),
                          })
                        : null,
                    ]
              ),
            ],
          },
          right: {
            title: tr({ en: "LAN Bootcamp & Foreign Ranked", ru: "Буткемп и Зарубежный Ranked", de: "LAN-Bootcamp & Ranked" }),
            nodes: [
              ui.panel(
                tr({ en: "International Server Switch", ru: "Переключение сервера Ranked", de: "Ranked-Server-Wechsel" }),
                !v.hasClub
                  ? [ui.line(tr({ en: "Requires an active Pro Club contract to organize international LAN bootcamps.", ru: "Для вылета на международный LAN-буткемп нужен контракт с про-клубом.", de: "Pro-Club-Vertrag erforderlich für LAN-Bootcamps." }), "dim")]
                  : [
                      ui.kv([
                        [tr({ en: "Active Bootcamp", ru: "Активный буткемп", de: "Bootcamp" }), v.bootcamp ? v.bootcamp.lanName : tr({ en: "None", ru: "Нет", de: "Keines" })],
                        [tr({ en: "Ranked Queue Region", ru: "Регион Ranked", de: "Ranked-Region" }), v.bootcamp ? v.bootcamp.hostRegion.toUpperCase() : "HOME", v.bootcamp ? "good" : ""],
                        [tr({ en: "Jetlag", ru: "Джетлаг", de: "Jetlag" }), v.bootcamp?.jetlagUntil ? `${tr({ en: "until", ru: "до", de: "bis" })} ${v.bootcamp.jetlagUntil}` : tr({ en: "Clear", ru: "Нет", de: "Frei" })],
                      ]),
                      ui.row({ key: "ig-ops/boot-na", title: tr({ en: "Fly Early: NA Major Bootcamp", ru: "Вылет на буткемп: NA Мейджор", de: "Bootcamp: NA Major" }), sub: tr({ en: "10-day early arrival + switches Ranked to NA server", ru: "Ранний прилёт за 10 дней + Ranked на NA сервере", de: "10 Tage früh + NA Ranked Server" }), side: "NA", run: () => igAct(page, "bootcamp", { lanName: "NA Major", hostRegion: "na", copay: true }, { en: "NA Bootcamp & NA Ranked active!", ru: "NA буткемп и NA сервер Ranked активны!", de: "NA Bootcamp aktiv!" }) }),
                      ui.row({ key: "ig-ops/boot-eu", title: tr({ en: "Fly Early: EU Major Bootcamp", ru: "Вылет на буткемп: EU Мейджор", de: "Bootcamp: EU Major" }), sub: tr({ en: "10-day early arrival + switches Ranked to EU server", ru: "Ранний прилёт за 10 дней + Ranked на EU сервере", de: "10 Tage früh + EU Ranked Server" }), side: "EU", run: () => igAct(page, "bootcamp", { lanName: "EU Major", hostRegion: "eu", copay: true }, { en: "EU Bootcamp & EU Ranked active!", ru: "EU буткемп и EU сервер Ranked активны!", de: "EU Bootcamp aktiv!" }) }),
                      ui.row({ key: "ig-ops/boot-mena", title: tr({ en: "Fly Early: Riyadh EWC Bootcamp", ru: "Вылет на буткемп: Эр-Рияд EWC", de: "Bootcamp: Riyadh EWC" }), sub: tr({ en: "10-day early arrival + switches Ranked to MENA server", ru: "Ранний прилёт за 10 дней + Ranked на MENA сервере", de: "10 Tage früh + MENA Ranked Server" }), side: "MENA", run: () => igAct(page, "bootcamp", { lanName: "Riyadh EWC", hostRegion: "mena", copay: true }, { en: "MENA Bootcamp & MENA Ranked active!", ru: "MENA буткемп и MENA Ranked активны!", de: "MENA Bootcamp aktiv!" }) }),
                    ]
              ),
            ],
          },
        };
      }

      if (part === "backstage") {
        return {
          left: {
            title: tr({ en: "Teamhouse vs Home Living", ru: "Тимхаус vs Удалёнка", de: "Teamhaus vs Zuhause" }),
            nodes: [
              ui.panel(
                v.hasClub ? `${tr({ en: "Mode", ru: "Режим", de: "Modus" })}: ${v.housingMode.toUpperCase()}` : tr({ en: "Free Agent — Playing From Home", ru: "Свободный агент — игра из дома", de: "Free Agent – Zuhause" }),
                !v.hasClub
                  ? [ui.line(tr({ en: "Sign with a Pro Club to unlock Org Teamhouse living, shared-house bonding & synced locker-room drama.", ru: "Подпиши контракт с про-клубом, чтобы переехать в командный Тимхаус и разблокировать живые события с тиммейтами.", de: "Club-Vertrag erforderlich für das Org-Teamhaus." }), "dim")]
                  : v.activeHouseEvent
                    ? [
                        ui.line(tr(v.activeHouseEvent.title), "g-warn"),
                        ui.line(tr(v.activeHouseEvent.body, { mate: v.activeHouseEvent.mateName, other: v.activeHouseEvent.otherName || "" }), "dim"),
                        ...v.activeHouseEvent.choices.map((c, i) =>
                          ui.row({
                            key: `ig-ops/th/${c.id}`,
                            first: i === 0,
                            title: tr(c.label),
                            sub: tr({ en: "Syncs to Discord & match bots", ru: "Синхронизируется в Discord и боты", de: "Synchronisiert mit Chats & Bots" }),
                            side: c.conflict ? "DRAMA" : "PICK",
                            run: () => igAct(page, "houseChoice", { choiceId: c.id }, { en: "Decision synced across Discord!", ru: "Решение синхронизировано во все чаты и боты!", de: "Entscheidung synchronisiert!" }),
                          })
                        ),
                      ]
                    : [
                        ui.line(tr({ en: "Teamhouse grows synergy faster but sparks living conflicts synced across every chat.", ru: "Тимхаус ускоряет синергию, но рождает бытовые конфликты с синхронизацией во все чаты.", de: "Teamhaus stärkt Synergie, birgt aber Konflikte." }), "dim"),
                        ui.row({ key: "ig-ops/mode-th", first: true, title: tr({ en: "Move into Teamhouse", ru: "Переехать в Тимхаус", de: "Ins Teamhaus ziehen" }), side: v.housingMode === "teamhouse" ? "ACTIVE" : "SET", on: v.housingMode === "teamhouse", run: () => igAct(page, "housing", { mode: "teamhouse" }, { en: "Moved into Org Teamhouse!", ru: "Переезд в клубный Тимхаус оформлен!", de: "Teamhaus aktiv!" }) }),
                        ui.row({ key: "ig-ops/mode-home", title: tr({ en: "Play From Home", ru: "Играть из дома", de: "Von Zuhause spielen" }), side: v.housingMode === "home" ? "ACTIVE" : "SET", on: v.housingMode === "home", run: () => igAct(page, "housing", { mode: "home" }, { en: "Remote Home living enabled!", ru: "Режим из дома включён!", de: "Zuhause aktiv!" }) }),
                      ]
              ),
            ],
          },
          right: {
            title: tr({ en: "Derbies, Secret Tryouts & Org Crisis", ru: "Дерби, Тайные трайауты и Кризис", de: "Derbys, Tryouts & Krise" }),
            nodes: [
              ui.panel(
                tr({ en: "Backstage Operations", ru: "Закулисье про-сцены", de: "Backstage" }),
                ui.kv([
                  [tr({ en: "Org Status", ru: "Статус орги", de: "Org-Status" }), v.hasClub ? (v.orgCrisis ? v.orgCrisis.stage.toUpperCase() : "STABLE") : "FREE AGENT", v.orgCrisis ? "bad" : "good"],
                  [tr({ en: "Silly Season Chains", ru: "Домино-цепочки", de: "Domino-Ketten" }), String(v.dominoes.length)],
                ]),
                ...v.derbies.slice(0, 3).map((db) => ui.line(`Derby vs ${db.name}: ${db.heat}/100 (${db.tier})`, db.tier === "mega_derby" ? "g-down" : "g-warn")),
                ui.row({
                  key: "ig-ops/secret-try",
                  title: tr({ en: "Run Secret Tryout (Risky!)", ru: "Тайный трайаут в др. оргу (Риск!)", de: "Geheimes Tryout (Risiko!)" }),
                  sub: v.hasClub ? tr({ en: "Clean = +18 target org interest · Leaked = -28 squad chem & fine!", ru: "Чисто = +18 интереса орги · Слив = -28 химии и штраф!", de: "Sauber: +18 Interesse · Leak: -28 Chemie!" }) : tr({ en: "Requires an active Pro Club contract", ru: "Доступно только с контрактом в про-клубе", de: "Pro-Club-Vertrag erforderlich" }),
                  side: v.hasClub ? "RISK" : tr({ en: "CLUB", ru: "КЛУБ", de: "CLUB" }),
                  off: !v.hasClub,
                  run: () => igAct(page, "secretTryout", {}, (r) => (r?.leaked ? { en: `LEAKED! Tryout with ${r.target} exposed (-28 squad chem)!`, ru: `СЛИВ! Трайаут с ${r.target} вскрылся (-28 химии)!`, de: "Geleaked!" } : { en: `Clean secret tryout with ${r?.target}! +18 club interest.`, ru: `Чистый тайный трайаут с ${r?.target}! +18 к интересу клуба.`, de: "Sauberes Tryout!" })),
                }),
                v.orgCrisis && v.orgCrisis.stage === "delayed"
                  ? [
                      ui.row({ key: "ig-ops/orgless", title: tr({ en: "Walk Out → Orgless Stack", ru: "Уйти трио в Orgless-стак", de: "Orgless-Stack gründen" }), sub: tr({ en: "Keep your RLCS slot as an independent stack", ru: "Сохранить слот RLCS как независимый стак", de: "RLCS-Slot behalten" }), side: "WALK OUT", run: () => igAct(page, "orgCrisis", { choice: "orgless" }, { en: "Orgless stack formed!", ru: "Orgless-стак создан!", de: "Orgless-Stack gegründet!" }) }),
                      ui.row({ key: "ig-ops/sue", title: tr({ en: "Sue Org (Recover Wages)", ru: "Подать в суд (вернуть ЗП)", de: "Org verklagen" }), sub: tr({ en: "Legally recover delayed salary", ru: "Отсудить задержанную зарплату", de: "Gehalt einklagen" }), side: "SUE", run: () => igAct(page, "orgCrisis", { choice: "sue" }, (r) => ({ en: `Recovered $${Number(r?.recovery || 0).toLocaleString("en-US")} in wages!`, ru: `Отсужено $${Number(r?.recovery || 0).toLocaleString("en-US")} долгов по ЗП!`, de: "Gehalt eingeklagt!" })) }),
                      ui.row({ key: "ig-ops/endure", title: tr({ en: "Endure Delay", ru: "Перетерпеть задержку", de: "Aussitzen" }), sub: tr({ en: "Wait for org stabilization", ru: "Подождать стабилизации клуба", de: "Abwarten" }), side: "WAIT", run: () => igAct(page, "orgCrisis", { choice: "endure" }, { en: "Endured delay.", ru: "Решили подождать выплату.", de: "Abgewartet." }) }),
                    ]
                  : null,
                v.urgentOffer && v.urgentOffer.status === "open"
                  ? [
                      ui.row({ key: "ig-ops/dom-acc", title: tr({ en: `Accept 72h Offer: ${v.urgentOffer.clubName}`, ru: `Принять 72ч оффер: ${v.urgentOffer.clubName}`, de: `72h-Angebot: ${v.urgentOffer.clubName}` }), sub: tr({ en: "Silly Season domino emergency slot", ru: "Срочный слот по эффекту домино", de: "Silly-Season Domino-Slot" }), side: "ACCEPT", run: () => igAct(page, "dominoDecision", { decision: "accept" }, { en: "Silly Season transfer complete!", ru: "Срочный трансфер оформлен!", de: "Transfer abgeschlossen!" }) }),
                      ui.row({ key: "ig-ops/dom-dec", title: tr({ en: "Decline 72h Offer", ru: "Отклонить 72ч оффер", de: "Ablehnen" }), side: "PASS", run: () => igAct(page, "dominoDecision", { decision: "decline" }, { en: "Offer declined.", ru: "Оффер отклонён.", de: "Abgelehnt." }) }),
                    ]
                  : null,
                v.emergencySub && v.emergencySub.status === "offer"
                  ? ui.row({ key: "ig-ops/esub-acc", title: tr({ en: `Emergency Sub: ${v.emergencySub.callingTeamName}`, ru: `Стендин за ${v.emergencySub.callingTeamName}`, de: `Notfall-Ersatz: ${v.emergencySub.callingTeamName}` }), sub: tr({ en: "Fill in for an ill pro on LAN", ru: "Заменить заболевшего игрока на LAN", de: "Für kranken Profi einspringen" }), side: "SUB IN", run: () => igAct(page, "emergencySubDecision", { decision: "accept" }, { en: "Emergency Sub run completed!", ru: "Выступление стендином завершено!", de: "Einsatz beendet!" }) })
                  : null
              ),
            ],
          },
        };
      }

      // Default part: Meta Era & Real Playable Team Scrims + Race Engineer Pit-Stop
      const scrimNodes = [];
      if (!v.hasScrimSquad) {
        scrimNodes.push(ui.line(tr({ en: "You have no team yet. Sign with a Pro Club or form a 3-player Road to Pro stack to invite clubs and play Bo3 scrims!", ru: "У тебя пока нет команды. Подпиши контракт с про-клубом или собери стак из 3 игроков в Road to Pro, чтобы звать команды и играть Bo3-скримы!", de: "Noch kein Team – tritt einem Club oder 3er-Stack bei für Scrims!" }), "g-warn"));
      } else if (v.activeScrim) {
        scrimNodes.push(
          ui.line(`${tr({ en: "Booked Bo3 Scrim", ru: "Назначен Bo3-скрим", de: "Gebuchter Scrim" })}: vs ${v.activeScrim.oppName} (${v.activeScrim.oppAvgOvr} OVR)`, "g-up"),
          ui.row({
            key: "ig-ops/scrim-rl",
            first: true,
            title: tr({ en: `Play Bo3 Scrim vs ${v.activeScrim.oppName} in Rocket League`, ru: `Сыграть Bo3-скрим против ${v.activeScrim.oppName} в RL`, de: `Scrim vs ${v.activeScrim.oppName} in RL spielen` }),
            sub: tr({ en: "Live 3v3 match + Chemistry & next-series tactical buff", ru: "Живой 3v3 матч + Химия и тактический бафф на серию", de: "Live 3v3 + Chemie & Taktik-Buff" }),
            side: "PLAY RL",
            run: () => igAct(page, "scrimPlay", { how: "rl" }, scrimPlayToast),
          }),
          ui.row({
            key: "ig-ops/scrim-sim",
            title: tr({ en: `Simulate Bo3 Scrim vs ${v.activeScrim.oppName}`, ru: `Симулировать Bo3-скрим против ${v.activeScrim.oppName}`, de: `Bo3-Scrim simulieren` }),
            sub: tr({ en: "Instant Bo3 scoreline + Chemistry & tactical buff", ru: "Мгновенный счёт Bo3 + Химия и бафф", de: "Sofortiges Bo3-Ergebnis" }),
            side: "SIM Bo3",
            run: () => igAct(page, "scrimPlay", { how: "sim" }, scrimPlayToast),
          })
        );
      } else {
        scrimNodes.push(ui.line(tr({ en: "1. Pick Focus → 2. Invite Club (they may accept or decline!) → 3. Play in RL or Sim Bo3.", ru: "1. Выбери фокус → 2. Позови команду (может отказать!) → 3. Сыграй в RL или симулируй Bo3.", de: "1. Fokus → 2. Team einladen → 3. In RL spielen oder simulieren." }), "dim"));
        for (let i = 0; i < v.scrimOptions.length; i++) {
          const sf = v.scrimOptions[i];
          scrimNodes.push(
            ui.row({
              key: `ig-ops/sf/${sf.id}`,
              first: i === 0,
              title: `${tr({ en: "Focus", ru: "Фокус", de: "Fokus" })}: ${tr(sf.label)}`,
              sub: `+${sf.ratingBonus} OVR ${tr({ en: "next series", ru: "на серию", de: "nächste Serie" })} · +${sf.chemBonus} Chem`,
              side: selectedFocus === sf.id ? tr({ en: "PICKED", ru: "ВЫБРАНО", de: "GEWÄHLT" }) : tr({ en: "USE", ru: "ВЫБРАТЬ", de: "NEHMEN" }),
              on: selectedFocus === sf.id,
              run: () => { selectedFocus = sf.id; page.draw(); },
            })
          );
        }
        for (const t of (v.scrimTargets || []).slice(0, 5)) {
          scrimNodes.push(
            ui.row({
              key: `ig-ops/inv/${t.teamId}`,
              title: `${tr({ en: "Invite", ru: "Позвать", de: "Einladen" })}: ${t.name} (${t.avgOvr} OVR)`,
              sub: `${t.region} · ${tr({ en: "Accept chance", ru: "Шанс согласия", de: "Chance" })}: ${t.acceptChance}%`,
              side: t.acceptChance > 0 ? tr({ en: "INVITE", ru: "ПОЗВАТЬ", de: "EINLADEN" }) : "TOO HIGH",
              run: () => igAct(page, "scrimInvite", { oppTeamId: t.teamId, focus: selectedFocus }, { en: `${t.name} accepted! Ready to play Bo3 scrim.`, ru: `${t.name} приняли вызов! Можно играть Bo3-скрим.`, de: `${t.name} hat akzeptiert!` }),
            })
          );
        }
      }
      for (const hItem of (v.scrimHistory || []).slice(0, 2)) {
        scrimNodes.push(ui.line(`${hItem.date}: ${hItem.won ? "W" : "L"} ${hItem.score} vs ${hItem.oppName} (+${hItem.chemGain} Chem)`, hItem.won ? "g-up" : "dim"));
      }

      return {
        left: {
          title: tr({ en: "RLCS Meta Era & Team Scrims", ru: "Мета-эпоха и Командные скримы", de: "Meta-Ära & Scrims" }),
          nodes: [
            ui.scroll(
              "ig-ops/scrims",
              ui.panel(
                null,
                h("div", { class: "pco-era-banner" }, h("div", null, h("b", null, tr(v.era.label)), h("small", null, tr({ en: "Aligned playstyles gain +1.5 OVR & higher market value this season.", ru: "Подходящие плейстайлы получают +1.5 OVR и цену в этом сезоне.", de: "Passende Spielstile erhalten +1.5 OVR." }))), h("span", { class: "g-tag" }, tr({ en: "ERA", ru: "ЭРА", de: "ÄRA" }))),
                ...scrimNodes
              )
            ),
          ],
        },
        right: {
          title: tr({ en: "Race Engineer Pit-Stop", ru: "Гоночный инженер между картами", de: "Renningenieur" }),
          nodes: [
            ui.panel(
              tr({ en: "Live Bot Teammate Directives", ru: "Тактика ботов на следующую карту", de: "Taktik für nächste Karte" }),
              !v.hasClub
                ? [ui.line(tr({ en: "Sign with a Pro Club to issue live tactical adjustments to your bot teammates between Bo5/Bo7 maps.", ru: "Подпиши контракт с клубом, чтобы давать живые тактические директивы ботам-тиммейтам между картами Bo5/Bo7.", de: "Club-Vertrag erforderlich für Bot-Anweisungen." }), "dim")]
                : [
                    h("div", { class: "pco-radio" }, `RADIO // ${v.pitstop?.findings?.length ? tr(v.pitstop.findings[0]) : tr({ en: "PIT WALL ONLINE — SEND BOT DIRECTIVE FOR NEXT MAP", ru: "ПИТ-УОЛЛ НА СВЯЗИ — ВЫБЕРИ ДИРЕКТИВУ БОТАМ", de: "BOXENFUNK BEREIT — TAKTIK FÜR NÄCHSTE KARTE" })}`),
                    ...v.directives.map((dir) =>
                      ui.row({
                        key: `ig-ops/pit/${dir.id}`,
                        title: tr(dir.label),
                        side: v.pitstop?.chosen === dir.id ? tr({ en: "ACTIVE", ru: "АКТИВНО", de: "AKTIV" }) : tr({ en: "SEND", ru: "ОТПРАВИТЬ", de: "SENDEN" }),
                        on: v.pitstop?.chosen === dir.id,
                        run: () => igAct(page, "pitstop", { directive: dir.id }, { en: "Directive sent to bots for next map!", ru: "Директива передана ботам!", de: "Anweisung aktiv!" }),
                      })
                    ),
                  ]
            ),
          ],
        },
      };
    },
  }));
};
