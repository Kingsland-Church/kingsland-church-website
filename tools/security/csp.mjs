// Writes the Content-Security-Policy into _headers and netlify.toml: the list of
// outside services the pages may use. Run after changing an inline <script> or
// adding an outside service:   node tools/security/csp.mjs
// tests/headers.test.mjs fails if this hasn't been run.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url).pathname;
export const pages = readdirSync(root, { recursive: true })
  .filter(f => f.endsWith('.html') && !/^(tools|node_modules|\.)/.test(f)).sort();

// Scripts written inside a page run only if their fingerprint is listed
export function hashes() {
  const found = new Set();
  for (const page of pages) {
    for (const [, attrs, code] of readFileSync(root + page, 'utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (/\bsrc=|ld\+json/.test(attrs)) continue;
      found.add(`'sha256-${createHash('sha256').update(code).digest('base64')}'`);
    }
  }
  return [...found].sort();
}

export function policy() {
  return Object.entries({
    'default-src': ["'self'"],
    'script-src': ["'self'", ...hashes(), 'https://w.behold.so', 'https://static.cloudflareinsights.com'],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'https://fonts.gstatic.com'],
    'img-src': ["'self'", 'data:', 'https:'], // Instagram and YouTube pictures come from many addresses
    'media-src': ["'self'", 'https:'],
    'connect-src': ["'self'", 'https://kingsland.churchsuite.com', 'https://*.behold.so', 'https://cloudflareinsights.com'],
    'frame-src': ['https://www.youtube-nocookie.com', 'https://www.youtube.com', 'https://www.facebook.com', 'https://www.google.com', 'https://v2.hallmaster.co.uk', 'https://kingsland.churchsuite.com', 'https://pastors.ai'],
    'form-action': ["'self'"],
    'base-uri': ["'self'"],
    'object-src': ["'none'"],
    'frame-ancestors': ["'none'"]
  }).map(([k, v]) => k + ' ' + v.join(' ')).join('; ');
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const put = (file, from, to) => {
    const text = readFileSync(root + file, 'utf8');
    if (!from.test(text)) throw new Error('No Content-Security-Policy line in ' + file);
    writeFileSync(root + file, text.replace(from, () => to));
  };
  put('_headers', /^  Content-Security-Policy: .*$/m, '  Content-Security-Policy: ' + policy());
  put('netlify.toml', /^    Content-Security-Policy = .*$/m, `    Content-Security-Policy = "${policy()}"`);
}
