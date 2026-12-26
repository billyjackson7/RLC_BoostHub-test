// @ts-check
"use strict";

/**
 * The plugins page's buttons "Install from a ZIP" and "Remove": the core's actions behind them.
 *
 * The window never names a file: the player picks it (Windows' own window, or the menu's list inside Rocket League),
 * it is opened and checked here, and what the window gets is what is in it and a number for the next step. Whoever
 * installs a plugin lets a stranger's code run with every right of the hub: the page says so before anything is
 * written, and nothing of the plugin runs before the next start.
 */

const fs = require("fs");
const path = require("path");
const { openPlugin, putPlugin, LIMIT } = require("../kernel/plugin-files");
const semver = require("../kernel/semver");

/**
 * @param {{ kernel: any, dir: string, electron: any, logger: any }} o dir: the player's plugins folder
 */
function setupPluginInstall({ kernel, dir, electron, logger }) {
  /** the ZIP that was looked into last, until it is installed @type {{ token: number, plugin: any } | null} */
  let waiting = null;
  let count = 0;
  const say = (/** @type {any} */ e) => ({ ok: false, code: (e && e.code) || "other", error: String((e && e.message) || e) });

  kernel.registerAction("core", "plugins.pick", async () => {
    waiting = null;
    const r = await electron.dialog.showOpenDialog({
      title: kernel.t({ de: "Plugin wählen (ZIP)", en: "Choose a plugin (ZIP)" }),
      filters: [{ name: "ZIP", extensions: ["zip"] }],
      properties: ["openFile"],
    });
    const file = r && !r.canceled && r.filePaths && r.filePaths[0];
    if (!file) return { ok: false, code: "cancelled" };
    try {
      if (fs.statSync(file).size > LIMIT.zip) throw Object.assign(new Error("the ZIP is too big"), { code: "big" });
      const plugin = openPlugin(fs.readFileSync(file), { coreVersion: kernel.version });
      const m = plugin.manifest;
      const there = kernel.plugins.get(m.id);
      if (there && there.source === "builtin") throw Object.assign(new Error(`"${m.id}" is a plugin of BoostHub itself`), { code: "builtin" });
      const missing = Object.keys(m.dependsOn).filter((d) => !kernel.plugins.get(d));
      waiting = { token: ++count, plugin };
      return {
        ok: true,
        token: waiting.token,
        plugin: { id: m.id, name: m.name, title: m.title || null, version: m.version, author: m.author || "", description: m.description || "", license: m.license || "" },
        uses: plugin.uses,
        missing,
        /** the version that is replaced, and whether that is a step back */
        before: there && there.manifest ? there.manifest.version : null,
        older: !!(there && there.manifest && semver.compare(m.version, there.manifest.version) < 0),
      };
    } catch (e) {
      logger.warn(`"${path.basename(file)}" was not installed:`, e);
      return say(e);
    }
  });

  kernel.registerAction("core", "plugins.install", (/** @type {any} */ p) => {
    const w = waiting;
    waiting = null; // one answer per question
    if (!w || !p || p.token !== w.token) return say(Object.assign(new Error("choose the file again"), { code: "gone" }));
    const { plugin } = w;
    try {
      putPlugin(dir, plugin);
      kernel.plugins.installed(plugin.manifest.id);
      logger.info(`plugin "${plugin.manifest.id}" ${plugin.manifest.version} was installed; it starts with the next start`);
      return { ok: true, restartNeeded: true };
    } catch (e) {
      logger.error(`plugin "${plugin.manifest.id}" could not be put in place:`, e);
      return say(e);
    }
  });

  // into Windows' recycle bin, never gone for good; what it kept in the saves stays there
  kernel.registerAction("core", "plugins.remove", async (/** @type {any} */ p) => {
    const rec = kernel.plugins.get(String((p && p.id) || ""));
    try {
      if (!rec || rec.source === "builtin") throw new Error("only plugins you installed can be removed");
      if (path.resolve(path.dirname(rec.dir)).toLowerCase() !== path.resolve(dir).toLowerCase()) throw new Error("its folder is somewhere else");
      if (fs.existsSync(rec.dir)) await electron.shell.trashItem(rec.dir);
      const off = kernel.plugins.removed(rec.id);
      logger.info(`plugin "${rec.id}" is in the recycle bin; it is gone with the next start`);
      return { ok: true, restartNeeded: true, alsoOff: off };
    } catch (e) {
      logger.error("a plugin could not be removed:", e);
      return say(e);
    }
  });
}

module.exports = { setupPluginInstall };
