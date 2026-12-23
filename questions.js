// Squire's quick questions: what comes next, where a verse is found, and which verse fits a theme.
// They come from your own verses, and the answers are checked here, not by an AI.
import { check, saysRef } from './match.js';
import { BOOKS, spoken, firstLetters } from './words.js';
import { mayRead } from './lookup.js';
import { THEMES, allThemes, themesOf } from './themes.js';

const split = text => text.trim().split(/\s+/);
const bare = s => s.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, '');
const trim = s => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
export const shuffle = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const andList = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;
// Do these words point to only one place in your verses? Otherwise the question would have two right answers
const once = (words, v, all) => all.every(o => { const n = ` ${bare(o.data.text)} `.split(` ${bare(words)} `).length - 1; return o.data.ref === v.data.ref ? n < 2 : !n; });

/* Each question has: line (what Squire says), title and show (what's on screen), hints, and the verse with its answer marked */
function whatNext(v, all) {
  const w = split(v.data.text);
  for (const at of shuffle([...Array(Math.max(0, w.length - 7)).keys()])) {
    const show = trim(w.slice(at, at + 4).join(' ')), want = w.slice(at + 4, at + 9).join(' ');
    if (!once(show, v, all)) continue;
    const first = trim(want.split(' ')[0]), read = mayRead(v.data);
    return { kind: 'next', id: v.id, refs: [v.data.ref], show, want, rest: w.slice(at + 4).join(' '), title: 'What comes after this?', line: read ? `What comes after “${show}”?` : 'What comes after the words on your screen?',
      hints: [{ say: read ? `The first word is “${first}”.` : 'The first word is on your screen.', show: `First word: ${first}` }, { say: 'Here are the first letters.', show: firstLetters(want) }],
      parts: [w.slice(0, at + 4).join(' '), want, w.slice(at + 9).join(' ')], answer: 'It’s on your screen now.' };
  }
}
function whereFound(v, all) {
  const w = split(v.data.text), size = Math.min(7, w.length), book = v.data.ref.replace(/ \d+(:.*)?$/, '');
  if (!BOOKS.includes(book)) return;
  for (const at of shuffle([...Array(w.length - size + 1).keys()])) {
    const show = trim(w.slice(at, at + size).join(' '));
    if (!once(show, v, all)) continue;
    return { kind: 'where', id: v.id, refs: [v.data.ref], show, title: 'Where is this found?', line: mayRead(v.data) ? `Where is “${show}” found?` : 'Where are the words on your screen found?',
      hints: [`It’s in the ${BOOKS.indexOf(book) < 39 ? 'Old' : 'New'} Testament.`, `It’s in ${spoken(book + ' 1').replace(/, chapter 1$/, '')}.`].map(say => ({ say, show: say })),
      parts: [w.slice(0, at).join(' '), w.slice(at, at + size).join(' '), w.slice(at + size).join(' ')], answer: `It’s ${v.data.ref}.` };
  }
}
function whichTheme(theme, all) {
  const fits = shuffle(all.filter(v => themesOf(v.data).includes(theme)));
  if (!fits.length || fits.length === all.length) return;
  const refs = [...new Set(fits.map(v => v.data.ref))], book = refs[0].replace(/ \d+(:.*)?$/, ''), name = THEMES.includes(theme) ? theme.toLowerCase() : theme, hint = `One is in ${spoken(book + ' 1').replace(/, chapter 1$/, '')}.`;
  return { kind: 'theme', id: fits[0].id, theme, fits: fits.map(v => ({ ref: v.data.ref, text: v.data.text })), refs, title: `Which of your verses fits the theme “${name}”?`, line: `Which of your verses fits the theme “${name}”?`,
    hints: [{ say: hint, show: hint }], answer: refs.length === 1 ? `It’s ${refs[0]}.` : `${andList(refs.slice(0, 2))} ${refs.length === 2 ? 'both fit' : 'are two of them'}.` };
}

// Up to n questions of different kinds, each about a different verse. from: the verses to ask about
export function makeQuiz(all, n, from = all) {
  const seen = from.filter(v => v.data.seen), pool = shuffle(seen.length >= 3 ? seen : from), ids = new Set(pool.map(v => v.id));   // verses you've started learning come first
  const themes = shuffle(allThemes(all)), kinds = shuffle(['next', 'where', 'theme']), out = [];
  const make = kind => {
    if (kind === 'theme') { while (themes.length) { const q = whichTheme(themes.pop(), all); if (q && ids.has(q.id)) return q; } return; }
    for (const v of pool) { const q = (kind === 'next' ? whatNext : whereFound)(v, all); if (q) { pool.splice(pool.indexOf(v), 1); return q; } }
  };
  for (let i = 0, misses = 0; out.length < n && misses < 3; i++) { const q = make(kinds[i % 3]); if (q) { out.push(q); misses = 0; } else misses++; }
  return out;
}

// Checks an answer: { ok, near }. near: the right book, but not the right place in it
const says = (want, heard, options) => { const r = check(want, heard, options); return r.total > 0 && r.right === r.total; };   // words before or after the answer are fine
export function judge(q, heard, also = []) {
  if (!heard) return { ok: false };
  if (q.kind === 'next') return { ok: says(q.want, heard, { aloud: true, also }) };
  const places = q.refs.map(ref => saysRef(heard, ref));
  return { ok: places.some(p => p.all) || q.kind === 'theme' && q.fits.some(f => says(split(f.text).slice(0, 5).join(' '), heard, { aloud: true })), near: places.some(p => p.book) };
}
