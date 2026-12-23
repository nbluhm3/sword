// Saves everything on this device, in the browser's built-in database (IndexedDB).
// Each person who signs in gets a separate database, so two people can share a device.
const KEY = 'sword-session';
export const account = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export const setAccount = s => s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY);
const who = () => account()?.user || 'guest';

const opened = {};
const open = name => opened[name] ||= new Promise((done, fail) => {
  const r = indexedDB.open('sword-' + name, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('verses', { keyPath: 'id' });
  r.onsuccess = () => done(r.result);
  r.onerror = () => { delete opened[name]; fail(r.error); };
});
async function run(mode, work, name = who()) {
  const db = await open(name);
  return new Promise((done, fail) => {
    const t = db.transaction('verses', mode), r = work(t.objectStore('verses'));
    t.oncomplete = () => done(r.result);
    t.onerror = t.onabort = () => fail(t.error || r.error);
  });
}
export const get = (id, name) => run('readonly', s => s.get(id), name);
export const all = name => run('readonly', s => s.getAll(), name);
export const put = (v, name) => run('readwrite', s => s.put(v), name);
// Saves only if the verse hasn't changed since it was read. Says whether it saved.
export async function putIf(v, was, name) {
  let ok = false;
  await run('readwrite', s => { const r = s.get(v.id); r.onsuccess = () => { if (r.result?.updated === was) { ok = true; s.put(v); } }; return r; }, name);
  return ok;
}

// One saved verse: { id, data, updated, base, dirty, deleted }
// "dirty" means it has changes that are not synced yet. "base" is the version last seen on the server.
// data: { ref, version, text, note (no longer shown), created, due, seen, right, and its progress (see progress.js) }
//   src: only for text from API.Bible. themes: only the ones you changed. also: words accepted out loud
export async function saveVerse(id, data, deleted = false) {
  const old = await get(id);
  const rec = { id, data, deleted, dirty: true, base: old?.base, updated: Math.max(Date.now(), (old?.updated || 0) + 1) };
  await put(rec);
  return rec;
}
// Verses added before signing in move to the person who signs in
export async function adoptGuest() {
  if (who() === 'guest') return;
  for (const v of await all('guest')) await put({ ...v, dirty: true, base: undefined });
  await run('readwrite', s => s.clear(), 'guest');
}
