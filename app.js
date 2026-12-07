{
const T = 30, PER_GAME = 7;
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem('pivot:' + k)); return v ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('pivot:' + k, JSON.stringify(v)); } catch (e) {} }
};
const SECTIONS = {
  dx: { decks: window.DECKS, label: 'This patient has', intro: 'Each round gives a vignette, the diagnosis it describes, and a target. Tap the one clue you would change to flip it.' },
  rx: { decks: window.RX_DECKS, label: 'Right now', intro: 'Same game for treatment: the best drug (or the culprit drug) now, and a target. Tap the one clue that would change it.' }
};
const allDecks = () => [...SECTIONS.dx.decks.map(d => ({ ...d, sec: 'dx' })), ...SECTIONS.rx.decks.map(d => ({ ...d, sec: 'rx' }))];

let sec = store.get('tab', 'dx'); if (!SECTIONS[sec]) sec = 'dx';
let deck = null, game = [], i = 0, res = [], left = T, tick = null, done = false;

// ---------- stats ----------
const stats = () => store.get('stats', {});
const pct = s => s && s.t ? Math.round(100 * s.c / s.t) : null;
function sumOf(ids) { const s = stats(); return ids.reduce((a, id) => { const x = s[id]; if (x) { a.c += x.c; a.t += x.t; } return a; }, { c: 0, t: 0 }); }
function record(deckId, ok) { const s = stats(); s[deckId] = s[deckId] || { c: 0, t: 0 }; s[deckId].t++; if (ok) s[deckId].c++; store.set('stats', s); }
const fmt = s => { const p = pct(s); return p === null ? '--' : p + '%'; };

// ---------- drawing 7 from a capped reserve, unseen first ----------
function shuffle(a) { a = a.slice(); for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; }
function draw(d) {
  const seenAll = store.get('seen', {}), seen = new Set(seenAll[d.id] || []);
  const ids = d.rounds.map(r => r.id).filter(id => true);
  const unseen = shuffle(d.rounds.filter(r => !seen.has(r.id)));
  let pick = unseen.slice(0, PER_GAME);
  if (pick.length < PER_GAME) {
    const pickedIds = new Set(pick.map(r => r.id));
    pick = pick.concat(shuffle(d.rounds.filter(r => !pickedIds.has(r.id))).slice(0, PER_GAME - pick.length));
    seenAll[d.id] = pick.map(r => r.id); // new cycle starts with this game
  } else {
    seenAll[d.id] = [...seen, ...pick.map(r => r.id)].filter(id => ids.includes(id));
  }
  store.set('seen', seenAll);
  return shuffle(pick);
}
function freshLeft(d) { const seen = new Set((store.get('seen', {})[d.id]) || []); return d.rounds.filter(r => !seen.has(r.id)).length; }

// ---------- home ----------
function showStreak() { const s = store.get('streak', null); $('streak').textContent = s && s.n ? s.n + ' day streak' : ''; }
function renderHome() {
  const dxIds = SECTIONS.dx.decks.map(d => d.id), rxIds = SECTIONS.rx.decks.map(d => d.id);
  const all = sumOf([...dxIds, ...rxIds]);
  $('stats').innerHTML = [['Overall', all], ['Dx pivot', sumOf(dxIds)], ['Rx pivot', sumOf(rxIds)]]
    .map(([n, s]) => '<div class="stat"><b>' + fmt(s) + '</b><span>' + n + (s.t ? ' · ' + s.t + ' rounds' : '') + '</span></div>').join('');
  for (const k of ['dx', 'rx']) $('tab-' + k).setAttribute('aria-selected', String(k === sec));
  $('intro').textContent = SECTIONS[sec].intro;
  const s = stats();
  $('decks').innerHTML = SECTIONS[sec].decks.map(d => {
    const p = pct(s[d.id]), n = freshLeft(d);
    return '<button class="deck" data-id="' + esc(d.id) + '"><span class="nm">' + esc(d.name) + '</span><span class="bl">' + esc(d.blurb) + '</span>' +
      '<span class="meter" aria-hidden="true"><i style="width:' + (p || 0) + '%"></i></span>' +
      '<span class="meta"><span>' + (p === null ? 'Not played yet' : p + '% correct · ' + s[d.id].t + ' rounds') + '</span><span>' +
      (n ? n + ' of ' + d.rounds.length + ' cases new' : 'All ' + d.rounds.length + ' seen: next game reshuffles') + '</span></span></button>';
  }).join('');
}
function show(id) { for (const s of ['start', 'play', 'end']) $(s).classList.toggle('hidden', s !== id); window.scrollTo(0, 0); }
function goHome() { clearInterval(tick); renderHome(); show('start'); }

// ---------- play ----------
function startDeck(d) { deck = d; game = draw(d); i = 0; res = []; $('fromLbl').textContent = SECTIONS[d.sec].label; show('play'); round(); }
function parse(s) {
  const out = []; let k = 0;
  s.split(/(\{[^}]+\})/).forEach(part => {
    if (!part) return;
    const m = part.match(/^\{(\*?)([^}]+)\}$/);
    out.push(m ? { id: 'c' + (k++), ans: m[1] === '*', text: m[2] } : { text: part });
  });
  return out;
}
function dots() { $('dots').innerHTML = game.map((_, k) => '<span class="' + (k < res.length ? (res[k].ok ? 'ok' : 'no') : k === i ? 'now' : '') + '"></span>').join(''); $('dots').setAttribute('aria-label', 'Round ' + (i + 1) + ' of ' + game.length); }
function clock() { $('clock').textContent = '0:' + String(Math.max(left, 0)).padStart(2, '0'); const b = $('bar'); b.style.width = (Math.max(left, 0) / T * 100) + '%'; b.classList.toggle('low', left <= 8); }
function round() {
  const r = game[i]; done = false; left = T;
  $('from').textContent = r.from; $('to').textContent = r.to;
  $('stem').innerHTML = parse(r.s).map(p => p.id ? '<button class="clue" data-ans="' + (p.ans ? 1 : 0) + '">' + esc(p.text) + '</button>' : esc(p.text)).join('');
  $('verdict').classList.add('hidden'); $('next').classList.add('hidden'); $('hint').classList.remove('hidden');
  dots(); clock(); clearInterval(tick);
  tick = setInterval(() => { left--; clock(); if (left <= 0) pick(null); }, 1000);
}
function pick(btn) {
  if (done) return; done = true; clearInterval(tick);
  const r = game[i], ok = !!btn && btn.dataset.ans === '1', pts = ok ? 100 + 4 * Math.max(left, 0) : 0;
  res.push({ ok, pts }); record(deck.id, ok);
  for (const b of $('stem').querySelectorAll('.clue')) { b.disabled = true; if (b.dataset.ans === '1') b.classList.add('right'); else if (b === btn) b.classList.add('wrong'); }
  const v = $('verdict'); v.classList.remove('hidden', 'ok', 'no'); v.classList.add(ok ? 'ok' : 'no');
  $('vTitle').textContent = ok ? 'FLIPPED! +' + pts : (btn ? 'NOT THAT ONE. +0' : 'TIME! +0');
  $('vFlip').innerHTML = 'Change it to: <span class="flip">' + esc(r.flip) + '</span>';
  $('vWhy').textContent = r.why;
  $('hint').classList.add('hidden'); $('next').classList.remove('hidden');
  $('next').textContent = i === game.length - 1 ? 'SEE RESULTS' : 'NEXT ROUND'; dots(); $('next').focus();
}
function today(off) { const d = new Date(); d.setDate(d.getDate() + (off || 0)); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function end() {
  const n = res.filter(x => x.ok).length, p = res.reduce((a, x) => a + x.pts, 0), s = stats()[deck.id];
  $('eTag').textContent = deck.name + (deck.sec === 'rx' ? ' · Rx pivot' : ' · Dx pivot');
  $('eScore').textContent = n + ' of ' + game.length + ' flipped';
  $('ePts').textContent = p + ' points';
  $('ePct').textContent = 'This deck: ' + fmt(s) + ' correct over ' + s.t + ' rounds';
  $('eGrid').innerHTML = res.map(x => '<span style="background:' + (x.ok ? 'var(--lime)' : 'var(--coral)') + '"></span>').join('');
  $('eGrid').setAttribute('aria-label', n + ' of ' + game.length + ' rounds flipped');
  $('eList').innerHTML = game.map((r, k) => '<div class="item' + (res[k].ok ? '' : ' no') + '"><b>' + esc(r.from) + ' → ' + esc(r.to) + '</b><span>' + esc(r.flip) + '</span></div>').join('');
  const st = store.get('streak', { n: 0, last: null });
  if (st.last !== today()) { st.n = st.last === today(-1) ? st.n + 1 : 1; st.last = today(); store.set('streak', st); }
  showStreak(); $('copied').textContent = ''; show('end');
}

// ---------- events ----------
$('home').addEventListener('click', goHome);
$('back').addEventListener('click', goHome);
for (const k of ['dx', 'rx']) $('tab-' + k).addEventListener('click', () => { sec = k; store.set('tab', k); renderHome(); });
$('decks').addEventListener('click', e => { const b = e.target.closest('.deck'); if (!b) return; const d = allDecks().find(x => x.id === b.dataset.id); if (d) startDeck(d); });
$('stem').addEventListener('click', e => { const b = e.target.closest('.clue'); if (b) pick(b); });
$('next').addEventListener('click', () => { if (i < game.length - 1) { i++; round(); } else end(); });
$('again').addEventListener('click', () => startDeck(deck));
$('share').addEventListener('click', async () => {
  const n = res.filter(x => x.ok).length, txt = 'PIVOT · ' + deck.name + ' ' + n + '/' + game.length + '\n' + res.map(x => x.ok ? '🟩' : '🟥').join('');
  try { await navigator.clipboard.writeText(txt); $('copied').textContent = 'Copied.'; } catch (e) { $('copied').textContent = txt; }
});

showStreak(); goHome();
try { if ('serviceWorker' in navigator && location.protocol === 'https:' && !location.hostname.endsWith('claude.ai') && !location.hostname.endsWith('claudeusercontent.com')) navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
}
