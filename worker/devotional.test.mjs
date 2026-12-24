import test from 'node:test';
import assert from 'node:assert/strict';
import { handleDevotional, readList, readSermon } from './devotional.js';
import { dayFor } from '../assets/js/devotional.js';

const day = (n, title, body) => `<div data-day-panel="mon"><h5 class="day-heading">Day ${n}: ${title}</h5>\n<p>\n${body}<br><br><br>\n</p></div>`;
const stamp = "<a target='_blank' class='clipVideoTimestamp' href='https://www.youtube.com/watch?v=RjRezGC1GUw&amp;t=77s'>[01:17]</a>";
const html = `<h1>Christ &amp; Christmas</h1><p class="sermon-date">Dec 20, 2026</p>
<section class="card" id="devotional">${day(1, 'A Gift', `God gave his Son. ${stamp}<br><br>“For God so loved the world.<br>(John 3:16, ESV)<br><br>Reflection: What will you do?`)}
${day(2, 'Grace', 'Grace &lt;b&gt; is free.<br><br>“And he said, ‘Go in peace.’” (Luke 8:47–48, ESV)<br><br>Reflection: Where?')}
${day(3, 'No verse', 'Only words here.')}</section>
<section class="card summary-section" id="summary"><h3>Sermon Summary</h3><p>First.</p><p>Second.</p><hr><h5 class="summary-heading">Key Takeaways</h5>
<ul class="takeaways"><li><strong>1. God Gave.</strong> He gave. <a target="_blank" href="https://www.youtube.com/watch?v=RjRezGC1GUw&t=4656s">[1:17:36]</a></li></ul>
<h5 class="summary-heading">Youtube Chapters</h5><ul><li><a href="https://www.youtube.com/watch?v=RjRezGC1GUw&t=0s">[00:00]</a> - Welcome</li><li><a href="https://www.youtube.com/watch?v=RjRezGC1GUw&t=4595s">[1:16:35]</a> - Talk</li></ul></section>
<section class="card" id="studyguide">Bible Reading<br><br><strong>John 3:16</strong> <br>“For God so loved.” ${stamp}<br><br>Observation questions<br><ol><li>What? ${stamp}</li></ol>Interpretation questions<ol><li>Why?</li></ol>Application questions<ol><li>How?</li><li>When?</li></ol></section>
<div class="md-clip-card quote" data-media-url="https://s3.us-west-2.amazonaws.com/pastors.ai/a.mp4" data-thumb-url="https://s3.us-west-2.amazonaws.com/pastors.ai/a.jpg" data-clip-hashtag="#ChildOfGod"></div>
<div class="md-clip-card quote" data-media-url="https://elsewhere.example/a.mp4" data-thumb-url="https://elsewhere.example/a.jpg" data-clip-hashtag="#Bad"></div>`;
const list = '<a class="cmore" href="/sermon/new-one/" title="New &amp; bright">x</a><a class="cmore" href="/sermon/new-one/" title="New">x</a><a class="cmore" href="/sermon/old-one/" title="Old one | Ian | 4th January 2026">x</a>';

test('reads the devotional, summary, study guide and clips from a sermon page', () => {
  const s = readSermon(html, 'x');
  assert.equal(s.title, 'Christ & Christmas');
  assert.equal(s.date, '2026-12-20');
  assert.equal(s.start, 4595);
  assert.deepEqual(s.days[0], { title: 'A Gift', text: ['God gave his Son.'], verse: { text: 'For God so loved the world.', ref: 'John 3:16', version: 'ESV' }, reflection: 'What will you do?' });
  assert.deepEqual(s.days[1].verse, { text: 'And he said, ‘Go in peace.’', ref: 'Luke 8:47–48', version: 'ESV' });
  assert.deepEqual(s.days[2], { title: 'No verse', text: ['Only words here.'], verse: null, reflection: '' });
  assert.deepEqual(s.summary, ['First.', 'Second.']);
  assert.deepEqual(s.points, [{ title: 'God Gave', text: 'He gave.', time: 4656 }]);
  assert.deepEqual(s.guide, { readings: [{ ref: 'John 3:16', text: 'For God so loved.' }], questions: { observation: ['What?'], interpretation: ['Why?'], application: ['How?', 'When?'] } });
  assert.deepEqual(s.clips.map(c => c.title), ['Child of God']);
});

test('a page that has changed gives no days rather than wrong ones', () => {
  assert.deepEqual(readSermon('<h1>Hello</h1>', 'x').days, []);
});

test('lists each sermon once, newest first', () => {
  assert.deepEqual(readList(list), [{ slug: 'new-one', title: 'New & bright' }, { slug: 'old-one', title: 'Old one' }]);
});

const ask = async (path, pages) => {
  const kept = new Map(), jobs = [], asked = [];
  globalThis.caches = { default: { match: async r => kept.get(r.url)?.clone(), put: async (r, res) => { kept.set(r.url, res); } } };
  const real = globalThis.fetch;
  globalThis.fetch = async url => { asked.push(url); const body = pages(url); return new Response(body || 'Bad', { status: body ? 200 : 502 }); };
  try {
    const res = await handleDevotional(new Request('https://k.test' + path), {}, { waitUntil: p => jobs.push(p) });
    await Promise.all(jobs);
    return { status: res.status, body: await res.json(), asked };
  } finally { globalThis.fetch = real; }
};

test('stays on last week when the newest sermon is not ready', async () => {
  const { body } = await ask('/api/devotional.json', url => url.includes('/church/') ? list : url.endsWith('new-one') ? '<h1>Soon</h1>' : html);
  assert.equal(body.sermon.slug, 'old-one');
});
test("only opens sermons on the church's own list", async () => {
  const other = await ask('/api/devotional.json?sermon=another-church', url => url.includes('/church/') ? list : html);
  assert.equal(other.status, 404);
  assert.equal(other.asked.length, 1);
  assert.equal((await ask('/api/devotional.json?sermon=../admin', () => html)).asked.length, 0);
});
test('says so when Pastors.ai is down', async () => {
  assert.equal((await ask('/api/devotional.json', () => null)).status, 502);
});

test('picks the reading for the day in Colchester', () => {
  const at = iso => dayFor('2026-12-20', 5, new Date(iso));
  assert.deepEqual(at('2026-12-20T12:00:00Z'), { day: 0, today: false }); // Sunday, new sermon
  assert.deepEqual(at('2026-12-21T09:00:00Z'), { day: 0, today: true });
  assert.deepEqual(at('2026-12-24T22:00:00Z'), { day: 3, today: true });
  assert.deepEqual(at('2026-12-26T12:00:00Z'), { day: 4, today: false }); // Saturday
  assert.deepEqual(at('2026-12-27T08:00:00Z'), { day: 4, today: false }); // Sunday, before the new sermon
  assert.deepEqual(dayFor('2026-07-05', 5, new Date('2026-07-06T23:30:00Z')).day, 1); // already Tuesday in summer time
});
