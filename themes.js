// The list of themes, and the words that suggest each one. Change the words freely:
// separate them with commas, and use * for any ending ("rejoic*" finds rejoice and rejoicing).
const WORDS = {
  Joy: 'joy*, rejoic*, glad*, delight*, cheerful*, sing, singing, laughter',
  Hope: 'hope*, wait for the lord, wait on the lord, wait upon the lord, plans for you, a future',
  Peace: 'peace*, be still, quiet waters, still waters, do not be anxious, be anxious for nothing, don’t worry, do not worry',
  Healing: 'heal*, restor*, made whole, binds up, bind up, sick*, wounds',
  Strength: 'strength*, strong*, mighty, power, renew*, uphold*',
  Love: 'love, loved, loves, loving, lovingkindness, beloved',
  Trust: 'trust*, rely, relies, refuge, lean not, rock, fortress',
  Faith: 'faith*, believ*',
  Forgiveness: 'forgiv*, mercy, mercies, merciful, pardon*, confess*, cleans*, blot out, blots out',
  Gratitude: 'thank*, grateful*, gratitude',
  Prayer: 'pray*, call on me, call to me, call upon me, petition*, supplication*, your requests',
  Courage: 'courage*, fear not, do not fear, don’t be afraid, do not be afraid, not be afraid, be not afraid, whom shall i fear, no evil, spirit of fear, bold*, dismayed',
  Wisdom: 'wisdom, wise, wisely, understanding, knowledge, discern*, instruct*, counsel',
  Comfort: 'comfort*, mourn*, brokenhearted, broken hearted, weep*, tears, consol*, compassion*',
  Salvation: 'salvation, saved, save, savior, saviour, eternal life, everlasting life, redeem*, redemption, justified, born again, grace',
  Purpose: 'purpose*, called, calling, good works, workmanship, masterpiece, handiwork, plans for you, chosen',
  Presence: 'with you, with me, presence, never leave you, dwell*, abide*, draw near, immanuel',
  Obedience: 'obey*, obedien*, commandment*, commands, walk in, statutes, precepts, doers of the word, your word, sin against',
  Provision: 'provid*, supply, supplies, shall not want, lack nothing, daily bread, all your needs, all your need, added to you',
  Rest: 'rest, rested, resting, sabbath*, weary, lie down, sleep, burdened, heavy laden'
};
export const THEMES = Object.keys(WORDS);
const plain = s => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z*]+/g, ' ').trim();
const FIND = Object.fromEntries(Object.entries(WORDS).map(([name, words]) => [name, new RegExp(`\\b(?:${words.split(',').map(w => plain(w).replace(/\*/g, '[a-z]*')).join('|')})\\b`, 'g')]));

// Up to four themes that fit the text best
export function suggest(text) {
  const t = plain(text).replace(/\bthe rest of\b/g, ' '), score = Object.fromEntries(THEMES.map(n => [n, (t.match(FIND[n]) || []).length]));
  const best = THEMES.filter(n => score[n]).sort((a, b) => score[b] - score[a]).slice(0, 4);
  return THEMES.filter(n => best.includes(n));
}
// A verse only stores the themes you added or took off yourself, and those always win over the suggestions
export function themesOf(d) {
  const { add = [], drop = [] } = d.themes || {}, auto = suggest(d.text || '');
  return [...THEMES.filter(n => !drop.includes(n) && (add.includes(n) || auto.includes(n))), ...add.filter(mine)];
}
// Themes you made up are kept on the verses that have them, so one lasts as long as a verse uses it
const mine = n => !THEMES.includes(n);
export const allThemes = verses => [...THEMES, ...[...new Set(verses.flatMap(v => (v.data.themes?.add || []).filter(mine)))].sort((a, b) => a.localeCompare(b))];
// Tidies a name you typed. If you already have that theme, it gives back the name it has now
export function themeName(typed, have = THEMES) {
  const name = String(typed ?? '').replace(/[\s|]+/g, ' ').trim().slice(0, 30).trim();
  return have.find(n => n.toLowerCase() === name.toLowerCase()) || name;
}
export function setTag(own, name, on) {
  const { add = [], drop = [] } = own || {}, not = list => list.filter(n => n !== name);
  return on ? { add: [...not(add), name], drop: not(drop) } : { add: not(add), drop: mine(name) ? not(drop) : [...not(drop), name] };
}
