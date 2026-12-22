// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHURCH, routeLinks, tidyStart } from '../assets/js/directions.js';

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
