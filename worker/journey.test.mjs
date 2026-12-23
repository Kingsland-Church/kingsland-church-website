// Run with: node --test worker/journey.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleJourney, readJourneys } from './journey.js';

const walk = (m, s) => ({ travelMode: 'WALK', distanceMeters: m, staticDuration: s + 's' });
const ride = (type, nameShort, from, to, departureTime, arrivalTime) => ({ travelMode: 'TRANSIT', transitDetails: {
  stopDetails: { departureStop: { name: from }, arrivalStop: { name: to }, departureTime, arrivalTime },
  headsign: 'Somewhere', stopCount: 9, transitLine: { nameShort, agencies: [{ name: 'Operator' }], vehicle: { type } } } });
const route = (...steps) => ({ legs: [{ steps }] });
const trip = route(walk(100, 60), walk(300, 240),
  ride('HEAVY_RAIL', '', 'Chelmsford', 'Colchester', '2027-01-10T09:30:00Z', '2027-01-10T09:50:00Z'), walk(20, 10),
  ride('BUS', '71', 'Station', 'Garage', '2027-01-10T10:10:00Z', '2027-01-10T10:35:00Z'), walk(150, 120));

test('turns a Google route into short steps with leave and arrive times', () => {
  const [j] = readJourneys({ routes: [trip] });
  assert.deepEqual(j.steps.map(s => s.type), ['walk', 'train', 'bus', 'walk']);
  assert.deepEqual(j.steps[0], { type: 'walk', metres: 400, seconds: 300 });
  assert.equal(j.leave, '2027-01-10T09:25:00.000Z');
  assert.equal(j.arrive, '2027-01-10T10:37:00.000Z');
  assert.equal(j.steps[2].line, '71');
});
test('leaves out journeys that arrive the night before, and walks', () => {
  assert.equal(readJourneys({ routes: [trip] }, Date.parse('2027-01-10T10:50:00Z')).length, 1);
  assert.equal(readJourneys({ routes: [trip] }, Date.parse('2027-01-11T09:05:00Z')).length, 0);
  assert.deepEqual(readJourneys({ routes: [route(walk(500, 400))] }), []);
  assert.deepEqual(readJourneys({}), []);
});

const url = 'https://site.test/api/journey.json';
const post = (body, origin = 'https://site.test') => new Request(url, { method: 'POST', headers: { Origin: origin }, body: JSON.stringify(body) });
const env = { GOOGLE_ROUTES_KEY: 'test-key' };
const status = async (req, e = env) => (await handleJourney(req, e)).status;

test('never calls Google without a key, for another site, or for a bad request', async t => {
  const f = t.mock.method(globalThis, 'fetch', () => { throw new Error('called'); });
  assert.equal(await status(post({ from: 'CO1 1XX' }), {}), 503);
  assert.equal(await status(post({ from: 'CO1 1XX' }, 'https://elsewhere.test')), 403);
  assert.equal(await status(new Request(url)), 405);
  assert.equal(await status(post({ from: '' })), 400);
  assert.equal(await status(post({ from: 'x'.repeat(200) })), 400);
  assert.equal(await status(post({ from: 'CO1 1XX', arriveBy: '2001-01-01T00:00:00Z' })), 400);
  assert.equal(await status(post({ from: 'CO1 1XX', arriveBy: 'soon' })), 400);
  assert.equal(f.mock.callCount(), 0);
});
test('asks Google for the journey and keeps the key out of the answer', async t => {
  const f = t.mock.method(globalThis, 'fetch', async () => Response.json({ routes: [trip] }));
  const arriveBy = new Date(Date.now() + 864e5).toISOString();
  const res = await handleJourney(post({ from: 'CO1 1XX, UK', arriveBy }), env);
  const sent = JSON.parse(f.mock.calls[0].arguments[1].body);
  assert.equal(sent.travelMode, 'TRANSIT');
  assert.equal(sent.arrivalTime, arriveBy);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.ok(!(await res.text()).includes('test-key'));
});
test('when the daily limit is reached the page is told, without details', async t => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async () => new Response('quota', { status: 429 }));
  const res = await handleJourney(post({ from: 'CO1 1XX' }), env);
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: 'unavailable' });
});
test('stops one visitor asking over and over, before Google is called', async t => {
  t.mock.method(globalThis, 'fetch', () => { throw new Error('called'); });
  assert.equal(await status(post({ from: 'CO1 1XX' }), { ...env, JOURNEY_LIMIT: { limit: async () => ({ success: false }) } }), 429);
});
