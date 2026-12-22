// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHURCH, journeyTitle, routeLinks, serviceTimes, stepText, tidyStart } from '../assets/js/directions.js';

test('postcodes are tidied, places are kept to the UK', () => {
  assert.equal(tidyStart(' co39dw '), 'CO3 9DW, UK');
  assert.equal(tidyStart('co 3 9 dw'), 'CO3 9DW, UK');
  assert.equal(tidyStart('SW1A 1AA'), 'SW1A 1AA, UK');
  assert.equal(tidyStart('Stanway'), 'Stanway, UK');
  assert.equal(tidyStart('Tiptree, UK'), 'Tiptree, UK');
  assert.equal(tidyStart('   '), '');
});

test('each way of travelling reaches all three maps', () => {
  for (const [mode, flag] of [['driving', 'd'], ['transit', 'r'], ['walking', 'w']]) {
    const l = routeLinks('CO1 1XX, UK', mode);
    const q = url => new URL(url).searchParams;
    assert.equal(q(l.embed).get('dirflg'), flag);
    assert.equal(q(l.apple).get('dirflg'), flag);
    assert.equal(q(l.google).get('travelmode'), mode);
    assert.equal(q(l.embed).get('saddr'), 'CO1 1XX, UK');
    assert.equal(q(l.apple).get('saddr'), 'CO1 1XX, UK');
    assert.equal(q(l.google).get('origin'), 'CO1 1XX, UK');
  }
});

test('what people type cannot change the rest of the link', () => {
  const l = routeLinks(tidyStart('A&daddr=Elsewhere#x'), 'driving');
  assert.deepEqual(new URL(l.embed).searchParams.getAll('daddr'), [CHURCH]);
  assert.equal(new URL(l.google).hash, '');
});

test('the form still works without JavaScript', () => {
  const page = readFileSync(new URL('../im-new/index.html', import.meta.url), 'utf8');
  const form = page.match(/<form id="dir-form"[\s\S]*?<\/form>/)[0];
  assert.match(form, /action="https:\/\/www\.google\.com\/maps\/dir\/"/);
  assert.match(form, /name="api" value="1"/);
  assert.ok(form.includes(`name="destination" value="${CHURCH}"`));
});

const bus = { type: 'bus', line: '71', towards: 'Colchester', operator: 'First', stops: 9, from: 'High Street', to: 'Garage', departs: '2027-07-04T09:10:00Z', arrives: '2027-07-04T09:35:00Z' };
const train = { type: 'train', line: '', towards: 'Norwich', operator: 'Greater Anglia', stops: 1, from: 'Chelmsford', to: 'Colchester', departs: '2027-07-04T08:30:00Z', arrives: '2027-07-04T08:50:00Z' };
const walk = { type: 'walk', metres: 480, seconds: 350 };

test('written steps use UK time and plain words', () => {
  assert.equal(stepText(bus), '10:10am: take bus 71 towards Colchester from High Street. Get off at Garage at 10:35am (9 stops)');
  assert.equal(stepText(train), '9:30am: take the Greater Anglia train towards Norwich from Chelmsford. Get off at Colchester at 9:50am (1 stop)');
  assert.equal(stepText(walk, bus), 'Walk about 6 min (0.3 miles) to High Street');
  assert.equal(stepText(walk), 'Walk about 6 min (0.3 miles) to Kingsland Church');
  assert.equal(journeyTitle({ leave: '2027-07-04T08:24:00Z', arrive: '2027-07-04T09:41:00Z', steps: [walk, train, bus, walk] }),
    'Sunday 4 July: leave 9:24am, arrive 10:41am (train, then bus 71)');
});

test('offers the next date of each service, arriving ten minutes early', () => {
  const list = serviceTimes(new Date('2027-01-08T12:00:00Z'));
  assert.deepEqual(list.map(s => s.id), ['sunday-0915', 'sunday-1100', 'sunday-1830', 'wednesday-at-1']);
  assert.equal(list[1].arriveBy, '2027-01-10T10:50:00.000Z');
  assert.equal(list[1].label, 'Sunday 10 January, 11am service');
});
