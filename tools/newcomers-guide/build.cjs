/* Turns guide.html into /im-new/kingsland-newcomers-guide.pdf
   Run from anywhere:  node tools/newcomers-guide/build.cjs
   Needs Playwright and an internet connection (for the fonts). */
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const out = path.join(__dirname, '../../im-new/kingsland-newcomers-guide.pdf');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(pathToFileURL(path.join(__dirname, 'guide.html')).href, { waitUntil: 'networkidle' });
  await page.emulateMedia({ media: 'print' });

  // Stop rather than publish a guide with the wrong fonts, a missing picture or cut-off text
  const problems = await page.evaluate(async () => {
    await document.fonts.ready;
    const bad = [];
    for (const f of ['600 20px Lora', '400 16px "Source Sans 3"', '600 20px Caveat']) {
      const loaded = await document.fonts.load(f).catch(() => []);
      if (!loaded.length) bad.push('Font not loaded: ' + f);
    }
    document.querySelectorAll('img').forEach(i => { if (!i.naturalWidth) bad.push('Picture missing: ' + i.src); });
    document.querySelectorAll('.page').forEach((p, n) => {
      const limit = p.getBoundingClientRect().bottom - 15 * 96 / 25.4;
      const last = Math.max(...[...p.children].filter(c => getComputedStyle(c).position !== 'absolute').map(c => c.getBoundingClientRect().bottom));
      if (last > limit) bad.push(`Page ${n + 1} is too full by ${Math.ceil(last - limit)}px`);
    });
    return bad;
  });
  if (problems.length) { console.error(problems.join('\n')); await browser.close(); process.exit(1); }

  await page.pdf({ path: out, preferCSSPageSize: true, printBackground: true, tagged: true, outline: true });
  await browser.close();
  console.log('Saved ' + out);
})();
