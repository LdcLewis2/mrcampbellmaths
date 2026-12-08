// The host screen: goes on the projector and runs the show.
import { html, render, useState, useEffect, useRef, useMemo, Avatar, MathText, Shape, Icon, TimerRing, MysteryBox, Chest, Boss, Rocket, Wheel, wheelAngle, Door, DOOR_COLORS,
  ANSWER_STYLES, PRIZE_TEXT, chestText, useFullscreen, qrSvg, useNow, Stopwatch, SpotField, fmtSecs } from './ui.js';
import { Game, ROUND_INFO, WHEEL_WEDGES, POWERUP_INFO } from './game.js';
import { createTransport, transportKind, pingServer } from './transport.js';
import { saveHost, loadHost, clearHost } from './store.js';
import { CONFIG } from './config.js';
import { fmtClock, fmtNum, ordinal, clamp, sum } from './util.js';
import * as audio from './audio.js';
import { addBots, stepBots } from './bots.js';
import { burst, rain, shake, centerOf } from './fx.js';

const LAUNCH_KEY = 'mgs.launch.v1';

// ---------- controller: engine + network + saving ----------
class Ctl {
  constructor(game, speed = 1) {
    this.game = game; this.fns = new Set(); this.status = game.isPaper ? 'paper' : 'connecting';
    this.speed = speed; this.lastSent = 0; this.sendTimer = null; this.sendAt = 0; this.sentKey = ''; this.saveTimer = null;
    if (!game.isPaper) {
      this.tr = createTransport({ code: game.s.code, role: 'host' });
      this.tr.onStatus((st) => { this.status = st; if (st === 'online') this.broadcast(); this.notify(); });
      this.tr.onMessage((m) => { game.handle(m); this.flush(); });
      pingServer();
    }
    game.subscribe(() => { this.queueBroadcast(); this.queueSave(); this.notify(); });
    // The clock runs in a worker so the show keeps going if this tab is in the background
    // (browsers slow down ordinary timers in hidden tabs).
    this.jobs = [];
    const onTick = () => {
      game.tick(); this.flush();
      for (const job of this.jobs) job();
      if (!this.tr) return;
      // Ordinary timers are held back in a hidden tab, so the worker's tick also sends anything that is due.
      if (this.sendAt) this.sendDue();
      // Nothing has changed for a while: say "still here" so pupils know the host is alive.
      else if (Date.now() - this.lastSent > 4000 / this.speed) this.broadcast();
    };
    try {
      const src = 'setInterval(() => postMessage(0), 200);';
      this.worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      this.worker.onmessage = onTick;
      this.worker.onerror = () => { this.worker = null; this.tick = setInterval(onTick, 200); };
    } catch (e) { this.tick = setInterval(onTick, 200); }
    addEventListener('beforeunload', () => saveHost(game.toJSON()));
  }
  sub(fn) { this.fns.add(fn); return () => this.fns.delete(fn); }
  notify() { this.fns.forEach((f) => f()); }
  flush() { const out = this.game.outbox.splice(0); if (this.tr) for (const m of out) this.tr.send(m); }
  /** The parts of the show that every pupil's screen depends on. When one changes, tell them quickly. */
  stageKey() {
    const s = this.game.s; const r = s.round; const w = r && r.wheel;
    return [s.phase, s.paused ? 1 : 0, s.locked ? 1 : 0, s.podium ? s.podium.step : '', r ? [r.id, r.ph, r.qk, r.bonus, r.step, r.won ? 1 : 0, r.assist > 1 ? 1 : 0, w ? w.st + ':' + w.sp : ''].join(',') : ''].join('|');
  }
  /**
   * Send the state to pupils soon, but not too often: every copy of every message counts
   * against the free server's monthly allowance, and each update goes to every pupil.
   * Big moments (a new question, time up, the reveal) go out fast. Small changes
   * (someone answered, a score moved) are gathered up and sent together: twice a second
   * for a small group, about once a second for a full class.
   */
  queueBroadcast() {
    if (!this.tr) return;
    const urgent = this.stageKey() !== this.sentKey;
    const players = Object.keys(this.game.s.players).length;
    // 30ms a player keeps the class total near 33 deliveries a second however big the class is.
    const gap = (urgent ? 200 : Math.max(500, players * 30)) / this.speed;
    const at = Math.max(Date.now(), this.lastSent + gap);
    if (this.sendAt && at >= this.sendAt) return;
    this.sendAt = at;
    clearTimeout(this.sendTimer);
    this.sendTimer = setTimeout(() => this.sendDue(), Math.max(0, at - Date.now()));
  }
  sendDue() { if (this.sendAt && Date.now() >= this.sendAt - 5) this.broadcast(); }
  broadcast() {
    if (!this.tr) return;
    clearTimeout(this.sendTimer); this.sendTimer = null; this.sendAt = 0;
    this.lastSent = Date.now(); this.sentKey = this.stageKey();
    this.tr.send({ t: 's', s: this.game.snapshot() }); this.flush();
  }
  queueSave() { if (this.saveTimer) return; this.saveTimer = setTimeout(() => { this.saveTimer = null; saveHost(this.game.toJSON()); }, 1200); }
}

function useCtl(ctl) {
  const [, set] = useState(0);
  useEffect(() => ctl.sub(() => set((n) => n + 1)), [ctl]);
  useEffect(() => { const id = setInterval(() => set((n) => n + 1), 250); return () => clearInterval(id); }, []);
}
function useEvents(game, fn) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => game.onEvent((type, data) => ref.current(type, data)), [game]);
}

function joinInfo(game) {
  const u = new URL('../play/', location.href);
  const shown = (u.host + u.pathname).replace(/\/$/, '').replace(/^www\./, '');
  u.searchParams.set('code', game.s.code);
  if (transportKind() === 'local') u.searchParams.set('t', 'local');
  return { shown, href: u.href };
}

// ---------- sound that follows the show ----------
function useShowSound(game) {
  const s = game.s; const r = s.round;
  let song = null;
  if (s.phase === 'lobby') song = 'lobby';
  else if (s.phase === 'podium') song = s.podium.step >= 3 ? 'lobby' : null;
  else if (r && !s.paused) {
    if (r.kind === 'solo' && r.ph === 'run') song = r.type === 'boss' ? 'boss' : 'rush';
    else if (r.ph === 'ask' || r.ph === 'wager') song = r.type === 'wager' ? 'final' : 'think';
    else if (r.ph === 'pick') song = 'final';
    else if (r.ph === 'go' && r.type === 'jar') song = 'think'; // stop the clock is played in silence: that is the fun of it
  }
  useEffect(() => { audio.music(song); }, [song]);
  const left = r && r.ph === 'ask' ? Math.ceil((r.t.askEnd - game.now()) / 1000) : 99;
  const urgent = left <= 5 && left > 0 && !s.paused;
  useEffect(() => { audio.musicUrgent(urgent); }, [urgent]);
  useEffect(() => { if (urgent && !(game.isPaper && r.timeUp)) audio.sfx('tock'); }, [urgent ? left : 0]);
  useEvents(game, (type, d) => {
    switch (type) {
      case 'join': audio.sfx('join'); break;
      case 'start': audio.sfx('whoosh'); break;
      case 'round': audio.sfx('round'); audio.say(ROUND_INFO[d.type].name); break;
      case 'ask': audio.sfx('ask'); break;
      case 'answer': audio.sfx('lock'); break;
      case 'timeup': audio.sfx('timeup'); break;
      case 'reveal': audio.sfx('reveal'); break;
      case 'marked': audio.sfx(d.nRight ? 'correct' : 'wrong'); break;
      case 'prize': audio.sfx(d.prize.k === 'pu' ? 'powerup' : d.prize.amt >= 300 ? 'jackpot' : 'coin'); break;
      case 'chest': audio.sfx({ gold: 'coin', jackpot: 'jackpot', double: 'jackpot', steal: 'steal', blocked: 'shield', bandit: 'bandit', saved: 'shield', shield: 'shield', empty: 'pop' }[d.out.k] || 'chest'); break;
      case 'bosshit': audio.sfx(d.dmg >= 30 || d.n > 2 ? 'bighit' : 'hit'); break;
      case 'bossweak': audio.sfx('roar'); break;
      case 'bossdown': audio.sfx('bossdown'); break;
      case 'landed': audio.sfx('landed'); break;
      case 'spin': audio.sfx('whoosh'); break;
      case 'phase': if (d.ph === 'pick' || d.ph === 'go') audio.sfx('ask'); break;
      case 'near': audio.sfx('suspense'); setTimeout(() => audio.sfx(d.bull ? 'jackpot' : d.n ? 'correct' : 'wrong'), 2600); break;
      case 'drop': audio.sfx('suspense'); setTimeout(() => audio.sfx(d.n ? 'fall' : 'safe'), 1500); break;
      case 'wheel': audio.sfx('wheelstop'); break;
      case 'scores': audio.sfx('whoosh'); break;
      case 'podium': audio.sfx('drumroll'); break;
      case 'podiumstep': if (d.step === 3) audio.sfx('fanfare'); else if (d.step < 3) audio.sfx('correct'); else audio.sfx('whoosh'); break;
      case 'emote': if (d.e !== 'jump') audio.sfx('pop'); break;
      default: break;
    }
  });
}

// ---------- pieces used by several views ----------
function Bulbs() { return html`<div class="bulbs" aria-hidden="true"><i class="b-top"></i><i class="b-bot"></i><i class="b-left"></i><i class="b-right"></i></div>`; }

function teamOf(game, p) { return game.isTeams ? game.s.teams[p.team] : null; }

function PlayerChip({ game, p, extra, cls = '' }) {
  const t = teamOf(game, p);
  return html`<span class=${'chip ' + cls} style=${t ? `--team:${t.color}` : p.color ? `--team:${p.color}` : ''}>
    <${Avatar} spec=${p.av} cls="av-xs" /><b>${p.name}</b>${extra || null}
  </span>`;
}

/** Pick a type size that fits the amount of text, so long questions never run off the screen. */
function fit(len, steps) { for (const [max, size] of steps) if (len <= max) return size; return steps[steps.length - 1][1]; }

function QuestionCard({ q, small }) {
  const len = String(q.text).length;
  const size = small ? fit(len, [[18, 2.3], [40, 1.8], [80, 1.4], [999, 1.15]]) : fit(len, [[12, 4.6], [24, 3.6], [45, 3], [80, 2.4], [130, 2], [999, 1.6]]);
  return html`<div class=${'q-card' + (small ? ' small' : '') + (len > 45 ? ' long' : '')} style=${`font-size:${size}rem`}><${MathText} text=${q.text} /></div>`;
}

function HostOptions({ q, rv, tight }) {
  if (q.type !== 'mc') return null;
  const max = rv && rv.counts.length ? Math.max(1, ...rv.counts) : 1;
  const longest = Math.max(...q.opts.map((o) => String(o).length));
  const size = fit(longest, [[10, 2.1], [18, 1.7], [32, 1.4], [60, 1.2], [999, 1.05]]) * (tight ? 0.9 : 1);
  return html`<div class=${'h-opts n' + q.opts.length + (longest > 32 ? ' wordy' : '')} style=${`font-size:${size.toFixed(2)}rem`}>
    ${q.opts.map((o, i) => html`<div class=${'h-opt ' + ANSWER_STYLES[i].cls + (rv ? (i === rv.ci ? ' right' : ' dim') : '')}>
      <${Shape} i=${i} /><${MathText} text=${o} />
      ${rv && rv.counts.length ? html`<span class="count"><i style=${`transform:scaleX(${rv.counts[i] / max})`}></i><b>${rv.counts[i]}</b></span>` : null}
      ${rv && i === rv.ci ? html`<${Icon} name="check" cls="tick" />` : null}
    </div>`)}
  </div>`;
}

/** A ranked list that slides rows into place as the order changes. */
function Board({ rows, max = 5, unit = '', cls = '' }) {
  const shown = rows.slice(0, max);
  const top = Math.max(1, ...shown.map((r) => r.v));
  return html`<div class=${'board ' + cls} style=${`--rows:${shown.length}`}>
    ${shown.slice().sort((a, b) => (a.id < b.id ? -1 : 1)).map((r) => {
      const i = shown.indexOf(r);
      return html`<div class=${'board-row' + (i === 0 ? ' first' : '')} key=${r.id} style=${`transform:translateY(${i * 100}%);${r.color ? `--team:${r.color}` : ''}`}>
        <span class="pos">${r.rank || i + 1}</span>
        ${r.av ? html`<${Avatar} spec=${r.av} cls="av-sm" />` : html`<span class="swatch"></span>`}
        <span class="nm">${r.name}${r.sub ? html`<small>${r.sub}</small>` : null}</span>
        <span class="bar"><i style=${`transform:scaleX(${clamp(r.v / top, 0.02, 1)})`}></i></span>
        <span class="val">${fmtNum(r.v)}${unit}</span>
        ${r.move > 0 ? html`<span class="move up">▲${r.move}</span>` : null}
      </div>`;
    })}
  </div>`;
}

function overallRows(game) {
  const s = game.s;
  const prev = s.history.length > 1 ? s.history[s.history.length - 2].ranks : null;
  if (game.isTeams) return game.teamStandings().map((t) => ({ id: 't' + t.id, name: t.name, v: t.score, rank: t.rank, color: t.color, sub: `${t.size} players` }));
  return game.list().slice().sort((a, b) => b.score - a.score).map((p) => ({
    id: p.id, name: p.name, av: p.av, v: p.score, rank: p.rank, color: p.color,
    move: prev && prev[p.id] ? prev[p.id] - p.rank : 0,
  }));
}

// ---------- lobby ----------
function Lobby({ game, ctl }) {
  const s = game.s; const players = game.list();
  const join = useMemo(() => joinInfo(game), [s.code]);
  const qr = useMemo(() => qrSvg(join.href), [join.href]);
  const [sel, setSel] = useState(null);
  const [jump, setJump] = useState({});
  useEvents(game, (type, d) => {
    if (type !== 'emote') return;
    if (d.e === 'jump') { setJump((j) => ({ ...j, [d.pid]: Date.now() })); return; }
    floatEmote(d.e, document.querySelector(`[data-pid="${d.pid}"]`));
  });
  const start = () => { audio.unlockAudio(); game.start(); };
  const practice = transportKind() === 'local';
  const bad = ctl.status === 'failed' || ctl.status === 'offline';
  const tile = (p) => html`<button type="button" class=${'tile' + (sel === p.id ? ' sel' : '') + (jump[p.id] && Date.now() - jump[p.id] < 700 ? ' jump' : '')} data-pid=${p.id} key=${p.id} onClick=${() => setSel(sel === p.id ? null : p.id)}>
    <${Avatar} spec=${p.av} cls="av-md" /><b>${p.name}</b>
    ${sel === p.id ? html`<span class="tile-x" role="button" onClick=${(e) => { e.stopPropagation(); game.kick(p.id); setSel(null); }}>Remove</span>` : null}
  </button>`;
  return html`<div class="lobby">
    <section class="join-card">
      ${practice ? html`<p class="practice">Practice show: only this computer can join</p>` : null}
      <p class="join-step">On your device, go to</p>
      <p class="join-url" style=${`font-size:${Math.min(1.75, 17.5 / (join.shown.length * 0.56)).toFixed(2)}rem`}>${join.shown}</p>
      <p class="join-step">then type this code</p>
      <div class="code-tiles" aria-label=${'Game code ' + s.code.split('').join(' ')}>${s.code.split('').map((c) => html`<span>${c}</span>`)}</div>
      ${qr ? html`<div class="qr" dangerouslySetInnerHTML=${{ __html: qr }} />` : null}
    </section>
    <section class="crowd-wrap">
      <h2 class="crowd-h">${players.length === 0 ? 'Waiting for players' : players.length === 1 ? '1 player is in' : `${players.length} players are in`}${players.length && s.cfg.maxPlayers < CONFIG.maxPlayers ? html`<small> of ${s.cfg.maxPlayers}</small>` : null}</h2>
      ${bad ? html`<p class="warn" role="alert">Cannot reach the live game server, so devices will not be able to join. Check the internet connection on this computer. You can still run a paper show from the setup page.</p>` : null}
      ${game.isTeams
        ? html`<div class="team-cols">${s.teams.map((t) => html`<div class="team-col" style=${`--team:${t.color}`}><h3>${t.name}</h3><div class="crowd">${players.filter((p) => p.team === t.id).map(tile)}</div></div>`)}</div>`
        : html`<div class=${'crowd' + (players.length > 27 ? ' n4' : players.length > 18 ? ' n3' : players.length > 10 ? ' n2' : '')}>${players.map(tile)}</div>`}
      ${players.length ? html`<p class="hint">Tap a name to remove a player.</p>` : null}
    </section>
    <section class="lobby-go">
      <button class="btn btn-go btn-huge" disabled=${!players.length} onClick=${start}>Start the show</button>
      <label class="check"><input type="checkbox" checked=${s.locked} onChange=${(e) => game.setLocked(e.target.checked)} /> Lock the room</label>
      ${transportKind() === 'local' ? html`<a class="btn btn-ghost" href=${join.href} target="_blank" rel="noopener">Join as a pupil in a new tab</a>
        <button type="button" class="btn btn-ghost" onClick=${() => window.__addBots && window.__addBots(4)}>Add 4 robot players</button>` : null}
    </section>
  </div>`;
}

function PaperLobby({ game }) {
  const s = game.s; const players = game.list();
  const start = () => { audio.unlockAudio(); game.start(); };
  return html`<div class="paper-lobby">
    <h1 class="big-title">Paper show</h1>
    ${game.isSelf
      ? html`<p class="lead">Everyone keeps their own score on their answer sheet. Questions appear here. Write your answer, then mark it when the answer is revealed.</p>
        <p class="hint">No sheets? Any paper works: number the answers and keep a running total.</p>`
      : html`<p class="lead">Write your answers on your sheet. Scores are kept on this screen.</p>
        <div class="paper-names">${players.map((p) => html`<label class="name-edit" style=${`--team:${p.color}`}><${Avatar} spec=${p.av} cls="av-sm" /><input value=${p.name} maxlength="16" onChange=${(e) => game.rename(p.id, e.target.value)} aria-label="Name" /></label>`)}</div>`}
    <button class="btn btn-go btn-huge" onClick=${start}>Start the show</button>
  </div>`;
}

function floatEmote(e, anchor) {
  const el = document.createElement('span');
  el.className = 'float-emote'; el.textContent = e;
  const c = anchor ? centerOf(anchor) : { x: 0.1 + Math.random() * 0.8, y: 0.92 };
  el.style.left = c.x * 100 + '%'; el.style.top = c.y * 100 + '%';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

// ---------- round views ----------
function RoundArt({ type }) {
  if (type === 'goldrush' || type === 'chests') return html`<div class="intro-art"><${Chest} open=${true} kind="jackpot" /></div>`;
  if (type === 'boss') return html`<div class="intro-art"><${Boss} stage=${1} /></div>`;
  if (type === 'rocket') return html`<div class="intro-art tilt"><${Rocket} /></div>`;
  if (type === 'wheel') return html`<div class="intro-art slow-spin"><${Wheel} /></div>`;
  if (type === 'doors') return html`<div class="intro-art doors3"><${Door} i=${0} /><${Door} i=${1} state="trap" /><${Door} i=${2} /></div>`;
  if (type === 'clock') return html`<div class="intro-art watch"><${Stopwatch} face="?" /></div>`;
  if (type === 'jar') return html`<div class="intro-art spots"><${SpotField} jar=${{ mode: 'scatter', n: 23, seed: 7 }} /></div>`;
  if (type === 'wager') return html`<div class="intro-art dice2"><${Icon} name="dice" /><${Icon} name="dice" /></div>`;
  return html`<div class="intro-art"><${MysteryBox} /></div>`;
}

function Intro({ game }) {
  const s = game.s; const r = s.round; const info = ROUND_INFO[r.type];
  const final = r.type === 'wager';
  return html`<div class=${'intro t-' + r.type}>
    <${RoundArt} type=${r.type} />
    <div class="intro-txt">
      <p class="intro-n">${final ? 'The final round' : `Round ${s.ri + 1}`}</p>
      <h1 class="big-title">${info.name}</h1>
      <p class="lead">${game.isPaper ? info.paperHow || info.how : info.how}</p>
    </div>
  </div>`;
}

function Ask({ game }) {
  const r = game.s.round; const now = game.s.paused || game.now();
  const left = (r.t.askEnd - now) / 1000; const total = (r.t.askEnd - r.t.askStart) / 1000;
  const on = game.online();
  const inList = game.list().filter((p) => p.a && p.a.qk === r.qk).sort((a, b) => a.a.at - b.a.at);
  const na = inList.length;
  return html`<div class="ask">
    <aside class="ask-side">
      <${TimerRing} left=${left} total=${total} />
      ${game.isPaper ? (r.timeUp ? html`<p class="pens">Pens down</p>` : null)
        : html`<div class="answers-in"><b>${na}</b><span>of ${on.length} answered</span></div>`}
    </aside>
    <div class="ask-main">
      <p class="q-n">Question ${r.qi + 1}${r.type === 'wager' ? '' : ''}</p>
      <${QuestionCard} q=${r.q} />
      ${r.q.type === 'mc' ? html`<${HostOptions} q=${r.q} />` : html`<p class="type-hint">${game.isPaper ? 'Write your answer' : 'Type your answer on your device'}</p>`}
      ${game.isPaper ? null : html`<div class=${'answered-row' + (inList.length > 22 ? ' many' : '')} aria-hidden="true">${inList.map((p) => html`<${Avatar} key=${p.id} spec=${p.av} cls="av-sm" />`)}</div>`}
    </div>
  </div>`;
}

function Mark({ game }) {
  const r = game.s.round; const players = game.list();
  const n = players.filter((p) => r.marks[p.id]).length;
  return html`<div class="mark">
    <div class="mark-q"><${QuestionCard} q=${r.q} small=${true} /><p class="answer-is">Answer: <b><${MathText} text=${r.rv.ans} /></b></p></div>
    <p class="lead">Who got it right?</p>
    <div class="mark-grid">
      ${players.map((p) => html`<button type="button" class=${'mark-btn' + (r.marks[p.id] ? ' on' : '')} style=${`--team:${p.color}`} onClick=${() => game.setCorrect(p.id, !r.marks[p.id])} aria-pressed=${!!r.marks[p.id]}>
        <${Avatar} spec=${p.av} cls="av-sm" /><b>${p.name}</b>${r.type === 'wager' && p.wg ? html`<small>risking ${fmtNum(p.wg.amt)}</small>` : null}
        <${Icon} name=${r.marks[p.id] ? 'check' : 'cross'} />
      </button>`)}
    </div>
    <div class="mark-actions">
      <button class="btn btn-ghost" onClick=${() => game.setAllCorrect(true)}>Everyone</button>
      <button class="btn btn-ghost" onClick=${() => game.setAllCorrect(false)}>No one</button>
      <button class="btn btn-go btn-big" onClick=${() => game.confirmMarks()}>Award points (${n} right)</button>
    </div>
  </div>`;
}

function Reveal({ game }) {
  const r = game.s.round; const rv = r.rv;
  const self = game.isSelf;
  return html`<div class="reveal">
    <${QuestionCard} q=${r.q} small=${true} />
    ${r.q.type === 'mc' ? html`<${HostOptions} q=${r.q} rv=${rv} />` : html`<p class="answer-big"><${MathText} text=${rv.ans} /></p>`}
    ${self
      ? html`<p class="lead self-score">${r.type === 'wager' ? 'Right? Add your bet to your score. Wrong? Take it away.' : html`Got it right? Add <b>${fmtNum(r.worth)}</b> points.`}</p>`
      : html`<p class="lead">${rv.nRight === 0 ? 'Nobody got that one' : rv.nRight === rv.nAns && rv.nAns > 1 ? 'Everyone got it' : `${rv.nRight} of ${game.list().length} got it`}</p>`}
    ${!game.isPaper && r.type === 'wager' ? html`<div class="prize-feed">${game.list().filter((p) => p.a && p.a.qk === r.qk && p.a.pts > 0).sort((a, b) => b.a.pts - a.a.pts).slice(0, 5).map((p) => html`<${PlayerChip} game=${game} p=${p} cls="pop gold" extra=${' +' + fmtNum(p.a.pts)} />`)}</div>` : null}
    ${!game.isPaper && r.q.type === 'open' && rv.typed && rv.typed.length ? html`<div class="typed">
      <span>Also typed:</span>
      ${rv.typed.map(([t, n]) => html`<button type="button" class="typed-btn" onClick=${() => game.acceptTyped(t)} title="Mark this answer as correct">${t}${n > 1 ? ` ×${n}` : ''} <${Icon} name="check" /></button>`)}
    </div>` : null}
  </div>`;
}

function DipDevices({ game }) {
  const r = game.s.round;
  const [feed, setFeed] = useState([]);
  useEvents(game, (type, d) => { if (type === 'prize') setFeed((f) => [{ id: d.pid + r.qk, pid: d.pid, prize: d.prize }, ...f].slice(0, 14)); });
  const picked = game.list().filter((p) => p.dip && p.dip.qk === r.qk).length;
  return html`<div class="dip">
    <h1 class="big-title">Mystery boxes</h1>
    <p class="lead">Pick one on your device. ${picked} of ${game.online().length} opened.</p>
    <div class="dip-row"><div class="bob d1"><${MysteryBox} color="#ff5a5f" /></div><div class="bob d2"><${MysteryBox} color="#3d8bff" /></div><div class="bob d3"><${MysteryBox} color="#2fbf71" /></div></div>
    <div class="prize-feed">${feed.map((f) => { const p = game.s.players[f.pid]; return p ? html`<span class=${'chip pop' + (f.prize.k === 'pts' && f.prize.amt >= 300 ? ' gold' : '')} key=${f.id}><${Avatar} spec=${p.av} cls="av-xs" /><b>${p.name}</b> ${PRIZE_TEXT(f.prize)}</span>` : null; })}</div>
  </div>`;
}

function DipPaper({ game }) {
  const r = game.s.round; const P = game.s.players;
  const spot = (r.spot || []).map((id) => P[id]).filter(Boolean);
  const cur = spot.find((p) => !(p.dip && p.dip.qk === r.qk));
  const done = spot.filter((p) => p.dip && p.dip.qk === r.qk);
  const colors = ['#ff5a5f', '#3d8bff', '#2fbf71'];
  return html`<div class="dip">
    <h1 class="big-title">Mystery boxes</h1>
    ${cur ? html`<p class="lead"><b style=${`color:${cur.color}`}>${cur.name}</b>, choose a box</p>
      <div class="dip-row">${[0, 1, 2].map((i) => html`<button type="button" class="boxbtn bob" onClick=${() => { game.hostDip(cur.id, i); burst({ x: 0.3 + i * 0.2, y: 0.55, count: 40, shape: 'coin' }); }} aria-label=${'Box ' + (i + 1)}><${MysteryBox} color=${colors[i]} /><span class="box-num">${i + 1}</span></button>`)}</div>`
      : html`<p class="lead">All opened</p>`}
    <div class="prize-feed">${done.map((p) => html`<span class="chip pop gold" style=${`--team:${p.color}`}><${Avatar} spec=${p.av} cls="av-xs" /><b>${p.name}</b> ${PRIZE_TEXT(p.dip.prize)}</span>`)}</div>
  </div>`;
}

function ClassBox({ game }) {
  const r = game.s.round; const colors = ['#ff5a5f', '#3d8bff', '#2fbf71'];
  return html`<div class="dip">
    <h1 class="big-title">${r.box ? (r.box.k === 'double' ? 'Double points' : `+${fmtNum(r.box.amt)} bonus`) : 'A mystery box for everyone who got it right'}</h1>
    <p class="lead">${r.box ? (r.box.k === 'double' ? `Got it right? Add another ${fmtNum(r.box.amt)}.` : `Got it right? Add ${fmtNum(r.box.amt)} more.`) : 'Which one shall we open?'}</p>
    <div class="dip-row">${[0, 1, 2].map((i) => html`<button type="button" class=${'boxbtn' + (r.box ? (r.box.i === i ? ' sel' : ' fade') : ' bob')} disabled=${!!r.box} onClick=${() => { game.hostBox(i); burst({ x: 0.3 + i * 0.2, y: 0.55, count: 50, shape: 'coin' }); }} aria-label=${'Box ' + (i + 1)}><${MysteryBox} color=${colors[i]} open=${!!r.box && r.box.i === i} /><span class="box-num">${i + 1}</span></button>`)}</div>
  </div>`;
}

function WheelView({ game }) {
  const r = game.s.round; const w = r.wheel; const P = game.s.players;
  const base = useRef(0); const [angle, setAngle] = useState(0);
  useEffect(() => {
    if (w.st === 'spin') {
      const target = base.current - (base.current % 360) + wheelAngle(w.w, w.turns || 5, w.off ?? 0.5);
      base.current = target; setAngle(target);
      // ticking that slows down with the wheel
      let t = 0; const timers = [];
      for (let i = 0; i < 34; i++) { t += 40 + i * i * 0.33 * 9; if (t < 5000) timers.push(setTimeout(() => audio.sfx('spintick'), t)); }
      return () => timers.forEach(clearTimeout);
    }
    return undefined;
  }, [w.st, r.qk]);
  useEffect(() => { if (w.st === 'done') burst({ x: 0.3, y: 0.5, count: 90 }); }, [w.st]);
  const sp = P[w.sp]; const wedge = w.w !== null ? WHEEL_WEDGES[w.w] : null;
  const gains = w.gains ? Object.entries(w.gains).filter(([, v]) => typeof v === 'number' && v > 0).sort((a, b) => b[1] - a[1]).slice(0, 4) : [];
  return html`<div class="wheel-view">
    <div class="wheel-col"><${Wheel} angle=${angle} spinning=${w.st !== 'wait'} duration=${5} /></div>
    <div class="wheel-side">
      ${w.st === 'wait' ? html`
        <h1 class="big-title">Spin to win</h1>
        ${game.isPaper ? html`<button class="btn btn-go btn-huge pulse" onClick=${() => game.hostSpin()}>Spin the wheel</button>`
          : sp ? html`<div class="spinner-card"><${Avatar} spec=${sp.av} cls="av-lg bob" /><p class="lead"><b>${sp.name}</b>, spin the wheel on your device</p></div>` : html`<p class="lead">Spinning</p>`}`
      : w.st === 'spin' ? html`<h1 class="big-title">Here it goes</h1>`
      : html`<p class="intro-n">The wheel says</p>
        <h1 class="big-title wedge-name" style=${`--c:${wedge.color}`}>${wedge.label}</h1>
        <p class="lead">${game.isSelf ? selfWheelText(wedge.k, r.worth) : wedge.sub}</p>
        <div class="prize-feed">${gains.map(([id, v]) => P[id] ? html`<span class="chip pop gold" style=${P[id].color ? `--team:${P[id].color}` : ''}><${Avatar} spec=${P[id].av} cls="av-xs" /><b>${P[id].name}</b> +${fmtNum(v)}</span>` : null)}</div>`}
    </div>
  </div>`;
}
function selfWheelText(k, worth) {
  return { double: `Right answers are worth double: add another ${fmtNum(worth)}.`, triple: `Right answers are worth triple: add another ${fmtNum(worth * 2)}.`, plus: 'Add 200 more if you got it right.', all: 'Everyone adds 100, right or wrong.' }[k] || '';
}

function ChestsPaper({ game }) {
  const r = game.s.round; const P = game.s.players;
  const cur = P[r.queue[0]]; const last = r.lastChest && P[r.lastChest.pid] ? r.lastChest : null;
  const [opened, setOpened] = useState(null);
  const open = (i) => { if (!cur) return; setOpened({ i, pid: cur.id }); game.hostChest(cur.id, i); setTimeout(() => setOpened(null), 2600); };
  const showing = opened && last && last.pid === opened.pid;
  return html`<div class="dip chests-paper">
    <h1 class="big-title">Treasure chests</h1>
    ${showing ? html`<p class="lead"><b style=${`color:${P[last.pid].color}`}>${P[last.pid].name}</b>: ${chestText(last.out, false)}</p>`
      : cur ? html`<p class="lead"><b style=${`color:${cur.color}`}>${cur.name}</b>, choose a chest</p>` : html`<p class="lead">All chests opened</p>`}
    <div class="dip-row">${[0, 1, 2].map((i) => html`<button type="button" class=${'boxbtn' + (showing ? (opened.i === i ? ' sel' : ' fade') : ' bob')} disabled=${!!showing || !cur} onClick=${() => open(i)} aria-label=${'Chest ' + (i + 1)}>
      <${Chest} open=${showing && opened.i === i} kind=${showing && opened.i === i ? last.out.k : ''} /><span class="box-num">${i + 1}</span>
    </button>`)}</div>
    <p class="hint">${r.queue.length > 1 ? `${r.queue.length - 1} more to choose after this` : ''}</p>
  </div>`;
}

function BossPaper({ game }) {
  const r = game.s.round; const stageEl = useRef(null);
  useEffect(() => { shake(stageEl.current, true); }, [r.qk]);
  const f = clamp(r.hp / r.hp0, 0, 1);
  return html`<div class="boss-view" ref=${stageEl}>
    <div class="boss-main">
      <div class="hpbar big"><i style=${`transform:scaleX(${f})`}></i><span>${fmtNum(r.hp)} / ${fmtNum(r.hp0)}</span></div>
      <div class=${'boss-fig hit' + (r.won ? ' down' : '')}><${Boss} stage=${r.won ? 3 : f < 0.34 ? 2 : f < 0.67 ? 1 : 0} /></div>
    </div>
    <div class="boss-side">
      <h1 class="big-title">${r.won ? 'Beaten' : `${r.hits.length} ${r.hits.length === 1 ? 'hit' : 'hits'}`}</h1>
      <p class="lead">${r.won ? 'The Number Cruncher is defeated. Bonus points for everyone.' : 'Every right answer does 25 damage.'}</p>
      <div class="prize-feed">${r.hits.map((h) => { const p = game.s.players[h.pid]; return p ? html`<span class="chip pop" style=${`--team:${p.color}`}><${Avatar} spec=${p.av} cls="av-xs" /><b>${p.name}</b> −${h.dmg}</span>` : null; })}</div>
    </div>
  </div>`;
}

function Doors({ game }) {
  const r = game.s.round; const P = game.s.players; const now = game.s.paused || game.now();
  const drop = r.ph === 'drop';
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(false);
    if (!drop) return undefined;
    const id = setTimeout(() => { setOpen(true); if (r.caught) shake(document.querySelector('.doors-row'), true); else burst({ x: 0.5, y: 0.5, count: 60 }); }, 1500);
    return () => clearTimeout(id);
  }, [drop, r.step]);
  const all = game.list();
  const ghosts = all.filter((p) => !r.alive.includes(p.id) && !(drop && r.fell.includes(p.id)));
  const standing = drop ? all.filter((p) => r.alive.includes(p.id) || r.fell.includes(p.id)) : all.filter((p) => r.alive.includes(p.id));
  const chosen = standing.filter((p) => p.dr && p.dr.k === r.step).length;
  const left = (r.t.phaseEnd - now) / 1000;
  let title; let lead;
  if (!drop) { title = `Door ${r.step} of ${r.steps}: choose`; lead = `${chosen} of ${standing.length} have chosen.${ghosts.length ? ` ${ghosts.length} ${ghosts.length === 1 ? 'ghost is' : 'ghosts are'} setting the trap.` : ''}`; }
  else if (!open) { title = 'The trap is behind'; lead = 'Hold on tight'; }
  else if (r.jam) { title = 'The trap jammed'; lead = 'Everyone was on it, so nobody falls. Lucky.'; }
  else if (!r.caught) { title = `Door ${r.trap + 1}. Nobody was on it`; lead = 'Everyone is safe this time.'; }
  else { title = `Door ${r.trap + 1} was the trap`; lead = `${r.caught} ${r.caught === 1 ? 'player fell' : 'players fell'}. ${r.alive.length} still standing.`; }
  return html`<div class="doors-view">
    <div class="doors-head">
      <div><h1 class="big-title">${title}</h1><p class="lead">${lead}</p></div>
      ${!drop ? html`<${TimerRing} left=${left} total=${9} cls="ring-sm" />` : null}
    </div>
    <div class="doors-row">
      ${[0, 1, 2].map((i) => {
        const here = drop ? standing.filter((p) => p.dr && p.dr.v === i) : [];
        const isTrap = open && r.trap === i;
        return html`<div class=${'door-col' + (isTrap ? (r.jam ? ' jam' : ' trap') : open ? ' safe' : '')}>
          <div class="door-box"><${Door} i=${i} state=${isTrap && !r.jam ? 'trap' : open && !isTrap ? 'safe' : ''} /></div>
          <div class="door-crowd">${here.slice(0, 12).map((p) => html`<${Avatar} key=${p.id} spec=${p.av} cls="av-sm" />`)}${here.length > 12 ? html`<b>+${here.length - 12}</b>` : null}</div>
        </div>`;
      })}
    </div>
  </div>`;
}

function DoorsOutro({ game }) {
  const r = game.s.round; const P = game.s.players;
  const winners = (r.survivors || []).map((id) => P[id]).filter(Boolean);
  return html`<div class="scores">
    <p class="intro-n">Trap doors</p>
    <h1 class="big-title">${winners.length === 0 ? 'Nobody made it' : winners.length === 1 ? `${winners[0].name} is the last one standing` : `${winners.length} survivors`}</h1>
    ${winners.length ? html`<p class="lead">+${fmtNum(r.bonusPts)} each for making it through</p>` : null}
    <div class="prize-feed big">${winners.slice(0, 14).map((p) => html`<${PlayerChip} game=${game} p=${p} cls="pop gold" />`)}</div>
    <${Board} rows=${overallRows(game)} max=${3} cls="compact" />
  </div>`;
}

// ---------- no-question games: stop the clock, how many ----------
function NearGo({ game }) {
  const r = game.s.round; const now = game.s.paused || game.now();
  useNow(100);
  const all = game.list();
  const done = all.filter((p) => p.ng && p.ng.k === r.step);
  const toGo = (r.t.goAt - now) / 1000;
  const count = toGo > 0 ? Math.min(3, Math.ceil(toGo)) : 0;
  useEffect(() => { if (count > 0) audio.sfx('tock'); else audio.sfx('whoosh'); }, [count]);
  const crowd = html`<div class=${'answered-row' + (done.length > 22 ? ' many' : '')} aria-hidden="true">${done.map((p) => html`<${Avatar} key=${p.id} spec=${p.av} cls="av-sm" />`)}</div>`;
  if (r.type === 'clock') {
    const running = toGo <= 0; const el = now - r.t.goAt;
    return html`<div class="near-view near-clock">
      <div class="near-head"><p class="intro-n">Go ${r.step} of ${r.steps}</p><h1 class="big-title">Stop your clock at <b>${fmtSecs(r.near.target)}</b> seconds</h1></div>
      <div class="near-mid">
        <div class=${'near-watch' + (running ? ' running' : '')}><${Stopwatch} face=${running ? (el < 1000 ? 'GO' : '?') : count} /></div>
        <div class="near-side">
          <p class="lead">${running ? 'Count in your head. Press STOP when you think it is time.' : 'Thumbs ready. Your stopwatch hides after two seconds.'}</p>
          <div class="answers-in wide"><b>${done.length}</b><span>of ${all.length} have stopped</span></div>
          ${crowd}
        </div>
      </div>
    </div>`;
  }
  const showing = now >= r.t.goAt && now < r.t.hideAt; const hidden = now >= r.t.hideAt;
  const left = (r.t.phaseEnd - now) / 1000;
  return html`<div class="near-view near-jar">
    <div class="near-head"><p class="intro-n">Go ${r.step} of ${r.steps}</p>
      <h1 class="big-title">${hidden ? 'How many were there?' : showing ? 'How many spots?' : html`Eyes on the board in <b>${count}</b>`}</h1></div>
    <div class="near-mid">
      <div class=${'near-field' + (showing ? ' flash' : '')}><${SpotField} jar=${r.near.jar} show=${showing} /></div>
      <div class="near-side">
        ${hidden ? html`<${TimerRing} left=${left} total=${11} cls="ring-sm" />
          <div class="answers-in wide"><b>${done.length}</b><span>of ${all.length} have guessed</span></div>${crowd}`
        : html`<p class="lead">${showing ? 'Quick. Count, group or estimate.' : 'They will only be there for a few seconds.'}</p>`}
      </div>
    </div>
  </div>`;
}

/** Everyone's go on a number line, furthest away first, closest last. */
function NearLine({ game, rows, target, range, fmt }) {
  const n = rows.length; const step = Math.min(90, 2200 / Math.max(1, n));
  const bins = {};
  const placed = rows.map((x) => {
    const off = clamp((x.v - target) / range, -1.08, 1.08);
    const bin = Math.round(off * 13); const level = bins[bin] = (bins[bin] || 0) + 1;
    return { ...x, left: 50 + off * 44, level: level - 1, out: Math.abs(off) > 1 };
  });
  const ticks = [-1, -0.5, 0, 0.5, 1];
  return html`<div class="near-line">
    <div class="near-avs">
      ${placed.map((x) => html`<span key=${x.p.id} class=${'near-av' + (x.p.ng.top ? ' top' : '') + (x.out ? ' out' : '')} style=${`left:${x.left.toFixed(1)}%;bottom:${(Math.min(x.level, 7) * 1.450).toFixed(2)}rem;animation-delay:${Math.round((n - x.p.ng.pos) * step)}ms;z-index:${40 - x.level}`}>
        <${Avatar} spec=${x.p.av} cls="av-sm" />
      </span>`)}
    </div>
    <div class="near-axis">${ticks.map((f) => html`<span class=${'near-tick' + (f === 0 ? ' mid' : '')} style=${`left:${50 + f * 44}%`}><b>${fmt(target + f * range)}</b></span>`)}</div>
  </div>`;
}

function NearRes({ game }) {
  const r = game.s.round; const P = game.s.players;
  const clock = r.type === 'clock'; const target = r.res.target;
  const rows = r.res.order.map((id) => P[id]).filter((p) => p && p.ng).map((p) => ({ p, v: p.ng.v }));
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => { setShown(true); if (rows.length) burst({ x: 0.5, y: 0.45, count: r.res.bull ? 110 : 60 }); }, 2700);
    return () => clearTimeout(id);
  }, []);
  const fmt = clock ? (v) => fmtSecs(v) : (v) => String(Math.max(0, Math.round(v)));
  // For counts the line runs to a multiple of four either side, so every label on it is a whole number.
  const range = clock ? 1500 : 4 * Math.max(1, Math.ceil(target / 8));
  const top = rows.filter((x) => x.p.ng.top);
  const away = (x) => (x.p.ng.err === 0 ? (clock ? 'dead on the target' : 'spot on') : clock ? `${fmtSecs(x.p.ng.err)} seconds away` : `${x.p.ng.err} away`);
  let lead;
  if (!rows.length) lead = clock ? 'Nobody stopped the clock that time.' : 'Nobody guessed that time.';
  else if (!shown) lead = 'Who was closest?';
  else if (top.length > 2) lead = html`<b>${top.length} players</b> tied for closest, ${away(top[0])}`;
  else lead = html`Closest: <b>${top.map((x) => x.p.name).join(' and ')}</b>, ${away(top[0])}${top[0].p.ng.band === 0 && top[0].p.ng.err ? '. A bullseye' : ''}`;
  return html`<div class=${'near-view near-res' + (clock ? ' near-clock' : ' near-jar') + (shown ? ' shown' : '')}>
    <div class="near-head">
      <p class="intro-n">Go ${r.step} of ${r.steps}</p>
      <h1 class="big-title">${clock ? html`The target was <b>${fmtSecs(target)}</b> seconds` : html`There were <b>${target}</b>${r.near.jar.mode === 'array' ? html` <small>(${r.near.jar.rows} rows of ${r.near.jar.cols})</small>` : ''}`}</h1>
      <p class="lead">${lead}</p>
    </div>
    <div class="near-mid">
      ${clock ? null : html`<div class="near-field small"><${SpotField} jar=${r.near.jar} show=${true} /></div>`}
      <${NearLine} game=${game} rows=${rows} target=${target} range=${range} fmt=${fmt} />
    </div>
    <div class="prize-feed near-top">${shown ? rows.slice(0, 5).map((x, i) => html`<${PlayerChip} game=${game} p=${x.p} cls=${'pop' + (x.p.ng.top ? ' gold' : '')} extra=${html`<i>${fmt(x.v)}</i><em>+${fmtNum(x.p.ng.pts)}</em>`} />`) : null}</div>
  </div>`;
}

function Scores({ game, title }) {
  const rows = overallRows(game);
  const r = game.s.round;
  const max = game.isPaper ? 12 : game.isTeams ? 8 : 5;
  const climber = !game.isTeams && !game.isPaper ? rows.filter((x) => x.move >= 2 && x.rank > 5).sort((a, b) => b.move - a.move)[0] : null;
  return html`<div class="scores">
    <h1 class="big-title">${title || (r && r.type === 'wager' ? (game.isSelf ? 'That is the final question' : 'Final scores are in') : game.isSelf ? 'Score check' : game.isTeams ? 'Team scores' : rows.length > max ? `Top ${max}` : 'Scores')}</h1>
    ${game.isSelf ? html`<p class="lead">${r && r.type === 'wager' ? 'Add up your final score.' : 'Add up your score so far.'}</p>` : html`<${Board} rows=${rows} max=${max} cls=${rows.length > 6 ? 'compact' : ''} />`}
    ${climber ? html`<p class="lead climber"><${Icon} name="fire" /> Biggest climber: <b>${climber.name}</b>, up ${climber.move} places to ${ordinal(climber.rank)}</p>` : null}
  </div>`;
}

function SoloHeader({ game, label }) {
  const r = game.s.round; const now = game.s.paused || game.now();
  const left = Math.max(0, (r.t.runEnd - now) / 1000);
  const frac = clamp(left / r.runSec, 0, 1);
  return html`<div class="solo-head"><h2>${label}</h2><div class=${'timebar' + (left <= 10 ? ' urgent' : '')}><i style=${`transform:scaleX(${frac})`}></i></div><b class="solo-clock">${fmtClock(left)}</b></div>`;
}

function GoldRush({ game }) {
  const r = game.s.round; const P = game.s.players;
  const [feed, setFeed] = useState([]); const n = useRef(0);
  useEvents(game, (type, d) => {
    if (type !== 'chest') return;
    const k = d.out.k; if (k === 'gold' && d.out.amt < 150 && Math.random() < 0.6) return; // keep the feed to the interesting bits
    setFeed((f) => [{ id: ++n.current, pid: d.pid, out: d.out }, ...f].slice(0, 5));
    if (k === 'jackpot') burst({ x: 0.72, y: 0.3, count: 50, shape: 'coin' });
  });
  let rows;
  if (game.isTeams) rows = game.s.teams.map((t) => { const m = game.list().filter((p) => p.team === t.id); return { id: 't' + t.id, name: t.name, color: t.color, v: m.length ? Math.round(sum(m, (p) => (p.sp ? p.sp.g : 0)) / m.length) : 0 }; }).sort((a, b) => b.v - a.v);
  else rows = game.list().map((p) => ({ id: p.id, name: p.name, av: p.av, v: p.sp ? p.sp.g : 0 })).sort((a, b) => b.v - a.v);
  return html`<div class="solo-view gold">
    <${SoloHeader} game=${game} label="Gold rush" />
    <div class="solo-cols">
      <section><h3>Gold this round</h3><${Board} rows=${rows} max=${6} cls="compact" /></section>
      <section class="feed-col"><h3>Latest</h3>
        <div class="feed">${feed.map((f) => { const p = P[f.pid]; if (!p) return null; const bad = f.out.k === 'bandit' || f.out.k === 'empty';
          return html`<div class=${'feed-row pop k-' + f.out.k} key=${f.id}><${Avatar} spec=${p.av} cls="av-sm" /><span><b>${p.name}</b> ${chestText(f.out, false)}</span><${Icon} name=${bad ? 'bandit' : f.out.k === 'steal' ? 'bandit' : f.out.k === 'shield' || f.out.k === 'blocked' || f.out.k === 'saved' ? 'shield' : 'coin'} /></div>`; })}
          ${!feed.length ? html`<p class="hint">Chests will start opening any second</p>` : null}
        </div>
      </section>
    </div>
  </div>`;
}

function BossBattle({ game }) {
  const r = game.s.round; const P = game.s.players;
  const fig = useRef(null); const [nums, setNums] = useState([]); const n = useRef(0);
  useEvents(game, (type, d) => {
    if (type === 'bosshit' && d.pid) {
      shake(fig.current, d.dmg >= 30);
      const id = ++n.current;
      setNums((a) => [...a, { id, dmg: d.dmg, x: 15 + Math.random() * 70, y: 10 + Math.random() * 55, name: P[d.pid] ? P[d.pid].name : '' }].slice(-14));
      setTimeout(() => setNums((a) => a.filter((x) => x.id !== id)), 1300);
    }
    if (type === 'bossdown') { burst({ x: 0.38, y: 0.5, count: 200, power: 1.4 }); rain(3); }
  });
  const f = clamp(r.hp / r.hp0, 0, 1);
  const stage = r.won ? 3 : f < 0.34 ? 2 : f < 0.67 ? 1 : 0;
  const rows = game.list().map((p) => ({ id: p.id, name: p.name, av: p.av, v: p.sp ? p.sp.d : 0 })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const killer = r.killer && P[r.killer];
  return html`<div class="solo-view bossb">
    ${r.ph === 'won' ? html`<div class="solo-head"><h2>The Number Cruncher is beaten</h2></div>` : html`<${SoloHeader} game=${game} label="Boss battle" />`}
    <div class="boss-view">
      <div class="boss-main">
        <div class=${'hpbar big s' + stage}><i style=${`transform:scaleX(${f})`}></i><span>${fmtNum(r.hp)} / ${fmtNum(r.hp0)}</span></div>
        <div class=${'boss-fig' + (r.won ? ' down' : '')} ref=${fig}>
          <${Boss} stage=${stage} />
          ${nums.map((x) => html`<span class=${'dmg-num' + (x.dmg >= 30 ? ' big' : '')} key=${x.id} style=${`left:${x.x}%;top:${x.y}%`}>−${x.dmg}<small>${x.name}</small></span>`)}
        </div>
      </div>
      <div class="boss-side">
        ${r.won ? html`<p class="lead">Final blow: <b>${killer ? killer.name : ''}</b></p>` : r.assist > 1 ? html`<p class="lead weak">The Cruncher is weakening. Hits do extra damage.</p>` : html`<p class="lead">${stage === 0 ? 'Answer, then tap fast to charge your attack.' : stage === 1 ? 'It is getting cross. Keep going.' : 'Nearly there. Finish it.'}</p>`}
        <h3>Top hitters</h3>
        <${Board} rows=${rows} max=${4} cls="compact" />
      </div>
    </div>
  </div>`;
}

function RocketRace({ game }) {
  const r = game.s.round;
  useEvents(game, (type, d) => { if (type === 'landed' && d.place <= 3) burst({ x: 0.5, y: 0.15, count: 70 }); });
  const all = game.list().map((p) => ({ p, h: p.sp ? p.sp.h : 0 })).sort((a, b) => b.h - a.h);
  const shown = all.slice(0, 12).sort((a, b) => (a.p.id < b.p.id ? -1 : 1));
  const landed = r.landed.map((id) => game.s.players[id]).filter(Boolean);
  return html`<div class="solo-view rocketr">
    <${SoloHeader} game=${game} label="Rocket race" />
    <div class="sky">
      <div class="moon"><span>Moon</span>${landed.slice(0, 3).map((p, i) => html`<span class="flag" key=${p.id}>${ordinal(i + 1)} ${p.name}</span>`)}</div>
      <div class="lanes" style=${`--n:${Math.max(shown.length, 1)}`}>
        ${shown.map(({ p, h }) => { const t = teamOf(game, p); const f = clamp(h / r.goal, 0, 1);
          return html`<div class="lane" key=${p.id}>
            <div class=${'ship' + (h >= r.goal ? ' landed' : '')} style=${`bottom:${f * 82}%`}>
              <${Rocket} color=${t ? t.color : '#ff5a5f'} flame=${h < r.goal} /><${Avatar} spec=${p.av} cls="av-xs pilot" />
            </div>
            <span class="lane-name">${p.name}</span>
          </div>`; })}
      </div>
      ${all.length > shown.length ? html`<p class="hint more">Showing the leading 12 of ${all.length} rockets</p>` : null}
    </div>
  </div>`;
}

function SoloOutro({ game }) {
  const r = game.s.round; const P = game.s.players;
  const names = { goldrush: 'Gold rush', boss: 'Boss battle', rocket: 'Rocket race' };
  const unit = { goldrush: ' gold', boss: ' damage', rocket: '' }[r.type];
  let headline;
  if (r.type === 'boss') headline = r.won ? `Beaten. Everyone gets +${fmtNum(r.bonusPts)}` : `It got away. +${fmtNum(r.bonusPts)} each for the damage you did`;
  else if (r.type === 'goldrush') headline = `The class found ${fmtNum(r.total)} gold`;
  else headline = r.landed.length ? `${r.landed.length} ${r.landed.length === 1 ? 'rocket' : 'rockets'} reached the moon` : 'Nobody reached the moon this time';
  const top = (r.top || []).map((t, i) => ({ id: t.id, name: P[t.id] ? P[t.id].name : '', av: P[t.id] ? P[t.id].av : '', v: t.v, rank: i + 1 })).filter((x) => x.name);
  return html`<div class="solo-outro">
    <div><p class="intro-n">${names[r.type]}</p><h1 class="big-title">${headline}</h1>
      ${top.length ? html`<h3>Stars of the round</h3><${Board} rows=${top} max=${3} unit=${r.type === 'rocket' ? '' : unit} cls="compact" />` : null}</div>
    <div><h3>${game.isTeams ? 'Team scores' : 'Overall'}</h3><${Board} rows=${overallRows(game)} max=${game.isTeams ? 8 : 5} cls="compact" /></div>
  </div>`;
}

function WagerView({ game }) {
  const r = game.s.round; const players = game.list(); const now = game.s.paused || game.now();
  const left = (r.t.phaseEnd - now) / 1000;
  const inN = players.filter((p) => p.wg).length; const allIn = players.filter((p) => p.wg && p.wg.pct === 100).length;
  useEffect(() => { if (allIn > 0) audio.sfx('allin'); }, [allIn]);
  return html`<div class=${'wager-view' + (game.isPaper ? ' one-col' : '')}>
    ${game.isPaper ? null : html`<aside class="ask-side"><${TimerRing} left=${left} total=${20} /></aside>`}
    <div class="ask-main">
      <h1 class="big-title">How much will you risk?</h1>
      ${game.isSelf ? html`<p class="lead">Write your bet next to the final question on your sheet. It can be anything up to your whole score.</p>`
      : game.isPaper ? html`<p class="lead">Each team decides. Tap their choice.</p>
        <div class="wager-grid">${players.map((p) => html`<div class="wager-row" style=${`--team:${p.color}`}><span class="nm"><${Avatar} spec=${p.av} cls="av-xs" /><b>${p.name}</b><small>${fmtNum(p.score)}</small></span>
          ${[10, 25, 50, 100].map((pct) => html`<button type="button" class=${'btn-seg' + (p.wg && p.wg.pct === pct ? ' on' : '')} onClick=${() => game.setWager(p.id, pct)}>${pct === 100 ? 'All in' : pct + '%'}</button>`)}</div>`)}</div>`
      : html`<p class="lead">Choose on your device. A right answer wins your bet. A wrong answer loses it.</p>
        <div class="wager-stats"><div><b>${inN}</b><span>of ${game.online().length} have chosen</span></div><div class=${allIn ? 'hot' : ''}><b>${allIn}</b><span>${allIn === 1 ? 'player is all in' : 'players are all in'}</span></div></div>`}
    </div>
  </div>`;
}

// ---------- the ending ----------
function Podium({ game }) {
  const s = game.s; const step = s.podium.step;
  const teams = game.isTeams;
  const rows = overallRows(game);
  useEffect(() => { if (step === 3) { rain(7); burst({ x: 0.5, y: 0.4, count: 160, power: 1.3 }); } }, [step]);
  const place = (i) => rows[i];
  const members = (row) => teams ? game.list().filter((p) => 't' + p.team === row.id).sort((a, b) => b.score - a.score).slice(0, 5) : [];
  const block = (i, show) => { const row = place(i); if (!row) return html`<div class="pod-slot"></div>`;
    return html`<div class=${'pod-slot p' + (i + 1) + (show ? ' show' : '')} style=${row.color ? `--team:${row.color}` : ''}>
      <div class="pod-who">
        ${teams ? html`<div class="pod-team">${members(row).map((p) => html`<${Avatar} spec=${p.av} cls="av-sm" />`)}</div>` : html`<${Avatar} spec=${row.av} cls=${i === 0 ? 'av-xl bob' : 'av-lg'} />`}
        <b>${row.name}</b><span>${fmtNum(row.v)}</span>
      </div>
      <div class="pod-block"><span>${i + 1}</span></div>
    </div>`; };

  if (game.isSelf) return html`<${StandUp} game=${game} />`;
  if (step <= 3) return html`<div class="podium">
    <h1 class="big-title">${step === 0 ? 'And the winners are' : step === 3 ? (teams ? `${place(0).name} win` : `${place(0).name} wins`) : 'And the winners are'}</h1>
    <div class="pod-row">${block(1, step >= 2)}${block(0, step >= 3)}${block(2, step >= 1)}</div>
  </div>`;
  if (step === 4) return html`<div class="awards">
    <h1 class="big-title">Special awards</h1>
    <div class="award-grid">${s.awards.map((a, i) => { const p = s.players[a.pid]; return p ? html`<div class="award-card pop" style=${`animation-delay:${i * 0.5}s`}>
      <${Icon} name="star" cls="award-star" /><h3>${a.name}</h3><${Avatar} spec=${p.av} cls="av-lg" /><b>${p.name}</b><p>${a.text}</p></div>` : null; })}</div>
  </div>`;
  const againHref = './';
  return html`<div class="final-board">
    <h1 class="big-title">${teams ? 'Final team scores' : 'Final scores'}</h1>
    <div class="final-cols">
      <${Board} rows=${rows} max=${teams ? 8 : 10} cls="compact" />
      ${!teams && rows.length > 10 ? html`<div class="rest">${rows.slice(10).map((x) => html`<span class="chip"><i>${x.rank}</i><${Avatar} spec=${x.av} cls="av-xs" /><b>${x.name}</b> ${fmtNum(x.v)}</span>`)}</div>` : null}
      ${teams ? html`<div class="rest"><h3>Top scorers</h3>${game.list().slice().sort((a, b) => b.score - a.score).slice(0, 8).map((p) => html`<${PlayerChip} game=${game} p=${p} extra=${' ' + fmtNum(p.score)} />`)}</div>` : null}
    </div>
    <div class="final-actions">
      <button class="btn btn-go btn-big" onClick=${() => game.playAgain()}>Play again with the same players</button>
      <a class="btn btn-ghost" href=${againHref} onClick=${() => clearHost()}>Back to setup</a>
    </div>
  </div>`;
}

/** Paper show where pupils kept their own score: find the winner by counting up. */
function StandUp({ game }) {
  const [n, setN] = useState(0);
  const steps = [0, 200, 400, 600, 800, 1000, 1250, 1500, 1750, 2000, 2500, 3000, 4000, 5000, 7500, 10000];
  return html`<div class="standup">
    <h1 class="big-title">${n === 0 ? 'Add up your final score' : `Stay standing if you scored ${fmtNum(steps[n])} or more`}</h1>
    <p class="lead">${n === 0 ? 'Then everybody stand up.' : 'Sit down if your score is lower. Last one standing wins.'}</p>
    <div class="final-actions">
      ${n > 0 ? html`<button class="btn btn-ghost" onClick=${() => setN(n - 1)}>Back</button>` : null}
      ${n < steps.length - 1 ? html`<button class="btn btn-go btn-big" onClick=${() => { setN(n + 1); audio.sfx('correct'); }}>${n === 0 ? 'Everyone is standing' : 'Higher'}</button>` : null}
      <button class="btn btn-ghost" onClick=${() => { rain(6); audio.sfx('fanfare'); }}>We have a winner</button>
      <a class="btn btn-ghost" href="./" onClick=${() => clearHost()}>Back to setup</a>
    </div>
  </div>`;
}

// ---------- frame, controls, paper scoreboard ----------
function Controls({ game, ctl }) {
  const s = game.s; const [full, toggleFull] = useFullscreen();
  const [prefs, setPrefs] = useState(audio.soundPrefs());
  const [confirmEnd, setConfirmEnd] = useState(false);
  const setP = (p) => { audio.unlockAudio(); audio.setSoundPrefs(p); setPrefs(audio.soundPrefs()); };
  const inShow = s.phase === 'show';
  const r = s.round;
  const nextLabel = !r ? 'Next' : game.isPaper ? ({ intro: r.type === 'wager' ? 'Place bets' : 'First question', wager: 'Show the question', ask: 'Reveal answer', reveal: 'Next', bonus: 'Next', outro: 'Next round' }[r.ph] || 'Next') : 'Next';
  useEffect(() => {
    const key = (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); if (s.phase === 'show' || s.phase === 'podium') game.next(); }
      else if (e.key === 'p' || e.key === 'P') game.togglePause();
      else if (e.key === 'm' || e.key === 'M') setP({ music: !audio.soundPrefs().music });
      else if (e.key === 'f' || e.key === 'F') toggleFull();
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [s.phase]);
  const hideNext = (r && r.ph === 'mark') || (s.phase === 'podium' && s.podium.step >= 5);
  const manual = game.isPaper || !s.cfg.auto;
  return html`<div class="controls">
    ${(inShow || s.phase === 'podium') && !hideNext ? (manual
      ? html`<button class="ctl ctl-next wide" onClick=${() => game.next()} title="Next (space bar)"><${Icon} name="next" /><span>${s.phase === 'podium' ? 'Next' : nextLabel}</span></button>`
      : html`<button class="ctl" onClick=${() => game.next()} title="Move on now (space bar)" aria-label="Move on now"><${Icon} name="next" /></button>`) : null}
    ${inShow ? html`<button class="ctl" onClick=${() => game.togglePause()} title="Pause (P)" aria-label=${s.paused ? 'Resume' : 'Pause'}><${Icon} name=${s.paused ? 'play' : 'pause'} /></button>
      <button class="ctl" onClick=${() => game.skipRound()} title="Skip to the next round" aria-label="Skip to the next round"><${Icon} name="skip" /></button>` : null}
    <button class=${'ctl' + (prefs.music ? '' : ' off')} onClick=${() => setP({ music: !prefs.music })} title="Music (M)" aria-label="Music" aria-pressed=${prefs.music}><${Icon} name="music" /></button>
    <button class=${'ctl' + (prefs.sfx ? '' : ' off')} onClick=${() => setP({ sfx: !prefs.sfx })} title="Sound effects" aria-label="Sound effects" aria-pressed=${prefs.sfx}><${Icon} name="sound" /></button>
    <button class="ctl" onClick=${toggleFull} title="Full screen (F)" aria-label="Full screen"><${Icon} name="full" /></button>
    ${inShow ? (confirmEnd
      ? html`<button class="ctl ctl-danger wide" onClick=${() => { setConfirmEnd(false); game.endShow(); }}><span>End now?</span></button><button class="ctl" onClick=${() => setConfirmEnd(false)} aria-label="Cancel"><${Icon} name="back" /></button>`
      : html`<button class="ctl" onClick=${() => setConfirmEnd(true)} title="End the show and go to the results" aria-label="End the show"><${Icon} name="stop" /></button>`) : null}
  </div>`;
}

function PaperDock({ game }) {
  const players = game.list().slice().sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!players.length) return null;
  const lead = Math.max(...players.map((p) => p.score));
  return html`<div class="dock">${players.map((p) => html`<span class=${'dock-item' + (p.score === lead && lead > 0 ? ' lead' : '')} style=${`--team:${p.color}`}><b>${p.name}</b><span>${fmtNum(p.score)}</span></span>`)}</div>`;
}

function Stage({ ctl }) {
  const game = ctl.game; const s = game.s; const r = s.round;
  useCtl(ctl);
  useShowSound(game);
  useEvents(game, (type, d) => { if (type === 'emote' && s.phase !== 'lobby' && d.e !== 'jump') floatEmote(d.e, null); });
  useEffect(() => { const f = () => audio.unlockAudio(); addEventListener('pointerdown', f, { once: true }); return () => removeEventListener('pointerdown', f); }, []);

  let view; let key = s.phase;
  if (s.phase === 'lobby') view = game.isPaper ? html`<${PaperLobby} game=${game} />` : html`<${Lobby} game=${game} ctl=${ctl} />`;
  else if (s.phase === 'podium') { view = html`<${Podium} game=${game} />`; key = 'pod' + Math.min(s.podium.step, 3) + (s.podium.step > 3 ? s.podium.step : ''); }
  else if (r) {
    key = r.id + r.ph + (r.ph === 'intro' || r.kind === 'solo' ? '' : r.qk) + (r.bonus || '');
    if (r.ph === 'intro') view = html`<${Intro} game=${game} />`;
    else if (r.kind === 'solo') {
      if (r.ph === 'outro') view = html`<${SoloOutro} game=${game} />`;
      else { key = r.id + 'run'; view = r.type === 'goldrush' ? html`<${GoldRush} game=${game} />` : r.type === 'boss' ? html`<${BossBattle} game=${game} />` : html`<${RocketRace} game=${game} />`; }
    }
    else if (r.ph === 'wager') view = html`<${WagerView} game=${game} />`;
    else if (r.ph === 'pick' || r.ph === 'drop') { key = r.id + 'doors'; view = html`<${Doors} game=${game} />`; }
    else if (r.ph === 'outro' && r.type === 'doors') view = html`<${DoorsOutro} game=${game} />`;
    else if (r.ph === 'go') { key = r.id + 'go' + r.step; view = html`<${NearGo} game=${game} />`; }
    else if (r.ph === 'res') { key = r.id + 'res' + r.step; view = html`<${NearRes} game=${game} />`; }
    else if (r.ph === 'ask') view = html`<${Ask} game=${game} />`;
    else if (r.ph === 'mark') view = html`<${Mark} game=${game} />`;
    else if (r.ph === 'reveal') view = html`<${Reveal} game=${game} />`;
    else if (r.ph === 'bonus' && r.bonus === 'dip') view = game.isPaper ? html`<${DipPaper} game=${game} />` : html`<${DipDevices} game=${game} />`;
    else if (r.ph === 'bonus' && r.bonus === 'wheel') { key = r.id + 'wheel' + r.qk; view = html`<${WheelView} game=${game} />`; }
    else if (r.ph === 'bonus' && r.bonus === 'chests') view = html`<${ChestsPaper} game=${game} />`;
    else if (r.ph === 'bonus' && r.bonus === 'classbox') view = html`<${ClassBox} game=${game} />`;
    else if (r.ph === 'bonus' && r.bonus === 'boss') view = html`<${BossPaper} game=${game} />`;
    else if (r.ph === 'outro') view = html`<${Scores} game=${game} />`;
  }
  const info = r ? ROUND_INFO[r.type] : null;
  const left = game.secondsLeft();
  const practice = !game.isPaper && transportKind() === 'local';
  const join = !game.isPaper && !practice && s.phase === 'show' ? joinInfo(game) : null;
  const urgentAsk = r && r.ph === 'ask' && (r.t.askEnd - game.now()) < 5500 && !s.paused;
  return html`<div class=${'stage ph-' + s.phase + (r ? ' r-' + r.type + ' rp-' + r.ph : '') + (urgentAsk ? ' hurry' : '') + (s.paused ? ' is-paused' : '') + (game.isPaper || !s.cfg.auto ? ' is-manual' : '') + (s.cfg.festive ? ' festive' : '')}>
    ${s.cfg.festive ? html`<div class="snow" aria-hidden="true"><i></i><i></i><i></i></div>` : null}
    <${Bulbs} />
    <header class="h-top">
      <div class="h-title">${CONFIG.showName}</div>
      <div class="h-round">${s.phase === 'show' && info ? html`<span>${r.type === 'wager' ? 'Final' : `Round ${s.ri + 1}`}</span> ${info.name}` : s.phase === 'podium' ? 'Results' : s.cfg.setName}</div>
      ${s.phase === 'podium' ? html`<div></div>` : html`<div class=${'h-clock' + (s.phase === 'show' && left <= 30 ? ' low' : '')}>${s.phase === 'show' ? fmtClock(left) : fmtClock(s.cfg.durationSec)}</div>`}
    </header>
    <main class="h-main" key=${key}>${view}</main>
    ${game.isPaper && !game.isSelf && s.phase === 'show' ? html`<${PaperDock} game=${game} />` : null}
    <footer class="h-foot">
      <div class="h-join">${practice ? html`<span class="live">Practice show with robot players</span>` : join ? html`Join at <b>${join.shown}</b> with code <b class="code">${s.code}</b>` : ctl.status === 'online' && s.phase === 'lobby' ? html`<span class="live"><${Icon} name="wifi" /> Live</span>` : ''}
        ${!game.isPaper && (ctl.status === 'offline' || ctl.status === 'failed') && s.phase !== 'lobby' ? html`<span class="warn-chip">Connection lost. Trying again.</span>` : null}</div>
      <${Controls} game=${game} ctl=${ctl} />
    </footer>
    ${s.paused ? html`<div class="pause-veil"><div><h1 class="big-title">Paused</h1><button class="btn btn-go btn-big" onClick=${() => game.resume()}>Carry on</button></div></div>` : null}
  </div>`;
}

function NoShow() {
  return html`<div class="center-msg host"><h1 class="big-title">No show is running</h1><p class="lead">Set one up first.</p><a class="btn btn-go btn-big" href="./">Go to setup</a></div>`;
}

function boot() {
  let game = null;
  const q = new URLSearchParams(location.search);
  // ?speed=4 runs the show clock four times faster. For testing only.
  const speed = Math.max(1, Number(q.get('speed')) || 1); const t0 = Date.now();
  const now = speed === 1 ? Date.now : () => t0 + (Date.now() - t0) * speed;
  try {
    const raw = localStorage.getItem(LAUNCH_KEY);
    if (raw) {
      localStorage.removeItem(LAUNCH_KEY);
      const launch = JSON.parse(raw);
      game = new Game({ cfg: launch.cfg, questions: launch.questions, now });
      saveHost(game.toJSON());
    }
  } catch (e) { /* fall through to restore */ }
  if (!game) { const st = loadHost(); if (st) game = new Game({ restore: st, now }); }
  const root = document.getElementById('app');
  if (!game) return render(html`<${NoShow} />`, root);
  const ctl = new Ctl(game, speed);
  window.__game = game; window.__ctl = ctl;
  // Robot players for the "try it out" demo.
  const bots = [];
  window.__addBots = (n) => { bots.push(...addBots(game, n)); ctl.flush(); };
  const nb = parseInt(new URLSearchParams(location.search).get('bots'), 10);
  if (nb > 0 && game.s.phase === 'lobby' && !game.list().length) window.__addBots(Math.min(nb, 39));
  let botTick = 0;
  ctl.jobs.push(() => { if (bots.length && ++botTick % 2 === 0) { stepBots(game, bots, speed); ctl.flush(); } });
  render(html`<${Stage} ctl=${ctl} />`, root);
}
boot();
