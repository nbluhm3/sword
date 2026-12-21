// Runs inside Supabase, not in the app. It sends the daily reminders.
// To install it, follow "Set up daily reminders" in the README. There are no keys to add.
const URL_BASE = Deno.env.get('SUPABASE_URL');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const no = (code, status = 422) => reply({ code, message: 'Reminders: ' + code }, status);
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const EC = { name: 'ECDSA', namedCurve: 'P-256' };

/* The database, with the project's own key. Supabase supplies it, and it never leaves here */
function adminKey() {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')); if (k.default) return k.default; } catch {}
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}
async function db(path, method = 'GET', body) {
  const key = adminKey(), headers = { apikey: key, 'Content-Type': 'application/json', Prefer: 'return=representation' };
  if (!key.startsWith('sb_')) headers.Authorization = 'Bearer ' + key;
  const r = await fetch(`${URL_BASE}/rest/v1/${path}`, { method, headers, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`database ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

/* The keys that prove a notification came from Sword. They are made the first time and kept in the database */
async function setup() {
  let [row] = await db('reminder_setup?select=token,keys');
  if (!row) throw new Error('reminders.sql has not been run');
  if (!row.keys) {
    const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
    await db('reminder_setup?keys=is.null', 'PATCH', { keys: await crypto.subtle.exportKey('jwk', pair.privateKey) });
    [row] = await db('reminder_setup?select=token,keys');
  }
  return { token: row.token, jwk: row.keys, open: b64(new Uint8Array([4, ...unb64(row.keys.x), ...unb64(row.keys.y)])) };
}

/* Only the browsers' own notification services */
const allowed = endpoint => { try { const u = new URL(endpoint); return u.protocol === 'https:' && !u.port && /(^|\.)(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/.test(u.hostname); } catch { return false; } };
// The notification is sent empty. The device fills in the number of verses, so nothing about you passes through
async function push(endpoint, keys) {
  const text = o => b64(new TextEncoder().encode(JSON.stringify(o)));
  const claim = `${text({ typ: 'JWT', alg: 'ES256' })}.${text({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: URL_BASE })}`;
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: keys.jwk.x, y: keys.jwk.y, d: keys.jwk.d }, EC, false, ['sign']);
  const signed = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(claim)));
  const r = await fetch(endpoint, { method: 'POST', headers: { Authorization: `vapid t=${claim}.${signed}, k=${keys.open}`, TTL: '14400', Urgency: 'high', Topic: 'sword-daily' } });
  await r.body?.cancel();
  return r.status;
}
const which = r => `reminders?user_id=eq.${r.user_id}&endpoint=eq.${encodeURIComponent(r.endpoint)}`;
async function deliver(r, keys) {
  if (!allowed(r.endpoint)) { await db(which(r), 'DELETE'); return 'gone'; }
  let status; try { status = await push(r.endpoint, keys); } catch { status = 0; }
  if (status === 404 || status === 410) { await db(which(r), 'DELETE'); return 'gone'; }   // the app was removed, or notifications turned off
  return status >= 200 && status < 300 ? 'sent' : 'failed';
}

/* If a reminder's time came within the last hour, returns the day it belongs to */
function dayFor(r, now) {
  const at = t => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: r.zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(t).map(p => [p.type, p.value]));
  const n = at(now), late = (+n.hour * 60 + +n.minute - r.at + 1440) % 1440;
  if (late >= 60) return null;
  const d = at(now - late * 60000);
  return `${d.year}-${d.month}-${d.day}`;
}
async function sendDue(keys) {
  const now = Date.now(), ready = new Map(), done = { sent: 0, gone: 0, failed: 0, nothing: 0 };
  for (const r of await db('reminders?select=user_id,endpoint,at,zone,sent')) {
    try {
      const day = dayFor(r, now);
      if (!day || r.sent === day) continue;
      if (!ready.has(r.user_id)) {
        const rows = await db(`verses?select=due:data->due,kind:data->kind&user_id=eq.${r.user_id}&deleted=is.false`);
        ready.set(r.user_id, rows.filter(v => v.kind !== 'list' && (!v.due || v.due <= now)).length);
      }
      // Marked first, so two checks at once can't both send it
      if (!(await db(`${which(r)}&sent=neq.${day}`, 'PATCH', { sent: day })).length) continue;
      if (!ready.get(r.user_id)) { done.nothing++; continue; }
      const how = await deliver(r, keys); done[how]++;
      if (how === 'failed') await db(which(r), 'PATCH', { sent: '' });   // try again in five minutes
    } catch (e) { console.error(e); done.failed++; }
  }
  return done;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return no('request', 405);
  try {
    const token = req.headers.get('x-sword-token');
    if (token !== null) {   // the five-minute clock
      const keys = await setup();
      return token && token === keys.token ? reply(await sendDue(keys)) : no('token', 403);
    }
    const who = await fetch(URL_BASE + '/auth/v1/user', { headers: { Authorization: req.headers.get('Authorization') || '', apikey: req.headers.get('apikey') || '' } });
    if (!who.ok) return no('signin', 401);
    const { id } = await who.json(), { what, endpoint } = await req.json(), keys = await setup();
    if (what === 'key') return reply({ key: keys.open });
    if (what === 'test') {
      const [mine] = await db(`reminders?select=user_id,endpoint&user_id=eq.${id}&endpoint=eq.${encodeURIComponent(String(endpoint))}`);
      return mine ? reply({ result: await deliver(mine, keys) }) : no('off');
    }
    return no('request');
  } catch (e) { console.error(e); return no('busy', 500); }
});
