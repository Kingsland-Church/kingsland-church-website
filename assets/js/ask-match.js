/* Kingsland Church — ask-match.js
   Works out which written answer best fits what someone typed.
   No page code in here, so it can be tested on its own (tests/ask.test.mjs). */
import { ANSWERS, URGENT, SMALL_TALK } from './ask-answers.js';

/* Words that say nothing about the topic */
const SKIP = new Set(('a an the is are am be been was were do does did doing have has had i im me my we us our you your u ur they them their he she his her it its '
  + 'to of in on at for with from by into and or but if so as that this these those there here can could would will should shall may might must please '
  + 'just about any some want wanna need like know tell show find looking look get got go going hi hello hey kingsland church what whats how when which '
  + 'thing things something anything someone anyone not no yes also really very ok let lets s t re ve ll d mum mums dad dads mother father friend').split(' '));
/* Words that hint at the topic but can't decide it alone */
const WEAK = new Set('where who much many time open run start next new help first good day year week people old place come happen join event group today tonight sunday morning evening child son daughter boy girl'.split(' '));

export function clean(text) {
  return String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘']/g, '').replace(/[^a-z0-9@:]+/g, ' ').trim();
}

function stem(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && /(s|x|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  if (w.length > 4 && /([bdgmnprt])\1$/.test(w)) w = w.slice(0, -1);
  return w;
}

const WEAK_STEMS = new Set([...WEAK].map(stem));

/* "my son is 14", "3 year old", "9 months": swap the age for the right age group */
function ages(text) {
  const group = n => (n < 4 ? ' agebaby ' : n < 11 ? ' agekid ' : n < 19 ? ' ageteen ' : ' ');
  return text
    .replace(/\b\d+ ?(months?|weeks?|mths?) ?(old)?\b/g, ' agebaby ')
    .replace(/\b(\d+) ?(years?|yrs?|yo|y o) ?(olds?)?\b/g, (m, n) => group(+n))
    .replace(/\b(sons?|daughters?|child|kids?|boys?|girls?|he|she|aged?)( is| are| who is| whos)?( aged?)? (\d+)\b/g, (m, a, b, c, n) => a + group(+n));
}

export function tokens(text) {
  const all = ages(clean(text)).split(' ').filter(Boolean);
  return [...new Set(all.filter(w => !SKIP.has(w)).map(stem))];
}

/* One letter wrong, missing, extra or swapped */
function nearly(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1)
    || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

/* How well one typed word fits an entry's words: 0 to 1 */
function fit(word, entry, typing) {
  if (entry.main.has(word)) return 1;
  if (entry.extra.has(word)) return .8;
  if (word.length < 3 || /\d|^age(baby|kid|teen)/.test(word)) return 0;
  let best = 0;
  for (const [set, score] of [[entry.main, .75], [entry.extra, .6]]) {
    for (const w of set) {
      if (w.length > 4 && word.length > 4 && nearly(word, w)) best = Math.max(best, score);
      else if (typing && w.startsWith(word)) best = Math.max(best, score);
    }
  }
  return best;
}

export function entryFrom(item, main, extra) {
  return { item, main: new Set(tokens(main)), extra: new Set(tokens(extra)) };
}
const BASE = ANSWERS.map(a => entryFrom(a, a.q, a.words));

/* Every entry that shares a word with the question, best first.
   score: how much of the question this entry covers, 0 to 1 */
export function rank(text, extras = [], typing = false) {
  const entries = BASE.concat(extras);
  const words = tokens(text);
  if (!words.length) return [];
  const last = words[words.length - 1];
  const table = words.map(w => entries.map(e => fit(w, e, typing && w === last)));
  const weights = words.map((w, i) => {
    if (WEAK_STEMS.has(w) || /^\d+$/.test(w)) return .3;
    const hits = table[i].filter(Boolean).length;
    return hits ? 1 / (1 + Math.log(hits)) + .3 : 1;       // unknown words count against a match
  });
  const total = weights.reduce((a, b) => a + b, 0);
  return entries.map((e, n) => {
    const got = weights.reduce((sum, w, i) => sum + w * table[i][n], 0);
    const mains = words.filter(w => e.main.has(w)).length;
    return { item: e.item, score: got / total, tie: mains / (e.main.size || 1) };
  }).filter(r => r.score > 0).sort((a, b) => (b.score + b.tie * .15) - (a.score + a.tie * .15));
}

export const urgent = text => URGENT.find(u => u.test.test(String(text).replace(/[’‘]/g, "'"))) || null;
export const smallTalk = text => SMALL_TALK.find(s => s.test.test(String(text).trim())) || null;

/* Questions about God and the Bible that no practical answer covers go to the AI assistant */
const FAITH = /\b(god|jesus|christ|bible|biblical|scriptures?|gospel|holy spirit|trinity|heaven|hell|sins?|sinful|salvation|saved|resurrection|theology|doctrine|last sermon|sermons? (about|on (?!(youtube|line)\b)))\b/i;
const FAITH_ITEM = ANSWERS.find(a => a.id === 'beliefs');
const GIVES_WAY = ['beliefs', 'not-christian', 'watch', 'about', 'leaders'];
/* ...unless they're asking to visit, or about a child */
const PRACTICAL = /\b(can|could|may|should) (i|we) (still )?(come|visit|attend|join)\b|\bmy (son|daughter|child|children|kids?|boys?|girls?|teenagers?)\b/i;
const NAMED = /\balpha\b/i;

/* { kind: 'urgent' | 'talk' | 'answer' | 'maybe' | 'none', item, also } */
export function answer(text, extras = []) {
  const u = urgent(text);
  if (u) return { kind: 'urgent', item: u, also: [] };
  const t = smallTalk(text);
  if (t) return { kind: 'talk', item: t, also: [] };
  const found = rank(text, extras);
  const top = found[0];
  const weak = !top || top.score < .65 || GIVES_WAY.includes(top.item.id) || (top.item.id === 'alpha' && !NAMED.test(text));
  if (FAITH.test(text) && weak && !PRACTICAL.test(text)) {
    return { kind: 'answer', item: FAITH_ITEM, also: top && top.score >= .5 && top.item !== FAITH_ITEM ? [top.item] : [] };
  }
  if (!top || top.score < .3) return { kind: 'none', also: [] };
  if (top.score < .5) return { kind: 'maybe', also: found.slice(0, 3).map(r => r.item) };
  return { kind: 'answer', item: top.item, also: found.slice(1, 3).filter(r => r.score >= top.score * .6).map(r => r.item) };
}
