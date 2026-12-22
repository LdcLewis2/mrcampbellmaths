/* Mr Campbell Maths: the question bank.
   Every question on the site that is made up on the spot comes from here: the worksheet maker,
   the starters, bingo and the practice pages. Each topic has three levels (1 easiest, 3 hardest).

   QB.topics                    the list of topics, in teaching order
   QB.one(id, level, rand)      one question: { q, a }  (both are small pieces of HTML)
   QB.set(id, level, n, rand)   n different questions
   QB.rng(seed)                 a repeatable random source, so the same code gives the same sheet

   No browser code in this file, so it can be tested with node (tests/questions.test.mjs). */
(function (root) {
  'use strict';

  /* ---------- random numbers that can be repeated ---------- */
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    const f = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const r = {
      f,
      int: (lo, hi) => lo + Math.floor(f() * (hi - lo + 1)),
      pick: arr => arr[Math.floor(f() * arr.length)],
      bool: (p = .5) => f() < p,
      nz: (lo, hi) => { let v; do v = r.int(lo, hi); while (v === 0); return v; },
      shuffle: arr => { const c = arr.slice(); for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c; },
      sample: (arr, n) => r.shuffle(arr).slice(0, n)
    };
    return r;
  }
  function seedFromText(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

  /* ---------- writing maths ---------- */
  const MINUS = '\u2212', TIMES = '\u00d7', DIV = '\u00f7', NB = '\u00a0', DEG = '\u00b0';
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
  const lcm = (a, b) => a / gcd(a, b) * b;
  const commas = s => s.length > 3 ? s.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : s;
  /* The whole number m multiplied by 10 to the power e, written out exactly (no rounding errors). */
  function dec(m, e) {
    const neg = m < 0; let s = String(Math.abs(m));
    if (e >= 0) s += '0'.repeat(e);
    else { const k = -e; if (s.length <= k) s = '0'.repeat(k - s.length + 1) + s; s = s.slice(0, s.length - k) + '.' + s.slice(s.length - k); s = s.replace(/0+$/, '').replace(/\.$/, ''); }
    const [i, d] = s.split('.');
    return (neg && +s !== 0 ? MINUS : '') + commas(i) + (d ? '.' + d : '');
  }
  /* m divided by 10^dp, always showing dp decimal places (3.70 stays 3.70). */
  function fixed(m, dp) {
    let s = String(Math.abs(m)); if (dp === 0) return (m < 0 ? MINUS : '') + commas(s);
    if (s.length <= dp) s = '0'.repeat(dp - s.length + 1) + s;
    return (m < 0 ? MINUS : '') + commas(s.slice(0, s.length - dp)) + '.' + s.slice(s.length - dp);
  }
  const n = v => dec(Math.round(v), 0);                       // a whole number
  const br = v => v < 0 ? '(' + n(v) + ')' : n(v);            // negatives in brackets after an operation sign
  const F = (a, b) => `<span class="frac"><span>${a}</span><span>${b}</span></span>`;
  const mixed = (w, a, b) => `${w}${F(a, b)}`;
  const sup = (b, p) => `${b}<sup>${String(p).replace('-', MINUS)}</sup>`;
  const v = x => `<i>${x}</i>`;                                // a letter standing for a number
  const box = '<span class="qbox"></span>';
  const money = p => '\u00a3' + (p % 100 === 0 ? commas(String(p / 100)) : fixed(p, 2));   // p is pence
  /* A fraction answer in its simplest form; top-heavy answers become mixed numbers. */
  function fracAns(a, b) {
    if (b < 0) { a = -a; b = -b; }
    const g = gcd(a, b) || 1; a /= g; b /= g;
    if (b === 1) return n(a);
    const sign = a < 0 ? MINUS : ''; a = Math.abs(a);
    if (a > b) return sign + mixed(Math.floor(a / b), a % b, b);
    return sign + F(a, b);
  }
  /* 3x − 2y + 5 from [[3,'x'],[-2,'y'],[5,'']].  Letters may carry powers: 'x<sup>2</sup>'. */
  function expr(terms) {
    let out = '';
    for (const [c, letter] of terms) {
      if (!c) continue;
      const mag = Math.abs(c), body = (letter ? (mag === 1 ? '' : n(mag)) : n(mag)) + (letter || '');
      out += out ? (c < 0 ? ` ${MINUS} ` : ' + ') + body : (c < 0 ? MINUS : '') + body;
    }
    return out || '0';
  }
  const X = v('x'), X2 = sup(v('x'), 2);
  const list = arr => arr.map(n).join(', ');

  /* ---------- the topics ---------- */
  const topics = [];
  /* ks: which key stages it suits. levels: what each level covers. ins: the instruction, one per level. */
  function def(id, name, strand, ks, levels, ins, gen) { topics.push({ id, name, strand, ks, levels, ins: Array.isArray(ins) ? ins : [ins, ins, ins], gen }); }

  /* ===== Number ===== */
  def('add', 'Addition', 'Number', [2], ['Two-digit numbers', 'Three- and four-digit numbers', 'Decimals'], 'Work out', (L, r) => {
    if (L === 1) { const a = r.int(12, 78), b = r.int(11, 98 - a > 11 ? 98 - a + 30 : 45); return { q: `${n(a)} + ${n(b)}`, a: n(a + b) }; }
    if (L === 2) { const a = r.int(125, 6999), b = r.int(118, 2999); return { q: `${n(a)} + ${n(b)}`, a: n(a + b) }; }
    const da = r.pick([1, 2]), db = r.pick([1, 2]), a = r.int(11, 999), b = r.int(11, 999), s = a * 10 ** (2 - da) + b * 10 ** (2 - db);
    return { q: `${dec(a, -da)} + ${dec(b, -db)}`, a: dec(s, -2) };
  });
  def('sub', 'Subtraction', 'Number', [2], ['Two-digit numbers', 'Three- and four-digit numbers', 'Decimals'], 'Work out', (L, r) => {
    if (L === 1) { const a = r.int(31, 99), b = r.int(12, a - 8); return { q: `${n(a)} ${MINUS} ${n(b)}`, a: n(a - b) }; }
    if (L === 2) { const a = r.int(420, 9500), b = r.int(118, a - 60); return { q: `${n(a)} ${MINUS} ${n(b)}`, a: n(a - b) }; }
    const da = r.pick([1, 2]), db = r.pick([1, 2]); let a = r.int(200, 999) * 10 ** (2 - da), b = r.int(11, 199) * 10 ** (2 - db);
    if (b >= a) b = Math.floor(a / 3) + 1;
    return { q: `${dec(a, -2)} ${MINUS} ${dec(b, -2)}`, a: dec(a - b, -2) };
  });
  def('tables', 'Times tables', 'Number', [2], ['2, 3, 4, 5 and 10 times tables', 'All tables to 12 \u00d7 12', 'Division facts and missing numbers'], ['Work out', 'Work out', 'Find the missing number'], (L, r) => {
    if (L === 1) { const a = r.pick([2, 3, 4, 5, 10]), b = r.int(2, 12); return r.bool() ? { q: `${a} ${TIMES} ${b}`, a: n(a * b) } : { q: `${b} ${TIMES} ${a}`, a: n(a * b) }; }
    const a = r.pick([3, 4, 6, 7, 8, 9, 11, 12, 6, 7, 8, 9]), b = r.int(3, 12);
    if (L === 2) return { q: `${a} ${TIMES} ${b}`, a: n(a * b) };
    return r.pick([
      () => ({ q: `${n(a * b)} ${DIV} ${a} = ${box}`, a: n(b) }),
      () => ({ q: `${box} ${TIMES} ${a} = ${n(a * b)}`, a: n(b) }),
      () => ({ q: `${a} ${TIMES} ${box} = ${n(a * b)}`, a: n(b) }),
      () => ({ q: `${box} ${DIV} ${a} = ${b}`, a: n(a * b) })
    ])();
  });
  def('mult', 'Multiplication', 'Number', [2, 3], ['Two digits by one digit', 'Three digits by one digit', 'Two digits by two digits'], 'Work out', (L, r) => {
    const a = L === 1 ? r.int(13, 98) : L === 2 ? r.int(124, 987) : r.int(13, 96), b = L === 3 ? r.int(12, 79) : r.int(3, 9);
    return { q: `${n(a)} ${TIMES} ${n(b)}`, a: n(a * b) };
  });
  def('div', 'Division', 'Number', [2, 3], ['Two digits by one digit', 'Three digits by one digit', 'Dividing by a two-digit number'], 'Work out', (L, r) => {
    let d, q;
    if (L === 1) { d = r.int(2, 9); q = r.int(Math.ceil(24 / d), Math.floor(99 / d)); if (q < 4) q = r.int(11, 12); }
    else if (L === 2) { d = r.int(3, 9); q = r.int(Math.ceil(120 / d), Math.floor(999 / d)); }
    else { d = r.pick([11, 12, 13, 14, 15, 16, 18, 21, 24, 25]); q = r.int(12, 48); }
    return { q: `${n(d * q)} ${DIV} ${n(d)}`, a: n(q) };
  });
  def('pow10', 'Multiplying and dividing by 10, 100 and 1,000', 'Number', [2, 3], ['Whole numbers', 'Decimals', 'Multiplying and dividing by 0.1 and 0.01'], 'Work out', (L, r) => {
    if (L === 1) { const p = r.int(1, 3); if (r.bool(.6)) { const a = r.int(12, 480); return { q: `${n(a)} ${TIMES} ${n(10 ** p)}`, a: dec(a, p) }; } const a = r.int(12, 480); return { q: `${dec(a, p)} ${DIV} ${n(10 ** p)}`, a: n(a) }; }
    if (L === 2) { const p = r.int(1, 3), m = r.int(12, 9999), e = -r.int(1, 2); return r.bool() ? { q: `${dec(m, e)} ${TIMES} ${n(10 ** p)}`, a: dec(m, e + p) } : { q: `${dec(m, e + 1)} ${DIV} ${n(10 ** p)}`, a: dec(m, e + 1 - p) }; }
    const p = r.int(1, 2), m = r.int(12, 999), e = -r.int(0, 1), small = p === 1 ? '0.1' : '0.01';
    return r.bool() ? { q: `${dec(m, e)} ${TIMES} ${small}`, a: dec(m, e - p) } : { q: `${dec(m, e)} ${DIV} ${small}`, a: dec(m, e + p) };
  });
  def('round', 'Rounding', 'Number', [2, 3], ['To the nearest 10 or 100', 'To the nearest 1,000 and to decimal places', 'To significant figures'], '', (L, r) => {
    if (L === 1) { const p = r.pick([1, 2]), a = p === 1 ? r.int(13, 998) : r.int(120, 9980), u = 10 ** p; return { q: `Round ${n(a)} to the nearest ${n(u)}`, a: n(Math.round(a / u) * u) }; }
    if (L === 2) {
      if (r.bool(.35)) { const a = r.int(1200, 98700); return { q: `Round ${n(a)} to the nearest 1,000`, a: n(Math.round(a / 1000) * 1000) }; }
      const dp = r.pick([1, 2]), m = r.int(1011, 98989), u = 10 ** (3 - dp);
      return { q: `Round ${dec(m, -3)} to ${dp} decimal place${dp > 1 ? 's' : ''}`, a: fixed(Math.round(m / u), dp) };
    }
    for (;;) {
      const s = r.int(1, 3), digits = s + r.int(1, 2), m = r.int(10 ** (digits - 1), 10 ** digits - 1), e = r.pick([0, 1, 2, -digits, -digits - 1, -digits - 2, 1 - digits]);
      const u = 10 ** (digits - s), mr = Math.round(m / u) * u;
      if (m % 10 === 0 || String(mr).length !== digits) continue;                  // no trailing zero to start, no roll-over like 996 -> 1000
      if (e < 0 && (mr / u) % 10 === 0 && -e > digits - s) continue;              // would need a trailing zero after the point
      return { q: `Round ${dec(m, e)} to ${s} significant figure${s > 1 ? 's' : ''}`, a: dec(mr, e) };
    }
  });
  def('neg', 'Negative numbers', 'Number', [2, 3], ['Adding and subtracting across zero', 'Adding and subtracting negative numbers', 'Multiplying and dividing'], 'Work out', (L, r) => {
    if (L === 1) { const a = r.int(1, 12), b = r.int(a + 1, a + 12); return r.pick([() => ({ q: `${a} ${MINUS} ${b}`, a: n(a - b) }), () => ({ q: `${n(-a)} + ${b}`, a: n(b - a) }), () => ({ q: `${n(-a)} ${MINUS} ${b - a}`, a: n(-b) })])(); }
    if (L === 2) { const a = r.int(2, 15), b = r.int(2, 15); return r.pick([() => ({ q: `${a} ${MINUS} ${br(-b)}`, a: n(a + b) }), () => ({ q: `${n(-a)} + ${br(-b)}`, a: n(-a - b) }), () => ({ q: `${a} + ${br(-b)}`, a: n(a - b) }), () => ({ q: `${n(-a)} ${MINUS} ${br(-b)}`, a: n(b - a) })])(); }
    const a = r.int(2, 12), b = r.int(2, 12);
    return r.pick([() => ({ q: `${n(-a)} ${TIMES} ${b}`, a: n(-a * b) }), () => ({ q: `${a} ${TIMES} ${br(-b)}`, a: n(-a * b) }), () => ({ q: `${n(-a)} ${TIMES} ${br(-b)}`, a: n(a * b) }), () => ({ q: `${n(-a * b)} ${DIV} ${a}`, a: n(-b) }), () => ({ q: `${n(a * b)} ${DIV} ${br(-a)}`, a: n(-b) }), () => ({ q: `${n(-a * b)} ${DIV} ${br(-a)}`, a: n(b) }), () => ({ q: sup(`(${n(-a)})`, 2), a: n(a * a) })])();
  });
  def('bidmas', 'Order of operations', 'Number', [2, 3], ['Two operations', 'Brackets and powers', 'Mixed, with powers'], 'Work out', (L, r) => {
    const a = r.int(2, 9), b = r.int(2, 9), c = r.int(2, 9), d = r.int(2, 6);
    if (L === 1) return r.pick([() => ({ q: `${a} + ${b} ${TIMES} ${c}`, a: n(a + b * c) }), () => ({ q: `${a} ${TIMES} ${b} + ${c}`, a: n(a * b + c) }), () => ({ q: `${b * c + a} ${MINUS} ${b} ${TIMES} ${c}`, a: n(a) }), () => ({ q: `${a} + ${b * c} ${DIV} ${c}`, a: n(a + b) }), () => ({ q: `${a * b + c * d} ${MINUS} ${c} ${TIMES} ${d}`, a: n(a * b) }), () => ({ q: `${a * b + c} ${MINUS} ${n(a * b)} ${DIV} ${a}`, a: n(a * b + c - b) })])();
    if (L === 2) return r.pick([() => ({ q: `(${a} + ${b}) ${TIMES} ${c}`, a: n((a + b) * c) }), () => ({ q: `${a} ${TIMES} (${b + c} ${MINUS} ${c})`, a: n(a * b) }), () => ({ q: `(${a * c} + ${b * c}) ${DIV} ${c}`, a: n(a + b) }), () => ({ q: `${sup(a, 2)} + ${b}`, a: n(a * a + b) }), () => ({ q: `${c} ${TIMES} ${sup(d, 2)}`, a: n(c * d * d) }), () => ({ q: `${sup(a + 1, 2)} ${MINUS} ${b} ${TIMES} ${Math.min(c, Math.floor((a + 1) * (a + 1) / b))}`, a: n((a + 1) * (a + 1) - b * Math.min(c, Math.floor((a + 1) * (a + 1) / b))) })])();
    return r.pick([() => ({ q: `${sup(`(${a} + ${d})`, 2)} ${MINUS} ${b} ${TIMES} ${c}`, a: n((a + d) * (a + d) - b * c) }), () => ({ q: `${a} + ${sup(d, 2)} ${TIMES} ${c}`, a: n(a + d * d * c) }), () => ({ q: `(${sup(a + 1, 2)} ${MINUS} 1) ${DIV} ${a}`, a: n(a + 2) }), () => ({ q: `${c} ${TIMES} ${sup(`(${b + d} ${MINUS} ${b})`, 2)} + ${a}`, a: n(c * d * d + a) }), () => ({ q: `${a * b} ${DIV} ${a} + ${sup(d, 3)}`, a: n(b + d ** 3) }), () => ({ q: `${n(a * b * c)} ${DIV} (${b} ${TIMES} ${c}) + ${sup(d, 2)}`, a: n(a + d * d) })])();
  });
  const primeFactors = k => { const out = []; for (let p = 2; k > 1; p++) while (k % p === 0) { out.push(p); k /= p; } return out; };
  def('fmp', 'Factors, multiples and primes', 'Number', [2, 3], ['Listing factors and multiples', 'Highest common factor and lowest common multiple', 'Product of prime factors'], '', (L, r) => {
    if (L === 1) {
      if (r.bool(.4)) { const k = r.int(3, 12); return { q: `Write the first five multiples of ${k}`, a: list([1, 2, 3, 4, 5].map(i => i * k)) }; }
      const k = r.pick([12, 15, 16, 18, 20, 24, 27, 28, 30, 32, 35, 36, 40, 42, 45, 48, 50]), fs = []; for (let i = 1; i <= k; i++) if (k % i === 0) fs.push(i);
      return { q: `List all the factors of ${k}`, a: list(fs) };
    }
    if (L === 2) {
      const g = r.int(2, 9); let p, q; do { p = r.int(2, 8); q = r.int(2, 8); } while (p === q || gcd(p, q) !== 1); const a = g * p, b = g * q;
      return r.bool() ? { q: `Find the highest common factor of ${a} and ${b}`, a: n(g) } : { q: `Find the lowest common multiple of ${a} and ${b}`, a: n(lcm(a, b)) };
    }
    const k = r.pick([24, 36, 40, 45, 48, 54, 56, 60, 63, 72, 75, 80, 84, 90, 96, 100, 108, 120, 126, 132, 140, 150, 180, 200, 225, 240, 252, 300]), pf = primeFactors(k), parts = [];
    for (const p of [...new Set(pf)]) { const c = pf.filter(x => x === p).length; parts.push(c > 1 ? sup(p, c) : String(p)); }
    return { q: `Write ${k} as a product of its prime factors`, a: parts.join(` ${TIMES} `) };
  });
  const SQRT = x => `\u221a<span class="rad-in">${x}</span>`, CBRT = x => `<sup>3</sup>\u221a<span class="rad-in">${x}</span>`;
  def('powers', 'Powers and roots', 'Number', [2, 3], ['Square numbers and square roots', 'Cubes, cube roots and bigger squares', 'Higher powers and mixed calculations'], 'Work out', (L, r) => {
    if (L === 1) { const a = r.int(2, 12); return r.bool() ? { q: sup(a, 2), a: n(a * a) } : { q: SQRT(a * a), a: n(a) }; }
    if (L === 2) { const a = r.pick([2, 3, 4, 5, 10]), b = r.int(13, 20); return r.pick([() => ({ q: sup(a, 3), a: n(a ** 3) }), () => ({ q: CBRT(n(a ** 3)), a: n(a) }), () => ({ q: sup(b, 2), a: n(b * b) }), () => ({ q: SQRT(b * b), a: n(b) })])(); }
    const a = r.int(2, 9), b = r.int(2, 9), c = r.pick([2, 3, 4, 5]);
    return r.pick([() => { const p = r.int(4, 7); return { q: sup(2, p), a: n(2 ** p) }; }, () => ({ q: sup(3, 4), a: '81' }), () => { const p = r.int(4, 6); return { q: sup(10, p), a: n(10 ** p) }; }, () => ({ q: `${sup(a, 2)} + ${sup(b, 2)}`, a: n(a * a + b * b) }), () => ({ q: `${sup(c, 3)} ${MINUS} ${sup(a > 5 ? a - 4 : a, 2)}`, a: n(c ** 3 - (a > 5 ? a - 4 : a) ** 2) }), () => ({ q: `${SQRT(a * a)} ${TIMES} ${sup(c, 2)}`, a: n(a * c * c) }), () => ({ q: `${SQRT(n(a * a * b * b))}`, a: n(a * b) })])();
  });
  const properPair = (r, dmax, dmin = 2) => { let a, b; do { b = r.int(dmin, dmax); a = r.int(1, b - 1); } while (gcd(a, b) !== 1); return [a, b]; };
  def('fsimp', 'Simplifying fractions', 'Number', [2, 3], ['Dividing by 2, 5 or 10', 'Any common factor', 'Mixed numbers and improper fractions'], ['Simplify', 'Simplify fully', ''], (L, r) => {
    if (L === 1) { const [a, b] = properPair(r, 6), k = r.pick([2, 5, 10]); return { q: F(a * k, b * k), a: F(a, b) }; }
    if (L === 2) { const [a, b] = properPair(r, 12), k = r.pick([3, 4, 6, 7, 8, 9, 12]); return { q: F(a * k, b * k), a: F(a, b) }; }
    const [a, b] = properPair(r, 9), w = r.int(1, 6), top = w * b + a;
    return r.bool() ? { q: `Write ${F(top, b)} as a mixed number`, a: mixed(w, a, b) } : { q: `Write ${mixed(w, a, b)} as an improper fraction`, a: F(top, b) };
  });
  def('fof', 'Fractions of amounts', 'Number', [2, 3], ['Unit fractions', 'Non-unit fractions', 'Finding the whole'], ['Work out', 'Work out', ''], (L, r) => {
    if (L === 1) { const d = r.int(2, 10), k = r.int(2, 12); return { q: `${F(1, d)} of ${n(d * k)}`, a: n(k) }; }
    const [a, b] = properPair(r, 10, 3), k = r.int(2, 12);
    if (L === 2) return { q: `${F(a, b)} of ${n(b * k)}`, a: n(a * k) };
    return { q: `${F(a, b)} of a number is ${n(a * k)}. Find the number.`, a: n(b * k) };
  });
  def('fadd', 'Adding and subtracting fractions', 'Number', [2, 3], ['Same denominator', 'Different denominators', 'Mixed numbers'], 'Work out. Give your answer in its simplest form', (L, r) => {
    if (L === 1) { const d = r.int(5, 12); let a = r.int(1, d - 2), b = r.int(1, d - 1 - a); if (r.bool(.4)) { [a, b] = [Math.max(a, b) + 1, Math.min(a, b)]; return { q: `${F(a, d)} ${MINUS} ${F(b, d)}`, a: fracAns(a - b, d) }; } return { q: `${F(a, d)} + ${F(b, d)}`, a: fracAns(a + b, d) }; }
    if (L === 2) { let a, b, c, d; do { [a, b] = properPair(r, 10); [c, d] = properPair(r, 12); } while (b === d || a * d === c * b); if (r.bool(.45)) { if (a * d < c * b) [a, b, c, d] = [c, d, a, b]; return { q: `${F(a, b)} ${MINUS} ${F(c, d)}`, a: fracAns(a * d - c * b, b * d) }; } return { q: `${F(a, b)} + ${F(c, d)}`, a: fracAns(a * d + c * b, b * d) }; }
    let a, b, c, d; do { [a, b] = properPair(r, 8); [c, d] = properPair(r, 8); } while (b === d);
    const w1 = r.int(1, 4), w2 = r.int(1, 3), t1 = w1 * b + a, t2 = w2 * d + c;
    if (r.bool(.45) && t1 * d !== t2 * b) { const big = t1 * d > t2 * b; const [p, q, s] = big ? [mixed(w1, a, b), mixed(w2, c, d), t1 * d - t2 * b] : [mixed(w2, c, d), mixed(w1, a, b), t2 * b - t1 * d]; return { q: `${p} ${MINUS} ${q}`, a: fracAns(s, b * d) }; }
    return { q: `${mixed(w1, a, b)} + ${mixed(w2, c, d)}`, a: fracAns(t1 * d + t2 * b, b * d) };
  });
  def('fmul', 'Multiplying and dividing fractions', 'Number', [2, 3], ['Multiplying fractions', 'Dividing fractions', 'Mixed numbers'], 'Work out. Give your answer in its simplest form', (L, r) => {
    const [a, b] = properPair(r, 9), [c, d] = properPair(r, 9), k = r.int(2, 9);
    if (L === 1) return r.bool(.35) ? { q: `${F(a, b)} ${TIMES} ${k}`, a: fracAns(a * k, b) } : { q: `${F(a, b)} ${TIMES} ${F(c, d)}`, a: fracAns(a * c, b * d) };
    if (L === 2) return r.bool(.3) ? { q: `${F(a, b)} ${DIV} ${k}`, a: fracAns(a, b * k) } : { q: `${F(a, b)} ${DIV} ${F(c, d)}`, a: fracAns(a * d, b * c) };
    const w1 = r.int(1, 3), w2 = r.int(1, 3), t1 = w1 * b + a, t2 = w2 * d + c;
    return r.bool() ? { q: `${mixed(w1, a, b)} ${TIMES} ${mixed(w2, c, d)}`, a: fracAns(t1 * t2, b * d) } : { q: `${mixed(w1, a, b)} ${DIV} ${mixed(w2, c, d)}`, a: fracAns(t1 * d, b * t2) };
  });
  def('fdp', 'Fractions, decimals and percentages', 'Number', [2, 3], ['Halves, quarters, tenths and hundredths', 'Fifths, eighths, twentieths and more', 'Harder conversions'], '', (L, r) => {
    /* each entry: [numerator, denominator]; decimal and percentage are worked out exactly */
    const pool = L === 1 ? [[1, 2], [1, 4], [3, 4], [1, 10], [3, 10], [7, 10], [9, 10], [1, 100], [7, 100], [23, 100], [41, 100], [1, 5]]
      : L === 2 ? [[2, 5], [3, 5], [4, 5], [1, 8], [3, 8], [5, 8], [7, 8], [1, 20], [3, 20], [7, 20], [11, 20], [1, 25], [3, 25], [9, 25], [1, 50], [17, 50]]
        : [[1, 40], [3, 40], [9, 40], [1, 200], [7, 200], [1, 125], [6, 5], [7, 4], [9, 8], [13, 10], [5, 2], [11, 8], [27, 20], [3, 16], [1, 16]];
    const [a, b] = r.pick(pool), th = a * 100000 / b, D = dec(th, -5), P = dec(th, -3) + '%', Fr = a > b ? `${F(a, b)}` : F(a, b);
    const forms = [['a fraction in its simplest form', a > b ? fracAns(a, b) : Fr, Fr], ['a decimal', D, D], ['a percentage', P, P]];
    let i, j; do { i = r.int(0, 2); j = r.int(0, 2); } while (i === j);
    return { q: `Write ${forms[i][2]} as ${forms[j][0]}`, a: forms[j][1] };
  });
  def('pct', 'Percentages of amounts', 'Number', [2, 3], ['10%, 50%, 25%, 20%, 5% and 1%', 'Multiples of 5% and small percentages', 'Any percentage'], 'Work out', (L, r) => {
    if (L === 1) { const p = r.pick([10, 50, 25, 20, 5, 1, 10, 50]), amt = (p === 25 ? 4 : p === 5 ? 20 : p === 1 ? 100 : p === 20 ? 5 : p === 50 ? 2 : 10) * r.int(2, 30); return { q: `${p}% of ${n(amt)}`, a: n(p * amt / 100) }; }
    if (L === 2) { const p = r.pick([15, 30, 35, 40, 45, 60, 65, 70, 75, 80, 85, 90, 95, 2, 3, 11, 12]), amt = r.pick([20, 40, 60, 80, 120, 140, 160, 180, 200, 240, 260, 300, 320, 360, 400, 440, 480, 500, 600, 640, 720, 800]); return { q: `${p}% of ${n(amt)}`, a: dec(p * amt, -2) }; }
    if (r.bool(.25)) { const amt = r.int(4, 90) * 10; return { q: `17.5% of ${n(amt)}`, a: dec(175 * amt, -3) }; }
    let p; do p = r.int(11, 98); while (p % 5 === 0); const amt = r.int(3, 95) * 10;
    return { q: `${p}% of ${n(amt)}`, a: dec(p * amt, -2) };
  });
  def('pctchange', 'Percentage change', 'Number', [3, 4], ['Simple increases and decreases', 'Harder increases and decreases', 'Reverse percentages'], '', (L, r) => {
    const up = r.bool();
    if (L === 1) { const p = r.pick([10, 20, 25, 50, 5]), amt = 20 * r.int(2, 25); return { q: `${up ? 'Increase' : 'Decrease'} ${n(amt)} by ${p}%`, a: dec(amt * (100 + (up ? p : -p)), -2) }; }
    if (L === 2) { const p = r.pick([15, 35, 45, 12, 8, 3, 17, 22, 2.5, 7.5, 65, 85]), amt = 20 * r.int(3, 45); return { q: `${up ? 'Increase' : 'Decrease'} ${money(amt * 100)} by ${String(p)}%`, a: money(Math.round(amt * (100 + (up ? p : -p)))) }; }
    const p = r.pick([10, 20, 25, 5, 15, 30, 40, 60]), orig = 20 * r.int(2, 40), now = orig * (100 + (up ? p : -p)) / 100, thing = r.pick(['coat', 'bike', 'phone', 'ticket', 'game', 'pair of trainers', 'tent']);
    return { q: `After a ${p}% ${up ? 'increase' : 'reduction'}, a ${thing} costs ${money(now * 100)}. Find the original price.`, a: money(orig * 100) };
  });
  const NAMES = ['Amara', 'Ben', 'Chloe', 'Dev', 'Ella', 'Finn', 'Grace', 'Hari', 'Isla', 'Jack', 'Kofi', 'Leah', 'Mo', 'Nina', 'Omar', 'Priya', 'Rosa', 'Sam', 'Tia', 'Will', 'Yusuf', 'Zara'];
  def('ratio', 'Ratio', 'Number', [2, 3, 4], ['Simplifying ratios', 'Sharing in a ratio', 'Given one part or the difference'], '', (L, r) => {
    let a, b; do { a = r.int(1, 9); b = r.int(1, 9); } while (a === b || gcd(a, b) !== 1);
    if (L === 1) { const k = r.int(2, 12); return { q: `Simplify ${n(a * k)}${NB}:${NB}${n(b * k)}`, a: `${a}${NB}:${NB}${b}` }; }
    const k = r.pick([2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20]), [p, q] = r.sample(NAMES, 2);
    if (L === 2) return { q: `Share \u00a3${n((a + b) * k)} in the ratio ${a}${NB}:${NB}${b}`, a: `\u00a3${n(a * k)} and \u00a3${n(b * k)}` };
    if (r.bool() || Math.abs(a - b) < 1) return { q: `${p} and ${q} share some money in the ratio ${a}${NB}:${NB}${b}. ${p} gets \u00a3${n(a * k)}. How much does ${q} get?`, a: `\u00a3${n(b * k)}` };
    const more = a > b ? p : q;
    return { q: `${p} and ${q} share some money in the ratio ${a}${NB}:${NB}${b}. ${more} gets \u00a3${n(Math.abs(a - b) * k)} more than ${more === p ? q : p}. How much do they share in total?`, a: `\u00a3${n((a + b) * k)}` };
  });
  const sf = (m, e) => `${dec(m, -(String(m).length - 1))} ${TIMES} ${sup(10, e + String(m).length - 1)}`;     // m × 10^e in standard form
  def('stdform', 'Standard form', 'Number', [3, 4], ['Large numbers', 'Small numbers', 'Multiplying and dividing'], '', (L, r) => {
    const m = r.pick([r.int(2, 9), r.int(11, 99), r.int(101, 999)]); if (m % 10 === 0) return topics.find(t => t.id === 'stdform').gen(L, r);
    if (L === 1) { const e = r.int(2, 6); return r.bool() ? { q: `Write ${dec(m, e)} in standard form`, a: sf(m, e) } : { q: `Write ${sf(m, e)} as an ordinary number`, a: dec(m, e) }; }
    if (L === 2) { const e = -String(m).length - r.int(0, 4); return r.bool() ? { q: `Write ${dec(m, e)} in standard form`, a: sf(m, e) } : { q: `Write ${sf(m, e)} as an ordinary number`, a: dec(m, e) }; }
    const M = [12, 15, 2, 25, 3, 4, 5, 6, 8], tens = x => x > 9 ? -1 : 0;   // 12 means 1.2, 25 means 2.5
    const A = r.pick(M), B = r.pick(M), ea = r.int(2, 7), eb = r.int(-5, 5) || 3;
    const strip = x => { let z = 0; while (x % 10 === 0) { x /= 10; z++; } return [x, z]; };
    if (r.bool()) { const [P, z] = strip(A * B); return { q: `(${sf(A, ea + tens(A))}) ${TIMES} (${sf(B, eb + tens(B))})`, a: sf(P, ea + tens(A) + eb + tens(B) + z) + '' , ins: 'Work out. Give your answer in standard form' }; }
    const [P, z] = strip(A * B);   // (A×B) ÷ B = A
    return { q: `(${sf(P, ea + tens(A) + eb + tens(B) + z)}) ${DIV} (${sf(B, eb + tens(B))})`, a: sf(A, ea + tens(A)), ins: 'Work out. Give your answer in standard form' };
  });

  /* ===== Algebra ===== */
  def('seq', 'Sequences', 'Algebra', [2, 3, 4], ['Next terms', 'The <i>n</i>th term', 'Harder <i>n</i>th terms'], '', (L, r) => {
    const N = v('n');
    if (L === 1) { const d = r.pick([2, 3, 4, 5, 6, 7, 8, 9, -2, -3, -4, -5]), s = d > 0 ? r.int(1, 20) : r.int(40, 70), t = i => s + d * i; return { q: `Find the next two terms: ${list([0, 1, 2, 3].map(t))}, \u2026`, a: list([4, 5].map(t)) }; }
    if (L === 2) { const d = r.int(2, 9), c = r.int(-8, 9), t = i => d * i + c; return { q: `Find the ${N}th term: ${list([1, 2, 3, 4].map(t))}, \u2026`, a: expr([[d, N], [c, '']]) }; }
    if (r.bool(.6)) { const d = -r.int(2, 8), c = r.int(20, 60), t = i => d * i + c; return { q: `Find the ${N}th term: ${list([1, 2, 3, 4].map(t))}, \u2026`, a: `${n(c)} ${MINUS} ${n(-d)}${N}` }; }
    const d = r.int(2, 9), c = r.int(-9, 12), k = r.pick([10, 20, 50, 100]);
    return { q: `A sequence starts ${list([1, 2, 3, 4].map(i => d * i + c))}, \u2026 Find the ${k}th term.`, a: n(d * k + c) };
  });
  def('collect', 'Collecting like terms', 'Algebra', [3, 4], ['One letter', 'Two letters and numbers', 'With powers'], 'Simplify', (L, r) => {
    const A = v(r.pick(['a', 'x', 'm', 'p', 't'])), B = v(r.pick(['b', 'y', 'n', 'q', 'k']));
    if (L === 1) { let c; do c = [r.int(2, 9), r.nz(-8, 9), r.nz(-8, 9)]; while (c[0] + c[1] + c[2] === 0 || c[0] + c[1] + c[2] === 1 && false); return { q: expr(c.map(k => [k, A])), a: expr([[c[0] + c[1] + c[2], A]]) }; }
    if (L === 2) { let a1, a2, b1, b2; do { a1 = r.int(2, 9); a2 = r.nz(-8, 9); b1 = r.nz(-9, 9); b2 = r.nz(-9, 9); } while (!(a1 + a2) || !(b1 + b2)); const second = r.bool(.7) ? B : ''; return { q: expr([[a1, A], [b1, second], [a2, A], [b2, second]]), a: expr([[a1 + a2, A], [b1 + b2, second]]) }; }
    const A2 = sup(A, 2), AB = A + B; let a1, a2, b1, b2; do { a1 = r.int(2, 9); a2 = r.nz(-8, 9); b1 = r.nz(-9, 9); b2 = r.nz(-9, 9); } while (!(a1 + a2) || !(b1 + b2));
    const [hi, lo] = r.bool() ? [A2, A] : [AB, A];
    return { q: expr([[a1, hi], [b1, lo], [a2, hi], [b2, lo]]), a: expr([[a1 + a2, hi], [b1 + b2, lo]]) };
  });
  def('subst', 'Substitution', 'Algebra', [2, 3, 4], ['One letter, positive numbers', 'Two letters, including negatives', 'Powers and brackets'], 'Find the value of', (L, r) => {
    const A = v('a'), B = v('b');
    if (L === 1) { const a = r.int(2, 9), k = r.int(2, 9), c = r.int(1, 12); const pick = r.pick([[expr([[k, A], [c, '']]), k * a + c], [expr([[k, A], [-Math.min(c, k * a - 1), '']]), k * a - Math.min(c, k * a - 1)], [`${n(k * a + c)} ${MINUS} ${n(k)}${A}`, c], [`${F(n(a * k) /* placeholder */, 1)}`, 0]].slice(0, 3)); return { q: `${pick[0]}${NB}${NB} when ${A} = ${a}`, a: n(pick[1]) }; }
    if (L === 2) { const a = r.int(2, 8), b = -r.int(2, 7), k = r.int(2, 6), m = r.int(2, 5); const pick = r.pick([[expr([[k, A], [m, B]]), k * a + m * b], [`${A}${B}`, a * b], [expr([[1, A], [-1, B]]), a - b], [expr([[k, A], [-m, B]]), k * a - m * b], [`${n(k)}${A}${B}`, k * a * b]]); return { q: `${pick[0]}${NB}${NB} when ${A} = ${a} and ${B} = ${n(b)}`, a: n(pick[1]) }; }
    const a = -r.int(2, 6), b = r.int(2, 7), k = r.int(2, 5), A2 = sup(A, 2), B2 = sup(B, 2);
    const pick = r.pick([[`${A2} + ${B}`, a * a + b], [`${n(k)}${A2} ${MINUS} ${B}`, k * a * a - b], [`${n(k)}(${A} + ${B})`, k * (a + b)], [`${B2} ${MINUS} ${n(k)}${A}`, b * b - k * a], [`${A}${B2}`, a * b * b], [`${sup(`(${A} + ${B})`, 2)}`, (a + b) ** 2]]);
    return { q: `${pick[0]}${NB}${NB} when ${A} = ${n(a)} and ${B} = ${b}`, a: n(pick[1]) };
  });
  def('expand', 'Expanding brackets', 'Algebra', [3, 4], ['A single bracket', 'Harder single brackets', 'Double brackets'], ['Expand', 'Expand and simplify', 'Expand and simplify'], (L, r) => {
    if (L === 1) { const k = r.int(2, 9), p = r.pick([1, 1, 2, 3, 4, 5]), c = r.nz(-9, 9); return { q: `${k}(${expr([[p, X], [c, '']])})`, a: expr([[k * p, X], [k * c, '']]) }; }
    if (L === 2) return r.pick([
      () => { const k = -r.int(2, 8), p = r.int(1, 4), c = r.nz(-9, 9); return { q: `${n(k)}(${expr([[p, X], [c, '']])})`, a: expr([[k * p, X], [k * c, '']]), ins: 'Expand' }; },
      () => { const k = r.int(1, 6), p = r.int(1, 5), c = r.nz(-9, 9); return { q: `${k === 1 ? '' : k}${X}(${expr([[p, X], [c, '']])})`, a: expr([[k * p, X2], [k * c, X]]), ins: 'Expand' }; },
      () => { const k = r.int(2, 6), c = r.nz(-8, 8), m = r.int(2, 6), d = r.nz(-8, 8); return { q: `${k}(${expr([[1, X], [c, '']])}) + ${m}(${expr([[1, X], [d, '']])})`, a: expr([[k + m, X], [k * c + m * d, '']]) }; },
      () => { const k = r.int(3, 8), c = r.nz(-8, 8), m = r.int(2, k - 1), d = r.nz(-8, 8); return { q: `${k}(${expr([[1, X], [c, '']])}) ${MINUS} ${m}(${expr([[1, X], [d, '']])})`, a: expr([[k - m, X], [k * c - m * d, '']]) }; }
    ])();
    const a = r.nz(-9, 9), b = r.nz(-9, 9), p = r.bool(.25) ? r.int(2, 3) : 1;
    return { q: `(${expr([[p, X], [a, '']])})(${expr([[1, X], [b, '']])})`, a: expr([[p, X2], [p * b + a, X], [a * b, '']]) };
  });
  def('factor', 'Factorising', 'Algebra', [3, 4], ['A number outside the bracket', 'A letter outside the bracket', 'Quadratics'], 'Factorise fully', (L, r) => {
    let p, q; do { p = r.int(1, 7); q = r.nz(-9, 9); } while (gcd(p, q) !== 1);
    if (L === 1) { const k = r.int(2, 9); return { q: expr([[k * p, X], [k * q, '']]), a: `${k}(${expr([[p, X], [q, '']])})` }; }
    if (L === 2) { const k = r.pick([1, 1, 2, 3, 4, 5, 6]); return { q: expr([[k * p, X2], [k * q, X]]), a: `${k === 1 ? '' : k}${X}(${expr([[p, X], [q, '']])})` }; }
    let a = r.nz(-9, 9), b = r.nz(-9, 9); if (a > b) [a, b] = [b, a];
    return { q: expr([[1, X2], [a + b, X], [a * b, '']]), a: a === b ? sup(`(${expr([[1, X], [a, '']])})`, 2) : `(${expr([[1, X], [a, '']])})(${expr([[1, X], [b, '']])})` };
  });
  def('solve', 'Solving equations', 'Algebra', [2, 3, 4], ['One step', 'Two steps', 'Unknowns on both sides and brackets'], 'Solve', (L, r) => {
    const ans = x => `${X} = ${n(x)}`;
    if (L === 1) { const x = r.int(2, 15), a = r.int(2, 12); return r.pick([() => ({ q: `${X} + ${a} = ${x + a}`, a: ans(x) }), () => ({ q: `${X} ${MINUS} ${a} = ${x}`, a: ans(x + a) }), () => ({ q: `${a}${X} = ${a * x}`, a: ans(x) }), () => ({ q: `${F(X, a)} = ${x}`, a: ans(a * x) })])(); }
    if (L === 2) { const x = r.nz(-6, 12), a = r.int(2, 9), b = r.int(1, 15); return r.pick([() => ({ q: `${a}${X} + ${b} = ${n(a * x + b)}`, a: ans(x) }), () => ({ q: `${a}${X} ${MINUS} ${b} = ${n(a * x - b)}`, a: ans(x) }), () => ({ q: `${F(X, a)} + ${b} = ${n(Math.abs(x) + b)}`, a: ans(a * Math.abs(x)) }), () => ({ q: `${n(a * x + b)} = ${a}${X} + ${b}`, a: ans(x) })])(); }
    const x = r.nz(-6, 9), c = r.int(1, 5), a = c + r.int(1, 5), b = r.nz(-12, 12), d = (a - c) * x + b;
    return r.pick([() => ({ q: `${expr([[a, X], [b, '']])} = ${expr([[c, X], [d, '']])}`, a: ans(x) }), () => { const k = r.int(2, 6), m = r.nz(-8, 8); return { q: `${k}(${expr([[1, X], [m, '']])}) = ${n(k * (x + m))}`, a: ans(x) }; }, () => { const k = r.int(2, 5), m = r.nz(-6, 6); return { q: `${k}(${expr([[1, X], [m, '']])}) = ${expr([[k - 1, X], [k * m + x, '']])}`, a: ans(x) }; }])();
  });
  def('indices', 'Laws of indices', 'Algebra', [3, 4], ['Multiplying powers', 'Dividing powers and powers of powers', 'With numbers, zero and negative powers'], ['Simplify', 'Simplify', ''], (L, r) => {
    const A = v(r.pick(['a', 'x', 'y', 'm', 'p'])), m = r.int(2, 9), k = r.int(2, 9);
    if (L === 1) return { q: `${sup(A, m)} ${TIMES} ${sup(A, k)}`, a: sup(A, m + k) };
    if (L === 2) return r.bool() ? { q: `${sup(A, m + k)} ${DIV} ${sup(A, k)}`, a: m === 1 ? A : sup(A, m) } : { q: sup(`(${sup(A, m)})`, r.int(2, 4) === 2 ? 2 : 3).replace(/(\d)<\/sup>$/, '$1</sup>'), a: null, _pp: [A, m] };
    return r.pick([
      () => { const c = r.int(2, 6), d = r.int(2, 6); return { q: `${c}${sup(A, m)} ${TIMES} ${d}${sup(A, k)}`, a: `${n(c * d)}${sup(A, m + k)}`, ins: 'Simplify' }; },
      () => { const c = r.int(2, 6), d = r.int(2, 6); return { q: `${n(c * d)}${sup(A, m + k)} ${DIV} ${d}${sup(A, k)}`, a: `${c}${sup(A, m)}`, ins: 'Simplify' }; },
      () => { const c = r.int(2, 5), p = r.int(2, 3); return { q: sup(`(${c}${sup(A, m)})`, p), a: `${n(c ** p)}${sup(A, m * p)}`, ins: 'Simplify' }; },
      () => { const b = r.int(2, 9); return { q: sup(b, 0), a: '1', ins: 'Work out' }; },
      () => { const b = r.pick([2, 3, 4, 5, 10]), p = r.int(1, 3); return { q: sup(b, -p), a: F(1, n(b ** p)), ins: 'Work out' }; }
    ])();
  });

  /* ===== Shape and measures ===== */
  def('area', 'Perimeter and area', 'Shape and measures', [2, 3], ['Rectangles', 'Triangles and parallelograms', 'Trapeziums and working backwards'], '', (L, r) => {
    const u = r.pick(['cm', 'cm', 'm', 'mm']), u2 = `${u}<sup>2</sup>`;
    if (L === 1) { const l = r.int(4, 15), w = r.int(2, l - 1); return r.bool() ? { q: `A rectangle is ${l} ${u} long and ${w} ${u} wide. Find its area.`, a: `${n(l * w)} ${u2}` } : { q: `A rectangle is ${l} ${u} long and ${w} ${u} wide. Find its perimeter.`, a: `${n(2 * (l + w))} ${u}` }; }
    if (L === 2) { const b = r.int(3, 14), h = r.int(2, 12); if (r.bool(.6)) { const bb = (b * h) % 2 ? b + 1 : b; return { q: `A triangle has base ${bb} ${u} and perpendicular height ${h} ${u}. Find its area.`, a: `${n(bb * h / 2)} ${u2}` }; } return { q: `A parallelogram has base ${b} ${u} and perpendicular height ${h} ${u}. Find its area.`, a: `${n(b * h)} ${u2}` }; }
    return r.pick([
      () => { const a = r.int(3, 9), b = a + r.int(1, 8), h = ((a + b) % 2 ? 2 : 1) * r.int(2, 6); return { q: `A trapezium has parallel sides ${a} ${u} and ${b} ${u}, and height ${h} ${u}. Find its area.`, a: `${n((a + b) * h / 2)} ${u2}` }; },
      () => { const l = r.int(5, 15), w = r.int(3, 12); return { q: `A rectangle has area ${n(l * w)} ${u2} and length ${l} ${u}. Find its width.`, a: `${w} ${u}` }; },
      () => { const b = 2 * r.int(2, 8), h = r.int(3, 12); return { q: `A triangle has area ${n(b * h / 2)} ${u2} and base ${b} ${u}. Find its perpendicular height.`, a: `${h} ${u}` }; },
      () => { const l = r.int(6, 18), w = r.int(3, l - 1); return { q: `A rectangle has perimeter ${n(2 * (l + w))} ${u} and length ${l} ${u}. Find its area.`, a: `${n(l * w)} ${u2}` }; }
    ])();
  });
  def('angles', 'Missing angles', 'Shape and measures', [2, 3], ['On a line and around a point', 'In triangles and quadrilaterals', 'Polygons'], '', (L, r) => {
    if (L === 1) return r.pick([
      () => { const a = r.int(18, 162); return { q: `Two angles on a straight line. One is ${a}${DEG}. Find the other.`, a: `${180 - a}${DEG}` }; },
      () => { const a = r.int(60, 160), b = r.int(50, 140); return { q: `Three angles meet at a point. Two of them are ${a}${DEG} and ${b}${DEG}. Find the third.`, a: `${360 - a - b}${DEG}` }; },
      () => { const a = r.int(12, 78); return { q: `Two angles make a right angle. One is ${a}${DEG}. Find the other.`, a: `${90 - a}${DEG}` }; }
    ])();
    if (L === 2) return r.pick([
      () => { const a = r.int(25, 95), b = r.int(25, 150 - a); return { q: `Two angles in a triangle are ${a}${DEG} and ${b}${DEG}. Find the third angle.`, a: `${180 - a - b}${DEG}` }; },
      () => { const a = r.int(60, 120), b = r.int(60, 110), c = r.int(50, 100); return { q: `Three angles in a quadrilateral are ${a}${DEG}, ${b}${DEG} and ${c}${DEG}. Find the fourth angle.`, a: `${360 - a - b - c}${DEG}` }; },
      () => { const a = 2 * r.int(10, 80); return { q: `An isosceles triangle has one angle of ${a}${DEG} between its two equal sides. Find each of the other angles.`, a: `${(180 - a) / 2}${DEG}` }; }
    ])();
    const k = r.pick([5, 6, 8, 9, 10, 12, 15, 18, 20]);
    return r.pick([
      () => ({ q: `Find the sum of the interior angles of a polygon with ${k} sides.`, a: `${n((k - 2) * 180)}${DEG}` }),
      () => ({ q: `Find the size of each exterior angle of a regular polygon with ${k} sides.`, a: `${360 / k}${DEG}` }),
      () => ({ q: `Find the size of each interior angle of a regular polygon with ${k} sides.`, a: `${180 - 360 / k}${DEG}` }),
      () => ({ q: `Each exterior angle of a regular polygon is ${360 / k}${DEG}. How many sides does it have?`, a: n(k) })
    ])();
  });
  def('units', 'Converting units', 'Shape and measures', [2, 3], ['Whole numbers', 'Decimals', 'Area, volume and time'], '', (L, r) => {
    /* [bigger unit, smaller unit, how many smaller in one bigger (as a power of ten)] */
    const U = [['m', 'cm', 2], ['km', 'm', 3], ['cm', 'mm', 1], ['kg', 'g', 3], ['litres', 'ml', 3]];
    const conv = (m, e, from, to, p) => ({ q: `Convert ${dec(m, e)} ${from} to ${to}`, a: `${dec(m, e + p)} ${to}` });
    if (L === 1) { const [big, small, p] = r.pick(U), k = r.int(2, 12); return r.bool() ? conv(k, 0, big, small, p) : conv(k, p, small, big, -p); }
    if (L === 2) { const [big, small, p] = r.pick(U), m = r.pick([r.int(11, 99), r.int(101, 999)]); if (m % 10 === 0) return conv(m + 1, -1, big, small, p); return r.bool() ? conv(m, -r.int(1, 2), big, small, p) : conv(m, r.int(0, 1), small, big, -p); }
    return r.pick([
      () => { const k = r.int(2, 9); return { q: `Convert ${k} m<sup>2</sup> to cm<sup>2</sup>`, a: `${dec(k, 4)} cm<sup>2</sup>` }; },
      () => { const k = r.int(2, 9); return { q: `Convert ${dec(k, 4)} cm<sup>2</sup> to m<sup>2</sup>`, a: `${k} m<sup>2</sup>` }; },
      () => { const k = r.int(2, 12); return { q: `Convert ${k} cm<sup>2</sup> to mm<sup>2</sup>`, a: `${dec(k, 2)} mm<sup>2</sup>` }; },
      () => { const k = r.int(2, 9); return { q: `Convert ${k} m<sup>3</sup> to cm<sup>3</sup>`, a: `${dec(k, 6)} cm<sup>3</sup>` }; },
      () => { const h = r.int(1, 5), q = r.pick([[25, 15], [5, 30], [75, 45]]); return { q: `Convert ${h}.${q[0]} hours to minutes`, a: `${n(h * 60 + q[1])} minutes` }; },
      () => { const h = r.int(1, 5), q = r.pick([[25, 15], [5, 30], [75, 45]]); return { q: `Convert ${n(h * 60 + q[1])} minutes to hours`, a: `${h}.${q[0]} hours` }; }
    ])();
  });
  def('circle', 'Circles', 'Shape and measures', [3, 4], ['Circumference from the diameter', 'Area from the radius', 'Mixed, including semicircles'], 'Give your answer to 1 decimal place', (L, r) => {
    const u = r.pick(['cm', 'cm', 'm', 'mm']), k = r.int(3, 20), one = x => (Math.round(x * 10) / 10).toFixed(1);
    if (L === 1) return { q: `A circle has diameter ${k} ${u}. Find its circumference.`, a: `${one(Math.PI * k)} ${u}` };
    if (L === 2) return { q: `A circle has radius ${k} ${u}. Find its area.`, a: `${one(Math.PI * k * k)} ${u}<sup>2</sup>` };
    return r.pick([
      () => ({ q: `A circle has radius ${k} ${u}. Find its circumference.`, a: `${one(2 * Math.PI * k)} ${u}` }),
      () => ({ q: `A circle has diameter ${2 * k} ${u}. Find its area.`, a: `${one(Math.PI * k * k)} ${u}<sup>2</sup>` }),
      () => ({ q: `A semicircle has radius ${k} ${u}. Find its area.`, a: `${one(Math.PI * k * k / 2)} ${u}<sup>2</sup>` }),
      () => ({ q: `A semicircle has diameter ${2 * k} ${u}. Find its perimeter.`, a: `${one(Math.PI * k + 2 * k)} ${u}` })
    ])();
  });
  def('pyth', 'Pythagoras\u2019 theorem', 'Shape and measures', [3, 4], ['Finding the hypotenuse (whole numbers)', 'Finding the hypotenuse', 'Finding a shorter side'], ['', 'Give your answer to 1 decimal place', 'Give your answer to 1 decimal place'], (L, r) => {
    const u = r.pick(['cm', 'cm', 'm', 'mm']), one = x => (Math.round(x * 10) / 10).toFixed(1);
    if (L === 1) { const [a, b, c] = r.pick([[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17], [9, 12, 15], [7, 24, 25], [12, 16, 20], [20, 21, 29], [15, 20, 25], [10, 24, 26], [9, 40, 41], [12, 35, 37]]); return { q: `A right-angled triangle has shorter sides ${a} ${u} and ${b} ${u}. Find the hypotenuse.`, a: `${c} ${u}` }; }
    if (L === 2) { let a, b; do { a = r.int(2, 14); b = r.int(2, 14); } while (Number.isInteger(Math.hypot(a, b)) || a === b); return { q: `A right-angled triangle has shorter sides ${a} ${u} and ${b} ${u}. Find the hypotenuse.`, a: `${one(Math.hypot(a, b))} ${u}` }; }
    let a, c; do { c = r.int(6, 20); a = r.int(2, c - 2); } while (Number.isInteger(Math.sqrt(c * c - a * a)));
    return { q: `A right-angled triangle has hypotenuse ${c} ${u}. One of the shorter sides is ${a} ${u}. Find the other.`, a: `${one(Math.sqrt(c * c - a * a))} ${u}` };
  });

  /* ===== Statistics and probability ===== */
  def('avg', 'Averages and range', 'Statistics', [2, 3], ['Mode, median and range', 'The mean', 'Harder averages'], '', (L, r) => {
    if (L === 1) {
      const k = r.pick([5, 7]), base = r.int(1, 12), data = Array.from({ length: k }, () => base + r.int(0, 12)), sorted = data.slice().sort((x, y) => x - y);
      const kind = r.pick(['median', 'range', 'mode']);
      if (kind === 'mode') { const m = r.pick(data); data[0] = m; data[1] = m; data[2] = data[2] === m ? m + 1 : data[2]; const cnt = {}; data.forEach(x => cnt[x] = (cnt[x] || 0) + 1); const best = Math.max(...Object.values(cnt)); const modes = Object.keys(cnt).filter(x => cnt[x] === best); if (modes.length > 1) return topics.find(t => t.id === 'avg').gen(L, r); return { q: `Find the mode of: ${list(r.shuffle(data))}`, a: n(+modes[0]) }; }
      return kind === 'median' ? { q: `Find the median of: ${list(data)}`, a: n(sorted[(k - 1) / 2]) } : { q: `Find the range of: ${list(data)}`, a: n(sorted[k - 1] - sorted[0]) };
    }
    if (L === 2) { const k = r.pick([4, 5, 6]), mean = r.int(4, 15), data = Array.from({ length: k - 1 }, () => Math.max(1, mean + r.int(-4, 4))); const last = mean * k - data.reduce((s, x) => s + x, 0); if (last < 1) return topics.find(t => t.id === 'avg').gen(L, r); data.push(last); return { q: `Find the mean of: ${list(r.shuffle(data))}`, a: n(mean) }; }
    if (r.bool()) { const k = r.pick([6, 8]), data = Array.from({ length: k }, () => r.int(2, 20)), s = data.slice().sort((x, y) => x - y); return { q: `Find the median of: ${list(data)}`, a: dec((s[k / 2 - 1] + s[k / 2]) * 5, -1) }; }
    const k = r.pick([4, 5]), mean = r.int(5, 12), data = Array.from({ length: k - 1 }, () => Math.max(1, mean + r.int(-3, 3))), last = mean * k - data.reduce((s, x) => s + x, 0);
    if (last < 1) return topics.find(t => t.id === 'avg').gen(L, r);
    return { q: `The mean of ${k} numbers is ${mean}. ${k === 4 ? 'Three' : 'Four'} of the numbers are ${list(data)}. Find the other number.`, a: n(last) };
  });
  def('prob', 'Probability', 'Statistics', [3, 4], ['From a bag of counters', 'Not happening, and either/or', 'Expected outcomes'], '', (L, r) => {
    const cols = r.sample(['red', 'blue', 'green', 'yellow'], 3), c = [r.int(1, 6), r.int(1, 6), r.int(1, 6)], tot = c[0] + c[1] + c[2];
    const bag = `A bag has ${c[0]} ${cols[0]}, ${c[1]} ${cols[1]} and ${c[2]} ${cols[2]} counters. One is picked at random.`;
    if (L === 1) return { q: `${bag} Find the probability it is ${cols[0]}.`, a: fracAns(c[0], tot) === '1' ? '1' : fracAns(c[0], tot) };
    if (L === 2) return r.pick([
      () => { const p = r.int(5, 95); return { q: `The probability it rains tomorrow is ${dec(p, -2)}. Find the probability it does not rain.`, a: dec(100 - p, -2) }; },
      () => ({ q: `${bag} Find the probability it is not ${cols[0]}.`, a: fracAns(tot - c[0], tot) }),
      () => ({ q: `${bag} Find the probability it is ${cols[0]} or ${cols[1]}.`, a: fracAns(c[0] + c[1], tot) })
    ])();
    return r.pick([
      () => { const p = r.pick([1, 2, 3, 4, 6, 7, 8, 9]), k = r.pick([50, 80, 120, 150, 200, 250, 300]); return { q: `The probability of winning a game is ${dec(p, -1)}. The game is played ${k} times. How many wins would you expect?`, a: n(p * k / 10) }; },
      () => { const k = tot * r.int(5, 20); return { q: `${bag} This is done ${n(k)} times, putting the counter back each time. How many ${cols[1]} counters would you expect?`, a: n(c[1] * k / tot) }; },
      () => { const k = r.pick([60, 120, 180, 240, 300]); return { q: `A fair dice is rolled ${k} times. How many sixes would you expect?`, a: n(k / 6) }; }
    ])();
  });

  /* fix-up for the one generator that needs its answer built after the fact (power of a power) */
  const idx = topics.find(t => t.id === 'indices'), rawIdx = idx.gen;
  idx.gen = (L, r) => {
    if (L !== 2) return rawIdx(L, r);
    const A = v(r.pick(['a', 'x', 'y', 'm', 'p'])), m = r.int(2, 9), k = r.int(2, 9), p = r.int(2, 4);
    return r.bool() ? { q: `${sup(A, m + k)} ${DIV} ${sup(A, k)}`, a: sup(A, m) } : { q: sup(`(${sup(A, m)})`, p), a: sup(A, m * p) };
  };
  /* and for substitution level 1, which is clearer written out plainly */
  const sb = topics.find(t => t.id === 'subst'), rawSb = sb.gen;
  sb.gen = (L, r) => {
    if (L !== 1) return rawSb(L, r);
    const A = v('a'), a = r.int(2, 9), k = r.int(2, 9), c = r.int(1, 12), c2 = Math.min(c, k * a - 1);
    const [e, val] = r.pick([[expr([[k, A], [c, '']]), k * a + c], [expr([[k, A], [-c2, '']]), k * a - c2], [`${n(k * a + c)} ${MINUS} ${n(k)}${A}`, c], [`${F(n(a * k), A)}`, k], [`${A} + ${n(c)}`, a + c]]);
    return { q: `${e}${NB}${NB} when ${A} = ${a}`, a: n(val) };
  };

  /* The school year in which each level is usually first taught (National Curriculum for England).
     Used to offer "taught so far" lists by year group. */
  const YEAR = { add: [3, 4, 5], sub: [3, 4, 5], tables: [3, 4, 4], mult: [4, 4, 5], div: [4, 5, 6], pow10: [4, 5, 7], round: [4, 5, 7], neg: [5, 7, 7], bidmas: [6, 6, 7], fmp: [5, 6, 7], powers: [5, 5, 7],
    fsimp: [5, 6, 5], fof: [3, 4, 6], fadd: [4, 5, 6], fmul: [6, 7, 7], fdp: [5, 6, 7], pct: [5, 6, 7], pctchange: [7, 8, 9], ratio: [6, 6, 8], stdform: [8, 8, 9], seq: [5, 7, 8], collect: [7, 7, 8], subst: [6, 7, 8],
    expand: [7, 8, 9], factor: [8, 8, 9], solve: [6, 7, 8], indices: [8, 8, 9], area: [5, 6, 7], angles: [5, 6, 7], units: [4, 5, 7], circle: [8, 8, 9], pyth: [8, 9, 9], avg: [7, 6, 7], prob: [7, 7, 8] };
  topics.forEach(t => { t.yr = YEAR[t.id] || [7, 7, 7]; });
  const plain = html => String(html).replace(/<[^>]+>/g, '');
  /* a "skill" is one level of one topic, written like  neg.2 */
  const skills = []; topics.forEach(t => t.levels.forEach((d, i) => skills.push({ id: t.id + '.' + (i + 1), t: t.id, L: i + 1, topic: t.name, desc: plain(d), strand: t.strand, yr: t.yr[i] })));
  const skill = id => skills.find(k => k.id === id);

  /* ---------- using the topics ---------- */
  const byId = id => topics.find(t => t.id === id);
  function one(id, level, r) {
    const t = byId(id); if (!t) throw new Error('No topic called ' + id);
    const L = Math.min(3, Math.max(1, level | 0)), out = t.gen(L, r);
    return { q: out.q, a: out.a, ins: out.ins != null ? out.ins : t.ins[L - 1], topic: id, level: L };
  }
  function set(id, level, count, r) {
    const seen = new Set(), out = [];
    for (let tries = 0; out.length < count && tries < count * 40; tries++) { const q = one(id, level, r); if (seen.has(q.q) && tries < count * 30) continue; seen.add(q.q); out.push(q); }
    return out;
  }
  const strands = [...new Set(topics.map(t => t.strand))];
  const LEVEL_NAMES = ['Bronze', 'Silver', 'Gold'];
  const strip = html => String(html).replace(/<sup>(.*?)<\/sup>/g, '^$1').replace(/<span class="frac"><span>(.*?)<\/span><span>(.*?)<\/span><\/span>/g, ' $1/$2').replace(/<[^>]+>/g, '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

  root.QB = { topics, strands, byId, one, set, rng, seedFromText, strip, LEVEL_NAMES, skills, skill, fmt: { dec, fixed, n, F, mixed, sup, expr, fracAns, gcd, lcm, MINUS, TIMES, DIV } };
})(typeof window !== 'undefined' ? window : globalThis);
