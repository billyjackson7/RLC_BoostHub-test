// @ts-check
"use strict";

const fs = require("fs");
const path = require("path");
const M = require("./model");
const F = require("./festival");

const HEATSEEKER_SCRIPT = path.join(__dirname, "..", "ranked-tournaments", "rlbot", "heatseeker_match.py");

/**
 * legacy-pro-arc (main process):
 * #29 UFC Hype Cycle, #32 Public Guarantee, #33 Live GOAT Index & Legend Overtakes,
 * #36 Playstyle Synergy Matrix & 3-week Retraining, #37 Declinable Off-Season Festivals,
 * #38* Scene Influence & Ranked Bot Preset Adoption, #40* School/Uni (Chemistry & Schedule),
 * #42 The Last Dance & Post-Career, #43 Unretirement (1-tournament or full comeback).
 */
module.exports = function activate(ctx) {
  /** the user as a player; null for a manager, whose career has a hidden player "You" as well */
  const me = (/** @type {any} */ s) => (ctx.career.isPlayer(s) ? ctx.career.player(s) : null);
  const store = ctx.store.define({
    version: 1,
    defaults: () => ({
      hype: null, // { oppId, oppName, meter: 0..100, step: 0..3, usedCocky: false, active: true }
      guarantee: null, // { id, date, status: "active"|"won"|"failed", label }
      overtakenLegends: [],
      goatComebackBonus: 0,
      goatComebackPenalty: 0,
      retraining: null, // { targetStyle, startDate, endDate, done? }
      festivalInvite: null, // { id, date, status: "pending"|"accepted"|"declined" }
      settingsPublishedDate: null,
      school: { examActive: false, examUntil: null, homeschool: false, lanBlockedByParents: false, lastExamDate: null },
      lastDance: { active: false, announcedSeason: null, completed: false, postCareer: null }, // postCareer: "coach"|"co_owner"|"streamer"|"retired"
      unretirementOffer: null, // { fromClubId, fromClubName, fromMateName, kind: "one_tournament"|"full_comeback", date }
      comebacks: 0,
    }),
  });

  /** only a creator (plugin "creator-path"): no club calls them back */
  const creatorOnly = (/** @type {any} */ s) => ctx.services.has("creator-path") && ctx.services.get("creator-path").only?.(s) === true;
  const sync = () => {
    try { return ctx.services.get("career-sync"); } catch { return null; }
  };
  const tr = (/** @type {any} */ e, /** @type {any} */ v) => (sync() ? sync().tr(e, v) : typeof e === "string" ? e : (e?.en || ""));
  const setting = (/** @type {string} */ k, /** @type {any} */ s) => {
    try { return ctx.settings.get(k, s); } catch { return true; }
  };
  const addDays = (/** @type {string} */ d, /** @type {number} */ n) => (sync() ? sync().model.addDays(d, n) : d);
  const daysBetween = (/** @type {string} */ a, /** @type {string} */ b) => (sync() ? sync().model.daysBetween(a, b) : 999);
  const cleanHandle = (/** @type {string} */ s) => String(s || "pro").toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9_]/g, "") || "pro";
  function pickVariant(/** @type {any} */ d, /** @type {string} */ key, /** @type {any[]} */ pool, /** @type {any} */ state) {
    if (!d.usedPosts || typeof d.usedPosts !== "object") d.usedPosts = {};
    const lastIdx = Number(d.usedPosts[key] ?? -1);
    const rand = ctx.career.rand(`lpa-post:${key}:${state?.currentDate || ""}:${(state?.social?.posts || []).length}:${lastIdx}`);
    let idx = Math.floor(rand() * pool.length);
    if (pool.length > 1 && idx === lastIdx) idx = (idx + 1) % pool.length;
    d.usedPosts[key] = idx;
    return pool[idx];
  }
  const HYPE_LINES = {
    cocky_trash: [
      { en: "4-0 sweep incoming vs {opp}. Don't even bother warming up.", ru: "4-0 против {opp} без шансов. Можешь даже не заходить на разминку.", de: "4:0 Sweep gegen {opp}. Spar dir das Aufwärmen." },
      { en: "Watching {opp}'s replays right now and honestly I'm sleeping. Easy work next series.", ru: "Посмотрел реплеи {opp} — чуть не уснул. Лёгкая прогулка в следующей серии.", de: "Schaue gerade Replays von {opp} – leichtes Spiel." },
      { en: "{opp} talks a lot for someone who folds every Game 5. See you on stream.", ru: "{opp} много говорит для игрока, который плывёт в каждом Game 5. Увидимся на трансляции.", de: "{opp} redet viel für jemanden, der in Spiel 5 einknickt." },
      { en: "Bookmark this: {opp} isn't taking a single game off us this week.", ru: "Скриньте: {opp} не возьмёт у нас ни одной карты на этой неделе.", de: "Merkt euch das: {opp} holt keine einzige Map gegen uns." },
      { en: "Everyone hyping {opp} up like we didn't already figure them out in scrims lol.", ru: "Все так хайпят {opp}, будто мы их ещё на праках полностью не прочитали.", de: "Alle hypen {opp}, dabei haben wir sie längst durchschaut." },
      { en: "Hope {opp} brought extra tissues to the lobby. It's gonna get ugly fast.", ru: "Надеюсь, {opp} подготовился — серия закончится быстрее, чем все думают.", de: "Hoffe {opp} ist bereit – das wird schnell vorbei sein." },
      { en: "Main stage pressure hits different. Let's see if {opp} actually shows up.", ru: "На большой сцене всё иначе. Посмотрим, приедет ли {opp} вообще на матч.", de: "Mal sehen, ob {opp} auf der grossen Bühne wirklich auftaucht." },
      { en: "Levels to this game. {opp} is about to find out the hard way.", ru: "В этой игре есть уровни. Скоро {opp} почувствует разницу на себе.", de: "Es gibt Stufen in diesem Spiel – {opp} merkt es bald." },
      { en: "Free highlights loading against {opp}. Clippers, get ready.", ru: "Нарезки против {opp} уже загружаются. Клиперы, готовьте кнопки.", de: "Highlight-Material gegen {opp} lädt schon." },
      { en: "Not even sweating this matchup. {opp} plays the exact same rotation every game.", ru: "Вообще не парюсь перед матчем. У {opp} одна и та же ротация каждую игру.", de: "Kein Stress – {opp} spielt jedes Spiel dieselbe Rotation." },
      { en: "Tell {opp} to keep the warm seat ready in lowers.", ru: "Передайте {opp}, пусть заранее греет место в нижней сетке.", de: "Sag {opp}, er soll schon mal das Lower Bracket vorwärmen." },
      { en: "Zero chance {opp} keeps up with our pace right now. Not even close.", ru: "У {opp} ноль шансов выдержать наш темп сейчас. Даже близко не будет.", de: "Keine Chance, dass {opp} mit unserem Tempo mithält." },
    ],
    cold_killer: [
      { en: "No extra talk. See {opp} on the pitch.", ru: "Без лишних слов. Увидимся с {opp} на поле.", de: "Keine grossen Worte. Wir sehen uns auf dem Feld, {opp}." },
      { en: "Locked in. Letting the scoreboard speak against {opp}.", ru: "Максимальный фокус. Пусть за нас говорит табло против {opp}.", de: "Voll fokussiert. Das Scoreboard gegen {opp} spricht für sich." },
      { en: "Quiet week, heavy hours. Ready for {opp}.", ru: "Тихая неделя, куча часов в тренировке. К матчу с {opp} готов.", de: "Ruhige Woche, viele Stunden. Bereit für {opp}." },
      { en: "We know what {opp} wants to do. Just need to execute.", ru: "Мы знаем, как играет {opp}. Осталось просто сделать свою работу.", de: "Wir wissen, was {opp} vorhat. Jetzt nur noch umsetzen." },
      { en: "Head down, controller plugged in. {opp} is next.", ru: "Голова холодная, геймпад в руках. Следующий — {opp}.", de: "Kopf kühl, Controller bereit. {opp} ist der Nächste." },
      { en: "No tweets win series. See you at kickoff, {opp}.", ru: "Посты в Y матчи не выигрывают. До встречи на кикоффе, {opp}.", de: "Tweets gewinnen keine Serien. Bis zum Kickoff, {opp}." },
      { en: "Studied the film, fixed the small stuff. Looking forward to playing {opp}.", ru: "Разобрали реплеи, подчистили мелочи. Жду серию против {opp}.", de: "Replays analysiert, Details gefixt. Freue mich auf {opp}." },
      { en: "Every touch counts against {opp}. Staying ice cold.", ru: "Против {opp} решает каждое касание. Сохраняю ледяное спокойствие.", de: "Gegen {opp} zählt jeder Touch. Eiskalt bleiben." },
      { en: "No noise, just Rocket League. {opp}, bring your best.", ru: "Никакого шума, чистый Rocket League. {opp}, покажи максимум.", de: "Kein Lärm, nur Rocket League. {opp}, gib alles." },
      { en: "Dialed in all week for {opp}. Time to prove it.", ru: "Всю неделю настраивался на {opp}. Пора доказывать делом.", de: "Die ganze Woche auf {opp} vorbereitet. Zeit zu liefern." },
      { en: "Zero distractions. Just five minutes on the clock against {opp}.", ru: "Ноль отвлечений. Только пять минут на таймере против {opp}.", de: "Null Ablenkung – nur fünf Minuten gegen {opp}." },
      { en: "Respect the opponent, fear nobody. Ready for {opp}.", ru: "Уважай соперника, но не бойся никого. К {opp} готовы.", de: "Respekt vor jedem, Angst vor niemandem. Bereit für {opp}." },
    ],
    respectful: [
      { en: "Huge respect for {opp} — always pushes me to play sharper. Should be a banger series.", ru: "Огромное уважение {opp} — игры против него всегда заставляют играть чище. Должна быть пушка.", de: "Grosser Respekt an {opp} – wird sicher eine starke Serie." },
      { en: "{opp} has been grinding hard lately. Excited to share the pitch and give fans a show.", ru: "{opp} в последнее время в отличной форме. Рад сыграть и подарить фанатам крутую серию.", de: "{opp} ist stark in Form – freue mich auf das Duell für die Fans." },
      { en: "Matches against {opp} are always pure Rocket League. Good luck next series!", ru: "Матчи против {opp} — всегда чистый кайф от игры. Удачи в серии!", de: "Matches gegen {opp} sind immer purer Genuss. Viel Glück!" },
      { en: "Nothing but respect for {opp} and their squad. May the better team take it.", ru: "Только респект {opp} и их составу. Пусть победит сильнейший.", de: "Nichts als Respekt für {opp}. Möge das bessere Team gewinnen." },
      { en: "Grew up watching players like {opp} cook on LAN. Hyped to test myself against them.", ru: "Следил за игрой {opp} ещё давно — крутой шанс проверить себя против такого уровня.", de: "Freue mich riesig, mich mit {opp} zu messen." },
      { en: "Always learn something new playing {opp}. Fans are in for a close one.", ru: "После каждого матча против {opp} выносишь что-то новое. Серия будет плотной.", de: "Gegen {opp} lernt man immer dazu – wird knapp!" },
      { en: "Props to {opp} for the run they've been on. Let's make this one memorable.", ru: "Респект {opp} за последний отрезок. Давайте сделаем матч, который запомнят.", de: "Props an {opp} für den starken Lauf. Machen wir es unvergesslich." },
      { en: "Big fan of how {opp} reads the field. Gonna have to bring 100%.", ru: "Нравится, как {opp} читает поле. Придётся выложиться на все 100%.", de: "Stark, wie {opp} das Feld liest. Wir müssen 100 % geben." },
      { en: "Win or lose, playing {opp} makes everyone better. GLHF!", ru: "Победа или поражение — такие матчи против {opp} реально прокачивают. GLHF!", de: "Sieg oder Niederlage – gegen {opp} wird man besser. GLHF!" },
      { en: "Class act off the pitch, menace on it. Looking forward to facing {opp}.", ru: "Приятный чел вне игры и монстр на поле. Жду встречи с {opp}.", de: "Fair neben dem Feld, stark darauf. Freue mich auf {opp}." },
      { en: "Gotta give credit where it's due — {opp} has been clinical. Let's put on a classic.", ru: "Отдаю должное — {opp} сейчас невероятно стабилен. Подарим зрителям классику.", de: "Hut ab vor {opp} – liefern wir einen Klassiker." },
      { en: "Can't wait for this matchup vs {opp}. Hope it goes down to the wire for everyone watching.", ru: "Очень жду серию с {opp}. Надеюсь, зрители получат настоящий триллер!", de: "Kann das Match gegen {opp} kaum erwarten!" },
    ],
  };
  const GUARANTEE_LINES = [
    { en: "Calling my shot right now: {goal}. Hold me to it.", ru: "Говорю открыто прямо сейчас: {goal}. Запомните эти слова.", de: "Ich lege mich fest: {goal}. Merkt euch das." },
    { en: "Putting it on the timeline so there's no hiding later — {goal}.", ru: "Фиксирую в ленте, чтобы потом не слиться — {goal}.", de: "Hier schwarz auf weiss für die Timeline: {goal}." },
    { en: "Bookmark this post. {goal}. No excuses.", ru: "Сохраняйте пост. {goal}. Без отмазок.", de: "Speichert diesen Post. {goal}. Keine Ausreden." },
    { en: "I don't make promises lightly, so here's mine: {goal}.", ru: "Обещаниями не разбрасываюсь, но сейчас скажу прямо: {goal}.", de: "Ich verspreche nichts leichtfertig: {goal}." },
    { en: "Screenshot this and come back when it's over: {goal}.", ru: "Делайте скрин и возвращайтесь после матчей: {goal}.", de: "Screenshot machen und später wiederkommen: {goal}." },
    { en: "Going all-in publicly — {goal}. Let's see how this ages.", ru: "Ставлю всё на кон публично — {goal}. Посмотрим, как это состарится.", de: "All-in in der Öffentlichkeit: {goal}." },
    { en: "Time to back up the grind with results: {goal}.", ru: "Пора подкреплять слова результатом: {goal}.", de: "Zeit, dem Grind Ergebnisse folgen zu lassen: {goal}." },
    { en: "You heard it here first: {goal}. Watch this space.", ru: "Слышали здесь первыми: {goal}. Наблюдайте.", de: "Ihr habt es hier zuerst gehört: {goal}." },
    { en: "Setting the bar high on purpose — {goal}.", ru: "Сознательно ставлю планку высоко — {goal}.", de: "Ich setze die Messlatte bewusst hoch: {goal}." },
    { en: "Locking it in for everyone watching: {goal}.", ru: "Официально заявляю для всех, кто следит: {goal}.", de: "Offiziell für alle Zuschauer: {goal}." },
  ];
  const scaleOf = (/** @type {any} */ state) => {
    try {
      const rm = ctx.game.get("league", "realMoney");
      if (typeof rm === "function") return rm(state) ? 1 : 10;
    } catch {}
    return state && state.economy && state.economy !== "real" ? 10 : 1;
  };
  const squadOf = (/** @type {any} */ state, /** @type {boolean} */ excludeUser = false) => {
    const s = sync();
    if (s && typeof s.clubSquad === "function") return s.clubSquad(state, { excludeUser });
    if (!state || state.userTeamId == null || Number(state.userTeamId) < 0) return [];
    const u = me(state);
    return (state.players || []).filter((/** @type {any} */ p) => p && !p.retired && p.teamId === state.userTeamId && (!excludeUser || !u || p.id !== u.id));
  };
  const VANILLA_STYLE_MAP = {
    bruiser: "aggressive",
    relentless: "aggressive",
    tiki_taka: "playmaker",
    anticipate: "positional",
    technical: "mechanical",
    trickster: "mechanical",
    boost_hungry: "boost-greedy",
    anchor: "defensive",
  };
  function canonicalStyleOf(/** @type {any} */ p, /** @type {any} */ state) {
    const raw = p?.playstyle || p?.style || (state?.playstyles && state.playstyles[p?.id]);
    const val = raw && typeof raw === "object" ? (raw.main || raw.id || "") : raw;
    if (val) {
      const k = String(val).toLowerCase();
      return VANILLA_STYLE_MAP[/** @type {keyof typeof VANILLA_STYLE_MAP} */ (k)] || k;
    }
    return "balanced";
  }

  function data(/** @type {any} */ state) {
    const s = state || ctx.game.state();
    if (!s) return null;
    const d = store.get(s);
    if (!Array.isArray(d.overtakenLegends)) d.overtakenLegends = [];
    if (!d.school) d.school = { examActive: false, examUntil: null, homeschool: false, lanBlockedByParents: false, lastExamDate: null };
    if (!d.lastDance) d.lastDance = { active: false, announcedSeason: null, completed: false, postCareer: null };
    return d;
  }

  function squadSynergy(/** @type {any} */ state) {
    const squad = squadOf(state, false).slice(0, 3);
    if (squad.length < 2) return M.evaluateTrioSynergy([]);
    const styles = squad.map((/** @type {any} */ p) => canonicalStyleOf(p, state));
    return M.evaluateTrioSynergy(styles);
  }

  // Rating modifier: Playstyle Synergy (#36) + Last Dance team buff (#42) — FA-safe & Manager-safe!
  ctx.career.modify(
    "rating",
    (player, state) => {
      const d = data(state);
      if (!d || !player || !state || state.kickoff) return 0;
      const myTeamId = state.userTeamId != null && Number(state.userTeamId) >= 0 ? Number(state.userTeamId) : -999;
      const onMySquad = player.teamId === myTeamId || (myTeamId === -999 && player.id === state.userPlayerId);
      if (!onMySquad) return 0;
      let delta = squadSynergy(state).ratingDelta;
      if (d.lastDance?.active && !d.lastDance.completed) delta += 1.5;
      return delta;
    },
    "Legacy & Playstyle Synergy"
  );

  // ------------------------------------------------------------------ #29 UFC-Style Hype Cycle
  function startHypeCycle(/** @type {any} */ state, /** @type {any} */ oppId, /** @type {string} */ oppName) {
    const d = data(state);
    if (!d) return { ok: false, error: "career" };
    d.hype = { oppId: oppId ?? null, oppName: oppName || "Rival", meter: 15, step: 0, usedCocky: false, active: true, date: state.currentDate };
    return { ok: true, hype: d.hype };
  }

  function advanceHypeStep(/** @type {any} */ state, /** @type {"cold_killer"|"cocky_trash"|"respectful"} */ styleId, /** @type {{ oppId?: any, oppName?: string, channel?: "y_post"|"press_conf"|"twitch_clip" }} */ opts = {}) {
    const u = me(state) || squadOf(state, false)[0];
    const d = data(state);
    const st = M.HYPE_STYLES[styleId];
    if (!u || !d || !st) return { ok: false, error: "invalid", message: tr({ en: "Invalid hype style.", ru: "Неверный стиль хайпа.", de: "Ungültiger Hype-Stil." }) };
    const isPlayer = !!me(state);
    if (isPlayer && !(u.teamId >= 0) && (Number(u.rating) || 50) < 72 && (Number(u.followers) || 0) < 5000) {
      return { ok: false, error: "not-eligible", message: tr({ en: "Nobody tunes in for trash talk from an unknown rookie — reach 72+ OVR, 5,000+ fans, or join a Pro Club.", ru: "Никому не интересен трэшток неизвестного новичка — подними 72+ OVR, 5 000+ фанов или вступи в про-клуб.", de: "Hype-Zyklus ab 72+ OVR, 5.000+ Fans oder Pro-Club." }) };
    }
    const today = state.currentDate || "2026-01-01";
    const channel = ["y_post", "press_conf", "twitch_clip"].includes(String(opts?.channel)) ? String(opts.channel) : "y_post";
    if (!d.hype || !d.hype.active) {
      const pickedOpp = opts?.oppId != null
        ? (state.players || []).find((/** @type {any} */ p) => p && String(p.id) === String(opts.oppId))
        : (state.players || []).filter((/** @type {any} */ p) => p && !p.retired && p.id !== u.id && p.teamId !== u.teamId).sort((a, b) => (Number(b.rating) || 60) - (Number(a.rating) || 60))[0];
      startHypeCycle(state, pickedOpp ? pickedOpp.id : null, opts?.oppName || (pickedOpp ? pickedOpp.name : "Rival"));
    } else if (opts?.oppId != null && d.hype.step === 0) {
      const pickedOpp = (state.players || []).find((/** @type {any} */ p) => p && String(p.id) === String(opts.oppId));
      if (pickedOpp) { d.hype.oppId = pickedOpp.id; d.hype.oppName = pickedOpp.name; }
    }
    if (d.hype.step >= 3) return { ok: false, error: "max-steps", message: tr({ en: "Hype maxed (3/3) — play your next match to settle the grudge!", ru: "Хайп на максимуме (3/3) — сыграй следующий матч, чтобы развязать дуэль!", de: "Hype voll (3/3) – spiele dein nächstes Match!" }) };
    if (d.hype.lastStepDate === today) {
      return {
        ok: false,
        error: "daily-cooldown",
        message: tr({
          en: "You already hyped this matchup today — advance to tomorrow or play your match!",
          ru: "Ты уже делал заявление сегодня — перейди на следующий день или сыграй матч!",
          de: "Du hast heute bereits gehypt – warte bis morgen oder spiel dein Match!",
        }),
      };
    }
    const chBonus = channel === "twitch_clip" ? 8 : channel === "press_conf" ? 5 : 0;
    d.hype.step++;
    d.hype.lastStepDate = today;
    d.hype.channel = channel;
    d.hype.meter = M.clamp(d.hype.meter + st.hypeAdd + chBonus, 0, 100);
    if (st.backfire || (channel === "twitch_clip" && styleId === "cocky_trash")) d.hype.usedCocky = true;
    if (d.hype.oppId != null) ctx.career.relate(d.hype.oppId, u.id, st.relDelta + (channel === "twitch_clip" && st.relDelta < 0 ? -3 : 0), `hype:${styleId}`);
    const pool = HYPE_LINES[/** @type {keyof typeof HYPE_LINES} */ (styleId)] || HYPE_LINES.cold_killer;
    const picked = pickVariant(d, `hype:${styleId}`, pool, state);
    const chTag = channel === "press_conf" ? "[PRESS] " : channel === "twitch_clip" ? "[CLIP] " : "";
    ctx.career.post({
      name: u.name,
      handle: cleanHandle(u.name),
      mine: true,
      text: `${chTag}${tr(picked, { opp: d.hype.oppName })}`,
    }, state);
    // Teammate Discord reaction on spicy trash talk!
    const mate0 = squadOf(state, true)[0];
    if (mate0 && styleId === "cocky_trash" && sync()) {
      sync().pushDirectMessage(state, mate0, {
        en: `Bro you really called out ${d.hype.oppName} like that 😂 alright we HAVE to win this series now`,
        ru: `Бро ты реально так жёстко прошёлся по ${d.hype.oppName} 😂 ну теперь мы ОБЯЗАНЫ закрывать эту серию`,
        de: `Alter du hast ${d.hype.oppName} echt so herausgefordert 😂 jetzt MÜSSEN wir gewinnen`,
      });
    }
    // Occasional organic pro/fan reply when player is notable!
    const postId = state?.social?.posts?.[0]?.id;
    const ovr = Number(u.rating) || 55;
    const fol = Number(u.followers) || 0;
    const replyRand = ctx.career.rand(`hype-reply:${today}:${d.hype.step}:${styleId}`);
    if (postId != null && (ovr >= 74 || fol >= 12000) && replyRand() < 0.45) {
      const oppObj = d.hype.oppId != null ? (state.players || []).find((p) => p && p.id === d.hype.oppId) : null;
      if (oppObj && ovr >= 78 && replyRand() < 0.55) {
        const oppReplies = styleId === "cocky_trash"
          ? [
              { en: "Keep that same energy on the pitch bro 👀", ru: "Сохрани этот настрой до самого матча 👀", de: "Behalt diese Energie fürs Match 👀" },
              { en: "Saved. We'll see who's talking after Game 4.", ru: "Заскринил. Посмотрим, кто будет говорить после 4-й карты.", de: "Gespeichert. Wir sehen uns nach Spiel 4." },
              { en: "Bold words, respect for making it interesting at least 😂", ru: "Смело, хотя бы серию подогрел 😂", de: "Mutige Worte, immerhin wird's spannend 😂" },
            ]
          : styleId === "respectful"
            ? [
                { en: "Always respect back! Going to be a fun one 🤝", ru: "Взаимный респект! Будет крутая серия 🤝", de: "Respekt zurück! Wird eine starke Serie 🤝" },
                { en: "Appreciate it, GL next series!", ru: "Спасибо, удачи в серии!", de: "Danke, viel Glück in der Serie!" },
              ]
            : [
                { en: "Say less. See you in the lobby.", ru: "Договорились. Увидимся в лобби.", de: "Alles klar. Bis in der Lobby." },
                { en: "Locked in too. Let's run it.", ru: "Тоже настроен. Погнали.", de: "Bin auch bereit. Auf geht's." },
              ];
        ctx.career.post({
          kind: "player",
          authorId: oppObj.id,
          name: oppObj.name,
          handle: cleanHandle(oppObj.name),
          replyTo: postId,
          text: tr(pickVariant(d, `opp-reply:${styleId}`, oppReplies, state)),
        }, state);
      } else {
        const fanReplies = ovr < 72
          ? [
              { en: "Haha love the confidence kid, hope you actually pull it off 😂", ru: "Хаха, настрой у парня боевой 😂 надеюсь реально затащишь!", de: "Haha liebe das Selbstvertrauen, viel Glück 😂" },
              { en: "High hopes! Respect for putting yourself out there.", ru: "Высокие амбиции! Респект за смелость.", de: "Hohe Ziele – Respekt für den Mut!" },
            ]
          : [
              { en: "Oh this series is about to be absolute cinema 🍿", ru: "Эта серия будет абсолютным кино 🍿", de: "Diese Serie wird absolutes Kino 🍿" },
              { en: "Finally some real storyline energy in the scene!", ru: "Наконец-то настоящий сюжет и нерв на сцене!", de: "Endlich wieder echte Storylines in der Szene!" },
              { en: "Clipped and saved. Don't disappoint us!", ru: "Сохранил. Не подведи нас!", de: "Gespeichert – enttäusch uns nicht!" },
            ];
        ctx.career.post({
          kind: "fan",
          authorId: -1,
          viewer: true,
          name: "RLCS Fan Watch",
          handle: "rlcsfanwatch",
          replyTo: postId,
          text: tr(pickVariant(d, "fan-reply", fanReplies, state)),
        }, state);
      }
    }
    return { ok: true, hype: d.hype, multipliers: M.hypeMultipliers(d.hype.meter) };
  }

  function resolveHypeMatch(/** @type {any} */ state, /** @type {boolean} */ won) {
    const u = me(state);
    const d = data(state);
    if (!u || !d || !d.hype || !d.hype.active) return { ok: false, error: "none" };
    const mults = M.hypeMultipliers(d.hype.meter);
    const usedCocky = d.hype.usedCocky;
    const oppName = d.hype.oppName;
    const ovr = Number(u.rating) || 60;
    const fol = Number(u.followers) || 0;
    d.hype.active = false;
    if (won) {
      const gain = Math.round(M.scaleGuaranteeReward(3600, fol, ovr) * mults.followerMult);
      u.followers = fol + gain;
      ctx.career.nudge(u, { mind: 6 }, "hype-win");
      return { ok: true, won: true, followersGained: gain, mults };
    }
    if (usedCocky) {
      const isEstablished = ovr >= 76 || fol >= 25000;
      ctx.career.nudge(u, { mind: isEstablished ? -12 : -4 }, "humiliated-1v1");
      if (isEstablished && sync()) sync().addTag(state, { tag: "humiliated_1v1", scope: "team", days: 12, meta: { oppName } });
      ctx.career.post({
        name: "RLCS Clips",
        handle: "RLCSClips",
        text: tr(
          isEstablished
            ? {
                en: `Talked all that trash to ${oppName} and STILL lost 💀 Instant meme of the split.`,
                ru: `Наобещал 4-0 против ${oppName} и отлетел 💀 Главный мем сплита.`,
                de: `Grosse Töne gegen ${oppName} und trotzdem verloren 💀`,
              }
            : {
                en: `${u.name} talked bold before playing ${oppName} and took the L — honestly respect the confidence, keep grinding! 😅`,
                ru: `${u.name} смело зашёл на ${oppName}, но пока рановато — зато уверенность на уровне, уважаем! 😅`,
                de: `${u.name} hat mutig angesagt gegen ${oppName} – diesmal nicht gereicht, aber guter Ehrgeiz! 😅`,
              }
        ),
      }, state);
      return { ok: true, won: false, humiliated: isEstablished };
    }
    return { ok: true, won: false, humiliated: false };
  }

  // ------------------------------------------------------------------ Public Guarantee (Reach-Scaled Rewards & Realistic Rookie Tone!)
  function makeGuarantee(/** @type {any} */ state, /** @type {string} */ guaranteeId) {
    const u = me(state);
    const d = data(state);
    const def = M.GUARANTEES.find((g) => g.id === guaranteeId);
    if (!u || !d || !def) return { ok: false, error: "invalid" };
    if (def.clubRequired && !(u.teamId != null && Number(u.teamId) >= 0)) {
      return {
        ok: false,
        error: "no-club",
        message: tr({
          en: "Sign with a pro club first to make team or LAN guarantees. Free Agents can make 1v1 guarantees.",
          ru: "Подпиши контракт с клубом, чтобы давать командные/LAN-гарантии. Свободные агенты могут давать 1v1-гарантии.",
          de: "Für Team- oder LAN-Versprechen brauchst du erst einen Club-Vertrag.",
        }),
      };
    }
    if (d.guarantee && d.guarantee.status === "active") return { ok: false, error: "already-active", message: tr({ en: "You already have an active public guarantee.", ru: "У тебя уже есть активная публичная гарантия.", de: "Du hast bereits ein aktives Versprechen." }) };
    const ovr = Number(u.rating) || 55;
    const fol = Number(u.followers) || 0;
    const scaledFame = M.scaleGuaranteeReward(def.fameReward, fol, ovr);
    d.guarantee = { id: def.id, label: def.label, date: state.currentDate, status: "active", scaledFame };
    if (ovr >= 76 || fol >= 25000) {
      if (sync()) sync().addTag(state, { tag: "public_guarantee_active", scope: "global", days: 45, meta: { id: def.id } });
    }
    const line = pickVariant(d, "guarantee", GUARANTEE_LINES, state);
    ctx.career.post({
      name: u.name,
      handle: cleanHandle(u.name),
      mine: true,
      text: tr(line, { goal: tr(def.label) }),
    }, state);
    const postId = state?.social?.posts?.[0]?.id;
    if (postId != null && ovr < 74 && fol < 25000) {
      const cuteLines = [
        { en: "Haha love the confidence kid! Hope you actually pull it off 😄", ru: "Хаха, у парня высокие надежды 😄 удачи, вдруг реально затащит!", de: "Haha starke Einstellung – viel Glück dabei! 😄" },
        { en: "Dream big! Everyone starts somewhere, rooting for you.", ru: "Мечтать не вредно! Все с чего-то начинали, болеем за тебя.", de: "Gross träumen! Jeder fängt mal klein an." },
        { en: "Honestly respect putting that out there so early in your career 😂👏", ru: "Уважаю смелость на таком этапе карьеры 😂👏", de: "Respekt für den Mut so früh in der Karriere 😂👏" },
      ];
      ctx.career.post({
        kind: "fan",
        authorId: -1,
        viewer: true,
        name: "RL Community",
        handle: "rlcommunity",
        replyTo: postId,
        text: tr(pickVariant(d, "guar-cute", cuteLines, state)),
      }, state);
    }
    return { ok: true, guarantee: d.guarantee, scaledFame };
  }

  function resolveGuarantee(/** @type {any} */ state, /** @type {boolean} */ fulfilled) {
    const u = me(state);
    const d = data(state);
    if (!u || !d || !d.guarantee || d.guarantee.status !== "active") return { ok: false, error: "none" };
    const def = M.GUARANTEES.find((g) => g.id === d.guarantee.id) || M.GUARANTEES[0];
    const ovr = Number(u.rating) || 55;
    const fol = Number(u.followers) || 0;
    const isEstablished = ovr >= 76 || fol >= 25000;
    const reward = Number(d.guarantee.scaledFame) || M.scaleGuaranteeReward(def.fameReward, fol, ovr);
    d.guarantee.status = fulfilled ? "won" : "failed";
    if (sync()) sync().removeTag(state, "public_guarantee_active");
    if (fulfilled) {
      u.followers = fol + reward;
      if (u.teamId >= 0) ctx.career.relate(`coach:${u.teamId}`, u.id, def.trustReward, "guarantee-kept");
      ctx.career.remember({ type: "legacy:guarantee-kept", text: `${u.name} kept public guarantee: ${tr(def.label)}`, players: [u.id] });
    } else if (isEstablished) {
      if (u.teamId >= 0) ctx.career.relate(`coach:${u.teamId}`, u.id, def.failTrust || -7, "guarantee-failed");
      if (sync()) sync().addTag(state, { tag: "public_guarantee_failed", scope: "global", days: 25 });
    } else {
      ctx.career.post({
        kind: "fan",
        authorId: -1,
        viewer: true,
        name: "RL Community",
        handle: "rlcommunity",
        text: tr({
          en: `${u.name}'s bold guarantee didn't quite happen yet — still respect the ambition, next split will be better! 😄`,
          ru: `Смелое обещание ${u.name} пока не сбылось — но амбиции классные, в следующем сплите получится! 😄`,
          de: `${u.name}s mutiges Versprechen hat noch nicht geklappt – trotzdem starker Ehrgeiz! 😄`,
        }),
      }, state);
    }
    return { ok: true, fulfilled, followersGained: fulfilled ? reward : 0 };
  }

  // ------------------------------------------------------------------ Accurate Live GOAT Index (exact t.k title kinds, ALL players scanned, zero duplicates!)
  function countRealTitles(/** @type {any} */ state, /** @type {any} */ p) {
    const pTitles = Array.isArray(p?.titles) ? p.titles : [];
    const seen = new Set();
    let worlds = 0;
    let majors = 0;
    let regionals = 0;
    let worldsFinals = 0;
    let wheelDOr = 0;
    let ewcWc = 0;

    // 1) Parse real RL Career Hub player.titles entries by EXACT `t.k` (NEVER counting contender/elite appearances as wins!)
    for (const t of pTitles) {
      if (!t || typeof t !== "object") continue;
      const k = String(t.k || "").toLowerCase();
      const dedupKey = t.id ? `id:${t.id}` : `${k}:${t.y || ""}:${t.h || ""}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      if (k === "worlds_champion" || k === "world_champion") worlds++;
      else if (k === "major_champion" || k === "season_champion") majors++;
      else if (k === "regional_champion") regionals++;
      else if (k === "worlds_finalist" || k === "season_finalist") worldsFinals++;
      else if (k === "ewc_champion" || k === "world_cup_champion") ewcWc++;
      else if (k === "wheel_dor" || k === "worlds_mvp") wheelDOr++;
    }

    // 2) Also count earned Ranked Tournament & career awards from `titles` plugin (strictly excluding contender/elite!)
    const earned = state?.rlcCore?.plugins?.titles?.data?.earned?.[String(p?.id)] || [];
    let tourneyTitles = 0;
    for (const t of earned) {
      if (!t) continue;
      const s = `${t.code || ""} ${t.text || ""}`.toLowerCase();
      if (/contender|challenger|elite/.test(s)) continue;
      if (/tournament winner/.test(s)) tourneyTitles++;
      else if (/ewc.*champ|world cup.*champ/.test(s)) ewcWc++;
      else if (/wheel d.?or|ballon/.test(s)) wheelDOr++;
    }

    // 3) Check explicit numeric trophy fields (for custom saves/tests)
    worlds = Math.max(worlds, Number(p?.worldsTitles) || 0);
    majors = Math.max(majors, Number(p?.majorTitles) || 0);
    regionals = Math.max(regionals, Number(p?.regionalTitles) || 0);
    wheelDOr = Math.max(wheelDOr, Number(p?.wheelDOr) || 0);

    return { worlds, majors, wheelDOr, ewcWc, worldsFinals, regionals, tourneyTitles };
  }

  function resumeText(/** @type {{ worlds?: number, majors?: number, worldsFinals?: number, regionals?: number, wheelDOr?: number }} */ r) {
    const parts = [];
    if (r.worlds) parts.push(`${r.worlds}× Worlds`);
    if (r.majors) parts.push(`${r.majors}× Major`);
    if (r.wheelDOr) parts.push(`${r.wheelDOr}× MVP/Wheel`);
    if (r.worldsFinals) parts.push(`${r.worldsFinals}× Finals`);
    if (r.regionals) parts.push(`${r.regionals}× Reg`);
    return parts.length ? parts.join(" · ") : tr({ en: "Rising Challenger", ru: "Восходящий про", de: "Aufsteiger" });
  }

  function computeGoatBoard(/** @type {any} */ state) {
    const u = me(state) || squadOf(state, false).sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0))[0];
    const d = data(state);
    if (!u || !d) return { board: [], userEntry: null, nextLegend: null, rank: 0 };

    const tc = countRealTitles(state, u);
    const rkMmr = Number(state.rlcCore?.plugins?.ranked?.data?.me?.modes?.[2]?.peak) || Number(state.rlcCore?.plugins?.ranked?.data?.me?.modes?.[3]?.peak) || 0;
    const peakMmr = rkMmr || Math.max(1500, (Number(u.rating) || 60) * 23);
    const userScore = M.computeGoatScore({
      worlds: tc.worlds,
      majors: tc.majors,
      wheelDOr: tc.wheelDOr,
      ewcWc: tc.ewcWc,
      worldsFinals: tc.worldsFinals,
      regionals: tc.regionals + Math.floor(tc.tourneyTitles * 0.25),
      peakMmr,
      seasons: Number(state.season) || 1,
      mvps: Number(u.careerMvps || u.season?.mvps) || 0,
      comebackBonus: d.goatComebackBonus || 0,
      comebackPenalty: d.goatComebackPenalty || 0,
    });
    const userEntry = {
      id: `u:${u.id}`,
      name: u.name,
      score: userScore,
      resume: resumeText(tc),
      isUser: true,
    };

    // Merge historical baselines with ALL real career players (deduplicated by folded name, ZERO .slice(0, 6) cutoffs!)
    const byName = new Map();
    for (const leg of M.RLCS_LEGENDS) {
      byName.set(M.foldName(leg.name), {
        id: leg.id,
        name: leg.name,
        worlds: leg.worlds,
        majors: leg.majors,
        wheelDOr: leg.wheelDOr || 0,
        ewcWc: leg.ewcWc || 0,
        worldsFinals: leg.worldsFinals || 0,
        regionals: leg.regionals || 0,
        seasons: leg.seasons || 5,
        mvps: leg.mvps || 0,
        peakMmr: leg.peakMmr || 2100,
        score: leg.score,
        resume: resumeText(leg),
        isLegend: true,
      });
    }

    const userKey = M.foldName(u.name);
    for (const p of state.players || []) {
      if (!p || p.id === u.id) continue;
      const key = M.foldName(p.name);
      if (!key || key === userKey) continue;
      const ptc = countRealTitles(state, p);
      const hasNotable = p.rlcCoop || ptc.worlds > 0 || ptc.majors > 0 || ptc.regionals >= 2 || byName.has(key);
      if (!hasNotable) continue;
      const base = byName.get(key);
      const merged = {
        worlds: Math.max(base?.worlds || 0, ptc.worlds),
        majors: Math.max(base?.majors || 0, ptc.majors),
        wheelDOr: Math.max(base?.wheelDOr || 0, ptc.wheelDOr),
        ewcWc: Math.max(base?.ewcWc || 0, ptc.ewcWc),
        worldsFinals: Math.max(base?.worldsFinals || 0, ptc.worldsFinals),
        regionals: Math.max(base?.regionals || 0, ptc.regionals),
        seasons: Math.max(base?.seasons || 1, Number(state.season) || 1),
        peakMmr: Math.max(base?.peakMmr || 1600, Math.round((Number(p.rating) || 80) * 24)),
        mvps: Math.max(base?.mvps || 0, Number(p.careerMvps || p.season?.mvps) || 0),
      };
      byName.set(key, {
        id: base ? base.id : `ai:${p.id}`,
        name: p.rlcCoop ? `${p.name} (Co-op)` : (base ? base.name : p.name),
        ...merged,
        score: M.computeGoatScore(merged),
        resume: resumeText(merged),
        isLegend: !!base,
        isCoop: !!p.rlcCoop,
      });
    }

    const board = [...byName.values(), userEntry].sort((a, b) => b.score - a.score);
    const uIdx = board.findIndex((x) => x.isUser);
    const nextLegend = uIdx > 0 ? board[uIdx - 1] : null;

    // Detect newly overtaken legends (in Player career)
    if (ctx.career.isPlayer(state)) {
      for (const leg of M.RLCS_LEGENDS) {
        if (userScore > leg.score && !d.overtakenLegends.includes(leg.id)) {
          d.overtakenLegends.push(leg.id);
          ctx.career.post({
            name: leg.name,
            handle: cleanHandle(leg.name),
            text: tr({
              en: `Respect to ${u.name} for passing me on the all-time GOAT list (${userScore} pts). Keep pushing the standard! 🏆`,
              ru: `Респект ${u.name} — обогнал меня в рейтинге GOAT всех времён (${userScore} очков). Продолжай переписывать историю! 🏆`,
              de: `Respekt an ${u.name} für das Überholen in der GOAT-Liste (${userScore} Pkt)! 🏆`,
            }),
          }, state);
          ctx.career.remember({ type: "legacy:goat-overtake", text: `${u.name} passed ${leg.name} on the GOAT Index`, players: [u.id] });
        }
      }
    }
    return { board, userEntry, rank: uIdx + 1, nextLegend };
  }

  // ------------------------------------------------------------------ #36 Playstyle Retraining (Player + Manager star!)
  function startRetraining(/** @type {any} */ state, /** @type {string} */ targetStyle) {
    const u = me(state) || squadOf(state, false)[0];
    const d = data(state);
    if (!u || !d || !M.PLAYSTYLES.includes(targetStyle)) return { ok: false, error: "invalid", message: tr({ en: "Invalid playstyle.", ru: "Неверный плейстайл.", de: "Ungültiger Spielstil." }) };
    const start = state.currentDate || "2026-01-01";
    const end = addDays(start, 21);
    d.retraining = { targetPlayerId: u.id, targetStyle, startDate: start, endDate: end, done: false };
    return { ok: true, retraining: d.retraining };
  }

  // ------------------------------------------------------------------ Declinable Off-Season Festivals (Real Calendar + Playable in RL + Sim!)
  let festHooksOff = null;
  const festGhosts = new Map();

  function uninstallFestHooks() {
    if (festHooksOff) {
      for (const off of festHooksOff) { try { off(); } catch {} }
      festHooksOff = null;
    }
    festGhosts.clear();
  }

  function getOffSeasonStatus(/** @type {any} */ state) {
    const today = state?.currentDate || "2026-01-01";
    const events = Array.isArray(state?.events) ? state.events.filter((e) => e && e.startDate) : [];
    if (!events.length) {
      return { open: true, label: tr({ en: "Off-Season Window Open", ru: "Открыто окно межсезонья", de: "Off-Season-Fenster offen" }), nextEvent: null };
    }
    const activeEv = events.find((e) => e.startDate <= today && (!e.endDate || e.endDate >= today));
    if (activeEv) {
      return {
        open: false,
        reason: tr({ en: `Active RLCS Event: ${activeEv.name} (until ${activeEv.endDate || activeEv.startDate})`, ru: `Идёт турнир RLCS: ${activeEv.name} (до ${activeEv.endDate || activeEv.startDate})`, de: `Aktives RLCS-Event: ${activeEv.name}` }),
        nextEvent: activeEv.name,
      };
    }
    const upcoming = events.filter((e) => e.startDate > today).sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
    const nextEv = upcoming[0];
    if (!nextEv) {
      return { open: true, label: tr({ en: "Post-Worlds Off-Season Open", ru: "Межсезонье после Чемпионата Мира", de: "Off-Season nach Worlds" }), nextEvent: null };
    }
    const gap = daysBetween(today, nextEv.startDate);
    // Open during genuine Pre-Season / Split Break (>= 18 days until next RLCS event), CLOSED during active split!
    if (gap >= 18) {
      return {
        open: true,
        label: tr({ en: `Break Window Open (${gap}d until ${nextEv.name})`, ru: `Окно межсезонья (${gap} дн. до ${nextEv.name})`, de: `Pause offen (${gap}T bis ${nextEv.name})` }),
        nextEvent: nextEv.name,
      };
    }
    return {
      open: false,
      reason: tr({ en: `Active RLCS Split — ${nextEv.name} starts in ${gap}d. Festivals open during 18+ day breaks or after Worlds.`, ru: `Активный сплит RLCS — до ${nextEv.name} осталось ${gap} дн. Фестивали открываются в перерывах (18+ дн.) и после Worlds.`, de: `Aktiver Split – ${nextEv.name} in ${gap} Tagen.` }),
      nextEvent: nextEv.name,
    };
  }

  function festivalEligibility(/** @type {any} */ state, /** @type {any} */ fest) {
    const u = me(state);
    if (!u) return { eligible: true, reason: "" };
    const signed = u.teamId != null && Number(u.teamId) >= 0;
    const ovr = Number(u.rating) || 50;
    const fol = Number(u.followers) || 0;
    if (signed || ovr >= (fest.minOvr || 65) || fol >= (fest.minFollowers || 3000)) return { eligible: true, reason: "" };
    return {
      eligible: false,
      reason: tr({
        en: `Requires ${fest.minOvr}+ OVR, ${(fest.minFollowers || 0).toLocaleString("en-US")}+ fans, or a pro club contract`,
        ru: `Нужно ${fest.minOvr}+ OVR, ${(fest.minFollowers || 0).toLocaleString("en-US")}+ фанов или контракт с клубом`,
        de: `Erfordert ${fest.minOvr}+ OVR, ${(fest.minFollowers || 0).toLocaleString("en-US")}+ Fans oder Club-Vertrag`,
      }),
    };
  }

  /** for the page: whom one can ask and who waits on the other side, with their clubs */
  function festivalView(/** @type {any} */ state, /** @type {any} */ fest) {
    const who = festivalPeople(state, fest);
    const club = (/** @type {any} */ id) => { const t = (state.teams || []).find((/** @type {any} */ x) => x && x.id === id && !x.rlcFreeAgent); return t ? t.name : ""; };
    return {
      mates: who.mates.map((m) => ({ id: m.id, name: m.name, kind: m.kind, rating: m.rating, club: club(m.teamId) })),
      opponents: who.opponents.map((p) => ({ id: p.id, name: p.name, rating: Math.round(F.ratingOf(p)), club: club(p.teamId) })),
    };
  }

  function offerFestival(/** @type {any} */ state, /** @type {string} */ festivalId) {
    const d = data(state);
    const fest = festivalId ? M.FESTIVALS.find((f) => f.id === festivalId) : M.FESTIVALS[0];
    if (!d || !fest) return null;
    d.festivalInvite = { id: fest.id, label: fest.label, desc: fest.desc, prize: fest.prize, followers: fest.followers, date: state.currentDate, status: "pending" };
    return d.festivalInvite;
  }

  function settleFestivalResult(/** @type {any} */ state, /** @type {any} */ fest, /** @type {{ won: boolean, userGoals: number, oppGoals: number, how: "rl"|"sim" }} */ res) {
    const u = me(state);
    const d = data(state);
    if (!d || !fest) return { ok: false, error: "invalid" };
    const today = state.currentDate || "2026-01-01";
    const paEnacted = state?.rlcCore?.plugins?.["live-meta-politics"]?.data?.pa?.enactedLaws || [];
    const prizeMult = paEnacted.includes("broad_prizes") ? 1.15 : 1.0;
    const fullPrize = Math.round(fest.prize * scaleOf(state) * prizeMult);
    const prizeWon = res.won ? fullPrize : Math.round(fullPrize * 0.35);
    const followersWon = res.won ? fest.followers : Math.round(fest.followers * 0.45);

    d.lastFestivalPlayedDate = today;
    if (d.festivalInvite && d.festivalInvite.id === fest.id) d.festivalInvite.status = "accepted";
    d.lastFestivalResult = { id: fest.id, label: fest.label, date: today, won: res.won, score: `${res.userGoals}-${res.oppGoals}`, prizeWon, followersWon, how: res.how };

    ctx.career.money(prizeWon, `${tr(fest.label)} (${res.won ? "Winner" : "Appearance"})`, state);
    if (u) {
      u.followers = (Number(u.followers) || 0) + followersWon;
      ctx.career.nudge(u, { mind: res.won ? 7 : 3 }, `festival:${fest.id}`);
    }
    if (fest.charityGrantPoints) {
      const lp = (() => { try { return ctx.services.get("lifestyle-plus"); } catch { return null; } })();
      if (lp && typeof lp.addGrantPoints === "function") lp.addGrantPoints(state, fest.charityGrantPoints);
    }
    const actorName = u ? u.name : ((state.teams || []).find((t) => t && t.id === state.userTeamId)?.name || "Club");
    ctx.career.post({
      name: actorName,
      handle: cleanHandle(actorName),
      mine: !!u,
      text: tr(
        res.won
          ? { en: `Won the ${fest.label.en} (${res.userGoals}-${res.oppGoals})! +$${prizeWon.toLocaleString("en-US")} & +${followersWon.toLocaleString("en-US")} fans 🏆🔥`, ru: `Выиграл ${fest.label.ru} (${res.userGoals}-${res.oppGoals})! +$${prizeWon.toLocaleString("en-US")} и +${followersWon.toLocaleString("en-US")} фанов 🏆🔥`, de: `${fest.label.de} gewonnen (${res.userGoals}:${res.oppGoals})! +$${prizeWon.toLocaleString("en-US")} 🏆` }
          : { en: `Fun off-season run in ${fest.label.en} (${res.userGoals}-${res.oppGoals}) — +$${prizeWon.toLocaleString("en-US")} appearance & +${followersWon.toLocaleString("en-US")} fans!`, ru: `Отличный шоу-матч на ${fest.label.ru} (${res.userGoals}-${res.oppGoals}) — +$${prizeWon.toLocaleString("en-US")} и +${followersWon.toLocaleString("en-US")} фанов!`, de: `Starkes Off-Season-Event (${res.userGoals}:${res.oppGoals}) – +$${prizeWon.toLocaleString("en-US")}!` }
      ),
    }, state);
    if (res.won) {
      const lp = (() => { try { return ctx.services.get("lifestyle-plus"); } catch { return null; } })();
      if (lp && typeof lp.awardTrophy === "function") {
        lp.awardTrophy(state, { id: `fest:${fest.id}:${today}`, title: `${fest.label.en} Champion`, date: today, kind: "trophy" });
      }
    }
    return {
      ok: true,
      decision: "accepted",
      festival: fest,
      won: res.won,
      score: `${res.userGoals}-${res.oppGoals}`,
      prizeWon,
      followersWon,
      newBalance: Number(u ? state.wallet?.balance : (state.teams || []).find((t) => t && t.id === state.userTeamId)?.budget) || 0,
    };
  }

  let startedAt = 0;
  /** who can play it with the user, and against whom (festival.js) */
  function festivalPeople(/** @type {any} */ state, /** @type {any} */ fest) {
    let creators = [];
    try { creators = ctx.career.creators.list(); } catch {}
    return F.people(state, fest, { me: me(state) || squadOf(state, false)[0] || null, squad: squadOf(state, true), creators, rand: (what) => ctx.career.rand(what), last: data(state)?.lastFestivalPlayedDate });
  }
  function playFestival(/** @type {any} */ state, /** @type {{ offerId?: string, decision?: "accept"|"decline", how?: "rl"|"sim", mateId?: number }} */ q = {}) {
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    const d = data(state);
    if ((!u && !isMgr) || !d) return { ok: false, error: "career" };
    const today = state.currentDate || "2026-01-01";
    if (q.decision === "decline") {
      if (d.festivalInvite) d.festivalInvite.status = "declined";
      return { ok: true, decision: "declined" };
    }
    const festId = q.offerId || d.festivalInvite?.id;
    const fest = M.FESTIVALS.find((f) => f.id === festId);
    if (!fest) return { ok: false, error: "none", message: tr({ en: "Festival not found.", ru: "Фестиваль не найден.", de: "Festival nicht gefunden." }) };

    const off = getOffSeasonStatus(state);
    if (!off.open && !(d.festivalInvite && d.festivalInvite.status === "pending" && d.festivalInvite.id === fest.id)) {
      return { ok: false, error: "in-season", message: off.reason };
    }
    const elig = festivalEligibility(state, fest);
    if (!elig.eligible) return { ok: false, error: "not-eligible", message: elig.reason };
    if (d.lastFestivalPlayedDate && daysBetween(d.lastFestivalPlayedDate, today) < 30) {
      const wait = 30 - daysBetween(d.lastFestivalPlayedDate, today);
      return { ok: false, error: "cooldown", wait, message: tr({ en: `Next off-season festival available in ${wait} days.`, ru: `Следующий межсезонный фестиваль через ${wait} дн.`, de: `Nächstes Festival in ${wait} Tagen.` }) };
    }

    const how = q.how === "rl" && u ? "rl" : "sim";
    if (how === "rl") {
      const play = (() => { try { return ctx.game.get("main", "playMatch"); } catch { return null; } })();
      if (typeof play !== "function" || ctx.game.matchRunning()) {
        return { ok: false, error: "no-rl", message: tr({ en: "Rocket League launcher is busy or unavailable — use Simulate.", ru: "Запуск Rocket League недоступен — используй Симуляцию.", de: "Rocket League nicht verfügbar – nutze Simulieren." }) };
      }
      uninstallFestHooks();
      dropOpenFestival(state);
      const home = (state.teams || []).find((t) => t && t.id === (u.teamId >= 0 ? u.teamId : state.userTeamId)) || (state.teams || [])[0];
      const away = (state.teams || []).find((t) => t && t.id !== home?.id && !t.national && !t.duelSide) || home;
      if (!home) return { ok: false, error: "club" };
      const teamSize = fest.teamSize || 2;
      const who = festivalPeople(state, fest);
      const chosen = who.mates.find((m) => m.id === Number(q.mateId)) || who.mates[0];
      const [opp1, opp2] = who.opponents;
      if (teamSize >= 2 && (!chosen || !opp2)) return { ok: false, error: "nobody", message: tr({ en: "Nobody has time for it right now.", ru: "Сейчас ни у кого нет времени.", de: "Gerade hat niemand Zeit dafür." }) };
      const mate = (state.players || []).find((/** @type {any} */ p) => p && p.id === chosen.id) || F.asPlayer(chosen);
      if (chosen.kind === "creator") festGhosts.set(mate.id, mate);
      const fid = (Number(state.nextId) || 9000) + 1;
      state.nextId = fid + 1;
      const fx = {
        id: fid,
        kickoff: true,
        teamSize,
        lineups: { [home.id]: teamSize >= 2 ? [u.id, mate.id] : [u.id], [away.id]: teamSize >= 2 ? [opp1.id, opp2.id] : [opp1.id] },
        homeId: home.id,
        awayId: away.id,
        date: today,
        played: false,
        overtime: false,
        userPlayed: false,
        bestOf: 1,
        games: [],
        homeWins: 0,
        awayWins: 0,
        homeGoals: 0,
        awayGoals: 0,
        scorerIds: [],
        assistIds: [],
        stage: "ranked",
        mode: "ranked",
        round: 0,
        rlcFestival: { id: fest.id, heatseeker: !!fest.heatseeker, done: false },
        // what the scoreboard, the casters and the stream call it: the two clubs of the fixture only stand in
        rlcSide: { event: tr(fest.label), round: "", my: teamSize >= 2 ? `${u.name} & ${mate.name}` : u.name, opp: teamSize >= 2 ? `${opp1.name} & ${opp2.name}` : opp1.name, mine: teamSize >= 2 ? [u.name, mate.name] : [u.name], theirs: teamSize >= 2 ? [opp1.name, opp2.name] : [opp1.name] },
      };
      state.fixtures = Array.isArray(state.fixtures) ? state.fixtures : [];
      state.fixtures.push(fx);
      const any = { careers: ["player", "manager"] };
      const offs = [...(sync() && typeof sync().keepStatsOut === "function" ? sync().keepStatsOut((/** @type {any} */ f) => !!(f && f.rlcFestival)) : [])];
      if (ctx.hooks.has("league:playerById")) {
        offs.push(ctx.hooks.around("league:playerById", (next, st, pid, ...rest) => (festGhosts.has(Number(pid)) ? festGhosts.get(Number(pid)) : next(st, pid, ...rest)), any));
      }
      if (fest.heatseeker && ctx.hooks.has("main:launchBotMatch")) {
        offs.push(ctx.hooks.around("main:launchBotMatch", (next, file, ...rest) => {
          const sNow = ctx.game.state();
          const curFx = sNow && sNow.pendingMatch === fid ? fx : null;
          if (!curFx) return next(file, ...rest);
          const paths = (() => { try { return ctx.game.get("main", "paths"); } catch { return null; } })();
          if (!paths || typeof paths.startMatch !== "string" || !fs.existsSync(HEATSEEKER_SCRIPT)) return next(file, ...rest);
          try {
            const spec = JSON.parse(fs.readFileSync(String(file), "utf8"));
            spec.rlcTourneyGameMode = "Heatseeker";
            spec.rlcRlbotDir = path.dirname(paths.startMatch);
            fs.writeFileSync(String(file), JSON.stringify(spec, null, 1));
          } catch {}
          const orig = paths.startMatch;
          paths.startMatch = HEATSEEKER_SCRIPT;
          try { return next(file, ...rest); } finally { paths.startMatch = orig; }
        }, any));
      }
      if (ctx.hooks.has("league:applyUserResult")) {
        offs.push(ctx.hooks.after("league:applyUserResult", (r, args) => {
          const st = args[0];
          const doneFx = args[1];
          if (doneFx && doneFx.id === fid && doneFx.played && !doneFx.rlcFestival.done) {
            doneFx.rlcFestival.done = true;
            const g = (doneFx.games || [])[0] || {};
            const uG = Number(g.homeGoals) || 0;
            const oG = Number(g.awayGoals) || 0;
            settleFestivalResult(st, fest, { won: uG >= oG, userGoals: uG, oppGoals: oG, how: "rl" });
            ctx.events.emit("match:played", { state: st, fixture: doneFx });
            uninstallFestHooks();
            setTimeout(() => {
              if (Array.isArray(st.fixtures)) st.fixtures = st.fixtures.filter((x) => x && x.id !== fid);
              try { ctx.game.save && ctx.game.save(); } catch {}
            }, 0);
          }
          return r;
        }, any));
      }
      festHooksOff = offs;
      try {
        startedAt = Date.now();
        const pr = play(fid, false);
        if (pr && typeof pr.then === "function") pr.catch(() => { state.fixtures = state.fixtures.filter((x) => x && x.id !== fid); uninstallFestHooks(); });
      } catch {
        state.fixtures = state.fixtures.filter((x) => x && x.id !== fid);
        uninstallFestHooks();
        return { ok: false, error: "launch-failed", message: tr({ en: "Failed to launch Rocket League — try Simulate.", ru: "Не удалось запустить Rocket League — попробуй симуляцию.", de: "Rocket League Start fehlgeschlagen." }) };
      }
      return { ok: true, launched: true, how: "rl", festival: fest };
    }

    // Realistic Match Simulation!
    const rand = ctx.career.rand(`fest-sim:${today}:${fest.id}:${u?.id || 0}`);
    const who = festivalPeople(state, fest);
    const chosen = who.mates.find((m) => m.id === Number(q.mateId)) || who.mates[0];
    const winProb = F.chance([u ? F.ratingOf(u) : 78, ...(chosen ? [chosen.rating] : [])], who.opponents.map(F.ratingOf));
    const won = rand() < winProb;
    const topGoals = fest.heatseeker ? 7 : 3 + Math.floor(rand() * 4);
    const lowGoals = fest.heatseeker ? Math.floor(rand() * 6) : Math.max(0, topGoals - 1 - Math.floor(rand() * 3));
    return settleFestivalResult(state, fest, { won, userGoals: won ? topGoals : lowGoals, oppGoals: won ? lowGoals : topGoals, how: "sim" });
  }

  function respondFestival(/** @type {any} */ state, /** @type {"accept"|"decline"} */ decision) {
    return playFestival(state, { decision, how: "sim" });
  }

  // ------------------------------------------------------------------ #38* Scene Influence & Ranked Bot Car Preset Copy (Format + Form-Aware!)
  function publishProSettings(/** @type {any} */ state, /** @type {{ format?: "thread"|"pack"|"debate" }} */ opts = {}) {
    const u = me(state);
    const d = data(state);
    if (!u || !d) return { ok: false, error: "career", message: tr({ en: "Player career required.", ru: "Доступно в карьере игрока.", de: "Spielerkarriere erforderlich." }) };
    if (!(u.teamId >= 0) && (Number(u.rating) || 50) < 76 && (Number(u.followers) || 0) < 5000) {
      return { ok: false, error: "not-eligible", message: tr({ en: "Ranked players won't copy !camera / !preset from an unknown rookie — reach 76+ OVR, 5,000+ fans, or sign a Pro Club.", ru: "В ранкеде не копируют !camera у неизвестного новичка — нужен про-клуб, 76+ OVR или 5 000+ фанатов.", de: "Einfluss erst ab 76+ OVR, 5.000+ Fans oder Pro-Club." }) };
    }
    const today = state.currentDate || "2026-01-01";
    if (d.settingsPublishedDate && daysBetween(d.settingsPublishedDate, today) < 14) {
      const wait = 14 - daysBetween(d.settingsPublishedDate, today);
      return { ok: false, error: "cooldown", wait, message: tr({ en: `Next !camera / preset drop in ${wait} days.`, ru: `Следующая публикация !camera через ${wait} дн.`, de: `Nächstes Update in ${wait} Tagen.` }) };
    }
    const fmt = ["thread", "pack", "debate"].includes(String(opts?.format)) ? String(opts.format) : "thread";
    d.settingsPublishedDate = today;
    const inf = computeInfluence(state);
    // Check recent form: winning recently boosts adoption; losing recently makes chat roast your settings!
    const recentFx = (state.fixtures || []).filter((/** @type {any} */ f) => f && f.played && u.teamId >= 0 && (f.homeId === u.teamId || f.awayId === u.teamId)).slice(-1)[0];
    const recentLost = recentFx ? ((recentFx.homeId === u.teamId ? Number(recentFx.homeWins) : Number(recentFx.awayWins)) < (recentFx.homeId === u.teamId ? Number(recentFx.awayWins) : Number(recentFx.homeWins))) : false;
    const fmtMult = fmt === "debate" ? 1.45 : fmt === "pack" ? 1.3 : 1.0;
    const formMult = recentLost ? 0.65 : 1.15;
    if (fmt === "pack") ctx.career.nudge(u, { fatigue: 3 }, "training-pack-drop");
    const gain = Math.round((450 + inf.score * 32) * fmtMult * formMult);
    u.followers = (Number(u.followers) || 0) + gain;
    const copyRate = M.clamp((inf.botCopyRate || 0) + (fmt === "pack" ? 0.04 : 0), 0, 0.85);
    if (setting("influenceBotCopy", state) && copyRate > 0 && sync()) {
      const rawActive = state.rlcCore?.plugins?.["car-presets"]?.data?.active;
      const activePreset = rawActive != null ? rawActive : "default";
      sync().setInfluencePreset(state, { rate: copyRate, presetId: activePreset, author: u.name });
    }
    ctx.career.post({
      name: "RL Settings Hub",
      handle: "RLSettingsHub",
      text: tr(
        fmt === "debate"
          ? { en: `${u.name} just sparked a huge bindings debate on Y ("Air Roll Left > Right") alongside their updated !camera & preset 🔥`, ru: `${u.name} выложил !camera и разжёг жаркий спор в Y про бинды («Air Roll Left > Right») 🔥`, de: `${u.name} startet mit neuem !camera-Drop eine hitzige Bindings-Debatte 🔥` }
          : fmt === "pack"
            ? { en: `${u.name} dropped a full !camera breakdown + warm-up Training Pack! ${Math.round(copyRate * 100)}% of Ranked lobbies are copying the preset 🎯`, ru: `${u.name} выкатил полный гайд !camera + свой Training Pack! Уже ${Math.round(copyRate * 100)}% ранкеда ставят его пресет 🎯`, de: `${u.name} teilt !camera-Guide + Training Pack (${Math.round(copyRate * 100)}% Bot-Adoption) 🎯` }
            : { en: `${u.name} just dropped their updated !camera & car preset — ${Math.round(copyRate * 100)}% of high-ranked lobbies are already copying their car!`, ru: `${u.name} выложил свежие !camera и пресет тачки — уже ${Math.round(copyRate * 100)}% игроков в ранкеде пересели на его машину!`, de: `${u.name} hat sein !camera- & Auto-Preset geteilt – ${Math.round(copyRate * 100)}% im Ranked kopieren es bereits!` }
      ),
    }, state);
    const postId = state?.social?.posts?.[0]?.id;
    if (postId != null && recentLost) {
      ctx.career.post({
        kind: "fan",
        authorId: -1,
        viewer: true,
        name: "RLCS Banter",
        handle: "rlcsbanter",
        replyTo: postId,
        text: tr({ en: "Dropping camera settings right after a loss is diabolical 💀 love the confidence though", ru: "Выкладывать настройки камеры сразу после поражения — гениально 💀 но уважаем за смелость", de: "Kamera-Settings direkt nach einer Niederlage teilen 💀" }),
      }, state);
    }
    return { ok: true, format: fmt, recentLost, influence: { ...inf, botCopyRate: copyRate }, followersGained: gain };
  }

  /** may the settings go out today: { ok, wait: days } (publishProSettings says the same) */
  function publishState(/** @type {any} */ state) {
    const u = me(state), d = data(state);
    if (!u || !d || (!(u.teamId >= 0) && (Number(u.rating) || 50) < 76 && (Number(u.followers) || 0) < 5000)) return { ok: false, wait: 0 };
    const wait = d.settingsPublishedDate ? Math.max(0, 14 - daysBetween(d.settingsPublishedDate, state.currentDate || "2026-01-01")) : 0;
    return { ok: !wait, wait };
  }

  function computeInfluence(/** @type {any} */ state) {
    const u = me(state) || squadOf(state, false)[0];
    const d = data(state);
    if (!u || !d) return { score: 0, botCopyRate: 0, tierLabel: { en: "Rising", ru: "Восходящий", de: "Aufsteiger" } };
    const tc = countRealTitles(state, u);
    const titlesCount = tc.worlds + tc.majors + tc.regionals + tc.ewcWc + tc.tourneyTitles;
    const base = M.computeInfluenceScore({
      rating: Number(u.rating) || 70,
      followers: Number(u.followers) || 0,
      titlesCount,
      settingsPublished: !!d.settingsPublishedDate,
    });
    const tierLabel = base.score >= 80
      ? { en: "Global Icon", ru: "Мировая Икона", de: "Welt-Ikone" }
      : base.score >= 55
        ? { en: "Scene Trendsetter", ru: "Трендсеттер сцены", de: "Trendsetter" }
        : base.score >= 30
          ? { en: "Known Pro", ru: "Известный про", de: "Bekannter Pro" }
          : { en: "Rising", ru: "Восходящий", de: "Aufsteiger" };
    return { ...base, adoptionChance: base.botCopyRate, tierLabel };
  }

  // ------------------------------------------------------------------ #40* School / University vs Esports (Schedule & Chemistry, ZERO skill nerf!)
  function triggerExamWeek(/** @type {any} */ state) {
    const u = me(state);
    const d = data(state);
    if (!u || !d || !setting("schoolSystem", state)) return null;
    const age = Number(u.age) || 18;
    if (age > 18 || d.school.homeschool) return null;
    d.school.examActive = true;
    d.school.examUntil = addDays(state.currentDate || "2026-01-01", 7);
    d.school.lastExamDate = state.currentDate;
    return d.school;
  }

  function resolveExamWeek(/** @type {any} */ state, /** @type {"study"|"skip_grind"|"negotiate_homeschool"} */ choice) {
    const u = me(state);
    const d = data(state);
    if (!u || !d) return { ok: false, error: "career" };
    const s = sync();
    if (choice === "negotiate_homeschool") {
      const ok = M.canNegotiateHomeschool({
        hasContract: u.teamId != null && u.teamId >= 0,
        balance: Number(state.wallet?.balance) || 0,
        monthlyIncome: (Number(u.wage) || 0) * 4,
        scale: scaleOf(state),
      });
      if (!ok) {
        return { ok: false, error: "need-income", message: tr({ en: "Parents demand a pro contract or steady income before approving homeschooling.", ru: "Родители требуют про-контракт или стабильный доход, прежде чем одобрить домашнее обучение.", de: "Eltern verlangen erst einen Vertrag oder stabiles Einkommen." }) };
      }
      d.school.homeschool = true;
      d.school.examActive = false;
      d.school.lanBlockedByParents = false;
      if (s) s.setDailyRankedCap(state, null);
      return { ok: true, choice, homeschool: true };
    }

    d.school.examActive = false;
    if (choice === "study") {
      // Zero mechanical nerf! Real impact: missed evening scrims -> chemistry drop + coach trust dip + daily queue cap + Discord teammate reactions!
      for (const m of squadOf(state, true)) {
        if (s) {
          s.setRelationBoth(state, m.id, u.id, -9, "school-missed-scrims", { tag: "school_missed_scrim", targetId: m.id, scope: "person", days: 10 });
          const tone = s.resolveTone(state, m, "boostcord");
          if (tone.overrideLine) s.pushDirectMessage(state, m, tone.overrideLine, { tag: "school_missed_scrim" });
        } else ctx.career.relate(m.id, u.id, -9, "school-missed-scrims");
      }
      if (u.teamId >= 0) ctx.career.relate(`coach:${u.teamId}`, u.id, -5, "missed-evening-scrims");
      if (s) s.setDailyRankedCap(state, { max: 3, maxGames: 3, until: addDays(state.currentDate || "2026-01-01", 7), reason: "exams" });
      ctx.career.nudge(u, { mind: 6 }, "parents-happy-exams");
      d.school.lanBlockedByParents = false;
      return { ok: true, choice, chemAffected: true, queueCap: 3 };
    }

    // skip_grind: chemistry & queue slots untouched, but parents clash (-mind & LAN travel warning)
    ctx.career.nudge(u, { mind: -9 }, "parents-clash-exams");
    d.school.lanBlockedByParents = !(u.teamId >= 0 && (Number(u.wage) || 0) >= 1500);
    return { ok: true, choice, lanBlockedByParents: d.school.lanBlockedByParents };
  }

  // ------------------------------------------------------------------ The Last Dance & Unretirement
  function canAnnounceLastDance(/** @type {any} */ state, /** @type {any} */ u, /** @type {any} */ d) {
    if (!u) return { ok: false, reason: tr({ en: "Player career required.", ru: "Доступно в карьере игрока.", de: "Spielerkarriere erforderlich." }) };
    const tc = countRealTitles(state, u);
    const totalTitles = tc.worlds + tc.majors + tc.regionals + (Number(u.titles) || 0);
    const veteran = Number(u.age) >= 21 || Number(state.season) >= 3 || totalTitles >= 1 || Number(u.rating) >= 82 || (d && d.comebacks > 0);
    if (!veteran) {
      return {
        ok: false,
        reason: tr({
          en: "Unlocks as a veteran (Age 21+, Season 3+, 82+ OVR, or after winning a major title).",
          ru: "Открывается для ветеранов (возраст 21+, 3+ сезон, 82+ OVR или после крупного титула).",
          de: "Verfügbar ab Alter 21+, Saison 3+, 82+ OVR oder einem Titel.",
        }),
      };
    }
    return { ok: true, reason: "" };
  }

  function announceLastDance(/** @type {any} */ state) {
    const u = me(state);
    const d = data(state);
    if (!u || !d) return { ok: false, error: "career" };
    const gate = canAnnounceLastDance(state, u, d);
    if (!gate.ok) return { ok: false, error: "too-early", message: gate.reason };
    d.lastDance = { active: true, announcedSeason: state.season || 1, completed: false, postCareer: null };
    if (sync()) sync().addTag(state, { tag: "last_dance", scope: "team", days: 365 });
    u.followers = (Number(u.followers) || 0) + 12000;
    ctx.career.post({
      name: u.name,
      handle: cleanHandle(u.name),
      mine: true,
      text: tr({
        en: `One final ride. This season is my Last Dance in Rocket League. Thank you for every moment. 🏆💛`,
        ru: `Последний заход. Этот сезон — мой «Последний танец» в Rocket League. Спасибо за каждый момент. 🏆💛`,
        de: `Ein letztes Mal. Diese Saison ist mein Last Dance in Rocket League. Danke für alles! 🏆💛`,
      }),
    }, state);
    return { ok: true, lastDance: d.lastDance };
  }

  function finishLastDance(/** @type {any} */ state, /** @type {"coach"|"co_owner"|"streamer"|"retired"} */ postCareer) {
    const u = me(state);
    const d = data(state);
    if (!u || !d) return { ok: false, error: "career" };
    d.lastDance.active = false;
    d.lastDance.completed = true;
    d.lastDance.postCareer = postCareer || "streamer";
    u.retired = true;
    if (sync()) sync().removeTag(state, "last_dance");
    const lp = (() => { try { return ctx.services.get("lifestyle-plus"); } catch { return null; } })();
    if (lp) lp.awardTrophy(state, { id: `last-dance:${state.season}`, title: `Last Dance Tribute (${u.name})`, date: state.currentDate, kind: "legend" });
    return { ok: true, postCareer: d.lastDance.postCareer };
  }

  function triggerUnretirement(/** @type {any} */ state, /** @type {"one_tournament"|"full_comeback"} */ kind, /** @type {string} */ clubName) {
    const u = me(state);
    const d = data(state);
    if (!u || !d) return { ok: false, error: "career" };
    const offer = d.unretirementOffer;
    if (offer && offer.fromClubId != null) {
      const oldTeam = (state.teams || []).find((/** @type {any} */ t) => t && t.id === u.teamId);
      const newTeam = (state.teams || []).find((/** @type {any} */ t) => t && t.id === offer.fromClubId);
      if (oldTeam && Array.isArray(oldTeam.playerIds)) oldTeam.playerIds = oldTeam.playerIds.filter((id) => id !== u.id);
      if (newTeam && Array.isArray(newTeam.playerIds) && !newTeam.playerIds.includes(u.id)) newTeam.playerIds.push(u.id);
      if (newTeam) {
        u.teamId = newTeam.id;
        state.userTeamId = newTeam.id;
      }
    }
    d.lastDance.completed = false;
    d.lastDance.postCareer = null;
    d.lastDance.oneTournamentUntil = kind === "one_tournament" ? addDays(state.currentDate || "2026-01-01", 21) : null;
    d.unretirementOffer = null;
    d.comebacks = (d.comebacks || 0) + 1;
    d.goatComebackBonus = (d.goatComebackBonus || 0) + (kind === "full_comeback" ? 8 : 4);
    u.retired = false;
    u.followers = (Number(u.followers) || 0) + (kind === "full_comeback" ? 18000 : 10000);
    ctx.career.post({
      name: u.name,
      handle: cleanHandle(u.name),
      mine: true,
      text: tr(
        kind === "one_tournament"
          ? { en: `I'm back for ONE tournament${clubName ? ` with ${clubName}` : ""}. Let's see if the legend still has it.`, ru: `Возвращаюсь на ОДИН турнир${clubName ? ` за ${clubName}` : ""}. Проверим, остался ли порох!`, de: `Ich bin für EIN Turnier zurück${clubName ? ` mit ${clubName}` : ""}!` }
          : { en: `I'm not done yet. Officially unretiring for a FULL comeback! 🔥`, ru: `Я ещё не закончил. Официально возвращаюсь из отставки на ПОЛНЫЙ сплит! 🔥`, de: `Ich bin noch nicht fertig – offizielles Voll-Comeback! 🔥` }
      ),
    }, state);
    ctx.career.remember({ type: "legacy:unretirement", text: `${u.name} unretired (${kind})`, players: [u.id] });
    return { ok: true, kind, comebacks: d.comebacks };
  }

  // Daily progression (Player + Manager + Auto-expiry + Off-Season Festivals + Last Dance rollover!)
  ctx.events.on("game:day-advanced", (/** @type {any} */ ev) => {
    const state = ev?.state || ctx.game.state();
    const d = data(state);
    if (!state || state.kickoff || !d) return;
    const u = me(state);
    const today = state.currentDate || "2026-01-01";

    // Sync Playstyle Synergy to bot-tuning (#36 — works in BOTH Player & Manager!)
    const syn = squadSynergy(state);
    if (sync()) sync().setBotMod(state, "synergy", syn.botMod);

    // Complete 3-week Playstyle Retraining (#36 — updates both player.playstyle AND state.playstyles[id]!)
    if (d.retraining && !d.retraining.done && d.retraining.endDate <= today) {
      const target = (state.players || []).find((/** @type {any} */ p) => p && p.id === (d.retraining.targetPlayerId ?? u?.id)) || u;
      if (target) {
        target.playstyle = d.retraining.targetStyle;
        if (state.playstyles && typeof state.playstyles === "object") state.playstyles[target.id] = d.retraining.targetStyle;
      }
      d.retraining.done = true;
      ctx.career.mail({
        title: tr({ en: `Playstyle Retraining Complete: ${d.retraining.targetStyle}`, ru: `Переквалификация завершена: ${d.retraining.targetStyle}`, de: `Umschulung abgeschlossen: ${d.retraining.targetStyle}` }),
        body: tr({ en: `Adapted fully to the ${d.retraining.targetStyle} playstyle.`, ru: `Полная перестройка на стиль «${d.retraining.targetStyle}» завершена.`, de: `Umschulung auf ${d.retraining.targetStyle} abgeschlossen.` }),
      }, state);
    }

    // Expire exam week naturally if examUntil passed!
    if (d.school.examActive && d.school.examUntil && d.school.examUntil < today) {
      d.school.examActive = false;
    }

    // Periodic School Exam Week (#40*) for ages 15-18 (Player career)
    if (u && setting("schoolSystem", state) && Number(u.age) <= 18 && !d.school.homeschool && !d.school.examActive) {
      const gap = d.school.lastExamDate ? daysBetween(d.school.lastExamDate, today) : 99;
      if (gap >= 75) triggerExamWeek(state);
    }

    // Organic Off-Season Festival Invite (#37 — declinable zero-penalty!)
    const month = Number(String(today).slice(5, 7)) || 1;
    if ([8, 9, 12].includes(month) && (!d.festivalInvite || d.festivalInvite.status !== "pending") && (!d.lastFestivalOfferDate || daysBetween(d.lastFestivalOfferDate, today) >= 45)) {
      const randF = ctx.career.rand(`fest:${today}`);
      if (randF() < 0.12) {
        d.lastFestivalOfferDate = today;
        const pick = M.FESTIVALS[Math.floor(randF() * M.FESTIVALS.length)];
        offerFestival(state, pick.id);
      }
    }

    // Auto-complete Last Dance when season rolls over after announcedSeason!
    if (u && d.lastDance.active && d.lastDance.announcedSeason != null && Number(state.season) > Number(d.lastDance.announcedSeason)) {
      finishLastDance(state, "streamer");
    }
    // End 1-tournament unretirement stint cleanly after 21 days!
    if (u && d.lastDance.oneTournamentUntil && d.lastDance.oneTournamentUntil <= today) {
      d.lastDance.oneTournamentUntil = null;
      d.lastDance.completed = true;
      u.retired = true;
    }

    // Organic Unretirement invitation when retired/post-career (#43)
    if (u && d.lastDance.completed && !d.unretirementOffer && !creatorOnly(state)) {
      const rand = ctx.career.rand(`unret:${today}:${u.id}`);
      if (rand() < 0.04) {
        const clubs = (state.teams || []).filter((/** @type {any} */ t) => t && !t.national && !t.rlcFreeAgent);
        const club = clubs.length ? clubs[Math.floor(rand() * clubs.length)] : null;
        d.unretirementOffer = { fromClubId: club?.id ?? null, fromClubName: club?.name || "Former Org", kind: rand() < 0.5 ? "one_tournament" : "full_comeback", date: today };
        ctx.career.mail({
          title: tr({ en: `Comeback Call from ${d.unretirementOffer.fromClubName}`, ru: `Зов вернуться на сцену от ${d.unretirementOffer.fromClubName}!`, de: `Comeback-Anruf von ${d.unretirementOffer.fromClubName}` }),
          body: tr({ en: `They need a veteran clutch player — return for 1 tournament or full comeback under Legacy!`, ru: `Им нужен опытный клач-игрок — можешь вернуться на 1 турнир или полноценно в разделе Наследие!`, de: `Sie brauchen deine Erfahrung – Comeback unter Legacy!` }),
        }, state);
      }
    }

    // Update GOAT board overtakes
    computeGoatBoard(state);
  });

  // Auto-resolve UFC Hype Cycle (#29) & Public Guarantee (#32) on real match completion!
  // a festival match that never ended leaves nothing behind: the invitation still stands
  const dropOpenFestival = (/** @type {any} */ state) => {
    if (!state || !Array.isArray(state.fixtures) || !state.fixtures.some((/** @type {any} */ f) => f && f.rlcFestival && !f.played)) return;
    state.fixtures = state.fixtures.filter((/** @type {any} */ f) => !(f && f.rlcFestival && !f.played));
    uninstallFestHooks();
  };
  /**
   * A match that was cancelled tells nobody: an open fixture of today would keep the day from ending. So it goes as soon as
   * the hub is seen without a running match (not in the first moments, while the match is only being started).
   */
  const sweepFestival = (/** @type {any} */ state) => {
    if (state && state.pendingMatch == null && !ctx.game.matchRunning() && Date.now() - startedAt > 30000 && !(state.fixtures || []).some((/** @type {any} */ f) => f && f.rlcFestival && !f.played && (f.games || []).length)) dropOpenFestival(state); // (between two games of a series nothing runs either)
  };
  ctx.events.on("game:career-loaded", (/** @type {any} */ ev) => dropOpenFestival(ev?.state || ctx.game.state()));
  ctx.events.on("game:match-finished", (/** @type {any} */ ev) => {
    if (ev && ev.ok === false) return dropOpenFestival(ev.state || ctx.game.state());
    const state = ev?.state || ctx.game.state();
    const d = data(state);
    if (!state || state.kickoff || !d) return;
    const u = me(state);
    const myTeamId = u ? u.teamId : state.userTeamId;
    if (!(myTeamId >= 0)) return;
    const fx = (state.fixtures || [])
      .filter((/** @type {any} */ f) => f && f.played && !f.kickoff && !f.rlcRanked && !f.rlcSixMans && !f.rlcRoadCup && !f.rlcTrial && !f.rlcTourney && (f.homeId === myTeamId || f.awayId === myTeamId) && (!state.currentDate || f.date === state.currentDate))
      .slice(-1)[0];
    if (!fx) return;
    const isHome = fx.homeId === myTeamId;
    const ourWins = isHome ? Number(fx.homeWins) || 0 : Number(fx.awayWins) || 0;
    const oppWins = isHome ? Number(fx.awayWins) || 0 : Number(fx.homeWins) || 0;
    const won = ourWins > oppWins;
    if (d.hype && d.hype.active && d.hype.step > 0) {
      resolveHypeMatch(state, won);
    }
    if (d.guarantee && d.guarantee.status === "active") {
      const swept = won && oppWins === 0;
      const fulfilled = d.guarantee.id === "sweep_rival" ? swept : won;
      if (fulfilled || (!won && daysBetween(d.guarantee.date, state.currentDate) >= 14)) {
        resolveGuarantee(state, fulfilled);
      }
    }
  });

  const api = {
    model: M,
    startHypeCycle,
    advanceHypeStep,
    resolveHypeMatch,
    makeGuarantee,
    resolveGuarantee,
    computeGoatBoard,
    squadSynergy,
    startRetraining,
    offerFestival,
    respondFestival,
    publishProSettings,
    computeInfluence,
    triggerExamWeek,
    resolveExamWeek,
    announceLastDance,
    finishLastDance,
    triggerUnretirement,
  };
  ctx.services.provide("legacy-pro-arc", api);
  ctx.plugins.share(api);

  ctx.actions.register("view", () => {
    const s = ctx.game.state();
    const d = data(s);
    if (!s || s.kickoff || !d) return { active: false };
    const u = me(s);
    const refPlayer = u || squadOf(s, false)[0];
    const hasClub = !!(u ? u.teamId != null && Number(u.teamId) >= 0 : s.userTeamId != null && Number(s.userTeamId) >= 0);
    const ovr = Number(refPlayer?.rating) || 55;
    const followers = Number(refPlayer?.followers) || 0;
    const isEstablished = ovr >= 76 || followers >= 25000;
    const today = s.currentDate || "2026-01-01";
    const hypeEligible = !u || hasClub || ovr >= 72 || followers >= 5000;
    const hypeLockedToday = !!(d.hype && d.hype.active && d.hype.lastStepDate === today);
    const hypeMaxed = !!(d.hype && d.hype.active && d.hype.step >= 3);
    const offSeason = getOffSeasonStatus(s);
    const ldGate = canAnnounceLastDance(s, u, d);
    const hypeTargets = (s.players || [])
      .filter((/** @type {any} */ p) => p && !p.retired && (!refPlayer || p.id !== refPlayer.id) && (!hasClub || p.teamId !== (u ? u.teamId : s.userTeamId)))
      .sort((a, b) => (Number(b.rating) || 60) - (Number(a.rating) || 60))
      .slice(0, 8)
      .map((/** @type {any} */ p) => ({ id: p.id, name: p.name, rating: p.rating }));
    return {
      active: true,
      careerMode: u ? "player" : "manager",
      hasClub,
      ovr,
      followers,
      isEstablished,
      date: today,
      age: Number(refPlayer?.age) || 18,
      season: Number(s.season) || 1,
      playstyle: refPlayer ? canonicalStyleOf(refPlayer, s) : "balanced",
      hype: d.hype,
      hypeTargets,
      hypeEligible,
      hypeLockedToday,
      hypeMaxed,
      hypeStyles: Object.values(M.HYPE_STYLES),
      guarantee: d.guarantee,
      guarantees: M.GUARANTEES.map((g) => ({
        ...g,
        fameReward: M.scaleGuaranteeReward(g.fameReward, followers, ovr),
        failTrust: isEstablished ? g.failTrust : 0,
        gentleFail: !isEstablished,
        locked: !!(g.clubRequired && !hasClub),
      })),
      goat: computeGoatBoard(s),
      synergy: squadSynergy(s),
      retraining: d.retraining,
      playstyles: M.PLAYSTYLES,
      offSeason,
      festivalInvite: d.festivalInvite,
      lastFestivalResult: d.lastFestivalResult || null,
      festivals: M.FESTIVALS.map((f) => ({ ...f, ...festivalEligibility(s, f), scaledPrize: Math.round(f.prize * scaleOf(s)), ...festivalView(s, f) })),
      influence: { ...computeInfluence(s), publish: publishState(s) },
      school: d.school,
      lastDance: d.lastDance,
      lastDanceGate: ldGate,
      unretirementOffer: d.unretirementOffer,
    };
  }, { duringMatch: true });
  const SAVES = { saves: true };
  ctx.actions.register("hypeStep", (q) => advanceHypeStep(ctx.game.state(), q?.style, q || {}), SAVES);
  ctx.actions.register("guarantee", (q) => makeGuarantee(ctx.game.state(), q?.id), SAVES);
  ctx.actions.register("retrain", (q) => startRetraining(ctx.game.state(), q?.style), SAVES);
  ctx.actions.register("festival", (q) => playFestival(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("publishSettings", (q) => publishProSettings(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("examChoice", (q) => resolveExamWeek(ctx.game.state(), q?.choice), SAVES);
  ctx.actions.register("lastDance", () => announceLastDance(ctx.game.state()), SAVES);
  ctx.actions.register("finishLastDance", (q) => finishLastDance(ctx.game.state(), q?.postCareer), SAVES);
  ctx.actions.register("unretire", (q) => triggerUnretirement(ctx.game.state(), q?.kind || "full_comeback", q?.clubName), SAVES);

  ctx.events.on("game:snapshot", (/** @type {any} */ ev) => {
    const s = ev && ev.state;
    if (!s || s.kickoff || !ev.core) return;
    sweepFestival(s);
    const d = data(s);
    const lifeAlerts = (d?.school?.examActive ? 1 : 0) + (d?.festivalInvite?.status === "pending" ? 1 : 0) + (d?.unretirementOffer ? 1 : 0);
    ev.core.plugins["legacy-pro-arc"] = {
      active: true,
      hypeMeter: d?.hype?.meter || 0,
      lastDance: !!(d?.lastDance && d.lastDance.active),
      examActive: !!(d?.school && d.school.examActive),
      alerts: 0,
      lifeAlerts,
    };
  });

  return {
    deactivate() {
      uninstallFestHooks();
    },
  };
};
