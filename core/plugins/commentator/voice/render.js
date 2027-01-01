"use strict";

/**
 * Makes the casters' lines (a process of its own, below normal priority, gone when it is done): text to sounds (g2p.js), the
 * voice model (Kokoro 82M, Apache 2.0) on ONNX Runtime's WebAssembly (MIT), then on air (dsp.js), as WAV files.
 * node render.js <job.json>: { voices, out, threads, seconds, jobs: [{ key, text, mix, heat }] }. Prints "made <key>" for each.
 */
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { speaker } = require("./g2p");
const D = require("./dsp");

/** @param {string} dir the folder with the voices @param {number} threads */
async function open(dir, threads) {
  const json = (/** @type {string} */ f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  const read = speaker([json("us_gold.json"), json("us_silver.json")]);
  const vocab = json("tokenizer.json").model.vocab;
  const ort = await import(pathToFileURL(path.join(dir, "ort.node.min.mjs")).href);
  ort.env.wasm.numThreads = Math.max(1, threads);
  ort.env.wasm.wasmPaths = pathToFileURL(dir + path.sep).href;
  ort.env.logLevel = "error";
  const s = await ort.InferenceSession.create(fs.readFileSync(path.join(dir, "model_quantized.onnx")), { executionProviders: ["wasm"], logSeverityLevel: 3 });
  /** @type {Record<string, Float32Array>} */ const voices = {};
  const voice = (/** @type {string} */ n) => voices[n] || (voices[n] = new Float32Array(Uint8Array.from(fs.readFileSync(path.join(dir, n + ".bin"))).buffer));
  return async function say(/** @type {string} */ text, /** @type {Record<string, number>} */ mix, /** @type {number} */ heat) {
    const ids = [...read(text)].map((c) => vocab[c]).filter((x) => x !== undefined).slice(0, 500);
    if (!ids.length) return null;
    const style = new Float32Array(256);
    for (const [n, k] of Object.entries(mix)) for (let i = 0; i < 256; i++) style[i] += voice(n)[ids.length * 256 + i] * k;
    const r = await s.run({ input_ids: new ort.Tensor("int64", BigInt64Array.from([0, ...ids, 0].map(BigInt)), [1, ids.length + 2]), style: new ort.Tensor("float32", style, [1, 256]), speed: new ort.Tensor("float32", [D.HEAT[heat].speed], [1]) });
    return D.air(Object.values(r)[0].data, heat);
  };
}
/** 16 bit mono @param {Float32Array} d */
function wav(d) {
  const b = Buffer.alloc(44 + d.length * 2);
  b.write("RIFF", 0), b.writeUInt32LE(36 + d.length * 2, 4), b.write("WAVEfmt ", 8), b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(1, 22);
  b.writeUInt32LE(D.RATE, 24), b.writeUInt32LE(D.RATE * 2, 28), b.writeUInt16LE(2, 32), b.writeUInt16LE(16, 34), b.write("data", 36), b.writeUInt32LE(d.length * 2, 40);
  for (let i = 0; i < d.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, d[i])) * 32767), 44 + i * 2);
  return b;
}
async function main(/** @type {any} */ o) {
  const t0 = Date.now();
  fs.mkdirSync(o.out, { recursive: true });
  const todo = o.jobs.filter((/** @type {any} */ j) => !fs.existsSync(path.join(o.out, j.key + ".wav")));
  if (!todo.length) return;
  const say = await open(o.voices, o.threads);
  for (const j of todo) {
    if (Date.now() - t0 > o.seconds * 1000) break;
    const x = await say(j.text, j.mix, j.heat);
    if (!x) continue;
    const file = path.join(o.out, j.key + ".wav");
    fs.writeFileSync(file + ".part", wav(x));
    fs.renameSync(file + ".part", file);
    process.stdout.write(`made ${j.key}\n`);
  }
}
if (require.main === module) {
  try {
    require("os").setPriority(require("os").constants.priority.PRIORITY_BELOW_NORMAL);
  } catch (e) {
    /* then with the normal one */
  }
  main(JSON.parse(fs.readFileSync(process.argv[2], "utf8"))).then(
    () => process.exit(0),
    (e) => (process.stderr.write(String((e && e.stack) || e).slice(0, 1500) + "\n"), process.exit(1))
  );
}
module.exports = { open, wav };
