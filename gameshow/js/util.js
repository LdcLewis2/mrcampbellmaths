// Small helpers with no browser dependencies (so they can be unit-tested in Node).

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sum = (arr, f = (x) => x) => arr.reduce((t, x) => t + f(x), 0);

/** Mulberry32: tiny seeded random generator. Returns a function giving 0..1. */
export function makeRng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const pick = (arr, rng = Math.random) => arr[Math.floor(rng() * arr.length)];
export const randInt = (lo, hi, rng = Math.random) => lo + Math.floor(rng() * (hi - lo + 1));

/** Pick from [{w: weight, ...}] by weight. */
export function weighted(items, rng = Math.random) {
  const total = sum(items, (i) => Math.max(0, i.w));
  let r = rng() * total;
  for (const it of items) { r -= Math.max(0, it.w); if (r < 0) return it; }
  return items[items.length - 1];
}

const ID_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
export function uid(n = 8, rng = Math.random) {
  let s = '';
  for (let i = 0; i < n; i++) s += ID_CHARS[Math.floor(rng() * ID_CHARS.length)];
  return s;
}

// Room codes: letters that are hard to confuse when read off a projector.
const CODE_CHARS = 'ABCDEFGHJKLMNPQRTUVWXY';
export function roomCode(rng = Math.random) {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(rng() * CODE_CHARS.length)];
  return s;
}
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

export function fmtClock(sec) {
  sec = Math.max(0, Math.ceil(sec));
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}

export const fmtNum = (n) => Math.round(n).toLocaleString('en-GB');

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Light obfuscation so answers are not readable at a glance in the network log. */
export function obf(str) {
  const s = unescape(encodeURIComponent(String(str)));
  let out = '';
  for (let i = 0; i < s.length; i++) out += String.fromCharCode(s.charCodeAt(i) ^ (23 + (i % 7)));
  return btoa(out);
}
export function deobf(b64) {
  const s = atob(b64);
  let out = '';
  for (let i = 0; i < s.length; i++) out += String.fromCharCode(s.charCodeAt(i) ^ (23 + (i % 7)));
  return decodeURIComponent(escape(out));
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
