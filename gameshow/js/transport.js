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
import { CONFIG } from './config.js';

export function transportKind() {
  const q = new URLSearchParams(location.search);
  if (q.get('t') === 'local') return 'local';
  return 'live';
}

export function createTransport({ code, role, kind = transportKind() }) {
  const mine = role === 'host' ? 'h' : 'p';
  const theirs = role === 'host' ? 'p' : 'h';
  const msgFns = new Set(); const statusFns = new Set();
  let status = 'connecting';
  const setStatus = (s) => { if (s !== status) { status = s; statusFns.forEach((f) => f(s)); } };
  const deliver = (payload) => msgFns.forEach((f) => { try { f(payload); } catch (e) { console.error(e); } });
  const api = {
    kind,
    get status() { return status; },
    onMessage(fn) { msgFns.add(fn); return () => msgFns.delete(fn); },
    onStatus(fn) { statusFns.add(fn); fn(status); return () => statusFns.delete(fn); },
    send() {}, close() {},
  };

  if (kind === 'local') {
    const bc = new BroadcastChannel('mgs-' + code);
    bc.onmessage = (e) => { if (e.data && e.data.ev === theirs) deliver(e.data.payload); };
    api.send = (payload) => bc.postMessage({ ev: mine, payload });
    api.close = () => bc.close();
    setTimeout(() => setStatus('online'), 0);
    return api;
  }

  const sb = globalThis.supabase;
  if (!sb || !sb.createClient) { setTimeout(() => setStatus('failed'), 0); return api; }
  let client, channel;
  try {
    client = sb.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: role === 'host' ? 30 : 8 } },
    });
    channel = client.channel('gameshow-' + code, { config: { broadcast: { self: false, ack: false } } });
    channel.on('broadcast', { event: theirs }, (m) => deliver(m.payload));
    channel.subscribe((st) => {
      if (st === 'SUBSCRIBED') setStatus('online');
      else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') setStatus('offline');
      else if (st === 'CLOSED') setStatus('offline');
    });
  } catch (e) {
    console.error(e);
    setTimeout(() => setStatus('failed'), 0);
    return api;
  }
  api.send = (payload) => {
    if (status !== 'online') return;
    try { channel.send({ type: 'broadcast', event: mine, payload }); } catch (e) { /* retried by the caller */ }
  };
  api.close = () => { try { client.removeChannel(channel); } catch (e) { /* ignore */ } };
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
