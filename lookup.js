// Looks up a verse's text through your Supabase project, which asks API.Bible.
import { bible } from './sync.js';
import { BOOKS } from './words.js';

const CODES = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ');
const ONE_CHAPTER = ['OBA', 'PHM', '2JN', '3JN', 'JUD'];

// "John 3:16–18, 20" becomes ["JHN.3.16-JHN.3.18", "JHN.3.20"]
export function passageIds(ref) {
  const m = ref.match(/^((?:[1-3] )?[A-Za-z ]+?) (\d+)(?::(.+))?$/), code = m && CODES[BOOKS.indexOf(m[1])];
  if (!code) return null;
  if (!m[3]) return [ONE_CHAPTER.includes(code) && m[2] !== '1' ? `${code}.1.${m[2]}` : `${code}.${m[2]}`];   // "Jude 24" means verse 24
  let chapter = m[2];
  const at = s => { const [a, b] = s.split(':'); if (b) chapter = a; return `${code}.${chapter}.${b || a}`; };
  return m[3].split(', ').map(part => part.split('–').map(at).join('-'));
}
export const clean = s => s.replace(/¶|\[\d+\]/g, ' ').replace(/\s+/g, ' ').trim();

const WHY = {
  signin: 'Sign in under Settings to look up verses.', offline: 'You’re offline, so Sword can’t look it up right now.', setup: 'Verse lookup isn’t set up in Supabase yet. The README has the steps.',
  nokey: 'Supabase doesn’t have your API.Bible key yet. The README has the steps.', badkey: 'API.Bible didn’t accept the key saved in Supabase.', limit: 'This month’s free lookups are used up.',
  reach: 'Sword couldn’t reach verse lookup. If it isn’t set up in Supabase yet, the README has the steps.',
  notfound: 'That passage wasn’t found. Check the reference.', busy: 'API.Bible didn’t answer. Try again in a moment.'
};
// Returns { text, src }. src remembers that the text came from API.Bible, and when
export async function lookup(ref, version) {
  const fail = code => { throw Object.assign(new Error(code === 'missing' ? `The ${version} isn’t on your API.Bible plan yet.` : WHY[code] || WHY.busy), { code }); };
  const ids = passageIds(ref);
  if (!ids || ids.length > 5) fail('notfound');
  if (navigator.onLine === false) fail('offline');
  let got;
  try { got = await bible({ version, ids }); }
  catch (e) { fail(e.status === 401 ? 'signin' : e.status === 404 ? 'setup' : e.status ? e.code : 'reach'); }
  const text = got.parts.map(p => clean(p.text)).join(' ').trim();
  if (!text) fail('notfound');
  return { text, src: { at: Date.now(), fums: got.parts.map(p => p.fums).filter(Boolean) } };
}

/* API.Bible asks web apps to report when its text is shown. It gets random codes, never your name or email */
const visit = crypto.randomUUID(), told = new Set();
let device;
export function viewed(src) {
  const fresh = (src?.fums || []).filter(t => !told.has(t));
  if (!fresh.length || navigator.onLine === false) return;
  try { device ||= localStorage.getItem('sword-device') || crypto.randomUUID(); localStorage.setItem('sword-device', device); } catch { device ||= crypto.randomUUID(); }
  fresh.forEach(t => told.add(t));
  fetch(`https://fums.api.bible/f3?${fresh.map(t => 't=' + encodeURIComponent(t)).join('&')}&dId=${device}&sId=${visit}`, { mode: 'no-cors', referrerPolicy: 'no-referrer' }).catch(() => fresh.forEach(t => told.delete(t)));
}

/* API.Bible's text has to be checked for changes at least every 30 days. Sword does it after 20, to leave some room */
const age = d => d.src ? (Date.now() - d.src.at) / 864e5 : 0;
export const wantsCheck = d => age(d) > 20;
export const overdue = d => age(d) > 30;
// API.Bible lets apps read the NLT out loud, but not the NKJV or NIV. Verses you typed yourself aren't affected
export const mayRead = d => !d.src || d.version === 'NLT';
