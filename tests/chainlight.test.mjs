// Chainlight test suite. Loads the real game script out of game/index.html
// and exercises the same pure functions the browser uses.
// Run: node tests/chainlight.test.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'game', 'index.html'), 'utf8');
const match = html.match(/<script>([\s\S]*)<\/script>/);
if (!match) throw new Error('game script not found in index.html');
const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(match[1], sandbox);
const C = sandbox.Chainlight;
if (!C) throw new Error('Chainlight API not exposed by game script');

let passed = 0;
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) {
    passed += 1;
    console.log(`PASS ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function typeWord(state, word) {
  state.input = '';
  for (const ch of word) C.applyKey(state, ch);
  return C.applyKey(state, 'Enter');
}

// --- Dictionary ---
check('dictionary has at least 1500 words', C.DICT.size >= 1500, `size=${C.DICT.size}`);
check('dictionary has no duplicate entries', C.DICT_WORDS.length === C.DICT.size,
  `words=${C.DICT_WORDS.length} unique=${C.DICT.size}`);
check('every word is 3+ lowercase letters', C.DICT_WORDS.every((w) => /^[a-z]{3,}$/.test(w)));
check('every letter starts at least 5 words',
  'abcdefghijklmnopqrstuvwxyz'.split('').every((l) => (C.START_COUNTS[l] || 0) >= 5));
check('example chain words exist', ['cat', 'tiger', 'rain'].every((w) => C.DICT.has(w)));

// --- Chain validation ---
{
  const s = C.newGame(11);
  typeWord(s, 'cat');
  check('first word accepted freely', s.chain.length === 1 && s.required === 't');
  const turnBefore = s.turn;
  typeWord(s, 'rain');
  check('wrong starting letter rejected with reason',
    s.chain.length === 1 && s.turn === turnBefore && /starting letter/i.test(s.message), s.message);
  typeWord(s, 'tiger');
  check('chained word accepted', s.chain.length === 2 && s.required === 'r');
  typeWord(s, 'rzqq');
  check('non-dictionary word rejected with reason', s.chain.length === 2 && /dictionary/i.test(s.message), s.message);
  typeWord(s, 'rain');
  check('third chained word accepted', s.chain.length === 3 && s.required === 'n');
  typeWord(s, 'net');
  check('fourth chained word accepted', s.chain.length === 4 && s.required === 't');
  typeWord(s, 'tiger');
  check('reused word rejected with reason', s.chain.length === 4 && /already used/i.test(s.message), s.message);
  typeWord(s, 'to');
  check('too-short word rejected with reason', s.chain.length === 4 && /too short/i.test(s.message), s.message);
}

// --- Charm detection ---
check('charm long7', C.charmTest({ id: 'long7' }, 'lantern') === true && C.charmTest({ id: 'long7' }, 'cat') === false);
check('charm double', C.charmTest({ id: 'double' }, 'apple') === true && C.charmTest({ id: 'double' }, 'tiger') === false);
check('charm rare', C.charmTest({ id: 'rare' }, 'jazz') === true && C.charmTest({ id: 'rare' }, 'cat') === false);
check('charm vowelEnd', C.charmTest({ id: 'vowelEnd' }, 'soda') === true && C.charmTest({ id: 'vowelEnd' }, 'tiger') === false);
check('charm noRepeat', C.charmTest({ id: 'noRepeat' }, 'tiger') === true && C.charmTest({ id: 'noRepeat' }, 'apple') === false);
check('charm twoVowels', C.charmTest({ id: 'twoVowels' }, 'soda') === true && C.charmTest({ id: 'twoVowels' }, 'cat') === false);
check('charm noE', C.charmTest({ id: 'noE' }, 'cat') === true && C.charmTest({ id: 'noE' }, 'tiger') === false);
check('charm endsE', C.charmTest({ id: 'endsE' }, 'apple') === true && C.charmTest({ id: 'endsE' }, 'cat') === false);
check('charm contains', C.charmTest({ id: 'contains', letter: 'e' }, 'tiger') === true && C.charmTest({ id: 'contains', letter: 'e' }, 'cat') === false);
check('charm short4', C.charmTest({ id: 'short4' }, 'rain') === true && C.charmTest({ id: 'short4' }, 'tiger') === false);
check('charm short5', C.charmTest({ id: 'short5' }, 'tiger') === true && C.charmTest({ id: 'short5' }, 'rain') === false);
check('charm short3', C.charmTest({ id: 'short3' }, 'cat') === true && C.charmTest({ id: 'short3' }, 'rain') === false);
check('charm plain', C.charmTest({ id: 'plain' }, 'cat') === true && C.charmTest({ id: 'plain' }, 'jazz') === false);
check('charm rareEnd', C.charmTest({ id: 'rareEnd' }, 'book') === true && C.charmTest({ id: 'rareEnd' }, 'tiger') === false);

// --- Scoring: preview equals award ---
{
  let ok = true;
  let detail = '';
  for (let seed = 1; seed <= 60 && ok; seed++) {
    const s = C.newGame(seed);
    const rng = mulberry32(seed * 977 + 13);
    while (s.phase === 'play') {
      const candidates = C.DICT_WORDS.filter((w) => (!s.required || w[0] === s.required) && !s.used.has(w));
      if (candidates.length === 0) { ok = false; detail = `dead end seed=${seed}`; break; }
      const word = candidates[Math.floor(rng() * candidates.length)];
      s.input = word;
      const p = C.preview(s);
      const b = p.breakdown;
      const expected = Math.max(0, b.base + b.rare + b.charm + b.streak + b.brave - b.hintDebt);
      if (b.total !== expected) { ok = false; detail = `breakdown sum mismatch ${word}`; break; }
      const scoreBefore = s.score;
      const res = C.submit(s);
      if (!res.valid || s.score - scoreBefore !== p.breakdown.total) {
        ok = false; detail = `preview ${p.breakdown.total} != award ${s.score - scoreBefore} for ${word}`; break;
      }
    }
  }
  check('preview total always equals awarded points', ok, detail);
}

// --- Keyboard: H and N type letters, no one-letter shortcuts ---
{
  const s = C.newGame(5);
  C.applyKey(s, 'h');
  check('H types a letter, not a hint', s.input === 'h' && s.hintsLeft === 2 && s.phase === 'play');
  C.applyKey(s, 'e');
  C.applyKey(s, 'n');
  check('word starting with H can be typed', s.input === 'hen');
  C.applyKey(s, 'Backspace');
  check('Backspace deletes a letter', s.input === 'he');
  C.applyKey(s, 'n');
  C.applyKey(s, 'Enter');
  check('Enter submits HEN', s.chain.length === 1 && s.chain[0].word === 'hen');
  const s2 = C.newGame(6);
  typeWord(s2, 'net');
  check('word starting with N can be typed and submitted', s2.chain.length === 1 && s2.chain[0].word === 'net');
}

// --- Brave bonus and end-letter difficulty ---
{
  const dx = C.difficulty('x');
  const ds = C.difficulty('s');
  check('rare-start letter is Brave', dx.brave === true && dx.count < 40, `x count=${dx.count}`);
  check('common-start letter is not Brave', ds.brave === false && ds.count >= 40, `s count=${ds.count}`);
  const s = C.newGame(3);
  s.required = 'x';
  const scored = C.scoreWord(s, 'xenon');
  check('Brave start earns +4', scored.valid && scored.breakdown.brave === 4, JSON.stringify(scored.breakdown));
  const box = C.scoreWord(C.newGame(3), 'box');
  check('end letter difficulty is reported', box.nextLetter === 'x' && box.nextDifficulty.brave === true);
  const s2 = C.newGame(3);
  s2.required = 's';
  check('non-Brave start earns no brave bonus', C.scoreWord(s2, 'sun').breakdown.brave === 0);
}

// --- Hint: max 2, costs 3, debt cleared on submit ---
{
  const s = C.newGame(9);
  const hint1 = C.useHint(s);
  check('hint returns a valid word', typeof hint1 === 'string' && C.scoreWord(s, hint1).valid);
  check('hint costs 3 via debt', s.hintDebt === 3 && s.hintsLeft === 1);
  s.input = hint1;
  const withDebt = C.preview(s).breakdown.total;
  const fresh = C.newGame(9);
  fresh.charm = s.charm;
  const withoutDebt = C.scoreWord(fresh, hint1).breakdown.total;
  check('hint debt reduces the award by 3', withoutDebt - withDebt === 3, `${withoutDebt} vs ${withDebt}`);
  C.submit(s);
  check('hint debt cleared after submit', s.hintDebt === 0);
  C.useHint(s);
  check('second hint allowed', s.hintsLeft === 0);
  check('third hint refused', C.useHint(s) === null && s.hintsLeft === 0);
}

// --- Balance simulation: strong vs weak play ---
function strongBot(state) {
  let best = null;
  let bestValue = -Infinity;
  for (const w of C.DICT_WORDS) {
    if (state.required && w[0] !== state.required) continue;
    if (state.used.has(w)) continue;
    const s = C.scoreWord(state, w);
    if (!s.valid) continue;
    const value = s.breakdown.total + (s.nextDifficulty.brave ? 2 : 0) + Math.min(2, s.nextDifficulty.count / 50);
    if (value > bestValue || (value === bestValue && best && w.length > best.length)) {
      bestValue = value;
      best = w;
    }
  }
  return best;
}
function weakBot(state, rng) {
  const candidates = C.DICT_WORDS.filter((w) => (!state.required || w[0] === state.required) && !state.used.has(w));
  const short = candidates.filter((w) => w.length <= 5);
  const pool = (short.length > 0 ? short : candidates).slice().sort((a, b) => a.length - b.length).slice(0, 12);
  return pool[Math.floor(rng() * pool.length)];
}
function simulate(bot, games, seedBase) {
  let total = 0;
  let wins = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let g = 0; g < games; g++) {
    const s = C.newGame(seedBase + g);
    const rng = mulberry32(seedBase * 31 + g * 7 + 1);
    while (s.phase === 'play') {
      const word = bot(s, rng);
      if (!word) break;
      s.input = word;
      const res = C.submit(s);
      if (!res.valid) break;
    }
    total += s.score;
    if (s.score >= C.TARGET) wins += 1;
    min = Math.min(min, s.score);
    max = Math.max(max, s.score);
  }
  return { mean: total / games, wins, min, max, games };
}
const strong = simulate(strongBot, 300, 1000);
const weak = simulate(weakBot, 300, 5000);
console.log(`SIM strong: mean=${strong.mean.toFixed(1)} wins=${strong.wins}/${strong.games} min=${strong.min} max=${strong.max}`);
console.log(`SIM weak:   mean=${weak.mean.toFixed(1)} wins=${weak.wins}/${weak.games} min=${weak.min} max=${weak.max}`);
check('strong play lands in 155-185', strong.mean >= 155 && strong.mean <= 185, `mean=${strong.mean.toFixed(1)}`);
check('weak play stays under 120', weak.mean < 120, `mean=${weak.mean.toFixed(1)}`);
check('target is challenging but reachable', strong.wins > 0 && weak.wins === 0,
  `strong wins=${strong.wins} weak wins=${weak.wins}`);

// --- End state ---
{
  const s = C.newGame(7);
  while (s.phase === 'play') {
    s.input = strongBot(s);
    C.submit(s);
  }
  const stats = C.endStats(s);
  check('game ends after 10 turns', s.phase === 'end' && stats.turnsPlayed === 10);
  check('end stats are consistent', stats.win === (stats.score >= 150) && stats.shortfall === Math.max(0, 150 - stats.score));
  check('end stats track best word and charms', !!stats.bestWord && stats.charmsMet >= 0 && stats.charmsMet <= 10);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
