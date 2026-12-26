#!/usr/bin/env node
// @ts-check
"use strict";

/**
 * Packs a plugin folder into the ZIP players install (Settings → Plugins → Install from a ZIP):
 *
 *   node scripts/pack-plugin.js <plugin folder> [--out <folder>]
 *
 * It checks the plugin first (scripts/check-plugin.js) and leaves out what players do not need: tests, typings,
 * node_modules, editor files. The finished ZIP is opened the way BoostHub opens it, so what is packed here installs.
 */

const fs = require("fs");
const path = require("path");
const { checkPlugin } = require("./check-plugin.js");
const { writeZip } = require("./make-release.js");
const { openPlugin } = require("../core/kernel/plugin-files.js");

const LEAVE_OUT = /^(node_modules|types|tests?|\.git|\.github|\.vscode|\.idea|dist)$/i;
const NO_FILE = /^(jsconfig|tsconfig|package-lock)\.json$|\.(test|spec)\.js$|\.(zip|log|psd|map)$|^(Thumbs\.db|\.DS_Store|desktop\.ini)$/i;

/** the files of the plugin that go into the ZIP, relative @param {string} dir */
function filesOf(dir) {
  /** @type {string[]} */
  const out = [];
  const walk = (/** @type {string} */ rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name.startsWith(".") || (e.isDirectory() ? LEAVE_OUT : NO_FILE).test(e.name)) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(r);
      else if (e.isFile()) out.push(r);
    }
  };
  walk("");
  return out;
}

/**
 * @param {string} folder @param {string} [out]
 * @returns {{ file: string, files: string[], warnings: string[] }}
 */
function packPlugin(folder, out) {
  const dir = path.resolve(folder);
  const { errors, warnings, manifest } = checkPlugin(dir);
  if (errors.length) throw new Error(`fix this first:\n  ${errors.join("\n  ")}`);
  const files = filesOf(dir);
  const target = path.join(path.resolve(out || process.cwd()), `${manifest.id}-${manifest.version}.zip`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  writeZip(files.map((f) => [path.join(dir, f), `${manifest.id}/${f}`]), target);
  try {
    openPlugin(fs.readFileSync(target));
  } catch (e) {
    fs.rmSync(target, { force: true });
    throw new Error(`BoostHub would not install this: ${/** @type {Error} */ (e).message}`);
  }
  return { file: target, files, warnings };
}

function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf("--out");
  const out = at >= 0 ? args.splice(at, 2)[1] : undefined;
  if (!args[0]) {
    console.log("usage: node scripts/pack-plugin.js <plugin folder> [--out <folder>]");
    process.exit(2);
  }
  try {
    const r = packPlugin(args[0], out);
    for (const w of r.warnings) console.log(`  ! ${w}`);
    console.log(`Made ${r.file} (${r.files.length} files)`);
  } catch (e) {
    console.error(`Not packed: ${/** @type {Error} */ (e).message}`);
    process.exit(1);
  }
}

if (require.main === module) main();

module.exports = { packPlugin, filesOf };
