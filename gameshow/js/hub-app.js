// The teacher's setup page: choose how to play, manage question sets, print sheets.
import { html, render, useState, useEffect, useRef, useMemo, MathText, Icon, MysteryBox } from './ui.js';
import { DEFAULT_CFG, ROUND_INFO, DEVICE_ROUNDS, PAPER_ROUNDS, buildPlan, paperQuestionTotal } from './game.js';
import { loadSets, saveSets, newSet, tidySet, loadSettings, saveSettings, loadHost, clearHost, BUILTIN_SET } from './store.js';
import { genTimesTables, parsePasted, toPasteText, cleanQuestion, ALL_TABLES, SAMPLE_PASTE, prepareQuestion, displayAnswer } from './questions.js';
import { CONFIG } from './config.js';
import { uid, clamp, makeRng, hashStr } from './util.js';

const LAUNCH_KEY = 'mgs.launch.v1';
const SYMBOLS = ['×', '÷', '²', '³', '√', 'π', '≤', '≥', '°', '½', '¼', '¾', '%', '−'];

function Stepper({ value, min, max, onChange, label }) {
  return html`<div class="stepper" role="group" aria-label=${label}>
    <button type="button" onClick=${() => onChange(clamp(value - 1, min, max))} disabled=${value <= min} aria-label="Fewer">−</button>
    <input type="number" inputmode="numeric" value=${value} min=${min} max=${max} onChange=${(e) => onChange(clamp(parseInt(e.target.value, 10) || min, min, max))} aria-label=${label} />
    <button type="button" onClick=${() => onChange(clamp(value + 1, min, max))} disabled=${value >= max} aria-label="More">+</button>
  </div>`;
}

function Seg({ value, options, onChange, label }) {
  return html`<div class="seg" role="radiogroup" aria-label=${label}>
    ${options.map((o) => html`<button type="button" role="radio" aria-checked=${value === o.v} class=${value === o.v ? 'on' : ''} onClick=${() => onChange(o.v)}>${o.label}</button>`)}
  </div>`;
}

function questionsFor(cfg, sets) {
  if (cfg.setId === BUILTIN_SET.id) return genTimesTables({ tables: cfg.tables && cfg.tables.length ? cfg.tables : ALL_TABLES, count: 150 });
  const set = sets.find((s) => s.id === cfg.setId);
  return set ? set.questions.map(cleanQuestion).filter(Boolean) : [];
}

// ---------- set up a show ----------
function Setup({ cfg, setCfg, sets, goto }) {
  const up = (patch) => setCfg({ ...cfg, ...patch });
  const paper = cfg.play === 'paper';
  const roundTypes = paper ? PAPER_ROUNDS : DEVICE_ROUNDS;
  const enabled = cfg.rounds && cfg.rounds.length ? cfg.rounds.filter((r) => roundTypes.includes(r)) : roundTypes;
  const plan = useMemo(() => buildPlan({ ...cfg, rounds: enabled }), [cfg.play, cfg.durationSec, cfg.scoring, enabled.join()]);
  const set = cfg.setId === BUILTIN_SET.id ? BUILTIN_SET : sets.find((s) => s.id === cfg.setId);
  const count = cfg.setId === BUILTIN_SET.id ? 150 : set ? set.questions.length : 0;
  const running = useMemo(() => loadHost(), []);
  const [err, setErr] = useState('');
  const toggleRound = (t) => {
    let next = enabled.includes(t) ? enabled.filter((x) => x !== t) : [...enabled, t];
    if (!next.some((x) => x !== 'wager')) return;
    up({ rounds: roundTypes.filter((x) => next.includes(x)) });
  };
  const toggleTable = (n) => {
    const cur = cfg.tables && cfg.tables.length ? cfg.tables : ALL_TABLES;
    const next = cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n].sort((a, b) => a - b);
    if (next.length) up({ tables: next });
  };
  const start = (demo) => {
    const questions = questionsFor(cfg, sets);
    if (!questions.length) return setErr('This question set is empty. Add some questions or choose another set.');
    const launch = { cfg: { ...DEFAULT_CFG, ...cfg, rounds: enabled, setName: set ? set.name : 'Questions' }, questions };
    try { localStorage.setItem(LAUNCH_KEY, JSON.stringify(launch)); } catch (e) { return setErr('This browser is blocking storage, so the show cannot start. Try a normal (not private) window.'); }
    clearHost();
    location.href = 'host.html' + (demo === true ? '?t=local&bots=8' : new URLSearchParams(location.search).get('t') === 'local' ? '?t=local' : '');
  };
  const mins = cfg.durationSec / 60;
  return html`<div class="setup">
    ${running && running.phase !== 'ended' ? html`<p class="notice">A show is already open on this computer (code ${running.code}). <a href="host.html">Go back to it</a> or start a new one below.</p>` : null}

    <section class="card">
      <h2>How will you play?</h2>
      <div class="choice-row">
        <button type="button" class=${'choice' + (!paper ? ' on' : '')} onClick=${() => up({ play: 'devices' })} aria-pressed=${!paper}>
          <b>On devices</b><span>Pupils join on a tablet, laptop or phone with a 4-letter code. This screen goes on the projector.</span>
        </button>
        <button type="button" class=${'choice' + (paper ? ' on' : '')} onClick=${() => up({ play: 'paper' })} aria-pressed=${paper}>
          <b>On paper</b><span>Questions on the projector, answers on paper or whiteboards. No devices and no internet needed.</span>
        </button>
      </div>
    </section>

    <section class="card">
      <h2>Who is playing?</h2>
      ${paper ? html`
        <div class="row"><span class="lbl">Scores</span>
          <${Seg} label="Scores" value=${cfg.scoring} onChange=${(v) => up({ scoring: v })} options=${[{ v: 'screen', label: 'On this screen' }, { v: 'self', label: 'Pupils keep their own' }]} /></div>
        ${cfg.scoring === 'screen' ? html`
          <div class="row"><span class="lbl">Playing as</span>
            <${Seg} label="Playing as" value=${cfg.grouping} onChange=${(v) => up({ grouping: v })} options=${[{ v: 'teams', label: 'Teams' }, { v: 'solo', label: 'Individuals' }]} /></div>
          <div class="row"><span class="lbl">${cfg.grouping === 'teams' ? 'How many teams?' : 'How many players?'}</span>
            <${Stepper} label="How many" value=${cfg.paperCount} min=${1} max=${12} onChange=${(v) => up({ paperCount: v })} /></div>
          <p class="help">You mark who got each question right with one tap. You can name them on the next screen.</p>`
        : html`<p class="help">Works for any number of pupils. Everyone marks their own sheet, and the game finds the winner with a stand-up countdown at the end.</p>`}`
      : html`
        <div class="row"><span class="lbl">Playing as</span>
          <${Seg} label="Playing as" value=${cfg.grouping} onChange=${(v) => up({ grouping: v })} options=${[{ v: 'solo', label: 'Individuals' }, { v: 'teams', label: 'Teams' }]} /></div>
        ${cfg.grouping === 'teams' ? html`<div class="row"><span class="lbl">How many teams?</span><${Stepper} label="Teams" value=${cfg.teamCount} min=${2} max=${8} onChange=${(v) => up({ teamCount: v })} /></div>
          <p class="help">Players are shared out evenly as they join. A team's score is the average of its players, so uneven teams stay fair.</p>` : null}
        <div class="row"><span class="lbl">How many players can join?</span><${Stepper} label="Players" value=${cfg.maxPlayers} min=${1} max=${CONFIG.maxPlayers} onChange=${(v) => up({ maxPlayers: v })} /></div>
        <p class="help">Sharing devices? Let each pair or group join as one player.</p>`}
    </section>

    <section class="card">
      <h2>How long should it last?</h2>
      <${Seg} label="Length" value=${cfg.durationSec} onChange=${(v) => up({ durationSec: v })} options=${[5, 10, 15, 20].map((m) => ({ v: m * 60, label: `${m} minutes` }))} />
      <p class="help">${paper ? `About ${paperQuestionTotal({ ...cfg, rounds: enabled }) + 1} questions. You set the pace, and the clock tells you when to wrap up.` : 'The show fills the time whatever speed the class works at, then finishes with the final question and the results.'}</p>
    </section>

    <section class="card">
      <h2>Which questions?</h2>
      <div class="row">
        <select value=${cfg.setId} onChange=${(e) => up({ setId: e.target.value })} aria-label="Question set">
          <option value=${BUILTIN_SET.id}>Times tables (built in)</option>
          ${sets.map((s) => html`<option value=${s.id}>${s.name} (${s.questions.length})</option>`)}
        </select>
        <button type="button" class="btn btn-ghost" onClick=${() => goto('questions')}>Write your own questions</button>
      </div>
      ${cfg.setId === BUILTIN_SET.id ? html`<div class="chips" role="group" aria-label="Which times tables">
        ${ALL_TABLES.map((n) => html`<button type="button" class=${'chip-btn' + ((cfg.tables || ALL_TABLES).includes(n) ? ' on' : '')} aria-pressed=${(cfg.tables || ALL_TABLES).includes(n)} onClick=${() => toggleTable(n)}>${n}×</button>`)}
        <button type="button" class="chip-btn link" onClick=${() => up({ tables: ALL_TABLES })}>All</button>
      </div>` : null}
      ${cfg.setId !== BUILTIN_SET.id && count > 0 && count < 12 ? html`<p class="help">This set has ${count} questions, so some will come round more than once.</p>` : null}
      ${cfg.setId !== BUILTIN_SET.id && !set ? html`<p class="help warn-text">That set no longer exists. Choose another.</p>` : null}
    </section>

    <section class="card">
      <h2>Rounds</h2>
      <div class="rounds">
        ${roundTypes.filter((t) => !(paper && cfg.scoring === 'self' && (t === 'chests' || t === 'boss'))).map((t) => html`<label class=${'round-opt' + (enabled.includes(t) ? ' on' : '')}>
          <input type="checkbox" checked=${enabled.includes(t)} onChange=${() => toggleRound(t)} />
          <span><b>${ROUND_INFO[t].name}</b><small>${paper ? ROUND_INFO[t].paperHow || ROUND_INFO[t].how : ROUND_INFO[t].how}</small></span>
        </label>`)}
      </div>
      <p class="order"><b>Running order for ${mins} minutes:</b> ${plan.map((r) => ROUND_INFO[r.type].name).join(', then ')}.</p>
    </section>

    <section class="card">
      <h2>Options</h2>
      <label class="check"><input type="checkbox" checked=${!!cfg.festive} onChange=${(e) => up({ festive: e.target.checked })} /> <span><b>Festive snow</b><small>Gentle snowfall on the big screen. For the last week before Christmas.</small></span></label>
      <label class="check"><input type="checkbox" checked=${cfg.calm} onChange=${(e) => up({ calm: e.target.checked })} /> <span><b>Calm mode</b><small>No bonus for answering quickly, and 15 seconds longer on every question.</small></span></label>
      ${!paper ? html`
        <label class="check"><input type="checkbox" checked=${cfg.sillyNames} onChange=${(e) => up({ sillyNames: e.target.checked })} /> <span><b>Random nicknames only</b><small>Everyone gets a name like Turbo Penguin. Rude names are blocked either way.</small></span></label>
        <label class="check"><input type="checkbox" checked=${cfg.auto} onChange=${(e) => up({ auto: e.target.checked })} /> <span><b>Move on automatically</b><small>Untick to press Next yourself after each answer.</small></span></label>` : null}
    </section>

    <div class="start-bar">
      ${err ? html`<p class="form-err" role="alert">${err}</p>` : null}
      ${paper ? html`<button type="button" class="btn btn-ghost" onClick=${() => goto('print')}><${Icon} name="print" /> Print answer sheets</button>` : null}
      ${!paper ? html`<button type="button" class="btn btn-ghost" onClick=${() => start(true)}>Try it with robot players</button>` : null}
      <button type="button" class="btn btn-go btn-big" onClick=${() => start(false)}>${paper ? 'Open the show' : 'Open the lobby'}</button>
    </div>
  </div>`;
}

// ---------- question sets ----------
function QuestionRow({ q, i, onChange, onDelete, onFocusField }) {
  const set = (k, v) => onChange({ ...q, [k]: v });
  const setWrong = (j, v) => { const w = [q.wrong[0] || '', q.wrong[1] || '', q.wrong[2] || '']; w[j] = v; onChange({ ...q, wrong: w }); };
  const isMc = (q.wrong || []).some((w) => String(w).trim());
  const fancy = /[\^/]|sqrt|\*/.test(q.q || '');
  const f = (k) => ({ onFocus: (e) => onFocusField(e.target, (v) => (k.startsWith('w') ? setWrong(Number(k[1]), v) : set(k, v))) });
  return html`<div class="q-row">
    <span class="q-num">${i + 1}</span>
    <div class="q-fields">
      <input class="q-text" value=${q.q} placeholder="Question" onInput=${(e) => set('q', e.target.value)} ...${f('q')} aria-label=${'Question ' + (i + 1)} />
      <div class="q-answers">
        <input class="q-right" value=${q.a} placeholder="Correct answer" onInput=${(e) => set('a', e.target.value)} ...${f('a')} aria-label="Correct answer" />
        ${[0, 1, 2].map((j) => html`<input value=${(q.wrong || [])[j] || ''} placeholder=${'Wrong answer ' + (j + 1)} onInput=${(e) => setWrong(j, e.target.value)} ...${f('w' + j)} aria-label=${'Wrong answer ' + (j + 1)} />`)}
      </div>
      <p class="q-meta">${isMc ? 'Multiple choice' : 'Typed answer'}${fancy && q.q ? html` · shows as <${MathText} text=${q.q} />` : null}</p>
    </div>
    <button type="button" class="btn-mini" onClick=${onDelete} aria-label=${'Delete question ' + (i + 1)}><${Icon} name="trash" /></button>
  </div>`;
}

function SetEditor({ set, onChange, onBack, onDelete }) {
  const [paste, setPaste] = useState(''); const [msg, setMsg] = useState(''); const [showPaste, setShowPaste] = useState(set.questions.length === 0);
  const focus = useRef(null);
  const upQ = (i, q) => onChange({ ...set, questions: set.questions.map((x, j) => (j === i ? q : x)) });
  const add = () => onChange({ ...set, questions: [...set.questions, { id: uid(6), type: 'mc', q: '', a: '', wrong: ['', '', ''] }] });
  const doImport = () => {
    const { questions, skipped } = parsePasted(paste);
    if (!questions.length) return setMsg('No questions found. Each row needs a question and a correct answer.');
    onChange({ ...set, questions: [...set.questions.filter((q) => q.q || q.a), ...questions] });
    setPaste(''); setMsg(`Added ${questions.length} ${questions.length === 1 ? 'question' : 'questions'}.${skipped.length ? ` Skipped ${skipped.length} ${skipped.length === 1 ? 'row' : 'rows'} with no answer (row ${skipped.map((s) => s.line).join(', ')}).` : ''}`);
  };
  const copy = async () => {
    const text = toPasteText(set.questions.map(cleanQuestion).filter(Boolean));
    try { await navigator.clipboard.writeText(text); setMsg('Copied. Paste it into Excel or Google Sheets to keep a copy or share it.'); }
    catch (e) { setPaste(text); setShowPaste(true); setMsg('Select the text below and copy it.'); }
  };
  const insert = (sym) => {
    const f = focus.current; if (!f || !f.el || !document.body.contains(f.el)) return;
    const el = f.el; const a = el.selectionStart ?? el.value.length; const b = el.selectionEnd ?? a;
    const v = el.value.slice(0, a) + sym + el.value.slice(b);
    f.set(v);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + sym.length, a + sym.length); });
  };
  const valid = set.questions.map(cleanQuestion).filter(Boolean).length;
  return html`<div class="editor">
    <div class="editor-head">
      <button type="button" class="btn btn-ghost" onClick=${onBack}><${Icon} name="back" /> All sets</button>
      <input class="set-name" value=${set.name} onInput=${(e) => onChange({ ...set, name: e.target.value })} aria-label="Name of this set" />
      <span class="saved">${valid} ${valid === 1 ? 'question' : 'questions'} · saved on this computer</span>
    </div>

    <section class="card">
      <div class="card-head"><h2>Paste from a spreadsheet</h2><button type="button" class="btn btn-ghost" onClick=${() => setShowPaste(!showPaste)}>${showPaste ? 'Hide' : 'Show'}</button></div>
      ${showPaste ? html`
        <p class="help">Copy rows from Excel or Google Sheets and paste them here. Columns: <b>Question</b>, <b>Correct answer</b>, then up to three <b>wrong answers</b>. Leave the wrong answers out and pupils type the answer instead.</p>
        <textarea value=${paste} onInput=${(e) => setPaste(e.target.value)} placeholder="What is 15% of 200?	30	15	20	35" rows="5" aria-label="Paste rows here"></textarea>
        <div class="row">
          <button type="button" class="btn btn-go" onClick=${doImport} disabled=${!paste.trim()}>Add these questions</button>
          <button type="button" class="btn btn-ghost" onClick=${() => setPaste(SAMPLE_PASTE)}>Show me an example</button>
          <button type="button" class="btn btn-ghost" onClick=${copy} disabled=${!valid}>Copy this set for a spreadsheet</button>
        </div>` : null}
      ${msg ? html`<p class="help" role="status">${msg}</p>` : null}
    </section>

    <section class="card">
      <div class="card-head"><h2>Questions</h2>
        <div class="symbols" role="group" aria-label="Insert a symbol">${SYMBOLS.map((s) => html`<button type="button" onMouseDown=${(e) => e.preventDefault()} onClick=${() => insert(s)} aria-label=${'Insert ' + s}>${s}</button>`)}</div>
      </div>
      <p class="help">Fill in wrong answers for multiple choice, or leave them blank for a typed answer. For typed answers you can accept more than one: write <b>0.5; 1/2</b>. Write powers as <b>7^2</b> and fractions as <b>3/4</b>.</p>
      <div class="q-list">
        ${set.questions.map((q, i) => html`<${QuestionRow} key=${q.id} q=${q} i=${i} onChange=${(nq) => upQ(i, nq)} onDelete=${() => onChange({ ...set, questions: set.questions.filter((_, j) => j !== i) })} onFocusField=${(el, setter) => { focus.current = { el, set: setter }; }} />`)}
      </div>
      <button type="button" class="btn" onClick=${add}><${Icon} name="plus" /> Add a question</button>
    </section>

    <div class="row end"><button type="button" class="btn btn-danger" onClick=${onDelete}><${Icon} name="trash" /> Delete this set</button></div>
  </div>`;
}

function Questions({ sets, setSets, cfg, setCfg, goto }) {
  const [editId, setEditId] = useState(null);
  const [confirmDel, setConfirmDel] = useState(null);
  const editing = sets.find((s) => s.id === editId);
  const create = () => { const s = newSet(`My questions ${sets.length + 1}`); setSets([...sets, s]); setEditId(s.id); };
  const del = (id) => { setSets(sets.filter((s) => s.id !== id)); setEditId(null); setConfirmDel(null); if (cfg.setId === id) setCfg({ ...cfg, setId: BUILTIN_SET.id }); };
  if (editing) return html`<${SetEditor} set=${editing} onChange=${(ns) => setSets(sets.map((s) => (s.id === ns.id ? { ...ns, updated: Date.now() } : s)))} onBack=${() => setEditId(null)}
    onDelete=${() => (confirmDel === editing.id ? del(editing.id) : setConfirmDel(editing.id))} />
    ${confirmDel === editing.id ? html`<p class="notice" role="alert">Delete "${editing.name}" and its ${editing.questions.length} questions? This cannot be undone. Press Delete again to confirm, or <button class="linkish" onClick=${() => setConfirmDel(null)}>keep it</button>.</p>` : null}`;
  return html`<div class="sets">
    <section class="card">
      <div class="card-head"><h2>Your question sets</h2><button type="button" class="btn btn-go" onClick=${create}><${Icon} name="plus" /> New set</button></div>
      <p class="help">Sets are saved in this browser on this computer. To move one to another computer, open it and use "Copy this set for a spreadsheet".</p>
      <div class="set-list">
        <div class="set-item builtin"><div><b>Times tables</b><small>Built in. Choose which tables on the set-up page.</small></div></div>
        ${sets.map((s) => html`<div class="set-item">
          <div><b>${s.name}</b><small>${s.questions.length} ${s.questions.length === 1 ? 'question' : 'questions'}</small></div>
          <div class="row">
            <button type="button" class="btn btn-ghost" onClick=${() => setEditId(s.id)}>Edit</button>
            <button type="button" class="btn" onClick=${() => { setCfg({ ...cfg, setId: s.id }); goto('setup'); }}>Use in a show</button>
          </div>
        </div>`)}
        ${!sets.length ? html`<p class="empty">No sets of your own yet. Make one for any topic: it takes a minute if you paste from a spreadsheet.</p>` : null}
      </div>
    </section>
  </div>`;
}

// ---------- printing ----------
function Print({ cfg, sets }) {
  const [what, setWhat] = useState('sheets');
  const [copies, setCopies] = useState(cfg.scoring === 'screen' ? cfg.paperCount : 30);
  const [nq, setNq] = useState(20);
  const total = paperQuestionTotal({ ...cfg, play: 'paper' }) + 3;
  const self = cfg.scoring === 'self';
  const set = cfg.setId === BUILTIN_SET.id ? BUILTIN_SET : sets.find((s) => s.id === cfg.setId);
  const quiz = useMemo(() => {
    const rng = makeRng(hashStr((set ? set.name : '') + nq));
    const qs = cfg.setId === BUILTIN_SET.id ? genTimesTables({ tables: cfg.tables || ALL_TABLES, count: nq }, rng) : (set ? set.questions.map(cleanQuestion).filter(Boolean) : []).slice(0, nq);
    return qs.map((q) => prepareQuestion(q, rng));
  }, [cfg.setId, nq, (cfg.tables || []).join()]);
  const boxes = Array.from({ length: total }, (_, i) => i + 1);
  const sheet = (k) => html`<div class="sheet" key=${k}>
    <div class="sheet-head"><b>${CONFIG.showName}</b><span>Name: <i></i></span></div>
    <div class="sheet-grid">
      ${boxes.map((n) => html`<div class="sheet-box"><span class="n">${n}</span><span class="ans"></span>${self ? html`<span class="pts">pts</span>` : null}</div>`)}
    </div>
    <div class="sheet-foot">
      <div class="sheet-final"><b>Final question</b><span>My bet: <i></i></span><span>Answer: <i></i></span></div>
      ${self ? html`<div class="sheet-total"><b>Total</b><i></i></div>` : null}
    </div>
  </div>`;
  return html`<div class="print-page">
    <section class="card no-print">
      <h2>Print</h2>
      <${Seg} label="What to print" value=${what} onChange=${setWhat} options=${[{ v: 'sheets', label: 'Answer sheets for a paper show' }, { v: 'quiz', label: 'The questions as a paper quiz' }]} />
      ${what === 'sheets' ? html`
        <div class="row"><span class="lbl">How many sheets?</span><${Stepper} label="Sheets" value=${copies} min=${1} max=${60} onChange=${setCopies} /></div>
        <p class="help">Two sheets fit on each A4 page. Each has ${total} answer boxes for a ${cfg.durationSec / 60}-minute show, with a few spare${self ? ', and a points column for pupils who keep their own score' : ''}.</p>`
      : html`
        <div class="row"><span class="lbl">How many questions?</span><${Stepper} label="Questions" value=${nq} min=${5} max=${60} onChange=${setNq} /></div>
        <p class="help">Prints "${set ? set.name : 'Questions'}" as a worksheet, with the answers on a separate page.</p>`}
      <div class="row"><button type="button" class="btn btn-go btn-big" onClick=${() => window.print()}><${Icon} name="print" /> Print</button></div>
    </section>
    ${what === 'sheets' ? html`<div class="print-area sheets">${Array.from({ length: copies }, (_, k) => sheet(k))}</div>`
    : html`<div class="print-area quiz">
      <div class="quiz-page">
        <div class="sheet-head"><b>${CONFIG.showName}: ${set ? set.name : ''}</b><span>Name: <i></i></span></div>
        <ol class="quiz-list">${quiz.map((q) => html`<li><${MathText} text=${q.text} />${q.type === 'mc' ? html`<span class="quiz-opts">${q.opts.map((o, i) => html`<span><b>${'ABCD'[i]}</b> <${MathText} text=${o} /></span>`)}</span>` : html`<span class="quiz-line"></span>`}</li>`)}</ol>
      </div>
      <div class="quiz-page">
        <div class="sheet-head"><b>Answers: ${set ? set.name : ''}</b></div>
        <ol class="quiz-key">${quiz.map((q) => html`<li>${q.type === 'mc' ? html`<b>${'ABCD'[q.ci]}</b> ` : ''}<${MathText} text=${displayAnswer({ a: q.ans })} /></li>`)}</ol>
      </div>
    </div>`}
  </div>`;
}

// ---------- how it works ----------
function Help() {
  return html`<div class="help-page">
    <section class="card">
      <h2>Running a show on devices</h2>
      <ol class="steps">
        <li>Set up the show and open the lobby. Put this computer on the projector.</li>
        <li>Pupils go to <b>${(new URL('../play/', location.href).host + new URL('../play/', location.href).pathname).replace(/\/$/, '')}</b> on any device, type the 4-letter code and pick a nickname and a character.</li>
        <li>Press <b>Start the show</b>. It runs itself and finishes on time. You can pause, skip a round or end early from the buttons at the bottom of the screen.</li>
      </ol>
      <p class="help">Try it on school wifi before the lesson: some school networks block live connections. If devices cannot join, the paper show works with no internet at all.</p>
    </section>
    <section class="card">
      <h2>Running a show on paper</h2>
      <ol class="steps">
        <li>Choose "On paper" and print the answer sheets (or use whiteboards).</li>
        <li>Each question appears on the projector with a timer. Press <b>Reveal answer</b> when pens are down.</li>
        <li>Tap the teams that got it right. Then the fun part happens on screen: mystery boxes, treasure chests, the wheel or a hit on the boss.</li>
      </ol>
    </section>
    <section class="card">
      <h2>The rounds</h2>
      <dl class="round-list">${Object.entries(ROUND_INFO).map(([k, r]) => html`<div><dt>${r.name}</dt><dd>${r.how}</dd></div>`)}</dl>
    </section>
    <section class="card">
      <h2>Good to know</h2>
      <ul class="steps">
        <li><b>Nothing about pupils is stored.</b> Nicknames and scores only exist while the show is running, and rude nicknames are blocked. You can remove any player from the lobby.</li>
        <li><b>It is built to keep everyone in the game.</b> Points are for right answers, with only a small bonus for speed (none in calm mode). Later rounds are worth more, chests and boxes are a little kinder to whoever is behind, and the final question lets anyone make a comeback.</li>
        <li><b>Keyboard shortcuts on the host screen:</b> space for Next, P to pause, M for music, F for full screen.</li>
        <li><b>If the host screen is refreshed by accident,</b> the show carries on where it was and pupils reconnect by themselves.</li>
      </ul>
    </section>
  </div>`;
}

// ---------- shell ----------
function App() {
  const [tab, setTab] = useState(() => (['setup', 'questions', 'print', 'help'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'setup'));
  const [cfg, setCfgState] = useState(loadSettings);
  const [sets, setSetsState] = useState(loadSets);
  const setCfg = (c) => { setCfgState(c); saveSettings(c); };
  const setSets = (s) => { setSetsState(s); saveSets(s); };
  const goto = (t) => { setTab(t); history.replaceState(null, '', '#' + t); window.scrollTo(0, 0); };
  useEffect(() => { const f = () => { const h = location.hash.slice(1); if (['setup', 'questions', 'print', 'help'].includes(h)) setTab(h); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const tabs = [['setup', 'Set up a show'], ['questions', 'Questions'], ['print', 'Print'], ['help', 'How it works']];
  return html`<div class="hub">
    <header class="hub-head no-print">
      <a class="hub-logo" href="./"><span class="logo-box"><${MysteryBox} /></span><span><b>${CONFIG.showName}</b><small>An end-of-term treat that is secretly a lot of maths</small></span></a>
      <nav class="tabs" aria-label="Sections">${tabs.map(([k, label]) => html`<button type="button" class=${tab === k ? 'on' : ''} aria-current=${tab === k ? 'page' : null} onClick=${() => goto(k)}>${label}</button>`)}</nav>
    </header>
    <main class="hub-main">
      ${tab === 'setup' ? html`<${Setup} cfg=${cfg} setCfg=${setCfg} sets=${sets} goto=${goto} />` : null}
      ${tab === 'questions' ? html`<${Questions} sets=${sets} setSets=${setSets} cfg=${cfg} setCfg=${setCfg} goto=${goto} />` : null}
      ${tab === 'print' ? html`<${Print} cfg=${cfg} sets=${sets} />` : null}
      ${tab === 'help' ? html`<${Help} />` : null}
    </main>
    <footer class="hub-foot no-print"><a href="play.html">Pupil join page</a><a href="../">Mr Campbell Maths</a></footer>
  </div>`;
}

render(html`<${App} />`, document.getElementById('app'));
