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
const ALTS = window.ALTS || {};
const mainClue = r => (r.s.match(/\{\*([^}]+)\}/) || [])[1];
function variants(d) {
  const out = [];
  for (const r of d.rounds) {
    out.push({ key: r.id, caseId: r.id, s: r.s, from: r.from, to: r.to, ans: mainClue(r), flip: r.flip, why: r.why });
    (ALTS[r.id] || []).forEach((a, k) => out.push({ key: r.id + '-' + (k + 2), caseId: r.id, s: r.s, from: r.from, to: a.to, ans: a.clue, flip: a.flip, why: a.why }));
  }
  return out;
}
const siblings = v => variants(deck).filter(x => x.caseId === v.caseId && x.key !== v.key);
const allDecks = () => [...SECTIONS.dx.decks.map(d => ({ ...d, sec: 'dx' })), ...SECTIONS.rx.decks.map(d => ({ ...d, sec: 'rx' }))];

let sec = store.get('tab', 'dx'); if (!SECTIONS[sec]) sec = 'dx';
let paused = false;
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
  const all = variants(d), keys = all.map(v => v.key);
  const seenAll = store.get('seen', {}), seen = new Set((seenAll[d.id] || []).filter(k => keys.includes(k)));
  const pick = [], cases = new Set();
  const take = list => { for (const v of list) { if (pick.length >= PER_GAME) break; if (!cases.has(v.caseId)) { pick.push(v); cases.add(v.caseId); } } };
  take(shuffle(all.filter(v => !seen.has(v.key))));
  take(shuffle(all.filter(v => seen.has(v.key))));
  const next = new Set([...seen, ...pick.map(v => v.key)]);
  seenAll[d.id] = all.every(v => next.has(v.key)) ? pick.map(v => v.key) : [...next]; // everything seen: start a new cycle
  store.set('seen', seenAll);
  return shuffle(pick);
}
function freshLeft(d) { const seen = new Set((store.get('seen', {})[d.id]) || []); return variants(d).filter(v => !seen.has(v.key)).length; }

// ---------- home ----------
function showStreak() { const s = store.get('streak', null); $('streak').textContent = s && s.n ? s.n + ' day streak' : ''; }
function renderHome() {
  const dxIds = SECTIONS.dx.decks.map(d => d.id), rxIds = SECTIONS.rx.decks.map(d => d.id);
  const all = sumOf([...dxIds, ...rxIds]);
  $('stats').innerHTML = [['Overall', all], ['Dx pivot', sumOf(dxIds)], ['Rx pivot', sumOf(rxIds)]]
    .map(([n, s]) => '<div class="stat"><b>' + fmt(s) + '</b><span>' + n + (s.t ? ' · ' + s.t + ' rounds' : '') + '</span></div>').join('');
  for (const k of ['dx', 'rx', 'mp']) $('tab-' + k).setAttribute('aria-selected', String(k === sec));
  const mp = sec === 'mp'; $('multi').classList.toggle('hidden', !mp); $('decks').classList.toggle('hidden', mp); $('intro').classList.toggle('hidden', mp);
  if (mp) return;
  $('intro').textContent = SECTIONS[sec].intro;
  const s = stats();
  $('decks').innerHTML = SECTIONS[sec].decks.map(d => {
    const p = pct(s[d.id]), n = freshLeft(d);
    return '<button class="deck" data-id="' + esc(d.id) + '"><span class="nm">' + esc(d.name) + '</span><span class="bl">' + esc(d.blurb) + '</span>' +
      '<span class="meter" aria-hidden="true"><i style="width:' + (p || 0) + '%"></i></span>' +
      '<span class="meta"><span>' + (p === null ? 'Not played yet' : p + '% correct · ' + s[d.id].t + ' rounds') + '</span><span>' +
      (n ? n + ' of ' + variants(d).length + ' pivots new' : 'All seen: next game reshuffles') + '</span></span></button>';
  }).join('');
}
function show(id) { for (const s of ['start', 'play', 'end']) $(s).classList.toggle('hidden', s !== id); window.scrollTo(0, 0); }
function goHome() { clearInterval(tick); paused = false; renderHome(); show('start'); }
const playing = () => !$('play').classList.contains('hidden') && !done;
function startTick() { clearInterval(tick); tick = setInterval(() => { left--; clock(); if (left <= 0) pick(null); }, 1000); }
function setPause(p) {
  if (!playing() || paused === p) return;
  paused = p; $('cover').classList.toggle('hidden', !p); $('stem').style.visibility = p ? 'hidden' : '';
  $('pause').setAttribute('aria-label', p ? 'Resume' : 'Pause');
  if (p) { clearInterval(tick); $('resume').focus(); } else startTick();
}
function askLeave() {
  if ($('play').classList.contains('hidden')) return;
  if (done) { goHome(); return; }
  clearInterval(tick); $('leave').classList.remove('hidden'); $('cover').classList.add('hidden'); $('stem').style.visibility = 'hidden'; $('stay').focus();
}
function stay() { $('leave').classList.add('hidden'); paused = false; setPause(true); }

// ---------- play ----------
function startDeck(d) { deck = d; game = draw(d); i = 0; res = []; $('fromLbl').textContent = SECTIONS[d.sec].label; show('play'); round(); }
function parse(s, ans) {
  const out = [];
  s.split(/(\{[^}]+\})/).forEach(part => {
    if (!part) return;
    const m = part.match(/^\{\*?([^}]+)\}$/);
    out.push(m ? { clue: true, ans: m[1] === ans, text: m[1] } : { text: part });
  });
  return out;
}
function stemHTML(v, picked, live) {
  return parse(v.s, v.ans).map(p => {
    if (!p.clue) return esc(p.text);
    if (live) return '<button class="clue" data-ans="' + (p.ans ? 1 : 0) + '" data-t="' + esc(p.text) + '">' + esc(p.text) + '</button>';
    const cls = p.ans ? ' right' : (p.text === picked ? ' wrong' : '');
    return '<span class="clue' + cls + '">' + esc(p.text) + '</span>';
  }).join('');
}
function dots() { $('dots').innerHTML = game.map((_, k) => '<span class="' + (k < res.length ? (res[k].ok ? 'ok' : 'no') : k === i ? 'now' : '') + '"></span>').join(''); $('dots').setAttribute('aria-label', 'Round ' + (i + 1) + ' of ' + game.length); }
function clock() { $('clock').textContent = '0:' + String(Math.max(left, 0)).padStart(2, '0'); const b = $('bar'); b.style.width = (Math.max(left, 0) / T * 100) + '%'; b.classList.toggle('low', left <= 8); }
function round() {
  const r = game[i]; done = false; left = T;
  $('from').textContent = r.from; $('to').textContent = r.to;
  $('stem').innerHTML = stemHTML(r, null, true);
  $('verdict').classList.add('hidden'); $('next').classList.add('hidden'); $('hint').classList.remove('hidden');
  paused = false; $('cover').classList.add('hidden'); $('leave').classList.add('hidden'); $('stem').style.visibility = '';
  dots(); clock(); startTick();
}
function pick(btn) {
  if (done) return; done = true; clearInterval(tick);
  const r = game[i], ok = !!btn && btn.dataset.ans === '1', pts = ok ? 100 + 4 * Math.max(left, 0) : 0;
  res.push({ ok, pts, picked: btn ? btn.dataset.t : null }); record(deck.id, ok);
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
  $('eList').innerHTML = '<h2 class="px rvh">REVIEW</h2>' + game.map((r, k) => {
    const x = res[k], sib = siblings(r);
    return '<details class="item' + (x.ok ? '' : ' no') + '"' + (x.ok ? '' : ' open') + '><summary><b>' + (k + 1) + '. ' + esc(r.from) + ' → ' + esc(r.to) + '</b><span>' +
      (x.ok ? 'Flipped' : x.picked ? 'You picked: ' + esc(x.picked) : 'Time ran out') + '</span></summary>' +
      '<p class="rstem">' + stemHTML(r, x.picked, false) + '</p><p>Change it to: <span class="flip">' + esc(r.flip) + '</span></p><p class="why">' + esc(r.why) + '</p>' +
      (sib.length ? '<div class="sib"><b>The same stem also flips:</b>' + sib.map(o => '<p>Change <span class="flip">' + esc(o.ans) + '</span> to "' + esc(o.flip) + '" → ' + esc(o.to) + '</p>').join('') + '</div>' : '') +
      '</details>';
  }).join('');
  const st = store.get('streak', { n: 0, last: null });
  if (st.last !== today()) { st.n = st.last === today(-1) ? st.n + 1 : 1; st.last = today(); store.set('streak', st); }
  showStreak(); $('copied').textContent = ''; show('end');
}

// ---------- events ----------
$('home').addEventListener('click', goHome);
$('back').addEventListener('click', goHome);
for (const k of ['dx', 'rx', 'mp']) $('tab-' + k).addEventListener('click', () => { sec = k; store.set('tab', k); renderHome(); });
$('decks').addEventListener('click', e => { const b = e.target.closest('.deck'); if (!b) return; const d = allDecks().find(x => x.id === b.dataset.id); if (d) startDeck(d); });
$('pause').addEventListener('click', () => setPause(!paused));
$('resume').addEventListener('click', () => setPause(false));
$('quit').addEventListener('click', askLeave);
$('stay').addEventListener('click', stay);
$('leaveYes').addEventListener('click', goHome);
document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); });
document.addEventListener('keydown', e => {
  const t = e.target && e.target.closest ? e.target : document.body;
  if ($('play').classList.contains('hidden') || t.closest('input,textarea')) return;
  if ((e.key === 'p' || e.key === 'P' || e.key === ' ') && $('leave').classList.contains('hidden')) { if (e.key === ' ' && t.closest('button')) return; e.preventDefault(); setPause(!paused); }
  else if (e.key === 'Backspace' || e.key === 'Escape') { e.preventDefault(); if (!$('leave').classList.contains('hidden')) stay(); else askLeave(); }
});
$('stem').addEventListener('click', e => { const b = e.target.closest('.clue'); if (b) pick(b); });
$('next').addEventListener('click', () => { if (i < game.length - 1) { i++; round(); } else end(); });
$('again').addEventListener('click', () => startDeck(deck));
$('share').addEventListener('click', async () => {
  const n = res.filter(x => x.ok).length, txt = 'PIVOT · ' + deck.name + ' ' + n + '/' + game.length + '\n' + res.map(x => x.ok ? '🟩' : '🟥').join('');
  try { await navigator.clipboard.writeText(txt); $('copied').textContent = 'Copied.'; } catch (e) { $('copied').textContent = txt; }
});

showStreak(); goHome();
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}
try { if ('serviceWorker' in navigator && location.protocol === 'https:' && !location.hostname.endsWith('claude.ai') && !location.hostname.endsWith('claudeusercontent.com')) navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
}
