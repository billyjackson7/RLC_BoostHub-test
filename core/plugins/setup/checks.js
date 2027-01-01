"use strict";

/**
 * Setup wizard: what the probed facts mean, in plain words. Pure: facts in, steps out (no files, no game).
 *
 * facts (probe.js collects them; every part may be missing when the game could not tell):
 *   hub          the game's own setup functions were found (machine, bakkesSetup)
 *   rlRunning    true / false / null (unknown)
 *   rl           { platform, dir, exe, buildId, updatePending, manual } or null (not found)
 *   bm           { dir, exe, version, supportedBuilds[], running }
 *   hubPart      { installed, checks: { plugin, autoload, rconPlugin, rconEnabled, allowlist }, shipped } or null
 *   ownPart      car-presets' "bm-plugin" state { bm, dll, line, same, enabled, shipped, alive, last } or null
 *   careerPlus   RL Career+'s BakkesMod plugin is loaded at every start (plugins.cfg), its DLL is there
 *   carPresets   is the car-presets plugin there and on (null: unknown)
 *   bots         true / false / null
 *   rcon         { port, state: "free"|"busy"|"listening"|"silent"|"unknown", owner, injected: true|false|null }
 *   quarantine   { hub, own, rcon }: a DLL we (or BakkesMod) put in place is gone or empty now
 *   saves        { root, install: install.json or null, dir, count, broken: [{ id, why }] }
 *   plugins      [{ id, name, enabled, source, status }] or null; restartNeeded
 *   first        a new install: the file of boot/first-setup.js, else null; copying: bots-copy.js status(); voices: the casters' voices
 *   updates      { auto, betas, dev } (BoostHub's own updates, core settings) or null
 *
 * A step: { id, title, what, state, headline, lines: [[label, value]], items: [{ label, state, text }],
 *           notes: [{ kind, text }], fix: { id, label, blocked } | null, actions: [{ id, label }],
 *           toggles: [{ key, label, text, value }] (core settings the player switches right here) }
 * On a new install (facts.first: boot/first-setup.js) also choice: { key, value, rows: [{ label, value }], options: [{ id, label }] }
 * and part 0..1 with the states "ask" (the player decides, nothing happened yet) and "work" (it is being copied or loaded).
 * state: "ok" (all good), "fix" (one click fixes it), "you" (needs the player), "info" (nothing to do), "off" (not
 * possible yet, an earlier step comes first). Texts are { de, en }.
 */

const L = (de, en) => ({ de, en });

/** where the official BakkesMod download is (opened in the browser, never downloaded by us) */
const LINKS = {
  bakkesmod: "https://bakkesmod.com/download.php",
};

const ORDER = ["rl", "bakkesmod", "hub-bm", "own-bm", "bots", "plugins", "updates", "saves", "trouble"];

const isOk = (x) => !!(x && x.ok);

/** the BakkesMod plugins folder, for texts about antivirus exceptions */
function pluginsFolder(facts) {
  const dir = facts.bm && facts.bm.dir;
  return dir ? `${dir}\\plugins` : "%APPDATA%\\bakkesmod\\bakkesmod\\plugins";
}

const closeRl = L("Schliesse zuerst Rocket League: solange es läuft, hält BakkesMod seine Dateien fest.", "Close Rocket League first: while it runs, BakkesMod holds on to its files.");

function antivirusText(facts, file) {
  return L(
    `${file} war schon an seinem Platz und ist jetzt weg oder leer. Meist hat das Antivirenprogramm die Datei in die Quarantäne geschoben. Stell sie dort wieder her und füge eine Ausnahme für diesen Ordner hinzu: ${pluginsFolder(facts)} (Windows-Sicherheit: Viren- & Bedrohungsschutz → Einstellungen verwalten → Ausschlüsse). Dann hier nochmal reparieren.`,
    `${file} was in place and is gone or empty now. Usually the antivirus moved it to quarantine. Restore it there and add an exception for this folder: ${pluginsFolder(facts)} (Windows Security: Virus & threat protection → Manage settings → Exclusions). Then repair here again.`
  );
}

// ------------------------------------------------------------------ the steps

function stepRl(facts) {
  const s = base("rl", L("Rocket League", "Rocket League"), L(
    "Deine Karriere-Spiele finden in Rocket League statt: RL Career Hub startet das Spiel für dich, mit den richtigen Teams und Bots. Dafür muss es wissen, wo Rocket League liegt (Steam oder Epic Games).",
    "Your career matches are played in Rocket League: RL Career Hub starts the game for you, with the right teams and bots. For that it needs to know where Rocket League is (Steam or Epic Games)."
  ));
  if (!facts.hub) return unknownStep(s);
  const rl = facts.rl;
  if (!rl) {
    s.state = "you";
    s.headline = L("Rocket League wurde nicht gefunden.", "Rocket League was not found.");
    s.notes.push({
      kind: "",
      text: L(
        "Installiere Rocket League über Steam oder Epic Games und starte es einmal. Liegt es an einem ungewöhnlichen Ort, wähle die RocketLeague.exe auf der Setup-Seite von RL Career Hub. Ohne Rocket League kannst du deine Spiele nur simulieren.",
        "Install Rocket League through Steam or Epic Games and start it once. If it is in an unusual place, pick RocketLeague.exe on RL Career Hub's Setup page. Without Rocket League you can only simulate your matches."
      ),
    });
    s.actions.push({ id: "recheck", label: L("Nochmal prüfen", "Check again") });
    return s;
  }
  s.state = "ok";
  const platform = rl.platform === "epic" ? "Epic Games" : rl.platform === "steam" ? "Steam" : String(rl.platform || "?");
  s.headline = L(`Gefunden (${platform}).`, `Found (${platform}).`);
  s.lines.push([L("Plattform", "Platform"), platform + (rl.manual ? " *" : "")]);
  if (rl.dir) s.lines.push([L("Ordner", "Folder"), rl.dir]);
  if (rl.buildId) s.lines.push([L("Version (Build)", "Version (build)"), String(rl.buildId)]);
  if (rl.manual) s.notes.push({ kind: "", text: L("* Von Hand gewählt (Setup-Seite von RL Career Hub).", "* Picked by hand (RL Career Hub's Setup page).") });
  if (rl.updatePending) s.notes.push({ kind: "warn", text: L("Steam hat für Rocket League ein Update offen. Lass es fertig laden, bevor du spielst.", "Steam has an update for Rocket League waiting. Let it finish before you play.") });
  return s;
}

function stepBakkesMod(facts) {
  const s = base("bakkesmod", L("BakkesMod", "BakkesMod"), L(
    "BakkesMod ist ein kostenloses Zusatzprogramm für Rocket League. RL Career Hub braucht es, um deine Karriere-Spiele in Rocket League zu starten und das Ergebnis danach zu lesen. Du installierst es einmal selbst, von der offiziellen Seite; der Hub startet es danach bei jedem Spiel von allein.",
    "BakkesMod is a free add-on for Rocket League. RL Career Hub needs it to start your career matches in Rocket League and to read the result afterwards. You install it once yourself, from its official page; after that the hub starts it by itself for every match."
  ));
  if (!facts.hub) return unknownStep(s);
  const bm = facts.bm || {};
  const download = { id: "open-bm-download", label: L("Download-Seite öffnen", "Open the download page"), gold: true };
  const recheck = { id: "recheck", label: L("Nochmal prüfen", "Check again") };
  if (!bm.dir) {
    s.state = "you";
    s.headline = L("BakkesMod ist nicht installiert.", "BakkesMod is not installed.");
    s.notes.push({
      kind: "",
      text: L(
        "1. Öffne die Download-Seite und lade BakkesMod herunter.\n2. Installiere es und starte es einmal, bis es fertig eingerichtet ist.\n3. Komm zurück und drück \"Nochmal prüfen\".\nOhne BakkesMod geht alles im Hub, aber deine Spiele lassen sich nur simulieren, nicht in Rocket League spielen.",
        "1. Open the download page and download BakkesMod.\n2. Install it and start it once, until it has finished setting itself up.\n3. Come back and press \"Check again\".\nWithout BakkesMod everything in the hub works, but your matches can only be simulated, not played in Rocket League."
      ),
    });
    s.actions.push(download, recheck);
    return s;
  }
  s.lines.push([L("Daten-Ordner", "Data folder"), bm.dir]);
  if (bm.version) s.lines.push([L("Version", "Version"), String(bm.version)]);
  if (!bm.exe) {
    s.state = "you";
    s.headline = L("Der Ordner ist da, das Programm (BakkesMod.exe) fehlt.", "The folder is there, the program (BakkesMod.exe) is missing.");
    s.notes.push({ kind: "", text: L("Installiere BakkesMod neu (Download-Seite), dann \"Nochmal prüfen\". Der Hub braucht das Programm, um BakkesMod vor einem Spiel zu starten.", "Install BakkesMod again (download page), then \"Check again\". The hub needs the program to start BakkesMod before a match.") });
    s.actions.push(download, recheck);
    return s;
  }
  s.lines.push([L("Programm", "Program"), bm.exe]);
  s.state = "ok";
  s.headline = L("Installiert.", "Installed.");
  return s;
}

const HUB_ITEMS = [
  ["plugin", L("Karriere-Plugin des Hubs (rlcareermode.dll)", "The hub's career plugin (rlcareermode.dll)")],
  ["autoload", L("Wird beim Start geladen (plugins.cfg)", "Loaded at start (plugins.cfg)")],
  ["rconPlugin", L("Fernsteuerung von BakkesMod (rconplugin.dll)", "BakkesMod's remote control (rconplugin.dll)")],
  ["rconEnabled", L("Fernsteuerung eingeschaltet (rcon_enabled 1 in config.cfg)", "Remote control switched on (rcon_enabled 1 in config.cfg)")],
  ["allowlist", L("Erlaubte Befehle (rcon_commands.cfg)", "Allowed commands (rcon_commands.cfg)")],
];

function stepHubPart(facts) {
  const s = base("hub-bm", L("RL Career Hub in BakkesMod", "RL Career Hub in BakkesMod"), L(
    "RL Career Hub legt ein paar eigene Dinge in BakkesMod ab: sein Karriere-Plugin, das das Spiel startet und das Ergebnis liest, und die Fernsteuerung (RCON), über die der Hub während des Spiels mit Rocket League spricht. Dazu gehören zwei Zeilen in plugins.cfg, \"rcon_enabled 1\" in config.cfg und eine Liste der Befehle, die der Hub schicken darf. Alles davon richtet \"Reparieren\" ein.",
    "RL Career Hub puts a few things of its own into BakkesMod: its career plugin, which starts the match and reads the result, and the remote control (RCON) the hub uses to talk to Rocket League during the match. That includes two lines in plugins.cfg, \"rcon_enabled 1\" in config.cfg and a list of commands the hub may send. \"Repair\" sets all of it up."
  ));
  if (!facts.hub) return unknownStep(s);
  if (!facts.bm || !facts.bm.dir) return offStep(s, L("Kommt nach BakkesMod (Schritt 2).", "Comes after BakkesMod (step 2)."));
  const part = facts.hubPart;
  if (!part || !part.checks) return unknownStep(s);
  const c = part.checks;
  for (const [key, label] of HUB_ITEMS) {
    const x = c[key];
    const ok = isOk(x);
    let text = null;
    if (!ok && key === "plugin") text = x && x.stale ? L("veraltet", "out of date") : L("fehlt", "missing");
    if (!ok && key === "autoload" && x && Array.isArray(x.missing) && x.missing.length) text = L(`fehlt: ${x.missing.join(", ")}`, `missing: ${x.missing.join(", ")}`);
    if (!ok && key === "allowlist" && x && Array.isArray(x.missing)) text = L(`${x.missing.length} fehlen`, `${x.missing.length} missing`);
    if (!ok && key === "rconEnabled") text = L("aus", "off");
    if (!ok && key === "rconPlugin") text = L("fehlt: gehört zu BakkesMod selbst", "missing: part of BakkesMod itself");
    s.items.push({ label, state: ok ? "ok" : key === "rconPlugin" ? "bad" : "warn", text });
  }
  const fixable = ["plugin", "autoload", "rconEnabled", "allowlist"].filter((k) => !isOk(c[k]));
  const rconPluginMissing = !isOk(c.rconPlugin);
  if (!fixable.length && !rconPluginMissing) {
    s.state = "ok";
    s.headline = L("Alles eingerichtet.", "All set up.");
  } else if (fixable.length) {
    s.state = "fix";
    s.headline = L("Nicht vollständig: ein Klick richtet es ein.", "Not complete: one click sets it up.");
    s.fix = { id: "hub-bm", label: L("Reparieren", "Repair"), blocked: facts.rlRunning === true ? closeRl : null };
    if (part.shipped === false) s.notes.push({ kind: "bad", text: L("Das Karriere-Plugin fehlt in RL Career Hub selbst. Installiere RL Career Hub neu und starte danach \"Repair or update RLC BoostHub\".", "The career plugin is missing in RL Career Hub itself. Install RL Career Hub again, then run \"Repair or update RLC BoostHub\".") });
  } else {
    s.state = "you";
    s.headline = L("BakkesMod selbst ist unvollständig.", "BakkesMod itself is incomplete.");
  }
  if (rconPluginMissing) {
    s.notes.push({
      kind: "bad",
      text: L(
        "rconplugin.dll gehört zu BakkesMod. Fehlt sie, hat oft das Antivirenprogramm sie entfernt, oder die Installation ist kaputt: installiere BakkesMod neu (Download-Seite) und füge eine Ausnahme für " + pluginsFolder(facts) + " hinzu.",
        "rconplugin.dll belongs to BakkesMod. If it is missing, the antivirus often removed it, or the install is broken: install BakkesMod again (download page) and add an exception for " + pluginsFolder(facts) + "."
      ),
    });
    s.actions.push({ id: "open-bm-download", label: L("Download-Seite öffnen", "Open the download page") });
  }
  if (facts.quarantine && facts.quarantine.hub) s.notes.push({ kind: "bad", text: antivirusText(facts, "rlcareermode.dll") });
  if (facts.bm && facts.bm.dir) s.actions.push({ id: "open-bm-folder", label: L("Plugin-Ordner öffnen", "Open the plugins folder") });
  return s;
}

function stepOwnPart(facts) {
  const s = base("own-bm", L("BoostHub in BakkesMod", "BoostHub in BakkesMod"), L(
    "BoostHub hat ein eigenes kleines BakkesMod-Plugin (RLCareerCore.dll). Es bringt den Auto-Editor direkt in Rocket League, Hinweise im Spiel, das Aufgeben eines Spiels und das Halten beim Anstoss. Fehlt es, läuft alles andere ganz normal.",
    "BoostHub has a small BakkesMod plugin of its own (RLCareerCore.dll). It brings the car editor right into Rocket League, notices in the match, forfeiting a match and the kickoff hold. Without it, everything else works as usual."
  ));
  if (!facts.bm || !facts.bm.dir) return offStep(s, L("Kommt nach BakkesMod (Schritt 2).", "Comes after BakkesMod (step 2)."));
  const own = facts.ownPart;
  if (!own) {
    if (facts.carPresets === "off") return offStep(s, L("Gehört zum Plugin \"Auto-Presets\", das aus ist. Schalte es in Schritt 6 ein.", "Part of the \"Auto-Presets\" plugin, which is off. Turn it on in step 6."));
    if (facts.carPresets === "pending") return offStep(s, L("Das Plugin \"Auto-Presets\" startet nach dem Neustart; dann richtet es sich selbst ein.", "The \"Auto-Presets\" plugin starts after the restart; then it sets itself up."));
    return unknownStep(s);
  }
  const blocked = facts.rlRunning === true || own.alive ? closeRl : null;
  if (own.dir) s.lines.push([L("Ziel", "Target"), `${own.dir}\\plugins\\RLCareerCore.dll`]);
  if (!own.shipped) {
    s.state = "you";
    s.headline = L("Die Datei fehlt in BoostHub selbst.", "The file is missing in BoostHub itself.");
    s.notes.push({ kind: "", text: L("Starte \"Repair or update RLC BoostHub\" im BoostHub-Ordner; es legt die Datei wieder hin.", "Run \"Repair or update RLC BoostHub\" in the BoostHub folder; it puts the file back.") });
    return s;
  }
  if (!own.enabled) {
    s.state = "fix";
    s.headline = L("In den Einstellungen ausgeschaltet (Auto-Presets → Editor in Rocket League).", "Switched off in the settings (Auto-Presets → Editor in Rocket League).");
    s.fix = { id: "own-bm", label: L("Einschalten und installieren", "Turn on and install"), blocked, enable: true };
    return s;
  }
  if (own.dll && own.line && own.same) {
    s.state = "ok";
    s.headline = own.alive ? L("Installiert, läuft gerade in Rocket League.", "Installed, running in Rocket League right now.") : L("Installiert und aktuell.", "Installed and up to date.");
  } else {
    s.state = "fix";
    s.headline = own.dll && !own.same ? L("Eine ältere Version ist installiert.", "An older version is installed.") : L("Noch nicht installiert.", "Not installed yet.");
    s.fix = { id: "own-bm", label: own.dll ? L("Aktualisieren", "Update") : L("Installieren", "Install"), blocked };
    if (own.last && !own.last.ok && own.last.why) s.notes.push({ kind: "warn", text: L(`Letzter Versuch: ${own.last.why}`, `Last attempt: ${own.last.why}`) });
  }
  if (facts.quarantine && facts.quarantine.own) s.notes.push({ kind: "bad", text: antivirusText(facts, "RLCareerCore.dll") });
  if (facts.careerPlus) {
    s.notes.push({
      kind: "",
      text: L(
        "RL Career+ (eine andere Mod) lädt sein BakkesMod-Plugin auch hier. BoostHub schaltet dessen Anzeigetafel vor seinen Spielen aus. Brauchst du RL Career+ nicht mehr: starte es einmal in der neuesten Version und schliesse es wieder, dann lädt sein Plugin nicht mehr mit.",
        "RL Career+ (another mod) loads its BakkesMod plugin here too. BoostHub switches its scoreboard off before its own matches. If you no longer use RL Career+: start its newest version once and close it again, then its plugin no longer loads."
      ),
    });
  }
  return s;
}

function stepBots(facts) {
  const s = base("bots", L("Bots (RLBot und Python)", "Bots (RLBot and Python)"), L(
    "Deine Gegner und Mitspieler sind Community-Bots (z. B. Nexto). Sie laufen über RLBot, ein Programm mit Python. RL Career Hub bringt beides mit, du installierst nichts davon selbst. Ohne sie gehen keine 1v1- und 2v2-Spiele und kein Zuschauen.",
    "Your opponents and team mates are community bots (Nexto, for example). They run through RLBot, a program using Python. RL Career Hub ships both; you install none of it yourself. Without them there are no 1v1 and 2v2 matches and no watching."
  ));
  if (!facts.hub || facts.bots == null) return unknownStep(s);
  if (facts.bots) {
    s.state = "ok";
    s.headline = L("Vorhanden.", "Present.");
    return s;
  }
  s.state = "you";
  s.headline = L("Die Community-Bots sind noch nicht installiert.", "The community bots are not installed yet.");
  s.notes.push({
    kind: "",
    text: L(
      "Öffne eine Karriere: Dort bietet dir der Hub an, sie zu installieren (einmalig, rund 320 MB). Klappt das nicht, installiere RL Career Hub neu und starte danach \"Repair or update RLC BoostHub\" im BoostHub-Ordner.",
      "Open a career: the hub offers to install them there (once, about 320 MB). If that does not work, install RL Career Hub again, then run \"Repair or update RLC BoostHub\" in the BoostHub folder."
    ),
  });
  return s;
}

function stepPlugins(facts) {
  const s = base("plugins", L("BoostHub-Plugins", "BoostHub plugins"), L(
    "BoostHub besteht aus Plugins: jedes bringt einen Teil, zum Beispiel Ranked, Turniere oder die Auto-Presets. Die eingebauten sind normalerweise alle an. Hier siehst du, welche aus sind; jedes kannst du später unter Einstellungen → Plugins einzeln schalten.",
    "BoostHub is made of plugins: each brings one part, for example Ranked, tournaments or the car presets. The built-in ones are normally all on. Here you see which are off; you can switch each one later under Settings → Plugins."
  ));
  const list = Array.isArray(facts.plugins) ? facts.plugins : null;
  if (!list) return unknownStep(s);
  const builtin = list.filter((p) => p.source === "builtin");
  const off = builtin.filter((p) => !p.enabled);
  const broken = list.filter((p) => p.enabled && p.status === "error");
  if (!off.length) {
    s.state = "ok";
    s.headline = L(`Alle ${builtin.length} eingebauten Plugins sind an.`, `All ${builtin.length} built-in plugins are on.`);
  } else {
    s.state = "fix";
    s.headline = off.length === 1 ? L("1 eingebautes Plugin ist aus.", "1 built-in plugin is off.") : L(`${off.length} eingebaute Plugins sind aus.`, `${off.length} built-in plugins are off.`);
    for (const p of off) s.items.push({ label: p.name || p.id, state: "warn", text: L("aus", "off") });
    s.fix = { id: "plugins", label: L("Alle einschalten", "Turn all on"), blocked: null };
  }
  for (const p of broken) s.items.push({ label: p.name || p.id, state: "bad", text: L("Problem: siehe Einstellungen → Plugins", "Problem: see Settings → Plugins") });
  if (facts.restartNeeded) s.notes.push({ kind: "warn", text: L("Änderungen an Plugins gelten nach einem Neustart. Am Ende der Einrichtung kannst du neu starten.", "Plugin changes take effect after a restart. You can restart at the end of the setup.") });
  return s;
}

function stepUpdates(facts) {
  const s = base("updates", L("Updates", "Updates"), L(
    "BoostHub wird laufend besser. Mit automatischen Updates schaut es beim Start auf GitHub nach einer neuen Version, lädt nur die Teile, die sich geändert haben (zum Beispiel ein einzelnes Plugin), prüft jede Datei und spielt sie ein, bevor Rocket League öffnet. Spielstände und Einstellungen bleiben, wie sie sind. Ohne automatische Updates fragt BoostHub GitHub nie von sich aus; unter Einstellungen → Updates kannst du jederzeit selbst prüfen oder es umstellen.",
    "BoostHub keeps getting better. With automatic updates it looks on GitHub for a new version at the start, downloads only the parts that changed (for example a single plugin), checks every file and puts them in before Rocket League opens. Saves and settings stay as they are. Without automatic updates BoostHub never asks GitHub by itself; under Settings → Updates you can check yourself or change this at any time."
  ));
  const u = facts.updates;
  if (!u) return unknownStep(s);
  if (u.dev) {
    s.state = "info";
    s.headline = L("Entwickler-Installation: Updates kommen hier über git.", "Developer install: updates come through git here.");
    return s;
  }
  s.state = u.auto ? "ok" : "info";
  s.headline = u.auto ? L("Automatische Updates sind an.", "Automatic updates are on.") : L("Automatische Updates sind aus.", "Automatic updates are off.");
  s.toggles.push({
    key: "autoUpdate",
    label: L("Automatische Updates", "Automatic updates"),
    text: L("Neue Versionen selbst suchen, laden und einspielen, bevor Rocket League öffnet", "Look for new versions, download them and put them in before Rocket League opens"),
    value: !!u.auto,
  });
  s.toggles.push({
    key: "updateBetas",
    label: L("Auch Beta-Versionen", "Beta versions too"),
    text: L("Neues früher, dafür noch nicht ganz fertig", "New things sooner, but not quite finished"),
    value: u.betas !== false,
  });
  return s;
}

function stepSaves(facts) {
  const s = base("saves", L("Deine Spielstände", "Your saves"), L(
    "BoostHub läuft auf einer eigenen Kopie von RL Career Hub, mit eigenem Ordner für Spielstände. Beim Installieren wurden deine Karrieren von RL Career Hub übernommen (falls es welche gab); das Original bleibt unberührt. Hier steht nur, woher sie kommen: nichts wird geändert.",
    "BoostHub runs on its own copy of RL Career Hub, with its own folder for saves. When it was installed, your careers were taken over from RL Career Hub (if there were any); the original stays untouched. This only shows where they come from: nothing is changed."
  ));
  s.state = "info";
  const sv = facts.saves || {};
  const n = Number(sv.count) || 0;
  s.headline =
    n === 1 ? L("1 Spielstand in diesem BoostHub.", "1 save in this BoostHub.")
    : n ? L(`${n} Spielstände in diesem BoostHub.`, `${n} saves in this BoostHub.`)
    : L("Noch keine Spielstände.", "No saves yet.");
  // a career that is simply missing from the list looks like a career the hub has eaten
  const broken = Array.isArray(sv.broken) ? sv.broken : [];
  if (broken.length) {
    s.state = "you";
    s.headline = broken.length === 1 ? L("1 Spielstand ist beschädigt.", "1 save is damaged.") : L(`${broken.length} Spielstände sind beschädigt.`, `${broken.length} saves are damaged.`);
    for (const b of broken) s.lines.push([L("Beschädigt", "Damaged"), `${b.id}.json`]);
    s.notes.push({ kind: "warn", text: L("Diese Karrieren fehlen in der Liste, weil sich weder die Datei noch eine Sicherung davon lesen lässt. BoostHub ändert nichts an den Dateien. Hast du anderswo eine Kopie, lege sie unter demselben Namen in den Ordner und starte den Hub neu.", "These careers are missing from the list because neither the file nor a backup of it can be read. BoostHub does not touch the files. If you have a copy somewhere else, put it into the folder under the same name and restart the hub.") });
  }
  if (sv.dir) s.lines.push([L("Ordner", "Folder"), sv.dir]);
  const inst = sv.install;
  if (inst) {
    if (inst.hubDir) s.lines.push([L("Übernommen von RL Career Hub in", "Taken over from RL Career Hub in"), String(inst.hubDir)]);
    if (inst.savesFrom) s.lines.push([L("Spielstände kamen aus", "Saves came from"), String(inst.savesFrom)]);
    if (inst.installedAt) s.lines.push([L("Installiert am", "Installed on"), String(inst.installedAt).slice(0, 10)]);
  } else if (sv.root === null) {
    s.notes.push({ kind: "", text: L("Keine install.json gefunden: wahrscheinlich eine Entwickler-Installation.", "No install.json found: probably a developer install.") });
  }
  if (!n) s.notes.push({ kind: "", text: L("Starte im Hauptmenü eine neue Karriere. Karrieren aus RL Career Hub werden nur beim ersten Installieren übernommen; was du danach dort spielst, bleibt dort.", "Start a new career in the main menu. Careers from RL Career Hub are only taken over at the first install; what you play there afterwards stays there.") });
  if (sv.dir) s.actions.push({ id: "open-saves", label: L("Ordner öffnen", "Open the folder") });
  return s;
}

function stepTrouble(facts) {
  const s = base("trouble", L("Wenn ein Spiel nicht startet", "When a match does not start"), L(
    "Die häufigste Meldung im Discord ist \"BakkesMod did not connect to this game\". Sie heisst: Rocket League lief, aber der Hub hat BakkesMod darin nicht erreicht. Die üblichen Gründe stehen unten, mit dem, was wir davon prüfen konnten.",
    "The most common message on the Discord is \"BakkesMod did not connect to this game\". It means: Rocket League was running, but the hub could not reach BakkesMod inside it. The usual reasons are below, with what we could check of them."
  ));
  const r = facts.rcon || {};
  const port = r.port || 9002;
  const c = (facts.hubPart && facts.hubPart.checks) || null;
  const noBm = !facts.bm || !facts.bm.dir;

  // 1. BakkesMod in the game
  if (facts.rlRunning === true) {
    s.items.push(
      r.injected === true ? { label: L("BakkesMod ist in Rocket League geladen", "BakkesMod is loaded in Rocket League"), state: "ok", text: null }
      : r.injected === false ? { label: L("BakkesMod ist nicht in Rocket League geladen", "BakkesMod is not loaded in Rocket League"), state: "bad", text: notInjectedText(facts.rlNoEac) }
      : { label: L("BakkesMod in Rocket League", "BakkesMod in Rocket League"), state: "info", text: L("liess sich nicht prüfen", "could not be checked") }
    );
  } else {
    s.items.push({ label: L("BakkesMod in Rocket League", "BakkesMod in Rocket League"), state: "info", text: L("nur prüfbar, während Rocket League läuft; der Hub startet BakkesMod vor jedem Spiel selbst", "only checkable while Rocket League runs; the hub starts BakkesMod itself before every match") });
  }
  // 2. plugins loaded, remote control on
  if (noBm) s.items.push({ label: L("BakkesMod installiert", "BakkesMod installed"), state: "bad", text: L("siehe Schritt 2", "see step 2") });
  else if (c) {
    const loaded = isOk(c.plugin) && isOk(c.autoload) && isOk(c.rconPlugin);
    s.items.push({ label: L("Karriere-Plugin und Fernsteuerung werden geladen", "Career plugin and remote control are loaded"), state: loaded ? "ok" : "bad", text: loaded ? null : L("siehe Schritt 3: Reparieren", "see step 3: Repair") });
    s.items.push({ label: L("Fernsteuerung (RCON) eingeschaltet", "Remote control (RCON) switched on"), state: isOk(c.rconEnabled) && isOk(c.allowlist) ? "ok" : "bad", text: isOk(c.rconEnabled) && isOk(c.allowlist) ? null : L("siehe Schritt 3: Reparieren", "see step 3: Repair") });
  }
  // 3. the port
  const owner = r.owner ? String(r.owner) : null;
  const portLabel = L(`Port ${port} für die Fernsteuerung`, `Port ${port} for the remote control`);
  if (r.state === "free") s.items.push({ label: portLabel, state: "ok", text: L("frei: kein anderes Programm benutzt ihn", "free: no other program uses it") });
  else if (r.state === "listening") s.items.push({ label: portLabel, state: "ok", text: L("BakkesMod hört darauf, in Rocket League", "BakkesMod listens on it, inside Rocket League") });
  else if (r.state === "busy")
    s.items.push({
      label: portLabel,
      state: "bad",
      text: L(
        `belegt von ${owner || "einem anderen Programm"}. Schliesse es vor dem Spiel, oder gib BakkesMod einen anderen Port: rcon_port in config.cfg.`,
        `used by ${owner || "another program"}. Close it before the match, or give BakkesMod another port: rcon_port in config.cfg.`
      ),
    });
  else if (r.state === "silent")
    s.items.push({ label: portLabel, state: "warn", text: L("Rocket League läuft, aber niemand hört darauf: BakkesMod ist nicht im Spiel oder seine Fernsteuerung ist aus.", "Rocket League runs, but nothing listens on it: BakkesMod is not in the game or its remote control is off.") });
  else s.items.push({ label: portLabel, state: "info", text: L("liess sich nicht prüfen", "could not be checked") });
  // 4. antivirus
  const q = facts.quarantine || {};
  if (q.hub || q.own || q.rcon) s.items.push({ label: L("Antivirenprogramm", "Antivirus"), state: "bad", text: antivirusText(facts, [q.hub && "rlcareermode.dll", q.own && "RLCareerCore.dll", q.rcon && "rconplugin.dll"].filter(Boolean).join(", ")) });
  else s.items.push({ label: L("Antivirenprogramm", "Antivirus"), state: "info", text: L(`Verschwindet nach einem Reparieren eine DLL wieder, hat sie das Antivirenprogramm genommen: Ausnahme für ${pluginsFolder(facts)} hinzufügen.`, `If a DLL vanishes again after a repair, the antivirus took it: add an exception for ${pluginsFolder(facts)}.`) });
  // 5. BakkesMod and the Rocket League version
  const bm = facts.bm || {};
  const build = facts.rl && facts.rl.buildId ? String(facts.rl.buildId) : null;
  const builds = Array.isArray(bm.supportedBuilds) ? bm.supportedBuilds.map(String) : [];
  if (!noBm && build && builds.length) {
    const fits = builds.includes(build);
    s.items.push({
      label: L("BakkesMod passt zur Rocket-League-Version", "BakkesMod fits the Rocket League version"),
      state: fits ? "ok" : "warn",
      text: fits ? null : L("Nach einem Rocket-League-Update braucht BakkesMod ein eigenes Update: öffne BakkesMod und lass es aktualisieren. Nach grossen Updates dauert das manchmal ein paar Stunden.", "After a Rocket League update BakkesMod needs its own update: open BakkesMod and let it update. After big updates this sometimes takes a few hours."),
    });
  }
  // the popup players send most: BakkesMod's own message when it cannot get into a game with anti-cheat
  s.notes.push({
    kind: "",
    text: L(
      "Meldet BakkesMod \"injection was unsuccessful ... vc_redist.x64.exe\"? Fast immer lief Rocket League mit Anti-Cheat (normal über Epic oder Steam gestartet). Dort kann BakkesMod seit April 2026 nicht mehr hinein, das Windows-Paket fehlt meist gar nicht. Wähle \"No\", schliesse Rocket League und starte das Spiel aus dem Hub: Er öffnet Rocket League ohne Anti-Cheat. Startest du Rocket League selbst, dann mit der Option \"ohne Anti-Cheat\" (bei Epic das Startargument -noeac).",
      "BakkesMod says \"injection was unsuccessful ... vc_redist.x64.exe\"? Almost always Rocket League was running with anti-cheat (started normally from Epic or Steam). Since April 2026 BakkesMod cannot get into that game; the Windows package is usually not missing at all. Choose \"No\", close Rocket League and start the match from the hub: it opens Rocket League without anti-cheat. If you start Rocket League yourself, use the \"without anti-cheat\" option (on Epic the launch argument -noeac)."
    ),
  });
  const bad = s.items.some((x) => x.state === "bad");
  const warn = s.items.some((x) => x.state === "warn");
  s.state = bad || warn ? "you" : "ok";
  s.headline = bad || warn ? L("Hier ist etwas zu tun, siehe unten.", "Something to do here, see below.") : L("Nichts gefunden, was ein Spiel aufhält.", "Nothing found that would stop a match.");
  s.actions.push({ id: "recheck", label: L("Nochmal prüfen", "Check again") });
  if (!noBm) s.actions.push({ id: "open-bm-folder", label: L("Plugin-Ordner öffnen", "Open the plugins folder") });
  return s;
}

// ------------------------------------------------------------------ helpers

/**
 * What to do when BakkesMod is not in the running game, by how the game was started (facts.rlNoEac): with its
 * anti-cheat BakkesMod cannot get in (and BakkesMod blames a missing vc_redist); without it the usual causes stay.
 */
function notInjectedText(noEac) {
  const restart = L("Der Hub startet BakkesMod vor dem nächsten Spiel selbst; läuft BakkesMod als Administrator, sag bei der Windows-Frage \"Ja\".", "The hub starts BakkesMod itself before the next match; if BakkesMod runs as administrator, answer \"Yes\" when Windows asks.");
  const join = (a, b) => ({ de: a.de + " " + b.de, en: a.en + " " + b.en });
  if (noEac === false)
    return L(
      "Rocket League läuft mit Anti-Cheat (normal über Epic oder Steam gestartet). Dort kann BakkesMod nicht hinein. Schliesse Rocket League und starte das Spiel aus dem Hub: Er öffnet Rocket League ohne Anti-Cheat. Die BakkesMod-Meldung \"injection was unsuccessful ... vc_redist\" kommt genau davon: dort \"No\" wählen.",
      "Rocket League runs with anti-cheat (started normally from Epic or Steam). BakkesMod cannot get into it. Close Rocket League and start the match from the hub: it opens Rocket League without anti-cheat. BakkesMod's message \"injection was unsuccessful ... vc_redist\" comes from exactly this: choose \"No\" there."
    );
  if (noEac === true)
    return join(
      L("Rocket League läuft ohne Anti-Cheat, trotzdem ist BakkesMod nicht drin. Schliesse Rocket League.", "Rocket League runs without anti-cheat, still BakkesMod is not in it. Close Rocket League."),
      join(restart, L("Meldet BakkesMod dabei \"injection was unsuccessful ... vc_redist\", fehlt wirklich ein Windows-Paket: installiere \"Microsoft Visual C++ Redistributable\" (x64) von Microsoft und starte den PC neu.", "If BakkesMod then says \"injection was unsuccessful ... vc_redist\", a Windows package really is missing: install \"Microsoft Visual C++ Redistributable\" (x64) from Microsoft and restart the PC."))
    );
  return join(join(L("Schliesse Rocket League.", "Close Rocket League."), restart), L("Lief Rocket League mit Anti-Cheat (normal über Epic oder Steam gestartet), kann BakkesMod nicht hinein: starte das Spiel aus dem Hub, er öffnet Rocket League ohne Anti-Cheat.", "If Rocket League ran with anti-cheat (started normally from Epic or Steam), BakkesMod cannot get in: start the match from the hub, it opens Rocket League without anti-cheat."));
}

function base(id, title, what) {
  return { id, title, what, state: "info", headline: null, lines: [], items: [], notes: [], fix: null, actions: [], toggles: [] };
}
function unknownStep(s) {
  s.state = "info";
  s.headline = L("Liess sich nicht prüfen: diese Version von RL Career Hub gibt es nicht preis. Die Setup-Seite von RL Career Hub zeigt es.", "Could not be checked: this version of RL Career Hub does not tell. RL Career Hub's Setup page shows it.");
  return s;
}
function offStep(s, text) {
  s.state = "off";
  s.headline = text;
  return s;
}

// ------------------------------------------------------------------ a new install: what the player decides (boot/first-setup.js)

const mbText = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)} GB` : `${Math.max(1, Math.round(n))} MB`);
const R = (label, value) => ({ label, value });
const SIZE = L("Grösse", "Size"), WHERE = L("Kommt hierhin", "Goes here"), WITHOUT = L("Ohne das", "Without it"), OFF = L("Später ändern", "Change it later");
const YES = L("Ja, installieren", "Yes, install it"), NO = L("Nein, weglassen", "No, leave it out");

/** the parts of BoostHub a player can leave out as a whole; what is not listed is needed by the rest */
const PARTS = [
  { id: "online", label: L("Ranked und mit Freunden", "Ranked and with friends"), text: L("Rangliste, Turniere, gemeinsame Karriere", "Ranked ladder, tournaments, a career together"), plugins: ["ranked", "ranked-tournaments", "together", "coop", "rivals"] },
  { id: "social", label: L("Social Media und Streams", "Social media and streams"), text: L("Y, Creator-Karriere, Livestream", "Y, creator career, livestream"), plugins: ["y-social", "creator-hub", "creator-career", "creator-path", "creator-challenges"] },
  { id: "life", label: L("Leben neben dem Spiel", "Life besides the game"), text: L("Geld, Alltag, Form, Medien und Berater", "Money, daily life, form, media and agents"), plugins: ["lifestyle", "lifestyle-plus", "media-agents-drama", "live-meta-politics", "wellbeing"] },
  { id: "sound", label: L("Ton", "Sound"), text: L("Menümusik, Tormusik, Kommentar, Publikum", "Menu music, goal music, casters, crowd"), plugins: ["menu-music", "goal-music", "commentator", "crowd", "squad-voice"] },
  { id: "items", label: L("Decals und Drops", "Decals and drops"), text: L("Gratis-Decals, Inventar, Drops, Shop", "Free decals, inventory, drops, shop"), plugins: ["free-decals", "inventory", "drops", "boost-pass", "esports-shop", "goal-explosions", "season-rewards"] },
];

function stepPosters(f) {
  const s = base("posters", L("Plakate in der Arena", "Posters in the arena"), L(
    "Bei Majors und Opens hängen die Banner der Gastgeberstadt in der Arena. Das ist ein Teil von RL Career Hub: vor dem Match legt es dafür Dateien in den Ordner von Rocket League, danach nimmt es sie wieder weg.",
    "At Majors and Opens the host city's banners hang in the arena. This is a part of RL Career Hub: before the match it puts files into Rocket League's folder for that, and takes them away afterwards."
  ));
  const at = String((f.rl && (f.rl.exe || f.rl.dir)) || "").replace(/[\\/]+Binaries[\\/].*$/i, "").replace(/[\\/]+[^\\/]*\.exe$/i, "");
  s.dir = at ? `${at}\\TAGame\\CookedPCConsole\\mods\\rlcareer` : null;
  return s;
}
function stepVoices(f) {
  const s = base("voices", L("Stimmen der Kommentatoren", "The casters' voices"), L(
    "Zwei Kommentatoren reden während deiner Spiele. Die Stimmen sind am Computer gemacht (freies Modell), kein echter Mensch. Sie werden erst jetzt aus dem Internet geladen, wenn du sie willst.",
    "Two casters talk during your matches. The voices are made by a computer (a free model), no real person. They are only loaded from the internet now, if you want them."
  ));
  const v = f.voices;
  if (v && v.installed) (s.state = "ok"), (s.headline = L("Installiert.", "Installed."));
  else if (v && v.loading) (s.state = "work"), (s.part = v.part), (s.headline = L("Werden geladen …", "Loading …"));
  else if (v && v.error) (s.state = "fix"), (s.headline = L("Das Laden hat nicht geklappt.", "Loading did not work."));
  return s;
}
function stepDesktop() {
  return base("desktop", L("Symbol auf dem Desktop", "Icon on the desktop"), L(
    "Du hast jetzt zwei Symbole: «RLC BoostHub» und das alte «RL Career Hub». Viele klicken aus Versehen auf das alte und wundern sich, dass BoostHub fehlt. Wenn du willst, öffnen beide BoostHub.",
    "You have two icons now: \"RLC BoostHub\" and the old \"RL Career Hub\". Many click the old one by mistake and wonder where BoostHub is. If you like, both open BoostHub."
  ));
}

/** what one can choose at a step: rows that say what it means, and the answers. Nothing is chosen beforehand */
function choiceOf(key, s, f) {
  const j = f.first;
  const bmDir = f.bm && f.bm.dir;
  const opt = (id, label) => ({ id, label });
  if (key === "saves") return { rows: [R(L("Gefunden", "Found"), L(`${j.saves} Spielstände von RL Career Hub`, `${j.saves} saves of RL Career Hub`)), R(SIZE, mbText(j.savesMb || 1)), R(L("Von hier", "From here"), j.from), R(WITHOUT, L("Du fängst leer an. Im normalen RL Career Hub bleibt alles, wie es ist.", "You start empty. In the plain RL Career Hub everything stays as it is.")), R(L("Wann", "When"), L("Beim Neustart am Ende der Einrichtung, als Kopie", "At the restart at the end of the setup, as a copy"))], options: [opt("yes", L("Ja, kopieren", "Yes, copy them")), opt("no", L("Nein, leer anfangen", "No, start empty"))] };
  if (key === "bots") return { rows: [R(SIZE, L(`${mbText(j.bots.mb)}, ${j.bots.files} Dateien`, `${mbText(j.bots.mb)}, ${j.bots.files} files`)), R(L("Von hier", "From here"), L("Kopie aus deinem RL Career Hub, kein Download", "A copy from your RL Career Hub, no download")), R(WITHOUT, L("Keine 1v1- und 2v2-Spiele und kein Zuschauen. RL Career Hub fragt dich in der Karriere noch einmal.", "No 1v1 and 2v2 matches and no watching. RL Career Hub asks you once more in the career.")), R(L("Dauer", "Takes"), L("Je nach PC unter einer Minute bis ein paar Minuten. Du kannst solange weitermachen.", "From under a minute to a few minutes, by PC. You can go on meanwhile."))], options: [opt("yes", L("Ja, kopieren", "Yes, copy them")), opt("no", NO)] };
  if (key === "bm") return { rows: [R(SIZE, L("2 kleine Dateien (Menü und Montage-Editor) und 2 Zeilen in der Plugin-Liste von BakkesMod", "2 small files (menu and montage editor) and 2 lines in BakkesMod's list of plugins")), R(WHERE, bmDir ? `${bmDir}\\plugins` : L("In den Ordner von BakkesMod, sobald es da ist", "Into BakkesMod's folder, once it is there")), R(WITHOUT, L("Das Menü läuft in einem eigenen Fenster statt in Rocket League. Kein Auto-Editor, keine Decals und keine Hinweise im Spiel.", "The menu runs in its own window instead of inside Rocket League. No car editor, no decals and no notices in the game.")), R(OFF, L("Einstellungen, Auto-Presets, Editor in Rocket League", "Settings, Auto-Presets, Editor in Rocket League"))], options: [opt("yes", YES), opt("no", NO)] };
  if (key === "posters") return { rows: [R(SIZE, L("Etwa 10 MB pro Arena", "About 10 MB for each arena")), R(WHERE, s.dir || L("In den Ordner von Rocket League", "Into Rocket League's folder")), R(WITHOUT, L("Du siehst die normalen Banner. Sonst ändert sich nichts.", "You see the normal banners. Nothing else changes.")), R(OFF, L("Einstellungen, Rocket League offen lassen, Event-Plakate", "Settings, Keep Rocket League open, Event posters"))], options: [opt("yes", L("Ja, erlauben", "Yes, allow it")), opt("no", L("Nein, nichts in diesen Ordner", "No, nothing into that folder"))] };
  if (key === "voices") return { rows: [R(SIZE, L(`${(f.voices && f.voices.mb) || 115} MB Download`, `${(f.voices && f.voices.mb) || 115} MB download`)), R(WHERE, L("In den Ordner von BoostHub", "Into BoostHub's folder")), R(WITHOUT, L("Der Kommentar kommt nur als Text.", "The casters only come as text.")), R(OFF, L("Einstellungen, Kommentar", "Settings, Commentary"))], options: [opt("yes", L("Ja, laden", "Yes, load them")), opt("no", NO)] };
  if (key === "plugins") return { rows: [R(SIZE, L("Schon dabei, es wird nichts geladen", "Already here, nothing is loaded")), R(WITHOUT, L("Diese Seiten fehlen dann im Menü.", "Those pages are then missing in the menu.")), R(OFF, L("Einstellungen, Plugins", "Settings, Plugins"))], options: [opt("yes", L("Alles behalten", "Keep everything")), opt("no", L("Selber auswählen", "Choose myself"))] };
  if (key === "desktop") return { rows: [R(L("Was sich ändert", "What changes"), L("Nur dieses eine Symbol. RL Career Hub selbst bleibt und steht weiter im Startmenü.", "Only this one icon. RL Career Hub itself stays, and is still in the Start menu.")), R(OFF, L("Einstellungen, Setup", "Settings, Setup"))], options: [opt("yes", L("Beide öffnen BoostHub", "Both open BoostHub")), opt("no", L("Altes Symbol so lassen", "Leave the old icon"))] };
  if (key === "updates") return { rows: [R(WITHOUT, L("BoostHub fragt nie selbst im Internet nach. Du suchst neue Versionen von Hand unter Einstellungen.", "BoostHub never asks the internet by itself. You look for new versions by hand in the settings.")), R(OFF, L("Einstellungen, BoostHub", "Settings, BoostHub"))], options: [opt("yes", L("Automatisch", "Automatic")), opt("no", L("Nur wenn ich suche", "Only when I look"))] };
  return null;
}
const SAID = {
  saves: { no: L("Du fängst leer an.", "You start empty.") },
  bots: { no: L("Nicht kopiert.", "Not copied.") },
  bm: { no: L("Nicht installiert, wie du es wolltest.", "Not installed, as you wanted.") },
  posters: { yes: L("Erlaubt.", "Allowed."), no: L("Es kommt nichts in den Ordner von Rocket League.", "Nothing goes into Rocket League's folder.") },
  voices: { no: L("Nicht geladen.", "Not loaded.") },
  plugins: { yes: L("Alles bleibt an.", "Everything stays on."), no: L("Selber ausgewählt.", "Chosen by yourself.") },
  desktop: { yes: L("Beide Symbole öffnen BoostHub.", "Both icons open BoostHub."), no: L("Das alte Symbol bleibt, wie es war.", "The old icon stays as it was.") },
  updates: {},
};
const STEP_OF = { saves: "saves", bots: "bots", bm: "own-bm", posters: "posters", voices: "voices", plugins: "plugins", desktop: "desktop", updates: "updates" };

/** a step of a new install: asked (state "ask"), or what came of the answer */
function decide(s, key, f) {
  const j = f.first;
  const a = j.answers[key];
  s.choice = { key, value: a, ...choiceOf(key, s, f) };
  if (key === "saves") s.what = L("BoostHub ist eine eigene Kopie von RL Career Hub mit eigenen Spielständen. Du hast schon Karrieren in RL Career Hub. Sollen sie auch hier sein?", "BoostHub is its own copy of RL Career Hub, with its own saves. You have careers in RL Career Hub already. Shall they be here too?");
  if (key === "plugins") s.what = L("BoostHub besteht aus vielen Teilen. Im Moment sind alle an. Du kannst Teile ausschalten, die du nicht willst.", "BoostHub is made of many parts. Right now all of them are on. You can switch off parts you do not want.");
  if (key === "updates") s.toggles = a === "yes" ? s.toggles.filter((t) => t.key === "updateBetas") : [];
  if (a === null || a === "later") {
    if (s.state === "ok" && key === "bots") return delete s.choice, s; // they came another way
    s.state = "ask";
    s.fix = null;
    s.items = [];
    s.notes = [];
    s.lines = [];
    s.headline = a === "later" ? L("Noch offen. Bis dahin passiert hier nichts.", "Still open. Until then nothing happens here.") : ["plugins", "desktop", "updates"].includes(key) ? L("Du entscheidest.", "You decide.") : L("Noch nichts installiert. Du entscheidest.", "Nothing installed yet. You decide.");
    return s;
  }
  const words = SAID[key][a];
  if (words) {
    s.headline = words;
    s.state = a === "yes" ? "ok" : "info";
    if (a === "no") (s.fix = null), (s.notes = []), (s.items = []);
  }
  if (a === "yes" && key === "saves") {
    const d = j.did.saves;
    s.notes = [];
    if (j.todo.saves) (s.lines = []), (s.state = d && d.error ? "you" : "ok"), (s.headline = d && d.error ? L(`Nicht kopiert: ${d.error}`, `Not copied: ${d.error}`) : L("Werden beim Neustart kopiert.", "Copied at the restart."));
    else (s.state = "ok"), (s.choice = null);
  }
  if (a === "yes" && key === "bots") {
    const w = f.copying;
    if (w && w.working) (s.state = "work"), (s.part = w.part), (s.notes = []), (s.headline = L(`Werden kopiert: ${mbText(w.mb)} von ${mbText(w.totalMb || j.bots.mb)}`, `Copying: ${mbText(w.mb)} of ${mbText(w.totalMb || j.bots.mb)}`));
    else if (s.state !== "ok") {
      s.state = "fix";
      s.notes = [];
      s.headline = w && w.error === "space" ? L("Zu wenig Platz auf dem Laufwerk.", "Not enough space on the drive.") : L("Noch nicht fertig kopiert.", "Not copied completely yet.");
      s.fix = { id: "bots", label: L("Weiter kopieren", "Go on copying"), blocked: null };
    } else s.choice = null;
  }
  if (a === "yes" && key === "voices" && s.state === "fix") s.fix = { id: "voices", label: L("Nochmal laden", "Load again"), blocked: null };
  if (key === "plugins" && a === "no") {
    s.choice.rows = [];
    const on = new Map((f.plugins || []).map((p) => [p.id, p.enabled]));
    s.toggles = PARTS.filter((p) => p.plugins.some((id) => on.has(id))).map((p) => ({ key: "part:" + p.id, label: p.label, text: p.text, value: p.plugins.some((id) => on.get(id)) }));
  }
  return s;
}

/** every step, in order @param {any} facts */
function steps(facts) {
  const f = facts || {};
  if (f.first && f.first.answers) {
    const list = [stepRl(f), stepBakkesMod(f), stepHubPart(f), stepSaves(f), stepBots(f), stepOwnPart(f), stepPosters(f), stepVoices(f), stepPlugins(f), stepDesktop(), stepUpdates(f), stepTrouble(f)];
    for (const [key, id] of Object.entries(STEP_OF)) if (key in f.first.answers) decide(list.find((s) => s.id === id), key, f);
    return list.filter((s) => s.choice || !["posters", "voices", "desktop"].includes(s.id));
  }
  return [stepRl(f), stepBakkesMod(f), stepHubPart(f), stepOwnPart(f), stepBots(f), stepPlugins(f), stepUpdates(f), stepSaves(f), stepTrouble(f)];
}

/**
 * The "all set" page: what works, what is missing and what that means.
 * @param {any[]} list steps() @param {any} facts
 */
function summary(list, facts) {
  const by = Object.fromEntries(list.map((s) => [s.id, s]));
  const ok = (id) => by[id] && by[id].state === "ok";
  const works = [L("Karriere, Menüs und alle Seiten von BoostHub", "Career, menus and every page of BoostHub")];
  const missing = [];
  const canPlay = ok("rl") && ok("bakkesmod") && ok("hub-bm");
  if (canPlay) works.push(L("Karriere-Spiele in Rocket League spielen, Ergebnisse zählen", "Play career matches in Rocket League, results count"));
  else
    missing.push({
      step: !ok("rl") ? "rl" : !ok("bakkesmod") ? "bakkesmod" : "hub-bm",
      title: !ok("rl") ? L("Rocket League", "Rocket League") : !ok("bakkesmod") ? L("BakkesMod", "BakkesMod") : L("RL Career Hub in BakkesMod", "RL Career Hub in BakkesMod"),
      means: L("Deine Spiele lassen sich nur simulieren, nicht in Rocket League spielen. Alles andere geht.", "Your matches can only be simulated, not played in Rocket League. Everything else works."),
    });
  if (ok("own-bm")) works.push(L("Auto-Editor und Hinweise direkt in Rocket League", "Car editor and notices right in Rocket League"));
  else if (by["own-bm"] && by["own-bm"].state !== "off" && !(by["own-bm"].choice && by["own-bm"].choice.value !== "yes"))
    missing.push({ step: "own-bm", title: L("BoostHub in BakkesMod", "BoostHub in BakkesMod"), means: L("Kein Auto-Editor, keine Hinweise, kein Aufgeben und kein Anstoss-Halten in Rocket League. Alles andere geht.", "No car editor, no notices, no forfeit and no kickoff hold in Rocket League. Everything else works.") });
  if (ok("bots")) works.push(L("1v1, 2v2 und Zuschauen mit den Community-Bots", "1v1, 2v2 and watching with the community bots"));
  else if (by.bots && by.bots.state === "you") missing.push({ step: "bots", title: L("Bots", "Bots"), means: L("Keine 1v1- und 2v2-Spiele und kein Zuschauen.", "No 1v1 and 2v2 matches and no watching.") });
  if (ok("updates")) works.push(L("Automatische Updates: neue Versionen kommen von selbst", "Automatic updates: new versions come by themselves"));
  if (by.plugins && by.plugins.state === "fix")
    missing.push({ step: "plugins", title: L("Plugins aus", "Plugins off"), means: L("Diese Teile von BoostHub fehlen, bis du sie einschaltest: " + by.plugins.items.filter((x) => x.state === "warn").map((x) => x.label).join(", "), "These parts of BoostHub are missing until you turn them on: " + by.plugins.items.filter((x) => x.state === "warn").map((x) => x.label).join(", ")) });
  if (by.trouble && by.trouble.state === "you" && canPlay) missing.push({ step: "trouble", title: L("Wenn ein Spiel nicht startet", "When a match does not start"), means: L("Ein Grund, warum der Hub BakkesMod im Spiel nicht erreichen könnte; siehe dort.", "A reason why the hub might not reach BakkesMod in the match; see there.") });
  // a new install: every answer once more, in one place
  const chose = list.filter((s) => s.choice !== undefined || (facts && facts.first && s.id === "saves" && facts.first.answers.saves)).map((s) => ({ step: s.id, title: s.title, state: s.state, text: s.headline }));
  const open = list.filter((s) => s.state === "ask").length;
  return { ready: missing.length === 0 && !open, works, missing, chose, open, restartNeeded: !!(facts && facts.restartNeeded) };
}

/** steps and summary in one object, what the window draws @param {any} facts */
function view(facts) {
  const list = steps(facts);
  return { steps: list, summary: summary(list, facts), ...(facts && facts.first ? { first: true, parts: PARTS.map((p) => ({ id: p.id, plugins: p.plugins })) } : {}) };
}

module.exports = { ORDER, LINKS, PARTS, STEP_OF, steps, summary, view };
