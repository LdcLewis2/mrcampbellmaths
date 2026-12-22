/* Mr Campbell Maths: worked solutions.
   For a set of procedures this file can write out a full solution line by line, a matching
   "your turn" question, and a version of the solution containing one common mistake.
   Used by the worked example pairs and spot the mistake pages. Needs shared/questions.js first.

   WK.topics                      the procedures, in teaching order
   WK.make(id, rand)              a question:  { topic, ins, q, steps: [{ l, why }], mistakes: [...] }
   WK.twin(id, question, rand)    another question of the same form with different numbers

   A mistake is { name, steps: [{ l }], bad, fix }: the lines as a pupil might write them, which
   line first goes wrong (counting from 0) and a sentence on what should have happened.
   No browser code here, so it can be tested with node (tests/worked.test.mjs). */
(function (root) {
  'use strict';
  const QB = root.QB, { F, fracAns, expr, sup, gcd, lcm, MINUS: M, TIMES: T, DIV: D } = QB.fmt;
  const X = '<i>x</i>', A = '<i>a</i>', n = v => (v < 0 ? M + (-v) : String(v)), br = v => (v < 0 ? `(${n(v)})` : String(v));
  const dp = (v, d) => String(+v.toFixed(d));
  const topics = [];
  const def = (id, name, yr, make) => topics.push({ id, name, yr, make });

  def('fof', 'Fraction of an amount', 5, r => {
    let d, k; do { d = r.int(3, 9); k = r.int(2, d - 1); } while (gcd(k, d) !== 1); const e = k * r.int(2, 6), N = d * e;      // N divides by d and by k
    return { form: 0, ins: 'Work out', q: `${F(k, d)} of ${N}`,
      steps: [{ l: `${F(k, d)} of ${N}` }, { l: `${N} ${D} ${d} = ${e}`, why: 'Divide by the denominator to find one part.' }, { l: `${e} ${T} ${k} = ${e * k}`, why: 'Multiply by the numerator for the number of parts wanted.' }],
      mistakes: [{ name: 'Divided by the numerator and multiplied by the denominator', bad: 1, fix: `The denominator, ${d}, tells you how many equal parts to split ${N} into.`, steps: [{ l: `${F(k, d)} of ${N}` }, { l: `${N} ${D} ${k} = ${N / k}` }, { l: `${N / k} ${T} ${d} = ${N / k * d}` }] },
        { name: 'Found one part and stopped', bad: 2, fix: `${e} is ${F(1, d)} of ${N}. There are ${k} parts, so multiply by ${k}.`, steps: [{ l: `${F(k, d)} of ${N}` }, { l: `${N} ${D} ${d} = ${e}` }, { l: `Answer: ${e}` }] }] };
  });
  def('round', 'Rounding to one decimal place', 5, r => {
    let m; do m = r.int(1015, 9985); while (m % 10 === 0 || Math.floor(m / 10) % 10 < 5 || Math.floor(m / 100) % 10 === 9);       // second decimal digit is 5 or more
    const v = m / 1000, s = v.toFixed(3), d2 = s[s.length - 2], up = (Math.floor(m / 100) + 1) / 10, down = Math.floor(m / 100) / 10;
    return { form: 0, ins: 'Round to 1 decimal place', q: s,
      steps: [{ l: s }, { l: `It lies between ${down.toFixed(1)} and ${up.toFixed(1)}`, why: 'Find the two numbers with one decimal place on either side.' }, { l: `The next digit is ${d2}`, why: 'Look at the second decimal place. 5 or more means round up.' }, { l: up.toFixed(1) }],
      mistakes: [{ name: 'Cut off the extra digits without rounding', bad: 2, fix: `The digit after the first decimal place is ${d2}, which is 5 or more, so round up to ${up.toFixed(1)}.`, steps: [{ l: s }, { l: `It lies between ${down.toFixed(1)} and ${up.toFixed(1)}` }, { l: `Keep one decimal place: ${down.toFixed(1)}` }] },
        { name: 'Rounded to the nearest whole number', bad: 1, fix: `One decimal place means the answer has one digit after the point: ${up.toFixed(1)}.`, steps: [{ l: s }, { l: `It lies between ${Math.floor(v)} and ${Math.floor(v) + 1}` }, { l: String(Math.round(v)) }] }] };
  });
  def('fadd', 'Adding fractions', 6, r => {
    let a, b, c, d; do { b = r.pick([2, 3, 4, 5, 6, 8, 10]); d = r.pick([3, 4, 5, 6, 8, 9, 10, 12]); a = r.int(1, b - 1); c = r.int(1, d - 1); } while (b === d || gcd(a, b) !== 1 || gcd(c, d) !== 1 || d % b === 0 && false || a * d + c * b >= 2 * b * d);
    const l = lcm(b, d), p = a * l / b, q = c * l / d, sum = p + q, final = fracAns(sum, l), plain = F(sum, l);
    const steps = [{ l: `${F(a, b)} + ${F(c, d)}` }, { l: `${F(p, l)} + ${F(q, l)}`, why: `Make the denominators the same. ${b} and ${d} both go into ${l}.` }, { l: plain, why: 'Add the numerators. The denominator stays the same.' }];
    if (final !== plain) steps.push({ l: final, why: sum > l ? 'Write it as a mixed number in its simplest form.' : 'Simplify.' });
    return { form: 0, ins: 'Work out', q: `${F(a, b)} + ${F(c, d)}`, steps,
      mistakes: [{ name: 'Added the numerators and added the denominators', bad: 1, fix: `The parts are different sizes, so first write both fractions with the same denominator, ${l}.`, steps: [{ l: `${F(a, b)} + ${F(c, d)}` }, { l: F(`${a} + ${c}`, `${b} + ${d}`) }, { l: F(a + c, b + d) }] },
        { name: 'Changed the denominators but not the numerators', bad: 1, fix: `Whatever you multiply the denominator by, multiply the numerator by too: ${F(a, b)} = ${F(p, l)} and ${F(c, d)} = ${F(q, l)}.`, steps: [{ l: `${F(a, b)} + ${F(c, d)}` }, { l: `${F(a, l)} + ${F(c, l)}` }, { l: F(a + c, l) }] }] };
  });
  def('pct', 'Percentage of an amount', 6, r => {
    const k = r.pick([2, 3, 4, 6, 7, 8, 9]), p = k * 10, t = r.pick([3, 4, 5, 6, 7, 8, 9, 12, 15, 24, 25]), N = t * 10;
    return { form: 0, ins: 'Work out', q: `${p}% of ${N}`,
      steps: [{ l: `${p}% of ${N}` }, { l: `10% of ${N} = ${N} ${D} 10 = ${t}`, why: 'Find 10% first by dividing by 10.' }, { l: `${p}% = ${k} ${T} ${t} = ${k * t}`, why: `${p}% is ${k} lots of 10%.` }],
      mistakes: [{ name: 'Divided by the percentage', bad: 1, fix: `Dividing by ${p} finds one ${p}th, not ${p}%. Find 10% by dividing by 10, then multiply by ${k}.`, steps: [{ l: `${p}% of ${N}` }, { l: `${N} ${D} ${p} ${Number.isInteger(N * 100 / p) ? '=' : '\u2248'} ${dp(N / p, 2)}` }] },
        { name: 'Multiplied 10% by the percentage', bad: 2, fix: `${p}% is ${k} lots of 10%, so multiply ${t} by ${k}, not by ${p}.`, steps: [{ l: `${p}% of ${N}` }, { l: `10% of ${N} = ${N} ${D} 10 = ${t}` }, { l: `${p}% = ${p} ${T} ${t} = ${p * t}` }] }] };
  });
  def('bidmas', 'Order of operations', 6, r => {
    const a = r.int(2, 9), b = r.int(2, 9), c = r.int(2, 9);
    if (r.bool()) return { form: 0, ins: 'Work out', q: `${a} + ${b} ${T} ${c}`,
      steps: [{ l: `${a} + ${b} ${T} ${c}` }, { l: `${a} + ${b * c}`, why: 'Multiply before you add.' }, { l: String(a + b * c) }],
      mistakes: [{ name: 'Worked from left to right', bad: 1, fix: `Multiplication comes before addition: ${b} ${T} ${c} = ${b * c} first.`, steps: [{ l: `${a} + ${b} ${T} ${c}` }, { l: `${a + b} ${T} ${c}` }, { l: String((a + b) * c) }] }] };
    const big = b * c + a;
    return { form: 1, ins: 'Work out', q: `${big} ${M} ${b} ${T} ${c}`,
      steps: [{ l: `${big} ${M} ${b} ${T} ${c}` }, { l: `${big} ${M} ${b * c}`, why: 'Multiply before you subtract.' }, { l: String(a) }],
      mistakes: [{ name: 'Worked from left to right', bad: 1, fix: `Multiplication comes before subtraction: ${b} ${T} ${c} = ${b * c} first.`, steps: [{ l: `${big} ${M} ${b} ${T} ${c}` }, { l: `${big - b} ${T} ${c}` }, { l: String((big - b) * c) }] }] };
  });
  def('mean', 'The mean', 6, r => {
    let data, mean; do { mean = r.int(4, 12); data = Array.from({ length: 4 }, () => Math.max(1, mean + r.int(-3, 4))); data.push(mean * 5 - data.reduce((s, v) => s + v, 0)); } while (data[4] < 1 || data[4] > 20 || new Set(data).size < 4);
    data = r.shuffle(data); const S = mean * 5, sorted = data.slice().sort((p, q) => p - q), list = data.join(', '), median = sorted[2];
    if (median === mean) return topics.find(t => t.id === 'mean').make(r);
    return { form: 0, ins: 'Find the mean of', q: list,
      steps: [{ l: list }, { l: `${data.join(' + ')} = ${S}`, why: 'Add them all up.' }, { l: `${S} ${D} 5 = ${mean}`, why: 'Divide by how many numbers there are.' }],
      mistakes: [{ name: 'Found the middle number (the median) instead', bad: 1, fix: `The mean shares the total out equally: add them up (${S}) and divide by 5.`, steps: [{ l: list }, { l: `In order: ${sorted.join(', ')}` }, { l: `The middle one is ${median}` }] },
        { name: 'Divided by the wrong number', bad: 2, fix: 'There are 5 numbers, so divide the total by 5.', steps: [{ l: list }, { l: `${data.join(' + ')} = ${S}` }, { l: `${S} ${D} 2 = ${dp(S / 2, 1)}` }] }] };
  });
  def('tri', 'Area of a triangle', 6, r => {
    const b = 2 * r.int(2, 8), h = r.int(3, 12);
    return { form: 0, ins: 'Find the area of a triangle with', q: `base ${b} cm and perpendicular height ${h} cm`,
      steps: [{ l: `Base ${b} cm, height ${h} cm` }, { l: `${F(1, 2)} ${T} ${b} ${T} ${h}`, why: 'The area of a triangle is half of base times height.' }, { l: `${F(1, 2)} ${T} ${b * h} = ${b * h / 2} cm<sup>2</sup>` }],
      mistakes: [{ name: 'Forgot to halve', bad: 1, fix: `Base times height gives the rectangle around the triangle. The triangle is half of that: ${b * h / 2} cm<sup>2</sup>.`, steps: [{ l: `Base ${b} cm, height ${h} cm` }, { l: `${b} ${T} ${h}` }, { l: `${b * h} cm<sup>2</sup>` }] },
        { name: 'Added the base and height', bad: 1, fix: 'Area needs multiplying, not adding: half of base times height.', steps: [{ l: `Base ${b} cm, height ${h} cm` }, { l: `${F(1, 2)} ${T} (${b} + ${h})` }, { l: `${dp((b + h) / 2, 1)} cm<sup>2</sup>` }] }] };
  });
  def('ratio', 'Sharing in a ratio', 6, r => {
    const [a, b] = r.pick([[2, 3], [3, 2], [2, 5], [5, 2], [3, 4], [4, 3], [3, 5], [4, 5]]), s = a + b, Tt = a * b * s * (a * b * s < 100 ? r.pick([1, 2, 3]) : 1), e = Tt / s;   // the total divides by a, by b and by a + b
    return { form: 0, ins: '', q: `Share \u00a3${Tt} in the ratio ${a}\u00a0:\u00a0${b}`,
      steps: [{ l: `Share \u00a3${Tt} in the ratio ${a} : ${b}` }, { l: `${a} + ${b} = ${s} parts`, why: 'Add the ratio to find how many equal parts there are.' }, { l: `${Tt} ${D} ${s} = ${e}`, why: 'Divide the total by the number of parts to find one part.' }, { l: `${a} ${T} ${e} = \u00a3${a * e} and ${b} ${T} ${e} = \u00a3${b * e}`, why: 'Multiply one part by each number in the ratio.' }],
      mistakes: [{ name: 'Divided the total by each number in the ratio', bad: 1, fix: `The ratio ${a} : ${b} means ${s} equal parts altogether. Divide by ${s} to find one part.`, steps: [{ l: `Share \u00a3${Tt} in the ratio ${a} : ${b}` }, { l: `${Tt} ${D} ${a} = \u00a3${Tt / a}` }, { l: `${Tt} ${D} ${b} = \u00a3${Tt / b}` }] },
        { name: 'Found one part and stopped', bad: 3, fix: `\u00a3${e} is one part. The shares are ${a} parts and ${b} parts: \u00a3${a * e} and \u00a3${b * e}.`, steps: [{ l: `Share \u00a3${Tt} in the ratio ${a} : ${b}` }, { l: `${a} + ${b} = ${s} parts` }, { l: `${Tt} ${D} ${s} = ${e}` }, { l: `They get \u00a3${e} each` }] }] };
  });
  def('neg', 'Subtracting negative numbers', 7, r => {
    const a = r.int(2, 12), b = r.int(2, 12);
    if (r.bool()) return { form: 0, ins: 'Work out', q: `${a} ${M} (${M}${b})`,
      steps: [{ l: `${a} ${M} (${M}${b})` }, { l: `${a} + ${b}`, why: 'Subtracting a negative is the same as adding.' }, { l: String(a + b) }],
      mistakes: [{ name: 'Ignored the second minus sign', bad: 1, fix: `Taking away ${M}${b} makes the number bigger: ${a} + ${b} = ${a + b}.`, steps: [{ l: `${a} ${M} (${M}${b})` }, { l: `${a} ${M} ${b}` }, { l: n(a - b) }] }] };
    return { form: 1, ins: 'Work out', q: `${M}${a} ${M} ${b}`,
      steps: [{ l: `${M}${a} ${M} ${b}` }, { l: `Start at ${M}${a} and go down ${b}`, why: 'Subtracting a positive number moves further down the number line.' }, { l: n(-a - b) }],
      mistakes: [{ name: 'Decided that two minus signs make a plus', bad: 1, fix: `That rule is for subtracting a negative. Here a positive ${b} is taken away, so the answer goes down to ${n(-a - b)}.`, steps: [{ l: `${M}${a} ${M} ${b}` }, { l: `Two minuses make a plus: ${a} + ${b}` }, { l: String(a + b) }] },
        { name: 'Subtracted the smaller number from the bigger one', bad: 1, fix: `Starting at ${M}${a} and going down ${b} ends at ${n(-a - b)}.`, steps: [{ l: `${M}${a} ${M} ${b}` }, { l: a === b ? `${a} ${M} ${b}` : `${Math.max(a, b)} ${M} ${Math.min(a, b)}` }, { l: n(-Math.abs(a - b)) }] }] };
  });
  def('subst', 'Substitution with a power', 7, r => {
    const k = r.int(2, 5), v = r.int(3, 6);
    return { form: 0, ins: 'Find the value of', q: `${k}${sup(A, 2)} when ${A} = ${v}`,
      steps: [{ l: `${k}${sup(A, 2)} when ${A} = ${v}` }, { l: `${k} ${T} ${sup(v, 2)}`, why: `Replace ${A} with ${v}. ${k}${sup(A, 2)} means ${k} ${T} ${sup(A, 2)}.` }, { l: `${k} ${T} ${v * v}`, why: 'Work out the power before multiplying.' }, { l: String(k * v * v) }],
      mistakes: [{ name: 'Multiplied before squaring', bad: 2, fix: `Only the ${A} is squared. Square ${v} first to get ${v * v}, then multiply by ${k}.`, steps: [{ l: `${k}${sup(A, 2)} when ${A} = ${v}` }, { l: `${k} ${T} ${sup(v, 2)}` }, { l: sup(k * v, 2) }, { l: String((k * v) ** 2) }] },
        { name: 'Doubled instead of squaring', bad: 2, fix: `${sup(v, 2)} means ${v} ${T} ${v} = ${v * v}, not ${v} ${T} 2.`, steps: [{ l: `${k}${sup(A, 2)} when ${A} = ${v}` }, { l: `${k} ${T} ${sup(v, 2)}` }, { l: `${k} ${T} ${v * 2}` }, { l: String(k * v * 2) }] }] };
  });
  def('expand', 'Expanding a bracket', 7, r => {
    const k = r.int(2, 9), p = r.pick([1, 1, 2, 3, 4, 5]), c = r.nz(-9, 9), inside = expr([[p, X], [c, '']]), px = (p === 1 ? '' : p) + X;
    return { form: 0, ins: 'Expand', q: `${k}(${inside})`,
      steps: [{ l: `${k}(${inside})` }, { l: `${k} ${T} ${px} ${c < 0 ? M : '+'} ${k} ${T} ${Math.abs(c)}`, why: `Multiply every term inside the bracket by ${k}.` }, { l: expr([[k * p, X], [k * c, '']]) }],
      mistakes: [{ name: 'Multiplied only the first term', bad: 1, fix: `The ${k} multiplies both terms: ${k} ${T} ${px} and ${k} ${T} ${n(c)}.`, steps: [{ l: `${k}(${inside})` }, { l: `${k} ${T} ${px} ${c < 0 ? M : '+'} ${Math.abs(c)}` }, { l: expr([[k * p, X], [c, '']]) }] },
        { name: 'Added the number outside instead of multiplying', bad: 1, fix: `A number next to a bracket multiplies it: ${k} ${T} ${px} = ${k * p}${X}.`, steps: [{ l: `${k}(${inside})` }, { l: `(${k} + ${p})${X} + (${k} ${c < 0 ? M : '+'} ${Math.abs(c)})` }, { l: expr([[k + p, X], [k + c, '']]) }] }] };
  });
  def('eq2', 'Two-step equations', 7, r => {
    const a = r.int(2, 9), x = r.int(2, 12), b = r.int(1, 15), plus = r.bool(), c = plus ? a * x + b : a * x - b;
    if (c <= 0) return topics.find(t => t.id === 'eq2').make(r);
    const left = `${a}${X} ${plus ? '+' : M} ${b}`, wrongR = plus ? c + b : c - b;
    return { form: plus ? 0 : 1, ins: 'Solve', q: `${left} = ${c}`,
      steps: [{ l: `${left} = ${c}` }, { l: `${a}${X} = ${a * x}`, why: `${plus ? 'Subtract' : 'Add'} ${b} ${plus ? 'from' : 'to'} both sides.` }, { l: `${X} = ${x}`, why: `Divide both sides by ${a}.` }],
      mistakes: [{ name: `${plus ? 'Added' : 'Subtracted'} instead of doing the opposite`, bad: 1, fix: `To undo ${plus ? 'adding' : 'subtracting'} ${b}, ${plus ? 'subtract' : 'add'} ${b} ${plus ? 'from' : 'to'} both sides: ${a}${X} = ${a * x}.`, steps: [{ l: `${left} = ${c}` }, { l: `${a}${X} = ${wrongR}` }, { l: `${X} = ${fracAns(wrongR, a)}` }] },
        { name: 'Changed one side but not the other', bad: 1, fix: `Whatever you do to one side, do to the other: ${plus ? 'subtract' : 'add'} ${b} on the right as well.`, steps: [{ l: `${left} = ${c}` }, { l: `${a}${X} = ${c}` }, { l: `${X} = ${fracAns(c, a)}` }] }] };
  });
  def('eqb', 'Equations with brackets', 8, r => {
    const a = r.int(2, 6), x = r.int(1, 10), b = r.int(1, 9), c = a * (x + b);
    return { form: 0, ins: 'Solve', q: `${a}(${X} + ${b}) = ${c}`,
      steps: [{ l: `${a}(${X} + ${b}) = ${c}` }, { l: `${a}${X} + ${a * b} = ${c}`, why: 'Expand the bracket.' }, { l: `${a}${X} = ${c - a * b}`, why: `Subtract ${a * b} from both sides.` }, { l: `${X} = ${x}`, why: `Divide both sides by ${a}.` }],
      mistakes: [{ name: 'Multiplied only the first term in the bracket', bad: 1, fix: `${a} multiplies both terms: ${a} ${T} ${X} and ${a} ${T} ${b} = ${a * b}.`, steps: [{ l: `${a}(${X} + ${b}) = ${c}` }, { l: `${a}${X} + ${b} = ${c}` }, { l: `${a}${X} = ${c - b}` }, { l: `${X} = ${fracAns(c - b, a)}` }] }] };
  });

  const byId = id => topics.find(t => t.id === id);
  function make(id, r) { const t = byId(id); if (!t) throw new Error('No worked topic called ' + id); return Object.assign({ topic: id, name: t.name }, t.make(r)); }
  function twin(id, first, r) { for (let i = 0; i < 40; i++) { const q = make(id, r); if (q.form === first.form && q.q !== first.q) return q; } return make(id, r); }
  root.WK = { topics, byId, make, twin };
})(typeof window !== 'undefined' ? window : globalThis);
