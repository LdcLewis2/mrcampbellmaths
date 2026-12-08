// Things remembered in this browser: question sets, show settings, a running show.
import { uid } from './util.js';
import { DEFAULT_CFG } from './game.js';
import { ALL_TABLES, cleanQuestion } from './questions.js';

const KEYS = { sets: 'mgs.sets.v1', settings: 'mgs.settings.v1', host: 'mgs.host.v1', player: 'mgs.player.v1', sound: 'mgs.sound.v1' };

function read(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
}

// ----- question sets -----
export const BUILTIN_SET = { id: 'builtin-tt', name: 'Times tables', builtin: true };

export function loadSets() {
  const sets = read(KEYS.sets, []);
  return Array.isArray(sets) ? sets.filter((s) => s && s.id && Array.isArray(s.questions)) : [];
}
export function saveSets(sets) { return write(KEYS.sets, sets); }
export function newSet(name = 'My questions') { return { id: 'set-' + uid(6), name, questions: [], updated: Date.now() }; }
export function tidySet(set) {
  return { ...set, name: String(set.name || 'My questions').slice(0, 60), questions: set.questions.map(cleanQuestion).filter(Boolean), updated: Date.now() };
}

// ----- show settings -----
export function loadSettings() {
  const s = read(KEYS.settings, {});
  // Snow is switched on by default in December, until the teacher chooses otherwise.
  const festive = new Date().getMonth() === 11;
  return { ...DEFAULT_CFG, setId: BUILTIN_SET.id, tables: ALL_TABLES, festive, ...s };
}
export function saveSettings(s) { return write(KEYS.settings, s); }

// ----- a show in progress (so a page refresh does not lose it) -----
export function saveHost(state) { return write(KEYS.host, { at: Date.now(), state }); }
export function loadHost() {
  const h = read(KEYS.host, null);
  if (!h || !h.state || Date.now() - h.at > 3 * 60 * 60 * 1000) return null;
  return h.state;
}
export function clearHost() { try { localStorage.removeItem(KEYS.host); } catch (e) { /* ignore */ } }

// ----- the pupil's device -----
export function loadPlayer() { return read(KEYS.player, {}); }
export function savePlayer(p) { return write(KEYS.player, p); }

export function loadSound() { return { music: true, sfx: true, voice: false, ...read(KEYS.sound, {}) }; }
export function saveSound(s) { return write(KEYS.sound, s); }
