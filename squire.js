// Squire, the voice companion. It speaks, listens, takes turns and understands short commands.
// It doesn't save results or give real hints yet. Those come with the next part.
import { check, place } from './match.js';
import { spoken } from './words.js';
import { viewed } from './lookup.js';
import * as voice from './voice.js';
import { canTalk, openEar, command, whileReciting, withoutEcho, echoed, interrupts } from './talk.js';

const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.500 6.500 0 0 0 13 0M12 18v3"/></svg>';
// How long a silence ends your turn. Reciting gets much longer, because remembering takes time
const PAUSE = { command: 700, complete: 1300, talking: 2000, reciting: 10000, silent: 25000 };
let app, session = null, onScreen = false, turn = 0, ear, timer, lock;   // turn: changes whenever Squire moves on, so older steps stop
const $ = id => document.getElementById(id);
export const interrupting = () => app.memory('interrupt') !== 'no';

export function setupSquire(tools) {
  app = tools; draw();
  $('squireend').onclick = () => finish('We can pick this up any time.');
  $('interrupt').checked = interrupting(); $('interrupt').onchange = () => app.memory('interrupt', $('interrupt').checked ? 'yes' : 'no');
  // Never keeps listening behind another screen
  document.addEventListener('visibilitychange', () => { if (document.hidden) rest(); });
  $('squirebody').addEventListener('click', e => { if (e.target.closest('.cite')) quiet(); });
}
export function squireShown(on) {
  if (on === onScreen) return;
  onScreen = on; if (!app) return;
  on ? draw() : rest();
}
/* Your verses changed. Carry on, unless the current one is gone */
export function squireVerses() {
  if (!session) return draw();
  if (verse()) return;
  session.list = session.list.filter(find);
  if (session.at >= session.list.length) return finish('That’s everything for now.');
  onScreen && !document.hidden && session.state !== 'rest' ? ask() : (session.then = ask, session.state = 'rest', draw());
}
const find = id => app.verses().find(v => v.id === id);
const verse = () => find(session.list[session.at]);
const opts = v => ({ aloud: true, ref: v.data.ref, also: v.data.also || [] });

/* ---------- Taking turns ---------- */
function hushAll() { turn++; clearTimeout(timer); ear?.close(); ear = null; voice.hush(); }
function awake(on) {   // keeps the screen on while you talk together
  if (!on) { lock?.then(l => l?.release()).catch(() => {}); lock = null; }
  else lock ||= navigator.wakeLock?.request('screen').catch(() => null);
}
const keepLine = () => { if (session.line) session.past.push(['Squire', session.line]); session.line = ''; };
const you = text => { keepLine(); session.past.push(['You', text]); };
function to(state) { session.state = state; draw(); scrollTo(0, 0); }

/* Says one line, then calls after(). The microphone may already be open so you can talk over it */
async function speak(line, after, state = 'talk') {
  hushAll(); keepLine(); awake(true);
  const me = turn, loud = session.loud = line.replace(verse()?.data.ref || '\n', r => spoken(r)), began = Date.now();
  session.line = line; session.after = after; session.speaking = true; to(state);
  if (interrupting() && !session.oneAtATime) ear = openEar({ onText: t => { if (me === turn && session.speaking && interrupts(t, loud)) cutIn(); else if (me === turn && !session.speaking) session.onText?.(t); }, onTrouble: code => { if (me !== turn) return; ear = null; if (!session.speaking) session.onTrouble?.(code); } });
  const withEar = !!ear;
  await voice.say(loud);
  if (me !== turn || !session.speaking) return;
  // If the open microphone seems to choke the voice, take strict turns for the rest of this session
  if (withEar && Date.now() - began > 4000 + loud.length * 150) session.oneAtATime = true;
  session.speaking = false; after();
}
/* You talked over Squire, or tapped the circle */
function cutIn() {
  if (!session?.speaking) return;
  session.speaking = false; voice.hush(); session.after();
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
function resume() { session.problem = ''; session.heardYou ? recite() : ask(); }
/* Stops talking and listening, and waits for a tap */
function rest(line) {
  if (!session || session.state === 'rest' || session.state === 'problem') return;
  if (session.state === 'result') return quiet();
  hushAll(); awake(false); session.line = ''; session.why = line || 'Paused. Ready when you are.'; session.then = resume; to('rest');
}
/* On the result screen: the microphone goes off, and the buttons stay */
function quiet() { if (session?.state !== 'result') return; hushAll(); awake(false); session.speaking = false; session.micOff = true; draw(); }

/* ---------- A session ---------- */
function start(name, list) {
  session = { name, list: list.map(v => v.id), at: 0, past: [], line: '', before: '' };
  if (navigator.onLine === false) return trouble('network');
  ask();
}
function ask() { const v = verse(); session.before = ''; session.heardYou = session.nudged = false; speak(`${session.at ? 'Here’s another' : 'Let’s start with this one'}. ${v.data.ref}. Whenever you’re ready.`, recite); }
function next() { session.at++; session.at < session.list.length ? ask() : finish('That’s all of them. Good work today.', true); }
function finish(line, aloud) { hushAll(); awake(false); session = null; draw(line); scrollTo(0, 0); if (aloud && onScreen) voice.say(line); }

function recite() {
  keepLine(); session.heardYou = true; session.speaking = false; to('listen');
  const v = verse(), all = t => `${session.before} ${t}`.trim();
  const whole = t => { const p = place(v.data.text, all(t), opts(v)); return p.at === p.total && p.got >= p.total * .85; };
  listen(t => { $('squirebody').querySelector('.mic')?.classList.toggle('heard', !!t); }, t => {
    const c = whileReciting(t, session.before ? '' : v.data.text);
    if (c.command === 'hint') return hint(c.text);
    if (c.command === 'skip') { you('Skip.'); return next(); }
    if (c.command === 'stop') return finish('We can pick this up any time.', true);
    if (c.command === 'repeat') return ask();
    if (all(c.text)) return grade();
    if (session.nudged) return rest('I’ll wait here. Tap when you’re ready.');
    session.nudged = true; speak('Take your time. I’m listening.', recite);
  }, t => !t ? PAUSE.silent : whileReciting(t, session.before ? '' : v.data.text).command ? PAUSE.command : whole(t) ? PAUSE.complete : PAUSE.reciting);
}
/* What you said before a hint is kept, so you can carry on from there */
function hint(said = heard()) { session.before = `${session.before} ${said}`.trim(); you('Hint, please.'); speak('I can’t give real ones just yet. Carry on from where you were.', recite); }
const heard = () => { if (!ear || session.speaking) return ''; const v = verse(), t = session.loud ? withoutEcho(ear.text(), session.loud) : ear.text(); return whileReciting(t, session.before ? '' : v.data.text).text; };

async function grade() {
  const me = ++turn, v = verse(), mine = ear, loud = session.loud; clearTimeout(timer); ear = null;
  const raw = await mine?.finish() || '';
  if (me !== turn || !session) return;
  const said = `${session.before} ${whileReciting(loud ? withoutEcho(raw, loud) : raw, session.before ? '' : v.data.text).text}`.trim();
  session.before = '';
  if (!said) return speak('I didn’t catch any words. Let’s give it another go.', recite);
  const r = check(v.data.text, said, opts(v)), slips = r.total - r.right + r.extra;
  session.result = { r, said }; session.past = []; session.line = ''; session.micOff = false; session.missedCommand = '';
  speak(r.perfect ? 'Word for word. Nicely done!' : slips === 1 ? 'So close! Just one word slipped.' : slips === 2 ? 'Close! Two words slipped.' : r.right / r.total >= .7 ? 'Nearly there. A few words slipped.' : 'Good effort. This one needs a little more work.', choose, 'result');
  viewed(v.data.src);
}
/* After a result, listens for what to do next */
function choose() {
  session.speaking = false; session.micOff = false; draw();
  const act = t => {
    const c = command(t), perfect = session.result.r.perfect;
    if (c === 'again' || c === 'hint' && !perfect) { you(c === 'hint' ? 'Hint, please.' : 'Let me try again.'); session.nudged = false; if (c === 'hint') return hint(''); return speak(`${verse().data.ref}. Go ahead.`, recite); }
    if (['next', 'skip', 'count', 'done'].includes(c)) return next();
    if (c === 'stop') return finish('We can pick this up any time.', true);
    if (c === 'repeat') return speak(session.line, choose, 'result');
    if (!t) return quiet();
    session.missedCommand = t; ear?.close(); ear = null; session.loud = ''; choose();
  };
  listen(null, act, t => !t ? PAUSE.silent : command(t) ? PAUSE.command : PAUSE.talking);
}

/* ---------- The screens ---------- */
function draw(line) {
  const { el, box, button, plural } = app, page = (...kids) => $('squirebody').replaceChildren(...kids.filter(Boolean)), v = session && verse();
  $('squireend').hidden = !session;
  $('squiresub').textContent = session ? `${session.name} · ${session.at + 1} of ${session.list.length}` : 'Your study partner';
  const state = session?.state || 'idle';
  $('squirebody').className = `wrap squire ${state}`;
  const wave = small => { const e = box(small ? `orb small${session?.speaking ? '' : ' still'}` : 'orb'); e.append(...Array.from({ length: 6 }, () => el('i'))); e.ariaHidden = 'true'; return e; };
  const mic = () => { const e = box('orb mic on'); e.innerHTML = MIC; e.ariaHidden = 'true'; return e; };
  // Read out by a screen reader only when Squire isn't already saying it
  const caption = (label, text, more) => { const e = box('caption', el('p', label, 'kicker'), el('p', text, 'line'), more); if (state !== 'talk') e.setAttribute('role', 'status'); return e; };
  const note = el('p', 'Preview: Squire can talk and listen now, but results aren’t saved yet.', 'hint center');
  if (!session) {
    const all = app.verses(), ready = app.ready();
    if (!canTalk) return page(wave(), caption('Squire', 'I can’t listen in this browser.'), box('stack', el('p', 'Open Sword in Chrome to practice with Squire.', 'center'), button('Practice without Squire', 'main wide', () => app.go('today'))));
    const text = line || (!all.length ? 'Add a verse, and I’ll help you learn it.' : ready.length ? `You have ${plural(ready.length, 'verse')} ready today. Shall we?` : 'You’re all caught up. Want some extra practice?');
    return page(wave(), caption('Squire', text), box('stack', !all.length ? button('Add a verse', 'main wide', () => app.go('add')) : ready.length ? button('Start today’s verses', 'main wide', () => start('Today’s verses', ready)) : button('Practice a few', 'main wide', () => start('Extra practice', all.slice(0, 5))), all.length && el('p', 'Squire talks out loud and uses your microphone, with internet.', 'hint center'), note));
  }
  const past = box('past', ...session.past.slice(-2).map(([who, text]) => el('p', `${who}: ${text}`, who === 'You' ? 'mine' : '')));
  if (state === 'problem') return page(past, wave(), caption('Squire', session.problem), box('stack', button('Try again', 'main wide', () => session.then()), button('Practice without Squire', 'wide', () => { const left = session.list.slice(session.at).map(find).filter(Boolean); finish(); app.begin(left); })));
  if (state === 'rest') return page(past, wave(), caption('Squire', session.why || 'Paused. Ready when you are.'), box('stack', button('Keep going', 'main wide', () => session.then())));
  if (state === 'talk') {
    const orb = button('', 'orb', cutIn); orb.append(...wave().children); orb.ariaLabel = 'Interrupt Squire';
    return page(past, orb, caption('Squire is speaking', session.line, el('p', 'Tap the circle to jump in.', 'sub')), box('two', button('Hint', '', () => hint('')), button('Skip', '', () => { you('Skip.'); next(); })));
  }
  if (state === 'listen') return page(past, mic(), caption('Listening', v.data.ref, el('p', 'Your words stay hidden until you finish.', 'sub')), box('two', button('Hint', '', () => hint()), button('Done', 'main', e => { e.currentTarget.disabled = true; grade(); })));
  const { r, said } = session.result, text = el('p', '', 'verse'), again = () => { you('Let me try again.'); session.before = ''; session.nudged = false; hushAll(); recite(); };
  for (const p of r.pieces) text.append(p.kind === 'ok' ? p.show : el('span', p.kind === 'extra' ? p.said : p.show, p.kind === 'extra' ? 's-extra' : 's-missed'), ' ');
  const key = box('key', el('span', 'Missed', 'k-missed'), el('span', 'Extra word', 'k-extra')), head = box('split', el('h2', v.data.ref), el('span', `${r.right} of ${plural(r.total, 'word')}`, 'note'));
  const reaction = box('reaction', wave(true), el('p', session.line, 'line'));
  const ears = el('p', session.speaking ? '' : session.micOff ? 'The microphone is off.' : session.missedCommand ? `I heard “${session.missedCommand}”. Say “try again”, “next” or “stop”.` : 'Listening. Say “try again”, “next” or “stop”.', 'hint center'); ears.setAttribute('role', 'status');
  page(reaction, box('card', head, el('p', v.data.version, 'sub'), text, !r.perfect && key, !r.perfect && el('p', `You said: “${said}”`, 'note')),
    r.perfect ? button('Next verse', 'main wide', next) : box('two', button('Try again', 'main', again), button('Next verse', '', next)),
    !r.perfect && button('It misheard me, count it anyway', 'link', next), ears, session.micOff && button('Turn the microphone back on', 'link', () => { hushAll(); session.loud = ''; awake(true); choose(); }), note, button('Copyright notices', 'link cite'));
}
