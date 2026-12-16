const miniIcon = k => { const f = info(k); return `<i style="--tc:${f.col}">${f.icon}</i>`; };
const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');
const tk = t => t === 'SPIN' ? 'WHEEL' : t;
const CALLOUT = { ROB: 'who you want to rob', KILL: 'who you want to kill', PRESENT: 'who gets your present of 2 gold', SWAP: 'who you want to swap gold with', CANNON: 'who to fire your cannonball at', HOOK: 'who you want to hook', MUTINY: 'which two pirates should swap gold', TELESCOPE: 'which 3 pirates you want to spy on', WIPE: 'which square to wipe out', CHOOSE: 'which square should be called next', MAP: 'where to hide your Treasure Map (whisper it!)', SPIN: 'that you need a spin of the Wheel' };
const ASK = { ROB: 'Who will you rob?', KILL: 'Who will you kill?', PRESENT: 'Who gets 2 gold?', SWAP: 'Who will you swap gold with?', CANNON: 'Who will you fire at?', HOOK: 'Who will you hook?', MUTINY: 'Pick two pirates to swap gold', TELESCOPE: 'Pick 3 pirates to spy on', WIPE: 'Tap a square to wipe out', CHOOSE: 'Tap the next square to call', MAP: 'Tap a square to hide your map' };
const nNeeded = (a, others) => NEEDS[a.type] === 'two' ? 2 : NEEDS[a.type] === 'three' ? Math.min(3, others) : 1;

/* ================= HOST ================= */
let g = null, hnet = null, hkey = null, online = new Set(), hmode = null, snaps = [], rolling = false;
let pubTimer = null, saveTimer = null, lastPub = 0, autoLeft = 0, spinQueue = [], revQueue = [], seenFeed = 0, capSel = [], capSq = null;
const DEFAULT_SETTINGS = { targetMode: 'timer', targetSecs: 20, spinSecs: 20, endMode: 'all', maxCalls: 30, autoCall: false, autoSecs: 20, wheelOff: [], secret: false, extras: [] };

function newGame(code) {
  return { v: 2, code, phase: 'lobby', settings: { ...DEFAULT_SETTINGS }, players: {}, order: [], called: [], removed: [], nextQ: [], pending: [], feed: [], seq: 0, aseq: 0, fx: 0, nseq: 0, lastCall: null, headAid: null, wheelSegs: wheelSegments([]), created: Date.now() };
}
async function hostBegin(code, key, state) {
  g = state; hkey = key;
  g.settings = { ...DEFAULT_SETTINGS, ...g.settings };
  seenFeed = g.seq || 0;
  store.set('pirate-live-host', { code, key, local: LOCAL });
  g.pending.filter(a => a.status === 'spinning').forEach(a => Engine.finishSpin(g, a.aid));
  show('vHost');
  $('#hCodeBadge').textContent = code; $('#hBigCode').textContent = code; $('#hUrl').textContent = shortUrl();
  hnet = await connect(code, 'host', 'host', hostMsg, ids => { online = new Set(ids); hRender(); }, st => { setConn($('#hConn'), st); if (st === 'SUBSCRIBED') pubNow(); });
  hRender(); pubNow();
  setInterval(hostTick, 400);
}
function sendH(m) { if (hnet) hnet.send(m); }
function pubState() {
  const now = Date.now(), sec = g.settings.secret;
  Engine.sort(g);
  return {
    code: g.code, phase: g.phase, mode: g.settings.targetMode, secret: sec, extras: g.settings.extras, wheelSegs: g.wheelSegs,
    players: g.order.map(id => { const p = g.players[id]; return { id, name: p.name, gold: p.gold, bank: p.bank, shield: p.shield, mirror: p.mirror, ready: !!p.grid, kicked: p.kicked, on: online.has(id), maps: p.maps || [], note: p.note || null, scope: p.scope || null }; }),
    called: g.called, removed: g.removed, nextQ: g.nextQ,
    pending: g.pending.map(a => ({ aid: a.aid, pid: a.pid, type: a.type, status: a.status, left: a.ends ? Math.max(0, a.ends - now) : 0, idx: a.status === 'spinning' ? a.idx : undefined })),
    feed: g.feed.filter(f => !(sec && f.priv)).slice(-25), lastCall: g.lastCall, seq: g.seq
  };
}
function pubNow() { if (!g) return; lastPub = Date.now(); clearTimeout(pubTimer); pubTimer = null; sendH({ t: 'state', s: pubState() }); }
function pub() { if (pubTimer) return; const wait = Math.max(0, 400 - (Date.now() - lastPub)); pubTimer = setTimeout(pubNow, wait); }
function persist() { clearTimeout(saveTimer); saveTimer = setTimeout(() => API.save(g.code, hkey, g).catch(e => { console.warn(e); toast('Could not save to the server. The game will keep going.'); }), 800); }
function changed() { pub(); persist(); hRender(); hostEffects(); checkEnd(); }
function sendYou(p) { sendH({ t: 'you', pid: p.id, name: p.name, grid: p.grid, kicked: p.kicked }); }
const mode = () => g.settings.targetMode;

function hostMsg(m) {
  if (!g || !m || typeof m !== 'object' || typeof m.pid !== 'string' || !/^[a-z0-9]{6,40}$/i.test(m.pid)) return;
  const p = g.players[m.pid];
  switch (m.t) {
    case 'join': {
      if (p) { sendYou(p); pub(); return; }
      const name = cleanName(m.name); if (!name || g.phase === 'ended' || g.order.length >= 80) return;
      const names = new Set(Engine.active(g).map(q => q.name.toLowerCase()));
      let nm = name, k = 2; while (names.has(nm.toLowerCase())) nm = name + ' ' + (k++);
      const np = g.players[m.pid] = { id: m.pid, name: nm, gold: 0, bank: 0, shield: 0, mirror: 0, grid: null, kicked: false, maps: [] };
      g.order.push(m.pid);
      if (g.phase === 'playing') np.grid = randomGrid(g.settings.extras);
      Engine.feed(g, `${nm} joined the crew`, 'join');
      SND.pop(); sendYou(np); changed(); break;
    }
    case 'hello': if (p) sendYou(p); else sendH({ t: 'unknown', pid: m.pid }); pub(); break;
    case 'grid':
      if (!p || p.kicked) return;
      if (g.phase !== 'lobby' || !validGrid(m.grid, g.settings.extras)) { sendYou(p); return; }
      p.grid = m.grid.slice(); Engine.feed(g, `${p.name} locked in their grid`, 'ready'); sendYou(p); changed(); break;
    case 'unlock':
      if (!p || g.phase !== 'lobby') return; p.grid = null; sendYou(p); changed(); break;
    case 'act':
      if (!p || p.kicked || g.phase !== 'playing' || mode() === 'captain') return;
      if (Engine.lock(g, m.aid, m.pid, { target: m.target, targets: m.targets, square: m.square })) { SND.pop(); changed(); } else pubNow();
      break;
    case 'spin': {
      if (!p || p.kicked || g.phase !== 'playing' || mode() === 'captain') return;
      const h = Engine.head(g);
      if (!h || h.aid !== m.aid || busy()) { pubNow(); return; }
      const a = Engine.startSpin(g, m.aid, m.pid); if (a) { queueSpin(a); changed(); } else pubNow();
      break;
    }
  }
}

/* ---- the Wheel and reveals on the big board ---- */
function queueSpin(a) { sendH({ t: 'spin', pid: a.pid, aid: a.aid, idx: a.idx }); spinQueue.push(a.aid); runSpins(); }
let spinning = false, hWheel = null, hWheelKey = '';
async function runSpins() {
  if (spinning) return; spinning = true;
  while (spinQueue.length) {
    const aid = spinQueue.shift(), a = g.pending.find(x => x.aid === aid);
    if (!a || a.status !== 'spinning') continue;
    const key = g.wheelSegs.join(',');
    if (!hWheel || hWheelKey !== key) { hWheel = makeWheel($('#hWheel'), g.wheelSegs); hWheelKey = key; }
    $('#spinWho').textContent = `${g.players[a.pid].name} is spinning the Wheel!`;
    $('#hSpinRes').innerHTML = '';
    openModal('spinOv');
    await Promise.race([hWheel.spinTo(a.idx), sleep(7000)]);
    const k = Engine.finishSpin(g, aid);
    if (k) {
      const f = info(k); soundFor(k);
      $('#hSpinRes').innerHTML = `${tileHtml(k)}<div class="big">${esc(f.kind === 'gold' ? goldVal(k) + ' gold!' : SILLY[k] ? SILLY[k].text : f.name + '!')}</div>`;
      seenFeed = g.seq; changed();
      await sleep(SILLY[k] ? 4500 : 2400);
    }
  }
  closeModal('spinOv'); spinning = false; hRender(); advance(); checkEnd();
}
function showReveals(evs) { revQueue.push(...evs); runReveals(); }
let revealing = false;
async function runReveals() {
  if (revealing) return; revealing = true;
  while (revQueue.length) {
    const e = revQueue.shift();
    if (e.kind === 'silly') { $('#revBody').innerHTML = `${tileHtml(e.k)}<div class="who">${esc(e.name)}</div><div class="big">${esc(SILLY[e.k].text)}</div>`; SND.fanfare(); }
    else if (e.kind === 'global') { $('#revBody').innerHTML = `${tileHtml(e.k)}<div class="big">${esc(e.text)}</div>`; e.k === 'KRAKEN' ? SND.boom() : SND.zap(); }
    else {
      const A = g.players[e.a];
      $('#revBody').innerHTML = `${tileHtml(e.type)}<div class="who">${esc(A ? A.name : '?')}</div><div class="big">${esc(e.text)}</div>`;
      e.out === 'gift' ? SND.coin() : e.out === 'blocked' || e.out === 'miss' ? SND.pop() : e.out === 'square' || e.out === 'peek' ? SND.reveal() : e.type === 'KILL' ? SND.boom() : SND.zap();
    }
    openModal('revOv');
    await sleep(e.kind === 'silly' ? 4500 : 3000);
  }
  closeModal('revOv'); revealing = false; hRender(); advance(); checkEnd();
}
function hostEffects() {
  const fresh = g.feed.filter(f => f.n > seenFeed); seenFeed = g.seq;
  const evs = fresh.filter(f => f.kind === 'global').map(f => ({ kind: 'global', k: f.type, text: f.text }));
  if (evs.length) showReveals(evs);
}
function busy() { return rolling || spinning || revealing; }

/* ---- the ordered queue: one ticked square at a time, top to bottom ---- */
function doResolve(a) {
  const ev = Engine.resolve(g, a);
  if (ev) showReveals([ev]);
  capSel = []; capSq = null;
  changed();
}
function advance() {
  if (!g || g.phase !== 'playing' || busy()) return;
  const a = Engine.head(g);
  if (!a) { g.headAid = null; return; }
  if (g.headAid !== a.aid) {
    g.headAid = a.aid; capSel = []; capSq = null;
    a.ends = mode() === 'timer' ? Date.now() + (a.type === 'SPIN' ? g.settings.spinSecs : g.settings.targetSecs) * 1000 : 0;
    if (mode() === 'captain' && NEEDS[a.type] === 'square') setHMode('cap');
    changed(); return;
  }
  if (a.type === 'SPIN') {
    if (a.status === 'wait' && mode() === 'timer' && a.ends && Date.now() >= a.ends) { const s = Engine.startSpin(g, a.aid); if (s) { queueSpin(s); changed(); } }
    return;
  }
  if (a.status === 'locked' && mode() !== 'teacher') return doResolve(a);
  if (a.status === 'wait' && mode() === 'timer' && a.ends && Date.now() >= a.ends) { Engine.autoAnswer(g, a); changed(); }
}
function hostTick() {
  if (!g || g.phase !== 'playing') return;
  advance();
  if (g.settings.autoCall && !g.pending.length && !busy() && !hmode && !$$('.overlay').some(o => !o.hidden)) {
    autoLeft -= .4;
    if (autoLeft <= 0) { autoLeft = g.settings.autoSecs; callNext(); }
    $('#hAuto').textContent = `Auto: ${Math.max(0, Math.ceil(autoLeft))}s`;
  }
  if (Date.now() - lastPub > 5000) pubNow();
  const h = g.pending[0]; if (h && h.ends) { const el = $('#qTimer'); if (el) el.textContent = Math.max(0, Math.ceil((h.ends - Date.now()) / 1000)) + 's'; }
}

/* ---- calling squares ---- */
function snapshot() { snaps.push(JSON.stringify(g)); if (snaps.length > 20) snaps.shift(); }
function callAt(i, by) {
  snapshot();
  if (!Engine.call(g, i, by)) { snaps.pop(); return; }
  const res = Object.values(g.lastCall.results);
  res.some(x => x === 'BOMB' || x === 'KILL') && !g.settings.secret ? SND.boom() : SND.reveal();
  changed(); advance();
}
function callNext() {
  if (g.phase !== 'playing') return;
  if (g.pending.length || busy()) { toast('Deal with the pirates’ turns first.'); return; }
  const av = Engine.available(g); if (!av.length) return;
  let i, by = 'random';
  if (g.nextQ.length) { i = g.nextQ[0].i; by = 'choose'; } else i = pick(av);
  rolling = true; hRender();
  const el = $('#hNow'); el.classList.add('rolling');
  $('#hBy').textContent = by === 'choose' ? `Chosen by ${g.players[g.nextQ[0].pid].name}…` : 'Drumroll…';
  SND.drum();
  const t0 = performance.now();
  const iv = setInterval(() => {
    el.textContent = lab(pick(av));
    if (performance.now() - t0 > 1100) { clearInterval(iv); rolling = false; el.classList.remove('rolling'); callAt(i, by); }
  }, 70);
}
function setHMode(m) {
  hmode = m;
  $('#hBoard').classList.toggle('picking', m === 'pick' || m === 'remove');
  $('#hBoard').classList.toggle('capping', m === 'cap');
  $('#hPick').classList.toggle('on', m === 'pick'); $('#hRemove').classList.toggle('on', m === 'remove');
  $('#hBoard').__h = null; hRender();
}
$('#hBoard').addEventListener('click', e => {
  const c = e.target.closest('.cell'); if (!c || !hmode || !g) return;
  const i = +c.dataset.i;
  if (hmode === 'cap') { const a = g.pending[0]; if (a && capSquares(a).includes(i)) { capSq = i; $('#hBoard').__h = null; hRender(); } return; }
  if (!Engine.available(g).includes(i)) return;
  if (hmode === 'pick') { if (g.pending.length || busy()) { toast('Deal with the pirates’ turns first.'); return; } setHMode(null); callAt(i, 'pupil'); return; }
  snapshot(); Engine.remove(g, i); SND.bad(); setHMode(null); changed();
});
$('#hCall').onclick = () => { SND.unlock(); if (hmode !== 'cap') setHMode(null); callNext(); };
$('#hPick').onclick = () => setHMode(hmode === 'pick' ? null : 'pick');
$('#hRemove').onclick = () => setHMode(hmode === 'remove' ? null : 'remove');
$('#hUndo').onclick = () => {
  if (!snaps.length || busy()) return;
  const old = JSON.parse(snaps.pop());
  for (const id of g.order) if (!old.players[id]) { old.players[id] = { ...g.players[id], gold: 0, bank: 0, shield: 0, mirror: 0, maps: [] }; old.order.push(id); }
  for (const id of old.order) if (g.players[id] && g.players[id].kicked) old.players[id].kicked = true;
  old.settings = g.settings; old.seq = g.seq; old.fx = g.fx; old.aseq = g.aseq; old.nseq = g.nseq; old.feed = g.feed; old.headAid = null;
  g = old; seenFeed = g.seq;
  Engine.feed(g, 'The captain undid the last move', 'info');
  setHMode(null); SND.pop(); changed(); pubNow();
};
$('#hAuto').onclick = () => { g.settings.autoCall = !g.settings.autoCall; autoLeft = g.settings.autoSecs; changed(); };
$('#hStart').onclick = () => {
  for (const p of Engine.active(g)) if (!p.grid) { p.grid = randomGrid(g.settings.extras); sendYou(p); }
  g.phase = 'playing'; Engine.feed(g, 'The game has begun!', 'call'); SND.fanfare(); changed(); pubNow();
};
$('#hEnd').onclick = () => { if (g.phase === 'ended') { showPodium(); return; } confirmBox('End the game?', 'Everyone will see the final gold totals.', endGame); };
function endGame() { g.phase = 'ended'; g.pending = []; Engine.feed(g, 'Game over!', 'call'); setHMode(null); changed(); pubNow(); showPodium(); SND.fanfare(); }
function checkEnd() {
  if (!g || g.phase !== 'playing' || g.pending.length || busy()) return;
  const s = g.settings;
  if ((s.endMode === 'all' && Engine.available(g).length === 0) || (s.endMode === 'calls' && g.called.length >= s.maxCalls)) endGame();
}
function ranked(list) { return [...list].filter(p => !p.kicked).sort((a, b) => (b.gold + b.bank) - (a.gold + a.bank)); }
function podiumHtml(list) {
  const r = ranked(list);
  const spot = (p, cls, n) => p ? `<div class="${cls}"><span class="nm">${esc(p.name)}</span><span class="sc">${p.gold + p.bank} gold</span><span class="blk">${n}</span></div>` : '<div></div>';
  return { top: spot(r[1], 'p2', 2) + spot(r[0], 'p1', 1) + spot(r[2], 'p3', 3), rest: r.slice(3).map((p, i) => `${i + 4}. ${esc(p.name)} (${p.gold + p.bank})`).join(' · ') };
}
function showPodium() {
  const h = podiumHtml(Engine.active(g)); $('#podium').innerHTML = h.top; $('#endRest').innerHTML = h.rest;
  $('#endBtns').innerHTML = '<button class="btn" id="hAgain" type="button">New game</button>';
  $('#hAgain').onclick = () => confirmBox('Start a new game?', 'You will get a new code for pupils to join.', () => { store.del('pirate-live-host'); location.href = pageUrl() + (LOCAL ? '&' : '?') + 'host'; });
  openModal('endOv');
}
function kick(id) {
  const p = g.players[id]; if (!p) return;
  confirmBox(`Remove ${p.name}?`, 'They will be taken out of the game.', () => {
    p.kicked = true; g.pending = g.pending.filter(a => a.pid !== id);
    Engine.feed(g, `${p.name} was removed from the game`, 'info'); sendH({ t: 'kicked', pid: id }); changed();
  });
}
document.addEventListener('click', e => { const b = e.target.closest('[data-kick]'); if (b && g) kick(b.dataset.kick); });

/* ---- host rendering ---- */
function modesHtml() {
  const s = g.settings, m = { timer: 'Pupils choose, time limit', teacher: 'Pupils choose, you reveal', captain: 'Complete control' }[s.targetMode];
  return `<span>${m}</span>${s.secret ? '<span>Secret mode</span>' : ''}${s.extras.length ? `<span>${s.extras.length} extra square${s.extras.length > 1 ? 's' : ''}</span>` : ''}`;
}
function hRender() {
  if (!g) return;
  const lobby = g.phase === 'lobby', sec = g.settings.secret;
  $('#hLobby').hidden = !lobby; $('#hPlay').hidden = lobby;
  $('#hEnd').textContent = g.phase === 'ended' ? 'Final gold' : 'End game';
  setHTML($('#hModes'), modesHtml());
  sndBtns();
  if (lobby) {
    const act = Engine.active(g);
    $('#hCrewTitle').textContent = `Crew (${act.length})`;
    setHTML($('#hCrew'), act.length ? act.map(p => `<span class="chip ${p.grid ? 'ready' : ''}"><i class="dot ${online.has(p.id) ? 'on' : ''}"></i>${esc(p.name)}<button type="button" data-kick="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">×</button></span>`).join('') : '<span class="hint">Waiting for pirates to join…</span>');
    $('#hStart').disabled = !act.length;
    $('#hStart').textContent = act.length ? `Start the game (${act.filter(p => p.grid).length}/${act.length} ready)` : 'Start the game';
    return;
  }
  $('#hPlay').classList.toggle('secret', sec);
  const a0 = g.pending[0], capOk = hmode === 'cap' && a0 ? capSquares(a0) : [];
  let bh = boardHtml({ called: g.called, removed: g.removed, last: g.lastCall ? g.lastCall.i : -1, next: g.nextQ.map(q => q.i) });
  if (hmode === 'cap') bh = bh.replace(/data-i="(\d+)"/g, (m0, n) => `data-i="${n}"`).replace(/class="cell open([^"]*)" data-i="(\d+)"/g, (m0, rest, n) => `class="cell open${rest}${capOk.includes(+n) ? ' ok' : ''}${capSq === +n ? ' sel' : ''}" data-i="${n}"`);
  setHTML($('#hBoard'), bh);
  if (!rolling) {
    const lc = g.lastCall;
    $('#hNow').textContent = lc ? lab(lc.i) : '?';
    let by = lc ? (lc.by === 'choose' || lc.by === 'pupil' ? 'Chosen by a pirate' : `Square ${lc.n} of the game`) : 'Press “Call a square” to begin';
    if (g.nextQ.length) by += ` · Next: ${lab(g.nextQ[0].i)}`;
    $('#hBy').textContent = by;
    setHTML($('#hGot'), lc ? gotHtml(lc.results) : '');
  }
  const left = Engine.available(g).length;
  $('#hCall').disabled = rolling || left === 0 || g.phase !== 'playing';
  $('#hCall').textContent = g.pending.length ? 'Finish the turns first' : g.nextQ.length ? `Call ${lab(g.nextQ[0].i)} (chosen)` : 'Call a square';
  $('#hUndo').disabled = !snaps.length || g.phase !== 'playing';
  $('#hAuto').classList.toggle('on', g.settings.autoCall);
  if (!g.settings.autoCall) $('#hAuto').textContent = 'Auto: off';
  hRenderQueue();
  $('#hLbBox').hidden = sec;
  if (!sec) {
    const r = ranked(g.order.map(id => g.players[id])), max = Math.max(1, ...r.map(p => p.gold + p.bank));
    const pip = (n, k) => n ? `<span class="pips">${Array.from({ length: Math.min(n, 3) }, () => `<i>${ICON[k]}</i>`).join('')}</span>` : '';
    setHTML($('#hLb'), r.map((p, i) => `<div class="lbr ${online.has(p.id) ? '' : 'off'}"><span class="bar" style="width:${(p.gold + p.bank) / max * 100}%"></span><span class="rk">${i + 1}</span><span class="nm">${esc(p.name)}${pip(p.shield, 'SHIELD')}${pip(p.mirror, 'MIRROR')}<small>${p.gold} on hand · ${p.bank} banked</small></span><span class="tot">${p.gold + p.bank}</span></div>`).join('') || '<span class="hint">No pirates yet.</span>');
  }
  setHTML($('#hFeed'), g.feed.filter(f => !(sec && f.priv)).slice(-40).reverse().map(f => `<div class="${esc(f.kind)}">${esc(f.text)}</div>`).join(''));
}
function gotHtml(res) {
  const by = {}, sec = g.settings.secret;
  for (const [pid, k] of Object.entries(res)) {
    const p = g.players[pid]; if (!p || p.kicked) continue;
    if (sec && !TICKED.has(k)) continue;
    const key = isGold(k) ? 'gold' : k; (by[key] = by[key] || []).push(p.name);
  }
  return Object.entries(by).map(([k, names]) => k === 'gold' ? `<span>${miniIcon('g5')}${names.length} got gold</span>` : `<span>${miniIcon(k)}${esc(info(k).name)}: ${esc(names.join(', '))}</span>`).join('');
}
function capSquares(a) {
  if (NEEDS[a.type] !== 'square') return [];
  const p = g.players[a.pid];
  return a.type === 'MAP' ? Engine.available(g).filter(i => !(p.maps || []).includes(i)) : Engine.pickable(g);
}
function hRenderQueue() {
  const box = $('#hQueueBox');
  if (!g || g.phase !== 'playing' || !g.pending.length) { box.hidden = true; if (hmode === 'cap') setHMode(null); return; }
  box.hidden = false;
  const [a, ...rest] = g.pending, p = g.players[a.pid], m = mode(), need = NEEDS[a.type];
  const others = Engine.others(g, a.pid);
  let body = '', btns = '';
  if (m === 'captain') {
    if (need === 'spin') btns = `<button class="btn orange" data-q="spin" type="button" ${a.status !== 'wait' ? 'disabled' : ''}>Spin the Wheel for ${esc(p.name)}</button>`;
    else if (need === 'square') { body = `<div class="s">${capSq == null ? 'Click a glowing square on the board.' : `Chosen: <b>${lab(capSq)}</b>`}</div>`; btns = `<button class="btn" data-q="go" type="button" ${capSq == null ? 'disabled' : ''}>Do it</button>`; }
    else {
      const n = nNeeded(a, others.length);
      body = `<div class="s">${esc(ASK[a.type])}${n > 1 ? ` (${capSel.length}/${n})` : ''}</div><div class="names">${others.map(q => `<button type="button" data-t="${esc(q.id)}" class="${capSel.includes(q.id) ? 'sel' : ''}">${esc(q.name)}</button>`).join('')}</div>`;
      btns = `<button class="btn" data-q="go" type="button" ${capSel.length !== n ? 'disabled' : ''}>Do it</button>`;
    }
    btns += `<button class="btn small ghost" data-q="skip" type="button">Skip</button>`;
  } else {
    const st = a.status === 'locked' ? 'Locked in' : a.status === 'spinning' ? 'Spinning…' : need === 'spin' ? 'Waiting to spin…' : 'Choosing…';
    body = `<div class="s">${st}${a.ends && a.status === 'wait' ? ' · <span id="qTimer"></span>' : ''}</div>`;
    if (m === 'teacher' && a.status === 'locked') btns = `<button class="btn" data-q="reveal" type="button">Reveal</button>`;
    if (a.status === 'wait') btns += `<button class="btn small ghost" data-q="auto" type="button">${need === 'spin' ? 'Spin for them' : 'Pick for them'}</button>`;
  }
  const head = `<div class="qhead"><div class="qtop">${tileHtml(tk(a.type))}<div><div class="t">${esc(p ? p.name : '?')}: ${esc(label(a.type))}</div>${a.src === 'wheel' ? '<div class="s">from the Wheel</div>' : ''}</div></div>${body}<div class="qbtns">${btns}</div></div>`;
  const nxt = rest.length ? `<div class="qnext">${rest.map(x => `<div class="qrow">${tileHtml(tk(x.type))}<span>${esc(g.players[x.pid] ? g.players[x.pid].name : '?')}: ${esc(label(x.type))}</span><span class="st ${x.status === 'locked' ? 'ok' : ''}">${m === 'captain' ? '' : x.status === 'locked' ? 'Locked in' : x.type === 'SPIN' ? 'Waits for turn' : 'Choosing…'}</span></div>`).join('')}</div>` : '';
  if (setHTML($('#hQueue'), head + nxt)) { const t = $('#qTimer'); if (t && a.ends) t.textContent = Math.max(0, Math.ceil((a.ends - Date.now()) / 1000)) + 's'; }
}
$('#hQueue').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !g) return;
  const a = g.pending[0]; if (!a) return;
  if (b.dataset.t) {
    const n = nNeeded(a, Engine.others(g, a.pid).length), id = b.dataset.t;
    if (capSel.includes(id)) capSel = capSel.filter(x => x !== id); else if (n === 1) capSel = [id]; else if (capSel.length < n) capSel.push(id);
    $('#hQueue').__h = null; hRenderQueue(); return;
  }
  const q = b.dataset.q;
  if (q === 'spin' || (q === 'auto' && a.type === 'SPIN')) { if (busy()) return; const s = Engine.startSpin(g, a.aid); if (s) { queueSpin(s); changed(); } }
  else if (q === 'go') {
    const need = NEEDS[a.type], ans = need === 'square' ? { square: capSq } : need === 'one' ? { target: capSel[0] } : { targets: capSel };
    if (Engine.lock(g, a.aid, null, ans)) { if (need === 'square') setHMode(null); doResolve(a); }
  }
  else if (q === 'skip') { g.pending = g.pending.filter(x => x !== a); Engine.feed(g, `The captain skipped ${g.players[a.pid].name}'s ${label(a.type)}`, 'info'); if (hmode === 'cap') setHMode(null); changed(); advance(); }
  else if (q === 'reveal') doResolve(a);
  else if (q === 'auto') { Engine.autoAnswer(g, a); changed(); advance(); }
});

/* ---- settings ---- */
function openSettings() {
  const s = g.settings, lobby = g.phase === 'lobby';
  $$('#sMode button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === s.targetMode)));
  $$('#sEnd button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === s.endMode)));
  $('#sModeHint').textContent = { timer: 'Pupils choose on their devices. When it’s their turn they get the time limit, then a random choice is made for them. Turns go in order, top to bottom.', teacher: 'Pupils choose on their devices. Each locked-in choice waits on your board until you reveal it, in order, top to bottom.', captain: 'Pupils call out their choice and you pick it on the board: who they rob, which square, and the Wheel spin. Their devices just tell them what they got.' }[s.targetMode];
  $('#sSecsWrap').hidden = s.targetMode !== 'timer';
  $('#sSecs').value = String(s.targetSecs); $('#sMax').value = s.maxCalls; $('#sAuto').value = String(s.autoSecs);
  $('#sSecret').checked = !!s.secret;
  $('#sMaxWrap').hidden = s.endMode !== 'calls';
  const gs = goldSet(s.extras).map(([v, n]) => `${n} × ${v}`).join(', ');
  $('#sExtraHint').textContent = (lobby ? 'Each one you switch on replaces a 1 gold square (then 2s). ' : 'These can only be changed before the game starts. ') + `Gold now: ${gs}.`;
  $('#sExtras').innerHTML = EXTRA_KEYS.map(k => `<label title="${esc(EXTRAS[k].desc)}"><input type="checkbox" data-x="${k}" ${s.extras.includes(k) ? 'checked' : ''} ${lobby ? '' : 'disabled'}> <span style="width:28px;height:28px;flex:none">${EXTRAS[k].icon}</span>${esc(EXTRAS[k].name)}</label>`).join('') + `<p class="hint" style="grid-column:1/-1;color:#7a5428;margin:0">${EXTRA_KEYS.map(k => `<b>${esc(EXTRAS[k].name)}:</b> ${esc(EXTRAS[k].desc)}`).join(' ')}</p>`;
  $('#sWheel').innerHTML = WHEEL_OPTIONAL.map(k => `<label><input type="checkbox" data-k="${k}" ${s.wheelOff.includes(k) ? '' : 'checked'}> ${esc(info(k).name)}</label>`).join('');
  openModal('setModal');
}
$('#hSet').onclick = openSettings; $('#hSet2').onclick = openSettings;
$('#hRules').onclick = () => { $('#rulesBody').innerHTML = rulesHtml(g ? g.settings.extras : []); openModal('rulesModal'); };
$('#sMode').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  g.settings.targetMode = b.dataset.v; g.headAid = null;
  g.pending.forEach(a => { a.ends = 0; });
  if (b.dataset.v === 'captain') g.pending.forEach(a => { if (a.status === 'locked') { a.status = 'wait'; a.ans = null; } });
  setHMode(null); openSettings(); changed(); advance();
};
$('#sSecret').onchange = e => { g.settings.secret = e.target.checked; changed(); pubNow(); };
$('#sExtras').onchange = e => {
  const k = e.target.dataset.x; if (!k || g.phase !== 'lobby') return;
  const s = g.settings; s.extras = e.target.checked ? EXTRA_KEYS.filter(x => s.extras.includes(x) || x === k) : s.extras.filter(x => x !== k);
  for (const p of Engine.active(g)) if (p.grid) { p.grid = null; sendYou(p); }
  openSettings(); changed(); pubNow();
};
$('#sEnd').onclick = e => { const b = e.target.closest('button'); if (!b) return; g.settings.endMode = b.dataset.v; openSettings(); changed(); };
$('#sSecs').onchange = e => { g.settings.targetSecs = g.settings.spinSecs = +e.target.value; changed(); };
$('#sMax').onchange = e => { g.settings.maxCalls = Math.max(1, Math.min(49, +e.target.value || 30)); changed(); };
$('#sAuto').onchange = e => { g.settings.autoSecs = +e.target.value; autoLeft = g.settings.autoSecs; changed(); };
$('#sWheel').onchange = e => {
  const k = e.target.dataset.k; if (!k) return;
  if (g.pending.some(a => a.status === 'spinning')) { toast('Wait until the Wheel stops spinning.'); e.target.checked = !e.target.checked; return; }
  g.settings.wheelOff = e.target.checked ? g.settings.wheelOff.filter(x => x !== k) : [...g.settings.wheelOff, k];
  g.wheelSegs = wheelSegments(g.settings.wheelOff); changed();
};
function hostStart() {
  show('vHostStart');
  const saved = store.get('pirate-live-host', null);
  if (saved && !!saved.local === LOCAL) { const b = $('#hResume'); b.hidden = false; b.textContent = `Resume game ${saved.code}`; b.onclick = async () => { $('#hErr').textContent = ''; try { const s = await API.load(saved.code, saved.key); if (!s) throw new Error('not found'); hostBegin(saved.code, saved.key, s); } catch (e) { $('#hErr').textContent = 'That game could not be found. Start a new one.'; } }; }
  $('#hNew').onclick = async () => {
    SND.unlock(); $('#hErr').textContent = ''; $('#hNew').disabled = true;
    try { const { code, key } = await API.create(); const s = newGame(code); await API.save(code, key, s).catch(() => { }); hostBegin(code, key, s); }
    catch (e) { console.error(e); $('#hErr').textContent = 'Could not reach the game server. Check the internet connection and try again.'; $('#hNew').disabled = false; }
  };
}

/* ================= PUPIL ================= */
let P = null, pnet = null, pub_ = null, myGrid = null, draft = null, sel = null, choice = [], lastSent = null, lastHeard = 0, seenCall = 0, seenPFeed = 0, seenNote = 0, seenScope = 0, pWheel = null, pSpinShow = null, extrasKey = null;
function pidFor(code, name) { const k = 'pirate-pid-' + code + '-' + name.toLowerCase(); let id = store.get(k, null); if (!id) { id = 'p' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); store.set(k, id); } return id; }
function pSend(m) { if (pnet) pnet.send({ ...m, pid: P.pid }); }
async function pupilJoin(code, name) {
  P = { code, name, pid: pidFor(code, name), joined: false };
  store.set('pirate-live-me', { code, name, local: LOCAL });
  show('vPupil');
  $('#pName').textContent = name; $('#pCode').textContent = code;
  draft = store.get('pirate-draft-' + code + '-' + P.pid, null) || new Array(49).fill(null);
  pRender();
  pnet = await connect(code, P.pid, 'pupil', pupilMsg, () => { }, st => { setConn($('#pConn'), st); if (st === 'SUBSCRIBED') pSend({ t: 'join', name: P.name }); });
  setInterval(pupilTick, 1000);
}
function pupilMsg(m) {
  if (!m || typeof m !== 'object') return;
  lastHeard = Date.now();
  if (m.t === 'state' && m.s) {
    const first = !pub_; pub_ = m.s;
    if (!P.joined && pub_.players.some(p => p.id === P.pid)) P.joined = true;
    if (!P.joined && !P.kicked && Date.now() - (P.lastJoin || 0) > 2500) { P.lastJoin = Date.now(); pSend({ t: 'join', name: P.name }); }
    const ek = (pub_.extras || []).join(',');
    if (ek !== extrasKey) { extrasKey = ek; if (!validDraft()) { draft = new Array(49).fill(null); saveDraft(); } }
    const me = meP();
    if (first) { seenCall = pub_.lastCall ? pub_.lastCall.n : 0; seenPFeed = pub_.seq; seenNote = me && me.note ? me.note.s : 0; seenScope = me && me.scope ? me.scope.s : 0; }
    else pupilEffects();
    pRender(); return;
  }
  if (m.pid !== P.pid) return;
  if (m.t === 'you') { P.joined = true; P.name = m.name; $('#pName').textContent = m.name; myGrid = m.grid || null; if (m.kicked) P.kicked = true; $('#pBody').__h = null; pRender(); }
  else if (m.t === 'unknown') pSend({ t: 'join', name: P.name });
  else if (m.t === 'kicked') { P.kicked = true; store.del('pirate-live-me'); pRender(); }
  else if (m.t === 'spin') pupilSpin(m.idx);
}
function pupilTick() {
  if (!P) return;
  if (pnet && Date.now() - lastHeard > 8000) { pSend({ t: 'hello' }); lastHeard = Date.now() - 4000; }
  if (lastSent && Date.now() - lastSent.at > 3000 && pub_) {
    const a = pub_.pending.find(x => x.aid === lastSent.m.aid);
    if (a && a.status === 'wait') {
      lastSent.tries = (lastSent.tries || 0) + 1;
      if (lastSent.tries > 2) { lastSent = null; choice = []; $('#pBody').__h = null; pRender(); toast('That didn’t work. Try another choice.'); }
      else { pnet.send(lastSent.m); lastSent.at = Date.now(); }
    } else lastSent = null;
  }
  if (pub_) { const h = pub_.pending[0]; if (h && h.left) h.left = Math.max(0, h.left - 1000); }
  updTimer();
}
function updTimer() { const t = $('#pTimer'); if (!t || !pub_) return; const h = pub_.pending[0]; if (h && h.pid === P.pid && h.left) t.textContent = Math.ceil(h.left / 1000) + 's left'; }
function meP() { return pub_ ? pub_.players.find(p => p.id === P.pid) : null; }
function myItems() { return pub_ ? pub_.pending.filter(a => a.pid === P.pid) : []; }
function validDraft() { const want = {}; fullSet(pub_ ? pub_.extras : []).forEach(k => want[k] = (want[k] || 0) + 1); for (const k of draft) { if (!k) continue; if (!want[k]) return false; want[k]--; } return true; }
function pupilEffects() {
  const lc = pub_.lastCall, me = meP();
  if (lc && lc.n !== seenCall && lc.results && lc.results[P.pid]) { seenCall = lc.n; soundFor(lc.results[P.pid]); }
  for (const f of pub_.feed.filter(f => f.n > seenPFeed)) {
    if (f.kind === 'attack' && f.tid === P.pid) { toast(esc(f.text), 5000); f.out === 'gift' ? SND.coin() : f.out === 'blocked' || f.out === 'miss' ? SND.pop() : SND.bad(); }
    else if (f.kind === 'attack' && f.pid === P.pid) toast(esc(f.text), 5000);
    else if (f.kind === 'global') toast(esc(f.text), 5000);
  }
  seenPFeed = pub_.seq;
  if (me && me.note && me.note.s > seenNote) { seenNote = me.note.s; toast(esc(me.note.text), 6000); SND.reveal(); }
  if (me && me.scope && me.scope.s > seenScope) { seenScope = me.scope.s; showScope(me.scope); }
}
function showScope(sc) { $('#scopeBody').innerHTML = sc.list.map(x => `<div><span>${esc(x.name)}</span><b>${x.total}</b></div>`).join(''); openModal('scopeOv'); }
function pupilSpin(idx) {
  if (!pub_) return;
  const box = $('#pWheel'); if (!box) return;
  pWheel = makeWheel(box, pub_.wheelSegs);
  pSpinShow = { idx, done: false };
  const b = $('#pSpinBtn'); if (b) b.disabled = true;
  pWheel.spinTo(idx).then(() => {
    const k = pub_.wheelSegs[idx], f = info(k); soundFor(k); pSpinShow.done = true;
    toast('The Wheel gave you: ' + esc(f.kind === 'gold' ? goldVal(k) + ' gold' : f.name), 4500);
    const r = $('#pSpinRes'); if (r) r.innerHTML = `${tileHtml(k)}<div class="big">${esc(f.kind === 'gold' ? goldVal(k) + ' gold!' : SILLY[k] ? SILLY[k].text : f.name + '!')}</div>`;
    setTimeout(() => { pSpinShow = null; $('#pBody').__h = null; pRender(); }, 3000);
  });
}
function gridCellHtml(k, i, cls = '') { const f = k ? info(k) : null; return `<button type="button" class="mc ${k ? (f.kind === 'gold' ? '' : 'sp') : 'empty'} ${cls}" data-i="${i}" data-l="${lab(i)}" ${f ? `aria-label="${lab(i)} ${esc(f.name)}"` : `aria-label="${lab(i)} empty"`}>${f ? f.icon : ''}</button>`; }
function gridHtml(cells, clsFn = () => '') {
  let h = '<span></span>' + [...COLS].map(c => `<span class="hd">${c}</span>`).join('');
  for (let r = 0; r < 7; r++) { h += `<span class="hd">${r + 1}</span>`; for (let c = 0; c < 7; c++) { const i = r * 7 + c; h += gridCellHtml(cells[i], i, clsFn(i)); } }
  return h;
}
function remaining() { const want = {}; fullSet(pub_ ? pub_.extras : []).forEach(k => want[k] = (want[k] || 0) + 1); draft.forEach(k => { if (k) want[k]--; }); return want; }
function saveDraft() { store.set('pirate-draft-' + P.code + '-' + P.pid, draft); }
function pRender() {
  const body = $('#pBody'); sndBtns();
  if (!P || pSpinShow) return;
  if (P.kicked) { setHTML(body, `<div class="card wait"><h2>You've been taken out of this game</h2><p>Ask your teacher if this is a mistake.</p><button class="btn" type="button" id="pLeave">Back to the start</button></div>`); $('#pLeave').onclick = () => { store.del('pirate-live-me'); location.href = pageUrl(); }; return; }
  if (!pub_ || !P.joined) { setHTML(body, `<div class="card wait">${SHIP}<h2>Boarding the ship…</h2><p>Waiting for the captain's board. Make sure your teacher's game is open.</p></div>`); return; }
  if (pub_.phase === 'ended') return pRenderEnd(body);
  if (pub_.phase === 'lobby' && !myGrid) return pRenderBuilder(body);
  if (pub_.phase === 'lobby') {
    if (!setHTML(body, `<div class="card wait" style="flex:none;padding:10px"><h2>You're ready, ${esc(P.name)}!</h2><div>Waiting for the captain to start the game…</div></div><div class="gridbox"><div class="mygrid">${gridHtml(myGrid)}</div></div><div class="prow2"><button class="btn ghost" type="button" id="pUnlock">Change my grid</button></div>`)) return;
    $('#pUnlock').onclick = () => { draft = myGrid.slice(); saveDraft(); pSend({ t: 'unlock' }); };
    return;
  }
  const me = meP(), sec = pub_.secret, lc = pub_.lastCall, mine = lc && lc.results ? lc.results[P.pid] : null;
  const calledSet = new Set(pub_.called.map(c => c.i)), remSet = new Set(pub_.removed), nq = new Set(pub_.nextQ.map(q => q.i)), maps = new Set(me ? me.maps : []);
  const items = myItems(), head = pub_.pending[0], cap = pub_.mode === 'captain';
  const myHead = head && head.pid === P.pid ? head : null;
  let act = null;
  if (!cap) act = items.find(a => a.status === 'spinning') || items.find(a => a.status === 'wait' && a.type !== 'SPIN') || (myHead && myHead.type === 'SPIN' && myHead.status === 'wait' ? myHead : null) || items[0] || null;
  else act = myHead || items[0] || null;
  if (act && act.aid !== pRender.aid) { choice = []; pRender.aid = act.aid; }
  const need = act ? NEEDS[act.type] : null;
  const pickMode = act && !cap && act.status === 'wait' && need === 'square';
  const okSq = new Set();
  if (pickMode) for (let i = 0; i < 49; i++) if (!calledSet.has(i) && !remSet.has(i) && (act.type === 'MAP' ? !maps.has(i) : !nq.has(i))) okSq.add(i);
  const rank = ranked(pub_.players), myRank = rank.findIndex(p => p.id === P.pid) + 1;
  const stats = me ? `<div class="stats"><div class="stat"><b>${me.gold}</b><span>Gold on hand</span></div><div class="stat"><b>${me.bank}</b><span>Gold banked</span></div><div class="stat"><b>${me.shield}</b><span>Shields</span></div><div class="stat"><b>${me.mirror}</b><span>Mirrors</span></div>${sec ? '' : `<div class="stat"><b>${myRank ? ord(myRank) : '–'}</b><span>of ${rank.length}</span></div>`}${me.scope ? '<button class="stat" id="pScope" type="button" style="cursor:pointer"><b>Spy</b><span>Telescope</span></button>' : ''}</div>` : '';
  const last = `<div class="last">${mine ? tileHtml(mine) : ''}<div>${lc ? `<div class="sm">Square ${lab(lc.i)}</div>` : ''}<div class="big">${mine ? esc(resultText(mine)) : lc ? 'Watch the board!' : 'Watch the board! The first square is coming…'}</div></div></div>`;
  const hideGrid = act && !cap && act.status === 'wait' && (need === 'one' || need === 'two' || need === 'three');
  const grid = hideGrid ? '' : `<div class="gridbox"><div class="mygrid ${pickMode ? 'choosing' : ''}" id="pGrid">${gridHtml(myGrid || draft, i => (calledSet.has(i) ? 'called' : '') + (lc && lc.i === i ? ' lastc' : '') + (remSet.has(i) ? ' removed' : '') + (nq.has(i) ? ' nextq' : '') + (maps.has(i) ? ' map' : '') + (okSq.has(i) ? ' ok' : '') + (pickMode && choice[0] === i ? ' sel' : ''))}</div></div>`;
  if (!act) choice = [];
  if (setHTML(body, (act ? actionHtml(act, cap, myHead) : '') + stats + last + grid)) bindAction(act, cap);
  updTimer();
}
function resultText(k) {
  if (isGold(k)) return `You got ${goldVal(k)} gold!`;
  if (SILLY[k]) return SILLY[k].text;
  const t = { ROB: 'Rob!', KILL: 'Kill!', PRESENT: 'Present!', SWAP: 'Swap!', BOMB: 'Boom! You lost your gold on hand.', BANK: 'Bank! Your gold is safe.', DOUBLE: 'Double! Your gold on hand doubled.', SHIELD: 'You got a Shield!', MIRROR: 'You got a Mirror!', WIPE: 'Wipe out a square!', CHOOSE: 'Choose the next square!', WHEEL: 'Spin the Wheel!', BURIED: 'Buried Treasure! 5 gold in the bank.', PARROT: 'Squawk! A Parrot.', CHEST: 'A Mystery Chest!', KRAKEN: 'You released the Kraken!', TAX: 'Pirate Tax!', WHIRLPOOL: 'A Whirlpool!' }[k];
  return t || info(k).name + '!';
}
function actionHtml(a, cap, myHead) {
  const need = NEEDS[a.type], isHead = myHead && myHead.aid === a.aid;
  if (cap) {
    return `<div class="act ${isHead ? '' : 'calm'}"><h2>${esc(label(a.type))}!</h2><div class="tl">Tell the captain ${esc(CALLOUT[a.type])}.</div><div class="tl">${isHead ? 'It’s your turn now!' : `You’re ${ord(pub_.pending.findIndex(x => x.aid === a.aid) + 1)} in the queue.`}</div></div>`;
  }
  const timer = isHead && a.status === 'wait' ? `<span class="tl" id="pTimer"></span>` : '';
  if (a.type === 'SPIN') {
    if (pSpinShow || a.status === 'spinning') return `<div class="act"><h2>The Wheel!</h2><div class="pwheel wheelwrap" id="pWheel"></div><div class="result" id="pSpinRes"></div></div>`;
    if (!isHead) return `<div class="act calm"><h2>You get a spin of the Wheel!</h2><div class="tl">Wait for your turn. You're ${ord(pub_.pending.findIndex(x => x.aid === a.aid) + 1)} in the queue.</div></div>`;
    return `<div class="act"><h2>Your turn: spin the Wheel!</h2>${timer}<div class="pwheel wheelwrap" id="pWheel"></div><button class="btn callbtn" id="pSpinBtn" type="button">Spin!</button><div class="result" id="pSpinRes"></div></div>`;
  }
  if (a.status === 'locked') return `<div class="act calm"><h2>Locked in!</h2><div class="tl">${pub_.mode === 'teacher' ? 'Watch the board. The captain will reveal it when it’s your turn.' : 'Watch the board. It happens when it’s your turn.'}</div></div>`;
  if (need === 'square') return `<div class="act"><h2>${esc(label(a.type))}: ${esc(ASK[a.type])}</h2>${timer}<div class="tl">Tap a glowing square on your grid${choice.length ? `: <b>${lab(choice[0])}</b>` : ''}.</div><button class="btn" id="pLock" type="button" ${choice.length ? '' : 'disabled'}>Lock in ${choice.length ? lab(choice[0]) : ''}</button></div>`;
  const opts = pub_.players.filter(p => p.id !== P.pid && !p.kicked), n = nNeeded(a, opts.length);
  return `<div class="act"><h2>${esc(label(a.type))}! ${esc(ASK[a.type])}</h2>${timer}<div class="targets">${opts.map(p => `<button type="button" data-t="${esc(p.id)}" class="${choice.includes(p.id) ? 'sel' : ''}">${esc(p.name)}${pub_.secret ? '' : `<small>${p.gold} gold on hand</small>`}</button>`).join('')}</div><button class="btn" id="pLock" type="button" ${choice.length === n ? '' : 'disabled'}>Lock in${n > 1 ? ` (${choice.length}/${n})` : ''}</button></div>`;
}
function bindAction(a, cap) {
  const sc = $('#pScope'); if (sc) sc.onclick = () => { const me = meP(); if (me && me.scope) showScope(me.scope); };
  if (!a || cap) return;
  const need = NEEDS[a.type];
  if (a.type === 'SPIN') {
    const box = $('#pWheel'); if (box) pWheel = makeWheel(box, pub_.wheelSegs);
    const b = $('#pSpinBtn'); if (b) b.onclick = () => { SND.unlock(); b.disabled = true; const m = { t: 'spin', aid: a.aid, pid: P.pid }; pnet.send(m); lastSent = { m, at: Date.now() }; };
    return;
  }
  const opts = pub_.players.filter(p => p.id !== P.pid && !p.kicked), n = nNeeded(a, opts.length);
  $$('.targets button').forEach(b => b.onclick = () => { const id = b.dataset.t; if (choice.includes(id)) choice = choice.filter(x => x !== id); else if (n === 1) choice = [id]; else if (choice.length < n) choice.push(id); pRender(); });
  if (need === 'square') { const gEl = $('#pGrid'); if (gEl) gEl.onclick = e => { const c = e.target.closest('.mc.ok'); if (c) { choice = [+c.dataset.i]; pRender(); } }; }
  const L = $('#pLock');
  if (L) L.onclick = () => {
    if (!choice.length) return;
    const m = { t: 'act', aid: a.aid, pid: P.pid };
    if (need === 'square') m.square = choice[0]; else if (need === 'one') m.target = choice[0]; else m.targets = choice.slice();
    pnet.send(m); lastSent = { m, at: Date.now() }; L.disabled = true; L.textContent = 'Sending…'; SND.pop();
  };
}
function pRenderBuilder(body) {
  const ex = pub_.extras || [], rem = remaining(), keys = [...SPECIAL_KEYS, ...ex, ...goldSet(ex).map(([v]) => 'g' + v)];
  const left = draft.filter(x => !x).length, full = left === 0;
  if (!setHTML(body, `<div class="ptitle"><h2>Fill your grid</h2><span class="hint">Tap a piece, then a square. Tap a filled square to take it back.</span></div>
  <div class="palette">${keys.map(k => `<button type="button" class="pal ${sel === k ? 'on' : ''} ${rem[k] ? '' : 'zero'}" data-k="${k}" aria-label="${esc(info(k).name)}, ${rem[k]} left" title="${esc(info(k).name)}">${tileHtml(k)}<span class="n">${rem[k]}</span></button>`).join('')}</div>
  <div class="gridbox"><div class="mygrid" id="bGrid">${gridHtml(draft)}</div></div>
  <div class="prow2"><button class="btn teal" type="button" id="bFill">Fill the rest</button><button class="btn ghost" type="button" id="bClear">Clear</button><button class="btn" type="button" id="bLock" ${full ? '' : 'disabled'}>${full ? 'Lock in' : `${left} to go`}</button></div>`)) return;
  $$('.pal').forEach(b => b.onclick = () => { sel = sel === b.dataset.k ? null : b.dataset.k; if (sel) toast(esc(info(sel).name) + (info(sel).desc ? ': ' + esc(info(sel).desc) : ''), 2200); pRender(); });
  $('#bGrid').onclick = e => {
    const c = e.target.closest('.mc'); if (!c) return; const i = +c.dataset.i, r = remaining();
    if (sel && r[sel] > 0) { draft[i] = sel; if (!remaining()[sel]) sel = null; SND.pop(); }
    else if (draft[i]) draft[i] = null;
    saveDraft(); pRender();
  };
  $('#bFill').onclick = () => { const r = remaining(), bag = []; for (const [k, n] of Object.entries(r)) for (let j = 0; j < n; j++) bag.push(k); const sh = shuffle(bag); draft = draft.map(x => x || sh.pop()); saveDraft(); SND.reveal(); pRender(); };
  $('#bClear').onclick = () => { draft = new Array(49).fill(null); sel = null; saveDraft(); pRender(); };
  $('#bLock').onclick = () => { if (!validGrid(draft, ex)) return; SND.unlock(); pSend({ t: 'grid', grid: draft }); $('#bLock').disabled = true; $('#bLock').textContent = 'Sending…'; };
}
function pRenderEnd(body) {
  const h = podiumHtml(pub_.players), r = ranked(pub_.players), i = r.findIndex(p => p.id === P.pid), me = r[i];
  setHTML(body, `<div class="card" style="text-align:center"><h2>Game over!</h2><div class="podium">${h.top}</div>${me ? `<p style="font-size:22px;font-weight:900">You came ${ord(i + 1)} with ${me.gold + me.bank} gold.</p>` : ''}</div>`);
  if (!pRenderEnd.done) { pRenderEnd.done = true; SND.fanfare(); }
}
