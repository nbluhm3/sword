// Squire's ears: keeps the microphone open through pauses, and understands short commands without any AI.
import { guessesIn } from './match.js';
const Listener = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canTalk = !!Listener;

const plain = s => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

/* ---------- Commands ---------- */
const COMMANDS = {
  repeat: /^(say|repeat) (that|it)( again)?$|^(repeat|pardon|what was that|what did you say)$/,
  hint: /^((can|could|may) i (have|get) |give me |i need |i want )?(a |another )?hint$|^(i need help|help me|i'm stuck|i am stuck)$/,
  again: /^(let me |i want to |can i )?(try|do) (it |that |this )?(one )?(again|once more|one more time)$|^(again|once more|one more time)$/,
  count: /^(no )?(it|you) (misheard|mis heard)( me)?( count it( anyway)?)?$|^count it( anyway)?$|^i said it right$/,
  next: /^(next|continue|go on|keep going|move on)( one| verse)?$|^next one$/,
  skip: /^(skip|pass)( it| this| that)?( one| verse)?$/,
  stop: /^(stop|quit|end|pause)( it| now| here| squire| (the |this )?session)?$|^(let's|i want to|can we) (stop|quit|end|pause)( now| here)?$/,
  done: /^(i'm|i am|im) (done|finished)$|^done$/,
  progress: /^how am i doing( this week| today| so far)?$|^(what's |what is |how's |how is )?my progress( this week)?$/,
  meaning: /^(what does|what's|explain|tell me about) (this|that|it|the)( verse)?( mean| meaning| about)?$|^who wrote (this|that|it)( verse)?$/
};
const DONE = /\s*\b(i'?m|i am) (done|finished)$/, HINT = /\s*\b(give me |i need |can i have |can i get )?(a |another )?hint$/;
const polite = s => plain(s).replace(/^(okay|ok|um|uh|hey|please|squire|yes|yeah)( squire)? (?=.)/, '').replace(/ (please|squire|thanks|thank you)$/, '').replace(/ (please|squire)$/, '');

/* What a short phrase means, or '' */
export function command(text) { const t = polite(text); return Object.keys(COMMANDS).find(k => COMMANDS[k].test(t)) || ''; }
/* While reciting, words that begin the verse are the verse, not a command. "Hint" and "I'm done" also work at the end */
export function whileReciting(text, verse) {
  const t = plain(text), v = plain(verse), whole = t && !(v + ' ').startsWith(t + ' ') ? command(text) : '';
  if (['hint', 'skip', 'next', 'stop', 'done', 'repeat', 'progress', 'meaning'].includes(whole)) return { command: whole === 'next' ? 'skip' : whole, text: '' };
  for (const [name, end] of [['done', DONE], ['hint', HINT]]) if (end.test(polite(text)) && !end.test(v)) return { command: name, text: polite(text).replace(end, '') };
  return { command: '', text };
}

/* ---------- Telling your voice from Squire's own ---------- */
const NUMBER = /^(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(thir|four|fif|six|seven|eigh|nine)teen|(twen|thir|for|fif|six|seven|eigh|nine)ty|first|second|third)$/;
const words = s => s.split(/\s+/).map(w => [w, plain(w).replace(/ /g, '')]).filter(([, p]) => p);
/* Takes Squire's line off the front of what was heard. It needs three words in order, so real words aren't lost */
export function withoutEcho(heard, line) {
  const h = words(heard), l = words(line).map(w => w[1]), digits = l.some(w => NUMBER.test(w));
  let at = 0, hits = 0, cut = 0, wrong = 0;
  for (let i = 0; i < h.length && wrong < 2; i++) {
    const w = h[i][1], j = l.indexOf(w, at);
    if (j >= 0 && (!hits || j - at <= 3)) { at = j + 1; hits++; cut = i + 1; wrong = 0; }
    else if (digits && NUMBER.test(w) && hits && at < l.length) { cut = i + 1; wrong = 0; }
    else wrong++;
  }
  return hits >= 3 ? h.slice(cut).map(w => w[0]).join(' ') : heard;
}
/* A few words that could all be Squire's. If they're yours, more will follow */
export function echoed(heard, line) { const h = words(heard), l = words(line).map(w => w[1]); return h.length < 4 && h.every(([, w]) => l.includes(w)); }
/* Is this you talking over Squire? A command, or three words Squire isn't saying */
export function interrupts(heard, line) {
  const rest = withoutEcho(heard, line), l = new Set(words(line).map(w => w[1])), yours = words(rest).filter(([, w]) => !l.has(w) && !NUMBER.test(w));
  return yours.length >= 3 || yours.length > 0 && !!command(rest);
}

/* ---------- The microphone ---------- */
// onText(everything heard so far) runs as you speak. onTrouble(code) runs once if listening can't go on.
// Phones stop listening after a pause, so this quietly starts again until close() or finish().
export function openEar({ onText, onTrouble }) {
  let said = '', now = '', guesses = [], latest = [], open = true, rec, quick = 0, again, ended;
  const text = () => (said + ' ' + now).trim();
  const over = () => { open = false; clearTimeout(again); ended?.(text()); ended = null; };
  function boot() {
    if (!open || ended) return;
    const mine = rec = new Listener(), began = Date.now(); let trouble;
    mine.lang = 'en-US'; mine.interimResults = true; mine.continuous = false; mine.maxAlternatives = 5;
    mine.onresult = e => { if (mine !== rec || !open) return; now = [...e.results].map(r => r[0].transcript).join(' '); latest = guessesIn(e.results); quick = 0; onText(text()); };
    mine.onerror = e => { if (!['no-speech', 'aborted'].includes(e.error)) trouble = e.error; };
    mine.onend = () => {
      if (mine !== rec) return;
      mine.onend = mine.onresult = null; said = text(); now = ''; guesses.push(...latest); latest = [];
      if (!open || ended) return over();
      quick = Date.now() - began < 400 ? quick + 1 : 0;
      if (trouble || quick > 8) { over(); return onTrouble(trouble || 'stopped'); }
      again = setTimeout(boot, quick ? 400 : 60);
    };
    try { mine.start(); } catch (e) { open = false; again = setTimeout(() => onTrouble(e.message), 0); }
  }
  boot();
  return {
    text, guesses: () => [...guesses, ...latest],   // what else the phone thought it might be
    close() { open = false; clearTimeout(again); ended = null; try { rec?.abort(); } catch {} },
    // Waits for the last words to arrive, but never more than three seconds, since some phones don't say they stopped
    finish: () => new Promise(done => {
      if (!open) return done(text());
      const timer = setTimeout(over, 3000); ended = t => { clearTimeout(timer); done(t); };
      const waiting = !rec?.onend; clearTimeout(again);
      if (waiting) return over();
      try { rec.stop(); } catch { over(); }
    })
  };
}
