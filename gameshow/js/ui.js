// Shared building blocks for the three screens (setup, host, player).
import { html, render, useState, useEffect, useRef, useMemo, useCallback } from '../vendor/preact-htm.js';
import { avatarSvg } from './avatars.js';
import { mathHtml } from './questions.js';
import { clamp, fmtNum, makeRng } from './util.js';
import { WHEEL_WEDGES } from './game.js';

export { html, render, useState, useEffect, useRef, useMemo, useCallback };

/** Re-render on a timer and give the current time (plus an offset to match the host's clock). */
export function useNow(ms = 250, offset = 0) {
  const [, set] = useState(0);
  useEffect(() => { const id = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(id); }, [ms]);
  return Date.now() + offset;
}

export function Avatar({ spec, cls = '', label }) {
  return html`<span class=${'av ' + cls} role=${label ? 'img' : null} aria-label=${label || null} dangerouslySetInnerHTML=${{ __html: avatarSvg(spec) }} />`;
}

export function MathText({ text, cls = '', tag = 'span' }) {
  return html`<${tag} class=${'math ' + cls} dangerouslySetInnerHTML=${{ __html: mathHtml(text) }} />`;
}

export const ANSWER_STYLES = [
  { cls: 'opt-a', name: 'A', shape: 'M12 3L22 21H2Z' },
  { cls: 'opt-b', name: 'B', shape: 'M12 2L22 12L12 22L2 12Z' },
  { cls: 'opt-c', name: 'C', shape: 'M12 2a10 10 0 100 20 10 10 0 000-20Z' },
  { cls: 'opt-d', name: 'D', shape: 'M3 3H21V21H3Z' },
];
export function Shape({ i }) {
  return html`<svg class="shape" viewBox="0 0 24 24" aria-hidden="true"><path d=${ANSWER_STYLES[i % 4].shape} /></svg>`;
}

/** A round countdown clock. `left` is seconds remaining, `total` the full time. */
export function TimerRing({ left, total, cls = '' }) {
  const frac = clamp(left / Math.max(1, total), 0, 1);
  const r = 44; const c = 2 * Math.PI * r;
  const urgent = left <= 5.5;
  return html`<div class=${'ring ' + (urgent ? 'urgent ' : '') + cls} role="timer" aria-label=${Math.ceil(left) + ' seconds left'}>
    <svg viewBox="0 0 100 100">
      <circle cx="50" cy="50" r=${r} class="ring-bg" />
      <circle cx="50" cy="50" r=${r} class="ring-fg" stroke-dasharray=${c} stroke-dashoffset=${c * (1 - frac)} transform="rotate(-90 50 50)" />
    </svg>
    <span class="ring-n">${Math.max(0, Math.ceil(left))}</span>
  </div>`;
}

const ICONS = {
  coin: html`<circle cx="12" cy="12" r="9" fill="#ffc93c" stroke="#141a3d" stroke-width="2"/><path d="M12 7v10M9.5 9.5h3.5a1.6 1.6 0 010 3.2h-2a1.6 1.6 0 000 3.2H15" fill="none" stroke="#141a3d" stroke-width="1.8" stroke-linecap="round"/>`,
  shield: html`<path d="M12 2.5l8 3v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6z" fill="#4cc2ff" stroke="#141a3d" stroke-width="2" stroke-linejoin="round"/><path d="M8.5 12l2.5 2.5 4.5-5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  double: html`<circle cx="12" cy="12" r="10" fill="#ff5a5f" stroke="#141a3d" stroke-width="2"/><path d="M6.5 9l4 6M10.5 9l-4 6M13.5 10.2c.4-1.6 3.6-1.7 3.7.3.1 1.5-3.4 2.6-3.8 4.5h4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  fifty: html`<circle cx="12" cy="12" r="10" fill="#a66bff" stroke="#141a3d" stroke-width="2"/><path d="M12 3v18" stroke="#141a3d" stroke-width="2"/><path d="M2 12a10 10 0 0110-10v20A10 10 0 012 12z" fill="#fff" opacity=".9"/><circle cx="12" cy="12" r="10" fill="none" stroke="#141a3d" stroke-width="2"/>`,
  bandit: html`<circle cx="12" cy="12" r="10" fill="#ffe8c2" stroke="#141a3d" stroke-width="2"/><path d="M2.5 9.5h19v4.2c-3.5 1.6-5.7-.2-9.500-.2s-6 1.800-9.500.2z" fill="#141a3d"/><circle cx="8.300" cy="11.700" r="1.500" fill="#fff"/><circle cx="15.700" cy="11.700" r="1.500" fill="#fff"/><path d="M9 17q3 1.500 6 0" fill="none" stroke="#141a3d" stroke-width="1.800" stroke-linecap="round"/>`,
  star: html`<path d="M12 2l3 6.300 6.900.900-5 4.800 1.200 6.800L12 17.500 5.900 20.800l1.200-6.800-5-4.800 6.900-.900z" fill="#ffc93c" stroke="#141a3d" stroke-width="2" stroke-linejoin="round"/>`,
  bolt: html`<path d="M13.500 2L4 13.500h6.500L9 22l10-12h-6.500z" fill="#ffc93c" stroke="#141a3d" stroke-width="2" stroke-linejoin="round"/>`,
  fire: html`<path d="M12 2c1 4 6 6 6 12a6 6 0 01-12 0c0-2.500 1.200-4 2.500-5 .2 1.800 1 2.800 2 3.200C10 9 10.500 5 12 2z" fill="#ff9340" stroke="#141a3d" stroke-width="2" stroke-linejoin="round"/>`,
  crown: html`<path d="M3 18l-1-10 5.500 4L12 4l4.500 8L22 8l-1 10z" fill="#ffc93c" stroke="#141a3d" stroke-width="2" stroke-linejoin="round"/>`,
  check: html`<circle cx="12" cy="12" r="10" fill="#2fbf71" stroke="#141a3d" stroke-width="2"/><path d="M7 12.500l3.500 3.500L17 9" fill="none" stroke="#fff" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round"/>`,
  cross: html`<circle cx="12" cy="12" r="10" fill="#ff5a5f" stroke="#141a3d" stroke-width="2"/><path d="M8 8l8 8M16 8l-8 8" stroke="#fff" stroke-width="2.800" stroke-linecap="round"/>`,
  pause: html`<path d="M7 4h3.500v16H7zM13.500 4H17v16h-3.500z" fill="currentColor"/>`,
  play: html`<path d="M7 4l13 8-13 8z" fill="currentColor"/>`,
  next: html`<path d="M5 4l10 8-10 8zM16.500 4H20v16h-3.500z" fill="currentColor"/>`,
  skip: html`<path d="M3 5l8 7-8 7zM11 5l8 7-8 7zM20 5h2v14h-2z" fill="currentColor"/>`,
  music: html`<path d="M9 18V5l11-2v13" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6.500" cy="18" r="2.800" fill="currentColor"/><circle cx="17.500" cy="16" r="2.800" fill="currentColor"/>`,
  sound: html`<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 8.500a5 5 0 010 7M18.500 6a8.500 8.500 0 010 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  full: html`<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>`,
  stop: html`<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>`,
  lock: html`<rect x="5" y="10.500" width="14" height="10" rx="2.500" fill="currentColor"/><path d="M8 10.500V7.500a4 4 0 018 0v3" fill="none" stroke="currentColor" stroke-width="2.200"/>`,
  dice: html`<rect x="3" y="3" width="18" height="18" rx="4" fill="#fff" stroke="#141a3d" stroke-width="2"/><circle cx="8" cy="8" r="1.700" fill="#141a3d"/><circle cx="16" cy="16" r="1.700" fill="#141a3d"/><circle cx="12" cy="12" r="1.700" fill="#141a3d"/><circle cx="16" cy="8" r="1.700" fill="#141a3d"/><circle cx="8" cy="16" r="1.700" fill="#141a3d"/>`,
  users: html`<circle cx="9" cy="8" r="3.500" fill="currentColor"/><path d="M2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6z" fill="currentColor"/><circle cx="17" cy="9" r="2.800" fill="currentColor" opacity=".7"/><path d="M16.500 13.200c3 0 5 1.800 5 5.300h-4.300" fill="currentColor" opacity=".7"/>`,
  print: html`<path d="M7 8V3h10v5M7 17H4.500A1.500 1.500 0 013 15.500v-5A2.500 2.500 0 015.500 8h13a2.500 2.500 0 012.500 2.500v5a1.500 1.500 0 01-1.500 1.500H17M7 14h10v7H7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>`,
  trash: html`<path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  plus: html`<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.800" stroke-linecap="round"/>`,
  back: html`<path d="M14 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round"/>`,
  shuffle: html`<path d="M3 7h3.500c5 0 6 10 11 10H21M3 17h3.500c1.700 0 2.900-1.200 4-2.700M21 7h-3.500c-1.700 0-2.900 1.200-4 2.700M18 4l3 3-3 3M18 14l3 3-3 3" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>`,
  clock: html`<circle cx="12" cy="13.500" r="8" fill="#fff8e7" stroke="#141a3d" stroke-width="2"/><path d="M10 2.500h4M12 2.500v3M12 9v4.500l3 2" fill="none" stroke="#141a3d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  dots: html`<circle cx="6" cy="7" r="3" fill="#ffc93c" stroke="#141a3d" stroke-width="1.800"/><circle cx="16.500" cy="6" r="3" fill="#2ee6c8" stroke="#141a3d" stroke-width="1.800"/><circle cx="11" cy="16.500" r="3" fill="#ff5a5f" stroke="#141a3d" stroke-width="1.800"/><circle cx="19" cy="15" r="2.200" fill="#3d8bff" stroke="#141a3d" stroke-width="1.800"/>`,
  wifi: html`<path d="M2.500 9a14 14 0 0119 0M6 12.500a9 9 0 0112 0M9.300 16a4.300 4.300 0 015.400 0" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/><circle cx="12" cy="19.500" r="1.600" fill="currentColor"/>`,
};
export function Icon({ name, cls = '' }) {
  return html`<svg class=${'icon ' + cls} viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || null}</svg>`;
}

// ---------- illustrations ----------

export function MysteryBox({ open = false, color = '#ff5a5f' }) {
  return html`<svg class=${'art box-art' + (open ? ' is-open' : '')} viewBox="0 0 120 120" aria-hidden="true">
    <g class="box-lid">
      <rect x="12" y="34" width="96" height="24" rx="7" fill=${color} stroke="#141a3d" stroke-width="5"/>
      <rect x="52" y="34" width="16" height="24" fill="#ffc93c" stroke="#141a3d" stroke-width="4"/>
      <path d="M60 34C48 14 28 18 38 30C44 36 54 34 60 34ZM60 34C72 14 92 18 82 30C76 36 66 34 60 34Z" fill="#ffc93c" stroke="#141a3d" stroke-width="4.500" stroke-linejoin="round"/>
    </g>
    <rect x="18" y="58" width="84" height="52" rx="7" fill=${color} stroke="#141a3d" stroke-width="5"/>
    <rect x="52" y="58" width="16" height="52" fill="#ffc93c" stroke="#141a3d" stroke-width="4"/>
    <text class="box-q" x="34" y="97" font-size="34" font-family="Lilita One, sans-serif" fill="#fff" stroke="#141a3d" stroke-width="1.500" text-anchor="middle">?</text>
    <text class="box-q" x="86" y="97" font-size="34" font-family="Lilita One, sans-serif" fill="#fff" stroke="#141a3d" stroke-width="1.500" text-anchor="middle">?</text>
  </svg>`;
}

export function Chest({ open = false, kind = '' }) {
  return html`<svg class=${'art chest-art' + (open ? ' is-open' : '') + (kind ? ' k-' + kind : '')} viewBox="0 0 140 120" aria-hidden="true">
    <g class="chest-glow"><ellipse cx="70" cy="58" rx="52" ry="26" fill="#ffe27a"/></g>
    <g class="chest-lid">
      <path d="M16 56C16 26 40 14 70 14C100 14 124 26 124 56Z" fill="#b5652a" stroke="#141a3d" stroke-width="5" stroke-linejoin="round"/>
      <path d="M40 19V56M100 19V56" stroke="#ffc93c" stroke-width="9"/><path d="M40 19V56M100 19V56" stroke="#141a3d" stroke-width="1.500" opacity=".3"/>
    </g>
    <rect x="16" y="56" width="108" height="52" rx="8" fill="#8f4a1c" stroke="#141a3d" stroke-width="5"/>
    <path d="M40 56V108M100 56V108" stroke="#ffc93c" stroke-width="9"/>
    <rect x="59" y="50" width="22" height="26" rx="6" fill="#ffc93c" stroke="#141a3d" stroke-width="4.500"/>
    <circle cx="70" cy="61" r="3.500" fill="#141a3d"/><path d="M70 62V69" stroke="#141a3d" stroke-width="3.500" stroke-linecap="round"/>
  </svg>`;
}

/** The boss: a monster calculator. `stage` 0 calm, 1 cross, 2 furious, 3 beaten. */
export function Boss({ stage = 0 }) {
  const body = ['#7b5cff', '#a04bff', '#e0406b', '#6b7394'][stage];
  const brow = stage >= 2 ? 'M36 62L64 74M124 62L96 74' : stage === 1 ? 'M38 66L64 72M122 66L96 72' : 'M40 68L64 68M120 68L96 68';
  return html`<svg class=${'art boss-art stage-' + stage} viewBox="0 0 160 190" aria-hidden="true">
    <path class="boss-arm arm-l" d="M22 96C4 96 -2 118 8 132" fill="none" stroke="#141a3d" stroke-width="15" stroke-linecap="round"/>
    <path class="boss-arm arm-l" d="M22 96C4 96 -2 118 8 132" fill="none" stroke=${body} stroke-width="8" stroke-linecap="round"/>
    <path class="boss-arm arm-r" d="M138 96C156 96 162 118 152 132" fill="none" stroke="#141a3d" stroke-width="15" stroke-linecap="round"/>
    <path class="boss-arm arm-r" d="M138 96C156 96 162 118 152 132" fill="none" stroke=${body} stroke-width="8" stroke-linecap="round"/>
    <path d="M40 26L30 4L54 20ZM120 26L130 4L106 20Z" fill="#ffc93c" stroke="#141a3d" stroke-width="5" stroke-linejoin="round"/>
    <rect x="20" y="20" width="120" height="160" rx="22" fill=${body} stroke="#141a3d" stroke-width="6"/>
    <rect x="32" y="34" width="96" height="52" rx="10" fill="#c9f5d8" stroke="#141a3d" stroke-width="5"/>
    ${stage === 3
      ? html`<path d="M48 52l16 16M64 52l-16 16M96 52l16 16M112 52l-16 16" stroke="#141a3d" stroke-width="5" stroke-linecap="round"/>`
      : html`<ellipse cx="56" cy="62" rx="10" ry=${stage >= 2 ? 8 : 11} fill="#141a3d"/><ellipse cx="104" cy="62" rx="10" ry=${stage >= 2 ? 8 : 11} fill="#141a3d"/>
          <circle cx="59" cy="59" r="3.500" fill="#fff"/><circle cx="107" cy="59" r="3.500" fill="#fff"/>
          <path d=${brow} stroke="#141a3d" stroke-width="6" stroke-linecap="round" transform="translate(0 -20)"/>`}
    <g class="boss-mouth">
      <rect x="34" y="98" width="92" height="68" rx="12" fill="#141a3d"/>
      ${[0, 1, 2, 3].map((c) => html`<rect x=${40 + c * 21} y="102" width="17" height="16" rx="4" fill="#fff"/>`)}
      ${[0, 1, 2, 3].map((c) => html`<rect x=${40 + c * 21} y="146" width="17" height="16" rx="4" fill="#fff"/>`)}
      <text x="80" y="140" text-anchor="middle" font-family="Lilita One, sans-serif" font-size="22" fill="#ff5a5f">${stage === 3 ? '= 0' : '× ÷ + −'}</text>
    </g>
  </svg>`;
}

export const DOOR_COLORS = ['#ff5a5f', '#3d8bff', '#2fbf71'];
/** A numbered door. state: '' closed, 'trap' swung open over a pit, 'safe' closed with a tick. */
export function Door({ i = 0, state = '' }) {
  const c = DOOR_COLORS[i % 3];
  return html`<svg class=${'art door-art' + (state ? ' is-' + state : '')} viewBox="0 0 120 170" aria-hidden="true">
    <rect x="6" y="6" width="108" height="160" rx="12" fill="#141a3d" stroke="#141a3d" stroke-width="5"/>
    <g class="door-pit"><rect x="14" y="14" width="92" height="150" rx="6" fill="#2a0f2e"/><circle cx="46" cy="70" r="7" fill="#ffc93c"/><circle cx="74" cy="70" r="7" fill="#ffc93c"/><circle cx="48" cy="71" r="3" fill="#141a3d"/><circle cx="76" cy="71" r="3" fill="#141a3d"/><path d="M40 98Q60 86 80 98" fill="none" stroke="#ffc93c" stroke-width="4" stroke-linecap="round"/></g>
    <g class="door-leaf">
      <rect x="14" y="14" width="92" height="150" rx="6" fill=${c} stroke="#141a3d" stroke-width="4"/>
      <rect x="26" y="26" width="68" height="52" rx="5" fill="rgba(255,255,255,.2)"/><rect x="26" y="90" width="68" height="60" rx="5" fill="rgba(0,0,0,.12)"/>
      <circle cx="92" cy="92" r="6" fill="#ffc93c" stroke="#141a3d" stroke-width="3"/>
      <text x="60" y="68" text-anchor="middle" font-family="Lilita One, sans-serif" font-size="40" fill="#fff" stroke="#141a3d" stroke-width="1.500">${i + 1}</text>
    </g>
  </svg>`;
}

export function Rocket({ color = '#ff5a5f', flame = true }) {
  return html`<svg class="art rocket-art" viewBox="0 0 60 110" aria-hidden="true">
    ${flame ? html`<path class="rocket-flame" d="M22 82Q30 112 38 82Z" fill="#ffc93c" stroke="#ff9340" stroke-width="3" stroke-linejoin="round"/>` : null}
    <path d="M12 66L2 84L18 78ZM48 66L58 84L42 78Z" fill=${color} stroke="#141a3d" stroke-width="4" stroke-linejoin="round"/>
    <path d="M30 4C46 20 48 50 44 82H16C12 50 14 20 30 4Z" fill="#fff8e7" stroke="#141a3d" stroke-width="4.500" stroke-linejoin="round"/>
    <path d="M30 4C36 10 40 18 42 28H18C20 18 24 10 30 4Z" fill=${color} stroke="#141a3d" stroke-width="4.500" stroke-linejoin="round"/>
    <circle cx="30" cy="46" r="10" fill="#4cc2ff" stroke="#141a3d" stroke-width="4"/>
  </svg>`;
}

export function Wheel({ angle = 0, spinning = false, duration = 5 }) {
  const n = WHEEL_WEDGES.length; const step = 360 / n; const r = 96;
  const pt = (deg, rad) => { const a = (deg - 90) * Math.PI / 180; return [100 + rad * Math.cos(a), 100 + rad * Math.sin(a)]; };
  const style = `transform: rotate(${angle}deg); transition: ${spinning ? `transform ${duration}s cubic-bezier(.12,.72,.1,1)` : 'none'};`;
  return html`<div class="wheel-wrap">
    <svg class="wheel-art" viewBox="0 0 200 200" aria-hidden="true">
      <g class="wheel-rot" style=${style}>
        ${WHEEL_WEDGES.map((w, i) => {
          const [x1, y1] = pt(i * step - step / 2, r); const [x2, y2] = pt(i * step + step / 2, r);
          return html`<g>
            <path d=${`M100 100L${x1} ${y1}A${r} ${r} 0 0 1 ${x2} ${y2}Z`} fill=${w.color} stroke="#141a3d" stroke-width="2.500"/>
            <text x="158" y="100" transform=${`rotate(${i * step - 90} 100 100)`} text-anchor="middle" dominant-baseline="central"
              font-family="Lilita One, sans-serif" font-size=${w.label.length > 10 ? 9.500 : w.label.length > 7 ? 11.500 : 15} fill="#141a3d">${w.label}</text>
          </g>`;
        })}
        ${WHEEL_WEDGES.map((w, i) => { const [x, y] = pt(i * step - step / 2, r - 5); return html`<circle cx=${x} cy=${y} r="3" fill="#fff8e7" stroke="#141a3d" stroke-width="1.500"/>`; })}
      </g>
      <circle cx="100" cy="100" r="97.500" fill="none" stroke="#141a3d" stroke-width="5"/>
      <circle cx="100" cy="100" r="13" fill="#fff8e7" stroke="#141a3d" stroke-width="4"/>
      <path d="M100 16L90 -2H110Z" fill="#ff5a5f" stroke="#141a3d" stroke-width="3.500" stroke-linejoin="round"/>
    </svg>
  </div>`;
}
/** The rotation (in degrees) that leaves wedge i under the pointer after a few full turns. */
export function wheelAngle(i, turns = 5, off = 0.5) {
  const step = 360 / WHEEL_WEDGES.length;
  return turns * 360 - i * step + (off - 0.5) * step * 0.7;
}

export const PRIZE_TEXT = (prize) => {
  if (!prize) return '';
  if (prize.k === 'pts') return '+' + fmtNum(prize.amt);
  return { double: 'Double', shield: 'Shield', fifty: '50/50' }[prize.pu] || '';
};

/** Words for what came out of a chest. `you` = on the player's own device; otherwise for the host's news feed. */
export function chestText(out, you = true) {
  if (!out) return '';
  const amt = fmtNum(out.amt || 0);
  switch (out.k) {
    case 'gold': return you ? `${amt} gold` : `found ${amt} gold`;
    case 'jackpot': return you ? `Jackpot: ${amt} gold` : `hit the jackpot: ${amt} gold`;
    case 'double': return you ? `Double up: ${amt} more gold` : `doubled up for ${amt} more gold`;
    case 'steal': return you ? `You pinched ${amt} from ${out.who}` : `pinched ${amt} from ${out.who}`;
    case 'blocked': return you ? `${out.who} had a shield. Take ${amt} anyway` : `was blocked by ${out.who}'s shield`;
    case 'bandit': return you ? `A bandit took ${amt}` : `lost ${amt} to a bandit`;
    case 'saved': return you ? 'A bandit! Your shield saved you' : 'used a shield on a bandit';
    case 'empty': return you ? 'Empty. Try the next one' : 'opened an empty chest';
    case 'shield': return you ? 'A shield. It blocks the next bandit' : 'found a shield';
    default: return '';
  }
}

export function useFullscreen() {
  const [on, setOn] = useState(!!document.fullscreenElement);
  useEffect(() => { const f = () => setOn(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  const toggle = useCallback(() => {
    try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (e) { /* not allowed here */ }
  }, []);
  return [on, toggle];
}

/** Draw a QR code for a link into an SVG string. Needs the qrcode library on the page. */
export function qrSvg(text) {
  try {
    const qr = globalThis.qrcode(0, 'M'); qr.addData(text); qr.make();
    const n = qr.getModuleCount(); let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#141a3d"/></svg>`;
  } catch (e) { return ''; }
}


// ---------- the no-question games ----------

/** A stopwatch. `face` is what shows in the window: a time, "?" or a countdown number. */
export function Stopwatch({ face = '', mode = '' }) {
  return html`<svg class=${'art watch-art' + (mode ? ' is-' + mode : '')} viewBox="0 0 120 138" aria-hidden="true">
    <rect x="50" y="4" width="20" height="16" rx="4" fill="#ffc93c" stroke="#141a3d" stroke-width="5"/>
    <rect x="92" y="24" width="14" height="12" rx="3" fill="#ff5a5f" stroke="#141a3d" stroke-width="4.500" transform="rotate(40 99 30)"/>
    <circle cx="60" cy="78" r="54" fill="#ff5a5f" stroke="#141a3d" stroke-width="6"/>
    <circle cx="60" cy="78" r="41" fill="#fff8e7" stroke="#141a3d" stroke-width="5"/>
    <g class="watch-ticks" stroke="#141a3d" stroke-width="3.500" stroke-linecap="round">
      <path d="M60 42v7M60 107v7M24 78h7M89 78h7"/>
    </g>
    <text x="60" y="89" text-anchor="middle" font-family="Lilita One, sans-serif" font-size=${String(face).length > 3 ? 25 : 34} fill="#141a3d">${face}</text>
  </svg>`;
}

/** Where the spots go for "How many?". The same seed always gives the same picture. */
export function spotPositions(jar) {
  const W = 160; const H = 90; const out = [];
  if (!jar) return { W, H, r: 4, spots: out };
  if (jar.mode === 'array') {
    const gap = Math.min((W - 24) / jar.cols, (H - 16) / jar.rows);
    const r = Math.min(5.200, gap * 0.36);
    const x0 = W / 2 - (gap * (jar.cols - 1)) / 2; const y0 = H / 2 - (gap * (jar.rows - 1)) / 2;
    for (let i = 0; i < jar.rows; i++) for (let j = 0; j < jar.cols; j++) out.push([x0 + j * gap, y0 + i * gap]);
    return { W, H, r, spots: out };
  }
  const rng = makeRng(jar.seed || 1);
  const r = jar.n > 40 ? 3.300 : jar.n > 22 ? 3.900 : 4.800;
  let need = r * 2.500; let tries = 0;
  while (out.length < jar.n && tries < 20000) {
    tries++;
    if (tries % 2500 === 0) need *= 0.900; // very crowded: let them sit a little closer
    const x = r + 3 + rng() * (W - 2 * r - 6); const y = r + 3 + rng() * (H - 2 * r - 6);
    if (out.every(([a, b]) => (a - x) * (a - x) + (b - y) * (b - y) >= need * need)) out.push([x, y]);
  }
  while (out.length < jar.n) out.push([r + 3 + rng() * (W - 2 * r - 6), r + 3 + rng() * (H - 2 * r - 6)]);
  return { W, H, r, spots: out };
}

const SPOT_COLORS = ['#ffc93c', '#2ee6c8', '#ff5a5f', '#3d8bff', '#ffffff'];
/** The board for "How many?": spots when `show` is on, a curtain when it is not. */
export function SpotField({ jar, show = true, cls = '' }) {
  const f = spotPositions(jar);
  const color = jar && jar.mode === 'array' ? SPOT_COLORS[(jar.seed || 0) % 3] : null;
  return html`<svg class=${'art spot-field ' + (show ? 'is-show ' : 'is-hidden ') + cls} viewBox=${`0 0 ${f.W} ${f.H}`} aria-hidden="true">
    <rect x="1.500" y="1.500" width=${f.W - 3} height=${f.H - 3} rx="7" fill="#141a3d" stroke="#2b3470" stroke-width="2"/>
    ${show ? f.spots.map(([x, y], i) => html`<g><circle cx=${x.toFixed(1)} cy=${y.toFixed(1)} r=${f.r} fill=${color || SPOT_COLORS[i % SPOT_COLORS.length]} stroke="#0b1030" stroke-width="1.200"/><circle cx=${(x - f.r * 0.300).toFixed(1)} cy=${(y - f.r * 0.320).toFixed(1)} r=${(f.r * 0.240).toFixed(2)} fill="rgba(255,255,255,.75)"/></g>`)
    : html`<text x=${f.W / 2} y=${f.H / 2 + 14} text-anchor="middle" font-family="Lilita One, sans-serif" font-size="44" fill="#2b3470">?</text>`}
  </svg>`;
}

/** How a time in milliseconds is written: 5.12 */
export const fmtSecs = (ms) => (Math.max(0, ms) / 1000).toFixed(2);
