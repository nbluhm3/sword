// Runs inside Supabase, not in the app. It looks up verses at API.Bible, so your API.Bible key never leaves Supabase.
// To install it, follow "Set up verse lookup" in the README. Don't type the key into this file.
const API = 'https://rest.api.bible/v1';
const NAMES = { NKJV: /new king james version/i, NLT: /new living translation/i, NIV: /new international version/i };
const OTHER = /catholic|anglici[sz]ed|\buk\b|reader|audio/i;   // other editions of the same translations
const VERSE = /^[1-3A-Z]{3}\.\d{1,3}\.\d{1,3}(-[1-3A-Z]{3}\.\d{1,3}\.\d{1,3})?$/, CHAPTER = /^[1-3A-Z]{3}\.\d{1,3}$/;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const no = (code, status = 422) => reply({ code, message: 'Lookup failed: ' + code }, status);
const editions = new Map();   // remembered while this stays running, to save lookups

async function ask(path, key) {
  const r = await fetch(API + path, { headers: { 'api-key': key } });
  if (r.ok) return r.json();
  throw { code: { 400: 'notfound', 404: 'notfound', 401: 'badkey', 403: 'missing', 429: 'limit' }[r.status] || 'busy' };
}
async function edition(version, key) {
  if (editions.has(version)) return editions.get(version);
  const list = (await ask('/bibles?language=eng', key)).data.filter(b => !OTHER.test(`${b.name} ${b.nameLocal} ${b.abbreviation}`));
  const found = list.find(b => [b.abbreviation, b.abbreviationLocal].some(a => a?.toUpperCase() === version)) || list.find(b => NAMES[version].test(`${b.name} ${b.nameLocal}`));
  if (!found) throw { code: 'missing' };
  editions.set(version, found.id);
  return found.id;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return no('request', 405);
  try {
    // Only people with a Sword sign-in may use it
    const who = await fetch(Deno.env.get('SUPABASE_URL') + '/auth/v1/user', { headers: { Authorization: req.headers.get('Authorization') || '', apikey: req.headers.get('apikey') || '' } });
    if (!who.ok) return no('signin', 401);
    const key = Deno.env.get('API_BIBLE_KEY')?.trim();
    if (!key) return no('nokey');
    const { version, ids } = await req.json();
    if (!Object.hasOwn(NAMES, version) || !Array.isArray(ids) || !ids.length || ids.length > 5 || !ids.every(i => VERSE.test(i) || CHAPTER.test(i))) return no('notfound');
    const bible = await edition(version, key), parts = [];
    for (const id of ids) {
      const got = await ask(`/bibles/${bible}/${CHAPTER.test(id) ? 'chapters' : 'passages'}/${id}?content-type=text&include-notes=false&include-titles=false&include-chapter-numbers=false&include-verse-numbers=false`, key);
      parts.push({ text: got.data.content, fums: got.meta?.fumsToken || '' });
    }
    return reply({ parts });
  } catch (e) { return no(e?.code || 'busy'); }
});
