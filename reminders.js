// Turns the daily reminder on or off for this device. Supabase keeps the time and sends it.
import { asMe, json } from './sync.js';

export const canRemind = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const KEY = 'sword-reminder';   // { at: "07:00", mark } when it's on
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const write = v => { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch {} };
export const reminder = () => canRemind && Notification.permission === 'granted' ? read()?.at || '' : '';

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const minutes = at => { const [h, m] = at.split(':'); return h * 60 + +m; };
const today = () => new Date().toLocaleDateString('en-CA');
const passed = at => { const n = new Date(); return minutes(at) <= n.getHours() * 60 + n.getMinutes(); };
const problem = (code, text) => Object.assign(new Error(text), { code });
const worker = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(problem('worker', 'This browser couldn’t start notifications. Close Sword, open it again, and retry.')), 8000))]);
const call = async what => (await asMe('/functions/v1/remind', json(what))).json();
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function subscribe() {
  const push = (await worker()).pushManager, { key } = await call({ what: 'key' });
  const old = await push.getSubscription(), has = old?.options?.applicationServerKey;
  if (old && has && String(new Uint8Array(has)) === String(bytes(key))) return old;
  await old?.unsubscribe();
  return push.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
}
const mark = (sub, at) => [sub.endpoint, zone(), at].join('|');
async function save(sub, at, chosen) {
  // If today's time has already gone by, the first reminder comes tomorrow
  const row = { endpoint: sub.endpoint, at: minutes(at), zone: zone(), ...(chosen && { sent: passed(at) ? today() : '' }) }, send = json(row);
  await asMe('/rest/v1/reminders?on_conflict=user_id,endpoint', { ...send, headers: { ...send.headers, Prefer: 'resolution=merge-duplicates,return=minimal' } });
  write({ at, mark: mark(sub, at) });
}
const explain = e => {
  if (e.code === 'blocked' || e.code === 'worker') return e;
  if (navigator.onLine === false) return problem('offline', 'You’re offline. Try again when you have internet.');
  if (e.status === 401) return problem('signin', 'Sign in below first, so your reminder knows which verses are yours.');
  if (e.status === 404 || e instanceof TypeError) return problem('setup', 'Sword couldn’t reach the reminder service. If it isn’t set up in Supabase yet, the README has the steps.');
  if (e.name === 'NotAllowedError' || e.name === 'AbortError') return problem('push', 'This browser didn’t allow reminders.');
  return problem('busy', 'The reminder couldn’t be saved. Try again in a moment.');
};
export async function remindAt(at) {
  try {
    if (await Notification.requestPermission() !== 'granted') throw problem('blocked', 'Notifications are turned off for Sword. Turn them on in your phone’s settings for this app, then try again.');
    await save(await subscribe(), at, true);
  } catch (e) { throw explain(e); }
}
export async function stopReminding() {
  write(null);
  if (!canRemind) return;
  const reg = await navigator.serviceWorker.getRegistration(), sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  const { endpoint } = sub;
  await sub.unsubscribe();   // stops them even if Supabase can't be reached
  await asMe(`/rest/v1/reminders?endpoint=eq.${encodeURIComponent(endpoint)}`, { method: 'DELETE' }).catch(() => {});
}
export async function testReminder() {
  let r;
  try { r = await call({ what: 'test', endpoint: (await (await worker()).pushManager.getSubscription())?.endpoint }); } catch (e) { throw explain(e); }
  if (r.result !== 'sent') throw problem('push', 'The test couldn’t be delivered. Turn the reminder off and on, then try again.');
}
// When Sword opens, this keeps the reminder right if you traveled or the browser changed the device's address
export async function keepReminding() {
  const at = reminder(); if (!at) return;
  const now = await (await worker()).pushManager.getSubscription();
  if (now && read().mark === mark(now, at)) return;
  await save(now || await subscribe(), at, false);
}
// What the notification will say. The offline helper (sw.js) reads this, since it can't open your verses itself
export async function noteForReminder(list) {
  try { await (await caches.open('sword-reminder')).put('./reminder-info', new Response(JSON.stringify(list))); } catch {}
}
