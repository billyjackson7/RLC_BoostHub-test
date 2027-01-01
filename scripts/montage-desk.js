// @ts-check
"use strict";
/**
 * Presses every button of the montage editor beside the game, in a home of its own that is thrown away afterwards:
 *
 *   node scripts/montage-desk.js            needs bakkesmod/build/montage_desk.exe (scripts\build-bakkesmod.cmd)
 *
 * The steps are bakkesmod/test/montage_desk*.txt. Nothing of the player's is touched, nothing is heard, no window opens.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const ROOT = path.join(__dirname, "..");
const EXE = path.join(ROOT, "bakkesmod", "build", "montage_desk.exe");

/** twelve seconds with a beat every half second */
function wav() {
  const rate = 48000;
  const n = rate * 12;
  const b = Buffer.alloc(44 + n * 4);
  b.write("RIFF", 0), b.writeUInt32LE(36 + n * 4, 4), b.write("WAVEfmt ", 8), b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24), b.writeUInt32LE(rate * 4, 28), b.writeUInt16LE(4, 32), b.writeUInt16LE(16, 34), b.write("data", 36), b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    const at = (i / rate) % 0.5;
    const v = Math.round(18000 * Math.exp(-at * 14) * Math.sin(2 * Math.PI * 60 * at));
    b.writeInt16LE(v, 44 + i * 4), b.writeInt16LE(v, 46 + i * 4);
  }
  return b;
}
/** the smallest picture there is */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

/** @param {string} steps @returns {Promise<{ steps: string, text: string, failed: number }>} */
function run(steps) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "boosthub-desk-"));
  const home = path.join(dir, "home");
  for (const d of ["Clips", "Music", "Pictures", "Projects"]) fs.mkdirSync(path.join(home, d), { recursive: true });
  fs.writeFileSync(path.join(home, "Clips", "Test.replay"), "no real one");
  fs.writeFileSync(path.join(home, "Music", "Beat.wav"), wav());
  fs.writeFileSync(path.join(home, "Pictures", "Bild.png"), PNG);
  return new Promise((done) => {
    let text = "";
    const p = spawn(EXE, [dir, path.join(ROOT, "bakkesmod", "test", steps), "--home", home], { windowsHide: true });
    p.stdout.on("data", (d) => (text += d));
    p.stderr.on("data", (d) => (text += d));
    p.on("close", (code) => {
      fs.rmSync(dir, { recursive: true, force: true });
      done({ steps, text, failed: code === null ? -1 : code });
    });
    p.on("error", (e) => done({ steps, text: String(e), failed: -1 }));
  });
}
module.exports = { run, EXE };

if (require.main === module)
  Promise.all(["montage_desk.txt", "montage_desk_pages.txt"].map(run)).then((all) => {
    for (const r of all) console.log(`== ${r.steps}\n${r.text}`);
    process.exitCode = all.some((r) => r.failed) ? 1 : 0;
  });
