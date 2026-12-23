import test from 'node:test';
import assert from 'node:assert/strict';
import { readSermons, readTitle } from './sermons.js';

const entry = (id, title, published = '2026-11-16T17:49:02+00:00') => `<entry><yt:videoId>${id}</yt:videoId><title>${title}</title><published>${published}</published></entry>`;

test('reads the title, part, speaker and date from a video name', () => {
  assert.deepEqual(readTitle('Esther | Ep.4 | Mercy Jacobs | 22th November 2026', '2026-11-23T11:52:46+00:00'), { title: 'Esther', part: 4, speaker: 'Mercy Jacobs', date: '2026-11-22' });
  assert.deepEqual(readTitle('Address this mess| Ep. 2 | Ian Davies | 18th October  2026.', '2026-10-19T00:00:00+00:00').date, '2026-10-18');
  assert.deepEqual(readTitle('A one-off talk', '2026-10-19T00:00:00+00:00'), { title: 'A one-off talk', part: null, speaker: '', date: '2026-10-19' });
});
test('leaves out live streams, discussion videos and second uploads', () => {
  const xml = '<feed>' + entry('aaaaaaaaaaa', 'Esther | Ep.3 | Sam &amp; Jo | 15th Nov 2026') + entry('bbbbbbbbbbb', 'Esther | Ep.3 | Sam and Jo | 15 th November 2026')
    + entry('ccccccccccc', 'Esther | Ep.3 | Discussion Video | 15th Nov 2026') + entry('ddddddddddd', 'Kingsland 11AM | LIVE | 15th November 2026') + '</feed>';
  const list = readSermons(xml);
  assert.deepEqual(list.map(s => s.id), ['aaaaaaaaaaa']);
  assert.equal(list[0].speaker, 'Sam & Jo');
});
