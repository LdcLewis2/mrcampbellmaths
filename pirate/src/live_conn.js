/* ================= Connection ================= */
const SB_URL = 'https://jpsxfwpindokrgkxcuvd.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Impwc3hmd3BpbmRva3Jna3hjdXZkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2NzM5MzcsImV4cCI6MjExMjI0OTkzN30.xpcvpRO-M1hjm2jpWfUEl1ZYwHJMqJfb0QTG0bNvDm8';
const params = new URLSearchParams(location.search);
const LOCAL = params.has('local');
let sbClient = null;
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); }); }
async function sb() {
  if (!sbClient) {
    if (!window.supabase) await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js');
    sbClient = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 40 } } });
  }
  return sbClient;
}
const API = {
  async create() {
    if (LOCAL) { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 5; i++) c += a[rnd(a.length)]; return { code: c, key: 'local' }; }
    const c = await sb(); const { data, error } = await c.rpc('pirate_create_game'); if (error) throw error;
    const r = Array.isArray(data) ? data[0] : data; return { code: r.code, key: r.teacher_key };
  },
  async save(code, key, state) {
    store.set('pirate-backup-' + code, state);
    if (LOCAL) return;
    const c = await sb(); const { error } = await c.rpc('pirate_save_game', { p_code: code, p_key: key, p_state: state }); if (error) throw error;
  },
  async load(code, key) {
    if (LOCAL) return store.get('pirate-backup-' + code, null);
    try { const c = await sb(); const { data, error } = await c.rpc('pirate_load_game', { p_code: code, p_key: key }); if (error) throw error; if (data && data.code) return data; } catch (e) { console.warn(e); }
    return store.get('pirate-backup-' + code, null);
  },
  async exists(code) {
    if (LOCAL) return true;
    const c = await sb(); const { data, error } = await c.rpc('pirate_game_exists', { p_code: code }); if (error) throw error; return !!data;
  }
};
async function connect(code, me, role, onMsg, onPresence, onStatus) {
  if (LOCAL) {
    const bc = new BroadcastChannel('pirate-' + code), seen = {};
    bc.onmessage = e => { const m = e.data; if (m && m.t === '_here') { seen[m.id] = Date.now(); return; } onMsg(m); };
    const beat = () => { bc.postMessage({ t: '_here', id: me }); const now = Date.now(); onPresence(Object.keys(seen).filter(k => now - seen[k] < 7000)); };
    const iv = setInterval(beat, 2000); setTimeout(() => { onStatus('SUBSCRIBED'); beat(); }, 30);
    return { send: m => bc.postMessage(m), close() { clearInterval(iv); bc.close(); } };
  }
  const c = await sb();
  const ch = c.channel('pirate-' + code, { config: { broadcast: { self: false, ack: false }, presence: { key: me } } });
  ch.on('broadcast', { event: 'm' }, ({ payload }) => onMsg(payload));
  ch.on('presence', { event: 'sync' }, () => onPresence(Object.keys(ch.presenceState())));
  ch.subscribe(async st => { onStatus(st); if (st === 'SUBSCRIBED') { try { await ch.track({ role }); } catch (e) { } } });
  return { send(m) { ch.send({ type: 'broadcast', event: 'm', payload: m }); }, close() { c.removeChannel(ch); } };
}
function setConn(el, st) {
  const ok = st === 'SUBSCRIBED', bad = st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED';
  el.className = 'conn' + (ok ? ' ok' : bad ? ' bad' : '');
  el.querySelector('span').textContent = ok ? (LOCAL ? 'Connected (test mode)' : 'Connected') : bad ? 'Connection lost, retrying…' : 'Connecting…';
}
const cleanName = s => String(s || '').replace(/[^\p{L}\p{N} '\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pageUrl = () => location.href.split(/[?#]/)[0] + (LOCAL ? '?local=1' : '');
const shortUrl = () => (location.protocol === 'file:' ? location.pathname.split('/').pop() : (location.host + location.pathname)) + (LOCAL ? '?local=1' : '');
function show(id) { $$('.view').forEach(v => v.hidden = v.id !== id); }
document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (c) closeModal(c.dataset.close); });
function confirmBox(title, text, yes) { $('#cfTitle').textContent = title; $('#cfText').textContent = text; $('#cfYes').onclick = () => { closeModal('confirmOv'); yes(); }; openModal('confirmOv'); }
const sndBtns = () => $$('#hSnd,#pSnd').forEach(b => b.textContent = SND.muted ? 'Sound off' : 'Sound on');
$$('#hSnd,#pSnd').forEach(b => b.onclick = () => { SND.toggle(); sndBtns(); });
$('#hRules').onclick = () => { $('#rulesBody').innerHTML = rulesHtml(); openModal('rulesModal'); };
function setHTML(el, h) { if (!el || el.__h === h) return false; el.innerHTML = h; el.__h = h; return true; }
