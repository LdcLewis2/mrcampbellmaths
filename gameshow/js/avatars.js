// Player characters, drawn as SVG from five choices: body, colour, eyes, mouth and extra.
// A character is stored as a short string such as "2-7-1-0-3".

const INK = '#141a3d';
export const AV_COLORS = ['#ff5a5f', '#ff9340', '#ffc93c', '#9be15d', '#2fbf71', '#1fc8c0', '#4cc2ff', '#3d8bff', '#a66bff', '#ff6fb5', '#ffe8c2', '#9fb3d9'];

const BODIES = [
  '<path d="M50 12C74 12 90 30 90 54C90 78 74 92 50 92C26 92 10 78 10 54C10 30 26 12 50 12Z"/>',
  '<rect x="13" y="15" width="74" height="76" rx="24"/>',
  '<path d="M50 10C72 10 84 30 86 60C87 80 80 92 50 92C20 92 13 80 14 60C16 30 28 10 50 10Z"/>',
  '<path d="M14 52C14 28 30 12 50 12C70 12 86 28 86 52L86 91L74 81L62 91L50 81L38 91L26 81L14 91Z"/>',
  '<path d="M50 8L62 22L82 18L80 38L94 52L80 64L82 86L62 80L50 94L38 80L18 86L20 64L6 52L20 38L18 18L38 22Z"/>',
  '<path d="M18 40L14 12L36 24C45 20 55 20 64 24L86 12L82 40C90 52 90 66 84 76C76 90 62 92 50 92C38 92 24 90 16 76C10 66 10 52 18 40Z"/>',
];

const EYES = [
  `<circle cx="36" cy="48" r="5.5" fill="${INK}"/><circle cx="64" cy="48" r="5.5" fill="${INK}"/>`,
  `<circle cx="35" cy="47" r="10" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="65" cy="47" r="10" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="37" cy="48" r="4.5" fill="${INK}"/><circle cx="67" cy="48" r="4.5" fill="${INK}"/>`,
  `<path d="M27 50Q36 39 45 50M55 50Q64 39 73 50" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>`,
  `<path d="M27 50Q36 40 45 50" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/><circle cx="64" cy="47" r="6" fill="${INK}"/>`,
  `<circle cx="35" cy="48" r="10" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="65" cy="48" r="10" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="35" cy="51" r="4.5" fill="${INK}"/><circle cx="65" cy="51" r="4.5" fill="${INK}"/><path d="M24 46Q35 36 46 46L46 40Q35 32 24 40ZM54 46Q65 36 76 46L76 40Q65 32 54 40Z" fill="${INK}"/>`,
  `<circle cx="50" cy="45" r="15" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="52" cy="46" r="6.5" fill="${INK}"/><circle cx="54.5" cy="43.5" r="2" fill="#fff"/>`,
];

const MOUTHS = [
  `<path d="M38 66Q50 78 62 66" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>`,
  `<path d="M35 64Q50 86 65 64Z" fill="#7a1f3d" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/><path d="M43 74Q50 79 57 74Q50 70 43 74Z" fill="#ff8fa3"/>`,
  `<ellipse cx="50" cy="71" rx="5.5" ry="6.5" fill="${INK}"/>`,
  `<rect x="35" y="63" width="30" height="13" rx="6" fill="#fff" stroke="${INK}" stroke-width="3.5"/><path d="M45 63V76M55 63V76" stroke="${INK}" stroke-width="2.5"/>`,
  `<path d="M38 65Q50 76 62 65" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/><path d="M46 70Q46 83 53 82Q59 81 57 70Z" fill="#ff8fa3" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`,
  `<path d="M40 70Q53 75 63 63" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>`,
];

const EXTRAS = [
  '',
  `<path d="M50 -14L68 20L32 20Z" fill="#ff6fb5" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M41 4L59 4M36 13L64 13" stroke="#fff" stroke-width="3.5"/><circle cx="50" cy="-15" r="5.5" fill="#ffc93c" stroke="${INK}" stroke-width="3"/>`,
  `<path d="M28 21L26 -2L39 10L50 -8L61 10L74 -2L72 21Z" fill="#ffc93c" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><circle cx="50" cy="10" r="3.5" fill="#ff5a5f"/>`,
  `<path d="M13 56C10 16 90 16 87 56" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><rect x="2" y="46" width="15" height="24" rx="6" fill="#ff5a5f" stroke="${INK}" stroke-width="3.5"/><rect x="83" y="46" width="15" height="24" rx="6" fill="#ff5a5f" stroke="${INK}" stroke-width="3.5"/>`,
  `<path d="M70 18L52 6L52 30ZM70 18L88 6L88 30Z" fill="#ff6fb5" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/><circle cx="70" cy="18" r="5.5" fill="#ff6fb5" stroke="${INK}" stroke-width="3.5"/>`,
  `<rect x="22" y="36" width="24" height="22" rx="7" fill="rgba(255,255,255,.25)" stroke="${INK}" stroke-width="4"/><rect x="54" y="36" width="24" height="22" rx="7" fill="rgba(255,255,255,.25)" stroke="${INK}" stroke-width="4"/><path d="M46 46H54" stroke="${INK}" stroke-width="4"/>`,
  `<path d="M50 14V-6" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/><circle cx="50" cy="-11" r="7" fill="#2ee6c8" stroke="${INK}" stroke-width="3.5"/>`,
  `<path d="M50 -8L90 8L50 24L10 8Z" fill="#2a3170" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M82 11V30" stroke="#ffc93c" stroke-width="3.5" stroke-linecap="round"/><circle cx="82" cy="32" r="4" fill="#ffc93c"/>`,
  `<path d="M22 26C24 4 44 -8 60 -4C76 0 80 16 78 26Z" fill="#ff5a5f" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><rect x="16" y="20" width="68" height="13" rx="6.5" fill="#fff" stroke="${INK}" stroke-width="3.5"/><circle cx="62" cy="-8" r="8" fill="#fff" stroke="${INK}" stroke-width="3.5"/>`,
];

export const AV_PARTS = [
  { key: 'body', label: 'Shape', n: BODIES.length },
  { key: 'color', label: 'Colour', n: AV_COLORS.length },
  { key: 'eyes', label: 'Eyes', n: EYES.length },
  { key: 'mouth', label: 'Mouth', n: MOUTHS.length },
  { key: 'extra', label: 'Extra', n: EXTRAS.length },
];

export function parseAvatar(spec) {
  const p = String(spec || '').split('-').map((x) => Math.abs(parseInt(x, 10)) || 0);
  return AV_PARTS.map((part, i) => (p[i] || 0) % part.n);
}
export const avatarString = (parts) => parts.join('-');
export function randomAvatar(rng = Math.random) {
  return avatarString(AV_PARTS.map((part, i) => (i === 4 && rng() < 0.3 ? 0 : Math.floor(rng() * part.n))));
}
export const avatarColor = (spec) => AV_COLORS[parseAvatar(spec)[1]];

const cache = new Map();
/** SVG markup for a character. */
export function avatarSvg(spec) {
  const key = String(spec || '');
  if (cache.has(key)) return cache.get(key);
  const [b, c, e, m, x] = parseAvatar(key);
  const fill = AV_COLORS[c];
  const svg = `<svg viewBox="-8 -24 116 124" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">`
    + `<g fill="${fill}" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round">${BODIES[b]}</g>`
    + `<path d="M30 28Q38 19 50 19" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="5" stroke-linecap="round"/>`
    + EYES[e] + MOUTHS[m] + EXTRAS[x] + `</svg>`;
  if (cache.size > 400) cache.clear();
  cache.set(key, svg);
  return svg;
}
