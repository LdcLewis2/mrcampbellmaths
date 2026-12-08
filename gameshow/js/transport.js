// How the host screen and the pupils' devices talk to each other.
//
// "live"  - Supabase Realtime broadcast. Messages are relayed, never stored.
// "local" - BroadcastChannel between tabs of one browser. Used for the
//           "try it on this computer" demo and for automated tests.
//
// Both give the same small interface:
//   send(payload)   host -> everyone, or player -> host
//   onMessage(fn)   host hears players, players hear the host
//   onStatus(fn)    'connecting' | 'online' | 'offline' | 'failed'
//
// Live mode uses two rooms per game so that messages are not copied to
// devices that do not need them (the free server counts every copy):
//   gameshow-CODE-h  the host talks, every pupil listens
//   gameshow-CODE-p  pupils talk, only the host listens. Pupils do not join
//                    this room; they post into it with a plain web request.
// If a pupil's web request fails twice in a row, that pupil talks through
// the first room for a minute instead, so the game carries on.
import { CONFIG } from './config.js';

export function transportKind() {
  const q = new URLSearchParams(location.search);
  if (q.get('t') === 'local') return 'local';
  return 'live';
}

/** Post one message into a room without joining it. Resolves true when the server accepted it. */
function postToRoom(topic, event, payload) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), 5000) : null;
  return fetch(CONFIG.supabaseUrl + '/realtime/v1/api/broadcast', {
    method: 'POST',
    headers: { apikey: CONFIG.supabaseKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ topic, event, payload }] }),
    signal: ctl ? ctl.signal : undefined,
  }).then((r) => r.ok, () => false).then((ok) => { if (timer) clearTimeout(timer); return ok; });
}

export function createTransport({ code, role, kind = transportKind() }) {
  const isHost = role === 'host';
  const mine = isHost ? 'h' : 'p';
  const theirs = isHost ? 'p' : 'h';
  const msgFns = new Set(); const statusFns = new Set();
  let status = 'connecting';
  const setStatus = (s) => { if (s !== status) { status = s; statusFns.forEach((f) => f(s)); } };
  const deliver = (payload) => msgFns.forEach((f) => { try { f(payload); } catch (e) { console.error(e); } });
  const api = {
    kind,
    stats: { sent: 0, posted: 0, postFailed: 0, viaSocket: 0, heard: 0 },
    get status() { return status; },
    onMessage(fn) { msgFns.add(fn); return () => msgFns.delete(fn); },
    onStatus(fn) { statusFns.add(fn); fn(status); return () => statusFns.delete(fn); },
    send() {}, close() {},
  };
  const stats = api.stats;

  if (kind === 'local') {
    const bc = new BroadcastChannel('mgs-' + code);
    bc.onmessage = (e) => { if (e.data && e.data.ev === theirs) { stats.heard++; deliver(e.data.payload); } };
    api.send = (payload) => { stats.sent++; bc.postMessage({ ev: mine, payload }); };
    api.close = () => bc.close();
    setTimeout(() => setStatus('online'), 0);
    return api;
  }

  const sb = globalThis.supabase;
  if (!sb || !sb.createClient) { setTimeout(() => setStatus('failed'), 0); return api; }
  const hostRoom = 'gameshow-' + code + '-h';
  const pupilRoom = 'gameshow-' + code + '-p';
  let client; const rooms = [];
  const state = {};
  const refresh = () => {
    const all = Object.values(state);
    if (all.length && all.every((st) => st === 'SUBSCRIBED')) setStatus('online');
    else if (all.some((st) => st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED')) setStatus('offline');
  };
  const join = (topic, listenFor) => {
    const ch = client.channel(topic, { config: { broadcast: { self: false, ack: false } } });
    ch.on('broadcast', { event: listenFor }, (m) => { stats.heard++; deliver(m.payload); });
    state[topic] = 'JOINING';
    ch.subscribe((st) => { state[topic] = st; refresh(); });
    rooms.push(ch);
    return ch;
  };
  let hostCh;
  try {
    client = sb.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: isHost ? 20 : 8 } },
    });
    // Everyone joins the host's room. The host also hears 'p' there, for pupils on the fallback path.
    hostCh = join(hostRoom, theirs);
    if (isHost) join(pupilRoom, 'p');
  } catch (e) {
    console.error(e);
    setTimeout(() => setStatus('failed'), 0);
    return api;
  }

  const viaSocket = (payload) => {
    stats.viaSocket++;
    try { hostCh.send({ type: 'broadcast', event: mine, payload }); } catch (e) { /* retried by the caller */ }
  };
  let fails = 0; let socketUntil = 0;
  api.send = (payload) => {
    if (status !== 'online') return;
    stats.sent++;
    if (isHost) return viaSocket(payload);
    if (Date.now() < socketUntil) return viaSocket(payload);
    stats.posted++;
    postToRoom(pupilRoom, 'p', payload).then((ok) => {
      if (ok) { fails = 0; return; }
      stats.postFailed++;
      if (++fails >= 2) { fails = 0; socketUntil = Date.now() + 60000; }
      if (status === 'online') viaSocket(payload);
    });
  };
  api.close = () => { for (const ch of rooms) { try { client.removeChannel(ch); } catch (e) { /* ignore */ } } };
  // The browser going offline does not always close the socket straight away.
  addEventListener('offline', () => setStatus('offline'));
  return api;
}

/** A quick request that counts as activity, so the free live server is not put to sleep. */
export function pingServer() {
  try {
    return fetch(CONFIG.supabaseUrl + '/rest/v1/rpc/ping', {
      method: 'POST',
      headers: { apikey: CONFIG.supabaseKey, 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => r.ok).catch(() => false);
  } catch (e) { return Promise.resolve(false); }
}
