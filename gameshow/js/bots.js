// Robot players, for trying the show out without a class (and for automated tests).
// They talk to the engine exactly as real devices do.
import { randomAvatar } from './avatars.js';
import { sillyName } from './names.js';
import { uid } from './util.js';

export function addBots(game, n) {
  const bots = [];
  for (let i = 0; i < n; i++) {
    const b = { id: 'bot' + uid(6), tok: uid(16), skill: 0.5 + Math.random() * 0.45, speed: 0.6 + Math.random() * 0.9, seq: {}, next: 0 };
    game.handle({ t: 'join', id: b.id, tok: b.tok, name: sillyName(), av: randomAvatar() });
    if (game.s.players[b.id]) bots.push(b);
  }
  return bots;
}

/** Call a few times a second. Each bot does at most one thing per call. */
export function stepBots(game, bots, speed = 1) {
  const s = game.s; const r = s.round; const now = Date.now();
  for (const b of bots) {
    const p = s.players[b.id];
    if (!p) continue;
    const send = (m) => game.handle({ ...m, id: b.id, tok: b.tok });
    send({ t: 'hb' });
    if (s.paused) continue;
    if (s.phase === 'lobby') { if (Math.random() < 0.01) send({ t: 'emo', e: Math.random() < 0.5 ? 'jump' : ['👋', '😂', '🎉', '🔥'][Math.floor(Math.random() * 4)] }); continue; }
    if (s.phase !== 'show' || !r) continue;
    if (now < b.next) continue;
    const wait = (lo, hi) => { b.next = now + (lo + Math.random() * (hi - lo)) * 1000 / b.speed / speed; };
    if (r.kind === 'sync') {
      if (r.ph === 'pick' && !(p.dr && p.dr.k === r.step)) {
        if (b.doorKey !== r.id + ':' + r.step) { b.doorKey = r.id + ':' + r.step; wait(1, 5); continue; }
        send({ t: 'door', k: r.step, v: Math.floor(Math.random() * 3) });
      } else if (r.ph === 'go' && !(p.ng && p.ng.k === r.step)) {
        // Stop the clock / How many: decide once what this robot will do, then do it when the moment comes.
        const key = r.id + ':' + r.step;
        if (b.nearKey !== key) {
          b.nearKey = key;
          const sharp = Math.random() < 0.15;
          if (r.type === 'clock') {
            b.nearV = Math.max(300, Math.round(r.near.target + (Math.random() + Math.random() - 1) * (sharp ? 220 : 1100)));
            b.nearAt = r.t.goAt + b.nearV;
          } else {
            b.nearV = Math.max(1, Math.round(r.near.target * (1 + (Math.random() + Math.random() - 1) * (sharp ? 0.04 : 0.35))));
            b.nearAt = r.t.hideAt + 1200 + Math.random() * 6500 / b.speed;
          }
        }
        if (game.now() >= b.nearAt) send({ t: 'near', k: r.step, v: b.nearV });
      } else if (r.ph === 'wager' && !p.wg) { if (game.now() - r.t.wagerStart > 1500 * b.speed + 1000) send({ t: 'wager', pct: [10, 25, 25, 50, 50, 100][Math.floor(Math.random() * 6)] }); }
      else if (r.ph === 'ask' && !(p.a && p.a.qk === r.qk)) {
        if (b.askKey !== r.qk) { b.askKey = r.qk; b.next = now + (2 + Math.random() * 8) * 1000 / b.speed / speed; continue; }
        const right = Math.random() < b.skill;
        const v = r.q.type === 'mc' ? (right ? r.q.ci : (r.q.ci + 1 + Math.floor(Math.random() * (r.q.opts.length - 1))) % r.q.opts.length) : (right ? String(r.q.ans).split(';')[0] : String(Math.floor(Math.random() * 99)));
        send({ t: 'ans', qk: r.qk, v });
      } else if (r.ph === 'bonus' && r.bonus === 'dip' && !(p.dip && p.dip.qk === r.qk)) {
        if (b.dipKey !== r.qk) { b.dipKey = r.qk; wait(0.8, 4); continue; }
        send({ t: 'dip', qk: r.qk, i: Math.floor(Math.random() * 3) });
      } else if (r.ph === 'bonus' && r.bonus === 'wheel' && r.wheel.st === 'wait' && r.wheel.sp === b.id) {
        if (b.spinKey !== r.qk) { b.spinKey = r.qk; wait(1.5, 3.5); continue; }
        send({ t: 'spin' });
      } else if (r.ph === 'reveal' && Math.random() < 0.02) send({ t: 'emo', e: ['😂', '🎉', '😱', '🔥', '❤️'][Math.floor(Math.random() * 5)] });
    } else if (r.ph === 'run') {
      const seq = (b.seq[r.id] || 0) + 1; b.seq[r.id] = seq;
      if (Math.random() > b.skill) send({ t: 'miss', rid: r.id, seq });
      else if (r.type === 'goldrush') send({ t: 'chest', rid: r.id, seq, i: Math.floor(Math.random() * 3) });
      else if (r.type === 'boss') send({ t: 'hit', rid: r.id, seq, pw: 1 + Math.floor(Math.random() * 3) });
      else if (r.type === 'rocket') send({ t: 'boost', rid: r.id, seq, risky: Math.random() < 0.5 });
      wait(4, 9);
    }
  }
}
