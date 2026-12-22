/* Checks the question bank: every topic and level makes sensible questions, the same code always gives
   the same questions, and (where a question can be worked out by a second, independent route) the answers agree.
   Run with:  node --test tests/questions.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import '../shared/questions.js';
const QB = globalThis.QB;

test('every topic and level produces well-formed questions', () => {
  for (const t of QB.topics) for (let L = 1; L <= 3; L++) {
    const r = QB.rng(1234 + L);
    for (let i = 0; i < 400; i++) {
      const q = QB.one(t.id, L, r), where = `${t.id} level ${L}: ${QB.strip(q.q)} -> ${QB.strip(String(q.a))}`;
      assert.equal(typeof q.q, 'string', where); assert.equal(typeof q.a, 'string', where);
      assert.ok(q.q.length > 0 && q.a.length > 0, where);
      assert.ok(!/NaN|undefined|null|Infinity|\[object/.test(q.q + q.a), where);
      assert.ok(!/\.\d*[1-9]0{5,}[1-9]|\.\d*9{6,}/.test(QB.strip(q.q + ' ' + q.a)), 'rounding error in ' + where);
    }
  }
});

test('the same seed gives the same questions', () => {
  for (const t of QB.topics) { const a = QB.set(t.id, 2, 10, QB.rng(77)).map(q => q.q + q.a).join('|'), b = QB.set(t.id, 2, 10, QB.rng(77)).map(q => q.q + q.a).join('|'); assert.equal(a, b, t.id); }
});

test('a set of ten has plenty of different questions', () => {
  for (const t of QB.topics) for (let L = 1; L <= 3; L++) { const s = QB.set(t.id, L, 10, QB.rng(5 + L)); assert.equal(s.length, 10, `${t.id} ${L}`); assert.ok(new Set(s.map(q => q.q)).size >= 8, `${t.id} level ${L} repeats itself`); }
});

/* ---- a second opinion on the arithmetic: read the question text back and work it out again ---- */
const num = s => Number(String(s).replace(/,/g, '').replace(/\u2212/g, '-').replace(/[()£%]/g, ''));
function evalPlain(text) {           // "3 + 4 × 2", "(3 + 4)^2 − 5 × 2" ...
  let s = text.replace(/,/g, '').replace(/\u2212/g, '-').replace(/\u00d7/g, '*').replace(/\u00f7/g, '/').replace(/\^(\d+)/g, '**$1').replace(/\s+/g, '');
  s = s.replace(/(\d|\))\(/g, '$1*(');
  if (!/^[-+*/().\d]+$/.test(s)) return null;
  s = s.replace(/(^|[-+*/(])-(\d+(?:\.\d+)?)\*\*/g, '$1(-$2)**');   // not needed for our questions but safe
  try { return Function('"use strict";return (' + s + ')')(); } catch { return null; }
}
test('arithmetic answers agree with an independent calculation', () => {
  let checked = 0;
  for (const id of ['add', 'sub', 'mult', 'div', 'neg', 'bidmas', 'pow10']) for (let L = 1; L <= 3; L++) {
    const r = QB.rng(99 + L);
    for (let i = 0; i < 300; i++) {
      const q = QB.one(id, L, r), txt = QB.strip(q.q), got = evalPlain(txt);
      if (got === null) continue;
      checked++; assert.ok(Math.abs(got - num(QB.strip(q.a))) < 1e-9, `${id} L${L}: ${txt} should be ${got}, sheet says ${QB.strip(q.a)}`);
    }
  }
  assert.ok(checked > 3000, 'checked ' + checked);
});

/* algebra: put a number in for the letter on both sides and compare */
function evalAlg(text, vals) {
  let s = text.replace(/,/g, '').replace(/\u2212/g, '-').replace(/\u00d7/g, '*').replace(/\u00f7/g, '/').replace(/\s+/g, '');
  s = s.replace(/([a-z])\^(\d+)/g, '($1**$2)').replace(/(\([^()]*\))\^(\d+)/g, '($1**$2)');
  s = s.replace(/(\d)([a-z(])/g, '$1*$2').replace(/([a-z)])(\d)/g, '$1*$2').replace(/([a-z])([a-z(])/g, '$1*$2').replace(/\)([a-z(])/g, ')*$1').replace(/([a-z])\*\*/g, '$1**');
  s = s.replace(/([a-z])([a-z])/g, '$1*$2');
  for (const [k, val] of Object.entries(vals)) s = s.replace(new RegExp(k, 'g'), '(' + val + ')');
  if (!/^[-+*/().\d]+$/.test(s)) return null;
  try { return Function('"use strict";return (' + s + ')')(); } catch { return null; }
}
test('algebra answers are equivalent to their questions', () => {
  let checked = 0;
  for (const id of ['collect', 'expand', 'factor']) for (let L = 1; L <= 3; L++) {
    const r = QB.rng(321 + L);
    for (let i = 0; i < 300; i++) {
      const q = QB.one(id, L, r), a = QB.strip(q.q), b = QB.strip(q.a);
      for (const vals of [{ a: 2, b: 3, x: 5, y: 7, m: 2, n: 3, p: 5, q: 7, t: 2, k: 3 }, { a: -3, b: 2, x: -4, y: 5, m: -3, n: 2, p: -4, q: 5, t: -3, k: 2 }]) {
        const va = evalAlg(a, vals), vb = evalAlg(b, vals);
        assert.ok(va !== null && vb !== null, `could not read ${id} L${L}: ${a} | ${b}`);
        checked++; assert.ok(Math.abs(va - vb) < 1e-9, `${id} L${L}: ${a} is not the same as ${b}`);
      }
    }
  }
  assert.ok(checked > 5000);
});
test('equation answers satisfy their equations', () => {
  for (let L = 1; L <= 3; L++) { const r = QB.rng(55 + L);
    for (let i = 0; i < 400; i++) {
      const q = QB.one('solve', L, r), eq = QB.strip(q.q), x = num(QB.strip(q.a).replace('x = ', ''));
      const [lhs, rhs] = eq.split('=').map(s => s.trim().replace(/^x\/(\d+)/, '(x)/$1').replace(/ x\/(\d+)/, ' (x)/$1'));
      const l = evalAlg(lhs, { x }), rr = evalAlg(rhs, { x });
      assert.ok(l !== null && rr !== null, 'could not read ' + eq);
      assert.ok(Math.abs(l - rr) < 1e-9, `solve L${L}: ${eq} with x = ${x}`);
    } }
});
test('fraction answers agree with an independent calculation', () => {
  const val = s => { s = s.trim().replace(/\u2212/g, '-'); let m; if ((m = s.match(/^(-?)(\d+) (\d+)\/(\d+)$/))) return (m[1] ? -1 : 1) * (+m[2] + m[3] / m[4]); if ((m = s.match(/^(-?)(\d+)\/(\d+)$/))) return (m[1] ? -1 : 1) * m[2] / m[3]; return Number(s); };
  for (const id of ['fadd', 'fmul']) for (let L = 1; L <= 3; L++) { const r = QB.rng(808 + L);
    for (let i = 0; i < 300; i++) {
      const q = QB.one(id, L, r), txt = QB.strip(q.q), m = txt.match(/^(.*?) ([+\u2212\u00d7\u00f7]) (.*)$/); assert.ok(m, txt);
      const a = val(m[1]), b = val(m[3]), want = m[2] === '+' ? a + b : m[2] === '\u2212' ? a - b : m[2] === '\u00d7' ? a * b : a / b;
      assert.ok(Math.abs(want - val(QB.strip(q.a))) < 1e-9, `${id} L${L}: ${txt} = ${QB.strip(q.a)} (should be ${want})`);
      assert.ok(want > 0, 'negative fraction answer: ' + txt);
    } }
});

test('diagram questions: the answer fits the numbers on the diagram', () => {
  const nums = t => (t.match(/\d+(\.\d+)?/g) || []).map(Number);
  for (let L = 1; L <= 3; L++) { const r = QB.rng(600 + L);
    for (let i = 0; i < 400; i++) {
      const q = QB.one('angdiag', L, r), g = nums(QB.strip(q.q)), x = nums(QB.strip(q.a))[0], sum = g.reduce((a, b) => a + b, 0);
      const ok = [90, 180, 360].includes(sum + x) || g.includes(x) || g.some(v => 2 * x + v === 180 || x + 2 * v === 180);
      assert.ok(ok && x > 0 && x < 360, `angle diagram L${L}: given ${g.join(', ')} answer ${x}`);
      assert.ok(/<svg/.test(q.q) && !/NaN/.test(q.q), 'angle diagram has a picture');
    }
    for (let i = 0; i < 400; i++) {
      const q = QB.one('areadiag', L, r), txt = QB.strip(q.q), g = nums(txt.replace(/^Find the (area|perimeter)\./, '')), ans = nums(QB.strip(q.a).replace(/\^2/, ''))[0], area = /area/.test(txt);
      let want;
      if (g.length === 2) want = area ? (L === 1 ? g[0] * g[1] : g[0] * g[1] / 2) : 2 * (g[0] + g[1]);
      else if (g.length === 4) want = area ? g[0] * g[1] - (g[0] - g[2]) * (g[1] - g[3]) : 2 * (g[0] + g[1]);
      else want = [g[0] * g[1], (g[0] + g[1]) * g[2] / 2];
      assert.ok([].concat(want).includes(ans), `area diagram L${L}: ${txt} should be ${want}, sheet says ${ans}`);
    }
  }
});
