// The quiz partner: speaks out loud, and listens while you recite.
import { guessesIn } from './match.js';
const Listener = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = !!Listener;
const wait = ms => new Promise(r => setTimeout(r, ms));
let current;   // the listening in progress, if any

let speaking = 0;   // each new sentence, or hush(), makes older ones stop
// voice: which one to use, by its ID. rate: how fast, where .95 is normal
export async function say(text, { voice = '', rate = .95 } = {}) {
  const me = ++speaking;
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  // Long passages are spoken in short pieces, because some browsers go quiet partway through
  for (const part of text.match(/[^.;:!?]+[.;:!?”"’']*\s*/g) || [text]) {
    if (me !== speaking) return;
    await new Promise(done => {
      const u = new SpeechSynthesisUtterance(part);
      const v = voices().find(v => v.voiceURI === voice) || best();
      u.lang = v?.lang.replace('_', '-') || 'en-US'; if (v) u.voice = v; u.rate = rate;
      const timer = setTimeout(done, 3000 + part.length * 130 * .95 / rate);   // in case the end is never reported
      u.onend = u.onerror = () => { clearTimeout(timer); done(); };
      speechSynthesis.speak(u);
    });
  }
}
export function hush() { speaking++; window.speechSynthesis?.cancel(); current?.cancel(); }

// The English voices on this device. Some browsers need a moment before they list any
export const voices = () => (window.speechSynthesis?.getVoices() || []).filter(v => /^en\b/i.test(v.lang.replace('_', '-')));
// A clearly better voice, when the device says it has one. Otherwise the device decides
const best = () => voices().find(v => /^en.US/i.test(v.lang) && /natural|neural|premium|enhanced/i.test(v.name));

// Hears one word or short phrase, for filling in a blank
export function hear() {
  return new Promise((done, fail) => {
    const rec = new Listener(); rec.lang = 'en-US';
    let text = '', problem;
    current = { cancel() { rec.abort(); } };
    rec.onresult = e => text = e.results[0][0].transcript;
    rec.onerror = e => { if (!['no-speech', 'aborted'].includes(e.error)) problem = e.error; };
    rec.onend = () => problem ? fail(new Error(problem)) : done(text.trim());
    try { rec.start(); } catch (e) { fail(e); }
  });
}

// Listens until you press Done or reach the end of the verse. Pauses are fine: it quietly starts listening again.
// onWords(text) is called as you speak. finished(text) says whether the verse is complete.
export function listen({ onWords, finished, onHint }) {
  let said = '', now = '', guesses = [], latest = [], stop = false, cancelled = false, rec, settle;
  const text = () => (said + ' ' + now).trim();
  const halt = () => { const ending = rec; try { ending?.stop(); } catch {} setTimeout(() => ending?.onend?.(), 3000); };   // some phones never say they stopped
  const end = () => { stop = true; halt(); };
  const control = current = { guesses, done: end, cancel() { cancelled = true; stop = true; try { rec?.abort(); } catch {} }, hint: () => { control.wantsHint = true; halt(); } };
  const once = () => new Promise((done, fail) => {
    rec = new Listener(); rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 5;
    let problem;
    rec.onresult = e => {
      now = [...e.results].map(r => r[0].transcript).join(' '); latest = guessesIn(e.results);
      if (/\bhint( please)?\W*$/i.test(now)) { now = now.replace(/\W*\b(give me a |a )?hint( please)?\W*$/i, ''); control.wantsHint = true; rec.onresult = null; rec.stop(); }
      else if (/\b(i'?m|i am) (done|finished)\W*$/i.test(now)) { now = now.replace(/\W*\b(i'?m|i am) (done|finished)\W*$/i, ''); stop = true; rec.onresult = null; rec.stop(); }
      onWords(text());
      clearTimeout(settle);
      if (finished(text())) settle = setTimeout(end, 900);
    };
    rec.onerror = e => { if (!['no-speech', 'aborted'].includes(e.error)) problem = e.error; };
    rec.onend = () => { rec.onend = rec.onresult = null; clearTimeout(settle); const heard = !!now.trim(); said = text(); now = ''; guesses.push(...latest); latest = []; problem ? fail(new Error(problem)) : done(heard); };
    try { rec.start(); } catch (e) { fail(e); }
  });
  control.result = (async () => {
    let last = Date.now(), lock;   // lock keeps the screen on
    navigator.wakeLock?.request('screen').then(l => stop ? l.release() : lock = l).catch(() => {});
    try {
    while (!stop) {
      const began = Date.now(), heard = await once();
      if (control.wantsHint && !stop) { control.wantsHint = false; await onHint(said); last = Date.now(); continue; }
      if (heard && finished(said)) break;   // the phone stopped by itself, right after the last word
      if (heard) last = Date.now();
      if (Date.now() - last > 60000) break;   // a whole minute of silence
      if (Date.now() - began < 400) await wait(400);
    }
    } finally { stop = true; lock?.release().catch(() => {}); }
    return cancelled ? null : said;
  })().finally(() => { if (current === control) current = null; });
  return control;
}
