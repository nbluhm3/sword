// Keeps your devices matching, through your own Supabase project.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { get, all, put, account, setAccount, adoptGuest } from './store.js';

const base = SUPABASE_URL.trim().replace(/\/(rest\/v1\/?)?$/, ''), key = SUPABASE_KEY.trim();
async function call(path, { token, headers, ...options } = {}) {
  if (!base || !key) throw new Error('Sword isn’t connected to Supabase yet. Fill in config.js.');
  const r = await fetch(base + path, { ...options, headers: { apikey: key, ...(token && { Authorization: 'Bearer ' + token }), ...headers } });
  if (r.ok) return r;
  const body = await r.json().catch(() => ({}));
  throw Object.assign(new Error(body.msg || body.message || body.error_description || 'Error ' + r.status), { status: r.status });
}
const json = body => ({ method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
async function keep(r) {
  const s = await r.json();
  const session = { token: s.access_token, refresh: s.refresh_token, until: Date.now() + s.expires_in * 1000, user: s.user.id, email: s.user.email };
  setAccount(session);
  return session;
}
export async function signIn(email, password) { await running?.catch(() => {}); await keep(await call('/auth/v1/token?grant_type=password', json({ email, password }))); await adoptGuest(); }
export async function signOut() { await running?.catch(() => {}); setAccount(null); }

let renewing;
async function session() {
  const s = account();
  if (!s) throw Object.assign(new Error('Not signed in'), { status: 401 });
  if (s.until - Date.now() > 60000) return s;
  return renewing ||= call('/auth/v1/token?grant_type=refresh_token', json({ refresh_token: s.refresh })).then(keep)
    .catch(e => { if (e.status === 400 || e.status === 401) setAccount(null); throw e; })
    .finally(() => renewing = null);
}

let running, again;
export function sync() {
  if (running) { again = true; return running; }
  return running = (async () => { do { again = false; await once(); } while (again); })().finally(() => running = null);
}
async function once() {
  const { token, user } = await session();
  const remote = [];
  for (let from = 0; ; from += 1000) {
    const page = await (await call(`/rest/v1/verses?select=id,updated&order=id&limit=1000&offset=${from}`, { token })).json();
    remote.push(...page);
    if (page.length < 1000) break;
  }
  const mine = new Map((await all(user)).map(v => [v.id, v]));
  const wanted = remote.filter(r => mine.get(r.id)?.base !== r.updated).map(r => r.id);
  for (let i = 0; i < wanted.length; i += 50)
    for (const row of await (await call(`/rest/v1/verses?select=id,data,updated,deleted&id=in.(${wanted.slice(i, i + 50)})`, { token })).json()) await receive(row, user);
  const dirty = (await all(user)).filter(v => v.dirty);
  for (let i = 0; i < dirty.length; i += 100) {
    const part = dirty.slice(i, i + 100);
    const send = json(part.map(v => ({ id: v.id, data: v.deleted ? {} : v.data, updated: v.updated, deleted: v.deleted })));
    await call('/rest/v1/verses?on_conflict=id', { ...send, token, headers: { ...send.headers, Prefer: 'resolution=merge-duplicates,return=minimal' } });
    for (const v of part) { const now = await get(v.id, user); await put({ ...now, base: v.updated, dirty: now.updated !== v.updated }, user); }
  }
}
const card = d => [d.ref, d.version, d.text].join('\n');
async function receive(row, user) {
  const here = await get(row.id, user), theirs = { ...row, base: row.updated, dirty: false };
  if (!here || !here.dirty) return put(theirs, user);
  // Changed on both devices. An edit beats a delete, and the newest quiz progress wins.
  if (row.deleted) return put({ ...here, base: row.updated }, user);
  if (here.deleted) return put(theirs, user);
  const newer = here.updated > row.updated;
  // If the words themselves differ, keep both so nothing is lost
  if (card(here.data) !== card(row.data)) await put({ id: crypto.randomUUID(), data: { ...(newer ? row.data : here.data) }, updated: Date.now(), dirty: true, deleted: false }, user);
  const keep = newer ? { ...here, base: row.updated } : theirs, note = (newer ? row : here).data.note;
  if (note && !keep.data.note) Object.assign(keep, { data: { ...keep.data, note }, dirty: true, updated: Math.max(Date.now(), keep.updated + 1) });
  return put(keep, user);
}
