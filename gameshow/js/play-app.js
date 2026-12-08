// The pupil's screen: join with a code and a nickname, then play along.
import { html, render, useState, useEffect, useRef, useMemo, Avatar, MathText, Shape, Icon, MysteryBox, Chest, Boss, Rocket, Door, ANSWER_STYLES, PRIZE_TEXT, chestText, Stopwatch, fmtSecs } from './ui.js';
import { createTransport, transportKind } from './transport.js';
import { loadPlayer, savePlayer } from './store.js';
import { uid, cleanCode, fmtNum, ordinal, clamp, shuffle, makeRng, hashStr, deobf } from './util.js';
import { randomAvatar, parseAvatar, avatarString, AV_PARTS } from './avatars.js';
import { isCorrectOpen, isNumericAnswer } from './questions.js';
import { ROUND_INFO, WHEEL_WEDGES, POWERUP_INFO } from './game.js';
import { sillyName } from './names.js';
import { burst } from './fx.js';

const round10 = (n) => Math.round(n / 10) * 10;
const buzz = (ms = 20) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { /* no vibration */ } };

// ---------- connection to the host ----------
class Client {
  constructor() {
    this.fns = new Set();
    this.s = { stage: 'join', code: '', status: 'connecting', snap: null, why: '', lastSnap: 0, heard: false };
    this.pools = {}; this.pending = new Map(); this.offset = 0; this.tr = null;
    this.saved = loadPlayer();
  }
  sub(fn) { this.fns.add(fn); return () => this.fns.delete(fn); }
  set(patch) { this.s = { ...this.s, ...patch }; this.fns.forEach((f) => f(this.s)); }
  hostNow() { return Date.now() + this.offset; }
  get me() { return this.s.snap && this.s.snap.P[this.id]; }

  connect(code, name, av) {
    this.leave(false);
    const ids = this.saved.ids || {};
    const known = ids[code];
    this.id = known ? known.id : uid(8); this.tok = known ? known.tok : uid(16);
    this.name = name; this.av = av;
    this.saved = { ...this.saved, name, av, last: code, ids: { [code]: { id: this.id, tok: this.tok, at: Date.now() } } };
    savePlayer(this.saved);
    this.set({ stage: 'connecting', code, why: '', snap: null, heard: false });
    this.tr = createTransport({ code, role: 'player' });
    this.tr.onStatus((status) => this.set({ status }));
    this.tr.onMessage((m) => this.onMsg(m));
    this.startedAt = Date.now();
    this.loop = setInterval(() => this.tickLoop(), 500);
    this.tickLoop();
  }
  leave(forget = true) {
    if (this.loop) clearInterval(this.loop);
    if (this.tr) this.tr.close();
    this.tr = null; this.pending.clear();
    if (forget) { this.saved = { ...this.saved, last: '' }; savePlayer(this.saved); this.set({ stage: 'join', snap: null }); }
  }
  raw(msg) { if (this.tr) this.tr.send({ ...msg, id: this.id, tok: this.tok }); }
  onMsg(m) {
    if (!m) return;
    if (m.t === 's') {
      const snap = m.s; const now = Date.now();
      const off = snap.at - now;
      this.offset = this.s.heard ? this.offset * 0.7 + off * 0.3 : off;
      for (const [k, p] of this.pending) if (p.ack(snap, snap.P[this.id])) this.pending.delete(k);
      const inRoom = !!snap.P[this.id];
      this.set({ snap, lastSnap: now, heard: true, stage: inRoom ? 'in' : (this.s.stage === 'in' ? 'connecting' : this.s.stage) });
    } else if (m.t === 'pool') {
      this.pools[m.rid] = m.items;
      this.set({});
    } else if (m.t === 'no' && m.id === this.id) {
      if (m.why === 'unknown') { this.lastJoin = 0; if (this.s.stage === 'in') this.set({ stage: 'connecting' }); return; } // the host lost us: join again
      this.set({ stage: 'rejected', why: m.why });
      if (this.loop) clearInterval(this.loop);
    }
  }
  tickLoop() {
    const now = Date.now();
    if (this.s.status !== 'online') return;
    if (this.s.stage === 'connecting' && (!this.lastJoin || now - this.lastJoin > 1800)) {
      this.lastJoin = now; this.raw({ t: 'join', name: this.name, av: this.av });
    }
    if (this.s.stage === 'in') {
      // The host gathers small changes up for about a second, so give it time before asking again.
      for (const p of this.pending.values()) if (now - p.sent > 2500 && now - p.made < 25000) { p.sent = now; this.raw(p.msg); }
      if (!this.lastHb || now - this.lastHb > 9000) { this.lastHb = now; this.raw({ t: 'hb' }); }
    }
    this.set({}); // refresh "host has gone quiet" checks
  }
  /** Send something that matters, and keep re-sending until the host's snapshot shows it arrived. */
  intent(key, msg, ack) {
    this.pending.set(key, { msg, ack, sent: Date.now(), made: Date.now() });
    this.raw(msg); this.lastHb = Date.now();
  }
  quick(msg) { this.raw(msg); this.lastHb = Date.now(); }
}
const client = new Client();

function useClient() {
  const [s, set] = useState(client.s);
  useEffect(() => client.sub(set), []);
  return s;
}

// ---------- join ----------
const REJECT = {
  full: 'This game is full. Ask your teacher to let you in.',
  locked: 'This game is locked. Ask your teacher to let you in.',
  removed: 'The host removed you from this game.',
  over: 'This game has finished.',
  paper: 'This game is being played on paper. Look at the big screen.',
};

function AvatarBuilder({ value, onChange }) {
  const parts = parseAvatar(value);
  const step = (i, d) => { const p = parts.slice(); p[i] = (p[i] + d + AV_PARTS[i].n) % AV_PARTS[i].n; onChange(avatarString(p)); };
  return html`<div class="builder">
    <div class="builder-face"><${Avatar} spec=${value} cls="av-xl" /></div>
    <div class="builder-rows">
      ${AV_PARTS.map((part, i) => html`<div class="builder-row">
        <button type="button" class="btn-mini" onClick=${() => step(i, -1)} aria-label=${'Previous ' + part.label}><${Icon} name="back" /></button>
        <span>${part.label}</span>
        <button type="button" class="btn-mini flip" onClick=${() => step(i, 1)} aria-label=${'Next ' + part.label}><${Icon} name="back" /></button>
      </div>`)}
    </div>
    <button type="button" class="btn btn-ghost" onClick=${() => onChange(randomAvatar())}><${Icon} name="shuffle" /> Surprise me</button>
  </div>`;
}

function Join({ s }) {
  const q = new URLSearchParams(location.search);
  const [code, setCode] = useState(cleanCode(q.get('code') || ''));
  const [name, setName] = useState(client.saved.name || '');
  const [av, setAv] = useState(client.saved.av || randomAvatar());
  const [err, setErr] = useState('');
  const submit = (e) => {
    e.preventDefault();
    if (code.length !== 4) return setErr('Type the 4 letters from the big screen.');
    if (!name.trim()) return setErr('Type a nickname.');
    setErr('');
    client.connect(code, name.trim(), av);
  };
  return html`<form class="join" onSubmit=${submit}>
    <h1 class="logo-sm">Maths Game Show</h1>
    <label class="field">
      <span>Game code</span>
      <input class="code-input" value=${code} onInput=${(e) => setCode(cleanCode(e.target.value))} maxlength="4" autocapitalize="characters" autocomplete="off" spellcheck="false" inputmode="text" placeholder="ABCD" aria-label="Game code" />
    </label>
    <label class="field">
      <span>Nickname</span>
      <div class="name-row">
        <input value=${name} onInput=${(e) => setName(e.target.value.slice(0, 16))} maxlength="16" autocomplete="off" placeholder="Your nickname" aria-label="Nickname" />
        <button type="button" class="btn-mini" onClick=${() => setName(sillyName())} aria-label="Give me a random nickname"><${Icon} name="dice" /></button>
      </div>
    </label>
    <${AvatarBuilder} value=${av} onChange=${setAv} />
    ${err ? html`<p class="form-err" role="alert">${err}</p>` : null}
    <button class="btn btn-go btn-big" type="submit">Join the game</button>
  </form>`;
}

function Connecting({ s }) {
  const waited = Date.now() - client.startedAt;
  const failed = s.status === 'failed' || (waited > 9000 && s.status !== 'online');
  const slow = waited > 9000 && !s.heard;
  return html`<div class="center-msg">
    <div class="spinner" aria-hidden="true"></div>
    <h2>${failed ? 'Cannot reach the game server' : slow ? `Looking for game ${s.code}` : 'Joining'}</h2>
    ${failed ? html`<p>Check the wifi, then try again. If it keeps happening, tell your teacher.</p>` : null}
    ${slow && !failed ? html`<p>No game found with that code yet. Check the letters on the big screen.</p>` : null}
    ${(slow || failed) ? html`<button class="btn" onClick=${() => client.leave()}>Change the code</button>` : null}
  </div>`;
}

// ---------- shared bits ----------
function TopBar({ me, snap, right }) {
  const team = snap.teams && me.t !== null && snap.teams.find((t) => t.id === me.t);
  return html`<header class="p-top" style=${team ? `--team:${team.c}` : ''}>
    <${Avatar} spec=${me.a} cls="av-sm" />
    <div class="p-who"><b>${me.n}</b>${team ? html`<small>${team.n}</small>` : null}</div>
    <div class="p-score">${right || html`<b>${fmtNum(me.s)}</b><small>points</small>`}</div>
  </header>`;
}

function TimeBar({ start, end }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 200); return () => clearInterval(id); }, []);
  const now = client.hostNow();
  const frac = clamp((end - now) / Math.max(1, end - start), 0, 1);
  const left = Math.ceil((end - now) / 1000);
  return html`<div class=${'timebar' + (left <= 5 ? ' urgent' : '')}><i style=${`transform:scaleX(${frac})`}></i></div>`;
}

const EMOTES = ['👋', '😂', '🎉', '😱', '🔥', '❤️'];
function Emotes() {
  const last = useRef(0);
  const send = (e) => { const now = Date.now(); if (now - last.current < 700) return; last.current = now; client.quick({ t: 'emo', e }); buzz(10); };
  return html`<div class="emotes" role="group" aria-label="Send a reaction to the big screen">
    ${EMOTES.map((e) => html`<button type="button" onClick=${() => send(e)}>${e}</button>`)}
  </div>`;
}

function Keypad({ onSubmit, disabled, whole = false, hint = 'Type your answer' }) {
  const [v, setV] = useState('');
  const max = whole ? 4 : 12;
  const press = (k) => { if (!k) return; buzz(8); setV((cur) => (k === 'del' ? cur.slice(0, -1) : cur.length < max ? cur + k : cur)); };
  const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', whole ? '' : '.', '0', 'del'];
  return html`<div class="keypad">
    <div class="keypad-screen" aria-live="polite">${v || html`<span class="ghost">${hint}</span>`}</div>
    <div class="keypad-keys">
      ${keys.map((k) => (k ? html`<button type="button" class=${'key' + (k === 'del' ? ' key-del' : '')} onClick=${() => press(k)} aria-label=${k === 'del' ? 'Delete' : k}>${k === 'del' ? '⌫' : k}</button>` : html`<span class="key key-gap" aria-hidden="true"></span>`))}
    </div>
    <div class=${'keypad-extra' + (whole ? ' only-go' : '')}>
      ${whole ? null : html`<button type="button" class="key key-sm" onClick=${() => press('-')} aria-label="Minus">−</button>
      <button type="button" class="key key-sm" onClick=${() => press('/')} aria-label="Fraction bar">/</button>`}
      <button type="button" class="btn btn-go keypad-go" disabled=${!v || disabled} onClick=${() => onSubmit(v)}>Lock it in</button>
    </div>
  </div>`;
}

function TextAnswer({ onSubmit, disabled }) {
  const [v, setV] = useState('');
  return html`<form class="text-answer" onSubmit=${(e) => { e.preventDefault(); if (v.trim()) onSubmit(v.trim()); }}>
    <input value=${v} onInput=${(e) => setV(e.target.value.slice(0, 40))} placeholder="Type your answer" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Your answer" />
    <button class="btn btn-go btn-big" disabled=${!v.trim() || disabled}>Lock it in</button>
  </form>`;
}

const qSize = (text) => { const n = String(text).length; return n > 90 ? ' q-xs' : n > 40 ? ' q-sm' : n > 18 ? ' q-md' : ''; };

function Options({ q, hide = [], onPick, picked, reveal }) {
  const long = q.opts.some((o) => String(o).length > 14);
  return html`<div class=${'opts' + (long ? ' opts-long' : '') + (q.opts.length === 2 ? ' opts-2' : '')}>
    ${q.opts.map((o, i) => {
      const gone = hide.includes(i);
      let cls = 'opt ' + ANSWER_STYLES[i].cls;
      if (gone) cls += ' gone';
      if (picked === i) cls += ' picked';
      if (reveal) cls += i === reveal.ci ? ' right' : ' dim';
      return html`<button type="button" class=${cls} disabled=${gone || picked !== undefined || !!reveal} onClick=${() => onPick(i)}>
        <${Shape} i=${i} /><${MathText} text=${o} />
      </button>`;
    })}
  </div>`;
}

function PowerBar({ me, r }) {
  const pu = me.x.pu || {};
  const items = [];
  if (r.ty !== 'wager') {
    if (pu.double > 0 || me.x.dbl) items.push({ k: 'double', n: pu.double, on: !!me.x.dbl });
    if ((pu.fifty > 0 || me.x.hide) && r.q && r.q.type === 'mc' && r.q.opts.length > 2) items.push({ k: 'fifty', n: pu.fifty, on: !!me.x.hide });
  }
  if (pu.shield > 0) items.push({ k: 'shield', n: pu.shield, passive: true });
  if (!items.length) return null;
  const use = (k) => { buzz(15); client.intent('pu:' + r.qk + k, { t: 'pu', k }, (s, m) => !m || (k === 'double' ? m.x.dbl : m.x.hide) || !s.r || s.r.qk !== r.qk || s.r.ph !== 'ask'); };
  return html`<div class="powers">
    ${items.map((it) => html`<button type="button" class=${'power' + (it.on ? ' on' : '') + (it.passive ? ' passive' : '')} disabled=${it.on || it.passive} onClick=${() => use(it.k)} title=${POWERUP_INFO[it.k].how}>
      <${Icon} name=${it.k} /> <span>${it.on ? POWERUP_INFO[it.k].name + ' on' : POWERUP_INFO[it.k].name}</span>${!it.on && it.n > 1 ? html`<b>×${it.n}</b>` : null}
    </button>`)}
  </div>`;
}

// ---------- questions everyone answers together ----------
function SyncRound({ snap, me }) {
  const r = snap.r; const x = me.x;
  const [localAns, setLocalAns] = useState(null); // {qk, v}
  const answered = x.aq === r.qk || (localAns && localAns.qk === r.qk);
  const myV = x.aq === r.qk ? x.av : localAns && localAns.qk === r.qk ? localAns.v : undefined;
  const answer = (v) => {
    if (answered) return;
    buzz(25); setLocalAns({ qk: r.qk, v });
    client.intent('ans:' + r.qk, { t: 'ans', qk: r.qk, v }, (s, m) => !m || m.x.aq === r.qk || !s.r || s.r.qk !== r.qk || s.r.ph !== 'ask');
  };
  const info = ROUND_INFO[r.ty];

  if (r.ph === 'intro') return html`<div class="p-card p-intro"><small>Round ${snap.ri + 1}</small><h2>${info.name}</h2><p>${info.how}</p></div>`;
  if (r.ph === 'wager') return html`<${Wager} snap=${snap} me=${me} />`;
  if (r.ph === 'pick' || r.ph === 'drop') return html`<${DoorsTurn} snap=${snap} me=${me} />`;
  if (r.ph === 'go') return r.ty === 'clock' ? html`<${ClockGo} key=${r.id + ':' + r.step} snap=${snap} me=${me} />` : html`<${JarGo} key=${r.id + ':' + r.step} snap=${snap} me=${me} />`;
  if (r.ph === 'res') return html`<${NearResult} key=${r.id + ':' + r.step} snap=${snap} me=${me} />`;
  if (r.ph === 'outro' && r.ty === 'doors') return html`<${Standing} snap=${snap} me=${me} note=${me.x.al ? `You survived the trap doors: +${fmtNum(r.bonusPts || 0)}` : ''} />`;
  if (r.ph === 'ask' && r.q) {
    if (answered) return html`<div class="p-card p-locked">
      <div class="result-face wait"><${Avatar} spec=${me.a} cls="av-xl bob" /><${Icon} name="lock" /></div>
      <h2>Locked in</h2>
      <p>${r.q.type === 'mc' && myV !== null && myV !== undefined ? html`You chose <b><${MathText} text=${r.q.opts[myV]} /></b>` : myV ? html`You said <b>${myV}</b>` : ''}</p>
      <p class="muted">Waiting for everyone else</p>
    </div>`;
    return html`<div class="p-ask">
      <${TimeBar} start=${r.t.askStart} end=${r.t.askEnd} />
      <${MathText} tag="h2" cls=${'p-q' + qSize(r.q.text)} text=${r.q.text} />
      ${x.wg ? html`<p class="risk">You are risking <b>${fmtNum(x.wg.amt)}</b></p>` : null}
      ${r.q.type === 'mc' ? html`<${Options} q=${r.q} hide=${x.hide || []} onPick=${answer} />`
        : r.q.numeric ? html`<${Keypad} key=${r.qk} onSubmit=${answer} />` : html`<${TextAnswer} key=${r.qk} onSubmit=${answer} />`}
      <${PowerBar} me=${me} r=${r} />
    </div>`;
  }
  if (r.ph === 'reveal' && r.rv) return html`<${Result} snap=${snap} me=${me} />`;
  if (r.ph === 'bonus' && r.bonus === 'dip') return html`<${Dip} snap=${snap} me=${me} />`;
  if (r.ph === 'bonus' && r.bonus === 'wheel') return html`<${WheelTurn} snap=${snap} me=${me} />`;
  if (r.ph === 'outro') return html`<${Standing} snap=${snap} me=${me} />`;
  return html`<div class="p-card"><p class="muted">Look at the big screen</p></div>`;
}

function Result({ snap, me }) {
  const r = snap.r; const x = me.x;
  const ok = !!x.ok; const none = x.av === null || x.av === undefined;
  useEffect(() => { if (ok) { buzz([30, 40, 30]); burst({ x: 0.5, y: 0.35, count: 40, power: 0.7 }); } else buzz(80); }, [r.qk]);
  const pts = x.pts || 0;
  return html`<div class=${'p-card p-result ' + (ok ? 'is-right' : 'is-wrong')}>
    <div class=${'result-face ' + (ok ? 'ok' : 'no')}><${Avatar} spec=${me.a} cls="av-xl" /><${Icon} name=${ok ? 'check' : 'cross'} /></div>
    <h2>${ok ? 'Correct' : none ? 'Out of time' : 'Not this time'}</h2>
    ${pts ? html`<p class="pts">${pts > 0 ? '+' : '−'}${fmtNum(Math.abs(pts))}</p>` : null}
    ${!ok ? html`<p>The answer was <b><${MathText} text=${r.rv.ans} /></b></p>` : null}
    ${ok && me.k >= 2 ? html`<p class="streak"><${Icon} name="fire" /> ${me.k} in a row</p>` : null}
    ${x.dbl && ok ? html`<p class="muted">Double power-up used</p>` : null}
    <${Emotes} />
  </div>`;
}

function Dip({ snap, me }) {
  const r = snap.r; const x = me.x;
  const [picked, setPicked] = useState(null);
  const mine = x.dip && x.dip.qk === r.qk ? x.dip : null;
  const sel = mine ? mine.i : picked && picked.qk === r.qk ? picked.i : null;
  const pick = (i) => {
    if (sel !== null) return;
    buzz(25); setPicked({ qk: r.qk, i });
    client.intent('dip:' + r.qk, { t: 'dip', qk: r.qk, i }, (s, m) => !m || (m.x.dip && m.x.dip.qk === r.qk) || !s.r || s.r.qk !== r.qk || s.r.bonus !== 'dip');
  };
  useEffect(() => { if (mine) { buzz([20, 30, 60]); if (mine.prize.k === 'pts' && mine.prize.amt >= 200) burst({ x: 0.5, y: 0.5, count: 50, shape: 'coin' }); } }, [!!mine]);
  const colors = ['#ff5a5f', '#3d8bff', '#2fbf71'];
  return html`<div class="p-card p-dip">
    <h2>${mine ? 'You got' : x.ok ? 'Pick a mystery box' : 'Second chance: pick a box'}</h2>
    <div class="boxes">
      ${[0, 1, 2].map((i) => html`<button type="button" class=${'boxbtn' + (sel === i ? ' sel' : '') + (sel !== null && sel !== i ? ' fade' : '')} disabled=${sel !== null} onClick=${() => pick(i)} aria-label=${'Box ' + (i + 1)}>
        <${MysteryBox} color=${colors[i]} open=${!!mine && sel === i} />
      </button>`)}
    </div>
    ${mine ? html`<p class="prize">${mine.prize.k === 'pts' ? html`<${Icon} name="coin" />` : html`<${Icon} name=${mine.prize.pu} />`} ${PRIZE_TEXT(mine.prize)}${mine.prize.k === 'pu' ? ' power-up' : ' points'}</p>
      ${mine.prize.k === 'pu' ? html`<p class="muted">${POWERUP_INFO[mine.prize.pu].how}</p>` : null}` : sel !== null ? html`<p class="muted">Opening</p>` : null}
  </div>`;
}

function WheelTurn({ snap, me }) {
  const r = snap.r; const w = r.wheel; const sp = snap.P[w.sp];
  const iAmSpinner = w.sp === client.id;
  const spin = () => { buzz(40); client.intent('spin:' + r.qk, { t: 'spin' }, (s) => !s.r || !s.r.wheel || s.r.wheel.st !== 'wait' || s.r.qk !== r.qk); };
  if (w.st === 'wait') return html`<div class="p-card p-wheel">
    ${iAmSpinner ? html`<h2>You are the spinner</h2><button class="btn btn-go btn-huge pulse" onClick=${spin}>Spin</button><p class="muted">Tap before the time runs out</p>`
      : html`<h2>${sp ? sp.n : 'The wheel'} is about to spin</h2><p class="muted">Watch the big screen</p>`}
  </div>`;
  if (w.st === 'spin') return html`<div class="p-card p-wheel"><div class="spinner big" aria-hidden="true"></div><h2>Spinning</h2></div>`;
  const wedge = WHEEL_WEDGES[w.w]; const gain = me.x.gain;
  return html`<div class="p-card p-wheel">
    <small>The wheel says</small>
    <h2 class="wedge" style=${`--c:${wedge.color}`}>${wedge.label}</h2>
    <p>${wedge.sub}</p>
    ${typeof gain === 'number' ? html`<p class="pts">${gain >= 0 ? '+' : '−'}${fmtNum(Math.abs(gain))}</p>` : typeof gain === 'string' ? html`<p class="prize"><${Icon} name=${gain} /> ${POWERUP_INFO[gain].name} power-up</p>` : html`<p class="muted">Nothing for you this spin</p>`}
  </div>`;
}

function Wager({ snap, me }) {
  const r = snap.r; const x = me.x;
  const [local, setLocal] = useState(null);
  const chosen = x.wg ? x.wg.pct : local;
  const stake = (pct) => Math.max(100, round10(me.s * pct / 100));
  const choose = (pct) => {
    buzz(25); setLocal(pct);
    client.intent('wg:' + r.id, { t: 'wager', pct }, (s, m) => !m || (m.x.wg && m.x.wg.pct === pct) || !s.r || s.r.ph !== 'wager');
  };
  const labels = { 10: 'Play it safe', 25: 'A little risk', 50: 'Half of it', 100: 'All in' };
  return html`<div class="p-card p-wager">
    <${TimeBar} start=${r.t.wagerStart} end=${r.t.phaseEnd} />
    <h2>Double or nothing</h2>
    <p>You have <b>${fmtNum(me.s)}</b> points. Right answer: win your bet. Wrong answer: lose it.</p>
    <div class="wagers">
      ${[10, 25, 50, 100].map((pct) => html`<button type="button" class=${'wager w' + pct + (chosen === pct ? ' sel' : '')} onClick=${() => choose(pct)}>
        <b>${fmtNum(stake(pct))}</b><span>${labels[pct]}</span>
      </button>`)}
    </div>
    <p class="muted">${chosen ? 'You can change your mind until the question appears' : 'Choose before the timer runs out'}</p>
  </div>`;
}

function DoorsTurn({ snap, me }) {
  const r = snap.r; const x = me.x;
  const [local, setLocal] = useState(null); // {k, v}
  const [open, setOpen] = useState(false);
  const drop = r.ph === 'drop';
  useEffect(() => { setOpen(false); if (!drop) return undefined; const id = setTimeout(() => setOpen(true), 1500); return () => clearTimeout(id); }, [drop, r.step]);
  const mine = x.dr && x.dr.k === r.step ? x.dr.v : local && local.k === r.step ? local.v : null;
  const fellNow = drop && x.fell;
  const wasAlive = x.al || fellNow;
  useEffect(() => { if (open && drop) { if (fellNow) buzz(300); else if (wasAlive) { buzz([30, 40, 30]); burst({ x: 0.5, y: 0.4, count: 40, power: 0.7 }); } } }, [open]);
  const choose = (v) => {
    buzz(25); setLocal({ k: r.step, v });
    client.intent('door:' + r.id + ':' + r.step, { t: 'door', k: r.step, v }, (s, m) => !m || (m.x.dr && m.x.dr.k === r.step && m.x.dr.v === v) || !s.r || s.r.ph !== 'pick' || s.r.step !== r.step);
  };
  if (drop) {
    if (!open) return html`<div class="p-card p-doors"><div class="spinner big" aria-hidden="true"></div><h2>The trap is behind</h2></div>`;
    const dr = x.dr || {};
    if (wasAlive) return html`<div class=${'p-card p-doors p-result ' + (fellNow ? 'is-wrong' : 'is-right')}>
      <div class="one-door"><${Door} i=${r.trap} state=${r.jam ? '' : 'trap'} /></div>
      <h2>${r.jam ? 'The trap jammed. Safe' : fellNow ? 'You fell through the trap' : 'Safe'}</h2>
      ${!fellNow && dr.pts ? html`<p class="pts">+${fmtNum(dr.pts)}</p>` : null}
      ${fellNow ? html`<p>You are a ghost now. Next door, you help choose the trap.</p>` : html`<p class="muted">${r.nAlive} still standing</p>`}
    </div>`;
    return html`<div class="p-card p-doors">
      <div class="one-door"><${Door} i=${r.trap} state=${r.jam ? '' : 'trap'} /></div>
      <h2>${dr.caught ? `Your trap caught ${dr.caught}` : r.jam ? 'The trap jammed' : `The trap was door ${r.trap + 1}`}</h2>
      ${dr.pts ? html`<p class="pts sm">+${fmtNum(dr.pts)}</p>` : html`<p class="muted">${r.caught ? `${r.caught} fell` : 'Nobody fell'}</p>`}
    </div>`;
  }
  const ghost = !x.al;
  return html`<div class=${'p-card p-doors' + (ghost ? ' ghost' : '')}>
    <${TimeBar} start=${r.t.pickStart} end=${r.t.phaseEnd} />
    <small>Door ${r.step} of ${r.steps}</small>
    <h2>${ghost ? 'You are a ghost. Where should the trap go?' : mine === null ? 'Pick a door' : `Door ${mine + 1}. Fingers crossed`}</h2>
    <div class="boxes doors">
      ${[0, 1, 2].map((i) => html`<button type="button" class=${'boxbtn still' + (mine === i ? ' sel' : '') + (mine !== null && mine !== i ? ' fade' : '')} onClick=${() => choose(i)} aria-label=${'Door ' + (i + 1)} aria-pressed=${mine === i}><${Door} i=${i} /></button>`)}
    </div>
    <p class="muted">${ghost ? 'Most votes wins. You score if your trap catches someone.' : 'One door is a trap. You can change your mind until time runs out.'}</p>
  </div>`;
}

function Standing({ snap, me, note }) {
  const all = Object.entries(snap.P).map(([id, p]) => ({ id, ...p })).sort((a, b) => b.s - a.s);
  const idx = all.findIndex((p) => p.id === client.id);
  const above = idx > 0 ? all[idx - 1] : null;
  const team = snap.teams && snap.teams.find((t) => t.id === me.t);
  return html`<div class="p-card p-standing">
    ${team ? html`<small>${team.n} are ${ordinal(team.r)}</small>` : null}
    <h2>${me.r === 1 ? 'You are in the lead' : `You are ${ordinal(me.r)}`}</h2>
    <p class="pts">${fmtNum(me.s)}</p>
    ${note ? html`<p class="award">${note}</p>` : null}
    ${above && above.s > me.s ? html`<p class="muted">${fmtNum(above.s - me.s)} behind ${above.n}</p>` : null}
    <${Emotes} />
  </div>`;
}

// ---------- no-question games: stop the clock, how many ----------
const NEAR_WORDS = ['Bullseye', 'So close', 'Close', 'Not far off', 'A long way off'];
const nearAck = (r) => (s, m) => !m || (m.x.ng && m.x.ng.k === r.step) || !s.r || s.r.id !== r.id || s.r.ph !== 'go' || s.r.step !== r.step;

function ClockGo({ snap, me }) {
  const r = snap.r;
  // This device's own start line. Every pupil is timed against their own screen, so a slow connection costs nobody anything.
  const start = useRef(null);
  if (!start.current || start.current.goAt !== r.t.goAt) start.current = { goAt: r.t.goAt, at: performance.now() + (r.t.goAt - client.hostNow()) };
  const [, tick] = useState(0);
  const [stopped, setStopped] = useState(false);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 40); return () => clearInterval(id); }, []);
  const el = performance.now() - start.current.at;
  const done = stopped || (me.x.ng && me.x.ng.k === r.step);
  const stop = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const ms = Math.round(performance.now() - start.current.at);
    if (done || ms < 0 || snap.paused) return;
    buzz(60); setStopped(true);
    client.intent('near:' + r.id + ':' + r.step, { t: 'near', k: r.step, v: ms }, nearAck(r));
  };
  const face = el < 0 ? String(Math.min(3, Math.ceil(-el / 1000))) : el < 2000 ? fmtSecs(el) : '?';
  if (done) return html`<div class="p-card p-near">
    <div class="p-watch"><${Stopwatch} face="?" mode="stopped" /></div>
    <h2>Stopped</h2><p class="muted">Eyes on the board to see how close you were</p>
  </div>`;
  return html`<div class="p-card p-near">
    <p class="near-goal">Stop at <b>${fmtSecs(r.near.target)}</b></p>
    <div class="p-watch"><${Stopwatch} face=${face} /></div>
    <button type="button" class=${'stop-btn' + (el >= 0 ? ' live' : '')} disabled=${el < 0} onPointerDown=${stop} onKeyDown=${(e) => { if (e.key === ' ' || e.key === 'Enter') stop(e); }}>${el < 0 ? 'Get ready' : 'STOP'}</button>
    <p class="muted">${el < 0 ? 'Your clock hides after two seconds' : el < 2000 ? 'Keep counting' : 'Count in your head'}</p>
  </div>`;
}

function JarGo({ snap, me }) {
  const r = snap.r;
  const [, tick] = useState(0);
  const [sent, setSent] = useState(null);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 200); return () => clearInterval(id); }, []);
  const now = client.hostNow();
  const done = sent !== null || (me.x.ng && me.x.ng.k === r.step);
  const submit = (txt) => {
    const v = parseInt(String(txt).replace(/[^0-9]/g, ''), 10);
    if (done || !Number.isFinite(v)) return;
    buzz(25); setSent(v);
    client.intent('near:' + r.id + ':' + r.step, { t: 'near', k: r.step, v }, nearAck(r));
  };
  if (done) return html`<div class="p-card p-locked">
    <div class="result-face wait"><${Avatar} spec=${me.a} cls="av-xl bob" /><${Icon} name="lock" /></div>
    <h2>Locked in</h2>${sent !== null ? html`<p>You said <b>${sent}</b></p>` : null}
    <p class="muted">Waiting for everyone else</p>
  </div>`;
  if (now < r.t.hideAt) return html`<div class="p-card p-near">
    <div class="look-up"><${Icon} name="dots" /></div>
    <h2>Eyes on the board</h2>
    <p class="muted">How many spots can you see? They will not be there for long.</p>
  </div>`;
  return html`<div class="p-ask">
    <${TimeBar} start=${r.t.hideAt} end=${r.t.phaseEnd} />
    <h2 class="p-q">How many were there?</h2>
    <${Keypad} whole=${true} hint="Your best estimate" onSubmit=${submit} />
  </div>`;
}

function NearResult({ snap, me }) {
  const r = snap.r; const ng = me.x.ng && me.x.ng.k === r.step ? me.x.ng : null;
  const clock = r.ty === 'clock'; const target = r.near ? r.near.target : 0;
  const good = ng && ng.band <= 2;
  useEffect(() => { if (ng && (ng.top || ng.band <= 1)) { buzz([30, 40, 30, 40, 60]); burst({ x: 0.5, y: 0.35, count: ng.top ? 90 : 45, power: 0.8 }); } else buzz(60); }, []);
  if (!ng) return html`<div class="p-card p-result is-wrong">
    <h2>${clock ? 'You did not stop the clock' : 'No guess that time'}</h2>
    <p>${clock ? html`The target was <b>${fmtSecs(target)}</b> seconds` : html`There were <b>${target}</b>`}</p>
    <${Emotes} />
  </div>`;
  const diff = ng.v - target;
  return html`<div class=${'p-card p-result p-near-res ' + (good ? 'is-right' : 'is-far')}>
    ${ng.top ? html`<p class="award"><${Icon} name="star" /> Closest in the class</p>` : null}
    <h2>${NEAR_WORDS[ng.band]}</h2>
    <p class="near-mine">${clock ? fmtSecs(ng.v) : ng.v}</p>
    <p>${clock
      ? (ng.err < 10 ? 'Right on the target' : html`<b>${fmtSecs(ng.err)}</b> seconds ${diff > 0 ? 'late' : 'early'}. The target was ${fmtSecs(target)}`)
      : (ng.err === 0 ? 'Spot on' : html`There were <b>${target}</b>. You were ${ng.err} ${diff > 0 ? 'over' : 'under'}`)}</p>
    <p class="pts">+${fmtNum(ng.pts)}</p>
    <${Emotes} />
  </div>`;
}

// ---------- rounds played at your own speed ----------
function useSolo(snap, me) {
  const r = snap.r;
  const pool = client.pools[r.id];
  const order = useMemo(() => (pool ? shuffle(pool.map((_, i) => i), makeRng(hashStr(client.id + ':' + r.id))) : []), [!!pool, r.id]);
  const [st, setSt] = useState({ rid: r.id, n: 0, seq: me.x.seq || 0, stage: 'q', out: null, wrongAns: '' });
  useEffect(() => { if (st.rid !== r.id) setSt({ rid: r.id, n: 0, seq: me.x.seq || 0, stage: 'q', out: null, wrongAns: '' }); }, [r.id]);
  useEffect(() => { if (!pool && r.pool) { client.quick({ t: 'need' }); const id = setInterval(() => client.quick({ t: 'need' }), 2500); return () => clearInterval(id); } }, [!!pool, r.id]);
  const q = useMemo(() => {
    if (!pool || !order.length) return null;
    const row = pool[order[st.n % order.length]];
    const ans = deobf(row[2]);
    if (row[0] === 1) {
      const opts = shuffle([ans, ...row[3].slice(0, 3)], makeRng(hashStr(client.id + r.id + st.n)));
      return { type: 'mc', text: row[1], opts, ci: opts.indexOf(ans), ans };
    }
    return { type: 'open', text: row[1], opts: [], ans, numeric: isNumericAnswer(ans) };
  }, [!!pool, st.n, r.id]);
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (ms, fn) => timers.current.push(setTimeout(fn, ms));
  const nextQ = () => setSt((s) => ({ ...s, n: s.n + 1, stage: 'q', out: null }));
  const answer = (v) => {
    if (st.stage !== 'q' || !q) return;
    const ok = q.type === 'mc' ? v === q.ci : isCorrectOpen(v, q.ans);
    const seq = st.seq + 1;
    if (ok) { buzz(25); setSt((s) => ({ ...s, seq, stage: 'act' })); }
    else {
      buzz(80);
      client.intent('solo:' + r.id + ':' + seq, { t: 'miss', rid: r.id, seq }, (s, m) => !m || (m.x.seq || 0) >= seq || !s.r || s.r.id !== r.id || s.r.ph !== 'run');
      setSt((s) => ({ ...s, seq, stage: 'wrong', wrongAns: String(q.ans).split(';')[0] }));
      later(2000, nextQ);
    }
  };
  /** Send the follow-up action for a right answer (open a chest, hit the boss, fire the rocket). */
  const act = (msg) => {
    const seq = st.seq;
    client.intent('solo:' + r.id + ':' + seq, { ...msg, rid: r.id, seq }, (s, m) => !m || (m.x.seq || 0) >= seq || !s.r || s.r.id !== r.id || s.r.ph !== 'run');
    setSt((s) => ({ ...s, stage: 'wait', sent: Date.now(), pickI: msg.i }));
  };
  // When the host confirms, show what happened, then move on.
  const out = me.x.out;
  useEffect(() => {
    if (st.stage === 'wait' && out && out.seq === st.seq) {
      setSt((s) => ({ ...s, stage: 'out', out }));
      later(r.ty === 'boss' ? 1000 : 1700, nextQ);
    }
  }, [st.stage, out && out.seq]);
  // If the host never answers (connection blip), carry on rather than freezing.
  useEffect(() => { if (st.stage === 'wait') { const id = setTimeout(nextQ, 6000); return () => clearTimeout(id); } }, [st.stage, st.seq]);
  return { st, q, answer, act, ready: !!pool };
}

function SoloRound({ snap, me }) {
  const r = snap.r; const info = ROUND_INFO[r.ty];
  const solo = useSolo(snap, me);
  const note = me.x.note; const [toast, setToast] = useState(null);
  useEffect(() => { if (note) { setToast(note); buzz([40, 40, 40]); const id = setTimeout(() => setToast(null), 3200); return () => clearTimeout(id); } }, [note && note.id]);

  if (r.ph === 'intro') return html`<div class="p-card p-intro"><small>Round ${snap.ri + 1}</small><h2>${info.name}</h2><p>${info.how}</p><p class="muted">Get ready</p></div>`;
  if (r.ph === 'outro' || r.ph === 'won') return html`<${SoloOutro} snap=${snap} me=${me} />`;
  const { st, q, answer, act, ready } = solo;
  if (!ready || !q) return html`<div class="p-card"><div class="spinner" aria-hidden="true"></div><p class="muted">Get ready</p></div>`;

  let body;
  if (st.stage === 'q') body = html`<${MathText} tag="h2" cls=${'p-q' + qSize(q.text)} text=${q.text} />
    ${q.type === 'mc' ? html`<${Options} key=${st.n} q=${q} onPick=${answer} />` : q.numeric ? html`<${Keypad} key=${st.n} onSubmit=${answer} />` : html`<${TextAnswer} key=${st.n} onSubmit=${answer} />`}`;
  else if (st.stage === 'wrong') body = html`<div class="p-card p-result is-wrong slim"><div class="result-badge"><${Icon} name="cross" /></div><h2>Not quite</h2><p>The answer was <b><${MathText} text=${st.wrongAns} /></b></p></div>`;
  else if (r.ty === 'goldrush') body = html`<${ChestPick} st=${st} act=${act} />`;
  else if (r.ty === 'boss') body = html`<${BossCharge} st=${st} act=${act} weak=${r.weak} />`;
  else if (r.ty === 'rocket') body = html`<${RocketBoost} st=${st} act=${act} me=${me} r=${r} />`;

  return html`<div class=${'p-solo solo-' + r.ty}>
    <${TimeBar} start=${r.t.runStart} end=${r.t.runEnd} />
    <${SoloStatus} snap=${snap} me=${me} />
    ${body}
    ${toast ? html`<div class="toast" role="status">${toast.k === 'stolen' ? html`<${Icon} name="bandit" /> ${toast.by} pinched ${fmtNum(toast.amt)} of your gold` : html`<${Icon} name="shield" /> Your shield blocked ${toast.by}`}</div>` : null}
  </div>`;
}

function SoloStatus({ snap, me }) {
  const r = snap.r; const x = me.x;
  if (r.ty === 'goldrush') return html`<div class="solo-status"><${Icon} name="coin" /> <b>${fmtNum(x.g || 0)}</b> gold this round ${x.pu && x.pu.shield ? html`<span class="tag"><${Icon} name="shield" /> ×${x.pu.shield}</span>` : null}</div>`;
  if (r.ty === 'boss') { const f = clamp(r.hp / r.hp0, 0, 1); return html`<div class="solo-status col"><div class="hpbar"><i style=${`transform:scaleX(${f})`}></i></div><small>Number Cruncher: ${fmtNum(r.hp)} health left. Your damage: <b>${fmtNum(x.d || 0)}</b></small></div>`; }
  if (r.ty === 'rocket') { const h = Math.min(x.h || 0, r.goal); return html`<div class="solo-status col"><div class="track"><i style=${`transform:scaleX(${h / r.goal})`}></i></div><small>${(x.h || 0) >= r.goal ? 'You are on the moon. Keep collecting moon rocks' : `${h} of ${r.goal} to the moon`}</small></div>`; }
  return null;
}

function ChestPick({ st, act }) {
  const out = st.stage === 'out' ? st.out : null;
  const good = out && ['gold', 'jackpot', 'double', 'steal', 'blocked', 'shield', 'saved'].includes(out.k);
  useEffect(() => { if (out) { buzz(out.k === 'bandit' ? 120 : [20, 30, 50]); if (out.k === 'jackpot' || out.k === 'double') burst({ x: 0.5, y: 0.5, count: 60, shape: 'coin' }); } }, [!!out]);
  const sel = st.stage === 'act' ? null : st.pickI ?? null;
  return html`<div class="p-card p-chests">
    <h2>${out ? chestText(out) : st.stage === 'wait' ? 'Opening' : 'Correct. Pick a chest'}</h2>
    <div class="boxes">
      ${[0, 1, 2].map((i) => html`<button type="button" class=${'boxbtn' + (sel === i ? ' sel' : '') + (sel !== null && sel !== i ? ' fade' : '') + (st.stage === 'wait' && sel === i ? ' wobble' : '')} disabled=${st.stage !== 'act'} onClick=${() => { buzz(25); act({ t: 'chest', i }); }} aria-label=${'Chest ' + (i + 1)}>
        <${Chest} open=${!!out && sel === i} kind=${out && sel === i ? out.k : ''} />
      </button>`)}
    </div>
    ${out ? html`<p class=${'prize ' + (good ? 'good' : 'bad')}><${Icon} name=${out.k === 'bandit' || out.k === 'saved' ? 'bandit' : out.k === 'shield' || out.k === 'blocked' ? 'shield' : 'coin'} /> ${out.k === 'bandit' ? '−' + fmtNum(out.amt) : out.amt ? '+' + fmtNum(out.amt) : ''}</p>` : null}
  </div>`;
}

function BossCharge({ st, act, weak }) {
  const [taps, setTaps] = useState(0);
  const sent = useRef(false); const tapsRef = useRef(0);
  const WINDOW = 2300;
  useEffect(() => {
    if (st.stage !== 'act') return undefined;
    sent.current = false; tapsRef.current = 0; setTaps(0);
    const id = setTimeout(() => { if (!sent.current) { sent.current = true; const n = tapsRef.current; act({ t: 'hit', pw: n >= 14 ? 3 : n >= 6 ? 2 : 1 }); } }, WINDOW);
    return () => clearTimeout(id);
  }, [st.stage, st.seq]);
  const tap = () => { if (st.stage !== 'act') return; tapsRef.current++; setTaps(tapsRef.current); buzz(6); };
  const level = taps >= 14 ? 3 : taps >= 6 ? 2 : 1;
  if (st.stage === 'out' && st.out) return html`<div class="p-card p-boss"><h2 class="dmg">−${st.out.amt}</h2><p>${st.out.amt >= 30 ? 'Massive hit' : st.out.amt >= 20 ? 'Solid hit' : 'Hit'}</p><p class="pts sm">+${fmtNum(st.out.pts)}</p></div>`;
  if (st.stage === 'wait') return html`<div class="p-card p-boss"><h2>Attack launched</h2></div>`;
  return html`<div class="p-card p-boss">
    <h2>Correct. Charge your attack</h2>
    <button type="button" class=${'charge lv' + level} onPointerDown=${(e) => { e.preventDefault(); tap(); }} aria-label="Tap fast to charge">
      <i style=${`transform:scaleY(${clamp(taps / 14, 0.05, 1)})`}></i>
      <span>Tap fast</span>
    </button>
    <p class="muted">${weak ? 'The Cruncher is weakening. Hits do extra damage' : 'More taps, bigger hit'}</p>
  </div>`;
}

function RocketBoost({ st, act, me, r }) {
  const out = st.stage === 'out' ? st.out : null;
  useEffect(() => { if (out) { buzz(out.k === 'stall' ? 120 : [20, 30, 50]); if (out.k === 'landed') burst({ x: 0.5, y: 0.4, count: 80 }); } }, [!!out]);
  if (out) {
    const txt = { steady: 'Up 1', turbo: 'Turbo. Up 3', stall: 'The engine stalled', landed: `You landed on the moon ${ordinal(out.place)}`, rock: 'A moon rock' }[out.k] || '';
    return html`<div class=${'p-card p-rocket ' + (out.k === 'stall' ? 'is-wrong' : 'is-right')}><h2>${txt}</h2>${out.pts ? html`<p class="pts sm">+${fmtNum(out.pts)}</p>` : null}</div>`;
  }
  if (st.stage === 'wait') return html`<div class="p-card p-rocket"><div class="mini-rocket fly"><${Rocket} /></div><h2>Firing</h2></div>`;
  const onMoon = (me.x.h || 0) >= r.goal;
  return html`<div class="p-card p-rocket">
    <h2>Correct. ${onMoon ? 'Grab a moon rock' : 'Fire your rocket'}</h2>
    ${onMoon ? html`<button type="button" class="btn btn-go btn-big" onClick=${() => act({ t: 'boost', risky: false })}>Collect</button>`
      : html`<div class="boosts">
        <button type="button" class="boost steady" onClick=${() => { buzz(20); act({ t: 'boost', risky: false }); }}><b>Steady</b><span>Up 1 for certain</span></button>
        <button type="button" class="boost turbo" onClick=${() => { buzz(20); act({ t: 'boost', risky: true }); }}><b>Turbo</b><span>Up 3, or stall</span></button>
      </div>`}
  </div>`;
}

function SoloOutro({ snap, me }) {
  const r = snap.r; const x = me.x;
  let line = null;
  if (r.ty === 'goldrush') line = html`<p>You collected <b>${fmtNum(x.g || 0)}</b> gold</p>`;
  if (r.ty === 'boss') line = html`<p>${r.won ? 'The Number Cruncher is beaten' : 'The Number Cruncher got away'}. You did <b>${fmtNum(x.d || 0)}</b> damage${r.bonusPts ? html`. Everyone gets <b>+${fmtNum(r.bonusPts)}</b>` : ''}</p>`;
  if (r.ty === 'rocket') line = html`<p>${(x.h || 0) >= r.goal ? 'You made it to the moon' : `You climbed ${x.h || 0} of ${r.goal}`}</p>`;
  return html`<div class="p-card p-standing">
    <small>${ROUND_INFO[r.ty].name}</small>
    <h2>${me.r === 1 ? 'You are in the lead' : `You are ${ordinal(me.r)}`}</h2>
    <p class="pts">${fmtNum(me.s)}</p>
    ${line}
    <${Emotes} />
  </div>`;
}

// ---------- start and finish ----------
function Lobby({ snap, me }) {
  const [edit, setEdit] = useState(false);
  const [av, setAv] = useState(me.a);
  const save = () => { setEdit(false); client.av = av; client.saved = { ...client.saved, av }; savePlayer(client.saved); client.intent('upd', { t: 'upd', av }, (s, m) => !m || m.a === av || s.ph !== 'lobby'); };
  const team = snap.teams && snap.teams.find((t) => t.id === me.t);
  if (edit) return html`<div class="p-card"><${AvatarBuilder} value=${av} onChange=${setAv} /><button class="btn btn-go btn-big" onClick=${save}>Done</button></div>`;
  return html`<div class="p-card p-lobby">
    <button type="button" class="lobby-av" onClick=${() => { client.quick({ t: 'emo', e: 'jump' }); buzz(15); }} aria-label="Make your character jump on the big screen"><${Avatar} spec=${me.a} cls="av-xl bob" /></button>
    <h2>You are in, ${me.n}</h2>
    ${team ? html`<p class="team-pill" style=${`--team:${team.c}`}>${team.n}</p>` : null}
    <p class="muted">Can you see yourself on the big screen? Tap your character to make it jump.</p>
    <${Emotes} />
    <button class="btn btn-ghost" onClick=${() => { setAv(me.a); setEdit(true); }}>Change my character</button>
  </div>`;
}

function Podium({ snap, me }) {
  const step = snap.pod ? snap.pod.step : 0;
  const n = Object.keys(snap.P).length;
  const team = snap.teams && snap.teams.find((t) => t.id === me.t);
  const award = (snap.aw || []).find((a) => a.pid === client.id);
  // The last thing a pupil sees should not be "30th out of 30": the lower half get their points and answers, not a place.
  const topHalf = me.r <= Math.max(3, Math.ceil(n / 2));
  useEffect(() => { if (step >= 3 && (me.r <= 3 || (team && team.r === 1))) burst({ x: 0.5, y: 0.3, count: 120 }); }, [step >= 3]);
  if (step < 3) return html`<div class="p-card p-intro"><h2>That is the show</h2><p>Eyes on the big screen for the results</p></div>`;
  return html`<div class="p-card p-final">
    ${team ? html`<small>${team.n} finished ${ordinal(team.r)}</small>` : null}
    <${Avatar} spec=${me.a} cls="av-xl" />
    <h2>${me.r === 1 ? 'You won' : topHalf ? `You finished ${ordinal(me.r)}` : 'Well played'}</h2>
    ${topHalf ? html`<p class="muted">out of ${n} players</p>` : null}
    <p class="pts">${fmtNum(me.s)}</p>
    ${me.st ? html`<p>${me.st.right} right answers. Best streak: ${me.st.best}</p>` : null}
    ${step >= 4 && award ? html`<p class="award"><${Icon} name="star" /> ${award.name}: ${award.text}</p>` : null}
  </div>`;
}

function Game({ s }) {
  const snap = s.snap; const me = snap.P[client.id];
  const quiet = Date.now() - s.lastSnap > 10000;
  let body;
  if (snap.ph === 'lobby') body = html`<${Lobby} snap=${snap} me=${me} />`;
  else if (snap.ph === 'podium' || snap.ph === 'ended') body = html`<${Podium} snap=${snap} me=${me} />`;
  else if (snap.r && snap.r.kd === 'solo') body = html`<${SoloRound} key=${snap.r.id} snap=${snap} me=${me} />`;
  else if (snap.r) body = html`<${SyncRound} key=${snap.r.id} snap=${snap} me=${me} />`;
  else body = html`<div class="p-card"><p class="muted">Look at the big screen</p></div>`;
  return html`<div class="p-app">
    <${TopBar} me=${me} snap=${snap} />
    <main class="p-main">${body}</main>
    ${snap.paused ? html`<div class="overlay"><div class="p-card"><h2>Paused</h2><p class="muted">Your teacher has paused the show</p></div></div>` : null}
    ${(quiet || s.status !== 'online') && !snap.paused ? html`<div class="overlay"><div class="p-card"><div class="spinner" aria-hidden="true"></div><h2>${s.status !== 'online' ? 'Reconnecting' : 'Waiting for the host'}</h2><p class="muted">Hold tight. You have not lost your points.</p></div></div>` : null}
  </div>`;
}

function App() {
  const s = useClient();
  useEffect(() => {
    // Came back after a refresh? Rejoin the same game without asking again.
    const q = new URLSearchParams(location.search);
    const code = cleanCode(q.get('code') || '');
    const sv = client.saved;
    if (sv.last && sv.name && (!code || code === sv.last) && sv.ids && sv.ids[sv.last] && Date.now() - sv.ids[sv.last].at < 2 * 60 * 60 * 1000) client.connect(sv.last, sv.name, sv.av || randomAvatar());
  }, []);
  if (s.stage === 'join') return html`<${Join} s=${s} />`;
  if (s.stage === 'rejected') return html`<div class="center-msg"><h2>${REJECT[s.why] || 'You cannot join this game.'}</h2><button class="btn" onClick=${() => client.leave()}>Back</button></div>`;
  if (s.stage === 'connecting' || !s.snap || !s.snap.P[client.id]) return html`<${Connecting} s=${s} />`;
  return html`<${Game} s=${s} />`;
}

if (transportKind() === 'local') document.documentElement.dataset.local = '1';
render(html`<${App} />`, document.getElementById('app'));
// Handy for tests and for debugging on a pupil's device.
window.__client = client;
