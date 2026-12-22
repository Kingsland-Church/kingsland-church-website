// Run with: node --test worker/live.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readLive } from './live.js';
import { streamState, YOUTUBE } from '../assets/js/church-calendar.js';

const video = (id, badge) => `{"lockupViewModel":{"image":"${badge}","title":"Kingsland 11AM | LIVE |","contentId":"${id}"}}`;
const page = (...v) => `<script>var ytInitialData = {"channelId":"${YOUTUBE.id}","items":[${v.join(',')}]};</script>`;
const at = s => new Date(s);

test('finds the video that is live, not old ones with LIVE in the title', () => {
  const old = video('aaaaaaaaaaa', '1:37:42'), now = video('bbbbbbbbb-_', 'THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE');
  assert.deepEqual(readLive(page(old, now, old)), { live: true, id: 'bbbbbbbbb-_' });
  assert.deepEqual(readLive(page(old, now)), { live: true, id: 'bbbbbbbbb-_' });
  assert.deepEqual(readLive(page(old)), { live: false });
});
test('a consent or robot page is an error, not "not live"', () => assert.throws(() => readLive('<html>Before you continue</html>')));

test('YouTube decides when we can reach it', () => {
  const live = { live: true, id: 'x' };
  assert.equal(streamState(at('2027-01-10T09:20:00Z'), { live: false }).state, 'off');
  assert.equal(streamState(at('2027-01-10T10:50:00Z'), live).service.id, 'sunday-1100');
  assert.equal(streamState(at('2027-01-10T10:40:00Z'), live).service, null); // 9:15 running over
  assert.equal(streamState(at('2027-01-13T19:00:00Z'), live).state, 'live'); // one-off stream
});
test('service times are the fallback, for streamed services only', () => {
  assert.equal(streamState(at('2027-01-10T09:20:00Z'), null).state, 'maybe');
  assert.equal(streamState(at('2027-01-10T09:05:00Z'), { live: null }).state, 'off');
  assert.equal(streamState(at('2027-01-10T19:00:00Z'), null).state, 'off'); // 6:30pm is not streamed
  assert.equal(streamState(at('2027-07-04T08:20:00Z'), null).state, 'maybe'); // summer time
});
