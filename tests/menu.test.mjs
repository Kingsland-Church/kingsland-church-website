import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { apply, pages, phoneMenu, wideMenu } from '../tools/menu/menu.mjs';

const root = new URL('../', import.meta.url).pathname;

test('every page has the current menu (run: node tools/menu/menu.mjs)', () => {
  for (const page of pages) {
    const html = readFileSync(root + page, 'utf8');
    assert.equal(apply(html, page) === html, true, page);
  }
});

test('every menu link goes to a page that exists', () => {
  for (const [, href] of (wideMenu('/') + phoneMenu('/')).matchAll(/href="(\/[^"#]*)/g)) {
    assert.ok(existsSync(root + href + 'index.html'), href);
  }
});
