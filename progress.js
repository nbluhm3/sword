// How well each verse is known, and when it comes back.
const WAITS = [1, 2, 4, 7, 14, 30];   // days until the next review, one step further each time it goes well
export const STEPS = ['New', 'Familiar', 'Memorized'];

const pad = n => String(n).padStart(2, '0');
export const dayName = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const inDays = (n, now) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); };

// wait: the current wait in days. wins: days with a fully correct recall. winDay: the latest of those. mem: memorized
export function progress(d) {
  if (d.wait !== undefined) return { wait: d.wait, wins: d.wins || 0, winDay: d.winDay || '', mem: !!d.mem };
  const box = d.box || 0;   // verses practiced before this schedule existed keep their progress
  return { wait: [0, 1, 2, 7, 14, 30][box] || 0, wins: box, winDay: '', mem: box >= 4 };
}
export const known = d => progress(d).mem;
export const step = d => { const p = progress(d); return p.mem ? 3 : p.wins ? 2 : 1; };
export const due = (d, now = Date.now()) => !d.due || d.due <= now;

// The verse after one practice. recall is true when it was said or typed from memory, not with letters or blanks showing.
export function practiced(d, good, recall, now = Date.now()) {
  const p = progress(d), today = dayName(now), ready = due(d, now), next = { ...d };
  if (good) {
    if (recall && p.winDay !== today) { p.wins++; p.winDay = today; }
    // Three correct days, and this one after waiting a week or more
    if (recall && ready && p.wins >= 3 && p.wait >= 7) p.mem = true;
    // Practicing early is fine, but only a review that was due moves the verse further along
    if (ready) { p.wait = WAITS.find(w => w > p.wait) || 30; next.due = inDays(p.wait, now); }
  } else { p.wait = 1; p.mem = false; next.due = inDays(1, now); next.slip = today; }   // slip: the last day it was missed, so Squire can cheer when it goes well
  return { ...next, ...p, seen: (d.seen || 0) + 1, right: (d.right || 0) + (good ? 1 : 0), days: [...new Set([...(d.days || []), today])].slice(-10) };
}

export function advice(d) {
  const p = progress(d);
  if (p.mem) return 'It will come back now and then so it stays.';
  if (!p.wins) return 'Recall it correctly from memory once to make it Familiar.';
  const left = 3 - p.wins;
  return left > 0 ? `Recall it correctly on ${left} more day${left === 1 ? '' : 's'} to mark it memorized. The last one needs to follow a week’s wait.` : 'One more correct recall after a week’s wait marks it memorized.';
}

// Which kind of practice suits a verse right now. It changes a little from one review to the next.
export function modeFor(d, canListen) {
  const p = progress(d), n = d.seen || 0, aloud = canListen ? 'voice' : 'type';
  if (step(d) === 1) return { kind: n % 2 ? 'letters' : 'cards' };
  if (n % 6 === 5) return { kind: 'cards', back: true };   // now and then, name the reference instead
  if (p.mem || p.wait >= 7) return { kind: n % 2 ? aloud : 'type' };
  return { kind: [aloud, 'fade', 'blanks'][n % 3] };
}
