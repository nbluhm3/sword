// The shared area behind the Us tab: playlists you both use, each person's progress, and cheers.
// Looking works offline from the last saved copy. Changing something shared needs internet.
import { asMe, json } from './sync.js';
import { account } from './store.js';
import { dayName } from './progress.js';

export const keyOf = d => `${d.ref}|${d.version}`;
export const blank = me => ({ me, status: me ? 'loading' : 'out', people: [], lists: [], progress: [], cheers: [] });
export let us = blank();   // status: out, loading, ok, offline, setup, member or error

const KEY = 'sword-us-';
const cached = me => { try { return JSON.parse(localStorage.getItem(KEY + me)); } catch { return null; } };
const remember = () => { try { const { people, lists, progress, cheers } = us; localStorage.setItem(KEY + us.me, JSON.stringify({ people, lists, progress, cheers })); } catch {} };

/* Only what the app expects, whatever is stored */
function tidyList({ id, data: d, updated }) {
  const seen = new Set(), text = v => typeof v === 'string' ? v : '';
  const verses = (Array.isArray(d?.verses) ? d.verses : []).filter(v => text(v?.ref) && text(v?.version) && !seen.has(keyOf(v)) && seen.add(keyOf(v))).map(v => ({ ref: v.ref, version: v.version, ...(text(v.text) && { text: v.text }) }));
  const day = v => /^\d{4}-\d\d-\d\d$/.test(v) ? v : '';
  return { id, updated, name: text(d?.name) || 'Shared playlist', verses, ends: day(d?.ends), week: text(d?.week?.key) && day(d.week.start) ? { key: d.week.key, start: d.week.start } : null };
}

const read = async path => (await asMe('/rest/v1/' + path)).json();
const write = (path, method, body, prefer = 'return=minimal') => { const o = json(body); return asMe('/rest/v1/' + path, { ...o, method, headers: { ...o.headers, Prefer: prefer } }); };

let latest = 0;   // an answer that was overtaken by a change is ignored
export async function load() {
  const me = account()?.user, turn = ++latest;
  if (us.me !== me) us = { ...blank(me), ...(me && cached(me)) };
  if (!me) return;
  try {
    const [people, lists, progress, cheers] = await Promise.all([read('people?select=user_id,name'), read('shared?select=id,data,updated&deleted=is.false&order=id'), read('shared_progress?select=list_id,user_id,steps'), read('cheers?select=id,from_id,to_id,message,at,seen&order=at.desc&limit=30')]);
    if (turn !== latest || account()?.user !== me) return;
    if (!people.some(p => p.user_id === me)) { us = { ...blank(me), status: 'member' }; return; }
    us = { me, status: 'ok', people, lists: lists.map(tidyList).sort((a, b) => a.name.localeCompare(b.name)), progress, cheers };
    remember();
  } catch (e) {
    if (turn !== latest || account()?.user !== me) return;
    us = { ...us, status: missing(e) ? 'setup' : navigator.onLine === false || e instanceof TypeError ? 'offline' : 'error' };
  }
}
const missing = e => e.status === 404 || e.code === 'PGRST205' || e.code === '42P01';
/* Makes a change, then gets the newest of everything */
async function change(work) {
  if (navigator.onLine === false) throw new Error('You’re offline. Changing something you share needs internet.');
  try { const r = await work(); latest++; await load(); return r; }
  catch (e) {
    if (e.mine) { await load(); throw e; }
    throw new Error(e instanceof TypeError ? 'Sword couldn’t connect. Check your internet and try again.' : missing(e) ? 'The shared area isn’t set up in Supabase yet.' : 'That didn’t go through. Try again in a moment.');
  }
}
const pack = l => ({ name: l.name, verses: l.verses, ...(l.ends && { ends: l.ends }), ...(l.week && { week: l.week }) });
export const saveShared = (l, deleted = false) => change(async () => {
  const updated = Math.max(Date.now(), (l.updated || 0) + 1);
  if (!l.updated) await write('shared', 'POST', { id: l.id, data: pack(l), updated });
  else {
    // Only goes through if nobody changed it since you opened it
    const done = await (await write(`shared?id=eq.${l.id}&updated=eq.${l.updated}`, 'PATCH', { data: pack(l), updated, deleted }, 'return=representation')).json();
    if (!done.length) throw Object.assign(new Error('This playlist was just changed on another device. Close this and open it again to see the newest version.'), { mine: true });
  }
  return { ...l, updated };
});
export const saveName = name => change(() => write(`people?user_id=eq.${us.me}`, 'PATCH', { name }));
export const cheer = (to_id, message) => change(() => write('cheers', 'POST', { to_id, message }));
export function sawCheer(c) {
  us = { ...us, cheers: us.cheers.map(x => x.id === c.id ? { ...x, seen: true } : x) }; latest++; remember();
  return write(`cheers?id=eq.${c.id}`, 'PATCH', { seen: true }).catch(() => {});   // if this fails, it simply shows again later
}
/* Tells the other person how far you are. mine(verse) gives 0 to 3 */
export async function publish(mine) {
  const { me } = us, rows = [];
  for (const l of us.lists) {
    const steps = Object.fromEntries(l.verses.map(v => [keyOf(v), mine(v)]).filter(([, n]) => n)), old = us.progress.find(p => p.list_id === l.id && p.user_id === me)?.steps || {}, keys = Object.keys(steps);
    if (keys.length !== Object.keys(old).length || keys.some(k => old[k] !== steps[k])) rows.push({ list_id: l.id, user_id: me, steps });
  }
  if (!rows.length || account()?.user !== me) return;
  await write('shared_progress?on_conflict=list_id,user_id', 'POST', rows, 'resolution=merge-duplicates,return=minimal');
  us = { ...us, progress: [...us.progress.filter(p => !rows.some(r => r.list_id === p.list_id && r.user_id === p.user_id)), ...rows] }; remember();
}

/* The verse of the week moves on by itself every Sunday, in the playlist's order */
export const sunday = (t = Date.now()) => { const d = new Date(t); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); return dayName(d.getTime()); };
export const ended = (l, now = Date.now()) => !!l.ends && dayName(now) > l.ends;
export function weekVerse(l, now = Date.now()) {
  if (!l.week || !l.verses.length || ended(l, now)) return null;
  const from = Math.max(0, l.verses.findIndex(v => keyOf(v) === l.week.key)), weeks = Math.max(0, Math.round((Date.parse(sunday(now)) - Date.parse(l.week.start)) / 6048e5));
  return l.verses[(from + weeks) % l.verses.length];
}
