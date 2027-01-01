"use strict";

/**
 * Builds the casters' pack (core/plugins/commentator/voice/lines.bin and lines.json) after words.js or lines.js changed.
 * node scripts/build-caster-voices.js <folder with the voices> <python with soundfile> <folder with crowd .ogg files> [out folder]
 * The voices are the files of voice.js (FILES); the crowd is roar, ooh, murmur and clap, made of the same voices, layered.
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const DIR = path.join(__dirname, "..", "core", "plugins", "commentator");
const W = require(path.join(DIR, "voice", "words"));
const { CASTER } = require(path.join(DIR, "lines"));
const { open, wav } = require(path.join(DIR, "voice", "render"));

(async () => {
  const [voices, python, crowd, tmp] = process.argv.slice(2);
  const out = tmp || path.join(require("os").tmpdir(), "caster-voices");
  fs.mkdirSync(out, { recursive: true });
  const jobs = [];
  for (const kind of new Set([...Object.keys(CASTER), ...Object.keys(W.SPOKEN)])) {
    if (/^recap/.test(kind)) continue;
    const who = CASTER[kind].who;
    const list = [...new Set([...CASTER[kind].en.filter((x) => !x.includes("{")), ...(W.SPOKEN[kind] || [])].map(W.aloud))];
    list.forEach((text, i) => jobs.push({ key: `${kind}-${i}`, kind, who, text, heat: W.heat(kind, 0) }));
  }
  for (let a = 0; a <= W.SCORE; a++) for (let b = 0; b <= a; b++) if (a) jobs.push({ key: `s${a}-${b}`, kind: "score", who: "pbp", text: W.scoreText(a, b), heat: 1 });
  const say = await open(voices, 6);
  for (const j of jobs) fs.writeFileSync(path.join(out, j.key + ".wav"), wav(await say(j.text, W.CASTERS[j.who].mix, j.heat)));
  execFileSync(python, ["-c", "import sys,glob,soundfile as sf\nfor f in glob.glob(sys.argv[1]+'/*.wav'):\n x,r=sf.read(f); sf.write(f[:-3]+'ogg',x,r,format='OGG',subtype='OPUS')", out], { stdio: "inherit" });
  const parts = [];
  let at = 0;
  const put = (file) => {
    const b = fs.readFileSync(file);
    parts.push(b);
    at += b.length;
    return { at: at - b.length, n: b.length };
  };
  const lines = jobs.map((j) => ({ key: j.key, kind: j.kind, who: j.who, text: j.text, heat: j.heat, ...put(path.join(out, j.key + ".ogg")) }));
  const sounds = Object.fromEntries(["roar", "ooh", "murmur", "clap"].map((n) => [n, put(path.join(crowd, `c_${n}.ogg`))]));
  fs.writeFileSync(path.join(DIR, "voice", "lines.bin"), Buffer.concat(parts));
  fs.writeFileSync(path.join(DIR, "voice", "lines.json"), JSON.stringify({ lines, crowd: sounds }).replace(/\{"key"/g, '\n{"key"') + "\n");
  console.log(`${lines.length} lines, ${Math.round(at / 1024)} KB`);
  process.exit(0);
})();
