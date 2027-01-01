"use strict";

/**
 * The seasons' own drops, drawn (window; tests load the drawing). It is the box every drop of BoostHub has (car-presets/
 * cards.js crate): the same steel, plates and rivets, seen from the same corner. A theme changes three things only: the colour
 * of the light, the sign on the plates, and one small thing on the edge of the lid. "animated" is the same box with the lid
 * up a little and light coming out.
 *
 *   draw(theme, kind, colour, id)   the inside of an <svg viewBox="0 0 200 200">; id: its gradients' own name
 */

/** the signs on a field of 100 x 100. A: the colour, B: a lighter part, D: dark lines; all of them flat, as on the other boxes */
const SIGN = {
  nature: `<path d="M50 4C88 24 92 66 50 96 8 66 12 24 50 4Z" fill="A"/><path d="M50 4C12 24 8 66 50 96Z" fill="B"/><path d="M50 22V96M50 44 70 30M50 62 74 46M50 44 30 30M50 62 26 46" stroke="D" stroke-width="5" fill="none"/>`,
  space: `<circle cx="50" cy="50" r="29" fill="A"/><path d="M50 21a29 29 0 0 0-20 50A36 36 0 0 1 50 21Z" fill="B"/><path d="M22 60C4 74 2 84 14 82 34 80 78 54 92 34 100 20 92 16 76 24" stroke="B" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="84" cy="74" r="5" fill="B"/><circle cx="20" cy="22" r="4" fill="B"/>`,
  ocean: `<path d="M50 2C70 32 84 48 84 65A34 33 0 0 1 16 65C16 48 30 32 50 2Z" fill="A"/><path d="M18 58C28 48 38 48 50 58S72 68 83 58C86 84 68 98 50 98S14 84 18 58Z" fill="B"/><path d="M24 78C34 70 42 70 50 78S66 86 76 78" stroke="D" stroke-width="5" fill="none"/>`,
  volcano: `<path d="M54 2C60 26 86 40 84 68A34 32 0 0 1 16 68C14 50 28 44 30 28 38 34 42 40 42 48 52 38 56 20 54 2Z" fill="A"/><path d="M52 44C54 58 68 62 67 78A17 17 0 0 1 33 78C32 66 48 62 52 44Z" fill="B"/>`,
  arctic: `<g stroke="A" stroke-width="10" fill="none" stroke-linecap="round"><path d="M50 6V94M12 28 88 72M12 72 88 28"/></g><g stroke="B" stroke-width="6" fill="none" stroke-linecap="round"><path d="M36 12 50 26 64 12M36 88 50 74 64 88M10 46 28 40 24 20M90 54 72 60 76 80M10 54 28 60 24 80M90 46 72 40 76 20"/></g>`,
  neon: `<path d="M8 96V46H30V96ZM36 96V14H62V96ZM68 96V34H92V96Z" fill="A"/><path d="M14 54h10v8H14ZM14 70h10v8H14ZM43 24h12v9H43ZM43 42h12v9H43ZM43 60h12v9H43ZM75 44h10v8H75ZM75 62h10v8H75Z" fill="B"/><path d="M49 14V2" stroke="B" stroke-width="5"/>`,
  desert: `<circle cx="72" cy="24" r="16" fill="B"/><path d="M46 20 96 90H-2Z" fill="A"/><path d="M46 20 60 90H-2Z" fill="B"/><path d="M27 48H57M13 68H66" stroke="D" stroke-width="4"/>`,
  arcade: `<path d="M24 26H76C92 26 100 44 98 64 96 84 78 84 70 68H30C22 84 4 84 2 64 0 44 8 26 24 26Z" fill="A"/><path d="M26 36h10v9h9v10h-9v9H26v-9h-9V45h9Z" fill="B"/><circle cx="68" cy="42" r="6.5" fill="B"/><circle cx="80" cy="54" r="6.5" fill="B"/>`,
  legends: `<path d="M4 26 28 50 50 12 72 50 96 26 86 78H14Z" fill="A"/><path d="M50 12 28 50 4 26 14 78H50Z" fill="B"/><path d="M14 84H86V94H14Z" fill="A"/><circle cx="50" cy="64" r="7" fill="D"/>`,
  racing: `<path d="M10 8H18V96H10Z" fill="B"/><path d="M18 12C38 2 58 26 94 12V62C58 76 38 52 18 62Z" fill="A"/><path d="M18 12C28 7 36 9 44 13V33C36 29 28 28 18 32ZM69 18C78 18 86 15 94 12V32C86 36 78 38 69 38ZM44 33C52 37 60 39 69 38V59C60 59 52 57 44 53Z" fill="B"/>`,
};
/** the one small thing on the lid's edge: its two front sides are the lines 18,56 to 100,98 to 182,56 */
const EDGE = {
  nature: (c) => `<g fill="${c}" stroke="#0a0c10" stroke-width="2"><path d="M40 66C28 62 24 70 28 82 40 82 46 76 40 66ZM62 77C74 78 78 88 70 97 60 94 56 86 62 77ZM150 72C162 68 168 76 162 88 150 88 146 80 150 72Z"/></g><path d="M20 58C44 80 78 82 100 99 124 88 150 82 180 58" stroke="${c}" stroke-width="4" fill="none"/>`,
  space: (c) => `<g fill="#fff"><circle cx="34" cy="66" r="2"/><circle cx="58" cy="80" r="3"/><circle cx="82" cy="90" r="2"/><circle cx="122" cy="88" r="2.6"/><circle cx="146" cy="74" r="2"/><circle cx="168" cy="65" r="2.8"/></g><path d="M34 66 58 80 82 90M122 88 146 74 168 65" stroke="${c}" stroke-width="1.6" fill="none"/>`,
  ocean: (c) => `<path d="M18 57C26 70 34 60 40 68S54 74 60 78 74 82 80 88 92 90 100 98C108 90 114 92 120 88S134 80 140 78 154 72 160 68 174 68 182 57V66C174 78 166 72 160 79S146 84 140 89 126 92 120 98 108 100 100 109C92 100 86 104 80 98S66 92 60 89 46 84 40 79 26 80 18 66Z" fill="${c}"/>`,
  volcano: (c) => `<path d="M18 56 100 98 182 56V66L170 72V84A4 4 0 0 1 162 84V77L146 85V104A4.500 4.500 0 0 1 137 104V89L118 99V110A4 4 0 0 1 110 110V103L100 108 90 103V120A4.500 4.500 0 0 1 81 120V99L62 89V100A4 4 0 0 1 54 100V85L38 77V94A4 4 0 0 1 30 94V73L18 66Z" fill="${c}"/><path d="M18 57 100 99 182 57" stroke="#ffd98a" stroke-width="3" fill="none"/>`,
  arctic: () => `<path d="M18 56 100 98 182 56V64L176 67 171 88 166 72 154 78 148 104 142 84 130 90 125 108 120 95 106 102 100 126 94 102 80 95 75 116 70 90 58 84 52 98 46 78 34 72 29 92 24 67 18 64Z" fill="#dff4ff"/><path d="M18 60 100 102 182 60" stroke="#fff" stroke-width="3" fill="none"/>`,
  neon: (c) => `<path d="M22 63 100 103 178 63" stroke="${c}" stroke-width="7" fill="none" opacity=".35"/><path d="M22 63 100 103 178 63" stroke="#fff" stroke-width="2.600" fill="none"/><path d="M22 71 60 90M140 90 178 71" stroke="#38e4ff" stroke-width="3" fill="none"/>`,
  desert: (c) => `<path d="M18 57 100 99 182 57V69L100 111 18 69Z" fill="${c}"/><g stroke="#5a3a12" stroke-width="2.400" fill="none"><path d="M26 63l8 4v6M42 71l8 4v6M58 79l8 4v6M74 88l8 4v6M174 63l-8 4v6M158 71l-8 4v6M142 79l-8 4v6M126 88l-8 4v6"/></g>`,
  arcade: (c) => `<g fill="${c}"><path d="M20 61l9 4.600v9L20 70ZM38 70l9 4.600v9L38 79ZM56 79l9 4.600v9L56 88ZM74 88l9 4.600v9L74 97ZM180 61l-9 4.600v9L180 70ZM162 70l-9 4.600v9L162 79ZM144 79l-9 4.600v9L144 88ZM126 88l-9 4.600v9L126 97Z"/></g>`,
  legends: (c) => `<g fill="${c}" stroke="#4a3208" stroke-width="2"><path d="M18 56 40 67 30 82 18 78ZM182 56 160 67 170 82 182 78ZM100 98 76 86 84 106 100 118 116 106 124 86Z"/></g><circle cx="100" cy="106" r="4" fill="#fff" opacity=".8"/>`,
  racing: (c) => `<path d="M18 57 100 99 182 57V69L100 111 18 69Z" fill="${c}"/><g fill="#f4f6f8"><path d="M18 57l10 5v6l-10-5ZM28 68l10 5v6l-10-5ZM38 67l10 5v6l-10-5ZM48 78l10 5v6l-10-5ZM58 77l10 5v6l-10-5ZM68 88l10 5v6l-10-5ZM78 87l10 5v6l-10-5ZM182 57l-10 5v6l10-5ZM172 68l-10 5v6l10-5ZM162 67l-10 5v6l10-5ZM152 78l-10 5v6l10-5ZM142 77l-10 5v6l10-5ZM132 88l-10 5v6l10-5ZM122 87l-10 5v6l10-5Z"/></g>`,
};
const LIGHT = { nature: "#c9f2a0", space: "#d3cfff", ocean: "#a5f0ff", volcano: "#ffd08a", arctic: "#ffffff", neon: "#ffc4e6", desert: "#ffe9bb", arcade: "#fff2ae", legends: "#ffe6a6", racing: "#ffb9bd" };

function draw(theme, kind, c, id) {
  const l = LIGHT[theme] || "#fff";
  const sign = (/** @type {string} */ at, o = 1) => `<g transform="matrix(${at})" opacity="${o}">${(SIGN[theme] || SIGN.nature).replace(/"A"/g, `"${c}"`).replace(/"B"/g, `"${l}"`).replace(/"D"/g, `"#12161c"`)}</g>`;
  const edge = (EDGE[theme] || EDGE.nature)(c);
  const open = kind === "animated";
  const steel = `<defs><linearGradient id="${id}t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b95a3"/><stop offset="1" stop-color="#4a525e"/></linearGradient><linearGradient id="${id}l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b6471"/><stop offset="1" stop-color="#2b3038"/></linearGradient><linearGradient id="${id}r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#454d58"/><stop offset="1" stop-color="#1f242b"/></linearGradient>${open ? `<linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="${l}"/><stop offset="1" stop-color="${c}"/></linearGradient><radialGradient id="${id}h"><stop offset="0" stop-color="${c}" stop-opacity=".5"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>` : ""}</defs>`;
  const rivets = (/** @type {number[][]} */ at) => `<g fill="#c6ced9" opacity=".75">${at.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2"/>`).join("")}</g>`;
  // the box without its lid; shut, the lid lies on it
  const body = `<path d="M18 56 100 98V190L18 146Z" fill="url(#${id}l)"/><path d="M182 56 100 98V190L182 146Z" fill="url(#${id}r)"/><path d="M29 76 90 107V173L29 141Z" fill="#12161c"/><path d="M171 76 110 107V173L171 141Z" fill="#0a0d11"/>
${sign(".46 .236 0 .5 36.500 91")}${sign(".46 -.236 0 .5 117.500 114.600", 0.82)}<path d="M100 98V190" stroke="#a9b4c2" stroke-width="2.500" opacity=".55"/>${rivets([[24, 138], [94, 178], [106, 178], [176, 138]])}`;
  const top = `<path d="M100 14 182 56 100 98 18 56Z" fill="url(#${id}t)"/><path d="M100 24 163 56 100 88 37 56Z" fill="#12161c"/>${sign(".43 .22 -.43 .22 100 34")}<path d="M18 56 100 98 182 56" fill="none" stroke="#a9b4c2" stroke-width="2.500" opacity=".55"/>`;
  const line = `fill="none" stroke="#0a0c10" stroke-width="3" stroke-linejoin="round"`;
  if (!open) return `${steel}${body}${top}${edge}${rivets([[100, 19], [26, 56], [174, 56]])}<path d="M100 14 182 56V146L100 190 18 146V56Z" ${line}/>`;
  // open: the box a little lower, light between it and the lid, the lid with a rim of its own
  const rim = `<path d="M18 56 100 98V114L18 72Z" fill="url(#${id}l)"/><path d="M182 56 100 98V114L182 72Z" fill="url(#${id}r)"/>`;
  return `${steel}<ellipse cx="100" cy="96" rx="100" ry="74" fill="url(#${id}h)"/><g transform="translate(0 18) scale(1 .945)">${body}<path d="M18 56V146L100 190 182 146V56" ${line}/></g><path d="M22 58 100 98 178 58V74L100 116 22 74Z" fill="url(#${id}g)"/><g transform="translate(0 -10)">${rim}${top}<path d="M100 14 182 56V72L100 114 18 72V56Z" ${line}/>${edge}${rivets([[100, 19], [26, 56], [174, 56]])}</g>`;
}

if (typeof ctx === "object" && ctx && ctx.dom) {
  let n = 0;
  /** @param {string} theme @param {string} kind @param {string} colour */
  ctx.passCrate = (theme, kind, colour) => {
    const el = document.createElementNS ? document.createElementNS("http://www.w3.org/2000/svg", "svg") : ctx.dom.h("i");
    if (!el.setAttribute) return el;
    el.setAttribute("viewBox", "0 0 200 200");
    el.setAttribute("class", "bpa-crate");
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = draw(theme, kind, colour, "bpc" + ++n);
    return el;
  };
}
if (typeof module === "object" && module) module.exports = { draw, SIGN, EDGE };
