// Nicknames: a friendly random-name generator and a filter for rude names.
import { pick } from './util.js';

const ADJ = ['Turbo', 'Mighty', 'Sneaky', 'Cosmic', 'Speedy', 'Fuzzy', 'Brave', 'Jolly', 'Zippy', 'Clever', 'Daring', 'Epic',
  'Funky', 'Giant', 'Happy', 'Icy', 'Jazzy', 'Lucky', 'Mega', 'Noble', 'Quick', 'Royal', 'Super', 'Tiny', 'Ultra', 'Wild',
  'Golden', 'Silver', 'Electric', 'Bouncy', 'Dizzy', 'Fearless', 'Glowing', 'Rapid', 'Sparkly', 'Thunder'];
const NOUN = ['Penguin', 'Otter', 'Tiger', 'Dragon', 'Falcon', 'Panda', 'Llama', 'Narwhal', 'Badger', 'Wizard', 'Rocket',
  'Robot', 'Ninja', 'Pirate', 'Yeti', 'Phoenix', 'Hedgehog', 'Koala', 'Walrus', 'Gecko', 'Puffin', 'Lynx', 'Mammoth',
  'Octopus', 'Parrot', 'Raccoon', 'Shark', 'Turtle', 'Unicorn', 'Wombat', 'Fox', 'Owl', 'Moose', 'Comet', 'Calculator', 'Protractor'];

export function sillyName(rng = Math.random) {
  // Nicknames are cut off at 16 letters, so skip pairs that would not fit ("Electric Calculator").
  for (let i = 0; i < 30; i++) { const n = `${pick(ADJ, rng)} ${pick(NOUN, rng)}`; if (n.length <= 16) return n; }
  return 'Lucky Otter';
}

// Words that must not appear in a nickname. Kept short on purpose: the teacher can
// also remove any player from the lobby, or switch on "Random names only".
const BLOCK = ['fuck', 'shit', 'bitch', 'cunt', 'dick', 'cock', 'pussy', 'wank', 'twat', 'bollock', 'piss', 'slut', 'whore',
  'bastard', 'arse', 'ass', 'penis', 'vagina', 'boob', 'tits', 'nigg', 'fag', 'retard', 'spastic', 'rape', 'porn', 'sex',
  'nazi', 'hitler', 'kill', 'suicide', 'damn', 'crap', 'bugger', 'knob', 'tosser', 'prick', 'poo', 'butt', 'bum',
  'tranny', 'paki', 'chink', 'coon', 'spic', 'kike'];
// Short words are only blocked as whole words, so "class", "grape" and "Essex" are fine.
const WHOLE_ONLY = new Set(['ass', 'arse', 'poo', 'bum', 'butt', 'sex', 'fag', 'coon', 'spic', 'kike', 'kill', 'damn', 'crap',
  'knob', 'cock', 'dick', 'rape', 'piss', 'tits', 'prick']);

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i' };

export function isRude(name) {
  const lower = String(name || '').toLowerCase().replace(/scunthorpe/g, ' ').replace(/[0134578@$!]/g, (c) => LEET[c] ?? c);
  const words = lower.split(/[^a-z]+/).filter(Boolean);
  const squashed = lower.replace(/[^a-z]/g, '').replace(/(.)\1{2,}/g, '$1');
  for (const w of BLOCK) {
    if (WHOLE_ONLY.has(w)) { if (words.includes(w) || squashed === w) return true; }
    else if (squashed.includes(w)) return true;
  }
  return false;
}

/** Tidy a nickname. Returns '' if it is empty or not allowed. */
export function cleanName(name) {
  const s = String(name ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  if (!s || isRude(s)) return '';
  return s;
}
