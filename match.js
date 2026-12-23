// Compares what you said or typed with the verse, word by word.
import { BOOKS, SMALL } from './words.js';

/* ---------- Words a phone can't tell apart. Each group counts as the same word out loud. Add your own between the bars ---------- */
const SOUNDS = `there their theyre|to too two|for four|fourth forth|one won|son sun|sons suns|know no|knew new|by buy bye|hear here|right write rite|holy wholly|whole hole|peace piece|reign rain rein|reigns rains
  |heir air|pray prey|prays praise|soul sole|souls soles|in inn|be bee|so sew sow|sows sews|your youre|its|whose whos|would wood|made maid|way weigh|ways weighs|meat meet|see sea|seas sees|altar alter|altars alters
  |vain vein veil vale|wait weight|week weak|steal steel|passed past|principal principle|throne thrown|which witch|all awl|bread bred|led lead|sent scent cent|through threw|eye i|not knot|our hour|do due dew|might mite
  |great grate|hart heart|yoke yolk|wrath rath|council counsel|councils counsels|profit prophet|profits prophets|raise rays|bear bare|break brake|heal heel|idle idol|idols idles|sword soared|road rode|rose rows
  |aloud allowed|born borne|days daze|die dye|fair fare|groan grown|guest guessed|him hymn|morning mourning|sore soar|tail tale|wear where|whether weather|wine whine|feet feat|blue blew
  |savior saviour|labor labour|honor honour|favor favour|neighbor neighbour|neighbors neighbours|judgment judgement|toward towards|among amongst|until till|o oh
  |thee the|thou though|thy thigh|yea yay yeah ye ya|unto onto|hath has|doth does|shalt shall|wilt will`.split('|').map(g => g.trim().split(/\s+/));
const SOUND = new Map(SOUNDS.flatMap(g => g.map(w => [w, g[0]])));
const sound = k => SOUND.get(k) || k;

/* Names a phone often misspells. A near miss is accepted, unless it's a different name on this list */
const NAMES = new Set(`aaron abraham abram absalom ahaz alexandria amalek ammon ananias antioch apollos aquila artaxerxes asaph asher assyria babylon balaam barabbas barnabas bartholomew bathsheba belshazzar benjamin bethany bethel bethlehem bethsaida boaz caesar caesarea caiaphas caleb canaan capernaum cephas chaldeans colossae colossians corinth corinthians cornelius cyrus damascus daniel david deborah deuteronomy ecclesiastes egypt elijah elisha elizabeth elkanah ephesians ephesus ephraim ephrathah esther euphrates ezekiel felix festus gabriel galatia galatians galilee gentile gentiles gethsemane gideon golgotha goliath gomorrah habakkuk hagar haggai hannah hebrew hebrews hebron herod hezekiah hosea immanuel isaac isaiah ishmael israel israelites issachar jacob jairus james jehoshaphat jeremiah jericho jeroboam jerusalem jesse jesus jethro jezebel joanna jonah jonathan jordan joseph joshua josiah judah judas judea laban lazarus leah lebanon levite levites lydia macedonia malachi manasseh martha matthew melchizedek mephibosheth meshach messiah micah michael midian miriam moab mordecai moses naaman naomi naphtali nathan nazareth nebuchadnezzar nehemiah nicodemus nineveh obadiah onesimus passover pentecost pharaoh pharisee pharisees philemon philip philippi philippians philistine philistines pilate priscilla rachel rahab rebekah rehoboam reuben roman romans sabbath sadducees samaria samaritan samson samuel sarah shadrach sheba shechem silas simeon simon sinai sodom solomon stephen thaddaeus thessalonica thessalonians thomas timothy titus tychicus uriah uzziah zacchaeus zebedee zebulun zechariah zedekiah zephaniah zerubbabel`.split(' '));
const isName = k => NAMES.has(k) || NAMES.has(k.replace(/s$/, ''));
function distance(a, b) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), row[j] + 1, next[j - 1] + 1); row = next; }
  return row[b.length];
}
const opening = k => k.replace(/^ph/, 'f').replace(/^(kn|gn)/, 'n').replace(/^c(?=[aou])|^ch(?=[aou])/, 'k')[0];
const nameLike = (want, got) => want.length >= 5 && isName(want) && !isName(got) && opening(want) === opening(got) && distance(want, got) <= Math.floor(want.length / 3);

/* ---------- Numbers and contractions ---------- */
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'x x twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const ORDINALS = 'x first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'.split(' ');
function numberWords(n) {
  if (n < 20) return [ONES[n]];
  if (n < 100) return [TENS[Math.floor(n / 10)], ...(n % 10 ? [ONES[n % 10]] : [])];
  const [size, name] = n < 1000 ? [100, 'hundred'] : [1000, 'thousand'];
  return [...numberWords(Math.floor(n / size)), name, ...(n % size ? numberWords(n % size) : [])];
}
const PLAIN = { cannot: ['can', 'not'], "can't": ['can', 'not'], "won't": ['will', 'not'], "shan't": ['shall', 'not'], "let's": ['let', 'us'] };
function expand(w) {   // "don't" becomes do + not. "he'd" may be had or would, so both are allowed
  if (PLAIN[w]) return PLAIN[w];
  const m = w.match(/^([a-z]+)(n't|'(?:m|re|ll|ve|d|s))$/);
  if (!m) return null;
  if (m[2] === "'s" && !['it', 'he', 'she', 'that', 'there', 'what', 'who', 'here', 'where'].includes(m[1])) return null;   // "God's" stays as it is
  return [m[1], { "n't": 'not', "'m": 'am', "'re": 'are', "'ll": 'will', "'ve": 'have', "'d": 'had/would', "'s": 'is/has' }[m[2]]];
}
const strip = w => w.normalize('NFD').replace(/[^a-z0-9]/g, '');
const raw = text => text.replace(/(\d)[:.](?=\d)/g, '$1 ').replace(/[-–—/]/g, m => m + ' ').split(/\s+/).map(show => ({ show, low: show.toLowerCase().replace(/[‘’]/g, "'").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '') })).filter(w => strip(w.low));

// [{ show: "loved,", key: "loved", word: 3 }]. A contraction gives two entries that share a word number
function read(text, aloud = false, other = '') {
  const bare = aloud ? new Set(raw(other).filter(w => !w.low.includes("'")).map(w => sound(strip(w.low)))) : null;
  return raw(text).flatMap(({ show, low }, word) => {
    const key = strip(low), nth = key.match(/^(\d+)(?:st|nd|rd|th)$/);
    let keys = [key];
    if (/^\d{1,6}$/.test(key)) keys = numberWords(+key);
    else if (nth && ORDINALS[nth[1]]) keys = [ORDINALS[nth[1]]];
    // "it's" stays whole when the other side has "its", since they sound the same
    else if (aloud && !bare.has(sound(key))) keys = expand(low) || keys;
    return keys.map((k, i) => { const [first, ...alt] = k.split('/'); if (/^\d/.test(key) && i === 0 && first === 'one' && keys.length > 1) alt.push('a'); return { show: i ? '' : show, key: first, alt, word }; });
  });
}

/* ---------- Lining up the two ---------- */
function sameWord(aloud, also) {
  const pairs = new Set(aloud ? also.map(a => a.want + '=' + a.heard) : []);
  return (want, got, joined) => {   // joined: two heard words run together, like "for ever"
    const g = joined ? got.key + joined.key : got.key, wants = [want.key, ...want.alt], gots = joined ? [g] : [g, ...got.alt];
    if (wants.some(w => gots.includes(w))) return true;
    return aloud && (wants.some(w => gots.some(x => sound(w) === sound(x))) || pairs.has(want.key + '=' + g) || nameLike(want.key, g));
  };
}
function line(want, got, aloud, also) {
  const same = sameWord(aloud, also), d = Array.from({ length: want.length + 1 }, (_, i) => [i]), how = want.map(() => []);
  how.unshift(got.map(() => 'extra')); how[0].unshift('');
  for (let j = 0; j <= got.length; j++) { d[0][j] = j; if (j) how[0][j] = 'extra'; }
  for (let i = 1; i <= want.length; i++) {
    how[i][0] = 'missed';
    for (let j = 1; j <= got.length; j++) {
      const w = want[i - 1], g = got[j - 1], options = [same(w, g) ? [d[i - 1][j - 1], 'ok'] : [d[i - 1][j - 1] + 1, 'wrong'], [d[i - 1][j] + 1, 'missed'], [d[i][j - 1] + 1, 'extra']];
      if (aloud && j > 1 && same(w, got[j - 2], g)) options.unshift([d[i - 1][j - 2], 'two heard']);
      if (aloud && i > 1 && same(g, want[i - 2], w)) options.unshift([d[i - 2][j - 1], 'two wanted']);
      [d[i][j], how[i][j]] = options.reduce((a, b) => b[0] < a[0] ? b : a);
    }
  }
  return { d, how };
}

// Saying the reference first is fine, so it is not counted as extra words
function dropRef(got, ref) {
  const m = ref.match(/^(?:([123]) )?(.+?) (\d.*)$/);
  if (!m) return got;
  let start = 0;
  if (m[1]) { if (![ONES[m[1]], ORDINALS[m[1]]].includes(got[0]?.key)) return got; start = 1; }
  for (const w of read(m[2])) { if (got[start]?.key.replace(/s$/, '') !== w.key.replace(/s$/, '')) return got; start++; }
  const spaced = m[3].replace(/\D+/g, ' ').trim(), after = numbers => {   // where the verse starts, or 0
    let at = start, used = 0; const list = read(numbers);
    for (const n of list) { let j = at; while (['chapter', 'verse', 'verses', 'through', 'to', 'and'].includes(got[j]?.key)) j++; if (got[j]?.key !== n.key) break; at = j + 1; used++; }
    return used ? { at, whole: used === list.length } : { at: 0 };
  };
  const a = after(spaced), b = after(spaced.replace(' ', ''));   // phones write "3:16" or "316"
  return got.slice(b.whole && !a.whole ? b.at : a.at);
}
const both = (verse, answer, { aloud = false, ref = '', also = [] }) => ({ want: read(verse, aloud, answer), got: dropRef(read(answer, aloud, verse), ref), aloud, also });

// Returns the verse in pieces: ok, wrong (with what was said), missed, or extra
export function check(verse, answer, options = {}) {
  const { want, got, aloud, also } = both(verse, answer, options), { how } = line(want, got, aloud, also), found = [];
  let i = want.length, j = got.length;
  while (i || j) {
    const step = how[i][j], w = want[i - 1], g = got[j - 1];
    if (step === 'extra') { found.push({ kind: 'extra', heard: [g] }); j--; }
    else if (step === 'missed') { found.push({ kind: 'missed', want: w, heard: [] }); i--; }
    else if (step === 'two heard') { found.push({ kind: 'ok', want: w, heard: [got[j - 2], g] }); i--; j -= 2; }
    else if (step === 'two wanted') { found.push({ kind: 'ok', want: w, heard: [] }, { kind: 'ok', want: want[i - 2], heard: [g] }); i -= 2; j--; }
    else { found.push({ kind: step, want: w, heard: [g] }); i--; j--; }
  }
  // Put the halves of "don't" back together
  const pieces = [], byWord = new Map();
  for (const f of found.reverse()) {
    const first = f.want && byWord.get(f.want.word);
    if (first) { if (first.kind !== f.kind) first.kind = 'wrong'; first.heard.push(...f.heard); first.parts++; continue; }
    const last = pieces.at(-1);
    if (f.kind === 'extra' && last?.kind === 'extra' && last.heard[0].word === f.heard[0].word) continue;
    const p = { ...f, show: f.want?.show, parts: 1 }; pieces.push(p); if (f.want) byWord.set(f.want.word, p);
  }
  pieces.forEach((p, n) => {
    p.said = p.heard.map(h => h.show).filter(Boolean).join(' ');
    if (p.kind === 'wrong' && !p.said) p.kind = 'missed';
    // What to remember if the phone misheard. A long name can come out as two words
    if (p.kind === 'wrong' && p.parts === 1 && p.heard.length === 1) {
      const near = [pieces[n - 1], pieces[n + 1]].find(x => x?.kind === 'extra'), list = near ? near === pieces[n - 1] ? [near.heard[0], p.heard[0]] : [p.heard[0], near.heard[0]] : p.heard;
      p.misheard = { want: p.want.key, heard: list.map(h => h.key).join(''), show: list.map(h => h.show).join(' ').replace(/[^\p{L}\p{N}'’ ]/gu, ''), word: p.show.replace(/[^\p{L}\p{N}'’]/gu, '') };
    }
  });
  const words = pieces.filter(p => p.kind !== 'extra'), right = words.filter(p => p.kind === 'ok').length, extra = pieces.length - words.length;
  return { pieces, total: words.length, right, extra, mistakes: words.length - right + extra, perfect: words.length > 0 && right === words.length && !extra };
}

// How far through the verse has the person got? Used for hints and for knowing when they finish.
export function place(verse, answer, options = {}) {
  const { want, got, aloud, also } = both(verse, answer, options), { d } = line(want, got, aloud, also);
  let best = 0;
  for (let i = 1; i <= want.length; i++) if (d[i][got.length] < d[best][got.length]) best = i;
  return { at: best, total: want.length, next: want.slice(best).map(w => w.show).filter(Boolean).slice(0, 3).join(' '), got: got.length };
}
export const soundsLike = (a, b) => check(a, b, { aloud: true }).perfect;

// Did they name this place in the Bible? Understands "John 3:16", "John 316" and "first John chapter four verse eight".
// For several verses, the first one is enough. book: the right book, whatever came after it
const FILLER = new Set(['chapter', 'verse', 'verses', 'and', 'through']);
export function saysRef(answer, ref) {
  const m = ref.match(/^(?:([123]) )?(.+?) (\d+)(?::(\d+))?/), keys = t => read(t, true).map(w => w.key).filter(k => !FILLER.has(k)), out = { book: false, all: false };
  if (!m) return out;
  const got = keys(answer), name = keys(m[2]), bookLike = (w, g) => !!g && (w.replace(/s$/, '') === g.replace(/s$/, '') || sound(w) === sound(g) || nameLike(w, g));
  const wants = [keys(`${m[3]} ${m[4] || ''}`), ...(m[4] ? [keys(m[3] + m[4])] : [])], isNumber = k => [1, 2, 3].find(n => (m[1] ? sound(ONES[n]) === sound(k || '') : ONES[n] === k) || ORDINALS[n] === k);   // "to John" isn't "2 John"
  for (let i = 0; i < got.length; i++) {
    if (!name.every((w, n) => bookLike(w, got[i + n])) || (isNumber(got[i - 1]) || 0) !== +(m[1] || 0)) continue;
    out.book = true;
    const after = got.slice(i + name.length);
    out.all ||= wants.some(want => want.every((w, n) => sound(w) === sound(after[n] || '')) && !(TENS.includes(want.at(-1)) && ONES.indexOf(after[want.length]) > 0 && ONES.indexOf(after[want.length]) < 10));
  }
  return out;
}

// Many people say the reference again after the verse. This splits it off the end, so it isn't counted as extra words.
// text: the verse part. heard: the reference as it was heard, or ''. right: it was the right one
const TITLES = BOOKS.map(b => b.toLowerCase().replace(/^\d /, '').split(' ')), LINKS = new Set([...FILLER, 'to']);
export function endRef(answer, ref, verse, options = {}) {
  const all = raw(answer), keys = all.map(w => strip(w.low)), m = ref.match(/^(?:([123]) )?(.+?) (\d.*)$/), none = { text: answer, heard: '', right: false };
  const number = k => /^\d/.test(k) || k === 'hundred' || ONES.includes(k) || k !== 'x' && TENS.includes(k), show = list => list.map(w => w.show).join(' ');
  let at = all.length, digits = 0;
  while (at && (number(keys[at - 1]) || LINKS.has(keys[at - 1]))) if (number(keys[--at])) digits++;
  if (!m || !digits) return none;
  const like = (w, g) => !!g && (w.replace(/s$/, '') === g.replace(/s$/, '') || sound(w) === sound(g) || nameLike(w, g)), mine = raw(m[2]).map(w => strip(w.low));
  const book = [mine, ...TITLES].find(t => t.length <= at && t.every((w, i) => like(w, keys[at - t.length + i])));
  if (book) {
    let from = at - book.length;
    if (m[1] && from && /^([123]|one|two|three|first|second|third|1st|2nd|3rd)$/.test(keys[from - 1])) from--;
    const heard = show(all.slice(from)); return { text: show(all.slice(0, from)), heard, right: saysRef(heard, ref).all };
  }
  // The right numbers, but the phone misheard the book. Take off as many words as fits the verse best
  if (!at || !saysRef(`${m[1] ? m[1] + ' ' : ''}${m[2]} ${show(all.slice(at))}`, ref).all) return none;
  let best = null;
  for (let n = 1; n <= Math.min(4, at); n++) { const text = show(all.slice(0, at - n)), { mistakes } = check(verse, text, options); if (!best || mistakes < best.mistakes) best = { mistakes, text, heard: show(all.slice(at - n)), right: true }; }
  return check(verse, answer, options).perfect ? none : best;
}

/* ---------- The phone's other guesses ---------- */
// Roughly how a word sounds: its consonants, with ones that are easy to mix up counted as the same
const shape = k => k.replace(/^(kn|gn)/, 'n').replace(/^wr/, 'r').replace(/^wh/, 'w').replace(/ph/g, 'f').replace(/gh/g, '').replace(/c(?=[eiy])/g, 's').replace(/ck|[cq]/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's').replace(/d/g, 't').replace(/v/g, 'f').replace(/ng/g, 'n')
  .replace(/^[aeiou]+/, 'a').replace(/(?!^)[aeiouhwy]/g, '').replace(/(.)\1+/g, '$1');
const NOT = /^(not?|never|none|nothing|cannot|nor|(ca|do|does|did|wo|would|could|should|is|are|was|were|has|have|had|must|sha)nt)$/, ENDING = /^(e?s|e?d|e?n|e?r|ing|eth|e?st|ly)$/;
// Close enough to be a mishearing. Little words, "not", and endings like "loved" are left alone, since those are often real mistakes
function alike(from, to) {
  const a = from.join(''), b = to.join(''), x = shape(a), y = shape(b), size = Math.max(x.length, y.length);
  if ([...from, ...to].some(w => NOT.test(w)) || from.every(w => SMALL.has(w)) && to.every(w => SMALL.has(w))) return false;
  let same = 0; while (same < a.length && a[same] === b[same]) same++;
  if (same > 1 && [a, b].every(w => !w.slice(same) || ENDING.test(w.slice(same)))) return false;
  return !!x && !!y && (x[0] === y[0] || size > 4) && distance(x, y) <= (size < 3 ? 0 : Math.floor(size / 3));
}
// The places where two guesses differ, as [words, words]
function differences(a, b) {
  const d = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0)), out = [];
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) d[i][j] = a[i] === b[j] ? d[i + 1][j + 1] + 1 : Math.max(d[i + 1][j], d[i][j + 1]);
  let i = 0, j = 0, from = [], to = [];
  const close = () => { if (from.length && to.length) { if (from.length === to.length) from.forEach((w, n) => out.push([[w], [to[n]]])); if (from.length + to.length > 2 && from.length < 4 && to.length < 4) out.push([from, to]); } from = []; to = []; };
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { close(); i++; j++; }
    else if (j >= b.length || i < a.length && d[i + 1][j] >= d[i][j + 1]) from.push(a[i++]);
    else to.push(b[j++]);
  }
  close(); return out;
}
// Swaps in words the phone also thought it might have heard, when they sound alike and fit better.
// guesses: for each stretch of speech, the first guess and then the others. mistakes(text): how many there would be
export function bestGuess(text, guesses, mistakes) {
  const split = t => t.split(/\s+/).filter(w => strip(w.toLowerCase())), key = w => strip(w.toLowerCase());
  let words = split(text), least = mistakes(text), changed = false;
  for (const [top, ...others] of guesses) for (const other of others) for (const [from, to] of differences(split(top).map(key), split(other).map(key))) {
    if (!least) return changed ? words.join(' ') : text;
    if (!alike(from, to)) continue;
    for (let i = 0; i + from.length <= words.length; i++) {
      if (!from.every((w, n) => key(words[i + n]) === w)) continue;
      const next = [...words.slice(0, i), ...to, ...words.slice(i + from.length)], m = mistakes(next.join(' '));
      if (m < least) { words = next; least = m; changed = true; }
    }
  }
  return changed ? words.join(' ') : text;
}
// All the guesses in one result from the phone
export const guessesIn = results => [...results].map(r => [...r].map(a => a.transcript)).filter(g => g.length > 1);
