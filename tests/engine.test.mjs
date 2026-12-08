// Engine tests: run whole shows with a fake clock and robot players.
// Run with:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, buildPlan, DEFAULT_CFG, paperQuestionTotal } from '../gameshow/js/game.js';
import { genTimesTables, parsePasted, isCorrectOpen, mathHtml, toPasteText, cleanQuestion, timesTableDistractors } from '../gameshow/js/questions.js';
import { makeRng, deobf } from '../gameshow/js/util.js';
import { cleanName, isRude, sillyName } from '../gameshow/js/names.js';

function makeShow(cfg = {}, nPlayers = 6, seed = 7) {
  let t = 1_000_000;
  const rng = makeRng(seed);
  const g = new Game({ cfg: { ...DEFAULT_CFG, ...cfg }, questions: genTimesTables({ count: 150 }, rng), now: () => t, rng });
  const ids = [];
  for (let i = 0; i < nPlayers; i++) {
    const id = 'bot' + i;
    g.handle({ t: 'join', id, tok: 'token-' + i + '-xxxx', name: 'Bot ' + i, av: '1-2-3-4-5' });
    ids.push(id);
  }
  return { g, ids, advance: (ms) => { t += ms; }, now: () => t, rng };
}

/** Drive robot players until the show reaches the podium. skill = chance of a right answer. */
function runShow(show, { skill = 0.8, maxMs = 40 * 60 * 1000, pace = 1 } = {}) {
  const { g, ids, advance, rng } = show;
  const seqs = {}; const pools = {};
  let elapsed = 0; const seen = new Set();
  g.start();
  while (g.s.phase === 'show' && elapsed < maxMs) {
    advance(250); elapsed += 250; g.tick();
    for (const m of g.outbox.splice(0)) if (m.t === 'pool') pools[m.rid] = m.items;
    const r = g.s.round; if (!r) break;
    seen.add(r.type + ':' + r.ph);
    for (const id of ids) {
      const p = g.s.players[id]; if (!p) continue;
      const tok = p.tok;
      g.handle({ t: 'hb', id, tok });
      if (r.kind === 'sync') {
        if (r.ph === 'pick' && !(p.dr && p.dr.k === r.step) && rng() < 0.3) g.handle({ t: 'door', id, tok, k: r.step, v: Math.floor(rng() * 3) });
        if (r.ph === 'wager' && !p.wg) g.handle({ t: 'wager', id, tok, pct: [10, 25, 50, 100][Math.floor(rng() * 4)] });
        if (r.ph === 'go' && !(p.ng && p.ng.k === r.step) && g.now() >= (r.t.hideAt || r.t.goAt) && rng() < 0.25) {
          const target = r.near.target;
          g.handle({ t: 'near', id, tok, k: r.step, v: r.type === 'clock' ? Math.round(target + (rng() - 0.5) * 1600) : Math.round(target * (0.7 + rng() * 0.6)) });
        }
        if (r.ph === 'ask' && !(p.a && p.a.qk === r.qk) && rng() < 0.2 * pace) {
          const right = rng() < skill;
          const v = r.q.type === 'mc' ? (right ? r.q.ci : (r.q.ci + 1) % r.q.opts.length) : (right ? r.q.ans : '99999');
          g.handle({ t: 'ans', id, tok, qk: r.qk, v });
        }
        if (r.ph === 'bonus' && r.bonus === 'dip' && !(p.dip && p.dip.qk === r.qk) && rng() < 0.3) g.handle({ t: 'dip', id, tok, qk: r.qk, i: Math.floor(rng() * 3) });
        if (r.ph === 'bonus' && r.bonus === 'wheel' && r.wheel.st === 'wait' && r.wheel.sp === id && rng() < 0.3) g.handle({ t: 'spin', id, tok });
      } else if (r.ph === 'run' && rng() < 0.12 * pace) {
        seqs[id + r.id] = (seqs[id + r.id] || 0) + 1; const seq = seqs[id + r.id];
        assert.ok(pools[r.id], 'pool was sent for the round');
        if (rng() > skill) g.handle({ t: 'miss', id, tok, rid: r.id, seq });
        else if (r.type === 'goldrush') g.handle({ t: 'chest', id, tok, rid: r.id, seq, i: Math.floor(rng() * 3) });
        else if (r.type === 'boss') g.handle({ t: 'hit', id, tok, rid: r.id, seq, pw: 1 + Math.floor(rng() * 3) });
        else if (r.type === 'rocket') g.handle({ t: 'boost', id, tok, rid: r.id, seq, risky: rng() < 0.5 });
      }
    }
    // every snapshot must be serialisable and never leak the answer before the reveal
    const snap = JSON.parse(JSON.stringify(g.snapshot()));
    if (snap.r && snap.r.ph === 'ask') { assert.equal(snap.r.rv, undefined); assert.equal(snap.r.q.ans, undefined); assert.equal(snap.r.q.ci, undefined); }
    if (snap.r && snap.r.ty === 'jar' && snap.r.ph === 'go') { assert.equal(snap.r.near, undefined, 'the number of spots is secret until the results'); for (const q of Object.values(snap.P)) assert.ok(!q.x.ng || q.x.ng.v === undefined, 'nobody can see another guess early'); }
  }
  return { elapsed, seen };
}

for (const [mins, pace] of [[5, 1], [10, 1], [15, 1], [20, 1], [10, 0.25], [15, 0.12], [5, 0.12]]) {
  test(`a ${mins} minute devices show (pace ${pace}) runs to the podium on time`, () => {
    const show = makeShow({ durationSec: mins * 60 }, 8, mins);
    const { elapsed, seen } = runShow(show, { pace });
    assert.equal(show.g.s.phase, 'podium');
    const secs = elapsed / 1000;
    assert.ok(secs <= mins * 60 + 30, `ran ${secs}s, should finish by about ${mins * 60}s`);
    assert.ok(secs >= mins * 60 - 75, `ran only ${secs}s of ${mins * 60}s`);
    assert.equal(show.g.s.history.filter((h) => h.type === 'wager').length, 1);
    assert.ok(seen.has('wager:ask'), 'the final question was asked');
    const scores = show.g.list().map((p) => p.score);
    assert.ok(scores.every((s) => Number.isFinite(s) && s >= 0), 'scores are valid: ' + scores);
    assert.ok(Math.max(...scores) > 500, 'someone scored points');
    console.log(`  ${mins} min: finished in ${Math.round(secs)}s; rounds ${show.g.s.history.map((h) => h.type).join(' > ')}; scores ${scores.sort((a, b) => b - a).join(', ')}`);
  });
}

for (const n of [1, 2, 3, 40]) {
  test(`a 15 minute show works with ${n} player${n === 1 ? '' : 's'}`, () => {
    const show = makeShow({ durationSec: 900, maxPlayers: 40 }, n, 30 + n);
    assert.equal(show.g.list().length, n);
    runShow(show);
    const { g, advance } = show;
    assert.equal(g.s.phase, 'podium');
    for (let i = 0; i < 400 && g.s.podium.step < 5; i++) { advance(250); g.tick(); JSON.stringify(g.snapshot()); }
    assert.equal(g.s.podium.step, 5);
    assert.ok(g.list().every((p) => Number.isFinite(p.score) && p.score >= 0));
    g.playAgain();
    assert.equal(g.s.phase, 'lobby'); assert.equal(g.list().length, n); assert.ok(g.list().every((p) => p.score === 0));
    g.start(); advance(6000); g.tick(); assert.equal(g.s.phase, 'show');
  });
}

test('teams in a long show: every round type, team scores stay consistent', () => {
  const show = makeShow({ durationSec: 1200, grouping: 'teams', teamCount: 4 }, 14, 77);
  runShow(show);
  const st = show.g.teamStandings();
  assert.equal(st.length, 4); assert.ok(st.every((t) => t.size >= 3 && t.score >= 0));
  for (const type of ['quickfire', 'goldrush', 'jar', 'wheel', 'doors', 'boss', 'clock', 'rocket', 'wager']) assert.ok(show.g.s.history.some((h) => h.type === type), 'played ' + type);
});

test('teams mode shares players between teams and ranks them', () => {
  const show = makeShow({ durationSec: 300, grouping: 'teams', teamCount: 3 }, 8, 3);
  const sizes = [0, 1, 2].map((t) => show.g.list().filter((p) => p.team === t).length);
  assert.deepEqual(sizes.sort(), [2, 3, 3]);
  runShow(show);
  const st = show.g.teamStandings();
  assert.equal(st.length, 3);
  assert.ok(st[0].score >= st[1].score && st[1].score >= st[2].score);
  assert.ok(show.g.snapshot().teams.length === 3);
});

test('a struggling class still gets a fair boss battle and valid scores', () => {
  const show = makeShow({ durationSec: 600 }, 12, 11);
  runShow(show, { skill: 0.35 });
  assert.equal(show.g.s.phase, 'podium');
  assert.ok(show.g.list().every((p) => p.score >= 0));
});

test('podium steps through to the full scores and awards go to different players', () => {
  const show = makeShow({ durationSec: 600 }, 10, 5);
  runShow(show);
  const { g, advance } = show;
  const steps = [g.s.podium.step];
  for (let i = 0; i < 400 && g.s.podium.step < 5; i++) { advance(250); g.tick(); if (steps[steps.length - 1] !== g.s.podium.step) steps.push(g.s.podium.step); }
  assert.deepEqual(steps, [0, 1, 2, 3, 4, 5]);
  const winners = g.s.awards.map((a) => a.pid);
  assert.equal(new Set(winners).size, winners.length);
  assert.ok(g.s.awards.length >= 2, 'at least two awards');
});

test('joining: duplicate names, rude names, full rooms, kicking and rejoining', () => {
  const { g } = makeShow({ maxPlayers: 3 }, 0);
  g.handle({ t: 'join', id: 'a', tok: 'tokenaaaa', name: 'Sam', av: '' });
  g.handle({ t: 'join', id: 'b', tok: 'tokenbbbb', name: 'sam', av: '' });
  g.handle({ t: 'join', id: 'c', tok: 'tokencccc', name: 'sh1t head', av: '' });
  assert.equal(g.s.players.a.name, 'Sam');
  assert.equal(g.s.players.b.name, 'sam 2');
  assert.ok(!/sh/i.test(g.s.players.c.name), 'rude name replaced: ' + g.s.players.c.name);
  g.handle({ t: 'join', id: 'd', tok: 'tokendddd', name: 'Late', av: '' });
  assert.equal(g.s.players.d, undefined);
  assert.deepEqual(g.outbox.pop(), { t: 'no', id: 'd', why: 'full' });
  g.handle({ t: 'join', id: 'a', tok: 'WRONG-TOKEN', name: 'Imposter', av: '' });
  assert.equal(g.s.players.a.name, 'Sam');
  g.kick('b');
  g.handle({ t: 'join', id: 'b', tok: 'tokenbbbb', name: 'sam', av: '' });
  assert.equal(g.s.players.b, undefined);
});

test('answers: first answer counts, wrong token ignored, late answers ignored', () => {
  const show = makeShow({ durationSec: 600, auto: true }, 2);
  const { g, advance } = show;
  g.start(); advance(6000); g.tick();
  assert.equal(g.s.round.ph, 'ask');
  const r = g.s.round; const p = g.s.players.bot0;
  g.handle({ t: 'ans', id: 'bot0', tok: 'nope', qk: r.qk, v: r.q.type === 'mc' ? r.q.ci : r.q.ans });
  assert.equal(p.a, null);
  const right = r.q.type === 'mc' ? r.q.ci : r.q.ans;
  const wrong = r.q.type === 'mc' ? (r.q.ci + 1) % 4 : '1';
  g.handle({ t: 'ans', id: 'bot0', tok: p.tok, qk: r.qk, v: right });
  g.handle({ t: 'ans', id: 'bot0', tok: p.tok, qk: r.qk, v: wrong });
  g.handle({ t: 'ans', id: 'bot1', tok: g.s.players.bot1.tok, qk: 'old:0', v: 0 });
  advance(60000); g.tick();
  assert.equal(g.s.round.ph, 'reveal');
  assert.equal(p.a.ok, true); assert.ok(p.score >= 100);
  assert.equal(g.s.players.bot1.a.ok, false); assert.equal(g.s.players.bot1.score, 0);
});

test('pause stops the clock and resume carries on', () => {
  const show = makeShow({ durationSec: 300 }, 2);
  const { g, advance } = show;
  g.start(); advance(3000); g.tick();
  const left = g.secondsLeft(); g.pause(); advance(60000); g.tick();
  assert.equal(g.s.round.ph, 'intro'); assert.equal(Math.round(g.secondsLeft()), Math.round(left));
  g.resume(); advance(3000); g.tick();
  assert.equal(g.s.round.ph, 'ask');
});

test('state survives a save and restore (host page refresh)', () => {
  const show = makeShow({ durationSec: 600 }, 4);
  const { g, advance } = show;
  g.start(); for (let i = 0; i < 100; i++) { advance(250); g.tick(); }
  const saved = JSON.parse(JSON.stringify(g.toJSON()));
  const g2 = new Game({ restore: saved, now: show.now, rng: show.rng });
  assert.equal(g2.s.round.type, g.s.round.type);
  for (let i = 0; i < 20; i++) { advance(250); g2.tick(); }
  assert.ok(g2.snapshot().r);
});

for (const scoring of ['screen', 'self']) {
  test(`a paper show (${scoring} scoring) can be driven by the Next button alone`, () => {
    let t = 5_000_000; const rng = makeRng(21);
    const g = new Game({ cfg: { ...DEFAULT_CFG, play: 'paper', scoring, grouping: 'teams', paperCount: 5, durationSec: 600 }, questions: genTimesTables({ count: 60 }, rng), now: () => t, rng });
    assert.equal(g.list().length, scoring === 'self' ? 0 : 5);
    g.start();
    const seen = new Set(); let guard = 0;
    while (g.s.phase === 'show' && guard++ < 600) {
      t += 9000; g.tick();
      const r = g.s.round; seen.add(r.type + ':' + r.ph + (r.bonus ? ':' + r.bonus : ''));
      if (r.ph === 'wager') g.list().forEach((p, i) => g.setWager(p.id, [10, 25, 50, 100][i % 4]));
      if (r.ph === 'mark') { g.list().forEach((p, i) => g.setCorrect(p.id, (i + guard) % 3 !== 0)); g.confirmMarks(); continue; }
      if (r.ph === 'bonus' && r.bonus === 'dip') (r.spot || []).forEach((pid, i) => g.hostDip(pid, i));
      if (r.ph === 'bonus' && r.bonus === 'chests') { r.queue.slice().forEach((pid, i) => g.hostChest(pid, i % 3)); }
      if (r.ph === 'bonus' && r.bonus === 'classbox' && !r.box) { g.hostBox(1); assert.ok(r.box.amt > 0); }
      if (r.ph === 'bonus' && r.bonus === 'wheel' && r.wheel.st === 'wait') { g.hostSpin(); continue; }
      if (r.ph === 'bonus' && r.bonus === 'wheel' && r.wheel.st === 'spin') continue;
      g.next();
    }
    assert.equal(g.s.phase, 'podium', 'reached the podium; saw ' + [...seen].join(', '));
    assert.ok(seen.has('wager:ask'));
    if (scoring === 'screen') { assert.ok(seen.has('quickfire:mark')); assert.ok(g.list().some((p) => p.score > 0)); assert.ok(g.list().every((p) => p.score >= 0)); }
    for (let i = 0; i < 8; i++) g.next();
    assert.equal(g.s.podium.step, 5);
  });
}

test('trap doors: ghosts vote, a full house jams the trap, survivors get a bonus', () => {
  const show = makeShow({ durationSec: 600, rounds: ['doors', 'wager'] }, 6, 9);
  const { g, advance } = show;
  g.start(); advance(6000); g.tick();
  assert.equal(g.s.round.type, 'doors'); assert.equal(g.s.round.ph, 'pick');
  const send = (id, v) => g.handle({ t: 'door', id, tok: g.s.players[id].tok, k: g.s.round.step, v });
  // everyone behind door 0: whatever the trap is, either all are safe or it jams
  show.ids.forEach((id) => send(id, 0)); advance(300); g.tick(); advance(1200); g.tick();
  assert.equal(g.s.round.ph, 'drop');
  assert.equal(g.s.round.alive.length, 6, 'nobody falls when everyone shares a door (safe, or the trap jams)');
  advance(7000); g.tick(); assert.equal(g.s.round.ph, 'pick'); assert.equal(g.s.round.step, 2);
  // force a fall: three behind each of two doors, repeat until someone has fallen
  let guard = 0;
  while (g.s.round.type === 'doors' && g.s.round.alive.length === 6 && guard++ < 20) {
    if (g.s.round.ph === 'pick') { show.ids.forEach((id, i) => send(id, i % 3)); advance(300); g.tick(); advance(1200); g.tick(); }
    else { advance(7000); g.tick(); }
  }
  if (g.s.round.type === 'doors' && g.s.round.ph === 'drop') {
    assert.equal(g.s.round.alive.length, 4); assert.equal(g.s.round.fell.length, 2);
    const snap = g.snapshot(); const fallen = g.s.round.fell[0];
    assert.equal(snap.P[fallen].x.al, 0); assert.equal(snap.P[fallen].x.fell, 1);
    advance(7000); g.tick();
    if (g.s.round.ph === 'pick') {
      // the two ghosts vote for door 2; everyone alive stands behind door 2 and one behind door 1
      const alive = g.s.round.alive.slice(); const ghosts = show.ids.filter((id) => !alive.includes(id));
      ghosts.forEach((id) => send(id, 2)); alive.forEach((id, i) => send(id, i === 0 ? 1 : 2)); advance(300); g.tick(); advance(1200); g.tick();
      assert.equal(g.s.round.trap, 2, 'the ghosts chose the trap'); assert.deepEqual(g.s.round.alive, [alive[0]]);
      assert.ok(g.s.players[ghosts[0]].dr.pts > 0, 'ghosts score for catching players');
    }
  }
  for (let i = 0; i < 200 && g.s.round && g.s.round.type === 'doors'; i++) { advance(500); g.tick(); if (g.s.round && g.s.round.ph === 'pick') show.ids.forEach((id) => send(id, 1)); }
  assert.ok(g.s.history.some((h) => h.type === 'doors'));
  assert.ok(g.list().every((p) => p.score >= 0));
});

test('stop the clock: closest wins, bands score, nothing is shown early, three goes then scores', () => {
  const show = makeShow({ durationSec: 600, rounds: ['clock', 'wager'] }, 6, 11);
  const { g, advance, ids } = show;
  g.start(); advance(6000); g.tick();
  const r = () => g.s.round;
  assert.equal(r().type, 'clock'); assert.equal(r().ph, 'go'); assert.equal(r().step, 1);
  const target = r().near.target; assert.equal(target, 5000, 'the first target is always five seconds');
  assert.equal(g.snapshot().r.near.target, 5000, 'the target is public');
  const send = (id, v, k = r().step) => g.handle({ t: 'near', id, tok: g.s.players[id].tok, k, v });
  send(ids[0], 4000); assert.equal(g.s.players[ids[0]].ng, null, 'a stop before the clock starts is ignored');
  advance(4600); g.tick(); // clock is running
  const before = Object.fromEntries(ids.map((id) => [id, g.s.players[id].score]));
  send(ids[0], target + 23);   // bullseye (kept to a hundredth of a second: 5.02)
  send(ids[1], target - 120);  // very close
  send(ids[2], target + 300);  // close
  send(ids[3], target - 700);  // near
  send(ids[4], target + 4000); // miles off
  send(ids[0], target);        // a second go is ignored
  send(ids[1], target, 9);     // wrong go number is ignored
  let snap = g.snapshot();
  assert.deepEqual(snap.P[ids[0]].x.ng, { k: 1 }, 'only "has stopped" is shared before the results');
  assert.equal(r().ph, 'go', 'still waiting for the last player');
  advance(12000); g.tick();
  assert.equal(r().ph, 'res');
  const P = g.s.players; const m = r().mult; const ten = (n) => Math.round(n / 10) * 10;
  assert.equal(P[ids[0]].ng.v, target + 20, 'first stop stands');
  assert.equal(P[ids[0]].score - before[ids[0]], ten(200 * m) + ten(100 * m), 'bullseye plus the closest bonus');
  assert.equal(P[ids[1]].score - before[ids[1]], ten(150 * m));
  assert.equal(P[ids[2]].score - before[ids[2]], ten(100 * m));
  assert.equal(P[ids[3]].score - before[ids[3]], ten(60 * m));
  assert.equal(P[ids[4]].score - before[ids[4]], ten(30 * m));
  assert.equal(P[ids[5]].score - before[ids[5]], 0, 'no stop, no points');
  assert.deepEqual(r().res.order.slice(0, 2), [ids[0], ids[1]]);
  snap = g.snapshot();
  assert.equal(snap.P[ids[1]].x.ng.err, 120); assert.deepEqual(snap.r.res.top, [ids[0], ids[1], ids[2]]);
  // when everyone has stopped the results come straight away
  advance(9000); g.tick(); assert.equal(r().ph, 'go'); assert.equal(r().step, 2);
  advance(4600); g.tick(); ids.forEach((id, i) => send(id, r().near.target + i * 100));
  g.tick(); advance(1000); g.tick(); assert.equal(r().ph, 'res');
  assert.equal(P[ids[0]].st.close, 2);
  advance(9000); g.tick(); assert.equal(r().step, 3);
  advance(30000); g.tick(); assert.equal(r().ph, 'res', 'the go ends on its own if nobody stops');
  assert.equal(r().res.n, 0);
  advance(9000); g.tick(); assert.equal(r().ph, 'outro');
  const done = r().id; advance(8000); g.tick(); assert.notEqual(r().id, done, 'the show moves on to the next round');
});

test('how many: an array on the second go, close guesses score, exact is a bullseye', () => {
  const show = makeShow({ durationSec: 600, rounds: ['jar', 'wager'] }, 5, 23); // not normally in a 10 minute show: it takes a switched-off round's place
  const { g, advance, ids } = show;
  g.start(); advance(6000); g.tick();
  const r = () => g.s.round;
  assert.equal(r().type, 'jar'); assert.equal(r().ph, 'go');
  const send = (id, v) => g.handle({ t: 'near', id, tok: g.s.players[id].tok, k: r().step, v });
  let jar = r().near.jar; assert.equal(jar.mode, 'scatter'); assert.ok(jar.n >= 9 && jar.n <= 17);
  assert.equal(g.snapshot().r.near, undefined, 'the number is secret while they guess');
  advance(3500 + 3800 + 200); g.tick();
  const before = Object.fromEntries(ids.map((id) => [id, g.s.players[id].score]));
  send(ids[0], jar.n); send(ids[1], jar.n + 1); send(ids[2], jar.n * 3); send(ids[3], 'lots'); send(ids[4], -5);
  assert.equal(g.s.players[ids[3]].ng, null, 'a guess that is not a number is ignored');
  assert.equal(g.s.players[ids[4]].ng.v, 0, 'guesses are kept in range');
  advance(12000); g.tick(); assert.equal(r().ph, 'res');
  const m = r().mult; const ten = (n) => Math.round(n / 10) * 10; const P = g.s.players;
  assert.equal(P[ids[0]].score - before[ids[0]], ten(200 * m) + ten(100 * m));
  assert.equal(P[ids[1]].score - before[ids[1]], ten(150 * m), 'one away counts as very close');
  assert.equal(P[ids[2]].score - before[ids[2]], ten(30 * m));
  assert.equal(g.snapshot().r.near.target, jar.n, 'the number is shown with the results');
  advance(10000); g.tick(); assert.equal(r().step, 2);
  jar = r().near.jar; assert.equal(jar.mode, 'array'); assert.equal(jar.n, jar.rows * jar.cols);
  // two players tie for closest: both get the bonus
  advance(3500 + 3800 + 200); g.tick();
  const b2 = Object.fromEntries(ids.map((id) => [id, P[id].score]));
  send(ids[0], jar.n - 2); send(ids[1], jar.n + 2); send(ids[2], jar.n + 30);
  advance(12000); g.tick(); assert.equal(r().ph, 'res');
  assert.equal(P[ids[0]].score - b2[ids[0]], P[ids[1]].score - b2[ids[1]]);
  assert.ok(P[ids[0]].ng.top && P[ids[1]].ng.top && !P[ids[2]].ng.top);
  advance(10000); g.tick(); assert.equal(r().step, 3); assert.ok(r().near.jar.n >= 26);
});

test('no-question rounds keep their fixed length and the show still ends on time', () => {
  for (const durationSec of [600, 900, 1200]) {
    const show = makeShow({ durationSec }, 10, durationSec);
    const { elapsed } = runShow(show);
    const types = show.g.s.history.map((h) => h.type);
    assert.ok(types.includes('clock'), durationSec + ': stop the clock is in the show');
    assert.equal(types.includes('jar'), durationSec >= 900);
    assert.ok(elapsed / 1000 <= durationSec + 30 && elapsed / 1000 >= durationSec - 75, `${durationSec}: ended after ${elapsed / 1000}s`);
  }
});

test('a show of only no-question games still fills its time', () => {
  const show = makeShow({ durationSec: 300, rounds: ['clock', 'jar', 'wager'] }, 8, 31);
  const { elapsed } = runShow(show);
  const types = show.g.s.history.map((h) => h.type);
  assert.equal(show.g.s.phase, 'podium');
  assert.deepEqual(types.slice(0, 2), ['clock', 'jar']); assert.equal(types[types.length - 1], 'wager');
  assert.ok(types.length >= 4, 'a shorter extra game fills the gap before the final: ' + types.join(' > '));
  // (robot players answer the final question at once, so these test shows end a little early)
  assert.ok(elapsed / 1000 >= 300 - 95 && elapsed / 1000 <= 300 + 30, `ended after ${elapsed / 1000}s`);
});

test('plans', () => {
  assert.deepEqual(buildPlan({ ...DEFAULT_CFG, durationSec: 300 }).map((r) => r.type), ['quickfire', 'goldrush', 'wager']);
  assert.ok(buildPlan({ ...DEFAULT_CFG, durationSec: 600 }).some((r) => r.type === 'doors'));
  assert.ok(!buildPlan({ ...DEFAULT_CFG, play: 'paper', durationSec: 1200 }).some((r) => r.type === 'doors'));
  assert.deepEqual(buildPlan({ ...DEFAULT_CFG, durationSec: 600, rounds: ['boss', 'wager'] }).map((r) => r.type), ['boss', 'wager']);
  assert.deepEqual(buildPlan({ ...DEFAULT_CFG, durationSec: 600, rounds: ['wager'] }).map((r) => r.type), ['quickfire', 'wager']);
  assert.deepEqual(buildPlan({ ...DEFAULT_CFG, durationSec: 300, rounds: ['boss', 'jar', 'wager'] }).map((r) => r.type), ['boss', 'jar', 'wager'], 'rounds the teacher chose are used even in a short show');
  assert.deepEqual(buildPlan({ ...DEFAULT_CFG, durationSec: 600 }).map((r) => r.type), ['quickfire', 'goldrush', 'clock', 'boss', 'doors', 'wheel', 'wager']);
  assert.ok(!buildPlan({ ...DEFAULT_CFG, play: 'paper', durationSec: 1200 }).some((r) => r.type === 'clock' || r.type === 'jar'), 'device-only rounds never appear in a paper show');
  assert.ok(paperQuestionTotal({ ...DEFAULT_CFG, durationSec: 600 }) >= 8);
});

test('times tables generator', () => {
  const qs = genTimesTables({ tables: [6, 7, 8], count: 60 }, makeRng(1));
  assert.equal(qs.length, 60);
  for (const q of qs) {
    const [x, y] = q.q.split(' × ').map(Number);
    assert.equal(String(x * y), q.a);
    assert.ok([6, 7, 8].includes(x) || [6, 7, 8].includes(y));
    if (q.type === 'mc') { assert.equal(q.wrong.length, 3); assert.ok(!q.wrong.includes(q.a)); assert.equal(new Set(q.wrong).size, 3); }
  }
  assert.ok(qs.some((q) => q.type === 'open') && qs.some((q) => q.type === 'mc'));
  for (let a = 2; a <= 12; a++) for (let b = 2; b <= 12; b++) { const d = timesTableDistractors(a, b, makeRng(a * 13 + b)); assert.equal(new Set(d).size, 3); assert.ok(d.every((n) => n > 0 && n !== a * b)); }
});

test('pasting from a spreadsheet', () => {
  const tab = parsePasted('Question\tCorrect answer\tWrong 1\tWrong 2\tWrong 3\nWhat is 15% of 200?\t30\t15\t20\t35\nWhat is 7^2?\t49\n\nbroken row\n');
  assert.equal(tab.questions.length, 2); assert.equal(tab.skipped.length, 1);
  assert.equal(tab.questions[0].type, 'mc'); assert.deepEqual(tab.questions[0].wrong, ['15', '20', '35']);
  assert.equal(tab.questions[1].type, 'open');
  const csv = parsePasted('"What is 1,000 + 1?",1001,"1,000",1100\nHalf of 10,5');
  assert.equal(csv.questions[0].q, 'What is 1,000 + 1?'); assert.deepEqual(csv.questions[0].wrong, ['1,000', '1100']);
  assert.equal(csv.questions[1].type, 'open');
  const pipe = parsePasted('mc | 7 × 8 = ? | 56 | 54 | 63 | 48\nopen | 9 × 9 | 81');
  assert.equal(pipe.questions[0].a, '56'); assert.equal(pipe.questions[1].type, 'open');
  const round = parsePasted(toPasteText(tab.questions));
  assert.deepEqual(round.questions.map((q) => [q.q, q.a, q.wrong]), tab.questions.map((q) => [q.q, q.a, q.wrong]));
  assert.equal(cleanQuestion({ q: 'x', a: '1', wrong: ['1', ' 1 ', '2', '2'] }).wrong.length, 1);
});

test('marking typed answers', () => {
  assert.ok(isCorrectOpen('56', '56')); assert.ok(isCorrectOpen(' 56.0 ', '56')); assert.ok(isCorrectOpen('056', '56'));
  assert.ok(!isCorrectOpen('65', '56')); assert.ok(!isCorrectOpen('', '56'));
  assert.ok(isCorrectOpen('3/4', '3/4')); assert.ok(!isCorrectOpen('6/8', '3/4'), 'unsimplified fraction is not accepted');
  assert.ok(isCorrectOpen('x = 5', '5; x=5')); assert.ok(isCorrectOpen('5', '5; x=5'));
  assert.ok(isCorrectOpen('1,000', '1000')); assert.ok(isCorrectOpen('Seven', 'seven'));
  assert.ok(isCorrectOpen('-3', '−3')); assert.ok(isCorrectOpen('0.5', '.5'));
});

test('maths formatting is safe and tidy', () => {
  assert.equal(mathHtml('3 x 4'), '3 × 4'); assert.equal(mathHtml('3*4'), '3 × 4');
  assert.ok(mathHtml('7^2').includes('<sup>2</sup>'));
  assert.ok(mathHtml('1/2 + 3/4').match(/class="frac"/g).length === 2);
  assert.ok(mathHtml('sqrt(16)').includes('√'));
  assert.ok(!mathHtml('<img src=x onerror=alert(1)>').includes('<img'));
  assert.equal(mathHtml('3x + 2 = 17'), '3x + 2 = 17');
});

test('names', () => {
  assert.equal(cleanName('  Sam   W  '), 'Sam W'); assert.equal(cleanName('<b>x</b>'), 'bx/b');
  for (const bad of ['fuck', 'F.U.C.K', 'sh1t', 'a55', 'big poo', 'xXshitXx', 'Hitler']) assert.ok(isRude(bad), bad);
  for (const ok of ['Class Act', 'Grape', 'Essex Sam', 'Peacock', 'Scunthorpe', 'Dickens', 'Hassan', 'Cassie', 'Player 1', 'Killer Whale', 'Butterfly', 'Sussex']) assert.ok(!isRude(ok), ok);
  assert.ok(sillyName(makeRng(3)).split(' ').length === 2);
  assert.equal(deobf('').length, 0);
});
