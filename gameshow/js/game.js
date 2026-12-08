// The game engine. It runs on the host screen and is the single source of truth:
// players send small "intent" messages, the engine decides what happens and
// publishes a snapshot that every device draws from.
//
// No browser APIs are used here so the whole engine can be tested in Node.
import { clamp, shuffle, weighted, pick, uid, roomCode, sum, obf } from './util.js';
import { prepareQuestion, isCorrectOpen, displayAnswer } from './questions.js';
import { cleanName, sillyName } from './names.js';

export const ROUND_INFO = {
  quickfire: { name: 'Quick fire', kind: 'sync', icon: 'bolt',
    how: 'Everyone answers the same question. Then pick a mystery box.',
    paperHow: 'Write your answer. Right answers can win a mystery box.' },
  goldrush: { name: 'Gold rush', kind: 'solo', icon: 'chest',
    how: 'Answer at your own speed. Every right answer opens a treasure chest.' },
  chests: { name: 'Treasure chests', kind: 'sync', icon: 'chest',
    how: 'Get it right, then choose a chest. Some are full of gold. Some hide a bandit.',
    paperHow: 'Get it right, then choose a chest. Some are full of gold. Some hide a bandit.' },
  wheel: { name: 'Spin to win', kind: 'sync', icon: 'wheel',
    how: 'After each question, one of you spins the wheel for everyone.',
    paperHow: 'After each question, spin the wheel to see what it was worth.' },
  boss: { name: 'Boss battle', kind: 'solo', icon: 'boss',
    how: 'Work together. Every right answer charges an attack on the Number Cruncher.',
    paperHow: 'Work together. Every right answer hits the Number Cruncher.' },
  rocket: { name: 'Rocket race', kind: 'solo', icon: 'rocket',
    how: 'Each right answer fires your rocket. Play it steady, or risk the turbo?' },
  doors: { name: 'Trap doors', kind: 'sync', icon: 'door',
    how: 'No questions. Pick a door and hope. Fall through the trap and you become a ghost, and the ghosts choose the next trap.' },
  clock: { name: 'Stop the clock', kind: 'sync', icon: 'clock',
    how: 'No questions. Your stopwatch hides after two seconds. Count in your head and stop it as close to the target as you can.' },
  jar: { name: 'How many?', kind: 'sync', icon: 'dots',
    how: 'No questions. Spots flash up on the board for a few seconds. Estimate how many there were. Closest wins.' },
  wager: { name: 'Double or nothing', kind: 'sync', icon: 'dice',
    how: 'The final question. Decide how many points to risk before you see it.',
    paperHow: 'The final question. Decide how many points to risk before you see it.' },
};

export const DEVICE_ROUNDS = ['quickfire', 'goldrush', 'doors', 'clock', 'jar', 'wheel', 'boss', 'rocket', 'wager'];
export const PAPER_ROUNDS = ['quickfire', 'chests', 'wheel', 'boss', 'wager'];

export const DEFAULT_CFG = {
  play: 'devices',        // 'devices' | 'paper'
  grouping: 'solo',       // 'solo' | 'teams'
  teamCount: 4,
  maxPlayers: 30,
  paperCount: 4,          // players or teams on the scoreboard in paper mode
  paperNames: [],
  scoring: 'screen',      // paper only: 'screen' (teacher marks) | 'self' (pupils keep their own score)
  durationSec: 600,
  calm: false,            // no speed bonus, longer timers
  auto: true,             // devices: move on automatically
  sillyNames: false,      // devices: random nicknames only
  lateJoin: true,
  festive: false,         // snow on the host screen
  rounds: null,           // null = all rounds for the mode
  setName: 'Times tables',
};

const TEAM_DEFS = [
  { name: 'Red Rockets', color: '#ff5a5f' }, { name: 'Blue Bolts', color: '#3d8bff' },
  { name: 'Green Giants', color: '#2fbf71' }, { name: 'Yellow Yetis', color: '#ffc93c' },
  { name: 'Purple Pandas', color: '#a66bff' }, { name: 'Orange Otters', color: '#ff9340' },
  { name: 'Teal Tigers', color: '#1fc8c0' }, { name: 'Pink Pythons', color: '#ff6fb5' },
];
export const teamDefs = (n) => TEAM_DEFS.slice(0, clamp(n, 2, TEAM_DEFS.length));

const ORDER = {
  devices: {
    300: ['quickfire', 'goldrush', 'wager'],
    600: ['quickfire', 'goldrush', 'clock', 'boss', 'doors', 'wheel', 'wager'],
    900: ['quickfire', 'goldrush', 'jar', 'wheel', 'doors', 'boss', 'clock', 'rocket', 'wager'],
    1200: ['quickfire', 'goldrush', 'jar', 'wheel', 'doors', 'boss', 'clock', 'rocket', 'quickfire', 'goldrush', 'wager'],
  },
  paper: {
    300: ['quickfire', 'chests', 'wager'],
    600: ['quickfire', 'chests', 'boss', 'wheel', 'wager'],
    900: ['quickfire', 'chests', 'wheel', 'boss', 'quickfire', 'wager'],
    1200: ['quickfire', 'chests', 'wheel', 'boss', 'quickfire', 'chests', 'wheel', 'wager'],
  },
  // Paper show where pupils keep their own score: only rounds that need no scoreboard.
  self: {
    300: ['quickfire', 'wheel', 'wager'],
    600: ['quickfire', 'wheel', 'quickfire', 'wager'],
    900: ['quickfire', 'wheel', 'quickfire', 'wheel', 'wager'],
    1200: ['quickfire', 'wheel', 'quickfire', 'wheel', 'quickfire', 'wager'],
  },
};
const WEIGHT = { quickfire: 1, wheel: 1.15, chests: 1.15, goldrush: 1.3, boss: 1.2, rocket: 1.2, wager: 0, doors: 0, clock: 0, jar: 0 };
// Rounds with no questions run for a set length whatever the show length.
const FIXED_SECS = { doors: 72, clock: 72, jar: 78 };
// "Closest to the target" games: stop the clock, how many.
const NEAR = { clock: true, jar: true };
const NEAR_STEPS = 3;
const NEAR_PTS = [200, 150, 100, 60, 30];   // bullseye, very close, close, near, a long way off
const CLOCK_TARGETS = [[5000], [3140, 4200, 6500], [7770, 8000, 9990, 10000]]; // milliseconds, one list per go
const JAR_SHOW_MS = 3800;  // how long the spots stay on the board
const DOOR_STEPS = 4;
const FINAL_RESERVE = 65; // seconds kept back for the final question

/** The running order for a show. */
export function buildPlan(cfg) {
  const self = cfg.play === 'paper' && cfg.scoring === 'self';
  const table = self ? ORDER.self : ORDER[cfg.play] || ORDER.devices;
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  const key = keys.reduce((best, k) => (Math.abs(k - cfg.durationSec) < Math.abs(best - cfg.durationSec) ? k : best), keys[0]);
  const allowed = cfg.rounds && cfg.rounds.length ? cfg.rounds : (cfg.play === 'paper' ? PAPER_ROUNDS : DEVICE_ROUNDS);
  // Keep the rounds the teacher left switched on. Where one was switched off, its place goes to a
  // round that is switched on but would not normally appear in a show of this length.
  const base = table[key];
  const spare = allowed.filter((t) => t !== 'wager' && !base.includes(t) && ROUND_INFO[t]);
  let plan = [];
  for (const t of base) { if (allowed.includes(t)) plan.push(t); else if (t !== 'wager' && spare.length) plan.push(spare.shift()); }
  if (!plan.some((t) => t !== 'wager')) plan = ['quickfire', ...plan];
  // Avoid the same round twice in a row where another is available.
  return plan.map((type) => ({ type }));
}

/** Roughly how many questions a paper show will ask, for printing answer sheets. */
export function paperQuestionTotal(cfg) {
  const plan = buildPlan({ ...cfg, play: 'paper' });
  const hasFinal = plan.some((r) => r.type === 'wager');
  return clamp(Math.round((cfg.durationSec - (hasFinal ? FINAL_RESERVE : 0)) / 50), 2, 24);
}

const WHEEL = [
  { k: 'double', label: 'Double', sub: 'Right answers score twice', color: '#ffc93c' },
  { k: 'plus', label: '+200', sub: 'Everyone who was right', color: '#3d8bff' },
  { k: 'robin', label: 'Robin Hood', sub: 'The top 3 share with the bottom 3', color: '#2fbf71' },
  { k: 'triple', label: 'Triple', sub: 'Right answers score three times', color: '#ff5a5f' },
  { k: 'all', label: 'Everybody wins', sub: '+100 for every player', color: '#a66bff' },
  { k: 'comeback', label: 'Comeback', sub: '+300 for the bottom half', color: '#1fc8c0' },
  { k: 'jackpot', label: 'Jackpot', sub: '+500 for the spinner', color: '#ff9340' },
  { k: 'power', label: 'Power-ups', sub: 'A power-up for every right answer', color: '#ff6fb5' },
];
export const WHEEL_WEDGES = WHEEL;
const POWERUPS = ['double', 'shield', 'fifty'];
export const POWERUP_INFO = {
  double: { name: 'Double', how: 'Your next right answer scores double.' },
  shield: { name: 'Shield', how: 'Blocks the next bandit or steal.' },
  fifty: { name: '50/50', how: 'Removes two wrong options.' },
};

const round10 = (n) => Math.round(n / 10) * 10;

export class Game {
  /**
   * @param {object} o
   * @param {object} o.cfg       show settings (see DEFAULT_CFG)
   * @param {Array}  o.questions the question set
   * @param {function} [o.now]   clock, for tests
   * @param {function} [o.rng]   random source, for tests
   * @param {object} [o.restore] a state saved by toJSON()
   */
  constructor({ cfg, questions, now = Date.now, rng = Math.random, restore } = {}) {
    this.now = now; this.rng = rng;
    this.listeners = new Set(); this.eventListeners = new Set();
    this.outbox = []; // direct messages for the transport: pool data, rejections
    if (restore) { this.s = restore; return; }
    const c = { ...DEFAULT_CFG, ...cfg };
    this.s = {
      ver: 1, code: roomCode(rng), createdAt: now(), cfg: c,
      phase: 'lobby', locked: false, paused: null,
      players: {}, banned: [], teams: [],
      questions: questions || [], deck: [], deckPos: 0,
      clock: { startedAt: 0, endsAt: 0 },
      plan: buildPlan(c), ri: -1, round: null, rids: 0, n: 0,
      podium: null, awards: [], history: [],
    };
    if (c.play === 'devices' && c.grouping === 'teams') {
      this.s.teams = teamDefs(c.teamCount).map((t, i) => ({ id: i, ...t }));
    }
    if (c.play === 'paper' && c.scoring !== 'self') {
      const n = clamp(c.paperCount, 1, 12);
      const defs = TEAM_DEFS;
      for (let i = 0; i < n; i++) {
        const fallback = c.grouping === 'teams' ? defs[i % defs.length].name : `Player ${i + 1}`;
        const name = cleanName((c.paperNames || [])[i]) || fallback;
        const id = 'p' + (i + 1);
        this.s.players[id] = this._newPlayer(id, '', name, `${i % 6}-${i % 12}-${i % 6}-${(i * 5) % 6}-${i % 9}`);
        this.s.players[id].color = defs[i % defs.length].color;
        this.s.players[id].paper = true;
      }
    }
  }

  // ---------- plumbing ----------
  toJSON() { return this.s; }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  onEvent(fn) { this.eventListeners.add(fn); return () => this.eventListeners.delete(fn); }
  emit(type, data = {}) { for (const fn of this.eventListeners) { try { fn(type, data); } catch (e) { /* keep going */ } } }
  changed() { this.s.n++; for (const fn of this.listeners) fn(this.s); }
  get cfg() { return this.s.cfg; }
  get isPaper() { return this.s.cfg.play === 'paper'; }
  get isSelf() { return this.isPaper && this.s.cfg.scoring === 'self'; }
  get isTeams() { return !this.isPaper && this.s.cfg.grouping === 'teams'; }
  list() { return Object.values(this.s.players); }
  /** Players heard from lately. Devices check in every 9 seconds, so this allows for one missed check-in. */
  online() { const t = this.now(); return this.list().filter((p) => p.paper || t - p.seen < 22000); }

  _newPlayer(id, tok, name, av) {
    return {
      id, tok, name, av, team: null, score: 0, rank: 1, streak: 0, best: 0, right: 0, wrong: 0,
      joinedAt: this.now(), seen: this.now(), pu: { double: 0, shield: 0, fifty: 0 },
      a: null, dip: null, sp: null, wg: null, dr: null, ng: null, act: {}, note: null,
      st: { dmg: 0, gold: 0, stolen: 0, luck: 0, fastMs: 0, fastN: 0, moon: 0, low: 1 },
    };
  }

  // ---------- messages from players ----------
  handle(m) {
    try { this._handle(m); } catch (e) { /* a bad message must never stop the show */ }
  }
  _handle(m) {
    if (!m || typeof m !== 'object' || typeof m.id !== 'string') return;
    const s = this.s;
    if (m.t === 'join') return this._join(m);
    const p = s.players[m.id];
    if (!p || p.tok !== m.tok) {
      if (m.t === 'hb' && s.banned.includes(m.id)) this.outbox.push({ t: 'no', id: m.id, why: 'removed' });
      else if (m.t === 'hb') this.outbox.push({ t: 'no', id: m.id, why: 'unknown' });
      return;
    }
    p.seen = this.now();
    const r = s.round;
    switch (m.t) {
      case 'hb': break;
      case 'emo': this.emit('emote', { pid: p.id, e: String(m.e || '').slice(0, 8) }); break;
      case 'upd': if (s.phase === 'lobby' && typeof m.av === 'string') { p.av = m.av.slice(0, 20); this.changed(); } break;
      case 'need': // several pupils often ask at once: one reply reaches them all
        if (r && r.pool && this.now() - (r.poolAt || 0) > 1500) { r.poolAt = this.now(); this.outbox.push({ t: 'pool', rid: r.id, items: r.pool }); }
        break;
      case 'ans': this._answer(p, m); break;
      case 'pu': this._usePower(p, m); break;
      case 'dip': this._dip(p, m.qk, m.i); break;
      case 'spin': if (r && r.wheel && r.wheel.st === 'wait' && r.wheel.sp === p.id) this._spin(); break;
      case 'wager': this._wager(p, m.pct); break;
      case 'door': this._door(p, m); break;
      case 'near': this._near(p, m); break;
      case 'chest': case 'miss': case 'hit': case 'boost': this._solo(p, m); break;
      default: break;
    }
  }

  _join(m) {
    const s = this.s;
    const existing = s.players[m.id];
    if (existing) {
      if (existing.tok === m.tok) { existing.seen = this.now(); this.changed(); }
      return;
    }
    const no = (why) => this.outbox.push({ t: 'no', id: m.id, why });
    if (this.isPaper) return no('paper');
    if (s.banned.includes(m.id)) return no('removed');
    if (s.phase === 'podium' || s.phase === 'ended') return no('over');
    if (s.locked || (s.phase !== 'lobby' && !s.cfg.lateJoin)) return no('locked');
    if (this.list().length >= s.cfg.maxPlayers) return no('full');
    if (typeof m.tok !== 'string' || m.tok.length < 8) return;
    let name = s.cfg.sillyNames ? '' : cleanName(m.name);
    if (!name) name = sillyName(this.rng);
    const taken = new Set(this.list().map((p) => p.name.toLowerCase()));
    if (taken.has(name.toLowerCase())) { let k = 2; while (taken.has(`${name} ${k}`.toLowerCase())) k++; name = `${name} ${k}`; }
    const p = this._newPlayer(m.id, m.tok, name, String(m.av || '0-0-0-0-0').slice(0, 20));
    if (this.isTeams) {
      const sizes = s.teams.map((t) => this.list().filter((q) => q.team === t.id).length);
      p.team = sizes.indexOf(Math.min(...sizes));
    }
    s.players[p.id] = p;
    // Late joiners start level with the lowest score so they are not out of it.
    if (s.phase === 'show') { const others = this.list().filter((q) => q !== p); p.score = others.length ? Math.min(...others.map((q) => q.score)) : 0; }
    if (s.round && s.round.kind === 'solo') this._soloInit(p);
    this._rank();
    this.emit('join', { pid: p.id });
    this.changed();
  }

  // ---------- host controls ----------
  kick(id) {
    const s = this.s;
    if (!s.players[id]) return;
    delete s.players[id];
    if (!this.isPaper) { s.banned.push(id); this.outbox.push({ t: 'no', id, why: 'removed' }); }
    this._rank(); this.changed();
  }
  setLocked(b) { this.s.locked = !!b; this.changed(); }
  rename(id, name) { const p = this.s.players[id]; if (p) { p.name = cleanName(name) || p.name; this.changed(); } }

  start() {
    const s = this.s;
    if (s.phase !== 'lobby') return;
    const t = this.now();
    s.phase = 'show';
    s.clock = { startedAt: t, endsAt: t + s.cfg.durationSec * 1000 };
    s.deck = shuffle(s.questions.map((_, i) => i), this.rng); s.deckPos = 0;
    this.emit('start');
    this._startRound(0);
  }

  pause() { if (!this.s.paused && this.s.phase === 'show') { this.s.paused = this.now(); this.changed(); } }
  resume() {
    const s = this.s;
    if (!s.paused) return;
    const d = this.now() - s.paused; s.paused = null;
    s.clock.endsAt += d;
    if (s.round) for (const k of Object.keys(s.round.t)) s.round.t[k] += d;
    if (s.podium && s.podium.next) s.podium.next += d;
    this.changed();
  }
  togglePause() { this.s.paused ? this.resume() : this.pause(); }

  /** Add or remove time on the show clock (teacher control). */
  addTime(sec) { if (this.s.phase === 'show') { this.s.clock.endsAt += sec * 1000; this.changed(); } }

  /** "Next" button: move the current phase on. */
  next() {
    const s = this.s; const r = s.round;
    if (s.paused) return this.resume();
    if (s.phase === 'podium') return this._podiumNext();
    if (s.phase !== 'show' || !r) return;
    if (r.kind === 'solo') {
      if (r.ph === 'intro') return this._soloRun();
      if (r.ph === 'run') return this._soloEnd();
      if (r.ph === 'outro') return this._nextRound();
      return;
    }
    switch (r.ph) {
      case 'intro': return r.type === 'wager' ? this._wagerPhase() : r.type === 'doors' ? this._doorsPick() : NEAR[r.type] ? this._nearGo() : this._ask();
      case 'pick': return this._doorsDrop();
      case 'drop': return this._doorsAfter();
      case 'go': return this._nearResults();
      case 'res': return this._nearAfter();
      case 'wager': return this._ask();
      case 'ask': return this._lock();
      case 'mark': return this.confirmMarks();
      case 'reveal': return this._afterReveal();
      case 'bonus': return this._afterBonus();
      case 'outro': return this._nextRound();
      default: return;
    }
  }
  skipRound() {
    const s = this.s;
    if (s.phase !== 'show') return;
    if (s.paused) this.resume();
    this._nextRound();
  }
  endShow() { if (this.s.phase === 'show' || this.s.phase === 'lobby') this._finish(); }

  // ---------- the clock ----------
  tick() {
    const s = this.s; const t = this.now();
    if (s.paused) return;
    if (s.phase === 'podium') { if (s.cfg.auto && !this.isPaper && s.podium.next && t >= s.podium.next) this._podiumNext(); return; }
    if (s.phase !== 'show' || !s.round) return;
    const r = s.round; const auto = s.cfg.auto && !this.isPaper;
    if (r.kind === 'solo') {
      if (r.ph === 'intro' && auto && t >= r.t.phaseEnd) this._soloRun();
      else if (r.ph === 'run' && t >= r.t.runEnd) this._soloEnd();
      else if (r.ph === 'run' && r.type === 'boss' && !r.assist && t >= r.t.runStart + r.runSec * 550) this._bossAssist();
      else if (r.ph === 'won' && t >= r.t.phaseEnd) this._soloEnd();
      else if (r.ph === 'outro' && auto && t >= r.t.phaseEnd) this._nextRound();
      return;
    }
    switch (r.ph) {
      case 'intro': if (auto && t >= r.t.phaseEnd) this.next(); break;
      case 'wager': {
        const on = this.online();
        if (!this.isPaper && (t >= r.t.phaseEnd || (on.length && on.every((p) => p.wg) && t >= r.t.wagerStart + 2500))) this._ask();
        break;
      }
      case 'ask': {
        if (this.isPaper) { if (t >= r.t.askEnd && !r.timeUp) { r.timeUp = true; this.emit('timeup'); this.changed(); } break; }
        const on = this.online();
        const allIn = on.length > 0 && on.every((p) => p.a && p.a.qk === r.qk);
        if (allIn && !r.t.allIn) { r.t.allIn = t; }
        if (t >= r.t.askEnd || (r.t.allIn && t >= r.t.allIn + 700)) this._lock();
        break;
      }
      case 'pick': {
        const on = this.online();
        const all = on.length > 0 && on.every((p) => p.dr && p.dr.k === r.step);
        if (all && !r.t.allPick) r.t.allPick = t;
        if (t >= r.t.phaseEnd || (r.t.allPick && t >= r.t.allPick + 900)) this._doorsDrop();
        break;
      }
      case 'drop': if (auto && t >= r.t.phaseEnd) this._doorsAfter(); break;
      case 'go': {
        const on = this.online();
        const all = on.length > 0 && on.every((p) => p.ng && p.ng.k === r.step);
        if (all && !r.t.allIn) r.t.allIn = t;
        if (t >= r.t.phaseEnd || (r.t.allIn && t >= r.t.allIn + 900 && t >= (r.t.hideAt || 0))) this._nearResults();
        break;
      }
      case 'res': if (auto && t >= r.t.phaseEnd) this._nearAfter(); break;
      case 'reveal': if (auto && t >= r.t.phaseEnd) this._afterReveal(); break;
      case 'bonus': {
        if (r.bonus === 'wheel') {
          const w = r.wheel;
          if (w.st === 'wait' && auto && t >= r.t.spinBy) this._spin();
          else if (w.st === 'spin' && t >= r.t.spinEnd) this._wheelApply();
          else if (w.st === 'done' && auto && t >= r.t.phaseEnd) this._afterBonus();
        } else if (auto) {
          const on = this.online();
          const done = on.length > 0 && on.every((p) => p.dip && p.dip.qk === r.qk);
          if (done && !r.t.allDip) r.t.allDip = t;
          if (t >= r.t.phaseEnd || (r.t.allDip && t >= r.t.allDip + 2200)) this._afterBonus();
        }
        break;
      }
      case 'outro': if (auto && t >= r.t.phaseEnd) this._nextRound(); break;
      default: break;
    }
  }

  secondsLeft() {
    const s = this.s;
    if (s.phase !== 'show') return s.cfg.durationSec;
    return Math.max(0, (s.clock.endsAt - (s.paused || this.now())) / 1000);
  }

  // ---------- rounds ----------
  _startRound(i) {
    const s = this.s; const t = this.now();
    if (i >= s.plan.length) return this._finish();
    const type = s.plan[i].type;
    const later = s.plan.slice(i);
    const hasFinal = later.some((x, k) => k > 0 && x.type === 'wager');
    const fixedLater = sum(later.slice(1), (x) => FIXED_SECS[x.type] || 0);
    const remaining = (s.clock.endsAt - t) / 1000 - (hasFinal ? FINAL_RESERVE : 0) - fixedLater;
    if (type !== 'wager' && remaining < 22 && !this.isPaper) return this._startRound(i + 1); // out of time: go to the final
    const wsum = sum(later, (x) => WEIGHT[x.type]) || 1;
    const budget = type === 'wager' ? FINAL_RESERVE : FIXED_SECS[type] || Math.max(30, remaining * WEIGHT[type] / wsum);
    const info = ROUND_INFO[type];
    const kind = this.isPaper ? 'sync' : info.kind;
    const mult = 1 + 0.15 * i;
    s.ri = i;
    const r = s.round = {
      id: ++s.rids, type, kind, ph: 'intro', mult, budget,
      t: { start: t, phaseEnd: t + (kind === 'solo' ? 7000 : 5500), budgetEnd: t + budget * 1000 },
      qi: -1, qn: 1, qk: '', q: null, bonus: null,
    };
    for (const p of this.list()) { p.a = null; p.dip = null; p.sp = null; p.wg = null; p.act = {}; p.note = null; p.dr = null; p.ng = null; }
    // Short of time: two goes instead of three.
    if (NEAR[type]) { r.step = 0; r.steps = remaining < FIXED_SECS[type] - 6 ? NEAR_STEPS - 1 : NEAR_STEPS; r.near = null; r.res = null; }
    if (type === 'doors') { r.step = 0; r.steps = DOOR_STEPS; r.alive = this.list().map((p) => p.id); r.trap = null; r.jam = false; r.fell = []; r.caught = 0; }
    if (kind === 'solo') {
      r.runSec = Math.round(clamp(budget - 15, 40, 240));
      r.pool = this._buildPool();
      if (type === 'boss') { const n = Math.max(1, this.online().length); r.hp0 = r.hp = Math.round(n * r.runSec * 1.05 / 10) * 10; r.won = false; r.lastHit = null; }
      if (type === 'rocket') { r.goal = clamp(Math.round(r.runSec / 8), 8, 25); r.landed = []; }
      for (const p of this.list()) this._soloInit(p);
      r.poolAt = this.now();
      this.outbox.push({ t: 'pool', rid: r.id, items: r.pool });
    } else {
      const perQ = this.isPaper ? 50 : (type === 'wheel' ? 44 : 34);
      r.qn = type === 'wager' ? 1 : clamp(Math.round((budget - 10) / perQ), 1, 6);
      if (type === 'boss') { // paper boss: the class beats it by getting most answers right
        const n = Math.max(1, this.list().length);
        r.hp0 = r.hp = Math.max(25, Math.round(n * r.qn * 25 * 0.6 / 5) * 5); r.won = false;
      }
    }
    this.emit('round', { type });
    this.changed();
  }

  _recordRound() {
    const s = this.s;
    if (!s.round || s.round.recorded) return;
    s.round.recorded = true;
    s.history.push({ type: s.round.type, ranks: Object.fromEntries(this.list().map((p) => [p.id, p.rank])) });
  }

  _nextRound() {
    const s = this.s;
    this._recordRound();
    // Rounds went quicker than planned? Add another so the show fills its time.
    if (!this.isPaper && s.phase === 'show') {
      const next = s.plan[s.ri + 1];
      const spare = (s.clock.endsAt - this.now()) / 1000 - (s.plan.some((x) => x.type === 'wager') ? FINAL_RESERVE : 0);
      if ((!next || next.type === 'wager') && spare > 45) {
        let allowed = (s.cfg.rounds && s.cfg.rounds.length ? s.cfg.rounds : DEVICE_ROUNDS).filter((x) => x !== 'wager');
        // Only a little time spare: a couple of quick questions fit best.
        if (spare < 80 && allowed.some((x) => x === 'quickfire' || x === 'wheel')) allowed = allowed.filter((x) => x === 'quickfire' || x === 'wheel');
        // Stop the clock and How many? can be cut to two goes, so they fit a smaller gap than trap doors.
        else allowed = allowed.filter((x) => !FIXED_SECS[x] || NEAR[x] || spare >= FIXED_SECS[x] + 10);
        if (allowed.length) {
          const played = s.history.map((h) => h.type);
          const lastSeen = (x) => played.lastIndexOf(x);
          const type = allowed.slice().sort((a, b) => lastSeen(a) - lastSeen(b))[0];
          s.plan.splice(s.ri + 1, 0, { type, extra: true });
        }
      }
    }
    if (this.isPaper && this.secondsLeft() <= 0) {
      // Time is up in a paper show: jump straight to the final question if there is one.
      const fi = s.plan.findIndex((x, k) => k > s.ri && x.type === 'wager');
      return fi >= 0 ? this._startRound(fi) : this._finish();
    }
    this._startRound(s.ri + 1);
  }

  _draw() {
    const s = this.s;
    if (!s.questions.length) return { id: 'none', type: 'open', q: 'No questions in this set', a: '0', wrong: [] };
    if (s.deckPos >= s.deck.length) { s.deck = shuffle(s.questions.map((_, i) => i), this.rng); s.deckPos = 0; }
    return s.questions[s.deck[s.deckPos++]];
  }

  _buildPool() {
    const qs = shuffle(this.s.questions, this.rng).slice(0, 120);
    return qs.map((q) => [q.type === 'mc' ? 1 : 0, q.q, obf(q.a), q.wrong || []]);
  }

  // ---------- trap doors: no questions, just nerve ----------
  _doorsPick() {
    const r = this.s.round; const t = this.now();
    r.step++; r.ph = 'pick'; r.trap = null; r.jam = false; r.fell = []; r.caught = 0;
    r.t.pickStart = t; r.t.phaseEnd = t + 9000; delete r.t.allPick;
    r.alive = r.alive.filter((id) => this.s.players[id]);
    for (const p of this.list()) p.dr = null;
    this.emit('phase', { ph: 'pick' });
    this.changed();
  }
  _door(p, m) {
    const r = this.s.round;
    if (!r || r.type !== 'doors' || r.ph !== 'pick' || m.k !== r.step) return;
    const v = Number(m.v);
    if (![0, 1, 2].includes(v)) return;
    p.dr = { k: r.step, v };
    this.emit('answer', { pid: p.id });
    this.changed();
  }
  _doorsDrop() {
    const r = this.s.round; const t = this.now(); const P = this.s.players;
    if (r.ph !== 'pick') return;
    const alive = r.alive.map((id) => P[id]).filter(Boolean);
    const ghosts = this.list().filter((p) => !r.alive.includes(p.id));
    // Anyone who did not choose in time is put behind a random door.
    for (const p of alive) if (!(p.dr && p.dr.k === r.step)) p.dr = { k: r.step, v: Math.floor(this.rng() * 3), auto: 1 };
    // From the second door on, the ghosts vote for where the trap goes.
    const votes = [0, 0, 0];
    for (const g of ghosts) if (g.dr && g.dr.k === r.step) votes[g.dr.v]++;
    const top = Math.max(...votes);
    const options = top > 0 ? [0, 1, 2].filter((i) => votes[i] === top) : [0, 1, 2];
    const trap = pick(options, this.rng);
    let fallers = alive.filter((p) => p.dr.v === trap);
    const jam = alive.length > 0 && fallers.length === alive.length; // everyone on the trap: it jams and nobody falls
    if (jam) fallers = [];
    const safe = alive.filter((p) => !fallers.includes(p));
    const pts = round10(80 * r.mult);
    for (const p of safe) { p.score += pts; p.dr.pts = pts; p.dr.safe = 1; }
    for (const p of fallers) { p.dr.safe = 0; }
    if (fallers.length) for (const g of ghosts) if (g.dr && g.dr.k === r.step && g.dr.v === trap) { const b = round10(40 * r.mult); g.score += b; g.dr.pts = b; g.dr.caught = fallers.length; }
    r.trap = trap; r.jam = jam; r.fell = fallers.map((p) => p.id); r.votes = votes; r.caught = fallers.length;
    r.alive = safe.map((p) => p.id);
    r.ph = 'drop'; r.t.phaseEnd = t + 6000;
    this._rank();
    this.emit('drop', { n: fallers.length, jam });
    this.changed();
  }
  _doorsAfter() {
    const r = this.s.round;
    if (r.ph !== 'drop') return;
    if (r.step >= r.steps || r.alive.length <= 1) {
      const bonus = round10(200 * r.mult);
      r.survivors = r.alive.slice(); r.bonusPts = bonus;
      for (const id of r.alive) { const p = this.s.players[id]; if (p) { p.score += bonus; p.st.doors = 1; } }
      return this._roundOutro();
    }
    this._doorsPick();
  }

  // ---------- closest to the target: stop the clock, how many ----------
  /** What goes on the board for one go of "How many?": a loose scatter, then a neat array, then a big scatter. */
  _jar(step) {
    const rnd = (lo, hi) => lo + Math.floor(this.rng() * (hi - lo + 1));
    const seed = Math.floor(this.rng() * 1e9);
    if (step === 2) { const rows = rnd(3, 6); const cols = rnd(5, 9); return { mode: 'array', rows, cols, n: rows * cols, seed }; }
    return { mode: 'scatter', n: step === 1 ? rnd(9, 17) : rnd(26, 58), seed };
  }
  _nearGo() {
    const r = this.s.round; const t = this.now();
    r.step++; r.ph = 'go'; r.res = null; delete r.t.allIn; delete r.t.hideAt;
    for (const p of this.list()) p.ng = null;
    if (r.type === 'clock') {
      const target = pick(CLOCK_TARGETS[Math.min(r.step, CLOCK_TARGETS.length) - 1], this.rng);
      r.near = { target };
      r.t.goAt = t + 4500;                       // "3, 2, 1" first
      r.t.phaseEnd = r.t.goAt + target + 3500;   // still running after this: too late
    } else {
      const jar = this._jar(r.step);
      r.near = { target: jar.n, jar };
      r.t.goAt = t + 3500;                       // "eyes on the board"
      r.t.hideAt = r.t.goAt + JAR_SHOW_MS;
      r.t.phaseEnd = r.t.hideAt + 11000;
    }
    this.emit('phase', { ph: 'go' });
    this.changed();
  }
  /** A player's go: how long their stopwatch ran (milliseconds), or how many they think there were. */
  _near(p, m) {
    const r = this.s.round; const t = this.now();
    if (!r || !NEAR[r.type] || r.ph !== 'go' || m.k !== r.step || (p.ng && p.ng.k === r.step)) return;
    let v = Math.round(Number(m.v));
    if (!Number.isFinite(v)) return;
    // Times are kept to a hundredth of a second, the same as the board shows, so a tie on screen is a real tie.
    if (r.type === 'clock') { if (t < r.t.goAt - 500) return; v = clamp(Math.round(v / 10) * 10, 0, 60000); }
    else v = clamp(v, 0, 9999);
    p.ng = { k: r.step, v };
    this.emit('answer', { pid: p.id });
    this.changed();
  }
  _nearResults() {
    const r = this.s.round; const t = this.now();
    if (r.ph !== 'go') return;
    const target = r.near.target;
    const rows = this.list().filter((p) => p.ng && p.ng.k === r.step)
      .map((p) => ({ p, err: Math.abs(p.ng.v - target) })).sort((a, b) => a.err - b.err);
    const best = rows.length ? rows[0].err : null;
    rows.forEach(({ p, err }, i) => {
      const rel = err / Math.max(1, target);
      const band = r.type === 'clock'
        ? (err <= 50 ? 0 : err <= 150 ? 1 : err <= 350 ? 2 : err <= 750 ? 3 : 4)
        : (err === 0 ? 0 : rel <= 0.05 || err <= 1 ? 1 : rel <= 0.12 ? 2 : rel <= 0.25 ? 3 : 4);
      const top = err === best;
      const pts = round10(NEAR_PTS[band] * r.mult) + (top ? round10(100 * r.mult) : 0);
      p.score += pts;
      if (top) p.st.close = (p.st.close || 0) + 1;
      Object.assign(p.ng, { err, band, pts, pos: i + 1, top: top ? 1 : 0 });
    });
    r.res = { target, n: rows.length, order: rows.map((x) => x.p.id), bull: rows.filter((x) => x.p.ng.band === 0).length };
    r.ph = 'res'; r.t.phaseEnd = t + (r.type === 'jar' ? 9500 : 8500);
    this._rank();
    this.emit('near', { n: rows.length, bull: r.res.bull });
    this.changed();
  }
  _nearAfter() {
    const r = this.s.round;
    if (r.ph !== 'res') return;
    if (r.step >= r.steps) return this._roundOutro();
    this._nearGo();
  }

  // ---------- questions everyone answers together ----------
  _wagerPhase() {
    const r = this.s.round; const t = this.now();
    r.ph = 'wager'; r.t.wagerStart = t; r.t.phaseEnd = t + 20000;
    for (const p of this.list()) p.wg = null;
    this.emit('phase', { ph: 'wager' });
    this.changed();
  }

  _wager(p, pct) {
    const r = this.s.round;
    if (!r || r.type !== 'wager' || r.ph !== 'wager') return;
    pct = [10, 25, 50, 100].includes(pct) ? pct : 10;
    p.wg = { pct, amt: this._stake(p, pct) };
    this.changed();
  }
  _stake(p, pct) { return Math.max(100, round10(p.score * pct / 100)); }
  /** Paper mode: the teacher records a wager. */
  setWager(pid, pct) { const p = this.s.players[pid]; if (p) this._wager(p, pct); }

  _ask() {
    const s = this.s; const r = s.round; const t = this.now();
    if (r.type === 'wager') for (const p of this.list()) if (!p.wg) p.wg = { pct: 10, amt: this._stake(p, 10) };
    r.qi++; r.qk = r.id + ':' + r.qi;
    r.q = prepareQuestion(this._draw(), this.rng);
    const base = r.q.type === 'open' ? 30 : 20;
    const secs = (s.cfg.calm ? base + 15 : base) + (r.type === 'wager' ? 10 : 0) + (this.isPaper ? 10 : 0);
    r.ph = 'ask'; r.bonus = null; r.rv = null; r.wheel = null; r.timeUp = false; r.marks = null; r.spot = null; r.queue = null; r.hits = null;
    r.t.askStart = t; r.t.askEnd = t + secs * 1000; delete r.t.allIn; delete r.t.allDip;
    for (const p of this.list()) { p.a = null; p.dip = null; p.note = null; if (p.act.hide) delete p.act.hide; }
    this.emit('ask', { type: r.q.type });
    this.changed();
  }

  _answer(p, m) {
    const r = this.s.round;
    if (!r || r.kind !== 'sync' || r.ph !== 'ask' || m.qk !== r.qk) return;
    if (p.a && p.a.qk === r.qk) return; // first answer counts
    let v;
    if (r.q.type === 'mc') { v = Number(m.v); if (!Number.isInteger(v) || v < 0 || v >= r.q.opts.length) return; }
    else { v = String(m.v ?? '').slice(0, 40).trim(); if (!v) return; }
    p.a = { qk: r.qk, v, at: this.now() };
    this.emit('answer', { pid: p.id });
    this.changed();
  }

  _usePower(p, m) {
    const r = this.s.round;
    if (!r || r.kind !== 'sync' || r.ph !== 'ask' || r.type === 'wager') return;
    if (p.a && p.a.qk === r.qk) return;
    if (m.k === 'double' && p.pu.double > 0 && p.act.double !== r.qk) { p.pu.double--; p.act.double = r.qk; }
    else if (m.k === 'fifty' && p.pu.fifty > 0 && r.q.type === 'mc' && r.q.opts.length > 2 && !p.act.hide) {
      p.pu.fifty--;
      const wrongIdx = shuffle(r.q.opts.map((_, i) => i).filter((i) => i !== r.q.ci), this.rng);
      p.act.hide = wrongIdx.slice(0, Math.max(1, r.q.opts.length - 2));
    } else return;
    this.changed();
  }

  /** Time is up (or everyone has answered): mark and show the answer. */
  _lock() {
    const s = this.s; const r = s.round; const t = this.now();
    if (r.ph !== 'ask') return;
    if (this.isPaper) {
      r.rv = { ci: r.q.ci, ans: displayAnswer({ a: r.q.ans }), counts: [], nRight: 0, nAns: 0 };
      if (this.isSelf) { r.ph = 'reveal'; r.worth = r.type === 'wager' ? 0 : round10(100 * r.mult); r.t.phaseEnd = t + 6000; }
      else { r.ph = 'mark'; r.marks = {}; }
      this.emit('reveal', {});
      return this.changed();
    }
    const counts = r.q.type === 'mc' ? r.q.opts.map(() => 0) : [];
    let nRight = 0, nAns = 0; const wrongTyped = {};
    const span = Math.max(1, r.t.askEnd - r.t.askStart);
    for (const p of this.list()) {
      const a = p.a && p.a.qk === r.qk ? p.a : null;
      let ok = false;
      if (a) {
        nAns++;
        if (r.q.type === 'mc') { counts[a.v]++; ok = a.v === r.q.ci; }
        else { ok = isCorrectOpen(a.v, r.q.ans); if (!ok) { const k = String(a.v).toLowerCase(); wrongTyped[k] = (wrongTyped[k] || 0) + 1; } }
      } else { p.a = { qk: r.qk, v: null, at: null }; }
      const frac = a ? clamp((r.t.askEnd - a.at) / span, 0, 1) : 0;
      this._score(p, ok, frac, a ? a.at - r.t.askStart : null);
      if (ok) nRight++;
    }
    r.rv = { ci: r.q.ci, ans: displayAnswer({ a: r.q.ans }), counts, nRight, nAns, typed: Object.entries(wrongTyped).sort((a, b) => b[1] - a[1]).slice(0, 5) };
    r.ph = 'reveal'; r.t.phaseEnd = t + (r.type === 'wager' ? 8000 : 5200);
    this._rank();
    this.emit('reveal', { nRight, nAns });
    this.changed();
  }

  /** Apply the result of one together-question to a player. */
  _score(p, ok, frac = 0, ms = null) {
    const s = this.s; const r = s.round;
    let pts = 0;
    if (r.type === 'wager') {
      const amt = (p.wg && p.wg.amt) || this._stake(p, 10);
      pts = ok ? amt : -Math.min(amt, p.score);
      if (ok) { p.right++; p.streak++; } else { p.wrong++; p.streak = 0; }
    } else if (ok) {
      p.right++; p.streak++; p.best = Math.max(p.best, p.streak);
      const base = 100 * r.mult;
      const speed = (s.cfg.calm || this.isPaper) ? 0 : 50 * r.mult * frac;
      const streak = Math.min(p.streak - 1, 5) * 10 * r.mult;
      pts = round10(base + speed + streak);
      if (p.act.double === r.qk) pts *= 2;
      if (ms !== null) { p.st.fastMs += ms; p.st.fastN++; }
    } else {
      p.wrong++; p.streak = 0;
    }
    p.score = Math.max(0, p.score + pts);
    p.a = { ...(p.a || { qk: r.qk, v: null, at: null }), ok, pts };
  }

  /** The host can accept a typed answer that the marking missed. */
  acceptTyped(text) {
    const r = this.s.round;
    if (!r || r.ph !== 'reveal' || r.q.type !== 'open' || this.isPaper) return;
    const key = String(text).toLowerCase();
    for (const p of this.list()) {
      if (p.a && p.a.qk === r.qk && !p.a.ok && p.a.v !== null && String(p.a.v).toLowerCase() === key) {
        p.wrong = Math.max(0, p.wrong - 1);
        if (r.type === 'wager') p.score += Math.abs(p.a.pts); // give back what was lost first
        const frac = clamp((r.t.askEnd - p.a.at) / Math.max(1, r.t.askEnd - r.t.askStart), 0, 1);
        this._score(p, true, frac, null);
        r.rv.nRight++;
      }
    }
    r.rv.typed = (r.rv.typed || []).filter(([k]) => k !== key);
    this._rank(); this.changed();
  }

  // Paper mode marking
  setCorrect(pid, ok) { const r = this.s.round; if (r && r.ph === 'mark' && this.s.players[pid]) { r.marks[pid] = !!ok; this.changed(); } }
  setAllCorrect(ok) { const r = this.s.round; if (r && r.ph === 'mark') { for (const p of this.list()) r.marks[p.id] = !!ok; this.changed(); } }
  confirmMarks() {
    const r = this.s.round; const t = this.now();
    if (!r || r.ph !== 'mark') return;
    let nRight = 0;
    for (const p of this.list()) {
      const ok = !!r.marks[p.id];
      p.a = { qk: r.qk, v: null, at: null };
      this._score(p, ok, 0, null);
      if (ok) nRight++;
    }
    r.rv.nRight = nRight; r.rv.nAns = this.list().length;
    r.ph = 'reveal'; r.t.phaseEnd = t + 1500;
    this._rank();
    this.emit('marked', { nRight });
    this._afterReveal();
  }

  _afterReveal() {
    const s = this.s; const r = s.round; const t = this.now();
    if (r.ph !== 'reveal') return;
    if (r.type === 'wager') return this._roundOutro();
    const right = this.list().filter((p) => p.a && p.a.qk === r.qk && p.a.ok);
    if (this.isSelf) {
      if (r.type === 'wheel') { r.ph = 'bonus'; r.bonus = 'wheel'; r.wheel = { sp: null, st: 'wait', w: null }; r.t.spinBy = t + 600000; return this.changed(); }
      if (r.type === 'quickfire') { r.ph = 'bonus'; r.bonus = 'classbox'; r.box = null; return this.changed(); }
      return this._afterBonus();
    }
    if (r.type === 'quickfire') {
      r.ph = 'bonus'; r.bonus = 'dip'; r.t.phaseEnd = t + 9500;
      if (this.isPaper) { r.spot = shuffle(right, this.rng).slice(0, 2).map((p) => p.id); if (!r.spot.length) return this._afterBonus(); }
      this.emit('phase', { ph: 'dip' });
    } else if (r.type === 'wheel') {
      const on = this.online();
      const cands = right.filter((p) => on.includes(p));
      const sp = cands.length ? pick(cands, this.rng) : (on.length ? pick(on, this.rng) : null);
      r.ph = 'bonus'; r.bonus = 'wheel';
      r.wheel = { sp: sp ? sp.id : null, st: 'wait', w: null };
      r.t.spinBy = t + (sp && !this.isPaper ? 8000 : 2500);
      this.emit('phase', { ph: 'wheel' });
    } else if (r.type === 'chests') {
      r.ph = 'bonus'; r.bonus = 'chests'; r.queue = right.map((p) => p.id); r.t.phaseEnd = t + 600000;
      for (const p of this.list()) { if (!p.sp || p.sp.rid !== r.id) p.sp = { rid: r.id, seq: 0, out: null, g: 0, h: 0, d: 0, n: 0, last: 0 }; p.sp.out = null; }
      if (!r.queue.length) return this._afterBonus();
      this.emit('phase', { ph: 'chests' });
    } else if (r.type === 'boss') {
      r.ph = 'bonus'; r.bonus = 'boss'; r.hits = [];
      for (const p of right) {
        const dmg = 25; r.hp = Math.max(0, r.hp - dmg); p.st.dmg += dmg; r.hits.push({ pid: p.id, dmg });
      }
      if (r.hp <= 0 && !r.won) { r.won = true; for (const p of this.list()) p.score += round10(150 * r.mult); this._rank(); }
      r.t.phaseEnd = t + 4000;
      this.emit('bosshit', { n: right.length, won: r.won });
      if (!right.length) return this._afterBonus();
    } else return this._afterBonus();
    this.changed();
  }

  // Mystery boxes after a quick fire question
  _dip(p, qk, i) {
    const r = this.s.round;
    if (!r || r.ph !== 'bonus' || r.bonus !== 'dip' || qk !== r.qk) return;
    if (p.dip && p.dip.qk === r.qk) return;
    if (this.isPaper && !(r.spot || []).includes(p.id)) return;
    i = clamp(Number(i) || 0, 0, 2);
    const ok = p.a && p.a.ok;
    const low = this._isLowerHalf(p);
    const m = r.mult;
    const table = ok ? [
      { w: 30, k: 'pts', amt: 50 }, { w: 25, k: 'pts', amt: 100 }, { w: 12, k: 'pts', amt: 200 },
      { w: low ? 8 : 4, k: 'pts', amt: 400 }, { w: 10, k: 'pu', pu: 'double' }, { w: 9, k: 'pu', pu: 'shield' }, { w: 10, k: 'pu', pu: 'fifty' },
    ] : [
      { w: 40, k: 'pts', amt: 20 }, { w: 30, k: 'pts', amt: 40 }, { w: 10, k: 'pts', amt: 80 },
      { w: 10, k: 'pu', pu: 'shield' }, { w: 10, k: 'pu', pu: 'fifty' },
    ];
    const prize = { ...weighted(this.isPaper ? table.filter((x) => x.k === 'pts') : table, this.rng) };
    delete prize.w;
    if (prize.k === 'pts') { prize.amt = round10(prize.amt * m); p.score += prize.amt; p.st.luck += prize.amt; }
    else { p.pu[prize.pu] = Math.min(3, p.pu[prize.pu] + 1); }
    p.dip = { qk, i, prize };
    this._rank();
    this.emit('prize', { pid: p.id, prize });
    this.changed();
  }
  /** Paper show with self-scoring: one mystery box for everyone who got the question right. */
  hostBox(i) {
    const r = this.s.round;
    if (!r || r.bonus !== 'classbox' || r.box) return;
    const prize = weighted([{ w: 30, k: 'pts', amt: 20 }, { w: 30, k: 'pts', amt: 50 }, { w: 18, k: 'pts', amt: 100 }, { w: 6, k: 'pts', amt: 200 }, { w: 16, k: 'double' }], this.rng);
    r.box = { i: clamp(Number(i) || 0, 0, 2), k: prize.k, amt: prize.k === 'pts' ? round10(prize.amt * r.mult) : r.worth };
    this.emit('prize', { prize: { k: 'pts', amt: r.box.amt } });
    this.changed();
  }

  /** Paper mode: a team at the board picks box i. */
  hostDip(pid, i) { const p = this.s.players[pid]; if (p) this._dip(p, this.s.round && this.s.round.qk, i); }

  // The wheel
  _spin() {
    const r = this.s.round; const t = this.now();
    if (!r || !r.wheel || r.wheel.st !== 'wait') return;
    let wedges = WHEEL.map((w, i) => ({ ...w, i, w: 1 }));
    if (this.isSelf) wedges = wedges.filter((w) => ['double', 'triple', 'plus', 'all'].includes(w.k));
    else if (this.isPaper) wedges = wedges.filter((w) => w.k !== 'power' && w.k !== 'jackpot');
    else if (!r.wheel.sp) wedges = wedges.filter((w) => w.k !== 'jackpot');
    if (this.list().length < 4) wedges = wedges.filter((w) => w.k !== 'robin' && w.k !== 'comeback');
    const w = weighted(wedges, this.rng);
    r.wheel.w = w.i; r.wheel.st = 'spin'; r.wheel.turns = 4 + Math.floor(this.rng() * 3); r.wheel.off = this.rng() * 0.7 + 0.15;
    r.t.spinStart = t; r.t.spinEnd = t + 5200;
    this.emit('spin', {});
    this.changed();
  }
  hostSpin() { this._spin(); }

  _wheelApply() {
    const r = this.s.round; const t = this.now();
    const w = WHEEL[r.wheel.w];
    const all = this.list();
    const right = all.filter((p) => p.a && p.a.qk === r.qk && p.a.ok);
    const gains = {};
    const give = (p, amt) => { amt = round10(amt); if (amt) { p.score = Math.max(0, p.score + amt); gains[p.id] = (gains[p.id] || 0) + amt; } };
    const m = r.mult;
    if (!this.isSelf) switch (w.k) {
      case 'double': right.forEach((p) => give(p, p.a.pts)); break;
      case 'triple': right.forEach((p) => give(p, p.a.pts * 2)); break;
      case 'plus': right.forEach((p) => give(p, 200 * m)); break;
      case 'all': all.forEach((p) => give(p, 100 * m)); break;
      case 'comeback': { const sorted = all.slice().sort((a, b) => a.score - b.score); sorted.slice(0, Math.ceil(all.length / 2)).forEach((p) => give(p, 300 * m)); break; }
      case 'jackpot': { const sp = this.s.players[r.wheel.sp]; if (sp) give(sp, 500 * m); break; }
      case 'power': right.forEach((p) => { const k = pick(POWERUPS, this.rng); p.pu[k] = Math.min(3, p.pu[k] + 1); gains[p.id] = k; }); break;
      case 'robin': {
        const sorted = all.slice().sort((a, b) => b.score - a.score);
        const n = Math.min(3, Math.floor(all.length / 2));
        let pot = 0;
        sorted.slice(0, n).forEach((p) => { const amt = round10(p.score * 0.1); give(p, -amt); pot += amt; });
        const share = round10(Math.max(pot / n, 100 * m));
        sorted.slice(-n).forEach((p) => give(p, share));
        break;
      }
      default: break;
    }
    r.wheel.st = 'done'; r.wheel.gains = gains; r.t.phaseEnd = t + 5000;
    this._rank();
    this.emit('wheel', { k: w.k });
    this.changed();
  }

  /** Paper chests: the team at the front of the queue opens chest i. */
  hostChest(pid, i) {
    const r = this.s.round; const p = this.s.players[pid];
    if (!r || r.bonus !== 'chests' || !p || !r.queue.includes(pid)) return;
    r.queue = r.queue.filter((x) => x !== pid);
    p.sp.out = { seq: ++p.sp.seq, i, ...this._chestOutcome(p) };
    r.lastChest = { pid, out: p.sp.out };
    this._rank(); this.changed();
  }

  _afterBonus() {
    const s = this.s; const r = s.round; const t = this.now();
    const paperTimeUp = this.isPaper && this.secondsLeft() <= 0;
    const bossDown = r.type === 'boss' && r.won;
    let done;
    if (this.isPaper) done = r.qi + 1 >= r.qn || paperTimeUp || bossDown;
    else {
      // On devices the round is timed: keep asking until its share of the show is used up.
      const perQ = r.type === 'wheel' ? 44 : 34;
      done = t > r.t.budgetEnd - perQ * 500 - 8000 || r.qi + 1 >= 12;
    }
    if (done) return this._roundOutro();
    this._ask();
  }

  _roundOutro() {
    const r = this.s.round; const t = this.now();
    r.ph = 'outro'; r.bonus = null; r.t.phaseEnd = t + (r.type === 'wager' ? 4000 : 7500);
    this._rank();
    this.emit('scores', {});
    this.changed();
  }

  // ---------- rounds where everyone plays at their own speed ----------
  _soloInit(p) { p.sp = { rid: this.s.round.id, seq: 0, out: null, g: 0, h: 0, d: 0, n: 0, last: 0 }; }
  _soloRun() {
    const r = this.s.round; const t = this.now();
    r.ph = 'run'; r.t.runStart = t; r.t.runEnd = t + r.runSec * 1000;
    this.emit('phase', { ph: 'run' });
    this.changed();
  }

  _solo(p, m) {
    const r = this.s.round; const t = this.now();
    if (!r || r.kind !== 'solo' || r.ph !== 'run' || m.rid !== r.id) return;
    if (!p.sp || p.sp.rid !== r.id) this._soloInit(p);
    const seq = Number(m.seq);
    if (!Number.isInteger(seq) || seq <= p.sp.seq) return;      // already handled (a retry)
    if (t - p.sp.last < 900) return;                             // nobody answers that fast
    p.sp.seq = seq; p.sp.last = t;
    if (m.t === 'miss') { p.wrong++; p.streak = 0; p.sp.out = { seq, k: 'miss' }; return this.changed(); }
    p.right++; p.streak++; p.best = Math.max(p.best, p.streak); p.sp.n++;
    const mult = r.mult;
    if (m.t === 'chest' && r.type === 'goldrush') {
      p.sp.out = { seq, i: clamp(Number(m.i) || 0, 0, 2), ...this._chestOutcome(p) };
    } else if (m.t === 'hit' && r.type === 'boss') {
      const pw = clamp(Number(m.pw) || 1, 1, 3);
      const dmg = Math.round(pw * 10 * (r.assist > 1 ? r.assist : 1));
      const pts = round10(dmg * 2 * mult);
      r.hp = Math.max(0, r.hp - dmg); p.sp.d += dmg; p.st.dmg += dmg; p.score += pts;
      p.sp.out = { seq, k: 'hit', amt: dmg, pts };
      r.lastHit = { pid: p.id, dmg, n: (r.lastHit ? r.lastHit.n : 0) + 1 };
      this.emit('bosshit', { pid: p.id, dmg });
      if (r.hp <= 0 && !r.won) { r.won = true; r.killer = p.id; r.ph = 'won'; r.t.phaseEnd = t + 3500; this.emit('bossdown', { pid: p.id }); }
    } else if (m.t === 'boost' && r.type === 'rocket') {
      let gain = 1; let k = 'steady';
      if (m.risky) { const win = this.rng() < 0.55; gain = win ? 3 : 0; k = win ? 'turbo' : 'stall'; }
      const before = p.sp.h;
      p.sp.h += gain;
      let pts = round10(40 * gain * mult);
      if (before >= r.goal) { pts = round10(30 * mult); k = 'rock'; }      // already on the moon: collect moon rocks
      else if (p.sp.h >= r.goal) {
        r.landed.push(p.id); p.st.moon = r.landed.length;
        const bonus = [400, 300, 200][r.landed.length - 1] || 100;
        pts += round10(bonus * mult); k = 'landed';
        this.emit('landed', { pid: p.id, place: r.landed.length });
      }
      p.score += pts;
      p.sp.out = { seq, k, gain, pts, place: k === 'landed' ? r.landed.length : 0 };
    } else {
      p.sp.out = { seq, k: 'ok' };
    }
    this._rank();
    this.changed();
  }

  /**
   * Half way through a boss battle, check the class is on course to win. If not,
   * the boss "weakens" and hits do more damage, so a slower class still has a fair fight.
   */
  _bossAssist() {
    const r = this.s.round; const t = this.now();
    r.assist = 1;
    const dealt = r.hp0 - r.hp;
    const elapsed = Math.max(1, t - r.t.runStart);
    const timeLeft = Math.max(1, r.t.runEnd - t);
    const projected = dealt * (timeLeft * 0.85) / elapsed;
    if (projected < r.hp) {
      r.assist = Math.round(clamp(r.hp / Math.max(1, projected), 1.2, 4) * 10) / 10;
      this.emit('bossweak', {});
      this.changed();
    }
  }

  /** What is inside a chest. Returns {k, amt, who}. */
  _chestOutcome(p) {
    const r = this.s.round; const m = r.mult;
    const low = this._isLowerHalf(p);
    const table = [
      { w: 30, k: 'gold', amt: 60 }, { w: 26, k: 'gold', amt: 100 }, { w: low ? 18 : 12, k: 'gold', amt: 180 },
      { w: low ? 5 : 3, k: 'jackpot', amt: 350 }, { w: 6, k: 'double' }, { w: 12, k: 'steal' },
      { w: low ? 3.5 : 7, k: 'bandit' }, { w: this.isPaper ? 0 : 4, k: 'shield' },
    ];
    const o = weighted(table, this.rng);
    const out = { k: o.k, amt: 0 };
    const gain = (amt) => { amt = round10(amt); p.score += amt; p.sp.g += amt; p.st.gold += amt; out.amt = amt; };
    switch (o.k) {
      case 'gold': case 'jackpot': gain(o.amt * m); break;
      case 'double': {
        const amt = clamp(p.sp.g, 80 * m, 400 * m);
        gain(amt); break;
      }
      case 'steal': {
        const rivals = this.list().filter((q) => q !== p && q.sp && q.sp.g >= 40 && (!this.isTeams || q.team !== p.team));
        if (!rivals.length) { out.k = 'gold'; gain(80 * m); break; }
        // Leaders are the most likely targets.
        const target = weighted(rivals.map((q) => ({ w: 1 + q.sp.g / 100, q })), this.rng).q;
        if (target.pu.shield > 0) {
          target.pu.shield--; out.k = 'blocked'; out.who = target.name;
          target.note = { id: uid(5, this.rng), k: 'blocked', by: p.name };
          gain(40 * m);
          break;
        }
        const amt = round10(clamp(target.sp.g * 0.15, 40, 300));
        target.sp.g -= amt; target.score = Math.max(0, target.score - amt);
        target.note = { id: uid(5, this.rng), k: 'stolen', by: p.name, amt };
        out.who = target.name; p.st.stolen += amt;
        gain(amt);
        this.emit('steal', { pid: p.id, from: target.id, amt });
        break;
      }
      case 'bandit': {
        if (p.sp.g < 50) { out.k = 'empty'; break; }
        if (p.pu.shield > 0) { p.pu.shield--; out.k = 'saved'; break; }
        const amt = round10(clamp(p.sp.g * 0.2, 20, 150));
        p.sp.g -= amt; p.score = Math.max(0, p.score - amt); out.amt = amt;
        break;
      }
      case 'shield': p.pu.shield = Math.min(3, p.pu.shield + 1); break;
      default: break;
    }
    this.emit('chest', { pid: p.id, out });
    return out;
  }

  _soloEnd() {
    const r = this.s.round; const t = this.now();
    if (r.ph === 'outro') return;
    const all = this.list();
    if (r.type === 'boss') {
      const share = clamp(1 - r.hp / r.hp0, 0, 1);
      r.bonusPts = r.won ? round10(300 * r.mult) : round10(150 * r.mult * share);
      for (const p of all) p.score += r.bonusPts;
    }
    const metric = r.type === 'boss' ? (p) => p.sp ? p.sp.d : 0 : r.type === 'rocket' ? (p) => p.sp ? p.sp.h : 0 : (p) => p.sp ? p.sp.g : 0;
    r.top = all.slice().sort((a, b) => metric(b) - metric(a)).slice(0, 3).filter((p) => metric(p) > 0).map((p) => ({ id: p.id, v: metric(p) }));
    r.total = sum(all, metric); r.rightTotal = sum(all, (p) => (p.sp ? p.sp.n : 0));
    r.ph = 'outro'; r.t.phaseEnd = t + 9000;
    r.pool = null;
    this._rank();
    this.emit('scores', {});
    this.changed();
  }

  // ---------- standings ----------
  _isLowerHalf(p) { const n = this.list().length; return n >= 4 && p.rank > n / 2; }

  _rank() {
    const all = this.list().slice().sort((a, b) => b.score - a.score);
    let rank = 0, prev = null;
    all.forEach((p, i) => { if (p.score !== prev) { rank = i + 1; prev = p.score; } p.rank = rank; p.st.low = Math.max(p.st.low, rank); });
  }

  teamStandings() {
    const s = this.s;
    const rows = s.teams.map((t) => {
      const members = this.list().filter((p) => p.team === t.id);
      return { ...t, size: members.length, score: members.length ? Math.round(sum(members, (p) => p.score) / members.length) : 0 };
    }).sort((a, b) => b.score - a.score);
    let rank = 0, prev = null;
    rows.forEach((t, i) => { if (t.score !== prev) { rank = i + 1; prev = t.score; } t.rank = rank; });
    return rows;
  }

  // ---------- the ending ----------
  _finish() {
    const s = this.s; const t = this.now();
    if (s.phase === 'podium' || s.phase === 'ended') return;
    this._recordRound();
    this._rank();
    s.phase = 'podium'; s.round = null; s.paused = null;
    s.awards = this._awards();
    s.podium = { step: 0, next: t + 4500 };
    this.emit('podium', {});
    this.changed();
  }

  /** Steps: 0 drum roll, 1 third place, 2 second, 3 winner, 4 awards, 5 full scores. */
  _podiumNext() {
    const s = this.s; const t = this.now();
    if (!s.podium) return;
    if (s.podium.step >= 5) { s.podium.next = 0; return; }
    s.podium.step++;
    const places = this.isTeams ? s.teams.length : this.list().length;
    // Skip places that do not exist (a two-player game has no third place).
    if (s.podium.step === 1 && places < 3) s.podium.step = 2;
    if (s.podium.step === 2 && places < 2) s.podium.step = 3;
    if (s.podium.step === 4 && !s.awards.length) s.podium.step = 5;
    s.podium.next = s.podium.step >= 5 ? 0 : t + (s.podium.step === 3 ? 9000 : s.podium.step === 4 ? 12000 : 4500);
    this.emit('podiumstep', { step: s.podium.step });
    this.changed();
  }

  _awards() {
    const all = this.list();
    if (all.length < 3 || this.isSelf) return [];
    const defs = [
      { k: 'streak', name: 'Hot streak', v: (p) => p.best, min: 3, fmt: (v) => `${v} right in a row` },
      { k: 'boss', name: 'Boss slayer', v: (p) => p.st.dmg, min: 30, fmt: (v) => `${v} damage to the Number Cruncher` },
      { k: 'gold', name: 'Treasure hunter', v: (p) => p.st.gold, min: 100, fmt: (v) => `${v} gold from chests` },
      { k: 'comeback', name: 'Comeback of the show', v: (p) => p.st.low - p.rank, min: 2, fmt: (v) => `Climbed ${v} places` },
      { k: 'sharp', name: 'Sharpshooter', v: (p) => (p.right + p.wrong >= 5 ? Math.round(100 * p.right / (p.right + p.wrong)) : 0), min: 60, fmt: (v) => `${v}% of answers right` },
      { k: 'lucky', name: 'Lucky duck', v: (p) => p.st.luck, min: 100, fmt: (v) => `${v} points from mystery boxes` },
      { k: 'moon', name: 'First on the moon', v: (p) => (p.st.moon === 1 ? 1 : 0), min: 1, fmt: () => 'Won the rocket race' },
      { k: 'close', name: 'On the button', v: (p) => p.st.close || 0, min: 1, fmt: (v) => (v === 1 ? 'Closest to the target' : `Closest to the target ${v} times`) },
      { k: 'doors', name: 'Trap door survivor', v: (p) => (p.st.doors ? 1 + p.score / 1e6 : 0), min: 1, fmt: () => 'Made it past every trap door' },
      { k: 'thief', name: 'Master thief', v: (p) => p.st.stolen, min: 40, fmt: (v) => `${v} points pinched` },
      { k: 'fast', name: 'Lightning fingers', v: (p) => (p.st.fastN >= 3 && !this.s.cfg.calm ? Math.round(100000 / (p.st.fastMs / p.st.fastN + 500)) : 0), min: 1, fmt: (_, p) => `Fastest right answers: ${(p.st.fastMs / p.st.fastN / 1000).toFixed(1)}s on average` },
    ];
    const out = []; const used = new Set();
    for (const d of defs) {
      const ranked = all.map((p) => ({ p, v: d.v(p) })).filter((x) => x.v >= d.min).sort((a, b) => b.v - a.v);
      const winner = ranked.find((x) => !used.has(x.p.id)) || null;
      if (!winner) continue;
      used.add(winner.p.id);
      out.push({ k: d.k, name: d.name, pid: winner.p.id, text: d.fmt(winner.v, winner.p) });
      if (out.length >= 5) break;
    }
    return out;
  }

  /** Start again with the same players and settings. */
  playAgain() {
    const s = this.s; const t = this.now();
    for (const p of this.list()) {
      Object.assign(p, { score: 0, rank: 1, streak: 0, best: 0, right: 0, wrong: 0, a: null, dip: null, sp: null, wg: null, act: {}, note: null,
        pu: { double: 0, shield: 0, fifty: 0 }, st: { dmg: 0, gold: 0, stolen: 0, luck: 0, fastMs: 0, fastN: 0, moon: 0, low: 1 }, seen: p.paper ? p.seen : p.seen });
    }
    Object.assign(s, { phase: 'lobby', paused: null, round: null, ri: -1, podium: null, awards: [], history: [], plan: buildPlan(s.cfg), clock: { startedAt: 0, endsAt: 0 } });
    void t;
    this.changed();
  }

  // ---------- what every device is told ----------
  snapshot() {
    const s = this.s; const t = this.now(); const r = s.round;
    const online = new Set(this.online().map((p) => p.id));
    const P = {};
    for (const p of this.list()) {
      const x = { pu: p.pu };
      if (r && r.kind === 'sync') {
        const mine = p.a && p.a.qk === r.qk ? p.a : null;
        if (mine) { x.aq = r.qk; x.av = mine.v; }
        if (mine && r.rv) { x.ok = !!mine.ok; x.pts = mine.pts || 0; }
        if (p.dip && p.dip.qk === r.qk) x.dip = p.dip;
        if (p.act.double === r.qk) x.dbl = 1;
        if (p.act.hide) x.hide = p.act.hide;
        if (p.wg) x.wg = p.wg;
        if (r.wheel && r.wheel.gains && r.wheel.gains[p.id] !== undefined) x.gain = r.wheel.gains[p.id];
        if (r.type === 'doors') { x.al = r.alive.includes(p.id) ? 1 : 0; if (p.dr && p.dr.k === r.step) x.dr = p.dr; if (r.fell.includes(p.id)) x.fell = 1; }
        if (NEAR[r.type] && p.ng && p.ng.k === r.step) x.ng = r.ph === 'res' ? p.ng : { k: p.ng.k }; // nobody's go is shown until the results
      } else if (r && p.sp) {
        x.seq = p.sp.seq; x.out = p.sp.out; x.g = p.sp.g; x.h = p.sp.h; x.d = p.sp.d;
        if (p.note) x.note = p.note;
      }
      P[p.id] = { n: p.name, a: p.av, t: p.team, s: p.score, r: p.rank, k: p.streak, on: online.has(p.id) ? 1 : 0, x };
      if (p.color) P[p.id].c = p.color;
      if (s.phase === 'podium') P[p.id].st = { right: p.right, wrong: p.wrong, best: p.best };
    }
    let R = null;
    if (r) {
      R = { ty: r.type, kd: r.kind, id: r.id, ph: r.ph, t: r.t, qi: r.qi, qn: r.qn, qk: r.qk, mult: r.mult, bonus: r.bonus };
      if (r.q && r.ph !== 'intro' && r.ph !== 'wager') R.q = { type: r.q.type, text: r.q.text, opts: r.q.opts, numeric: !!r.q.numeric };
      if (r.rv) R.rv = { ci: r.rv.ci, ans: r.rv.ans, counts: r.rv.counts, nRight: r.rv.nRight, nAns: r.rv.nAns };
      if (r.kind === 'sync') R.na = this.list().filter((p) => p.a && p.a.qk === r.qk && p.a.at).length;
      if (r.wheel) R.wheel = { sp: r.wheel.sp, st: r.wheel.st, w: r.wheel.w };
      if (NEAR[r.type]) {
        R.step = r.step; R.steps = r.steps;
        // The clock's target is public. The number of spots stays secret until the results.
        if (r.near && (r.type === 'clock' || r.ph === 'res')) R.near = { target: r.near.target };
        if (r.res) R.res = { n: r.res.n, top: r.res.order.slice(0, 3) };
      }
      if (r.type === 'doors') { R.step = r.step; R.steps = r.steps; R.nAlive = r.alive.length; R.bonusPts = r.bonusPts; if (r.ph !== 'pick') { R.trap = r.trap; R.jam = r.jam; R.caught = r.caught; } }
      if (r.kind === 'solo') {
        R.runSec = r.runSec; R.pool = !!r.pool;
        if (r.type === 'boss') { R.hp = r.hp; R.hp0 = r.hp0; R.won = r.won; R.bonusPts = r.bonusPts; R.killer = r.killer; R.weak = r.assist > 1 ? 1 : 0; }
        if (r.type === 'rocket') { R.goal = r.goal; R.landed = r.landed; }
        if (r.top) { R.top = r.top; R.total = r.total; }
      }
    }
    return {
      n: s.n, at: t, code: s.code, ph: s.phase, teams: this.isTeams ? this.teamStandings().map((x) => ({ id: x.id, n: x.name, c: x.color, s: x.score, r: x.rank })) : null,
      calm: s.cfg.calm, paused: s.paused ? 1 : 0, lock: s.locked ? 1 : 0, silly: s.cfg.sillyNames ? 1 : 0,
      ck: { end: s.clock.endsAt, left: this.secondsLeft() }, ri: s.ri, rn: s.plan.length,
      r: R, P, pod: s.podium ? { step: s.podium.step } : null,
      aw: s.phase === 'podium' ? s.awards.map((a) => ({ name: a.name, pid: a.pid, text: a.text })) : null,
    };
  }
}
