// Run with: node --test tests/*.mjs worker/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pages, policy } from '../tools/security/csp.mjs';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('the list of allowed outside services matches the pages', () => {
  for (const f of ['_headers', 'netlify.toml']) {
    assert.ok(read(f).includes(policy()), `${f} is out of date. Run: node tools/security/csp.mjs`);
  }
  assert.ok(policy().length < 1950, 'Cloudflare allows 2000 characters on a _headers line');
});

test('no page has code the list would block', () => {
  for (const p of pages) assert.doesNotMatch(read(p).replace(/<script[\s\S]*?<\/script>/g, ''), /\son[a-z]+="|href="javascript:/, p);
});

test('every page can be used from the keyboard and is described for search', () => {
  for (const p of pages) {
    const h = read(p);
    assert.match(h, /<body[^>]*>\n<a class="skip-link" href="#main">/, p);
    assert.equal(h.match(/<main /g)?.length, 1, p);
    assert.match(h, /id="main"/, p);
    assert.equal(h.match(/<h1[ >]/g)?.length, 1, p);
    if (p === '404.html') continue;
    const path = '/' + p.replace('index.html', '');
    assert.ok(h.includes(`<link rel="canonical" href="https://www.kingsland.org.uk${path}">`), p);
    assert.ok(read('sitemap.xml').includes(`<loc>https://www.kingsland.org.uk${path}</loc>`), p + ' is missing from sitemap.xml');
  }
});
