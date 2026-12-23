// The main app: what you see and what the buttons do.
import { all, saveVerse, account } from './store.js';
import { VERSIONS, parseRef, order, readCards, tidy, spoken, pieces, firstLetters, keyWords } from './words.js';
import { check, place, soundsLike, bestGuess } from './match.js';
import { STEPS, known, step, due, practiced, advice, modeFor, dayName } from './progress.js';
import { lookup, viewed, wantsCheck, overdue, mayRead } from './lookup.js';
import { THEMES, allThemes, themeName, themesOf, setTag } from './themes.js';
import { canRemind, reminder, remindAt, stopReminding, testReminder, keepReminding, noteForReminder } from './reminders.js';
import * as together from './together.js';
import * as cloud from './sync.js';
import * as voice from './voice.js';
import { setupSquire, squireShown, squireVerses, quizWith } from './squire.js';

/* ---------- Small helpers ---------- */
const $ = id => document.getElementById(id), keyOf = together.keyOf;
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const box = (cls, ...kids) => { const e = el('div', '', cls); e.append(...kids.filter(Boolean)); return e; };
const button = (text, cls, click) => { const b = el('button', text, cls); b.type = 'button'; b.onclick = click; return b; };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const memory = (key, value) => { try { if (value === undefined) return localStorage.getItem('sword-' + key); localStorage.setItem('sword-' + key, value); } catch {} };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let toastTimer;
function toast(message, undo) {
  const t = $('toast'), b = t.querySelector('button'), hide = () => { try { t.hidePopover(); } catch {} };
  t.querySelector('span').textContent = message;
  b.hidden = !undo; b.onclick = () => { hide(); undo(); };
  hide(); try { t.showPopover(); } catch {}
  clearTimeout(toastTimer); toastTimer = setTimeout(hide, undo ? 9000 : 4000);
}
/* A row of choices where one is picked */
function choices(holder, options, picked, change) {
  const draw = () => holder.replaceChildren(...options.map(([value, label]) => {
    const b = button(label, '', () => { picked = value; draw(); change?.(value); holder.querySelector('[aria-pressed=true]').focus(); });
    b.setAttribute('aria-pressed', value === picked); return b;
  }));
  draw();
  return { get: () => picked, set: v => { picked = v; draw(); } };
}
const versionOptions = VERSIONS.map(v => [v, v]);

const NAMES = { cards: 'Note cards', letters: 'First letters', fade: 'Fade out', blanks: 'Blanks', voice: 'Out loud', type: 'Type it' };
const ABOUT = { cards: 'See one side, remember the other.', letters: 'Say each word from its first letter.', fade: 'Words disappear over four rounds.', blanks: 'Tap a blank and type the missing word.', voice: 'Recite it, and every word is checked.', type: 'Write the whole verse from memory.' };

/* ---------- Your verses ---------- */
let verses = [], lists = [];   // lists: the playlists you made
const canRecite = () => voice.canListen && navigator.onLine !== false;
const modeName = d => { const m = modeFor(d, canRecite()); return m.back ? 'Name the reference' : NAMES[m.kind]; };
const seconds = v => 40 + v.data.text.split(/\s+/).length * .8;
const minutes = list => Math.max(1, Math.round(list.reduce((s, v) => s + seconds(v), 0) / 60));
const byBook = (a, b) => order(a.data.ref) - order(b.data.ref) || a.data.ref.localeCompare(b.data.ref);

function when(d) {
  if (due(d)) return 'today';
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const days = Math.round((d.due - midnight) / 864e5), date = new Date(d.due);
  return days <= 1 ? 'tomorrow' : days < 7 ? date.toLocaleDateString(undefined, { weekday: 'long' }) : date.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
}
function dots(d) {
  const e = el('span', '', 'dots' + (known(d) ? ' done' : '')); e.role = 'img'; e.ariaLabel = STEPS[step(d) - 1];
  for (let i = 1; i <= 3; i++) e.append(el('i', '', i <= step(d) ? 'on' : ''));
  return e;
}
function row(v, note, snippet, chips = []) {
  const d = v.data, li = el('li'), b = button('', '', () => openVerse(v.id)), words = el('span', '', 'words');
  words.append(el('strong', d.ref), el('span', `${d.version} · ${note}`, 'note'), ...(snippet ? [el('span', d.text, 'snip')] : []));
  if (chips.length) { const c = el('span', '', 'chips'); c.append(...chips.map(t => el('span', t))); words.append(c); }
  b.append(words, dots(d)); li.append(b); return li;
}
async function refresh() {
  const saved = (await all()).filter(v => !v.deleted);
  verses = saved.filter(v => v.data.kind !== 'list').sort(byBook);
  lists = saved.filter(v => v.data.kind === 'list').sort((a, b) => a.data.name.localeCompare(b.data.name));
  noteForReminder(verses.map(v => ({ due: v.data.due || 0, secs: seconds(v) })));
  draw();
}
function draw() {
  drawToday(); drawVerses(); drawLists(); drawUs(); squireVerses();
  if ($('playlist').open) drawList();
  if ($('detail').open) drawDetail();
}

/* ---------- Today ---------- */
function drawToday() {
  $('today').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const ready = verses.filter(v => due(v.data)).sort((a, b) => (a.data.due || 0) - (b.data.due || 0)), fresh = ready.filter(v => step(v.data) === 1).length, done = verses.filter(v => known(v.data)).length;
  const pick = button('Or pick a mode yourself', 'link', pickMode);
  $('review').replaceChildren(...!verses.length
    ? [el('h2', 'Start with one verse'), el('p', 'Add a verse you’d like to know by heart, and your reviews will show up here.'), button('Add a verse', 'main wide', () => go('add'))]
    : !ready.length ? [el('p', 'Today’s review', 'kicker'), el('h2', 'All caught up'), el('p', `Your next review is ${when(verses.reduce((a, b) => a.data.due < b.data.due ? a : b).data)}.`, 'sub'), button('Practice anyway', 'wide', pickMode)]
    : [el('p', 'Today’s review', 'kicker'), el('h2', plural(ready.length, 'verse')),
      el('p', `About ${plural(minutes(ready), 'minute')} · ${[fresh && `${fresh} new`, ready.length > fresh && `${ready.length - fresh} to review`].filter(Boolean).join(', ')}`, 'sub'),
      button('Start review', 'main wide', () => begin(ready)), pick]);
  $('duebox').hidden = !ready.length;
  $('duelist').replaceChildren(...ready.map(v => row(v, modeName(v.data))));
  drawWeek();
  $('memorized').hidden = !done;
  $('memorized').children[1].textContent = `Memorized · ${plural(done, 'verse')}`;
}
/* The last seven days, with today at the end */
function drawWeek() {
  const did = new Set(verses.flatMap(v => v.data.days || [])), days = [...Array(7)].map((_, i) => { const t = new Date(); t.setHours(12, 0, 0, 0); t.setDate(t.getDate() - 6 + i); return t; });
  $('week').hidden = !verses.length;
  $('weekcount').textContent = `${days.filter(t => did.has(dayName(t))).length} of 7 days`;
  $('weekdays').replaceChildren(...days.map((t, i) => {
    const li = el('li', '', i === 6 ? 'now' : ''), on = did.has(dayName(t)), mark = el('span', '', on ? 'mark on' : 'mark'), name = el('span', t.toLocaleDateString(undefined, { weekday: 'narrow' }));
    name.ariaHidden = 'true'; mark.role = 'img'; mark.ariaLabel = `${t.toLocaleDateString(undefined, { weekday: 'long' })}: ${on ? 'practiced' : 'not practiced'}`;
    li.append(name, mark); return li;
  }));
}
$('memorized').onclick = () => { part.set('all'); drawPart(); only.set('done'); $('search').value = ''; drawVerses(); go('verses'); };

/* ---------- All verses ---------- */
$('sort').value = ['due', 'new', 'book'].find(s => s === memory('sort')) || 'due';
$('sort').onchange = () => { memory('sort', $('sort').value); drawVerses(); };
const only = choices($('only'), [['all', 'All'], ['done', 'Memorized']], 'all', () => drawVerses());
function drawVerses() {
  const n = verses.length, done = verses.filter(v => known(v.data)).length;
  $('count').textContent = n ? `${plural(n, 'verse')}, ${done} memorized` : '';
  const q = $('search').value.toLowerCase().split(/\s+/).filter(Boolean), last = only.get() === 'done';
  const hits = verses.filter(({ data: d }) => (!last || known(d)) && q.every(w => `${d.ref} ${d.version} ${d.text}`.toLowerCase().includes(w)));
  if ($('sort').value === 'due') hits.sort((a, b) => (a.data.due || 0) - (b.data.due || 0));
  if ($('sort').value === 'new') hits.sort((a, b) => (b.data.created || 0) - (a.data.created || 0));
  $('find').hidden = !n;
  $('status').textContent = !n ? 'Verses you add will show up here.' : hits.length ? q.length ? `${plural(hits.length, 'verse')} found` : '' : q.length ? 'No verses match that search.' : 'Nothing memorized yet. Verses move here as you practice.';
  $('list').replaceChildren(...hits.map(v => row(v, due(v.data) ? 'ready today' : `next review ${when(v.data)}`, true)));
}
$('search').oninput = drawVerses;
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());

/* ---------- Playlists. Themes fill themselves, and you can make your own ---------- */
const part = choices($('part'), [['all', 'All verses'], ['lists', 'Playlists']], 'all', () => drawPart());
function drawPart() { const mine = part.get() === 'lists'; $('allpart').hidden = mine; $('listpart').hidden = !mine; }
const themeList = name => ({ theme: name, name, verses: verses.filter(v => themesOf(v.data).includes(name)) });
// Verses keep the order they were added in. One you deleted is skipped, and comes back if you undo
const ownList = l => ({ id: l.id, name: l.data.name, verses: l.data.verses.map(id => verses.find(v => v.id === id)).filter(Boolean) });
const about = list => `${plural(list.length, 'verse')} · about ${minutes(list)} min`;

/* One theme a day: the one with the most verses ready for review, and it stays put until tomorrow */
function suggestion(full) {
  const today = dayName(Date.now()), [day, name] = (memory('suggested') || '').split('|');
  const kept = day === today && full.find(l => l.name === name);
  if (kept || !full.length) return kept || null;
  const ready = l => l.verses.filter(v => due(v.data)).length, most = Math.max(...full.map(ready)), best = full.filter(l => ready(l) === most);
  const pick = best[Math.floor(Date.now() / 864e5) % best.length];
  memory('suggested', `${today}|${pick.name}`);
  return pick;
}
function drawLists() {
  const full = allThemes(verses).map(themeList).filter(l => l.verses.length), today = suggestion(full);
  const tile = l => { const b = button('', 'tile', () => openList(l.theme ? { theme: l.theme } : { id: l.id })); b.append(el('strong', l.name), el('span', plural(l.verses.length, 'verse'), 'note')); return b; };
  const add = button('', 'tile new', () => editList()); add.append(el('strong', '+ New playlist'), el('span', 'Your own mix', 'note'));
  $('listpart').replaceChildren(...[
    today && box('card', el('p', 'Suggested for today', 'kicker'), el('h2', today.name), el('p', about(today.verses), 'sub'), button('Play', 'main wide', () => begin(today.verses)), button('See the verses', 'link', () => openList({ theme: today.name }))),
    box('', el('h2', 'Your playlists', 'label'), box('tiles', ...lists.map(l => tile(ownList(l))), add)),
    full.length ? box('', el('h2', 'Themes', 'label'), box('tiles', ...full.map(tile))) : el('p', verses.length ? 'Theme playlists appear when a verse has a theme.' : 'Theme playlists fill in by themselves as you add verses.', 'sub')
  ].filter(Boolean));
}

let playing;   // which playlist is open: { theme }, { id } or { shared }
const openedList = () => { if (playing?.theme) return themeList(playing.theme); const l = lists.find(l => l.id === playing?.id); return l && ownList(l); };
function openList(which) { playing = which; drawList(); if (which.shared) { const l = us().lists.find(l => l.id === which.shared), w = l && together.weekVerse(l); viewed(w && mineFor(w)?.data.src); } if (!$('playlist').open) $('playlist').showModal(); $('playlist').scrollTop = 0; }
function drawList() {
  if (playing?.shared) return drawOurs();
  const l = openedList();
  if (!l) return $('playlist').close();
  const n = l.verses.length, rows = el('ul', '', 'rows');
  rows.append(...l.verses.map(v => row(v, due(v.data) ? 'ready today' : `next review ${when(v.data)}`, false, themesOf(v.data).filter(t => t !== l.theme))));
  $('listtitle').textContent = l.name; $('listedit').hidden = !!l.theme;
  const play = button('Play', n > 1 ? 'main' : 'main wide', () => begin(l.verses));
  $('listbody').replaceChildren(...[
    el('p', n ? `${plural(n, 'verse')} · ${l.verses.filter(v => known(v.data)).length} memorized · about ${minutes(l.verses)} min` : 'No verses yet.', 'sub'),
    !n ? !l.theme && button('Choose verses', 'main wide', () => editList(l.id)) : n > 1 ? box('two', play, button('Shuffle', '', () => begin(shuffle([...l.verses])))) : play,
    n && voice.canListen && button('Quiz me with Squire', 'wide', () => squireWith(l.name, l.verses)),
    el('p', l.theme ? THEMES.includes(l.theme) ? `Verses with the theme ${l.name} join this playlist automatically.` : `Verses you give your theme ${l.name} show up here.` : 'You choose the verses in this playlist.', 'hint'), rows,
    !l.theme && n && others().length && button(`Share a copy with ${others().length === 1 && others()[0].name || 'your partner'}`, 'link', () => editShared(null, l))
  ].filter(Boolean));
}

/* Making or changing a playlist, your own or a shared one */
function openMaker(m) {
  const name = $('listname'), find = $('listfind'), week = $('listweek'), chosen = new Set(m.chosen), labels = new Map(m.items.map(i => [i.key, i.label]));
  const wrong = text => { $('listerror').textContent = text; $('listerror').hidden = !text; if (text) $('listmaker').scrollTop = 0; };
  const tell = () => {
    const list = [...chosen].filter(k => labels.has(k)), was = week.value;
    $('listpicked').textContent = m.items.length ? `${plural(list.length, 'verse')} chosen` : 'Add some verses first, then you can choose them here.';
    week.replaceChildren(new Option('None', ''), ...list.map(k => new Option(labels.get(k), k))); week.value = list.includes(was) ? was : '';
  };
  name.value = m.name; find.value = ''; wrong(''); $('makertitle').textContent = m.title;
  $('listdelete').hidden = !m.remove; $('sharedbox').hidden = !m.shared; $('listends').value = m.ends || '';
  const all = m.items.map(i => {
    const l = el('label', '', 'check'), c = el('input'); c.type = 'checkbox'; c.checked = chosen.has(i.key);
    c.onchange = () => { c.checked ? chosen.add(i.key) : chosen.delete(i.key); tell(); };
    l.append(c, el('span', i.label)); return { l, words: i.words.toLowerCase() };
  });
  find.oninput = () => { const q = find.value.toLowerCase().split(/\s+/).filter(Boolean); all.forEach(a => a.l.hidden = !q.every(w => a.words.includes(w))); };
  find.parentElement.hidden = !m.items.length;
  $('listchoices').replaceChildren(...all.map(a => a.l)); tell(); week.value = m.week || '';
  const busy = async work => { $('listsave').disabled = $('listdelete').disabled = true; try { await work(); } catch (e) { wrong(e.message); } $('listsave').disabled = $('listdelete').disabled = false; };
  $('listsave').disabled = $('listdelete').disabled = false;
  $('listsave').onclick = () => {
    const title = tidy(name.value), taken = title && m.taken(title.toLowerCase());
    if (!title || taken) { wrong(taken || 'Give your playlist a name.'); return name.focus(); }
    wrong(''); busy(async () => { const which = await m.save({ name: title, chosen: [...chosen].filter(k => labels.has(k) || !m.shared), ends: $('listends').value, week: week.value }); $('listmaker').close(); openList(which); });
  };
  $('listdelete').onclick = () => busy(async () => { await m.remove(); $('listmaker').close(); $('playlist').close(); });
  $('listmaker').showModal(); $('listmaker').scrollTop = 0;
  if (!m.name) name.focus();
}
function editList(id) {
  const old = lists.find(l => l.id === id)?.data;
  openMaker({
    title: old ? 'Edit playlist' : 'New playlist', name: old?.name || '', chosen: old?.verses || [],
    items: verses.map(v => ({ key: v.id, label: `${v.data.ref} · ${v.data.version}`, words: `${v.data.ref} ${v.data.version} ${v.data.text}` })),
    taken: t => lists.some(l => l.id !== id && l.data.name.toLowerCase() === t) && 'You already have a playlist with that name.',
    save: async m => {
      const key = id || crypto.randomUUID();
      try { await saveList(key, { ...(lists.find(l => l.id === id)?.data || {}), name: m.name, verses: m.chosen }); } catch { throw new Error('This playlist could not be saved. Your device may be out of space.'); }
      await refresh(); syncSoon(); return { id: key };
    },
    remove: old && (async () => {
      const l = lists.find(l => l.id === id); if (!l) return;
      await saveList(l.id, l.data, true); await refresh(); syncSoon();
      toast(`${l.data.name} deleted. Its verses are still here.`, async () => { await saveList(l.id, l.data); await refresh(); syncSoon(); });
    })
  });
}
// Playlists are stored next to the verses, so they sync the same way. The empty fields keep an older copy of Sword from tripping over them
const saveList = (id, d, deleted) => saveVerse(id, { created: Date.now(), ...d, kind: 'list', ref: '', version: '', text: '' }, deleted);
$('listedit').onclick = () => playing.shared ? editShared(playing.shared) : editList(playing.id);
/* On a verse's own screen: tap a playlist to put the verse in it or take it out */
function inLists(v) {
  if (!lists.length) return '';
  return box('card inlists', el('h3', 'Your playlists'), box('row', ...lists.map(l => {
    const on = l.data.verses.includes(v.id), b = button(l.data.name, '', async () => {
      const now = lists.find(x => x.id === l.id).data;
      try { await saveList(l.id, { ...now, verses: on ? now.verses.filter(id => id !== v.id) : [...now.verses, v.id] }); } catch { return toast('That could not be saved.'); }
      await refresh(); syncSoon(); [...document.querySelectorAll('#detbody .inlists button')].find(x => x.textContent === l.data.name)?.focus();
    });
    b.setAttribute('aria-pressed', on); return b;
  })), el('p', 'Tap a playlist to add this verse or take it out.', 'hint'));
}

/* ---------- Us: what the two of you share ---------- */
const us = () => { const me = account()?.user; return me && together.us.me === me ? together.us : together.blank(me); };
const others = () => us().people.filter(p => p.user_id !== us().me);
const nameOf = p => p?.name || (others().length > 1 ? 'Someone' : 'Your partner');
const person = id => us().people.find(p => p.user_id === id);
const mineFor = e => verses.find(v => keyOf(v.data) === keyOf(e));
const longDay = day => new Date(day + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
const spans = (cls, ...kids) => { const e = el('span', '', cls); e.append(...kids.filter(Boolean)); return e; };   // for use inside buttons
const lasts = l => l.ends ? ` · ${together.ended(l) ? 'ended' : 'ends'} ${longDay(l.ends)}` : '';

async function usNow(tell) {
  if (account()) await together.load();
  drawShared();
  // Only after a full sync, so a new device never reports that you know nothing
  if (tell && us().status === 'ok') await together.publish(e => { const v = mineFor(e); return v ? step(v.data) : 0; }).catch(() => {});
}
function drawShared() { drawUs(); if ($('playlist').open && playing?.shared) drawList(); }

/* One line and bar for each person */
function race(l) {
  const u = us(), n = l.verses.length, everyone = [...u.people].sort((a, b) => (b.user_id === u.me) - (a.user_id === u.me));
  return spans('race', ...everyone.map(p => {
    const steps = u.progress.find(x => x.list_id === l.id && x.user_id === p.user_id)?.steps || {}, at = e => { if (p.user_id !== u.me) return steps[keyOf(e)] || 0; const v = mineFor(e); return v ? step(v.data) : 0; };
    const done = l.verses.filter(e => at(e) === 3).length, going = l.verses.filter(e => at(e) === 2).length, meter = spans('meter', el('i', '', 'done'), el('i'));
    meter.ariaHidden = 'true'; meter.children[0].style.width = `${n && done / n * 100}%`; meter.children[1].style.width = `${n && going / n * 100}%`;
    return spans('', spans('split', el('span', p.user_id === u.me ? 'You' : nameOf(p)), el('span', `${done} of ${n}${going ? `, ${going} familiar` : ''}`, 'note')), meter);
  }));
}
function cheerCards() {
  return us().cheers.filter(c => c.to_id === us().me && !c.seen).map(c => {
    const card = box('card cheer', el('p', `A cheer from ${nameOf(person(c.from_id))}`, 'kicker'), el('p', c.message, 'verse'), button('Got it', '', () => { together.sawCheer(c); drawUs(); }));
    return card;
  });
}
let naming = false;
function drawUs() {
  const u = us(), fresh = cheerCards();
  // The dot shows on Menu, and on Us inside it
  for (const [b, name] of [[$('menubtn'), 'Menu'], [document.querySelector('[data-tab=us]'), 'Us']]) { b.querySelector('.badge').hidden = !fresh.length; fresh.length ? b.setAttribute('aria-label', name + ', new cheer') : b.removeAttribute('aria-label'); }
  $('cheers').replaceChildren(...fresh); $('cheers').hidden = !fresh.length;
  if (document.activeElement?.id === 'myname') return;   // don't interrupt typing
  const says = (title, text, ...more) => $('usbody').replaceChildren(box('card', el('h2', title), el('p', text), ...more));
  if (u.status === 'out') return says('Memorize together', 'Sign in to share playlists, see each other’s progress and send cheers.', button('Sign in', 'main wide', () => { $('settings').click(); $('email').focus(); }));
  if (u.status === 'setup') return says('One more step', 'The shared area isn’t set up in Supabase yet. The README has the steps, under “Set up the Us tab”.', button('Check again', 'wide', () => usNow()));
  if (u.status === 'member') return says('Almost there', 'Your account was made after the shared area. In Supabase, run us.sql once more to join it.', button('Check again', 'wide', () => usNow()));
  if (!u.people.length) return u.status === 'loading' ? $('usbody').replaceChildren(el('p', 'Opening…', 'sub')) : says('Not connected', u.status === 'offline' ? 'You’re offline. What you share will show up here when you have internet.' : 'Sword couldn’t open the shared area just now.', button('Try again', 'wide', () => usNow()));
  const me = person(u.me), sorted = [...u.lists].sort((a, b) => together.ended(a) - together.ended(b));
  const tile = l => { const b = button('', 'tile ours', () => openList({ shared: l.id })), w = together.weekVerse(l); b.append(spans('', el('strong', l.name), el('span', plural(l.verses.length, 'verse') + lasts(l), 'note')), ...(w ? [el('span', `This week: ${w.ref}`, 'kicker')] : []), race(l)); return b; };
  const add = button('', 'tile new', () => editShared()); add.append(el('strong', '+ New shared playlist'), el('span', 'You can both change it', 'note'));
  const log = el('ul', '', 'log');
  log.append(...u.cheers.filter(c => c.seen || c.from_id === u.me).slice(0, 6).map(c => { const li = el('li'), out = c.from_id === u.me; li.append(el('span', `“${c.message}”`), el('span', `${out ? `You to ${nameOf(person(c.to_id))}` : `From ${nameOf(person(c.from_id))}`} · ${new Date(c.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${out && c.seen ? ' · seen' : ''}`, 'note')); return li; }));
  $('usbody').replaceChildren(...[
    u.status !== 'ok' && u.status !== 'loading' && el('p', u.status === 'offline' ? 'You’re offline. This is how things looked last time.' : 'Sword couldn’t get the newest version just now. This is how things looked last time.', 'sub'),
    (!me.name || naming) && nameForm(me), ...cheerCards(),
    box('', el('h2', 'Shared playlists', 'label'), box('stack', ...sorted.map(tile), add)),
    ...others().map(p => box('card', el('h3', `Encourage ${p.name || 'your partner'}`), el('p', 'It shows up when they open Sword.', 'sub'), button('Send a cheer', 'wide', () => openCheer(p)))),
    !others().length && box('card', el('h3', 'Just you so far'), el('p', 'The other person needs a Sword account in Supabase. After you add it, run us.sql once more.')),
    log.children.length && box('', el('h2', 'Cheers', 'label'), log),
    me.name && !naming && button(`You’re “${me.name}” here. Change`, 'link', () => { naming = true; drawUs(); $('myname').focus(); })
  ].filter(Boolean));
}
function nameForm(me) {
  const form = el('form', '', 'card'), l = el('label', me.name ? 'Your name' : 'What’s your name?'), i = el('input'), wrong = el('p', '', 'error'), save = el('button', 'Save', 'main');
  l.htmlFor = i.id = 'myname'; i.maxLength = 40; i.value = me.name; i.autocomplete = 'given-name'; wrong.hidden = true; wrong.setAttribute('role', 'alert');
  form.append(box('', l, i, el('p', 'Shown to the person you share with.', 'hint')), wrong, save);
  form.onsubmit = async e => {
    e.preventDefault(); const name = tidy(i.value); if (!name) return i.focus();
    save.disabled = true;
    try { await together.saveName(name); naming = false; i.blur(); drawUs(); } catch (err) { wrong.textContent = err.message; wrong.hidden = false; save.disabled = false; }
  };
  return form;
}

/* Sending a cheer */
const CHEERS = ['Keep going!', 'Proud of you!', 'You’ve got this!', 'Praying for you today'];
function openCheer(p) {
  const text = $('cheertext'), wrong = $('cheererror'), send = $('cheersend');
  $('cheertitle').textContent = `Cheer for ${p.name || 'your partner'}`; text.value = ''; wrong.hidden = true; send.disabled = false;
  $('cheerpicks').replaceChildren(...CHEERS.map(c => button(c, '', () => { text.value = c; send.focus(); })));
  send.onclick = async () => {
    const message = tidy(text.value); if (!message) { wrong.textContent = 'Pick one, or write your own.'; wrong.hidden = false; return; }
    send.disabled = true; wrong.hidden = true;
    try { await together.cheer(p.user_id, message); $('cheer').close(); drawUs(); toast(`Sent to ${nameOf(p)}`); }
    catch (e) { wrong.textContent = e.message; wrong.hidden = false; send.disabled = false; }
  };
  $('cheer').showModal();
}

/* One shared playlist */
let adding = '';
function drawOurs() {
  const l = us().lists.find(l => l.id === playing.shared);
  if (!l) return $('playlist').close();
  const have = l.verses.map(mineFor).filter(Boolean), need = l.verses.length - have.length, w = together.weekVerse(l), rows = el('ul', '', 'rows');
  rows.append(...l.verses.map(e => {
    const v = mineFor(e); if (v) return row(v, due(v.data) ? 'ready today' : `next review ${when(v.data)}`);
    const li = el('li', '', 'absent'); li.append(el('strong', e.ref), el('span', `${e.version} · not in your verses yet`, 'note')); return li;
  }));
  $('listtitle').textContent = l.name; $('listedit').hidden = false;
  const play = button('Play', have.length > 1 ? 'main' : 'main wide', () => begin(have)), get = button(adding || `Add ${need === 1 ? 'the missing verse' : `the ${need} missing verses`}`, have.length ? 'wide' : 'main wide', () => addMissing(l)); get.disabled = !!adding;
  $('listbody').replaceChildren(...[
    el('p', plural(l.verses.length, 'verse') + lasts(l), 'sub'),
    w && box('card', el('p', 'This week’s verse', 'kicker'), el('h3', `${w.ref} · ${w.version}`), (mineFor(w)?.data.text || w.text) && el('p', mineFor(w)?.data.text || w.text, 'verse')),
    have.length > 1 ? box('two', play, button('Shuffle', '', () => begin(shuffle([...have])))) : have.length ? play : '',
    have.length && voice.canListen && button('Quiz me with Squire', 'wide', () => squireWith(l.name, have)),
    need && box('', get, el('p', `${need === 1 ? 'One verse here isn’t' : `${need} verses here aren’t`} in your own verses yet. Adding lets you practice.`, 'hint')),
    box('card', el('h3', 'Memorized so far'), race(l)), rows, w && button('Copyright notices', 'link cite')
  ].filter(Boolean));
}
/* Copies the verses you don't have into your own. Typed ones come with their words, and the rest are looked up fresh */
async function addMissing(l) {
  const need = l.verses.filter(e => !mineFor(e)), me = account()?.user; let n = 0, bad = 0, stopped = '';
  for (const e of need) {
    adding = `Adding ${n + bad + 1} of ${need.length}…`; drawShared();
    if (mineFor(e)) continue;
    try {
      const d = { ref: e.ref, version: e.version, ...(e.text ? { text: e.text } : await lookup(e.ref, e.version)) };
      if (account()?.user !== me) break;
      await saveVerse(crypto.randomUUID(), fresh(d)); n++;
    } catch (err) { if (err.code === 'notfound') { bad++; continue; } stopped = err.message || 'Your device may be out of space.'; break; }
  }
  adding = ''; await refresh(); syncSoon();
  toast(`${plural(n, 'verse')} added.${bad ? ` ${bad} could not be found.` : ''}${stopped ? ` ${stopped}` : ''}`);
}
/* Making or changing one. start: an own playlist to copy */
function editShared(id, start) {
  const old = us().lists.find(l => l.id === id), known = new Map((old?.verses || []).map(e => [keyOf(e), e]));
  // Notes and progress are left out, and looked-up words too: each person looks those up for themselves
  for (const { data: d } of verses) if (!known.has(keyOf(d))) known.set(keyOf(d), { ref: d.ref, version: d.version, ...(!d.src && { text: d.text }) });
  openMaker({
    title: old ? 'Edit shared playlist' : 'New shared playlist', name: old?.name || start?.name || '', shared: true, ends: old?.ends || '', week: old && together.weekVerse(old) ? keyOf(together.weekVerse(old)) : '',
    items: [...known].map(([key, e]) => ({ key, label: `${e.ref} · ${e.version}`, words: `${e.ref} ${e.version} ${e.text || mineFor(e)?.data.text || ''}` })),
    chosen: old ? old.verses.map(keyOf) : start ? start.verses.map(v => keyOf(v.data)) : [],
    taken: t => us().lists.some(l => l.id !== id && l.name.toLowerCase() === t) && 'You already share a playlist with that name.',
    save: async m => {
      if (!m.chosen.length) throw new Error('Choose at least one verse.');
      const saved = await together.saveShared({ id: id || crypto.randomUUID(), updated: old?.updated, name: m.name, verses: m.chosen.map(k => known.get(k)), ends: m.ends, week: m.week ? { key: m.week, start: together.sunday() } : null });
      drawUs(); syncSoon(); return { shared: saved.id };
    },
    remove: old && (async () => {
      const gone = await together.saveShared(old, true); drawUs();
      toast(`${old.name} deleted for both of you. Your verses are still here.`, async () => { try { await together.saveShared(gone); drawUs(); } catch (e) { toast(e.message); } });
    })
  });
}

/* ---------- Tabs. The phone's back button returns to Today ---------- */
const TABS = ['today', 'verses', 'squire', 'add', 'us'];
function showTab(tab) {
  TABS.forEach(t => $('view-' + t).hidden = t !== tab);
  document.querySelectorAll('[data-tab]').forEach(b => b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('menubtn').classList.toggle('here', tab === 'us');
  scrollTo(0, 0); squireShown(tab === 'squire');
}
const tabNow = () => TABS.find(t => t === history.state?.tab) || 'today';
function go(tab) {
  const now = tabNow();
  if (tab !== now) {
    if (tab === 'today') return history.back();
    now === 'today' ? history.pushState({ tab }, '') : history.replaceState({ tab }, '');
  }
  showTab(tab);
  if (tab === 'us') usNow();
}
addEventListener('popstate', () => showTab(tabNow()));
// Choosing anything in the menu closes it
$('menu').addEventListener('click', e => { if (e.target.closest('button')) $('menu').hidePopover(); }, true);
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => go(b.dataset.tab));
drawPart();
/* Opens Squire with these verses, from a playlist or a verse */
function squireWith(name, list) { $('detail').close(); $('playlist').close(); go('squire'); quizWith(name, list); }
/* Saves a try with Squire. before: the verse as it was, so "count it anyway" can replace the first answer. Says if it just became memorized */
async function record(id, before, good) {
  const v = verses.find(v => v.id === id); if (!v) return false;
  const was = Object.fromEntries(['box', 'wait', 'wins', 'winDay', 'mem', 'due', 'seen', 'right', 'days', 'slip'].map(k => [k, before[k]])), after = practiced({ ...v.data, ...was }, good, true);
  await patch(v, after);
  return !known(before) && known(after);
}
const everyList = () => [...lists.map(ownList), ...us().lists.map(l => ({ name: l.name, verses: l.verses.map(mineFor).filter(Boolean) })), ...allThemes(verses).map(themeList)];
setupSquire({ el, box, button, choices, plural, go, memory, begin, when, record, playlists: everyList, trouble: e => trouble(e), verses: () => verses, ready: () => verses.filter(v => due(v.data)).sort((a, b) => (a.data.due || 0) - (b.data.due || 0)) });
showTab(tabNow());

/* ---------- One verse ---------- */
let shown, tagsOpen;   // tagsOpen: keeps the theme list open while you use it
const current = () => verses.find(v => v.id === shown);
function openVerse(id) { shown = id; tagsOpen = false; drawDetail(); viewed(current()?.data.src); if (!$('detail').open) $('detail').showModal(); $('detail').scrollTop = 0; }
function drawDetail() {
  const v = current();
  if (!v) return $('detail').close();
  if (document.activeElement?.matches('#detail .inside *')) return;   // don't interrupt choosing themes
  const d = v.data, at = step(d), bar = box('steps');
  STEPS.forEach((name, i) => bar.append(el('span', name, i < at ? i === at - 1 ? 'on now' : 'on' : '')));
  if (at === 3) bar.classList.add('done');
  const head = box('split', el('h3', 'Your progress'), el('span', `Step ${at} of 3`, 'sub'));
  const next = due(d) ? 'Ready to review today.' : `Next review: ${when(d)}.`;
  const tags = box('');
  themePicker(tags, () => (current() || v).data, t => { patch(v, { themes: t }); drawLists(); if ($('playlist').open) drawList(); });
  tags.querySelector('details').open = !!tagsOpen;
  tags.addEventListener('toggle', e => { if (tags.isConnected && e.target.isConnected) tagsOpen = e.target.open; }, true);
  $('dettitle').textContent = d.ref;
  $('detbody').replaceChildren(box('', el('p', d.text, 'verse'), el('p', d.version, 'sub'), overdue(d) && el('p', 'Sword hasn’t been able to check this text for changes in over 30 days. Open Sword with internet, signed in, to update it.', 'hint')),
    box('stack', button(due(d) ? 'Practice now' : 'Practice this verse', 'main wide', () => begin([v])), voice.canListen && button('Practice with Squire', 'wide', () => squireWith('One verse', [v]))),
    box('card', head, bar, el('p', `${advice(d)} ${next}`, 'sub')), box('card', el('h3', 'Themes'), tags), inLists(v), accepted(v), button('Copyright notices', 'link cite'));
}

/* Every screen with verses links to the copyright notices */
document.addEventListener('click', e => { if (!e.target.closest('.cite')) return; paint(true); $('panel').showModal(); $('copyright').scrollIntoView(); $('copyright').focus({ preventScroll: true }); });

/* Spellings saved from the out loud quiz */
function accepted(v) {
  const list = v.data.also || [];
  if (!list.length) return '';
  return box('card', el('h3', 'Also accepted out loud'), ...list.map(a => box('split mid', el('span', `“${a.show}” is “${a.word}”`), button('Remove', '', async () => { await patch(v, { also: list.filter(x => x !== a) }); drawDetail(); }))));
}

/* ---------- Add or change one verse ---------- */
const twin = (d, but) => verses.find(v => v.id !== but && v.data.ref === d.ref && v.data.version === d.version);
const fresh = d => ({ ref: d.ref, version: d.version, text: d.text, created: Date.now(), wait: 0, wins: 0, due: 0, seen: 0, right: 0, ...(d.src && { src: d.src }) });
const favorite = () => VERSIONS.find(v => v === memory('version')) || 'NKJV';
/* The themes on a verse: a drop-down with a checkbox for each one, and a box to make your own */
function themePicker(holder, get, change) {
  const { text, themes } = get(); let now = themes;   // kept here, so quick taps in a row all count
  const list = el('details', '', 'themes'), shown = el('span'), top = el('summary'), all = allThemes(verses);
  const on = () => themesOf({ text, themes: now }), tell = () => { const names = on().join(', '); shown.textContent = names || 'Choose themes'; shown.classList.toggle('none', !names); top.setAttribute('aria-label', `Themes: ${names || 'none yet'}`); };
  const set = (name, yes) => { now = setTag(now, name, yes); tell(); change(now); };
  const tick = name => { const l = el('label', '', 'check'), c = el('input'); c.type = 'checkbox'; c.checked = on().includes(name); c.onchange = () => set(name, c.checked); l.append(c, el('span', name)); return l; };
  const names = [...new Set([...all.slice(THEMES.length), ...on().filter(n => !THEMES.includes(n)), ...THEMES])], ticks = box('ticks', ...names.map(tick));   // your own come first
  const label = el('label', 'Make your own'), own = el('input', '', 'newtheme'), make = button('Add', '', () => {
    const name = themeName(own.value, names); if (!name) return own.focus();
    own.value = ''; set(name, true);
    const at = names.indexOf(name); if (at >= 0) ticks.children[at].firstChild.checked = true; else { names.unshift(name); ticks.prepend(tick(name)); }
  });
  own.maxLength = 30; own.autocomplete = 'off'; own.placeholder = 'Type a name'; own.enterKeyHint = 'done'; own.setAttribute('aria-label', 'Name of your own theme');
  own.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); make.click(); } };   // Enter adds the theme, and doesn't save the verse
  label.append(own); top.append(shown); top.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>');
  list.open = !!holder.querySelector('details')?.open; list.append(top, box('inside', ticks, box('owntheme', label, make)));
  tell(); holder.replaceChildren(list);
}
/* Builds the form used by the Add tab and by Edit */
function verseForm(holder, v, after) {
  const id = v ? 'edit' : 'add', form = el('form', '', 'stack'), field = (tag, name, label) => { const l = el('label', label), i = el(tag); l.htmlFor = i.id = `${id}-${name}`; i.autocomplete = 'off'; return [box('', l, i), i]; };
  const [refBox, ref] = field('input', 'ref', 'Reference'), [textBox, text] = field('textarea', 'text', 'Passage');
  const trouble = el('p', '', 'error'), link = el('a', 'Compare on Bible Gateway'), hint = el('p', 'Practice checks every word against this, so it needs to be exact. ', 'hint');
  const versions = box('row'), group = el('fieldset'), told = el('p', '', 'hint'), themed = el('fieldset'), tags = box('');
  group.append(el('legend', 'Translation'), versions); themed.append(el('legend', 'Themes'), tags); told.setAttribute('role', 'status');
  ref.placeholder = 'John 3:16'; ref.value = v?.data.ref || ''; text.placeholder = 'Or type it yourself'; text.value = v?.data.text || '';
  link.target = '_blank'; link.rel = 'noopener'; hint.append(link); textBox.append(hint); trouble.setAttribute('role', 'alert'); trouble.hidden = true;
  let got = v?.data.src ? { ref: v.data.ref, version: v.data.version, text: v.data.text, src: v.data.src } : null;   // what was looked up, if anything
  let asked = 0, busy = false, themes = v?.data.themes;
  const untouched = () => !!got && text.value === got.text;
  // The next step is the filled button: finding the verse first, then saving it
  const retheme = () => { const has = !!text.value.trim(); find.classList.toggle('main', !has); submit.classList.toggle('main', has); text.rows = has ? 6 : 2; themed.hidden = !has; if (!themed.hidden) themePicker(tags, () => ({ text: text.value, themes }), t => themes = t); };
  const version = choices(versions, versionOptions, v?.data.version || favorite(), () => { linkUp(); if (busy || untouched()) search(); });
  const linkUp = () => { const r = parseRef(ref.value); link.hidden = !r; if (r) link.href = `https://www.biblegateway.com/passage/?search=${encodeURIComponent(r.ref.replace(/–/g, '-'))}&version=${version.get()}`; };
  const tell = (m, bad) => { told.textContent = m; told.className = bad ? 'error' : 'hint'; told.hidden = !m; };
  const complain = m => { trouble.textContent = m; trouble.hidden = !m; return !!m; };
  const find = button('Find the verse', 'wide', () => search()), submit = el('button', v ? 'Save changes' : 'Add to my verses', 'wide save');
  const waiting = on => { busy = on; find.disabled = on; };
  async function search() {
    const r = parseRef(ref.value), me = ++asked, inVersion = version.get();
    complain('');
    if (!r) { waiting(false); return tell('Type a reference first, like John 3:16.', true); }
    waiting(true); tell('Looking it up…');
    try {
      const f = await lookup(r.ref, inVersion);
      if (me !== asked) return;
      const before = text.value, mine = before.trim() && !untouched() && tidy(before) !== f.text;
      got = { ref: r.ref, version: inVersion, ...f }; text.value = f.text; retheme(); viewed(f.src);
      tell(`${r.ref} from the ${inVersion}. Check it before you save.`);
      if (mine) toast('Your passage was replaced', () => { text.value = before; got = null; tell(''); retheme(); });
    } catch (e) {
      if (me !== asked) return;
      if (untouched() && got.version !== inVersion) { text.value = ''; got = null; retheme(); }   // it belonged to the other translation
      tell(`${e.message} You can also type the passage yourself.`, true);
    }
    waiting(false);
  }
  ref.oninput = () => {
    const r = parseRef(ref.value); if (r?.version) version.set(r.version); linkUp();
    if (busy) { asked++; waiting(false); tell(''); }
    if (untouched() && (r?.ref !== got.ref || version.get() !== got.version)) { text.value = ''; got = null; tell(''); retheme(); }
  };
  text.oninput = retheme;
  form.onsubmit = async e => {
    e.preventDefault();
    if (busy) return;
    if (!text.value.trim() && parseRef(ref.value)) return search();   // pressing Enter after the reference
    const typed = themeName(form.querySelector('.newtheme')?.value, allThemes(verses)); if (typed) themes = setTag(themes, typed, true);   // typed, but Add wasn't pressed
    const same = untouched(), d = { ref: parseRef(ref.value)?.ref || tidy(ref.value), version: version.get(), text: same ? got.text : tidy(text.value), src: same ? got.src : undefined, themes }, key = v?.id || crypto.randomUUID();
    if (complain(!d.ref || !d.text ? 'Fill in the reference and the passage.' : twin(d, v?.id) ? `You already have ${d.ref} in the ${d.version}.` : '')) return;
    try { await saveVerse(key, { ...(v ? verses.find(x => x.id === key)?.data || v.data : fresh(d)), ...d }); }
    catch { return complain('This verse could not be saved. Your device may be out of space.'); }
    await refresh(); syncSoon(); toast(`${d.ref} saved`); after(key);
  };
  form.append(trouble, refBox, group, box('', find, told), textBox, themed, submit); linkUp(); tell(''); retheme(); holder.replaceChildren(form);
}
const blankAdd = () => verseForm($('addform'), null, id => { blankAdd(); openVerse(id); });
blankAdd();
$('edit').onclick = () => { verseForm($('editform'), current(), () => $('editor').close()); $('editor').showModal(); };
$('delete').onclick = async () => {
  const v = current(); await saveVerse(v.id, v.data, true); $('editor').close(); $('detail').close(); await refresh(); syncSoon();
  toast(`${v.data.ref} deleted`, async () => { await saveVerse(v.id, v.data); await refresh(); syncSoon(); });
};

/* ---------- Add many, from pasted text ---------- */
let found = [], filling = 0;
const manyVersion = choices($('manyversion'), versionOptions, favorite(), () => preview());
$('addmany').onclick = () => { $('paste').value = ''; preview(); $('many').showModal(); };
$('many').addEventListener('close', () => filling++);
$('paste').oninput = () => preview();
const missing = () => found.filter(c => !c.text.trim() && parseRef(c.ref));
function preview() {
  filling++; $('fill').disabled = false; $('filled').textContent = '';
  const { cards, loose } = readCards($('paste').value, manyVersion.get());
  if (loose) cards.unshift({ ref: '', version: manyVersion.get(), text: loose });
  found = cards;
  $('preview').replaceChildren(...found.map((c, i) => {
    const item = box('item'), ref = el('input'), text = el('textarea'), note = el('p', '', 'hint'), row = box('row');
    ref.value = c.ref; ref.placeholder = 'Reference'; ref.setAttribute('aria-label', `Reference for card ${i + 1}`);
    text.value = c.text; text.rows = 4; text.placeholder = 'Passage'; text.setAttribute('aria-label', `Passage for card ${i + 1}`);
    const tell = c.tell = () => { note.textContent = c.problem || (!c.ref.trim() ? 'Add the reference for this one.' : !c.text.trim() ? 'The passage is missing.' : twin({ ...c, ref: parseRef(c.ref)?.ref || c.ref }) ? 'You already have this one, so it will be skipped.' : ''); count(); };
    // A looked-up passage belongs to its reference and translation, so changing either one clears it
    const changed = () => { c.problem = ''; if (c.src) { c.src = null; c.text = text.value = ''; } tell(); };
    c.put = f => { c.text = text.value = f.text; c.src = f.src; c.problem = ''; viewed(f.src); tell(); };
    ref.oninput = () => { c.ref = ref.value; changed(); }; text.oninput = () => { c.text = text.value; c.src = null; c.problem = ''; tell(); };
    choices(row, versionOptions, c.version, v => { c.version = v; changed(); });
    item.append(ref, row, text, note, button('Leave this one out', 'link', () => { found.splice(found.indexOf(c), 1); item.remove(); count(); }));
    return item;
  }));
  found.forEach(c => c.tell()); count();
}
/* Looks up every card that has a reference but no passage, one at a time */
$('fill').onclick = async () => {
  const me = ++filling, list = missing(); let done = 0, bad = 0;
  $('fill').disabled = true;
  for (const c of list) {
    $('filled').textContent = `Looking up ${done + bad + 1} of ${list.length}…`;
    const ref = c.ref, version = c.version, still = () => found.includes(c) && c.ref === ref && c.version === version && !c.text.trim();
    if (!still()) continue;
    try { const f = await lookup(parseRef(ref).ref, version); if (me !== filling) return; if (still()) { c.put(f); done++; } }
    catch (e) {
      if (me !== filling) return;
      if (e.code !== 'notfound') { $('fill').disabled = false; $('filled').textContent = `${e.message}${done ? ` ${plural(done, 'passage')} filled in so far.` : ''}`; return; }
      bad++; if (still()) { c.problem = e.message; c.tell(); }
    }
  }
  $('fill').disabled = false; $('filled').textContent = `${plural(done, 'passage')} filled in.${bad ? ` ${bad} not found.` : ''}`;
};
function usable() {
  const seen = new Set();
  return found.map(c => ({ ref: parseRef(c.ref)?.ref || tidy(c.ref), version: c.version, text: c.src ? c.text : tidy(c.text), src: c.src }))
    .filter(c => c.ref && c.text && !twin(c) && !seen.has(c.ref + c.version) && seen.add(c.ref + c.version));
}
function count() {
  const n = usable().length, empty = missing().length;
  $('savemany').disabled = !n; $('savemany').textContent = n ? `Add ${n}` : 'Add';
  $('found').textContent = found.length ? `Found ${plural(found.length, 'card')}. Check that every word is right.` : '';
  $('fill').hidden = !empty; $('fill').textContent = `Look up ${plural(empty, 'missing passage')}`;
}
$('savemany').onclick = async () => {
  const cards = usable();
  try { for (const c of cards) await saveVerse(crypto.randomUUID(), fresh(c)); } catch { toast('Some verses could not be saved.'); await refresh(); return; }
  $('many').close(); toast(`${plural(cards.length, 'verse')} added`); await refresh(); syncSoon();
};

/* ---------- Practice ---------- */
let turn = 0;   // changes whenever practice moves on or stops, so old steps know to give up
$('quiz').addEventListener('close', () => {
  if ($('quiz').open) return;   // the browser can report a close late, after practice was opened again
  turn++; voice.hush(); refresh(); syncSoon(); });
const show = (...kids) => { $('stage').replaceChildren(...kids.filter(Boolean)); $('quiz').scrollTop = 0; };
const heading = (text, count = '') => { $('qtitle').textContent = text; $('progress').textContent = count; $('modes').hidden = $('along').hidden = true; };
const along = (done, all) => { $('along').hidden = false; $('along').style.width = `${done / all * 100}%`; };   // the thin line under the title
const openQuiz = () => { if ($('quiz').open) return; turn++; voice.hush(); $('quiz').showModal(); };
const usableModes = () => Object.keys(NAMES).filter(k => k !== 'voice' || voice.canListen);
const newGame = (queue, kind, back) => ({ kind, back, queue, right: 0, done: 0, missed: [], reached: [], keepGoing: memory('going') === 'yes' });

/* Starts right away, choosing the mode for each verse */
function begin(list) { openQuiz(); play(newGame([...list], 'auto')); }
function pickMode() {
  heading('Pick a mode');
  show(box('stack', ...usableModes().map(k => { const b = button('', 'wide choice', () => setup(k)); b.append(el('b', NAMES[k]), el('span', ABOUT[k], 'note')); return b; })),
    !voice.canListen && el('p', 'To recite out loud, open Sword in Chrome.', 'hint'));
  openQuiz();
}
function setup(kind) {
  heading(NAMES[kind]);
  const pools = { due: verses.filter(v => due(v.data)), learning: verses.filter(v => !known(v.data)), all: verses };
  const labels = { due: 'Ready today', learning: 'Still learning', all: 'All of them' };
  const which = box('row'), many = box('row');
  let way, extra;
  const start = button('', 'main wide', () => {
    const size = +howMany.get(), pool = shuffle([...pools[pick.get()]]);
    play(newGame(size ? pool.slice(0, size) : pool, kind, way?.get() === 'back'));
  });
  const tell = () => { const n = pools[pick.get()].length, size = +howMany.get(); start.textContent = `Start with ${plural(size ? Math.min(size, n) : n, 'verse')}`; };
  const pick = choices(which, Object.keys(pools).filter(k => pools[k].length).map(k => [k, `${labels[k]} (${pools[k].length})`]), pools.due.length ? 'due' : 'all', tell);
  const howMany = choices(many, [['5', '5'], ['10', '10'], ['20', '20'], ['0', 'No limit']], '10', tell);
  const group = (name, row) => { const f = el('fieldset'); f.append(el('legend', name), row); return f; };
  if (kind === 'cards') { const row = box('row'); way = choices(row, [['front', 'Reference'], ['back', 'Passage']], 'front'); extra = group('Side to show first', row); }
  if (kind === 'voice') extra = box('stack', el('p', 'You’ll hear a reference, then recite the passage. Say “hint” if you’re stuck, and press Done or say “I’m done” when you finish.'), el('p', 'Needs internet.', 'hint'));
  tell();
  show(group('Which verses', which), group('How many', many), extra, start);
  openQuiz();
}

/* Saves how it went. good is true, false, or null for skipped. Repeat practice in the same round doesn't count. */
async function score(game, v, good, recall) {
  game.done++;
  if (good) game.right++; else game.missed.push(v);
  if (game.review || good === null) return;
  const before = known(v.data);
  v.data = practiced(verses.find(x => x.id === v.id)?.data || v.data, good, recall);
  verses = verses.map(x => x.id === v.id ? { ...x, data: v.data } : x);
  if (!before && known(v.data)) game.reached.push(v);
  try { await saveVerse(v.id, v.data); } catch { toast('Your progress could not be saved.'); }
}
const SCREENS = { cards: showCard, letters: showLetters, fade: showFade, blanks: showBlanks, voice: showVoice, type: showType };
function play(game) {
  const me = ++turn, v = game.queue[game.done];
  if (!v) return finish(game);
  const auto = game.kind === 'auto' ? modeFor(v.data, canRecite()) : game, kind = auto.kind, back = kind === 'cards' && !!auto.back;
  heading(`${game.done + 1} of ${game.queue.length}`);
  const next = async good => {
    if (me !== turn) return;
    turn++; voice.hush();
    await score(game, v, good, game.helped !== v.id && (kind === 'voice' || kind === 'type' || kind === 'cards' && !back));
    if ($('quiz').open) play(game);
  };
  /* Switching stays in effect for the rest of the session */
  $('modes').hidden = false;
  $('mode').replaceChildren(...usableModes().map(k => new Option(NAMES[k], k))); $('mode').value = kind;
  $('mode').onchange = () => { voice.hush(); if ($('stage').querySelector('.verdict.no')) game.helped = v.id; game.kind = $('mode').value; game.back = false; play(game); };
  along(game.done, game.queue.length);
  SCREENS[kind](game, v, next, () => me === turn, back); viewed(v.data.src);
}
function finish(game) {
  heading('Summary'); along(1, 1);
  const again = game.missed, list = el('ul');
  list.style.paddingLeft = '22px'; again.forEach(v => list.append(el('li', `${v.data.ref} (${v.data.version})`)));
  show(el('p', again.length ? `You got ${game.right} of ${game.queue.length}.` : game.queue.length === 1 ? 'You got it. Well done!' : `All ${game.queue.length} right. Well done!`, 'verdict'),
    ...game.reached.map(v => box('won', el('b', `${v.data.ref} is memorized`), el('span', 'It will come back now and then so it stays.'))),
    again.length && box('', el('p', 'Worth another look:'), list),
    again.length && button(`Practice ${again.length === 1 ? 'that one' : `those ${again.length}`} again`, 'main wide', () => play({ ...game, queue: shuffle([...again]), missed: [], reached: [], right: 0, done: 0, review: true, helped: null })),
    button('Finish', again.length ? 'wide' : 'main wide', () => $('quiz').close()));
}
const title = v => box('center', el('p', v.data.ref, 'big'), el('p', v.data.version, 'sub'));

/* The two buttons under a card: show the answer, or say you got it. Once it's showing, you can also say you missed it. */
function grade(next, reveal, label = 'Show the verse') {
  const e = box('two'), got = () => button('I got it', 'main', () => next(true));
  e.append(button(label, '', () => { reveal(); e.replaceChildren(button('Missed it', '', () => next(false)), got()); e.lastChild.focus({ preventScroll: true }); }), got());
  return e;
}

/* Note cards */
function showCard(game, v, next, current, back) {
  const d = v.data, card = button('', 'flip', () => card.classList.contains('turned') ? flip() : answer.firstChild.click()), inner = el('span', '', 'inner');
  const name = el('span', '', 'face front'); name.append(el('span', d.ref, 'big'), el('span', d.version, 'sub'));
  const words = el('span', '', 'face ruled'), cap = el('span', '', 'cap');
  cap.append(el('span', back ? 'Which verse is this?' : d.ref), el('span', d.version)); words.append(cap, el('span', d.text, 'passage'));
  const faces = back ? [words, name] : [name, words];
  faces[1].classList.add('back'); faces[1].ariaHidden = 'true'; inner.append(...faces); card.append(inner);
  const flip = () => { const turned = card.classList.toggle('turned'); faces[0].ariaHidden = String(turned); faces[1].ariaHidden = String(!turned); };
  const answer = grade(next, flip, back ? 'Show the reference' : 'Show the verse');
  show(card, answer);
}

/* First letters */
function showLetters(game, v, next) {
  const d = v.data, p = el('p', firstLetters(d.text), 'verse letters');
  show(box('card tall', el('h2', d.ref, 'exref'), el('p', d.version, 'sub'), p, el('p', ABOUT.letters, 'hint low')),
    grade(next, () => { p.textContent = d.text; p.classList.remove('letters'); }));
}

/* Fade out: four rounds, each hiding more words until the verse is gone */
function showFade(game, v, next) {
  const d = v.data, p = el('p', '', 'verse'), spots = [], count = el('p', '', 'sub'), under = box('');
  for (const piece of pieces(d.text)) {
    if (!piece.word) { p.append(piece.show); continue; }
    const w = el('span', '', 'spot'); w.append(el('span', piece.show)); spots.push(w); p.append(w);
  }
  const order = shuffle([...spots]);
  let round = 0;
  const hide = () => order.forEach((w, i) => w.classList.toggle('gone', i < Math.ceil(order.length * round / 4)));
  const forward = () => {
    round++; hide(); count.textContent = `Round ${round} of 4`;
    if (round === 4) return under.replaceChildren(grade(next, () => order.forEach(w => w.classList.remove('gone'))));
    const peek = button('Show the verse', '', () => { const open = peek.textContent === 'Show the verse'; open ? order.forEach(w => w.classList.remove('gone')) : hide(); peek.textContent = open ? 'Hide it again' : 'Show the verse'; });
    under.replaceChildren(box('two', peek, button('Next round', 'main', forward)));
    if (round > 1) under.querySelector('.main').focus({ preventScroll: true });
  };
  count.setAttribute('role', 'status'); forward();
  show(box('card tall', el('h2', d.ref, 'exref'), count, p, el('p', ABOUT.fade, 'hint low')), under);
}

/* Fill in the blanks */
function showBlanks(game, v, next, current) {
  const d = v.data, all = pieces(d.text), p = el('p', '', 'verse gaps'), blanks = [], say = el('p', '', 'hint'), keys = keyWords(all, shuffle);
  say.setAttribute('role', 'status');
  let last;
  all.forEach((piece, i) => {
    if (!keys.has(i)) return p.append(piece.show);
    const f = el('input'); f.autocomplete = 'off'; f.autocapitalize = 'none'; f.spellcheck = false; f.enterKeyHint = 'next';
    f.style.width = `${Math.max(9, piece.show.length + 3)}ch`; f.setAttribute('aria-label', `Blank ${blanks.length + 1}`);
    f.onfocus = () => last = f;
    f.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); (blanks[blanks.findIndex(b => b.f === f) + 1]?.f || test).focus(); } };
    blanks.push({ f, piece }); p.append(f);
  });
  const test = button('Check it', 'main', () => {
    const answer = all.map((piece, i) => keys.has(i) ? blanks.find(b => b.piece === piece).f.value.trim() || ' ' : piece.show).join('');
    const r = check(d.text, answer), good = r.perfect, on = button('Next', 'main wide', () => next(good));
    turnOff(); show(...result(v, r, false), on, !good && button('Count it anyway', 'wide', () => next(true))); on.focus({ preventScroll: true });
  });
  const turnOff = () => voice.hush();
  const speak = voice.canListen && button('Say the word', 'wide', async () => {
    const spot = last && !last.value ? last : blanks.find(b => !b.f.value)?.f || last;
    if (!spot) return;
    const want = blanks.find(b => b.f === spot).piece.show;
    speak.disabled = true; say.textContent = 'Listening…'; spot.classList.add('hearing');
    try {
      const heard = await voice.hear();
      if (!current() || !spot.isConnected) return;
      const words = heard.split(/\s+/).filter(Boolean);
      if (words.length) { spot.value = words.find(w => soundsLike(w, want)) ? want : words.at(-1); last = null; }
      say.textContent = words.length ? '' : 'I didn’t hear a word. Try again.';
    } catch (e) { if (current()) say.textContent = trouble(e); }
    spot.classList.remove('hearing'); speak.disabled = false;
  });
  show(box('card tall typed', el('h2', d.ref, 'exref'), el('p', d.version, 'sub'), p, say, el('p', ABOUT.blanks, 'hint low')), speak,
    box('two', button('Show the verse', '', () => {
      turnOff(); show(title(v), el('p', d.text, 'live'), box('two', button('Missed it', '', () => next(false)), button('I got it', 'main', () => next(true))));
    }), test));
}

/* Shows which words were missed */
function result(v, r, helped) {
  const p = el('p', '', 'live');
  for (const w of r.pieces) {
    if (w.kind === 'extra') p.append(el('span', w.said, 'w-extra'), ' ');
    else if (w.kind === 'ok') p.append(w.show + ' ');
    else { p.append(el('span', w.show, 'w-' + w.kind), ' '); if (w.kind === 'wrong') p.append(el('span', `(you said “${w.said}”)`, 'w-said'), ' '); }
  }
  const e = el('p', r.perfect ? helped ? 'Right, with some help' : 'Word perfect!' : r.right / r.total >= .8 ? 'Almost there' : 'Keep at it', 'verdict ' + (r.perfect ? 'yes' : 'no'));
  e.setAttribute('role', 'status');
  const points = el('p', `${r.right} of ${plural(r.total, 'word')} right${r.extra ? `, ${plural(r.extra, 'extra word')}` : ''}`, 'sub');
  return [title(v), box('', e, points), p, !r.perfect && el('p', 'Underlined words were missed or different. Crossed-out words aren’t in the verse.', 'hint')];
}

/* Typing */
function showType(game, v, next) {
  const d = v.data, t = el('textarea'), l = el('label', 'Type the passage'), hint = el('p', '', 'hint'); let helped = game.helped === v.id;
  t.rows = 6; t.id = 'answer'; l.htmlFor = 'answer'; t.autocomplete = 'off'; t.spellcheck = false; hint.setAttribute('role', 'status');
  const done = button('Check it', 'main', () => {
    const r = check(d.text, t.value, { ref: d.ref }), good = r.perfect && !helped, on = button('Next', 'main wide', () => next(good));
    show(...result(v, r, helped), on, !good && !helped && button('Count it anyway', 'wide', () => next(true))); on.focus({ preventScroll: true });
  });
  const help = button('Give me a hint', '', () => { helped = true; const p = place(d.text, t.value, { ref: d.ref }); hint.textContent = p.next ? `Next words: ${p.next}` : 'That’s the whole verse.'; t.focus(); });
  show(title(v), box('', l, t), hint, box('two', help, done));
  t.focus();
}

/* What to say when listening doesn't work */
const trouble = e => ({ 'not-allowed': 'Sword isn’t allowed to use the microphone. Allow it in Chrome’s settings for this site, then try again.', 'service-not-allowed': 'Voice typing is turned off on this device.', 'audio-capture': 'No microphone was found.', network: 'Listening needs internet, and it couldn’t connect.' })[e.message] || 'Listening stopped unexpectedly.';

/* Saves a change to one verse without touching its progress */
async function patch(v, change) {
  v.data = { ...verses.find(x => x.id === v.id)?.data || v.data, ...change };
  verses = verses.map(x => x.id === v.id ? { ...x, data: v.data } : x);
  try { await saveVerse(v.id, v.data); syncSoon(); } catch { toast('That could not be saved.'); }
}

/* Out loud */
const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>';
async function showVoice(game, v, next, current) {
  const d = v.data, opts = () => ({ aloud: true, ref: d.ref, also: v.data.also || [] });
  const line = el('p', 'Listen for the reference', 'state-line'), hint = el('p', '', 'hint center'), badge = box('mic');
  badge.innerHTML = MIC; line.setAttribute('role', 'status'); hint.setAttribute('role', 'status');
  let helped = game.helped === v.id, ear, flash;
  const done = button('Done', 'main', () => { mic(false); line.textContent = 'Checking'; ear?.done(); }), help = button('Give me a hint', '', () => ear?.hint());
  const mic = on => { badge.classList.toggle('on', on); line.textContent = on ? 'Listening. Recite the passage.' : 'One moment'; done.disabled = help.disabled = !on; };
  done.disabled = help.disabled = true;
  show(title(v), box('listening', badge, line, el('p', 'Take your time. Your words stay hidden until you finish.', 'hint center'), hint), box('two', help, done), button('Skip this one', 'link', () => next(null)));
  const failed = e => show(title(v), el('p', trouble(e), 'error'), button('Try again', 'main wide', () => play(game)), button('Type it instead', 'wide', () => { game.kind = 'type'; play(game); }), button('Use note cards instead', 'wide', () => { game.kind = 'cards'; play(game); }));
  if (navigator.onLine === false) return failed({ message: 'network' });
  await voice.say(spoken(d.ref));
  if (!current()) return;
  mic(true);
  ear = voice.listen({
    // The microphone brightens when it hears you, without showing the words
    onWords: () => { if (!current()) return; badge.classList.add('heard'); clearTimeout(flash); flash = setTimeout(() => badge.classList.remove('heard'), 500); },
    finished: t => { const p = place(d.text, t, opts()); return p.at === p.total && p.got >= p.total * .85; },
    onHint: async so => {
      if (!current()) return;
      helped = true; mic(false);
      const p = place(d.text, so, opts()); hint.textContent = p.next ? `Next words: ${p.next}` : 'That’s the whole verse.';
      if (!p.next || mayRead(d)) await voice.say(p.next || 'That is the whole verse.'); if (current()) mic(true);
    }
  });
  let said;
  try { said = await ear.result; } catch (e) { if (current()) failed(e); return; }
  if (said === null || !current()) return;
  if (!said) return show(title(v), el('p', 'I didn’t hear anything.', 'verdict'), button('Try again', 'main wide', () => play(game)), button('Skip this one', 'wide', () => next(null)));

  said = bestGuess(said, ear.guesses, t => check(d.text, t, opts()).mistakes);
  let r, good, touched = false;
  const judge = () => {
    r = check(d.text, said, opts()); good = r.perfect && !helped;
    const heard = r.pieces.filter(p => p.misheard).slice(0, 5).map(p => button(`“${p.misheard.show}” is “${p.misheard.word}”`, '', async () => {
      touched = true; voice.hush(); await patch(v, { also: [...(v.data.also || []), p.misheard].slice(-30) }); if (current()) judge();
    }));
    const fix = el('details'); fix.append(el('summary', 'Did it mishear a word?'), el('p', 'If you said it right, choose it below. Sword will accept it for this verse from now on.', 'hint'), box('row', ...heard));
    const again = button('Try again', '', () => { voice.hush(); game.helped = v.id; play(game); }), on = button('Next', 'main', () => next(good));
    show(...result(v, r, helped), r.perfect ? box('', on) : box('two', again, on), heard.length && fix,
      !good && !helped && button('Count it anyway', 'wide', () => next(true)));
    if (r.perfect) on.classList.add('wide');
  };
  judge();
  $('stage').addEventListener('pointerdown', () => touched = true, { once: true });
  await voice.say(r.perfect ? helped ? 'That’s right, with some help.' : 'Word perfect!' : mayRead(d) ? `Not quite. Here is the verse. ${d.text}` : 'Not quite. Look at the words you missed.');
  if (!current() || touched || !(r.perfect || game.keepGoing)) return;
  await new Promise(go => setTimeout(go, r.perfect ? 1200 : mayRead(d) ? 2500 : 3000 + r.total * 300));   // time to read it yourself
  if (!touched) next(good);
}

/* ---------- Syncing, settings and backup ---------- */
let syncTimer;
const syncSoon = () => { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 800); };
async function syncNow() {
  paint();
  if (!account()) return drawUs();
  try { await cloud.sync(); syncState('Synced.'); if (!$('quiz').open) await refresh(); recheck(); usNow(true); }
  catch (e) { syncState(navigator.onLine === false ? 'You’re offline. Changes are saved here and will sync later.' : `Not synced yet, but everything is saved on this device. (${e.message})`); paint(true); usNow(); }
}
/* Checks looked-up text for changes, as API.Bible requires. Your progress stays the same */
let checking; const checked = new Set();
async function recheck() {
  if (checking) return;
  checking = true; let n = 0;
  const inUse = () => $('quiz').open || $('editor').open;
  try {
    for (const { id, data } of verses.filter(v => wantsCheck(v.data) && !checked.has(v.id))) {
      if (inUse()) break;
      let f;
      try { f = await lookup(data.ref, data.version); } catch (e) { if (e.code !== 'notfound') break; checked.add(id); continue; }
      const now = verses.find(v => v.id === id)?.data;
      if (inUse()) break;
      if (!now?.src || now.ref !== data.ref || now.version !== data.version || now.text !== data.text) continue;
      verses = verses.map(v => v.id === id ? { ...v, data: { ...now, ...f } } : v); await saveVerse(id, { ...now, ...f }); n++;
    }
  } catch {} finally { checking = false; }
  if (n) { await refresh(); syncSoon(); }
}
const syncState = text => document.querySelectorAll('.syncstate').forEach(e => e.textContent = text);
function paint(keepState) {
  const a = account();
  $('signin').hidden = !!a; $('signedin').hidden = !a;
  $('syncinfo').textContent = a ? `Signed in as ${a.email}. Your verses match on every device where you sign in.` : 'Sign in with your Sword email and password. Your verses stay private, apart from what you share in Us.';
  if (!a && !keepState) syncState(verses.length ? 'Saved on this device only. Sign in under Settings to sync.' : '');
}
$('settings').onclick = () => { paint(true); drawReminder(); $('panel').showModal(); };

/* The daily reminder, for this device */
const clock = at => new Date(`2000-01-01T${at}`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
function drawReminder(error = '', note = '') {
  const at = reminder();
  $('remind').checked = !!at; $('remind').disabled = !canRemind; $('remindat').disabled = false;
  if (!$('remindat').value || at) $('remindat').value = at || memory('remindat') || '07:00';
  $('remindtime').hidden = !canRemind; $('remindtest').hidden = !at; $('remindtest').disabled = false;
  $('reminderror').textContent = error; $('reminderror').hidden = !error;
  $('remindinfo').textContent = note || (!canRemind ? 'This browser can’t show reminders. On your phone, open Sword in Chrome.' : at ? `This device will remind you at about ${clock(at)}, on days when verses are ready.` : 'Off on this device. Each phone or computer has its own setting.');
}
async function setReminder(work, note) {
  for (const id of ['remind', 'remindat', 'remindtest']) $(id).disabled = true;
  $('reminderror').hidden = true; $('remindinfo').textContent = 'One moment…';
  try { await work(); drawReminder('', note); } catch (e) { drawReminder(e.message); }
}
$('remind').onchange = () => { const at = $('remindat').value || '07:00', on = $('remind').checked; setReminder(() => on ? remindAt(at) : stopReminding()); };
$('remindat').onchange = () => { const at = $('remindat').value; if (!at) return; memory('remindat', at); if (reminder()) setReminder(() => remindAt(at)); };
$('remindtest').onclick = () => setReminder(testReminder, 'Sent. It should appear within a minute.');

/* Chrome offers this when Sword can be installed */
let installer;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; $('installbox').hidden = false; });
addEventListener('appinstalled', () => $('installbox').hidden = true);
$('install').onclick = async () => { const i = installer; installer = null; $('installbox').hidden = true; await i?.prompt(); };

$('signin').onsubmit = async e => {
  e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; $('signerror').hidden = true;
  try { await cloud.signIn($('email').value.trim(), $('password').value); $('password').value = ''; await refresh(); await syncNow(); toast('Signed in'); }
  catch (err) { $('signerror').textContent = `That didn’t work: ${err.message}`; $('signerror').hidden = false; }
  b.disabled = false;
};
$('signout').onclick = async () => { await stopReminding().catch(() => {}); drawReminder(); await cloud.signOut(); await refresh(); paint(); toast('Signed out. Your verses come back when you sign in.'); };
$('syncnow').onclick = async () => { await syncNow(); toast(document.querySelector('.syncstate').textContent); };
choices($('theme'), [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']], ['light', 'dark'].find(t => t === memory('theme')) || 'system', t => { memory('theme', t); setTheme(t); });
choices($('defversion'), versionOptions, favorite(), v => { memory('version', v); manyVersion.set(v); if (!$('add-ref').value && !$('add-text').value) blankAdd(); });
$('going').checked = memory('going') === 'yes'; $('going').onchange = () => memory('going', $('going').checked ? 'yes' : 'no');
$('export').onclick = () => {
  const a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'sword', verses: verses.map(v => v.data), playlists: lists.map(ownList).map(l => ({ name: l.name, verses: l.verses.map(v => [v.data.ref, v.data.version]) })) }, null, 2)], { type: 'application/json' }));
  a.download = `sword-backup-${new Date().toLocaleDateString('en-CA')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  try {
    const data = JSON.parse(await $('file').files[0].text()); if (data.app !== 'sword') throw 0;
    let n = 0;
    for (const d of data.verses) if (d.ref && d.text && !twin(d)) {
      const num = k => Number(d[k]) || 0;
      await saveVerse(crypto.randomUUID(), { ref: String(d.ref), version: String(d.version || ''), text: String(d.text), note: String(d.note || ''), also: Array.isArray(d.also) ? d.also.slice(-30).map(a => ({ want: String(a?.want), heard: String(a?.heard), show: String(a?.show), word: String(a?.word) })) : [], ...(d.src && { src: { at: Number(d.src.at) || 0, fums: Array.isArray(d.src.fums) ? d.src.fums.map(String).slice(0, 5) : [] } }), ...(d.themes && { themes: { add: Array.isArray(d.themes.add) ? [...new Set(d.themes.add.filter(t => typeof t === 'string').map(t => themeName(t)).filter(Boolean))] : [], drop: THEMES.filter(t => d.themes.drop?.includes?.(t)) } }), created: num('created') || Date.now(), ...(d.wait === undefined ? { box: num('box') } : { wait: num('wait'), wins: num('wins'), winDay: String(d.winDay || ''), mem: d.mem === true, days: Array.isArray(d.days) ? d.days.map(String).slice(-10) : [] }), due: num('due'), seen: num('seen'), right: num('right') }); n++;
    }
    await refresh();
    let m = 0;   // playlists you don't have yet
    for (const l of Array.isArray(data.playlists) ? data.playlists : []) {
      const name = tidy(String(l?.name || '')); if (!name || !Array.isArray(l.verses) || lists.some(x => x.data.name.toLowerCase() === name.toLowerCase())) continue;
      await saveList(crypto.randomUUID(), { name, verses: l.verses.map(r => verses.find(v => v.data.ref === r?.[0] && v.data.version === r?.[1])?.id).filter(Boolean) }); m++;
    }
    await refresh(); syncSoon(); toast(`${plural(n, 'verse')}${m ? ` and ${plural(m, 'playlist')}` : ''} added`);
  } catch { toast('That file isn’t a Sword backup.'); }
  $('file').value = '';
};
addEventListener('online', syncSoon);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (!$('quiz').open) draw(); syncSoon(); } });
navigator.serviceWorker?.register('sw.js').catch(() => {});
navigator.storage?.persist?.();
refresh().then(syncNow).then(() => keepReminding().catch(() => {})).catch(() => $('status').textContent = 'Your verses could not be opened. Close the app and open it again.');
