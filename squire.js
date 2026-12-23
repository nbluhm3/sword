// Squire, the voice companion. It speaks, listens, takes turns and understands short commands.
// Results count the same way as the Out loud mode. Everything it says is written here, with no AI yet.
import { check, place, endRef, bestGuess } from './match.js';
import { spoken, firstLetters } from './words.js';
import { viewed, mayRead } from './lookup.js';
import { themesOf } from './themes.js';
import { makeQuiz, judge, andList } from './questions.js';
import { dayName, known } from './progress.js';
import * as voice from './voice.js';
import { canTalk, openEar, command, whileReciting, withoutEcho, echoed, interrupts } from './talk.js';

const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.500 6.500 0 0 0 13 0M12 18v3"/></svg>';
// How long a silence ends your turn. Reciting gets much longer, because remembering takes time
const PAUSE = { command: 700, complete: 1300, reference: 4000, talking: 2000, answering: 4000, reciting: 10000, silent: 25000 };
let app, session = null, recap = null, picking = '', onScreen = false, turn = 0, ear, timer, lock;   // turn: changes whenever Squire moves on, so older steps stop
const $ = id => document.getElementById(id);
// The choices in Settings. They stay on this device, because each phone has its own voices
export const interrupting = () => app.memory('interrupt') !== 'no';
const autoListen = () => app.memory('autolisten') !== 'no', hintsOn = () => app.memory('hints') !== 'no', minutes = () => +app.memory('squirelength') || 0;
const how = () => ({ voice: app.memory('squirevoice') || '', rate: { slow: .75, fast: 1.2 }[app.memory('squirespeed')] || .95 });
const say = text => voice.say(text, how());
function setupChoices() {
  const tick = (id, key, on) => { const c = $(id); c.checked = on(); c.onchange = () => { app.memory(key, c.checked ? 'yes' : 'no'); $('interrupt').disabled = !autoListen(); }; };
  tick('interrupt', 'interrupt', interrupting); tick('autolisten', 'autolisten', autoListen); tick('allowhints', 'hints', hintsOn); $('interrupt').disabled = !autoListen();
  app.choices($('squirespeed'), [['slow', 'Slower'], ['', 'Normal'], ['fast', 'Faster']], ['slow', 'fast'].find(s => s === app.memory('squirespeed')) || '', s => app.memory('squirespeed', s));
  app.choices($('squirelength'), [['5', '5 min'], ['10', '10 min'], ['15', '15 min'], ['', 'Until I stop']], ['5', '10', '15'].find(s => s === app.memory('squirelength')) || '', s => app.memory('squirelength', s));
  app.choices($('squireafter'), [['', 'Keep going'], ['stop', 'Show how I did']], app.memory('squireafter') === 'stop' ? 'stop' : '', s => app.memory('squireafter', s));
  const pick = $('squirevoice'), fill = () => {
    const list = voice.voices(), names = {}, chosen = app.memory('squirevoice') || '';
    pick.replaceChildren(new Option('Automatic', ''), ...list.map(v => { const n = names[v.name] = (names[v.name] || 0) + 1; return new Option(n > 1 ? `${v.name} (${n})` : v.name, v.voiceURI); }));
    pick.value = list.some(v => v.voiceURI === chosen) ? chosen : ''; pick.disabled = list.length < 2; $('novoices').hidden = list.length !== 1;
  };
  fill(); window.speechSynthesis?.addEventListener?.('voiceschanged', fill); $('settings').addEventListener('click', fill);
  let trying = false; const sample = () => { trying = true; say('Hi, I’m Squire. Let’s practice together.'); };
  pick.onchange = () => { app.memory('squirevoice', pick.value); sample(); }; $('squiretest').onclick = sample;
  $('panel').addEventListener('close', () => { if (trying) voice.hush(); trying = false; });
}

export function setupSquire(tools) {
  app = tools; draw();
  $('squireend').onclick = () => finish('We can pick this up any time.');
  setupChoices();
  // Never keeps listening behind another screen
  document.addEventListener('visibilitychange', () => { if (document.hidden) rest(); });
  $('squirebody').addEventListener('click', e => { if (e.target.closest('.cite')) rest(); });
}
export function squireShown(on) {
  if (on === onScreen) return;
  onScreen = on; picking = ''; recap = null; if (!app) return;
  if (!on && !session) voice.hush();
  on ? draw() : rest();
}
/* Your verses changed. Carry on, unless the current one is gone */
export function squireVerses() {
  if (!session) return picking ? undefined : draw();   // don't interrupt a search
  if (verse()) return;
  session.q = null; session.list = session.list.filter(find);
  if (session.at >= session.list.length) return finish('That’s everything for now.');
  onScreen && !document.hidden && session.state !== 'rest' ? ask() : (session.then = ask, session.state = 'rest', draw());
}
const find = id => app.verses().find(v => v.id === id);
const verse = () => find(session.q ? session.q.id : session.list[session.at]);   // q: the quick question being asked, if any
const showing = () => session?.state === 'result' || session?.state === 'answer';
/* References the way they're said out loud */
const sayable = (line, refs) => [...new Set(refs)].filter(Boolean).sort((a, b) => b.length - a.length).reduce((t, r) => t.replaceAll(r, spoken(r)), line);
const opts = v => ({ aloud: true, ref: v.data.ref, also: v.data.also || [] });

/* ---------- Taking turns ---------- */
function hushAll() { turn++; clearTimeout(timer); ear?.close(); ear = null; voice.hush(); }
function awake(on) {   // keeps the screen on while you talk together
  if (!on) { lock?.then(l => l?.release()).catch(() => {}); lock = null; }
  else lock ||= navigator.wakeLock?.request('screen').catch(() => null);
}
const keepLine = () => { if (session.line) session.past.push(['Squire', session.line]); session.line = ''; };
const you = text => { keepLine(); session.past.push(['You', text]); };
function to(state) { session.state = state; clock(!['rest', 'problem', 'ready'].includes(state)); draw(); scrollTo(0, 0); }
/* Counts only the time you're really practicing, for the session length */
function clock(on) { if (!on) session.held ||= Date.now(); else if (session.held) { session.began += Date.now() - session.held; session.held = 0; } }
const timeUp = () => { const m = minutes(); return m > 0 && (session.held || Date.now()) - session.began >= m * 6e4; };

/* Says one line, then calls after(). The microphone may already be open so you can talk over it */
async function speak(line, after, state = 'talk') {
  hushAll(); keepLine(); awake(true);
  const me = turn, loud = session.loud = sayable(line, [verse()?.data.ref, ...(session.q?.refs || [])]), began = Date.now();
  session.line = line; session.after = after; session.speaking = true; to(state);
  if (autoListen() && interrupting() && !session.oneAtATime) ear = openEar({ onText: t => { if (me === turn && session.speaking && interrupts(t, loud)) cutIn(); else if (me === turn && !session.speaking) session.onText?.(t); }, onTrouble: code => { if (me !== turn) return; ear = null; if (!session.speaking) session.onTrouble?.(code); } });
  const withEar = !!ear;
  await say(loud);
  if (me !== turn || !session.speaking) return;
  // If the open microphone seems to choke the voice, take strict turns for the rest of this session
  if (withEar && Date.now() - began > 4000 + loud.length * 150 * .95 / how().rate) session.oneAtATime = true;
  session.speaking = false; after();
}
/* You talked over Squire, or tapped the circle */
function cutIn() {
  if (!session?.speaking) return;
  session.speaking = false; voice.hush(); session.after(true);
}
/* Opens the microphone, or keeps the one already open, leaving out anything Squire said */
function listen(onText, onQuiet, wait) {
  const me = turn, mine = t => session.loud ? echoed(t, session.loud) ? '' : withoutEcho(t, session.loud) : t;
  const hear = raw => { if (me !== turn) return; clearTimeout(timer); const t = mine(raw).trim(); timer = setTimeout(() => { if (me === turn) onQuiet(t); }, wait(t)); onText?.(t); };
  session.onText = hear; session.onTrouble = code => { if (me === turn) trouble(code); };
  if (ear) return hear(ear.text());
  session.loud = '';
  ear = openEar({ onText: t => session?.onText(t), onTrouble: code => { if (me === turn) { ear = null; trouble(code); } } });
  hear('');
}
function trouble(code) { hushAll(); awake(false); session.problem = code === 'stopped' ? 'Listening keeps stopping on this device.' : app.trouble({ message: code }); session.then = resume; to('problem'); }
function resume() { session.problem = ''; session.heardYou ? recite(true) : session.q ? pose() : ask(); }
/* Stops talking and listening, and waits for a tap */
function rest(line) {
  if (!session || session.state === 'rest' || session.state === 'problem') return;
  if (showing()) return quiet();
  hushAll(); awake(false); session.line = ''; session.why = line || 'Paused. Ready when you are.'; session.then = resume; to('rest');
}
/* On the result screen: the microphone goes off, and the buttons stay */
function quiet() { if (!showing()) return; hushAll(); awake(false); session.speaking = false; session.micOff = true; clock(false); draw(); }

/* ---------- A session ---------- */
export function quizWith(name, list) { if (session) finish(); start(name, list); }
// flow: goes straight through the list. Squire says a reference, you say the verse and its reference, and the results come at the end
function start(name, list, quick) {
  picking = ''; recap = null;
  session = { name, list: list.map(v => v.id), at: 0, past: [], line: '', before: '', done: 0, right: 0, asked: 0, knew: 0, log: [], quick, flow: !quick && list.length > 1 && app.memory('squireafter') !== 'stop', began: Date.now(), held: 0 };
  if (navigator.onLine === false) return trouble('network');
  ask();
}
/* Quick questions, about the verses you've already started learning */
function startQuick() {
  const qs = makeQuiz(app.verses(), 8);
  if (!qs.length) return draw('I need a few more verses before I can ask quick questions.');
  picking = ''; start('Quick quiz', qs.map(q => find(q.id)), qs);
}
function ask() {
  session.guesses = [];
  if (session.quick) return pose(session.quick[session.at]);
  const v = verse(), d = v.data, slip = slipped(d);
  session.before = session.clue = ''; session.hints = 0; session.first = null; session.heardYou = session.nudged = session.helped = false;
  if (session.flow) return speak(`${session.at ? '' : 'Let’s begin. '}${d.ref}.`, recite);
  speak(`${session.at ? 'Here’s another' : 'Let’s start with this one'}. ${d.ref}. ${slip ? `It was tricky ${slip}, so take your time.` : 'Whenever you’re ready.'}`, recite);
}
/* Asks a quick question. Nothing about it is saved to the verse, because it isn't the whole passage */
function pose(q = session.q) {
  session.guesses = [];
  const v = find(q.id); if (!v) { session.q = null; return next(); }
  session.q = q; session.before = session.clue = ''; session.hints = 0; session.heardYou = session.nudged = session.helped = false;
  if (q.kind !== 'theme') viewed(v.data.src);
  speak(`${session.quick ? '' : 'Quick question. '}${q.line}`, recite);
}
/* When was it last missed? Only if it hasn't gone well since, and not too long ago */
function slipped(d) {
  if (!d.slip || (d.winDay || '') > d.slip) return '';
  const days = Math.round((new Date(dayName() + 'T12:00') - new Date(d.slip + 'T12:00')) / 864e5);
  return days < 0 || days > 13 ? '' : !days ? 'earlier today' : days === 1 ? 'yesterday' : days < 7 ? `on ${new Date(d.slip + 'T12:00').toLocaleDateString('en-US', { weekday: 'long' })}` : 'last week';
}
function next() {
  // After every third verse in a longer session, one quick question. Never about a verse that's still coming up
  if (!timeUp() && !session.q && !session.quick && !session.flow && session.list.length > 3 && session.at + 1 < session.list.length && (session.at + 1) % 3 === 0) {
    const coming = new Set(session.list.slice(session.at + 1)), all = app.verses(), [q] = makeQuiz(all, 1, all.filter(v => !coming.has(v.id)));
    if (q) return pose(q);
  }
  session.q = null; session.at++;
  if (session.at < session.list.length && !timeUp()) return ask();
  finish('', true, session.at < session.list.length && minutes());
}
/* up: how many minutes, when the time ran out before the verses did */
function finish(line, aloud, up) {
  const s = session; hushAll(); awake(false); session = null; picking = ''; recap = null;
  if (s && (s.done || s.asked || up)) { line = `${up ? `That’s ${up} minutes. ` : ''}${s.done || s.asked ? ending(s) : 'We can pick this up any time.'}`; recap = { ...s, line, left: up ? s.list.slice(s.at) : [] }; }
  line ||= 'That’s the end of the list. We can do it properly another time.';
  if (recap?.flow) recap.log.forEach(l => viewed(find(l.id)?.data.src));   // the results show these passages
  draw(line); scrollTo(0, 0); if (aloud && onScreen) say(sayable(line, s ? s.log.map(l => l.ref) : []));
}

/* tapped: you asked it to listen. Without that, it waits if listening by itself is turned off */
function recite(tapped) {
  keepLine(); session.heardYou = true; session.speaking = false;
  if (!autoListen() && tapped !== true) return to('ready');
  to('listen');
  const v = verse(), q = session.q, all = t => `${session.before} ${t}`.trim(), text = verseWords();
  const whole = t => { if (q) return judge(q, all(t), v.data.also).ok; const p = place(v.data.text, split(all(t), v).text, opts(v)); return p.at === p.total && p.got >= p.total * .85; };
  // Going straight through, the reference at the end means you're finished. After the verse alone, there's time to say it
  const pause = t => { if (!session.flow) return whole(t) ? PAUSE.complete : q ? PAUSE.answering : PAUSE.reciting; const e = split(all(t), v); return e.heard && e.text ? e.right ? PAUSE.complete : PAUSE.talking : whole(t) ? PAUSE.reference : PAUSE.reciting; };
  listen(t => { $('squirebody').querySelector('.mic')?.classList.toggle('heard', !!t); }, t => {
    const c = whileReciting(t, text);
    if (c.command === 'hint') return hint(c.text);
    if (c.command === 'skip') { you('Skip.'); return next(); }
    if (c.command === 'stop') return finish('We can pick this up any time.', true);
    if (c.command === 'repeat') return q ? pose() : ask();
    if (REPLIES[c.command]) return speak(REPLIES[c.command](), recite);
    if (all(c.text)) return grade();
    if (session.nudged) return rest('I’ll wait here. Tap when you’re ready.');
    session.nudged = true; speak('Take your time. I’m listening.', recite);
  }, t => !t ? PAUSE.silent : whileReciting(t, text).command ? PAUSE.command : pause(t));
}
/* What you said, with the reference at the end taken off */
const split = (t, v) => endRef(t, v.data.ref, v.data.text, opts(v));
/* The words you're expected to begin with, so they're never taken for a command */
const verseWords = () => session.before ? '' : session.q ? session.q.rest || '' : verse().data.text;
const REPLIES = { progress: () => report(), meaning: () => 'I’ll leave that for you to explore. I’m here to help you memorize it.' };
/* How the last seven days went */
function report() {
  const all = app.verses().map(v => v.data), week = new Set([...Array(7)].map((_, i) => { const t = new Date(); t.setHours(12, 0, 0, 0); t.setDate(t.getDate() - i); return dayName(t); }));
  const days = new Set(all.flatMap(d => d.days || []).filter(d => week.has(d))).size, worked = all.filter(d => (d.days || []).some(t => week.has(t))).length, memorized = all.filter(known).length, ready = app.ready().length, { plural } = app;
  return `${days ? `You’ve practiced on ${days} of the last 7 days, with ${plural(worked, 'verse')}.` : 'You haven’t practiced in the last 7 days, and today is a good day to begin.'} ${memorized ? `You have ${memorized} memorized.` : 'Your first memorized verse is on its way.'} ${ready ? `${ready} ${ready === 1 ? 'is' : 'are'} ready to review.` : 'Nothing is waiting for review.'}`;
}
/* Hints build up: the theme, then the next word, then the first letter of every word.
   What you said before a hint is kept, so you can carry on from there */
function hint(said = heard()) {
  session.guesses.push(...ear?.guesses() || []);
  if (!hintsOn()) { session.before = `${session.before} ${said}`.trim(); return speak('We’re practicing without help for now. Take your time.', recite); }
  if (session.q) {
    const { hints } = session.q, h = hints[Math.min(session.hints++, hints.length - 1)];
    session.before = `${session.before} ${said}`.trim(); session.clue = h.show; session.helped = true; you('Hint, please.');
    return speak(h.say, recite);
  }
  const v = verse(), d = v.data;
  session.before = `${session.before} ${said}`.trim(); session.helped = true; you('Hint, please.');
  const p = place(d.text, session.before, opts(v)), begun = !!session.before && p.at > 0, themes = themesOf(d).map(t => t.toLowerCase());
  if (begun && !p.next) { hushAll(); return grade(); }   // nothing left to hint at
  if (!session.hints && !begun && themes.length) { session.hints = 1; return speak(themes.length === 1 ? `The theme is ${themes[0]}.` : `The themes are ${themes.slice(0, -1).join(', ')} and ${themes.at(-1)}.`, recite); }
  if (session.hints < 2) {
    const word = (p.next || d.text).split(/\s+/)[0].replace(/[^\p{L}\p{N}’'-]/gu, ''), which = begun ? 'next' : 'first';
    session.hints = 2; session.clue = `${begun ? 'Next' : 'First'} word: ${word}`;
    return speak(mayRead(d) ? `The ${which} word is “${word}”.` : `The ${which} word is on your screen.`, recite);
  }
  session.hints = 3; session.clue = firstLetters(d.text); speak('Here are the first letters. Carry on from where you were.', recite);
}
const heard = () => { if (!ear || session.speaking) return ''; const t = session.loud ? withoutEcho(ear.text(), session.loud) : ear.text(); return whileReciting(t, verseWords()).text; };

async function grade() {
  const me = ++turn, v = verse(), mine = ear, loud = session.loud; clearTimeout(timer); ear = null;
  const raw = await mine?.finish() || '';
  if (me !== turn || !session) return;
  let said = `${session.before} ${whileReciting(loud ? withoutEcho(raw, loud) : raw, verseWords()).text}`.trim(), q = session.q;
  session.before = '';
  if (!said) return speak('I didn’t catch any words. Let’s give it another go.', recite);
  if (q) {
    const { ok, near } = judge(q, said, v.data.also), again = q.answered; q.answered = true;
    if (!again) { session.asked++; if (ok) session.knew++; }
    session.clue = ''; session.result = { ok, said, mayCount: !ok && !again }; session.past = []; session.line = ''; session.micOff = false; session.missedCommand = '';
    return speak(ok ? line(session.helped ? 'helped' : 'knew') : `${near && q.kind === 'where' ? 'Right book!' : line('unsure')} ${q.answer}`, choose, 'answer');
  }
  said = bestGuess(said, [...session.guesses, ...mine?.guesses() || []], t => check(v.data.text, split(t, v).text, opts(v)).mistakes); session.guesses = [];
  const end = split(said, v), r = check(v.data.text, end.text, opts(v)), first = !session.first;
  session.clue = '';
  // Your first try at a verse is the one that's saved. A hint means it comes back tomorrow, as in the Out loud mode
  if (first) { session.first = { data: v.data, good: r.perfect && !session.helped }; session.done++; if (session.first.good) session.right++; }
  const memorized = first && await app.record(v.id, session.first.data, session.first.good), slips = r.total - r.right + r.extra;
  if (first) session?.log.push(session.first.log = { id: v.id, ref: v.data.ref, good: session.first.good, note: memorized ? 'Memorized now' : !r.perfect ? `${app.plural(slips, 'word')} to work on` : session.helped ? 'With a hint' : 'Word for word', memorized, ...(session.flow && { r, said, slips, end, before: session.first.data, helped: session.helped }) });
  if (me !== turn || !session) return;
  if (session.flow) { session.past = []; session.line = ''; return next(); }   // straight on, and you hear how it went at the end
  session.result = { r, said, first, mayCount: first && !r.perfect && !session.helped }; session.past = []; session.line = ''; session.micOff = false; session.missedCommand = '';
  speak(reaction(r, first, session.helped, memorized, first && slipped(session.first.data)), choose, 'result');
  viewed(v.data.src);
}
/* It misheard you. The try is saved again as a good one, from where the verse was before */
async function countIt() {
  if (!session.result.mayCount) return next();
  if (session.q) { session.result.mayCount = false; session.knew++; return next(); }
  const me = turn, log = session.first.log; session.result.mayCount = false; session.first.good = true; session.right++;
  log.memorized = await app.record(verse().id, session.first.data, true); log.good = true; log.note = log.memorized ? 'Memorized now' : 'Counted as right';
  if (me === turn && session) next();
}
/* The same, from the results at the end */
async function countLater(l) {
  if (l.good || !recap) return;
  const mine = recap; l.good = true; mine.right++; l.memorized = await app.record(l.id, l.before, true); l.note = l.memorized ? 'Memorized now' : 'Counted as right';
  if (mine === recap) { mine.line = ending(mine); draw(); }
}
function retry() { session.guesses = []; you('Let me try again.'); session.before = session.clue = ''; session.nudged = false; }

/* ---------- What Squire says. None of these contain a command, in case the microphone hears them ---------- */
const LINES = {
  memorized: ['Word for word, and that one is memorized now. Wonderful!', 'That’s it, you’ve got this one memorized!'],
  perfect: ['Word for word. Nicely done!', 'Every word, just right.', 'Perfect. That was lovely.', 'Spot on, start to finish.'],
  knew: ['That’s it!', 'Yes, that’s right.', 'You know it well.', 'Exactly right.'],
  unsure: ['Not quite.', 'Good try.'],
  helped: ['That’s right, with a little help.', 'You got there, with a little help.'],
  retried: ['There it is! All the words this time.', 'Yes! That was word for word.'],
  one: ['So close! Just one word slipped.', 'Almost perfect. One word got away.'],
  two: ['Close! Two words slipped.', 'Nearly all of it. Two words got away.'],
  few: ['You’ve got most of it. A few words slipped.', 'Getting there. Have a look at the marked words.'],
  many: ['Good effort. This one needs a little more time.', 'That’s a tough one. Have a look at it, and it will come.']
};
const said = {};
/* Takes turns, so you don't hear the same line twice in a row */
const line = kind => LINES[kind][said[kind] = ((said[kind] ?? Math.floor(Math.random() * 9)) + 1) % LINES[kind].length];
function reaction(r, first, helped, memorized, slip) {
  const slips = r.total - r.right + r.extra;
  if (r.perfect && first && !helped && !memorized && slip) return `This one was tricky ${slip}, and you just got every word!`;
  if (r.perfect) return line(memorized ? 'memorized' : helped ? 'helped' : first ? 'perfect' : 'retried');
  return line(slips === 1 ? 'one' : slips === 2 ? 'two' : r.right / r.total >= .7 ? 'few' : 'many');
}
/* After going straight through: the score, then what slipped in each verse, then any references */
function results(right, log) {
  const n = log.length, off = log.filter(l => !l.good), refs = log.filter(l => !l.end.right).map(l => l.ref);
  const each = l => l.r.perfect ? `You had a hint with ${l.ref}.` : l.r.right / l.r.total < .7 ? `${l.ref} needs a little more time.` : `In ${l.ref}, ${l.slips === 1 ? 'one word' : l.slips === 2 ? 'two words' : 'a few words'} slipped.`;
  return [right === n ? n === 1 ? 'You got it, word for word!' : `${n === 2 ? 'Both' : `All ${n}`} word for word. What a session!` : right ? `You got ${right} of ${n} word for word.` : 'Good work today. These come back tomorrow, and they’ll be easier.',
    ...off.slice(0, 4).map(each), off.length > 4 && 'The rest are on your screen.',
    refs.length && `I didn’t catch the right reference after ${refs.length > 3 ? `${refs.length} verses` : andList(refs)}.`].filter(Boolean).join(' ');
}
function ending({ done, right, list, asked, knew, log, flow }) {
  const got = log.filter(l => l.memorized).map(l => l.ref), extra = got.length ? ` ${got.length > 3 ? `${got.length} verses are` : `${andList(got)} ${got.length === 1 ? 'is' : 'are'}`} memorized now!` : '';
  if (!done) return knew === asked ? asked === 1 ? 'You got it. Well done!' : `All ${asked} right. You know your verses well!` : `You got ${knew} of ${asked}. Nice work.`;
  return (flow ? results(right, log) : score(done, right, list)) + extra;
}
function score(done, right, list) {
  if (list.length === 1) return right ? 'You got it. Well done!' : 'Good work. It comes back tomorrow, so it stays fresh.';
  return right === done && done > 1 ? `${done === 2 ? 'Both' : `All ${done}`} right. What a session!` : right ? `You got ${right} of ${done} on the first try. Good work today.` : 'Good work today. These come back tomorrow, and they’ll be easier.';
}

/* After a result, listens for what to do next */
function choose(tapped) {
  session.speaking = false; if (!autoListen() && tapped !== true) return quiet();
  session.micOff = false; clock(true); draw();
  const act = t => {
    const c = command(t), q = session.q, perfect = q || session.result.r.perfect;
    if (q && c === 'again') return pose();
    if (REPLIES[c]) return speak(REPLIES[c](), choose, session.state);
    if (c === 'again' || c === 'hint' && !perfect) { if (c === 'hint') { session.before = ''; return hint(''); } retry(); return speak(`${verse().data.ref}. Go ahead.`, recite); }
    if (c === 'count') return countIt();
    if (['next', 'skip', 'done'].includes(c)) return next();
    if (c === 'stop') return finish('We can pick this up any time.', true);
    if (c === 'repeat') return speak(session.line, choose, session.state);
    if (!t) return quiet();
    session.missedCommand = t; ear?.close(); ear = null; session.loud = ''; choose(true);
  };
  listen(null, act, t => !t ? PAUSE.silent : command(t) ? PAUSE.command : PAUSE.talking);
}

/* ---------- The screens ---------- */
function draw(line) {
  const { el, box, button, plural } = app, page = (...kids) => $('squirebody').replaceChildren(...kids.filter(Boolean)), v = session && verse();
  $('squireend').hidden = !session;
  $('squiresub').textContent = session ? session.q && !session.quick ? 'Quick question' : `${session.name} · ${session.at + 1} of ${session.list.length}` : 'Your study partner';
  const state = session?.state || (recap ? 'summary' : 'idle');
  $('squirebody').className = `wrap squire ${state}`;
  const wave = small => { const e = box(small ? `orb small${session?.speaking ? '' : ' still'}` : 'orb'); e.append(...Array.from({ length: 6 }, () => el('i'))); e.ariaHidden = 'true'; return e; };
  const mic = () => { const e = box('orb mic on'); e.innerHTML = MIC; e.ariaHidden = 'true'; return e; };
  // Read out by a screen reader only when Squire isn't already saying it
  const caption = (label, text, more) => { const e = box('caption', el('p', label, 'kicker'), el('p', text, 'line'), more); if (state !== 'talk') e.setAttribute('role', 'status'); return e; };
  if (!session) {
    const all = app.verses(), ready = app.ready();
    if (!canTalk) return page(wave(), caption('Squire', 'I can’t listen in this browser.'), box('stack', el('p', 'Open Sword in Chrome to practice with Squire.', 'center'), button('Practice without Squire', 'main wide', () => app.go('today'))));
    if (picking) return drawPicker(all);
    if (recap) return page(...summary(wave(true)));
    const text = line || (!all.length ? 'Add a verse, and I’ll help you learn it.' : ready.length ? `You have ${plural(ready.length, 'verse')} ready today. Shall we?` : 'You’re all caught up. Want some extra practice?');
    const choose = what => () => { picking = what; draw(); scrollTo(0, 0); };
    return page(wave(), caption('Squire', text), box('stack', ...(!all.length ? [button('Add a verse', 'main wide', () => app.go('add'))] : [
      ready.length && button('Start today’s verses', 'main wide', () => start('Today’s verses', ready)),
      box('two', button('A playlist', ready.length ? '' : 'main', choose('lists')), button('One verse', ready.length ? '' : 'main', choose('verses'))), box('two', all.length > 2 && button('Quick quiz', '', startQuick), button('My progress', '', () => { const t = report(); draw(t); say(t); }))].filter(Boolean)),
      all.length ? el('p', 'Squire talks out loud and uses your microphone, with internet.', 'hint center') : ''));
  }
  const past = box('past', ...session.past.slice(-2).map(([who, text]) => el('p', `${who}: ${text}`, who === 'You' ? 'mine' : '')));
  if (state === 'problem') return page(past, wave(), caption('Squire', session.problem), box('stack', button('Try again', 'main wide', () => session.then()), button('Practice without Squire', 'wide', () => { const left = session.list.slice(session.at).map(find).filter(Boolean); finish(); app.begin(left); })));
  if (state === 'rest') return page(past, wave(), caption('Squire', session.why || 'Paused. Ready when you are.'), box('stack', button('Keep going', 'main wide', () => session.then())));
  const q = session.q, quote = q?.show && el('p', `“${q.show}”`, 'verse'), cite = q?.show && button('Copyright notices', 'link cite');
  if (state === 'talk') {
    const orb = button('', 'orb', cutIn); orb.append(...wave().children); orb.ariaLabel = 'Interrupt Squire';
    return page(past, orb, caption('Squire is speaking', session.line, box('stack', q?.show && !session.line.includes(q.show) && quote, el('p', 'Tap the circle to jump in.', 'sub'))), box('two', hintsOn() && button('Hint', '', () => hint('')), button('Skip', '', () => { you('Skip.'); next(); })), cite);
  }
  if (state === 'ready') {
    const orb = button('', 'orb mic', () => { session.loud = ''; recite(true); }); orb.innerHTML = MIC; orb.ariaLabel = 'Start listening';
    return page(past, orb, caption('Your turn', q ? q.title : v.data.ref, box('stack', quote, session.clue && el('p', session.clue, q || session.hints < 3 ? 'clue' : 'verse letters'), el('p', 'Tap the circle when you’re ready to talk.', 'sub'))), box('two', hintsOn() && button('Hint', '', () => hint('')), button('Skip', '', () => { you('Skip.'); next(); })), cite);
  }
  if (state === 'listen' && q) return page(past, mic(), caption('Listening', q.title, box('stack', quote, session.clue && el('p', session.clue, 'clue'))), box('two', hintsOn() && button('Hint', '', () => hint()), button('Done', 'main', e => { e.currentTarget.disabled = true; grade(); })), cite);
  if (state === 'listen') return page(past, mic(), caption('Listening', v.data.ref, session.clue ? el('p', session.clue, session.hints === 3 ? 'verse letters' : 'clue') : el('p', session.flow ? 'Say the verse, then its reference.' : 'Your words stay hidden until you finish.', 'sub')), box('two', hintsOn() && button('Hint', '', () => hint()), button('Done', 'main', e => { e.currentTarget.disabled = true; grade(); })));
  if (state === 'answer') return page(...answered(v));
  const { r, said, first, mayCount } = session.result, again = () => { retry(); hushAll(); recite(true); };
  const onward = session.at + 1 < session.list.length ? 'Next verse' : 'Finish';
  const top = box('reaction', wave(true), el('p', session.line, 'line'));
  page(top, marked(v, r, said),
    r.perfect ? button(onward, 'main wide', next) : box('two', button('Try again', 'main', again), button(onward, '', next)),
    mayCount && button('It misheard me, count it anyway', 'link', countIt), el('p', `${first ? 'Saved.' : 'Your first try is the one that’s saved.'} Next review: ${app.when(v.data)}.`, 'hint center'), ...ears(), button('Copyright notices', 'link cite'));
}
/* A verse with what you missed marked in it */
function marked(v, r, said, ...more) {
  const { el, box, plural } = app, text = el('p', '', 'verse');
  for (const p of r.pieces) text.append(p.kind === 'ok' ? p.show : el('span', p.kind === 'extra' ? p.said : p.show, p.kind === 'extra' ? 's-extra' : 's-missed'), ' ');
  return box('card', box('split', el('h2', v.data.ref), el('span', `${r.right} of ${plural(r.total, 'word')}`, 'note')), el('p', v.data.version, 'sub'), text,
    !r.perfect && box('key', el('span', 'Missed', 'k-missed'), el('span', 'Extra word', 'k-extra')), !r.perfect && el('p', `You said: “${said}”`, 'note'), ...more);
}
/* Whether it's listening for what to do next */
function ears() {
  const { el, button } = app, p = el('p', session.speaking ? '' : session.micOff ? 'The microphone is off.' : `${session.missedCommand ? `I heard “${session.missedCommand}”.` : 'Listening.'} Say “try again”, “next” or “stop”.`, 'hint center'); p.setAttribute('role', 'status');
  return [p, session.micOff && button('Turn the microphone on', 'link', () => { hushAll(); session.loud = ''; awake(true); choose(true); })];
}
const still = () => { const e = app.box('orb small still'); e.append(...Array.from({ length: 6 }, () => app.el('i'))); e.ariaHidden = 'true'; return e; };
/* The answer to a quick question */
function answered(v) {
  const { el, box, button } = app, q = session.q, { ok, said, mayCount } = session.result, orb = still(); if (session.speaking) orb.classList.remove('still');
  const card = box('card', el('p', ok ? 'Right' : 'The answer', 'kicker'));
  if (q.kind === 'theme') card.append(el('h2', q.theme), el('p', q.refs.length > 6 ? `${q.refs.slice(0, 6).join(', ')} and ${q.refs.length - 6} more` : andList(q.refs)));
  else { const text = el('p', '', 'verse'); text.append(q.parts[0], ' ', el('strong', q.parts[1]), ' ', q.parts[2]); card.append(el('h2', v.data.ref), el('p', v.data.version, 'sub'), text); }
  if (!ok) card.append(el('p', `You said: “${said}”`, 'note'));
  return [box('reaction', orb, el('p', session.line, 'line')), card, button(session.at + 1 < session.list.length ? 'Next' : 'Finish', 'main wide', next),
    mayCount && button('It misheard me, count it anyway', 'link', countIt), ...ears(), button('Copyright notices', 'link cite')];
}
/* What you did together, after the last verse */
function summary(orb) {
  const { el, box, button } = app, { log, done, asked, knew, line, left, name, quick, at, flow } = recap, rows = el('ul', '', 'rows sums'), missed = [...new Set(log.filter(l => !l.good).map(l => l.id))].map(find).filter(Boolean);
  const top = box('reaction', orb, el('p', line, 'line')); orb.classList.add('still'); top.setAttribute('role', 'status');
  rows.append(...log.map(l => { const li = el('li'); li.append(el('strong', l.ref), el('span', l.note + (!flow || l.end.right ? '' : l.end.heard ? `, but I heard “${l.end.heard}”` : ', no reference'), l.good ? 'good' : 'note')); return li; }));
  const slipped = flow ? log.filter(l => !l.good && !l.r.perfect && find(l.id)).map(l => marked(find(l.id), l.r, l.said, !l.helped && button('It misheard me, count it anyway', 'link', () => countLater(l)))) : [];
  return [top, done > 0 && asked > 0 && el('p', `${knew} of ${asked} quick questions right`, 'sub'), log.length && rows, ...slipped,
    missed.length && button(`Practice ${missed.length === 1 ? 'the one' : `the ${missed.length}`} that slipped`, 'main wide', () => start('One more time', missed)),
    left.length && button('Keep going', missed.length ? 'wide' : 'main wide', () => { const more = left.map((id, i) => [find(id), quick?.[at + i]]).filter(([v]) => v); more.length ? start(name, more.map(m => m[0]), quick && more.map(m => m[1])) : (recap = null, draw()); }),
    button('Back to Squire', missed.length || left.length ? 'wide' : 'main wide', () => { voice.hush(); recap = null; draw(); scrollTo(0, 0); }), slipped.length && button('Copyright notices', 'link cite')];
}
/* Choosing a playlist or a verse */
function drawPicker(all) {
  const { el, box, button, plural } = app, one = picking === 'verses', rows = el('ul', '', 'rows'), none = el('p', '', 'sub'), search = el('input'), label = el('label', 'Find a verse');
  const row = (name, note, click) => { const li = el('li'), b = button('', '', click), words = el('span', '', 'words'); words.append(el('strong', name), el('span', note, 'note')); b.append(words); li.append(b); return li; };
  const lists = one ? [] : app.playlists().filter(l => l.verses.length);
  const fill = () => {
    const q = search.value.toLowerCase().split(/\s+/).filter(Boolean), hits = all.filter(({ data: d }) => q.every(w => `${d.ref} ${d.version} ${d.text}`.toLowerCase().includes(w)));
    rows.replaceChildren(...(one ? hits.map(v => row(v.data.ref, `${v.data.version} · next review ${app.when(v.data)}`, () => start('One verse', [v]))) : lists.map(l => row(l.name, plural(l.verses.length, 'verse'), () => start(l.name, l.verses)))));
    none.textContent = one ? 'No verses match that search.' : 'You don’t have any playlists yet. They fill in by themselves when your verses have themes.'; none.hidden = !!rows.children.length;
  };
  search.type = 'search'; search.id = label.htmlFor = 'squirefind'; search.placeholder = 'Reference or any words'; search.autocomplete = 'off'; search.oninput = fill; fill();
  $('squirebody').className = 'wrap squire picking';
  $('squirebody').replaceChildren(...[box('split mid', el('h2', one ? 'Which verse?' : 'Which playlist?'), button('Back', '', () => { picking = ''; draw(); })), one && box('', label, search), none, rows].filter(Boolean));
}
