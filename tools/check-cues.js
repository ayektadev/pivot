// Run: node tools/check-cues.js
// Fails if a round is malformed or if answers can be guessed from clue length or position.
global.window = {};
eval(require('fs').readFileSync(__dirname + '/../decks.js', 'utf8'));
const clues = s => [...s.matchAll(/\{\*?([^}]+)\}/g)].map(m => m[1]);
let n = 0, longest = 0, last = 0, chance = 0; const errors = [];
for (const d of [...window.DECKS, ...window.RX_DECKS]) for (const r of d.rounds) {
  if ((r.s.match(/\{\*/g) || []).length !== 1) errors.push(r.id + ': needs exactly one {*answer} clue');
  const cl = clues(r.s), main = (r.s.match(/\{\*([^}]+)\}/) || [])[1];
  for (const a of [main, ...((window.ALTS[r.id] || []).map(x => x.clue))]) {
    if (!cl.includes(a)) { errors.push(r.id + ': clue not in stem: ' + a); continue; }
    n++; chance += 1 / cl.length;
    if ([...cl].sort((x, y) => y.length - x.length)[0] === a) longest++;
    if (cl.indexOf(a) === cl.length - 1) last++;
  }
}
const pL = longest / n, pLast = last / n, pC = chance / n;
console.log(`${n} pivots | answer is longest clue ${Math.round(100 * pL)}% (chance ${Math.round(100 * pC)}%) | answer is last clue ${Math.round(100 * pLast)}%`);
if (pL > pC + 0.1) errors.push('answer is the longest clue too often');
if (pL < pC - 0.1) errors.push('answer is almost never the longest clue (that is a cue too)');
if (pLast > pC + 0.12) errors.push('answer is the last clue too often');
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
