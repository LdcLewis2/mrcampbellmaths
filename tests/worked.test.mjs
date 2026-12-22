/* Checks the worked solutions: the final line of every solution is right (worked out again by a
   second method), every planted mistake really does give a different answer, and the line marked
   as wrong exists.   node --test tests/worked.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import '../shared/questions.js';
import '../shared/worked.js';
const { QB, WK } = globalThis, S = QB.strip;
const num = s => Number(String(s).replace(/,/g, '').replace(/\u2212/g, '-').replace(/[£%]/g, ''));
const fracVal = s => { s = s.trim().replace(/\u2212/g, '-'); let m; if ((m = s.match(/^(-?)(\d+) (\d+)\/(\d+)$/))) return (m[1] ? -1 : 1) * (+m[2] + m[3] / m[4]); if ((m = s.match(/^(-?)(\d+)\/(\d+)$/))) return (m[1] ? -1 : 1) * m[2] / m[3]; return Number(s); };
const last = q => S(q.steps[q.steps.length - 1].l);

test('every topic makes complete solutions with at least one mistake', () => {
  for (const t of WK.topics) { const r = QB.rng(11);
    for (let i = 0; i < 300; i++) { const q = WK.make(t.id, r), where = `${t.id}: ${S(q.q)}`;
      assert.ok(q.steps.length >= 3 && q.mistakes.length >= 1, where);
      assert.ok(!/NaN|undefined|null|Infinity/.test(JSON.stringify(q)), where);
      assert.ok(q.steps.slice(1).filter(s => s.why).length >= 1, 'no explanation in ' + where);
      for (const m of q.mistakes) { assert.ok(m.bad >= 1 && m.bad < m.steps.length, `${where}: bad line out of range (${m.name})`); assert.equal(S(m.steps[0].l), S(q.steps[0].l), where);
        assert.notEqual(S(m.steps[m.steps.length - 1].l), last(q), `${where}: the mistake "${m.name}" still gets the right answer`);
        assert.notEqual(S(m.steps[m.bad].l), S((q.steps[m.bad] || {}).l || ''), `${where}: the line marked wrong is identical to the correct one (${m.name})`);
        assert.ok(m.name && m.fix, where); }
    } }
});
test('final answers agree with an independent calculation', () => {
  const r = QB.rng(2024); let n = 0;
  for (let i = 0; i < 300; i++) {
    let q = WK.make('fof', r), m = S(q.q).match(/^(\d+)\/(\d+) of (\d+)$/); assert.ok(m, S(q.q)); assert.equal(num(last(q).split('=')[1]), m[1] / m[2] * m[3]); n++;
    q = WK.make('pct', r); m = S(q.q).match(/^(\d+)% of (\d+)$/); assert.equal(num(last(q).split('=').pop()), m[1] * m[2] / 100); n++;
    q = WK.make('bidmas', r); const e = S(q.q).replace(/\u2212/g, '-').replace(/\u00d7/g, '*'); assert.equal(num(last(q)), Function('return ' + e)()); n++;
    q = WK.make('mean', r); const d = S(q.q).split(',').map(Number); assert.equal(num(last(q).split('=').pop()), d.reduce((a, b) => a + b, 0) / d.length); n++;
    q = WK.make('tri', r); m = S(q.q).match(/base (\d+) cm and perpendicular height (\d+) cm/); assert.equal(parseFloat(last(q).split('=').pop()), m[1] * m[2] / 2); n++;
    q = WK.make('neg', r); m = S(q.q).replace(/\u2212/g, '-').replace(/\s/g, ''); assert.equal(num(last(q)), Function('return ' + m.replace(/--/g, '+').replace(/-\(-(\d+)\)/, '+$1'))()); n++;
    q = WK.make('subst', r); m = S(q.q).match(/^(\d+)a\^2 when a = (\d+)$/); assert.ok(m, S(q.q)); assert.equal(num(last(q)), m[1] * m[2] * m[2]); n++;
    q = WK.make('eq2', r); m = S(q.q).replace(/\u2212/g, '-').match(/^(\d+)x ([+-]) (\d+) = (\d+)$/); assert.ok(m, S(q.q)); { const x = num(last(q).replace('x = ', '')); assert.equal(m[1] * x + (m[2] === '+' ? 1 : -1) * m[3], +m[4]); } n++;
    q = WK.make('eqb', r); m = S(q.q).match(/^(\d+)\(x \+ (\d+)\) = (\d+)$/); assert.ok(m, S(q.q)); { const x = num(last(q).replace('x = ', '')); assert.equal(m[1] * (x + +m[2]), +m[3]); } n++;
    q = WK.make('fadd', r); m = S(q.q).match(/^(\d+)\/(\d+) \+ (\d+)\/(\d+)$/); assert.ok(m, S(q.q)); assert.ok(Math.abs(fracVal(last(q)) - (m[1] / m[2] + m[3] / m[4])) < 1e-9, S(q.q) + ' = ' + last(q)); n++;
    q = WK.make('ratio', r); m = S(q.q).match(/Share £(\d+) in the ratio (\d+)\s:\s(\d+)/); assert.ok(m, S(q.q)); { const sh = last(q).match(/£(\d+) and .*£(\d+)/); assert.ok(sh, last(q)); assert.equal(+sh[1] + +sh[2], +m[1]); assert.equal(sh[1] * m[3], sh[2] * m[2]); } n++;
    q = WK.make('round', r); assert.equal(last(q), (Math.round(Number(S(q.q)) * 10) / 10).toFixed(1)); n++;
    q = WK.make('expand', r); m = S(q.q).replace(/\u2212/g, '-').match(/^(\d+)\((\d*)x ([+-]) (\d+)\)$/); assert.ok(m, S(q.q)); { const k = +m[1], p = +(m[2] || 1), c = (m[3] === '+' ? 1 : -1) * m[4]; const want = (k * p === 1 ? '' : k * p) + 'x ' + (k * c < 0 ? '- ' : '+ ') + Math.abs(k * c); assert.equal(last(q).replace(/\u2212/g, '-'), want); } n++;
  }
  assert.ok(n >= 3900);
});
test('a twin has the same form but different numbers', () => {
  const r = QB.rng(5); for (const t of WK.topics) for (let i = 0; i < 50; i++) { const a = WK.make(t.id, r), b = WK.twin(t.id, a, r); assert.equal(a.form, b.form, t.id); assert.notEqual(S(a.q), S(b.q), t.id); assert.equal(a.steps.length >= 3, true); }
});
