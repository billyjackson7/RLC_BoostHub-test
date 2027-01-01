"use strict";

/**
 * Playing together, step by step (pure): what has to be true for each friend before a match starts, which of it is, and the
 * one thing to do next. People gave up at something small nobody told them about: another version, no way between the two
 * PCs, a Rocket League that was not open (res, 2026-12-30: 45 minutes, then a bot).
 */
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

const beta = (/** @type {any} */ v) => {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?/.exec(String(v || ""));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] == null ? 1e6 : Number(m[4])] : null;
};
/** -1: a is older than b, 1: newer, 0: the same or unknown */
function compare(/** @type {any} */ a, /** @type {any} */ b) {
  const x = beta(a), y = beta(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

/** what the way to somebody feels like: { word, tone } @param {{ ms: number, uneven: number }|null} q */
function feel(q) {
  if (!q) return null;
  const bad = q.ms > 110 || q.uneven > 45, ok = q.ms > 60 || q.uneven > 20;
  return bad
    ? { tone: "bad", word: L("Weit weg: Der Ball springt manchmal", "Far away: the ball will jump sometimes"), help: q.uneven > 45 ? L("Die Leitung schwankt. Ein Kabel statt WLAN hilft am meisten, bei beiden.", "The line is uneven. A cable instead of Wi-Fi helps most, on both sides.") : L("Lasst den mit der besseren Leitung hosten.", "Let the one with the better line host.") }
    : ok
      ? { tone: "", word: L("Spielbar, mit etwas Verzögerung", "Playable, with a little delay"), help: q.uneven > 20 ? L("Die Leitung schwankt etwas. Ein Kabel statt WLAN hilft.", "The line is a little uneven. A cable instead of Wi-Fi helps.") : null }
      : { tone: "good", word: L("Fühlt sich an wie online", "Feels like online"), help: null };
}

/**
 * The steps for one friend. m: { name, online, linked, version, inParty, invited, theirParty, game, met }, me: { version, name, rl }
 * @returns {{ steps: { id: string, ok: boolean, text: any, help?: any }[], next: { id: string, text: any }|null }}
 */
function steps(m, me) {
  const old = m.version ? compare(m.version, me.version) : 0;
  /** @type {any[]} */ const out = [
    { id: "met", ok: !!m.met, text: L("Ihr kennt euch", "You know each other"), help: L("Dein Freund muss deinen Code einmal eingeben. Danach nie wieder.", "Your friend has to enter your code once. Never again after that.") },
    { id: "online", ok: !!m.online, text: L("BoostHub ist offen", "BoostHub is open"), help: L("Bei deinem Freund muss BoostHub laufen, mit irgendeiner Karriere.", "BoostHub has to run at your friend's, with any career.") },
    { id: "version", ok: !!m.online && !!m.version && old === 0, text: L("Gleiche Version", "Same version"), help: !m.version ? L("Dein Freund hat eine ältere Version. BoostHub dort schliessen und neu starten, dann holt es das Update.", "Your friend has an older version. Close BoostHub there and start it again, then it gets the update.") : old < 0 ? L("Dein Freund hat {theirs}, du {mine}. BoostHub dort neu starten.", "Your friend has {theirs}, you have {mine}. Restart BoostHub there.") : L("Dein Freund hat {theirs}, du {mine}. Starte dein BoostHub neu.", "Your friend has {theirs}, you have {mine}. Restart your BoostHub."), vars: { theirs: m.version || "", mine: me.version || "" } },
    { id: "way", ok: !!m.linked, text: L("Direkte Verbindung", "Direct connection"), help: L("Die zwei PCs finden noch keinen Weg zueinander. Warte eine Minute. Bleibt es so: UPnP im Router einschalten, oder der andere hostet.", "The two PCs have not found a way to each other yet. Wait a minute. If it stays like that: switch UPnP on in the router, or let the other one host.") },
    { id: "party", ok: !!(m.inParty || m.theirParty), text: L("In derselben Party", "In the same party"), help: m.invited ? L("Eingeladen. Dein Freund muss noch annehmen.", "Invited. Your friend still has to accept.") : L("Lade deinen Freund ein.", "Invite your friend.") },
    { id: "game", ok: ["ready", "menu", "match"].includes(String(m.game)), text: L("Rocket League ist bereit", "Rocket League is ready"), help: L("Rocket League startet bei deinem Freund von selbst, sobald ein Match losgeht. Mit BakkesMod dauert das bis zu einer Minute.", "Rocket League starts by itself at your friend's once a match begins. With BakkesMod that takes up to a minute.") },
  ];
  const at = out.findIndex((x) => !x.ok);
  const step = at < 0 ? null : out[at];
  // (a Rocket League that is not open yet holds nobody up: the match opens it)
  const free = !step || step.id === "game";
  return {
    steps: out,
    next: free
      ? { id: "play", text: L("Alles bereit. Such jetzt ein Match.", "Everything is ready. Look for a match now.") }
      : { id: step.id === "party" ? (m.invited ? "wait" : "invite") : step.id === "met" ? "code" : "wait", text: step.help, vars: step.vars },
  };
}

module.exports = { steps, feel, compare };
