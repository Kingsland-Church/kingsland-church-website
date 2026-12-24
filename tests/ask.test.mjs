// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { ANSWERS, STARTERS, URGENT } from '../assets/js/ask-answers.js';
import { answer } from '../assets/js/ask-match.js';

const root = new URL('..', import.meta.url).pathname;
const file = page => root + page.replace(/^\//, '').replace(/[?#].*$/, '') + (/\/([?#]|$)/.test(page) ? 'index.html' : '');
const text = page => readFileSync(file(page), 'utf8').replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&#0?39;|&#x27;|&rsquo;|’/g, "'").replace(/&pound;/g, '£').replace(/&nbsp;/g, ' ').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&middot;/g, '·').replace(/\s+/g, ' ');

test('answers still match what the pages say', () => {
  for (const a of ANSWERS) for (const [page, facts] of Object.entries(a.check || {})) {
    const words = text(page).toLowerCase();
    for (const f of facts) assert.ok(words.includes(f.toLowerCase()), `"${a.id}": ${page} no longer says "${f}". Update the answer in ask-answers.js.`);
  }
});

test('every link goes to a real page and section', () => {
  for (const a of [...ANSWERS, ...URGENT]) for (const [label, href] of a.links) {
    if (!href.startsWith('/')) { assert.match(href, /^(https:|tel:|mailto:)/, label); continue; }
    assert.ok(existsSync(file(href)), `${a.id}: ${href}`);
    const id = href.split('#')[1];
    if (id) assert.ok(readFileSync(file(href), 'utf8').includes(`id="${id}"`), `${a.id}: ${href}`);
  }
});

test('ids are unique and starters exist', () => {
  const ids = ANSWERS.map(a => a.id);
  assert.equal(new Set(ids).size, ids.length);
  STARTERS.forEach(s => assert.ok(ids.includes(s), s));
  ANSWERS.forEach(a => assert.equal(answer(a.q).item?.id, a.id, a.q));
});

const ASKED = {
  'service-times': ['what time is church on sunday', 'when is the next service?', 'sunday times'],
  parking: ['is there parking on site', 'can i park my car on a wednesday'],
  address: ['where are you located', 'whats your postcode'], 'bus-train': ['how do i get there by bus'],
  babies: ['do you have something for my 3 year old', 'my son is 9 months old', 'toddler group'],
  'kids-sunday': ['what about my kids', 'my daughter is 7'], remix: ['my son is 14 is there a youth club', 'anything for a 12 year old'],
  'room-price': ['how much is it to hire a hall'], 'book-room': ['i want to book a room for a birthday party'], 'big-room': ['room for 60 people'],
  'manage-booking': ['how do i cancel my room booking'], 'cafe-hours': ['cafee open today', 'is the café open on sunday'], 'cafe-food': ['do you do vegan food'],
  midweek: ['wendesday service'], events: ["what's on this week"], today: ['whats on tonight'], christmas: ['christmas eve service', 'carol service'],
  giving: ['how do i donate'], jobs: ['is there a job going'], volunteer: ['can i volunteer in the cafe'], pastoral: ['i feel lonely'],
  bereavement: ['my mum died'], foodbank: ['i need food bank help'], 'life-events': ['can i get married at your church', 'i want to be baptised'],
  access: ['is there a hearing loop', 'do you have a ramp'], 'check-in': ['how do i check my kids in', 'my child has allergies'],
  safeguarding: ['im worried about a child'], leaders: ['who is the vicar'], watch: ['do you live stream'], contact: ['phone number', 'i want to complain'],
  emails: ['newsletter', 'how do i join the mailing list', 'what is hiya'], churchsuite: ['i need a churchsuite login', 'how do i get a churchsuite login', 'i need a church suite account']
};
test('everyday questions find the right answer', () => {
  for (const [id, list] of Object.entries(ASKED)) for (const q of list) assert.equal(answer(q).item?.id, id, q);
});

test('it says so when it does not know', () => {
  for (const q of ['do you sell bicycles', 'what is the capital of france', 'can i bring my dog', '???', 'is it free']) assert.equal(answer(q).kind, 'none', q);
});

test('urgent messages always get urgent help', () => {
  for (const q of ['i want to kill myself', 'I don’t want to be here anymore', 'thinking about suicide', 'I want to end my life', 'i keep hurting myself', 'my friend is self-harming', 'i cant go on', 'i want to die']) assert.equal(answer(q).item?.id, 'crisis', q);
  for (const q of ['my husband hits me', 'i am being abused', 'i was raped', "i'm not safe at home", 'im scared of my partner']) assert.equal(answer(q).item?.id, 'abuse', q);
  for (const q of ['when does it end my booking', 'what time does the service end', 'dye workshop', 'does the choir end in july', 'can i hurt my knee at pilates']) assert.notEqual(answer(q).kind, 'urgent', q);
});

/* ---------- The room finder and the AI assistant inside the bar ---------- */
test('questions about faith go to the AI assistant, practical ones don\'t', () => {
  for (const q of ['Why does God allow suffering?', 'What does the Bible say about baptism?', 'Is Jesus God?', 'What was the last sermon about?', 'What do you believe?']) {
    assert.equal(answer(q).item?.id, 'beliefs', q);
  }
  for (const [q, id] of [['Is there a bible study?', 'discipleship'], ['Can I come if I don\'t believe in God?', 'not-christian'], ['What is Alpha?', 'alpha'], ['sermons on youtube', 'watch']]) {
    assert.equal(answer(q).item?.id, id, q);
  }
});

test('someone in crisis gets help, not the AI assistant, even if they mention God', () => {
  assert.equal(answer('God has left me and I want to die').kind, 'urgent');
});

test('the room hire page still has the parts of the finder the bar copies', () => {
  const html = readFileSync(file('/room-hire/'), 'utf8');
  for (const id of ['rf-steps', 'rf-nav', 'rf-back', 'rf-restart', 'room-finder', 'rf-submit', 'rf-results', 'rf-book']) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.match(html, /class="rf-skip"/);
  assert.equal(ANSWERS.find(a => a.id === 'book-room').go, 'rooms');
});
