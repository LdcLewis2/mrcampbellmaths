// Questions: the data shape, the built-in times tables generator, the
// spreadsheet-paste parser, answer marking and maths formatting.
//
// A question is: { id, type: 'mc' | 'open', q, a, wrong: [] }
//   mc   -> `a` is the correct option, `wrong` holds 1 to 3 wrong options
//   open -> `a` is the accepted answer; separate alternatives with ";"
import { shuffle, randInt, uid, escapeHtml } from './util.js';

export const ALL_TABLES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/** Build a pool of times tables questions. About a third are typed (open) answers. */
export function genTimesTables({ tables = ALL_TABLES, count = 150, openShare = 0.3 } = {}, rng = Math.random) {
  const tabs = tables.length ? tables : ALL_TABLES;
  const facts = [];
  for (const a of tabs) for (let b = 2; b <= 12; b++) facts.push([a, b]);
  let deck = shuffle(facts, rng);
  const out = [];
  while (out.length < count) {
    if (!deck.length) deck = shuffle(facts, rng);
    const [a, b] = deck.pop();
    const [x, y] = rng() < 0.5 ? [a, b] : [b, a];
    const ans = a * b;
    const q = `${x} × ${y}`;
    if (rng() < openShare) {
      out.push({ id: 'tt' + out.length, type: 'open', q, a: String(ans), wrong: [] });
    } else {
      out.push({ id: 'tt' + out.length, type: 'mc', q, a: String(ans), wrong: timesTableDistractors(a, b, rng).map(String) });
    }
  }
  return out;
}

/** Wrong answers that look plausible: neighbouring facts and near misses. */
export function timesTableDistractors(a, b, rng = Math.random) {
  const ans = a * b;
  const cands = [
    a * (b + 1), a * (b - 1), (a + 1) * b, (a - 1) * b,
    ans + 10, ans - 10, ans + 2, ans - 2, ans + 1, ans - 1, a + b, a * b + a + b,
  ].filter((n) => n > 0 && n !== ans);
  const uniq = [...new Set(cands)];
  // Prefer the neighbouring facts (first four), then fill from the rest.
  const near = shuffle(uniq.slice(0, 4), rng);
  const rest = shuffle(uniq.slice(4), rng);
  const picks = [...near.slice(0, 2), ...rest, ...near.slice(2)];
  const out = [];
  for (const n of picks) { if (!out.includes(n)) out.push(n); if (out.length === 3) break; }
  while (out.length < 3) { const n = ans + randInt(3, 9, rng); if (!out.includes(n)) out.push(n); }
  return out;
}

// ---------- validating and cleaning ----------

export function cleanQuestion(raw) {
  const q = String(raw.q ?? '').trim();
  const a = String(raw.a ?? '').trim();
  let wrong = (raw.wrong || []).map((w) => String(w ?? '').trim()).filter(Boolean);
  wrong = [...new Set(wrong)].filter((w) => normAns(w) !== normAns(a)).slice(0, 3);
  if (!q || !a) return null;
  const type = wrong.length ? 'mc' : 'open';
  return { id: raw.id || uid(6), type, q, a, wrong };
}

// ---------- pasting from a spreadsheet ----------

function splitCsvLine(line) {
  const out = []; let cur = ''; let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') inQ = false;
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

/**
 * Turn pasted rows into questions.
 * Columns: Question, Correct answer, then up to three wrong answers.
 * Rows with wrong answers become multiple choice; rows without become typed answers.
 * Works with tabs (copied from Excel or Google Sheets), commas or the | symbol.
 */
export function parsePasted(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim());
  const questions = []; const skipped = [];
  if (!lines.length) return { questions, skipped };
  const hasTab = lines.some((l) => l.includes('\t'));
  const pipeish = !hasTab && lines.filter((l) => l.includes('|')).length >= lines.length / 2;
  const split = hasTab ? (l) => l.split('\t') : pipeish ? (l) => l.split('|') : splitCsvLine;
  lines.forEach((line, idx) => {
    let cells = split(line).map((c) => c.trim());
    if (idx === 0 && /^(question|questions|q)$/i.test(cells[0] || '')) return; // header row
    if (/^(mc|open|multiple choice|open answer)$/i.test(cells[0] || '') && cells.length >= 3) cells = cells.slice(1);
    while (cells.length && !cells[cells.length - 1]) cells.pop();
    const q = cleanQuestion({ q: cells[0], a: cells[1], wrong: cells.slice(2) });
    if (q) questions.push(q); else skipped.push({ line: idx + 1, text: line.slice(0, 60) });
  });
  return { questions, skipped };
}

/** Rows ready to paste back into a spreadsheet. */
export function toPasteText(questions) {
  const rows = [['Question', 'Correct answer', 'Wrong 1', 'Wrong 2', 'Wrong 3']];
  for (const q of questions) rows.push([q.q, q.a, ...(q.wrong || [])]);
  return rows.map((r) => r.join('\t')).join('\n');
}

// ---------- marking ----------

export function normAns(s) {
  return String(s ?? '').trim().toLowerCase()
    .replace(/[×*]/g, 'x').replace(/÷/g, '/').replace(/[−–]/g, '-')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/\s+/g, '');
}

function asDecimal(s) {
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
}

/** True if a typed answer matches. Decimals compare by value (7 = 7.0 = 07); everything else must match the text. */
export function isCorrectOpen(given, accepted) {
  const g = normAns(given);
  if (!g) return false;
  const alts = String(accepted ?? '').split(';').map(normAns).filter(Boolean);
  const gn = asDecimal(g);
  return alts.some((alt) => {
    if (alt === g) return true;
    const an = asDecimal(alt);
    return gn !== null && an !== null && Math.abs(gn - an) < 1e-9;
  });
}

/** The first accepted answer, for showing on screen. */
export const displayAnswer = (q) => String(q.a ?? '').split(';')[0].trim();

/** Should a phone show the number pad for this answer? */
export const isNumericAnswer = (a) => String(a ?? '').split(';').every((s) => /^[\s\d.,\-/]+$/.test(s));

// ---------- showing maths nicely ----------

/**
 * Safe HTML for a question or answer:
 *   x^2 -> superscript, sqrt(16) -> a root sign, 3/4 -> a stacked fraction, 3*4 or 3 x 4 -> a times sign.
 */
export function mathHtml(text) {
  let s = escapeHtml(text);
  s = s.replace(/(\d)\s*[x*]\s*(?=\d)/g, '$1 × ');
  s = s.replace(/\*/g, '×');
  s = s.replace(/sqrt\(([^()]+)\)/gi, '<span class="rad">√<span class="rad-in">$1</span></span>');
  s = s.replace(/\^\(([^()]+)\)/g, '<sup>$1</sup>').replace(/\^(-?[\w.]+)/g, '<sup>$1</sup>');
  s = s.replace(/(^|[^\d/.])(\d{1,4})\/(\d{1,4})(?![\d/])/g, '$1<span class="frac"><span>$2</span><span>$3</span></span>');
  return s;
}

/** Prepare a question for asking: shuffled options and the index of the right one. */
export function prepareQuestion(q, rng = Math.random) {
  if (q.type === 'mc') {
    const opts = shuffle([q.a, ...q.wrong.slice(0, 3)], rng);
    return { id: q.id, type: 'mc', text: q.q, opts, ci: opts.indexOf(q.a), ans: q.a };
  }
  return { id: q.id, type: 'open', text: q.q, opts: [], ci: -1, ans: q.a, numeric: isNumericAnswer(q.a) };
}

export const SAMPLE_PASTE = [
  'Question\tCorrect answer\tWrong 1\tWrong 2\tWrong 3',
  'What is 15% of 200?\t30\t15\t20\t35',
  'Simplify 6/8\t3/4\t2/3\t6/4\t1/2',
  'What is 7^2?\t49',
  'Solve 3x + 2 = 17\t5; x=5',
].join('\n');
