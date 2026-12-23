// Understands Bible references, reads pasted cards, and splits verses up for practice.
export const VERSIONS = ['NKJV', 'NLT', 'NIV'];
export const BOOKS = 'Genesis,Exodus,Leviticus,Numbers,Deuteronomy,Joshua,Judges,Ruth,1 Samuel,2 Samuel,1 Kings,2 Kings,1 Chronicles,2 Chronicles,Ezra,Nehemiah,Esther,Job,Psalm,Proverbs,Ecclesiastes,Song of Solomon,Isaiah,Jeremiah,Lamentations,Ezekiel,Daniel,Hosea,Joel,Amos,Obadiah,Jonah,Micah,Nahum,Habakkuk,Zephaniah,Haggai,Zechariah,Malachi,Matthew,Mark,Luke,John,Acts,Romans,1 Corinthians,2 Corinthians,Galatians,Ephesians,Philippians,Colossians,1 Thessalonians,2 Thessalonians,1 Timothy,2 Timothy,Titus,Philemon,Hebrews,James,1 Peter,2 Peter,1 John,2 John,3 John,Jude,Revelation'.split(',');
const SHORT = { gn: 'Genesis', ex: 'Exodus', lv: 'Leviticus', nm: 'Numbers', dt: 'Deuteronomy', jdg: 'Judges', jgs: 'Judges', ps: 'Psalm', psalms: 'Psalm', pss: 'Psalm', prv: 'Proverbs', pr: 'Proverbs', 'song of songs': 'Song of Solomon', sos: 'Song of Solomon', jer: 'Jeremiah', ezk: 'Ezekiel', dn: 'Daniel', jnh: 'Jonah', mt: 'Matthew', mk: 'Mark', lk: 'Luke', jn: 'John', jhn: 'John', rm: 'Romans', phil: 'Philippians', php: 'Philippians', phlm: 'Philemon', jas: 'James', jm: 'James', jud: 'Jude', rv: 'Revelation', revelations: 'Revelation', '1 jn': '1 John', '2 jn': '2 John', '3 jn': '3 John', '1 pt': '1 Peter', '2 pt': '2 Peter', '1 tm': '1 Timothy', '2 tm': '2 Timothy' };

function findBook(raw) {
  const s = raw.toLowerCase().replace(/\./g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(iii|3rd|third) /, '3 ').replace(/^(ii|2nd|second) /, '2 ').replace(/^(i|1st|first) /, '1 ').replace(/^([123])(?=[a-z])/, '$1 ');
  if (SHORT[s]) return SHORT[s];
  if (s.replace(/^\d /, '').length < 2) return null;
  return BOOKS.find(b => b.toLowerCase() === s) || BOOKS.find(b => b.toLowerCase().startsWith(s)) || null;
}

// "1 cor 13:4-7 niv" becomes { ref: "1 Corinthians 13:4–7", version: "NIV", order }
export function parseRef(line) {
  const m = line.trim().replace(/^[\s"“”*•-]+/, '').match(/^((?:[1-3]|i{1,3}|1st|2nd|3rd|first|second|third)?\s*[a-z][a-z. ]*?)\.?\s*(\d{1,3})(?:\s*[:.]\s*(\d{1,3}(?:\s*[-–—,]\s*\d{1,3}(?:\s*:\s*\d{1,3})?)*))?\s*[([,-]*\s*(nkjv|nlt|niv)?[)\].,]*$/i);
  const book = m && findBook(m[1]);
  if (!book) return null;
  const verses = (m[3] || '').replace(/\s*[-–—]\s*/g, '–').replace(/\s*,\s*/g, ', ').replace(/\s*:\s*/g, ':');
  return { ref: `${book} ${m[2]}${verses && ':' + verses}`, version: m[4]?.toUpperCase() || '', order: BOOKS.indexOf(book) * 1e6 + m[2] * 1e3 + (parseInt(verses) || 0) };
}
export const order = ref => parseRef(ref)?.order ?? 1e9;

// Reads one card or many. Each reference sits on its own line, before or after its passage.
export function readCards(text, version) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => ({ l, r: parseRef(l) }));
  const after = lines.length > 1 && !lines[0].r && !!lines.at(-1).r;
  const cards = [], loose = [];
  let body = [], head = null;
  const finish = () => { if (head) cards.push({ ref: head.ref, version: head.version || version, text: tidy(body.join(' ')) }); else loose.push(...body); body = []; head = null; };
  for (const { l, r } of lines) {
    const onlyVersion = l.replace(/[()[\]]/g, '').toUpperCase();
    if (r && after) { head = r; finish(); }
    else if (r) { finish(); head = r; }
    else if (VERSIONS.includes(onlyVersion)) { if (head) head.version = onlyVersion; else if (after && cards.length && !body.length) cards.at(-1).version = onlyVersion; }
    else body.push(l);
  }
  finish();
  return { cards, loose: tidy(loose.join(' ')) };
}
export const tidy = s => { s = s.replace(/\s+/g, ' ').trim(); return /^["“][^"“”]*["”]$/.test(s) ? s.slice(1, -1).trim() : s; };

// How the voice says a reference out loud
export function spoken(ref) {
  const m = ref.match(/^(?:([123]) )?(.+?) (\d+)(?::(.+))?$/);
  if (!m) return ref;
  const verses = m[4]?.replace(/–/g, ' through ').replace(/, /g, ' and ');
  return `${m[1] ? ['First ', 'Second ', 'Third '][m[1] - 1] : ''}${m[2]}, chapter ${m[3]}${verses ? `, ${/^\d+$/.test(verses) ? 'verse' : 'verses'} ${verses}` : ''}`;
}

/* ---------- Pieces of a verse, for the practice modes ---------- */
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’]*/gu;
// Splits a verse into words and what sits between them, so it can be put back together exactly
export function pieces(text) {
  const out = []; let at = 0;
  for (const m of text.matchAll(WORD)) { if (m.index > at) out.push({ show: text.slice(at, m.index) }); out.push({ show: m[0], word: true }); at = m.index + m[0].length; }
  if (at < text.length) out.push({ show: text.slice(at) });
  return out;
}
export const firstLetters = text => text.replace(WORD, w => [...w][0]);

export const SMALL = new Set('a an and are as at be been but by did do does for from had has have he her him his i if in into is it its me my nor not of on or our out shall she so than that the their them then there these they this those through to unto up upon us was we were what when which who whom will with would you your'.split(' '));
// Picks about a quarter of the words to blank out, choosing ones that carry meaning. Returns their places.
export function keyWords(list, shuffle) {
  const spots = list.map((p, i) => p.word ? i : -1).filter(i => i >= 0), strong = spots.filter(i => !SMALL.has(list[i].show.toLowerCase()));
  const want = Math.min(8, Math.max(1, Math.round(spots.length / 4)));
  return new Set(shuffle([...(strong.length ? strong : spots)]).slice(0, want));
}
