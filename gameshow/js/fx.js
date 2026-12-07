// Confetti and other screen effects, drawn on one full-screen canvas.

const COLORS = ['#ffc93c', '#ff5a5f', '#2ee6c8', '#3d8bff', '#a66bff', '#ff6fb5', '#ffffff'];
let canvas, ctx, parts = [], raf = 0, last = 0;
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function ensure() {
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.className = 'fx-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  ctx = canvas.getContext('2d');
  const size = () => { canvas.width = innerWidth; canvas.height = innerHeight; };
  size(); addEventListener('resize', size);
}

function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  parts = parts.filter((p) => p.life > 0 && p.y < canvas.height + 40);
  for (const p of parts) {
    p.vy += p.g * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.life -= dt;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.globalAlpha = Math.min(1, p.life * 2);
    ctx.fillStyle = p.c;
    if (p.shape === 'coin') { ctx.beginPath(); ctx.ellipse(0, 0, p.s, p.s * Math.abs(Math.cos(p.rot * 2)) + 1, 0, 0, 7); ctx.fill(); ctx.strokeStyle = '#141a3d'; ctx.lineWidth = 2; ctx.stroke(); }
    else if (p.shape === 'star') { star(p.s); }
    else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
    ctx.restore();
  }
  raf = parts.length ? requestAnimationFrame(frame) : 0;
}
function star(r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2; const rr = i % 2 ? r * 0.45 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
}
function go() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }

/** A burst from a point. x and y are fractions of the screen (0 to 1). */
export function burst({ x = 0.5, y = 0.5, count = 60, power = 1, shape = 'paper', colors = COLORS } = {}) {
  if (reduced()) return;
  ensure();
  const n = Math.min(count, 400 - parts.length);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2; const v = (200 + Math.random() * 700) * power;
    parts.push({ x: x * canvas.width, y: y * canvas.height, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 300 * power, g: 1100, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12,
      s: shape === 'coin' ? 9 + Math.random() * 6 : 8 + Math.random() * 10, c: shape === 'coin' ? '#ffc93c' : colors[i % colors.length], life: 1.6 + Math.random() * 1.4, shape });
  }
  go();
}

/** Confetti falling from the top for a while. */
export function rain(seconds = 4, shape = 'paper') {
  if (reduced()) return;
  ensure();
  const end = performance.now() + seconds * 1000;
  const drop = () => {
    for (let i = 0; i < 8 && parts.length < 400; i++) {
      parts.push({ x: Math.random() * canvas.width, y: -20, vx: (Math.random() - 0.5) * 160, vy: 150 + Math.random() * 250, g: 260, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10,
        s: 9 + Math.random() * 10, c: COLORS[Math.floor(Math.random() * COLORS.length)], life: 5, shape: Math.random() < 0.15 ? 'star' : shape });
    }
    go();
    if (performance.now() < end) setTimeout(drop, 90);
  };
  drop();
}

/** Shake the whole stage briefly (used when the boss is hit). */
export function shake(el, strong = false) {
  if (!el || reduced()) return;
  el.classList.remove('shake', 'shake-big');
  void el.offsetWidth;
  el.classList.add(strong ? 'shake-big' : 'shake');
}

/** Position of an element's centre as screen fractions, for aiming a burst. */
export function centerOf(el) {
  if (!el) return { x: 0.5, y: 0.5 };
  const r = el.getBoundingClientRect();
  return { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight };
}
