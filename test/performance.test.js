"use strict";

/** Performance: the steps, Rocket League's graphics values, and that the player's own always come back. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const Module = require("module");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { tempDir } = require("./fixtures/temp");
const G = require("../core/plugins/performance/graphics");

const INI = "[SystemSettings]\r\nStaticDecals=True\r\nDynamicDecals=True\r\nDynamicShadows=True\r\nLightEnvironmentShadows=True\r\nMotionBlur=False\r\nDepthOfField=True\r\nAmbientOcclusion=True\r\nBloom=True\r\nbAllowLightShafts=True\r\nDistortion=True\r\nLensFlares=True\r\nbAllowHighQualityMaterials=True\r\nParticleLODBias=0\r\nDetailMode=2\r\nResX=1920\r\nScreenPercentage=100.000000\r\n\r\n[SystemSettingsMobile]\r\nBloom=True\r\nDetailMode=1\r\n";

test("the plan only ever makes it lighter than the player had it", () => {
  const own = G.read(INI);
  assert.equal(own.ScreenPercentage, "100.000000");
  const p = G.plan(own, { effects: "off", detail: "low", shadows: "as", resolution: "75" });
  assert.deepEqual([p.Bloom, p.DetailMode, p.DynamicShadows, p.ScreenPercentage, p.ParticleLODBias], ["False", "0", "True", "75.000000", "2"]);
  assert.deepEqual(G.plan(own, { effects: "as", detail: "as", shadows: "as", resolution: "100" }), own);
  const low = { ...own, ScreenPercentage: "60.000000", DetailMode: "0", ParticleLODBias: "3" };
  const q = G.plan(low, { effects: "as", detail: "low", shadows: "as", resolution: "75" });
  assert.deepEqual([q.ScreenPercentage, q.DetailMode, q.ParticleLODBias], ["60.000000", "0", "3"]);
});

test("the file: only the game's own section, everything else as it was", () => {
  const out = G.write(INI, { Bloom: "False", DetailMode: "0" });
  assert.match(out, /^\[SystemSettings\][\s\S]*Bloom=False\r\n[\s\S]*DetailMode=0\r\n/);
  assert.ok(out.endsWith("[SystemSettingsMobile]\r\nBloom=True\r\nDetailMode=1\r\n"));
  assert.equal(G.write(out, { Bloom: "True", DetailMode: "2" }), INI);
  assert.equal(G.read("nothing"), null);
});

/** a hub with a game that behaves like Rocket League: it takes "scale set" and writes all it has into its file */
function boot({ lose = 0 } = {}) {
  const base = tempDir("rlc-perf-");
  const docs = path.join(base, "Documents");
  const ini = path.join(docs, "My Games", "Rocket League", "TAGame", "Config", "TASystemSettings.ini");
  fs.mkdirSync(path.dirname(ini), { recursive: true });
  fs.writeFileSync(ini, INI);
  const builtin = path.join(base, "builtin");
  fs.cpSync(path.join(__dirname, "..", "core", "plugins", "performance"), path.join(builtin, "performance"), { recursive: true });
  for (const [id, settings] of Object.entries({ ingame: [["still", "select", "auto", ["auto", "on", "off"]], ["motion", "boolean", true]], "car-presets": [["decalMotion", "select", "all", ["all", "mine", "off"]]], clips: [["record", "boolean", true]] })) {
    const dir = path.join(builtin, id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "main.js"), "module.exports = () => {};");
    fs.writeFileSync(path.join(dir, "plugin.json"), JSON.stringify({ id, name: id, version: "1.0.0", main: "main.js", settings: settings.map(([key, type, def, options]) => ({ key, type, default: def, label: key, ...(options ? { options: options.map((value) => ({ value, label: value })) } : {}) })) }));
  }
  const load = Module._load;
  Module._load = function (id, ...rest) {
    return id === "electron" ? { app: { getPath: () => docs } } : load.call(this, id, ...rest);
  };
  const game = { on: true, pid: 77, has: G.read(INI), sent: 0 };
  const rcon = async (cmds) => {
    for (const c of cmds) {
      const m = /^unreal_command "scale set (\w+) (.+)"$/.exec(c);
      if (!m) continue;
      if (game.sent++ < lose) continue;
      game.has[m[1]] = m[2];
      fs.writeFileSync(ini, G.write(fs.readFileSync(ini, "latin1"), game.has), "latin1");
    }
  };
  const kernel = new Kernel({ coreVersion: "0.3.0-beta.40", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger: new Logger({ console: false }), pluginDirs: [{ path: builtin, builtin: true }] });
  kernel.game = { state: () => null, careerType: () => null, matchRunning: () => false, scopeGet: (_s, n) => (n === "rconSend" ? rcon : null), language: () => "en", save: () => {} };
  kernel.language = () => "en";
  kernel.rl.status = () => ({ alive: game.on, pid: game.pid, panels: true });
  kernel.start();
  return { kernel, game, ini, file: () => fs.readFileSync(ini, "latin1"), end: () => (kernel.stop(), (Module._load = load)) };
}
const until = async (ok, ms = 9000) => {
  const t = Date.now();
  while (!ok()) {
    if (Date.now() - t > ms) assert.fail("it never happened: " + ok);
    await new Promise((r) => setTimeout(r, 50));
  }
};

test("a step reaches the running game, the file stays the player's, and off brings everything back", async () => {
  const x = boot({ lose: 2 });
  try {
    const s = x.kernel.settings;
    s.set("clips", "record", true);
    s.set("performance", "level", "max");
    assert.deepEqual([s.get("ingame", "motion"), s.get("ingame", "still"), s.get("car-presets", "decalMotion"), s.get("clips", "record"), s.get("core", "lite")], [false, "on", "off", false, true]);
    await until(() => x.game.has.Bloom === "False" && x.game.has.DetailMode === "0" && x.game.has.ScreenPercentage === "75.000000");
    await until(() => x.file() === INI);
    assert.equal(x.game.has.MotionBlur, "False", "what the player had off stays off");
    s.set("performance", "level", "off");
    assert.deepEqual([s.get("ingame", "motion"), s.get("ingame", "still"), s.get("clips", "record"), s.get("core", "lite")], [true, "auto", true, false]);
    await until(() => x.game.has.Bloom === "True" && x.game.has.DetailMode === "2" && Number(x.game.has.ScreenPercentage) === 100);
    assert.equal(x.game.has.MotionBlur, "False");
    await until(() => x.file() === INI);
  } finally {
    x.end();
  }
});

test("one part by hand makes it a choice of one's own; a step after that and off again keep that choice", () => {
  const x = boot();
  try {
    const s = x.kernel.settings;
    s.set("performance", "level", "medium");
    s.set("performance", "detail", "low");
    assert.equal(s.get("performance", "level"), "own");
    assert.equal(s.get("performance", "effects"), "off");
    s.set("performance", "level", "off");
    assert.equal(s.get("performance", "effects"), "as");
    s.set("performance", "shadows", "off");
    assert.equal(s.get("performance", "level"), "own");
  } finally {
    x.end();
  }
});

test("the hub ends in the middle: the next start finds the player's values", async () => {
  const x = boot();
  x.kernel.settings.set("performance", "level", "full");
  await until(() => x.game.has.Bloom === "False" && x.file() === INI);
  // Rocket League writes its file once more, with ours in it, and both are gone
  fs.writeFileSync(x.ini, G.write(INI, x.game.has), "latin1");
  x.game.on = false;
  await until(() => x.file() === INI);
  x.end();
});

test("a bad match is told once, and only while nothing is switched on", () => {
  const x = boot();
  try {
    const said = [];
    x.kernel.events.on("ui:push", (m) => /slow/.test(m.name) && said.push(m.data));
    const bad = { seconds: 200, fps: 41, low: 18 };
    x.kernel.events.emit("bm:frames", { ...bad, fps: 144, low: 90 });
    x.kernel.events.emit("bm:frames", bad);
    x.kernel.events.emit("bm:frames", bad);
    assert.deepEqual(said, [{ fps: 41, low: 18 }]);
  } finally {
    x.end();
  }
});
