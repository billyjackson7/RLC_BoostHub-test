"use strict";

/**
 * Words to sounds for the casters' voices (pure): English text to the phonemes the voice model reads. Words come from the
 * dictionary (misaki's, Apache 2.0); what is not in it (players, clubs) is taken apart and read by rule. Our own code: the
 * usual tool for this (espeak) has a licence that does not fit this repository.
 */
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
function number(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
  if (n >= 1950 && n < 2100 && n % 100 && !(n >= 2000 && n < 2010)) return number(Math.floor(n / 100)) + " " + (n % 100 < 10 ? "oh " : "") + number(n % 100);
  if (n < 1000) return ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " and " + number(n % 100) : "");
  if (n < 1e6) return number(Math.floor(n / 1000)) + " thousand" + (n % 1000 ? " " + number(n % 1000) : "");
  return String(n).split("").map((d) => ONES[Number(d)]).join(" ");
}
/** how the scene says them, where the spelling does not tell */
const SAY = {
  "jstn.": "justin", "ikwy": "ick wee", "jstn": "justin", "garrettg": "garrett gee", "m0nkey m00n": "monkey moon", "bds": "b d s", "nrg": "n r g", "g2": "gee two", "tsm": "t s m", "eg": "e g", "c9": "cloud nine", "rlcs": "r l c s", "mvp": "m v p", "ewc": "e w c", "ibuypower": "I buy power", "faze": "phase", "kaydop": "kay dop", "turbopolsa": "turbo polsa", "zen": "zen", "vatira": "/vətˈɪɹə/", "alpha54": "alpha fifty four", "squishymuffinz": "squishy muffins", "fairy peak!": "fairy peak", "scrub killa": "scrub killer", "gg": "g g", "ot": "overtime", "vs": "versus", "lan": "lan",
};
const VOWEL = /^[aeiouæɑɔəɛɪʊʌɜɐAIOWYᵻ]/;
/** letters to sounds, longest first; good enough for a name nobody has written down */
const RULES = [
  ["tch", "ʧ"], ["sch", "ʃ"], ["igh", "I"], ["eau", "O"], ["dge", "ʤ"], ["tion", "ʃən"], ["ck", "k"], ["ch", "ʧ"], ["sh", "ʃ"], ["th", "θ"], ["ph", "f"], ["qu", "kw"], ["wh", "w"], ["ng", "ŋ"], ["ee", "i"], ["ea", "i"], ["oo", "u"], ["ou", "W"], ["ow", "O"], ["oa", "O"], ["ai", "A"], ["ay", "A"], ["ey", "i"], ["ei", "A"], ["ie", "i"], ["oy", "Y"], ["oi", "Y"], ["au", "ɔ"], ["aw", "ɔ"], ["ew", "u"], ["ue", "u"], ["ar", "ɑɹ"], ["er", "əɹ"], ["ir", "ɜɹ"], ["or", "ɔɹ"], ["ur", "ɜɹ"], ["ce", "s"], ["ci", "sɪ"],
  ["b", "b"], ["c", "k"], ["d", "d"], ["f", "f"], ["g", "ɡ"], ["h", "h"], ["j", "ʤ"], ["k", "k"], ["l", "l"], ["m", "m"], ["n", "n"], ["p", "p"], ["q", "k"], ["r", "ɹ"], ["s", "s"], ["t", "t"], ["v", "v"], ["w", "w"], ["x", "ks"], ["y", "i"], ["z", "z"],
];
const SHORT = { a: "æ", e: "ɛ", i: "ɪ", o: "ɑ", u: "ʌ" };
const LONG = { a: "A", e: "i", i: "I", o: "O", u: "u" };
const LETTER = { a: "ˈA", b: "bˈi", c: "sˈi", d: "dˈi", e: "ˈi", f: "ˈɛf", g: "ʤˈi", h: "ˈAʧ", i: "ˈI", j: "ʤˈA", k: "kˈA", l: "ˈɛl", m: "ˈɛm", n: "ˈɛn", o: "ˈO", p: "pˈi", q: "kjˈu", r: "ˈɑɹ", s: "ˈɛs", t: "tˈi", u: "jˈu", v: "vˈi", w: "dˈʌbᵊlju", x: "ˈɛks", y: "wˈI", z: "zˈi" };

function byRule(word) {
  const w = word.toLowerCase().replace(/(.)\1+/g, (m, c) => ("eo".includes(c) ? c + c : c));
  let out = "";
  for (let i = 0; i < w.length; ) {
    const c = w[i];
    const hit = RULES.find(([k]) => w.startsWith(k, i));
    if (hit && !(c in SHORT && hit[0].length === 1)) {
      out += hit[1];
      i += hit[0].length;
    } else if (c in SHORT) {
      // "zone": a silent e makes it long; at the end of a name the vowel is open
      const last = i === w.length - 1;
      if (c === "e" && last && i > 1 && !/[aeiou]/.test(w[i - 1])) i++;
      else {
        out += /^[^aeiouy]e$/.test(w.slice(i + 1)) || last ? (last && c === "a" ? "ə" : LONG[c]) : SHORT[c];
        i++;
      }
    } else i++;
  }
  // one stress, on the first vowel
  return out.replace(/[aeiouæɑɔəɛɪʊʌɜAIOWY]/, (v) => "ˈ" + v);
}

/** @param {Record<string, any>[]} dicts the first that knows a word wins */
function speaker(dicts) {
  const raw = (w) => {
    for (const d of dicts) {
      const x = Object.prototype.hasOwnProperty.call(d, w) ? d[w] : null;
      if (x) return typeof x === "string" ? x : x.DEFAULT || Object.values(x).find((y) => typeof y === "string") || null;
    }
    return null;
  };
  const known = (w) => {
    const l = w.toLowerCase();
    const hit = raw(l) || raw(w) || raw(l[0].toUpperCase() + l.slice(1));
    if (hit) return hit;
    // plural, past and -ing of a word that is there
    let b;
    if (/[^s]s$/.test(l) && (b = raw(l.slice(0, -1)))) return b + (/[ptkfθ]$/.test(b) ? "s" : /[szʃʒʧʤ]$/.test(b) ? "ᵻz" : "z");
    if (/ed$/.test(l) && (b = raw(l.slice(0, -2)) || raw(l.slice(0, -1)))) return b + (/[pkfθsʃʧ]$/.test(b) ? "t" : /[td]$/.test(b) ? "ᵻd" : "d");
    if (/ing$/.test(l) && (b = raw(l.slice(0, -3)) || raw(l.slice(0, -3) + "e"))) return b + "ɪŋ";
    return null;
  };
  const spell = (w) => w.toLowerCase().split("").map((c) => LETTER[c] || "").join("");
  function unknown(word) {
    let w = word.replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t");
    if (!/[aeiouy]/i.test(w)) return w.length <= 4 ? spell(w) : byRule(w.split("").join("i"));
    // two words in one: "FirstKiller", "retals"
    const l = w.toLowerCase();
    for (let i = l.length - 3; i >= 3; i--) {
      const a = known(l.slice(0, i)), b = known(l.slice(i));
      if (a && b) return a + b.replace("ˈ", "ˌ");
    }
    return byRule(w);
  }
  function word(w) {
    const l = w.toLowerCase();
    if (/^[A-Z]{2,4}$/.test(w) && !known(l)) return spell(w);
    return known(w) || w.split(/(?<=[a-z])(?=[A-Z])/).map((x) => known(x) || unknown(x)).join("");
  }
  /** the text as the model reads it */
  return function phonemes(text) {
    let s = ` ${text} `.replace(/[’‘]/g, "'").replace(/[«»“”"]/g, "").replace(/…/g, "...").replace(/(\d+)\s*[:–-]\s*(\d+)/g, "$1 $2").replace(/(\d),(\d{3})/g, "$1$2").replace(/%/g, " percent").replace(/&/g, " and ");
    for (const [k, v] of Object.entries(SAY)) s = s.replace(new RegExp(`(?<=[\\s(])${k.replace(/[.!]/g, "\\$&")}(?=['\\s,.!?):;])`, "gi"), v);
    s = s.replace(/(?<![A-Za-z])\d+(?![A-Za-z])/g, (n) => number(Number(n)));
    const parts = s.match(/\/[^/\s]+\/|[A-Za-z0-9À-ÿ][A-Za-z0-9À-ÿ']*|[.,!?;:—]+|\s+/g) || [];
    const words = parts.filter((p) => !/^\s+$/.test(p)).map((p) => (/^[.,!?;:—]/.test(p) ? { p: p.startsWith("...") ? "…" : p[0] } : p[0] === "/" ? { w: "", ph: p.slice(1, -1) } : { w: p.normalize("NFD").replace(/[\u0300-\u036f]/g, "") }));
    let out = "";
    let next = "";
    for (let i = words.length - 1; i >= 0; i--) {
      const x = words[i];
      if (x.p) {
        out = x.p + (out ? " " + out : "");
        next = "";
        continue;
      }
      const l = x.w.toLowerCase();
      const v = VOWEL.test(next.replace(/[ˈˌ]/g, ""));
      const own = /'s$/.test(l) && !raw(l) ? "z" : "";
      let ph = x.ph ? x.ph : l === "the" ? (v ? "ði" : "ðə") : l === "a" ? "ɐ" : l === "an" ? "ɐn" : l === "to" ? (v ? "tʊ" : "tə") : x.w === "I" ? "ˌI" : word(own ? x.w.slice(0, -2) : x.w) + own;
      out = ph + (out && !/^[.,!?;:…]/.test(out) ? " " : "") + out;
      next = ph;
    }
    return out;
  };
}
module.exports = { speaker, number, byRule };
